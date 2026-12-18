import { contextBridge, ipcRenderer } from 'electron';
import { initCustomLayer, destroyCustomLayer } from '../injected/index';
import { AppState } from '../injected/state';
import { OnboardingModal } from '../injected/ui/onboardingModal';
import { GradesSimulatorView } from '../injected/ui/grades/gradesSimulatorView';
import { GradesModule } from '../injected/ui/grades/gradesModule';
import { clearSessionAccountCache } from '../injected/utils/storage';
import { flushPendingAutoBackup } from '../injected/services/academicPlanService';

function isAllowedPreloadOrigin(): boolean {
  try {
    if (typeof window === 'undefined' || !window.location) return false;
    return (
      window.location.origin === 'https://calendar.google.com' ||
      window.location.protocol === 'file:' ||
      window.location.protocol === 'about:'
    );
  } catch {
    return false;
  }
}

const desktopApi = {
  createAcademicEventBackground: (payload: any) =>
    ipcRenderer.invoke('create-academic-event-background', payload),
  deleteAcademicEventBackground: (eventId: string) =>
    ipcRenderer.invoke('delete-academic-event-background', eventId),
  moveAcademicEventBackground: (data: { eventId?: string; payload: any }) =>
    ipcRenderer.invoke('move-academic-event-background', data),
  editAcademicEventBackground: (data: { eventId?: string; payload: any; previousType?: string }) =>
    ipcRenderer.invoke('edit-academic-event-background', data),
  updateEventDescriptionBackground: (data: { eventId?: string; eventTitle?: string; description: string }) =>
    ipcRenderer.invoke('update-event-description-background', data),
  ensureAcademicCalendarsBackground: (calendarNames?: string[]) =>
    ipcRenderer.invoke('ensure-academic-calendars-background', calendarNames),
  setSecureGeminiKey: (data: { accountKey?: string; apiKey: string }) =>
    ipcRenderer.invoke('secure-api-key-set', data),
  getSecureGeminiKey: (data?: { accountKey?: string }) =>
    ipcRenderer.invoke('secure-api-key-get', data),
  deleteSecureGeminiKey: (data?: { accountKey?: string }) =>
    ipcRenderer.invoke('secure-api-key-delete', data),
  getSecureGeminiKeyStatus: (data?: { accountKey?: string }) =>
    ipcRenderer.invoke('secure-api-key-status', data),
  saveAutoBackup: (payload: string | { jsonContent: string; accountKey?: string }) =>
    ipcRenderer.invoke('save-auto-backup', payload),
  getAutoBackupInfo: (data?: { accountKey?: string }) =>
    ipcRenderer.invoke('get-auto-backup-info', data),
  openAutoBackupsFolder: (data?: { accountKey?: string }) =>
    ipcRenderer.invoke('open-auto-backups-folder', data),
  openCoolorsPicker: () =>
    ipcRenderer.invoke('open-coolors-picker'),
  takeScreenshot: (filePath: string) =>
    ipcRenderer.invoke('take-debug-screenshot', filePath)
};

if (isAllowedPreloadOrigin()) {
  try {
    contextBridge.exposeInMainWorld('gcalDesktopAPI', desktopApi);
    contextBridge.exposeInMainWorld('cursaMountSimulator', (parent: HTMLElement, subject?: string) => {
      const view = GradesSimulatorView.getInstance();
      if (subject) view.setActiveSubject(subject);
      view.mount(parent);
    });
  } catch (_) {}

  (window as any).gcalDesktopAPI = desktopApi;
  (window as any).cursaMountSimulator = (parent: HTMLElement, subject?: string) => {
    const view = GradesSimulatorView.getInstance();
    if (subject) view.setActiveSubject(subject);
    view.mount(parent);
  };
  (window as any).cursaGradesModule = GradesModule.getInstance();
}

function runIfCalendar(): void {
  try {
    if (window.location.origin === 'https://calendar.google.com') {
      initCustomLayer();
    }
  } catch (err) {
    console.error('[Preload] Error initializing custom layer:', err);
  }
}

// 1. Check immediately at document-start
runIfCalendar();

// 2. Check at DOMContentLoaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runIfCalendar, { once: true });
}

// 3. Check at window load
window.addEventListener('load', runIfCalendar, { once: true });

// 4. Listen for main process signal
ipcRenderer.on('init-custom-layer', () => {
  runIfCalendar();
});

// 5. Listen for tab switch signal from system tray
ipcRenderer.on('switch-academic-tab', (_event, tab: any) => {
  try {
    if (tab === 'CLASES' || tab === 'ENTREGAS_EXAMENES' || tab === 'TODO') {
      AppState.getInstance().setActiveTab(tab);
    }
  } catch (err) {
    console.error('[Preload] Error switching tab from tray:', err);
  }
});

// 6. Listen for settings open signal from system tray
ipcRenderer.on('open-academic-settings', () => {
  try {
    OnboardingModal.getInstance().open(true);
  } catch (err) {
    console.error('[Preload] Error opening academic settings from tray:', err);
  }
});

// 7. Listen for Google sign-out signal to clear transient session state
ipcRenderer.on('user-logged-out', () => {
  try {
    flushPendingAutoBackup({ detachUnloadListener: true });
    clearSessionAccountCache();
    destroyCustomLayer();
  } catch (err) {
    console.error('[Preload] Error resetting session state on logout:', err);
  }
});

// 8. Listen for passive GitHub Release update availability notification
ipcRenderer.on('cursa-update-available', (_event, info: { version?: string; releaseUrl?: string }) => {
  try {
    if (!info || !info.version || !info.releaseUrl) return;
    if (!info.releaseUrl.startsWith('https://github.com/dukecorse1972/cursa-calendar/releases/')) return;
    if (window.location.origin !== 'https://calendar.google.com') return;
    const dismissKey = 'cursa_dismissed_update_version';
    if (typeof localStorage !== 'undefined' && localStorage.getItem(dismissKey) === info.version) return;
    if (document.getElementById('cursa-update-banner')) return;

    const banner = document.createElement('div');
    banner.id = 'cursa-update-banner';
    banner.style.cssText = [
      'position:fixed',
      'right:18px',
      'bottom:18px',
      'z-index:2147483640',
      'display:flex',
      'align-items:center',
      'gap:10px',
      'padding:10px 14px',
      'border-radius:12px',
      'background:var(--gcal-surface, #1e293b)',
      'color:var(--gcal-text, #f8fafc)',
      'border:1px solid var(--gcal-accent, #3b82f6)',
      'box-shadow:0 10px 28px rgba(0,0,0,0.35)',
      'font-family:"Google Sans",Roboto,Segoe UI,sans-serif',
      'font-size:12.5px'
    ].join(';');

    const label = document.createElement('span');
    label.textContent = `✨ Cursa v${info.version} disponible`;
    label.style.fontWeight = '600';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.textContent = 'Descargar';
    dlBtn.style.cssText =
      'border:none;border-radius:8px;padding:5px 10px;background:var(--gcal-accent,#2563eb);color:#fff;font-size:12px;font-weight:600;cursor:pointer;';
    dlBtn.addEventListener('click', () => {
      window.open(info.releaseUrl!, '_blank', 'noopener,noreferrer');
      banner.remove();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Recordar más tarde';
    closeBtn.style.cssText =
      'border:none;background:transparent;color:inherit;opacity:0.7;cursor:pointer;font-size:13px;padding:2px 4px;';
    closeBtn.addEventListener('click', () => {
      try {
        localStorage.setItem(dismissKey, info.version!);
      } catch (_) {}
      banner.remove();
    });

    banner.appendChild(label);
    banner.appendChild(dlBtn);
    banner.appendChild(closeBtn);
    document.body.appendChild(banner);
  } catch (_) {}
});
