import { app, BrowserWindow, shell, ipcMain, IpcMainInvokeEvent, Session, session, safeStorage } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { GOOGLE_CALENDAR_URL } from '../shared/constants';
import { setupSession } from './session';
import {
  saveEncryptedSecret,
  readEncryptedSecret,
  deleteEncryptedSecret,
  hasEncryptedSecret,
  saveRotatingAutoBackup,
  getAutoBackupStats,
  getAccountBackupsDir
} from './secureStorage';
import { AcademicEventPayload } from '../shared/types';
import { formatAcademicEvent } from '../shared/formatters';
import {
  validateAcademicEventPayload,
  isValidEventId,
  isTrustedCalendarOrigin,
  isAllowedGoogleHost,
  isSafeExternalUrl,
  validateCalendarNames
} from '../shared/validators';
import { logger } from '../shared/logger';
import { setupTray, destroyTray } from './tray';
import { setIsQuitting, getIsQuitting } from './lifecycle';
import { checkForGitHubReleaseUpdate } from './updateChecker';
import {
  buildSaveEventScript,
  buildDeleteEventWindowScript,
  buildInPlaceRescheduleScript,
  buildUnifiedEditEventScript,
  buildUpdateDescriptionScript,
  buildCheckCalendarExistsScript,
  buildCreateCalendarScript
} from './gcalAutomation';

export { setIsQuitting, getIsQuitting };

let mainWindow: BrowserWindow | null = null;
let ipcRegistered = false;

function isDebugMode(): boolean {
  return process.env.ENABLE_REMOTE_DEBUG === '1' || process.env.NODE_ENV === 'development';
}

function isAuthorizedIpcSender(event: IpcMainInvokeEvent): boolean {
  const senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || '';
  if (isTrustedCalendarOrigin(senderUrl)) {
    return true;
  }
  if (isDebugMode() && senderUrl.startsWith('file:')) {
    return true;
  }
  logger.warn('IPCGuard', `Rejected IPC invocation from untrusted sender: ${senderUrl || '<empty>'}`);
  return false;
}

export function resolveSafeDebugScreenshotPath(filePath: unknown): string | null {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    return null;
  }
  // Reject Windows-style drive letters or backslashes on POSIX systems
  if (process.platform !== 'win32' && (filePath.includes('\\') || /^[a-zA-Z]:/.test(filePath))) {
    return null;
  }
  const resolved = path.resolve(filePath.trim());
  if (path.extname(resolved).toLowerCase() !== '.png') {
    return null;
  }
  const allowedRoots = [path.resolve(process.cwd())];
  try {
    allowedRoots.push(path.resolve(app.getPath('temp')));
  } catch (_) {}

  const isInsideAllowedRoot = allowedRoots.some((root) => {
    const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
    const normTarget = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    const rel = path.relative(normRoot, normTarget);
    return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
  });

  return isInsideAllowedRoot ? resolved : null;
}

export function waitForEventEditExit(win: BrowserWindow, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;

    const isOffEventEdit = (): boolean => {
      if (win.isDestroyed()) return false;
      const url = win.webContents.getURL() || '';
      return Boolean(url) && !url.includes('/eventedit');
    };

    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (maxTimer) clearTimeout(maxTimer);
      if (!win.isDestroyed()) {
        win.webContents.removeListener('did-navigate', checkNav);
        win.webContents.removeListener('did-navigate-in-page', checkNav);
        if (typeof win.removeListener === 'function') {
          win.removeListener('closed', onClosed);
        }
      }
      resolve(result);
    };

    const checkNav = () => {
      if (isOffEventEdit()) {
        finish(true);
      }
    };

    const onClosed = () => {
      finish(false);
    };

    if (isOffEventEdit()) {
      finish(true);
      return;
    }

    win.webContents.on('did-navigate', checkNav);
    win.webContents.on('did-navigate-in-page', checkNav);
    if (typeof win.once === 'function') {
      win.once('closed', onClosed);
    }
    pollTimer = setInterval(checkNav, 40);
    maxTimer = setTimeout(() => finish(isOffEventEdit()), timeoutMs);
  });
}

export function getActiveAccountIndex(): string {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const currentUrl = mainWindow.webContents.getURL() || '';
    const match = currentUrl.match(/\/calendar\/u\/(\d+)/);
    if (match && match[1]) {
      return match[1];
    }
  }
  return '0';
}

class AsyncOperationQueue {
  private queue: Promise<any> = Promise.resolve();

  public enqueue<T>(op: () => Promise<T>, _label?: string): Promise<T> {
    const next = this.queue.then(op, op);
    this.queue = next.catch(() => {});
    return next;
  }
}

const bgTaskQueue = new AsyncOperationQueue();

function createBackgroundAutomationWindow(customSession: Session, width: number = 1024, height: number = 768): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width,
    height,
    webPreferences: {
      session: customSession,
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return win;
}

function setupBackgroundEventCreation(customSession: Session): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.handle('create-academic-event-background', async (event, payload: AcademicEventPayload) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    return bgTaskQueue.enqueue(async () => {
      // 1. Strict runtime payload validation on IPC boundary
      const validation = validateAcademicEventPayload(payload);
      if (!validation.valid) {
        logger.error('BackgroundEventCreate', 'Validation failed: ' + validation.errors.join('; '));
        return { success: false, error: validation.errors.join('; ') };
      }

      // 2. Format standardized academic event payload and edit URL with dynamic account index
      const accountIndex = getActiveAccountIndex();
      const { targetUrl } = formatAcademicEvent(payload, accountIndex);
      logger.info('BackgroundEventCreate', `Creating event: ${payload.title} (${payload.type}) for account index ${accountIndex}`);

      const bgWindow = createBackgroundAutomationWindow(customSession, 1024, 768);

      try {
        await bgWindow.loadURL(targetUrl);
        const isEntrega = payload.type === 'ENTREGA';
        const saveRes = await bgWindow.webContents.executeJavaScript(buildSaveEventScript(isEntrega));

        // Verify navigation out of /eventedit to confirm Google Calendar saved the event
        const saved = await waitForEventEditExit(bgWindow, 6500);
        if (!saved) {
          logger.error('BackgroundEventCreate', `Event save was not confirmed (remained on /eventedit): ${payload.title}`);
          return { success: false, error: 'Google Calendar did not confirm event creation' };
        }

        // Allow Google Calendar's in-flight batchexecute/sync write to finish before tearing down bgWindow
        await new Promise((r) => setTimeout(r, 650));

        const usedPrimaryFallback = !saveRes?.selectedAcademicCalendar;
        logger.info('BackgroundEventCreate', `Event created successfully: ${payload.title} (primaryFallback=${usedPrimaryFallback})`);
        return { success: true, usedPrimaryFallback };
      } catch (err: any) {
        logger.error('BackgroundEventCreate', 'Failed to create event in background: ' + err.message, err);
        return { success: false, error: err.message };
      } finally {
        if (!bgWindow.isDestroyed()) {
          bgWindow.destroy();
        }
      }
    });
  });

  ipcMain.handle('delete-academic-event-background', async (event, eventId: string) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    return bgTaskQueue.enqueue(async () => {
      // 1. Validate eventId strictly
      if (!isValidEventId(eventId)) {
        logger.warn('BackgroundEventDelete', 'Invalid or malformed eventId provided: ' + eventId);
        return { success: false, error: 'Invalid or malformed eventId provided' };
      }

      const accountIndex = getActiveAccountIndex();
      logger.info('BackgroundEventDelete', `Deleting event: ${eventId} for account index ${accountIndex}`);

      // Dedicated background window with full desktop dimensions to ensure direct action buttons are visible
      const targetUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(eventId)}`;
      const bgWindow = createBackgroundAutomationWindow(customSession, 1366, 900);

      try {
        await bgWindow.loadURL(targetUrl);
        const scriptRes = await bgWindow.webContents.executeJavaScript(buildDeleteEventWindowScript());

        if (scriptRes && scriptRes.success === false) {
          logger.error('BackgroundEventDelete', `Deletion script failed: ${scriptRes.error}`);
          return { success: false, error: scriptRes.error };
        }

        logger.info('BackgroundEventDelete', 'Event deleted and verified successfully: ' + eventId);
        return { success: true };
      } catch (err: any) {
        logger.error('BackgroundEventDelete', 'Failed to delete event in background: ' + err.message, err);
        return { success: false, error: err.message };
      } finally {
        if (!bgWindow.isDestroyed()) {
          bgWindow.destroy();
        }
      }
    });
  });

  // Atomic in-place reschedule without duplicate risks [P2-03]
  ipcMain.handle('move-academic-event-background', async (event, data: { eventId?: string; payload: AcademicEventPayload }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    return bgTaskQueue.enqueue(async () => {
      // 1. Strict validation of new payload
      const validation = validateAcademicEventPayload(data?.payload);
      if (!validation.valid) {
        logger.error('BackgroundEventMove', 'Validation failed: ' + validation.errors.join('; '));
        return { success: false, error: validation.errors.join('; ') };
      }

      const bgWindow = createBackgroundAutomationWindow(customSession, 1024, 768);

      try {
        let editedInPlace = false;
        const accountIndex = getActiveAccountIndex();

        // Try atomic in-place edit on existing event to avoid duplicate risk [P2-03]
        if (data.eventId && isValidEventId(data.eventId)) {
          try {
            logger.info('BackgroundEventMove', `Attempting atomic in-place reschedule for event ${data.eventId} on account ${accountIndex}`);
            const editUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(data.eventId)}`;
            await bgWindow.loadURL(editUrl);

            const effectiveStart = data.payload.startTime || data.payload.time;
            await bgWindow.webContents.executeJavaScript(
              buildInPlaceRescheduleScript(data.payload.date, effectiveStart, data.payload.endTime)
            );

            const savedInPlace = await waitForEventEditExit(bgWindow, 4500);
            if (!savedInPlace) {
              throw new Error('Google Calendar remained on /eventedit after in-place reschedule');
            }
            await new Promise((r) => setTimeout(r, 500));

            editedInPlace = true;
            logger.info('BackgroundEventMove', `Atomic in-place reschedule succeeded for ${data.eventId}`);
          } catch (inPlaceErr: any) {
            logger.warn('BackgroundEventMove', `In-place edit failed, falling back to safe recreate: ${inPlaceErr.message}`);
          }
        }

        if (!editedInPlace) {
          // Fallback: Create new event first, and only delete old on success
          const { targetUrl } = formatAcademicEvent(data.payload, accountIndex);
          const isEntrega = data.payload.type === 'ENTREGA';
          await bgWindow.loadURL(targetUrl);

          await bgWindow.webContents.executeJavaScript(buildSaveEventScript(isEntrega));

          const fallbackSaved = await waitForEventEditExit(bgWindow, 4500);
          if (!fallbackSaved) {
            throw new Error('Fallback event creation was not confirmed by Google Calendar');
          }

          // Delete old event ONLY after new event is confirmed saved
          if (data.eventId && isValidEventId(data.eventId)) {
            try {
              const deleteUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(data.eventId)}`;
              await bgWindow.loadURL(deleteUrl);
              await bgWindow.webContents.executeJavaScript(buildDeleteEventWindowScript());
              logger.info('BackgroundEventMove', `Old event ${data.eventId} deleted successfully`);
            } catch (deleteOldErr: any) {
              logger.warn('BackgroundEventMove', `New event created successfully, but deleting old event ${data.eventId} failed: ${deleteOldErr.message}`);
              return { success: true, warning: 'Event rescheduled, but could not delete original instance' };
            }
          }
        }

        return { success: true };
      } catch (err: any) {
        logger.error('BackgroundEventMove', 'Failed to move event in background: ' + err.message, err);
        return { success: false, error: err.message };
      } finally {
        if (!bgWindow.isDestroyed()) {
          bgWindow.destroy();
        }
      }
    });
  });

  // Sync event notes with Google Calendar event cloud description [P2-01]
  ipcMain.handle('update-event-description-background', async (event, data: { eventId?: string; eventTitle?: string; description: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    return bgTaskQueue.enqueue(async () => {
      const eventId = data?.eventId;
      const description = typeof data?.description === 'string' ? data.description.slice(0, 5000) : '';

      if (!eventId || !isValidEventId(eventId)) {
        logger.warn('BackgroundEventDescUpdate', 'Invalid or missing eventId: ' + eventId);
        return { success: false, error: 'Invalid or missing eventId' };
      }

      const accountIndex = getActiveAccountIndex();
      logger.info('BackgroundEventDescUpdate', `Syncing description for event ${eventId} on account index ${accountIndex}`);
      const targetUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(eventId)}`;

      const bgWindow = createBackgroundAutomationWindow(customSession, 1024, 768);

      try {
        await bgWindow.loadURL(targetUrl);
        await bgWindow.webContents.executeJavaScript(buildUpdateDescriptionScript(description));

        const updated = await waitForEventEditExit(bgWindow, 4000);
        if (!updated) {
          logger.error('BackgroundEventDescUpdate', `Description save was not confirmed for event ${eventId}`);
          return { success: false, error: 'Google Calendar did not confirm description update' };
        }

        logger.info('BackgroundEventDescUpdate', `Description updated successfully for event ${eventId}`);
        return { success: true };
      } catch (err: any) {
        logger.error('BackgroundEventDescUpdate', 'Failed to update description: ' + err.message, err);
        return { success: false, error: err.message };
      } finally {
        if (!bgWindow.isDestroyed()) {
          bgWindow.destroy();
        }
      }
    });
  });

  ipcMain.handle('ensure-academic-calendars-background', async (event, calendarNames?: string[]) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    return bgTaskQueue.enqueue(async () => {
      const namesToCreate = validateCalendarNames(calendarNames);
      const created: string[] = [];
      const failed: string[] = [];

      let bgWindow: BrowserWindow | null = null;
      const accountIndex = getActiveAccountIndex();
      try {
        for (const calName of namesToCreate) {
          // Prevent duplicate creation: check if calendar already exists in active mainWindow DOM
          let alreadyExists = false;
          if (mainWindow && !mainWindow.isDestroyed()) {
            try {
              alreadyExists = await mainWindow.webContents.executeJavaScript(buildCheckCalendarExistsScript(calName));
            } catch (_) {}
          }

          if (alreadyExists) {
            logger.info('EnsureAcademicCalendars', `Secondary calendar "${calName}" already exists. Skipping.`);
            created.push(calName);
            continue;
          }

          try {
            if (!bgWindow || bgWindow.isDestroyed()) {
              bgWindow = createBackgroundAutomationWindow(customSession, 1024, 768);
            } else {
              // Reset document state between calendar creations so no stale form state carries over
              await bgWindow.loadURL('about:blank');
            }
            await bgWindow.loadURL(`https://calendar.google.com/calendar/u/${accountIndex}/r/settings/createcalendar`);
            await bgWindow.webContents.executeJavaScript(buildCreateCalendarScript(calName));
            created.push(calName);
          } catch (err: any) {
            logger.warn('EnsureAcademicCalendars', `Failed to create calendar "${calName}": ${err.message}`);
            failed.push(calName);
            // Discard broken/aborted window so subsequent calendars start from a clean BrowserWindow
            if (bgWindow && !bgWindow.isDestroyed()) {
              bgWindow.destroy();
            }
            bgWindow = null;
          }
        }
      } finally {
        if (bgWindow && !bgWindow.isDestroyed()) {
          bgWindow.destroy();
        }
      }
      return {
        success: failed.length === 0,
        created,
        failed,
        error: failed.length > 0 ? `No se pudieron crear: ${failed.join(', ')}` : undefined
      };
    }, 'Creando calendarios académicos');
  });

  // Unified edit (Type Exam<->Entrega, Subject, Title, Date, Time, Notes) with safe non-duplicate fallback
  ipcMain.handle(
    'edit-academic-event-background',
    async (event, data: { eventId?: string; payload: AcademicEventPayload; previousType?: string }) => {
      if (!isAuthorizedIpcSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
      }
      return bgTaskQueue.enqueue(async () => {
        const validation = validateAcademicEventPayload(data?.payload);
        if (!validation.valid) {
          logger.error('BackgroundEventEdit', 'Validation failed: ' + validation.errors.join('; '));
          return { success: false, error: validation.errors.join('; ') };
        }

        const accountIndex = getActiveAccountIndex();
        const formatted = formatAcademicEvent(data.payload, accountIndex);
        const isEntrega = data.payload.type === 'ENTREGA';
        const changeCalendar = Boolean(data.previousType && data.previousType !== data.payload.type);

        const bgWindow = createBackgroundAutomationWindow(customSession, 1024, 768);

        try {
          let editedInPlace = false;
          if (data.eventId && isValidEventId(data.eventId)) {
            try {
              const editUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(data.eventId)}`;
              await bgWindow.loadURL(editUrl);
              const effectiveStart = data.payload.startTime || data.payload.time;
              await bgWindow.webContents.executeJavaScript(
                buildUnifiedEditEventScript(
                  formatted.fullTitle,
                  data.payload.date,
                  effectiveStart,
                  data.payload.endTime,
                  data.payload.description,
                  isEntrega,
                  changeCalendar
                )
              );
              const saved = await waitForEventEditExit(bgWindow, 5500);
              if (!saved) {
                throw new Error('Google Calendar remained on /eventedit after unified edit');
              }
              await new Promise((r) => setTimeout(r, 650));
              editedInPlace = true;
            } catch (inPlaceErr: any) {
              logger.warn('BackgroundEventEdit', `In-place unified edit fallback triggered: ${inPlaceErr.message}`);
            }
          }

          if (!editedInPlace) {
            // Safe recreate fallback: create new first, delete old ONLY after new is confirmed saved
            await bgWindow.loadURL(formatted.targetUrl);
            await bgWindow.webContents.executeJavaScript(buildSaveEventScript(isEntrega));
            const saved = await waitForEventEditExit(bgWindow, 6500);
            if (!saved) {
              throw new Error('Fallback event creation was not confirmed by Google Calendar');
            }
            await new Promise((r) => setTimeout(r, 650));

            if (data.eventId && isValidEventId(data.eventId)) {
              try {
                const deleteUrl = `https://calendar.google.com/calendar/u/${accountIndex}/r/eventedit/${encodeURIComponent(data.eventId)}`;
                await bgWindow.loadURL(deleteUrl);
                await bgWindow.webContents.executeJavaScript(buildDeleteEventWindowScript());
              } catch (delErr: any) {
                logger.warn('BackgroundEventEdit', `New event saved, failed to remove original: ${delErr.message}`);
                return { success: true, warning: 'Evento actualizado, pero no se pudo eliminar la copia anterior' };
              }
            }
          }

          return { success: true };
        } catch (err: any) {
          logger.error('BackgroundEventEdit', 'Unified edit failed: ' + err.message, err);
          return { success: false, error: err.message };
        } finally {
          if (!bgWindow.isDestroyed()) {
            bgWindow.destroy();
          }
        }
      }, `Guardando "${data?.payload?.title || 'evento'}"`);
    }
  );

  ipcMain.handle('take-debug-screenshot', async (event, filePath: string) => {
    if (!isDebugMode()) {
      return { success: false, error: 'Debug screenshots are disabled in production' };
    }
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    const safePath = resolveSafeDebugScreenshotPath(filePath);
    if (!safePath) {
      return { success: false, error: 'Invalid or disallowed screenshot output path' };
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      const image = await mainWindow.webContents.capturePage();
      fs.mkdirSync(path.dirname(safePath), { recursive: true });
      fs.writeFileSync(safePath, image.toPNG());
      logger.info('Screenshot', `Captured window to ${safePath}`);
      return { success: true, filePath: safePath };
    }
    return { success: false, error: 'No main window' };
  });

  // ===== 226: Encrypted Gemini API Key Storage (Windows DPAPI via Electron safeStorage) =====
  const getSecretsDir = () => path.join(app.getPath('userData'), 'secrets');
  const getBackupsDir = () => path.join(app.getPath('userData'), 'backups');

  ipcMain.handle('secure-api-key-set', async (event, data: { accountKey?: string; apiKey: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        return { success: false, available: false, error: 'OS encryption unavailable' };
      }
      const accountKey = typeof data?.accountKey === 'string' && data.accountKey ? data.accountKey : `u${getActiveAccountIndex()}`;
      const apiKey = typeof data?.apiKey === 'string' ? data.apiKey.trim() : '';
      saveEncryptedSecret(getSecretsDir(), accountKey, apiKey, (val) => safeStorage.encryptString(val));
      return { success: true, encrypted: true };
    } catch (err: any) {
      logger.error('SecureStorage', 'Failed to encrypt API key: ' + err.message);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('secure-api-key-get', async (event, data?: { accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, apiKey: '', error: 'Unauthorized IPC sender' };
    }
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        return { success: false, available: false, apiKey: '' };
      }
      const accountKey = typeof data?.accountKey === 'string' && data.accountKey ? data.accountKey : `u${getActiveAccountIndex()}`;
      const apiKey = readEncryptedSecret(getSecretsDir(), accountKey, (buf) => safeStorage.decryptString(buf));
      return { success: true, encrypted: true, apiKey };
    } catch (err: any) {
      logger.error('SecureStorage', 'Failed to decrypt API key: ' + err.message);
      return { success: false, apiKey: '', error: err.message };
    }
  });

  ipcMain.handle('secure-api-key-delete', async (event, data?: { accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    try {
      const accountKey = typeof data?.accountKey === 'string' && data.accountKey ? data.accountKey : `u${getActiveAccountIndex()}`;
      deleteEncryptedSecret(getSecretsDir(), accountKey);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('secure-api-key-status', async (event, data?: { accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { available: false, encrypted: false, hasKey: false };
    }
    try {
      const available = safeStorage.isEncryptionAvailable();
      const accountKey = typeof data?.accountKey === 'string' && data.accountKey ? data.accountKey : `u${getActiveAccountIndex()}`;
      const hasKey = available && hasEncryptedSecret(getSecretsDir(), accountKey);
      return { available, encrypted: hasKey, hasKey };
    } catch {
      return { available: false, encrypted: false, hasKey: false };
    }
  });

  // ===== 225: Rotating Automatic Backups on Disk (Account-Isolated) =====
  ipcMain.handle('save-auto-backup', async (event, payload: string | { jsonContent: string; accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { saved: false, skippedDuplicate: false, count: 0, totalBytes: 0, error: 'Unauthorized IPC sender' };
    }
    try {
      const jsonContent = typeof payload === 'string' ? payload : payload?.jsonContent;
      const accountKey =
        typeof payload === 'object' && payload && typeof payload.accountKey === 'string' && payload.accountKey.trim()
          ? payload.accountKey
          : `u${getActiveAccountIndex()}`;
      const accountDir = getAccountBackupsDir(getBackupsDir(), accountKey);
      return saveRotatingAutoBackup(accountDir, jsonContent);
    } catch (err: any) {
      logger.warn('AutoBackup', 'Failed to save rotating backup: ' + err.message);
      return { saved: false, skippedDuplicate: false, count: 0, totalBytes: 0, error: err.message };
    }
  });

  ipcMain.handle('get-auto-backup-info', async (event, data?: { accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { count: 0, totalBytes: 0, dirPath: '', latestAt: null };
    }
    const accountKey =
      typeof data?.accountKey === 'string' && data.accountKey.trim()
        ? data.accountKey
        : `u${getActiveAccountIndex()}`;
    return getAutoBackupStats(getAccountBackupsDir(getBackupsDir(), accountKey));
  });

  ipcMain.handle('open-auto-backups-folder', async (event, data?: { accountKey?: string }) => {
    if (!isAuthorizedIpcSender(event)) {
      return { success: false };
    }
    try {
      const accountKey =
        typeof data?.accountKey === 'string' && data.accountKey.trim()
          ? data.accountKey
          : `u${getActiveAccountIndex()}`;
      const dir = getAccountBackupsDir(getBackupsDir(), accountKey);
      fs.mkdirSync(dir, { recursive: true });
      await shell.openPath(dir);
      return { success: true, dirPath: dir };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  // ===== 083: Integrated Coolors.co Palette Picker Window =====
  let activeCoolorsPickerWin: BrowserWindow | null = null;
  let activeCoolorsPickerPromise: Promise<{ installed: boolean; name?: string; colors?: string[] }> | null = null;

  ipcMain.handle('open-coolors-picker', async (event) => {
    if (!isAuthorizedIpcSender(event)) {
      return { installed: false, error: 'Unauthorized IPC sender' };
    }
    if (activeCoolorsPickerWin && !activeCoolorsPickerWin.isDestroyed() && activeCoolorsPickerPromise) {
      if (activeCoolorsPickerWin.isMinimized()) activeCoolorsPickerWin.restore();
      activeCoolorsPickerWin.focus();
      return activeCoolorsPickerPromise;
    }

    const pickerPromise = new Promise<{ installed: boolean; name?: string; colors?: string[] }>((resolve) => {
      let settled = false;
      const finish = (res: { installed: boolean; name?: string; colors?: string[] }) => {
        if (settled) return;
        settled = true;
        activeCoolorsPickerWin = null;
        activeCoolorsPickerPromise = null;
        resolve(res);
      };

      const isAllowedCoolorsUrl = (urlStr: string): boolean => {
        try {
          const parsed = new URL(urlStr);
          return parsed.protocol === 'https:' && (parsed.hostname === 'coolors.co' || parsed.hostname === 'www.coolors.co');
        } catch {
          return false;
        }
      };

      const coolorsSession = session.fromPartition('coolors_picker_isolated');
      coolorsSession.setPermissionRequestHandler((_wc, _perm, callback) => callback(false));
      coolorsSession.setPermissionCheckHandler(() => false);

      const pickerWin = new BrowserWindow({
        width: 1120,
        height: 740,
        title: 'Cursa — Generador y Paletas de Coolors.co',
        parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
        autoHideMenuBar: true,
        backgroundColor: '#181a20',
        webPreferences: {
          session: coolorsSession,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      });
      activeCoolorsPickerWin = pickerWin;

      const injectDock = () => {
        if (pickerWin.isDestroyed()) return;
        const currentUrl = pickerWin.webContents.getURL() || '';
        if (!isAllowedCoolorsUrl(currentUrl)) return;
        const script = `(() => {
          if (window.__cursaCoolorsDockActive) return;
          window.__cursaCoolorsDockActive = true;

          const rgbToHex = (rgb) => {
            const m = String(rgb || '').match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i);
            if (!m) return null;
            const hex = [m[1], m[2], m[3]].map((n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0')).join('');
            return '#' + hex.toUpperCase();
          };

          const extractColorsFromUrl = (url) => {
            try {
              const m = String(url || '').match(/coolors\\.co\\/(?:palette\\/|generate\\/)?([0-9a-fA-F]{6}(?:-[0-9a-fA-F]{6})+)/i);
              if (!m) return [];
              return m[1].split('-').slice(0, 10).map((h) => '#' + h.toUpperCase());
            } catch (_) {
              return [];
            }
          };

          const extractColorsFromElement = (el) => {
            if (!el) return [];
            const links = el.querySelectorAll ? Array.from(el.querySelectorAll('a[href]')) : [];
            for (const a of links) {
              const href = a.getAttribute('href') || '';
              const m = href.match(/(?:palette\\/|coolors\\.co\\/)([0-9a-fA-F]{6}(?:-[0-9a-fA-F]{6})+)/i);
              if (m) return m[1].split('-').slice(0, 10).map((h) => '#' + h.toUpperCase());
            }
            const found = [];
            const seen = new Set();
            const textMatches = (el.textContent || '').match(/\\b[0-9A-Fa-f]{6}\\b/g) || [];
            for (const t of textMatches) {
              const hx = '#' + t.toUpperCase();
              if (!seen.has(hx)) {
                seen.add(hx);
                found.push(hx);
              }
              if (found.length >= 10) break;
            }
            if (found.length >= 2) return found;

            const nodes = el.querySelectorAll ? Array.from(el.querySelectorAll('[style*="background"]')) : [];
            for (const n of nodes) {
              const hx = rgbToHex(n.style.backgroundColor || getComputedStyle(n).backgroundColor);
              if (hx && hx !== '#FFFFFF' && hx !== '#000000' && !seen.has(hx)) {
                seen.add(hx);
                found.push(hx);
              }
              if (found.length >= 10) break;
            }
            return found.length >= 2 ? found : [];
          };

          const randomPastelHex = () => {
            const h = Math.floor(Math.random() * 360);
            const s = 45 + Math.floor(Math.random() * 30);
            const l = 55 + Math.floor(Math.random() * 25);
            const s1 = s / 100;
            const l1 = l / 100;
            const k = (n) => (n + h / 30) % 12;
            const a = s1 * Math.min(l1, 1 - l1);
            const f = (n) => Math.round(255 * (l1 - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
            return [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toLowerCase();
          };

          let pickedColors = [];
          let extraHarmonicColors = [];
          let desiredCount = 5;

          const hexToHsl = (hex) => {
            const clean = hex.replace('#', '');
            const r = parseInt(clean.slice(0, 2), 16) / 255;
            const g = parseInt(clean.slice(2, 4), 16) / 255;
            const b = parseInt(clean.slice(4, 6), 16) / 255;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            let h = 0, s = 0;
            const l = (max + min) / 2;
            if (max !== min) {
              const d = max - min;
              s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
              if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
              else if (max === g) h = ((b - r) / d + 2) * 60;
              else h = ((r - g) / d + 4) * 60;
            }
            return [h, s * 100, l * 100];
          };

          const hslToHex = (h, s, l) => {
            const h1 = ((h % 360) + 360) % 360;
            const s1 = Math.max(25, Math.min(82, s)) / 100;
            const l1 = Math.max(38, Math.min(78, l)) / 100;
            const k = (n) => (n + h1 / 30) % 12;
            const a = s1 * Math.min(l1, 1 - l1);
            const f = (n) => Math.round(255 * (l1 - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
            return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
          };

          const buildHarmonicExtras = (baseColors, needed) => {
            if (needed <= 0 || baseColors.length === 0) return [];
            const hsls = baseColors.map(hexToHsl);
            const avgS = hsls.reduce((acc, x) => acc + x[1], 0) / hsls.length;
            const avgL = hsls.reduce((acc, x) => acc + x[2], 0) / hsls.length;
            const existingHues = hsls.map((x) => x[0]);
            const extras = [];
            for (let i = 0; i < needed; i++) {
              // Pick hue farthest from existing hues for visual distinctness
              let bestHue = (existingHues[0] + 137.5 * (i + 1)) % 360;
              let bestDist = -1;
              for (let cand = 0; cand < 360; cand += 12) {
                const minDist = Math.min(...existingHues.map((eh) => {
                  const d = Math.abs(cand - eh) % 360;
                  return Math.min(d, 360 - d);
                }));
                if (minDist > bestDist) {
                  bestDist = minDist;
                  bestHue = cand;
                }
              }
              existingHues.push(bestHue);
              const lJitter = ((i % 2 === 0 ? 1 : -1) * 5);
              extras.push(hslToHex(bestHue, avgS, avgL + lJitter));
            }
            return extras;
          };

          let lastBaseSignature = '';

          const resizeGeneratorColors = (targetCount) => {
            desiredCount = Math.max(2, Math.min(10, targetCount));
            const current = extractColorsFromUrl(window.location.href).map((c) => c.slice(1).toLowerCase());
            // Coolors free plan supports up to 5 colors in the generator; keep Coolors <= 5
            // and synthesize any extra colors (6..10) harmonically inside Cursa's dock.
            const coolorsTarget = Math.min(5, desiredCount);
            if (current.length >= 2 && current.length !== coolorsTarget) {
              const next = current.slice(0, coolorsTarget);
              while (next.length < coolorsTarget) {
                next.push(randomPastelHex());
              }
              window.location.href = 'https://coolors.co/' + next.join('-');
              return;
            }
            lastBaseSignature = '';
            syncState();
          };

          const getBaseColors = () => {
            const fromUrl = extractColorsFromUrl(window.location.href);
            if (fromUrl.length >= 2) {
              return fromUrl;
            }
            const modal = document.querySelector('[role="dialog"], [class*="modal_content" i], [class*="palette-modal" i], [class*="quick-view" i]');
            if (modal && !modal.closest('#cursa-coolors-dock')) {
              const fromModal = extractColorsFromElement(modal);
              if (fromModal.length >= 2) return fromModal;
            }
            return pickedColors;
          };

          const getActiveColors = () => {
            const base = getBaseColors();
            if (base.length < 2) return [];
            if (desiredCount <= base.length) {
              return base.slice(0, desiredCount);
            }
            const sig = base.join(',') + '|' + desiredCount;
            if (sig !== lastBaseSignature) {
              lastBaseSignature = sig;
              extraHarmonicColors = buildHarmonicExtras(base, desiredCount - base.length);
            }
            return base.concat(extraHarmonicColors);
          };

          // Capture clicked palette cards on the Palettes explorer page
          document.addEventListener('click', (ev) => {
            const t = ev.target;
            if (!t || (t.closest && t.closest('#cursa-coolors-dock'))) return;
            const card = t.closest ? t.closest('[class*="palette_card" i], [class*="palette-card" i], article, [data-palette], a[href*="/palette/"]') : null;
            if (card) {
              const cols = extractColorsFromElement(card);
              if (cols.length >= 2) {
                pickedColors = cols;
                syncState();
              }
            }
          }, true);

          const ensureDock = () => {
            let dock = document.getElementById('cursa-coolors-dock');
            if (!dock) {
              dock = document.createElement('div');
              dock.id = 'cursa-coolors-dock';
              dock.style.cssText = [
                'position:fixed',
                'bottom:16px',
                'left:50%',
                'transform:translateX(-50%)',
                'z-index:2147483647',
                'background:rgba(24,26,32,0.96)',
                'backdrop-filter:blur(12px)',
                'color:#f3f4f6',
                'border:1px solid rgba(138,180,248,0.35)',
                'border-radius:16px',
                'padding:10px 14px',
                'display:flex',
                'align-items:center',
                'gap:12px',
                'box-shadow:0 14px 40px rgba(0,0,0,0.5)',
                'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
                'max-width:96vw',
                'box-sizing:border-box'
              ].join(';');

              dock.innerHTML =
                '<div style="display:flex;align-items:center;gap:6px;padding-right:10px;border-right:1px solid rgba(255,255,255,0.12);">' +
                  '<strong style="color:#8ab4f8;font-size:13px;white-space:nowrap;">🎓 Cursa</strong>' +
                  '<button id="cursa-coolors-go-gen" type="button" style="height:28px;padding:0 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:#252932;color:#e5e7eb;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;">🎲 Generador</button>' +
                  '<button id="cursa-coolors-go-exp" type="button" style="height:28px;padding:0 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:#252932;color:#e5e7eb;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;">🎨 Paletas</button>' +
                  '<div id="cursa-coolors-count-box" style="display:inline-flex;align-items:center;gap:2px;background:#101217;border:1px solid rgba(255,255,255,0.16);border-radius:8px;padding:0 4px;height:28px;" title="Número de colores en el generador">' +
                    '<button id="cursa-coolors-minus" type="button" style="width:22px;height:22px;border:none;background:transparent;color:#e5e7eb;font-size:14px;font-weight:700;cursor:pointer;">−</button>' +
                    '<span id="cursa-coolors-count-val" style="font-size:11.5px;font-weight:700;color:#8ab4f8;min-width:34px;text-align:center;white-space:nowrap;">5 col</span>' +
                    '<button id="cursa-coolors-plus" type="button" style="width:22px;height:22px;border:none;background:transparent;color:#e5e7eb;font-size:14px;font-weight:700;cursor:pointer;">+</button>' +
                  '</div>' +
                '</div>' +
                '<div id="cursa-coolors-swatches" style="display:flex;align-items:center;gap:5px;min-width:110px;"></div>' +
                '<div id="cursa-coolors-actions" style="display:none;align-items:center;gap:8px;">' +
                  '<input id="cursa-coolors-name" type="text" value="Mi Paleta Coolors" placeholder="Nombre de paleta" style="height:30px;width:140px;padding:0 9px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:#101217;color:#ffffff;font-size:12px;outline:none;" />' +
                  '<button id="cursa-coolors-install-btn" type="button" style="height:30px;padding:0 13px;border-radius:8px;border:none;background:#2563eb;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;box-shadow:0 2px 8px rgba(37,99,235,0.4);">✨ Instalar en Cursa</button>' +
                '</div>';

              (document.documentElement || document.body).appendChild(dock);

              const genBtn = document.getElementById('cursa-coolors-go-gen');
              if (genBtn) genBtn.onclick = () => { pickedColors = []; window.location.href = 'https://coolors.co/generate'; };
              const expBtn = document.getElementById('cursa-coolors-go-exp');
              if (expBtn) expBtn.onclick = () => { pickedColors = []; window.location.href = 'https://coolors.co/palettes/trending'; };
              const minusBtn = document.getElementById('cursa-coolors-minus');
              if (minusBtn) minusBtn.onclick = () => resizeGeneratorColors(desiredCount - 1);
              const plusBtn = document.getElementById('cursa-coolors-plus');
              if (plusBtn) plusBtn.onclick = () => resizeGeneratorColors(desiredCount + 1);

              const nameInput = document.getElementById('cursa-coolors-name');
              if (nameInput) {
                nameInput.addEventListener('keydown', (ev) => { ev.stopPropagation(); });
                nameInput.addEventListener('keyup', (ev) => { ev.stopPropagation(); });
              }

              const installBtn = document.getElementById('cursa-coolors-install-btn');
              if (installBtn) {
                installBtn.onclick = () => {
                  const latest = getActiveColors();
                  if (latest.length < 2) return;
                  const inp = document.getElementById('cursa-coolors-name');
                  const name = (inp && inp.value ? inp.value : 'Coolors').trim();
                  console.log('__CURSA_COOLORS_INSTALL__:' + JSON.stringify({ name, colors: latest }));
                };
              }
            }
            return dock;
          };

          let lastKey = '';
          const syncState = () => {
            ensureDock();
            const colors = getActiveColors();
            const countValEl = document.getElementById('cursa-coolors-count-val');
            if (countValEl) countValEl.textContent = desiredCount + ' col';

            const key = colors.join(',');
            if (key === lastKey) return;
            lastKey = key;
            const swatchesEl = document.getElementById('cursa-coolors-swatches');
            const actionsEl = document.getElementById('cursa-coolors-actions');
            if (!swatchesEl || !actionsEl) return;

            if (colors.length >= 2) {
              swatchesEl.innerHTML =
                colors.map((c) => '<span title="' + c + '" style="width:20px;height:20px;border-radius:6px;background:' + c + ';border:1px solid rgba(255,255,255,0.3);display:inline-block;flex-shrink:0;"></span>').join('');
              actionsEl.style.display = 'flex';
            } else {
              swatchesEl.innerHTML = '<span style="font-size:12px;color:#d1d5db;white-space:nowrap;">Haz clic en cualquier paleta o pulsa <b>Espacio</b> en el Generador</span>';
              actionsEl.style.display = 'none';
            }
          };

          syncState();
          setInterval(syncState, 300);
        })();`;
        pickerWin.webContents.executeJavaScript(script).catch(() => {});
      };

      pickerWin.webContents.setWindowOpenHandler(({ url }) => {
        if (url && isAllowedCoolorsUrl(url)) {
          pickerWin.loadURL(url).catch(() => {});
        } else if (isSafeExternalUrl(url)) {
          shell.openExternal(url);
        }
        return { action: 'deny' };
      });

      pickerWin.webContents.on('will-navigate', (navEvent, navUrl) => {
        if (!isAllowedCoolorsUrl(navUrl)) {
          navEvent.preventDefault();
          if (isSafeExternalUrl(navUrl)) {
            shell.openExternal(navUrl);
          }
        }
      });

      pickerWin.webContents.on('will-redirect', (redirEvent, redirUrl) => {
        if (!isAllowedCoolorsUrl(redirUrl)) {
          redirEvent.preventDefault();
          if (isSafeExternalUrl(redirUrl)) {
            shell.openExternal(redirUrl);
          }
        }
      });

      pickerWin.webContents.on('console-message', (_ev, _level, message) => {
        const currentUrl = pickerWin.webContents.getURL() || '';
        if (!isAllowedCoolorsUrl(currentUrl)) return;
        if (typeof message === 'string' && message.startsWith('__CURSA_COOLORS_INSTALL__:')) {
          try {
            const payload = JSON.parse(message.slice('__CURSA_COOLORS_INSTALL__:'.length));
            const name =
              typeof payload?.name === 'string' && payload.name.trim()
                ? payload.name.trim().slice(0, 48)
                : 'Coolors';
            const rawColors = Array.isArray(payload?.colors)
              ? payload.colors.filter((c: unknown) => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c))
              : [];
            if (rawColors.length >= 2) {
              finish({ installed: true, name, colors: rawColors });
              if (!pickerWin.isDestroyed()) pickerWin.close();
            }
          } catch (_) {}
        }
      });

      pickerWin.webContents.on('did-finish-load', injectDock);
      pickerWin.webContents.on('did-navigate', injectDock);
      pickerWin.on('closed', () => finish({ installed: false }));

      pickerWin.loadURL('https://coolors.co/generate').catch(() => finish({ installed: false }));
    });
    activeCoolorsPickerPromise = pickerPromise;
    return pickerPromise;
  });
}

export function createMainWindow(): BrowserWindow {
  const customSession = setupSession();
  setupBackgroundEventCreation(customSession);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 960,
    minHeight: 600,
    title: 'Cursa Desktop',
    icon: path.join(__dirname, '../../assets/icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      session: customSession,
      preload: path.join(__dirname, '../preload/bundle.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  // Log all console output from renderer/preload
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[Renderer L${level}] ${message} (${sourceId}:${line})`);
  });

  // Desktop Navigation: DevTools, History Back (Alt + Left / BrowserBack / Esc from eventedit)
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow?.webContents.toggleDevTools();
    } else if (input.key === 'Escape' || (input.alt && input.key === 'ArrowLeft') || input.key === 'BrowserBack') {
      const currentUrl = mainWindow?.webContents.getURL() || '';
      if (currentUrl.includes('/r/eventedit') || currentUrl.includes('/eventedit')) {
        const accountIndex = getActiveAccountIndex();
        mainWindow?.loadURL(`https://calendar.google.com/calendar/u/${accountIndex}/r`);
      } else if (mainWindow?.webContents.canGoBack() && input.key !== 'Escape') {
        mainWindow.webContents.goBack();
      }
    }
  });

  // Handle hardware mouse back button
  (mainWindow as any).on('app-command', (_e: any, cmd: string) => {
    if (cmd === 'browser-backward') {
      const currentUrl = mainWindow?.webContents.getURL() || '';
      if (currentUrl.includes('/r/eventedit') || currentUrl.includes('/eventedit')) {
        const accountIndex = getActiveAccountIndex();
        mainWindow?.loadURL(`https://calendar.google.com/calendar/u/${accountIndex}/r`);
      } else if (mainWindow?.webContents.canGoBack()) {
        mainWindow.webContents.goBack();
      }
    }
  });

  let isAuthFlowActive = false;
  let activeSsoOrigin: string | null = null;

  // Handle external links vs Google sign-in/calendar navigation
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsedUrl = new URL(url);
      const allowedHosts = [
        'calendar.google.com',
        'accounts.google.com',
        'myaccount.google.com',
        'workspace.google.com',
        'ogs.google.com',
        'content.googleapis.com'
      ];

      const isAllowed =
        parsedUrl.protocol === 'https:' &&
        allowedHosts.some(
          (host) => parsedUrl.hostname === host || parsedUrl.hostname.endsWith('.' + host)
        );

      if (isAllowed) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            webPreferences: {
              session: customSession,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true
            }
          }
        };
      }

      // External links open safely in default OS browser
      if (isSafeExternalUrl(url)) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    } catch {
      return { action: 'deny' };
    }
  });

  mainWindow.webContents.on('will-redirect', (event, redirectUrl) => {
    try {
      const parsedUrl = new URL(redirectUrl);
      if (parsedUrl.hostname.includes('workspace.google.com')) {
        event.preventDefault();
        isAuthFlowActive = true;
        activeSsoOrigin = null;
        mainWindow?.loadURL(
          'https://accounts.google.com/ServiceLogin?service=cl&passive=1209600&continue=https://calendar.google.com/calendar/render'
        );
        return;
      }

      if (parsedUrl.hostname === 'accounts.google.com') {
        isAuthFlowActive = true;
        activeSsoOrigin = null;
      }

      const isGoogle = parsedUrl.protocol === 'https:' && isAllowedGoogleHost(parsedUrl.hostname);
      const currentUrl = mainWindow?.webContents.getURL() || '';
      const fromAccountsOrPinnedSso =
        currentUrl.startsWith('https://accounts.google.com') ||
        (activeSsoOrigin !== null && currentUrl.startsWith(activeSsoOrigin));
      const isUniversitySsoRedirect =
        isAuthFlowActive && parsedUrl.protocol === 'https:' && fromAccountsOrPinnedSso;

      if (isUniversitySsoRedirect && !isGoogle) {
        activeSsoOrigin = parsedUrl.origin;
        mainWindow?.setTitle(`Cursa Desktop — Inicio de sesión externo (${parsedUrl.hostname})`);
        return;
      }

      if (!isGoogle) {
        event.preventDefault();
        if (isSafeExternalUrl(redirectUrl)) {
          shell.openExternal(redirectUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  const notifyCalendarLoaded = () => {
    const currentUrl = mainWindow?.webContents.getURL() || '';
    if (currentUrl.includes('workspace.google.com')) {
      isAuthFlowActive = true;
      activeSsoOrigin = null;
      mainWindow?.loadURL(
        'https://accounts.google.com/ServiceLogin?service=cl&passive=1209600&continue=https://calendar.google.com/calendar/render'
      );
    } else if (isTrustedCalendarOrigin(currentUrl)) {
      isAuthFlowActive = false;
      activeSsoOrigin = null;
      mainWindow?.setTitle('Cursa Desktop');
      mainWindow?.webContents.send('init-custom-layer');
    } else if (currentUrl.startsWith('https://accounts.google.com')) {
      isAuthFlowActive = true;
      activeSsoOrigin = null;
      mainWindow?.setTitle('Cursa Desktop — Inicio de sesión (accounts.google.com)');
    }
  };

  mainWindow.webContents.on('did-finish-load', notifyCalendarLoaded);
  mainWindow.webContents.on('did-navigate', notifyCalendarLoaded);
  mainWindow.webContents.on('did-navigate-in-page', notifyCalendarLoaded);

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const parsedUrl = new URL(navigationUrl);
      if (parsedUrl.hostname === 'accounts.google.com') {
        isAuthFlowActive = true;
        activeSsoOrigin = null;
      }

      const isGoogle = parsedUrl.protocol === 'https:' && isAllowedGoogleHost(parsedUrl.hostname);
      const isPinnedSsoOrigin =
        isAuthFlowActive &&
        parsedUrl.protocol === 'https:' &&
        activeSsoOrigin !== null &&
        parsedUrl.origin === activeSsoOrigin;

      if (!isGoogle && !isPinnedSsoOrigin) {
        event.preventDefault();
        if (isSafeExternalUrl(navigationUrl)) {
          shell.openExternal(navigationUrl);
        }
        return;
      }

      // Detect Google account sign-out to clean session state [P1-03]
      if (parsedUrl.pathname.includes('/Logout') || parsedUrl.pathname.includes('/SignOut') || parsedUrl.pathname.includes('/accounts/Logout2')) {
        isAuthFlowActive = true;
        activeSsoOrigin = null;
        logger.info('Auth', 'Detected Google account sign-out navigation. Emitting session reset signal.');
        mainWindow?.webContents.send('user-logged-out');
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.loadURL(GOOGLE_CALENDAR_URL);

  // Automatic recovery if Chromium renderer crashes unexpectedly
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logger.error('MainWindow', `Renderer process gone: reason=${details.reason}, exitCode=${details.exitCode}`);
    if (!getIsQuitting() && details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(GOOGLE_CALENDAR_URL).catch(() => {});
        }
      }, 1000);
    }
  });

  // Passive read-only check for newer GitHub Releases (never auto-downloads unsigned binaries)
  setTimeout(() => {
    checkForGitHubReleaseUpdate(app.getVersion())
      .then((update) => {
        if (update && mainWindow && !mainWindow.isDestroyed()) {
          const url = mainWindow.webContents.getURL() || '';
          if (isTrustedCalendarOrigin(url)) {
            mainWindow.webContents.send('cursa-update-available', update);
          }
        }
      })
      .catch(() => {});
  }, 8000);

  mainWindow.on('close', (event) => {
    if (!getIsQuitting()) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    destroyTray();
  });

  setupTray(mainWindow);

  return mainWindow;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
