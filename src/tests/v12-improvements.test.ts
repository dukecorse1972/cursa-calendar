import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
  parseGradeInputValue,
  calculateAccumulatedScore,
  calculateTargetRequiredGrade,
  calculateScenarioSimulation,
  evaluateCutoffs,
  groupGradeItems
} from '../shared/gradesCalculator';
import {
  parsePaletteInput,
  buildCustomPalette,
  getAvailablePalettes,
  canDeletePalette,
  PREDEFINED_PALETTES
} from '../shared/palettes';
import { getTokens } from '../injected/theme/tokens';
import {
  saveEncryptedSecret,
  readEncryptedSecret,
  deleteEncryptedSecret,
  hasEncryptedSecret,
  saveRotatingAutoBackup,
  getAutoBackupStats,
  getAccountBackupsDir
} from '../main/secureStorage';
import { buildUnifiedEditEventScript, buildDeleteEventWindowScript, buildCheckCalendarExistsScript } from '../main/gcalAutomation';
import { GoogleCalendarAdapter } from '../injected/adapter/GoogleCalendarAdapter';
import { pushSubjectGradesVersion, getSubjectGradesHistory, saveSubjectGrades, getSubjectGrades, deleteSubjectGrades } from '../injected/services/gradesStorage';
import { getIsolatedItem, setIsolatedItem, removeIsolatedItem } from '../injected/utils/storage';
import { parseAcademicDateString } from '../injected/utils/dateParsers';
import { sanitizeLogLine, createRotatingFileLogSink } from '../main/fileLogger';
import { FullEditorNavigation } from '../injected/ui/fullEditorNavigation';
import { injectGradesStyles, GRADES_STYLES_ID } from '../injected/ui/grades/gradesStyles';
import { GradesChatModal } from '../injected/ui/grades/gradesChatModal';
import { OnboardingModal } from '../injected/ui/onboardingModal';
import { CalendarPickerMode } from '../injected/ui/grades/calendarPickerMode';
import { ThemeManager } from '../injected/theme/ThemeManager';
import { AcademicPanel } from '../injected/ui/panel';
import { GradesSimulatorView } from '../injected/ui/grades/gradesSimulatorView';
import { setupFocusTrap } from '../injected/utils/dom';
import {
  saveTermSnapshotToArchive,
  flushPendingAutoBackup,
  exportPortableBackup,
  importPortableBackup,
  getAcademicPlan
} from '../injected/services/academicPlanService';
import { isNewerVersion, isTrustedReleaseUrl } from '../main/updateChecker';

// Minimal localStorage polyfill for Node unit tests
function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; }
  };
  return store;
}

describe('27. Cursa v1.2 Improvements Verification Suite', () => {
  it('parseGradeInputValue converts direct item points (2.5 over 3.0 for 30%) and fractions (2.5/3, 14/20)', () => {
    const pts = parseGradeInputValue('2,5', 30, 'pts');
    assert.equal(pts.grade10, 8.33);
    assert.equal(pts.rawScore, 2.5);
    assert.equal(pts.rawMax, 3);

    const frac = parseGradeInputValue('14/20', 25, '10');
    assert.equal(frac.grade10, 7);
    assert.equal(frac.rawScore, 14);
    assert.equal(frac.rawMax, 20);

    const std = parseGradeInputValue('7,85', 50, '10');
    assert.equal(std.grade10, 7.85);

    const empty = parseGradeInputValue('', 30, 'pts');
    assert.equal(empty.grade10, null);
  });

  it('083: parsePaletteInput parses Coolors.co URLs, Color Hunt URLs, and #HEX lists', () => {
    const coolors = parsePaletteInput('https://coolors.co/palette/264653-2a9d8f-e9c46a-f4a261-e76f51');
    assert.deepEqual(coolors, ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51']);

    const colorHunt = parsePaletteInput('https://colorhunt.co/palette/222831393e4600adb5eeeeee');
    assert.deepEqual(colorHunt, ['#222831', '#393E46', '#00ADB5', '#EEEEEE']);

    const hexList = parsePaletteInput('#cdb4db, #ffc8dd, #bde0fe');
    assert.deepEqual(hexList, ['#CDB4DB', '#FFC8DD', '#BDE0FE']);

    assert.equal(parsePaletteInput('not-a-palette'), null);
  });

  it('083: enforces minimum 1 palette at all times when deleting palettes', () => {
    assert.equal(canDeletePalette(2), true);
    assert.equal(canDeletePalette(1), false);
    assert.equal(canDeletePalette(0), false);

    const allIds = PREDEFINED_PALETTES.map((p) => p.id);
    const available = getAvailablePalettes([], allIds);
    assert.equal(available.length, 1);

    const custom = buildCustomPalette('My Coolors', ['#AABBCC', '#112233']);
    assert.equal(custom.colors.length, 2);
  });

  it('084: SEPIA_THEME provides warm matte low-luminance tokens', () => {
    const sepia = getTokens('SEPIA');
    assert.equal(sepia.background, '#e2d8c3');
    assert.equal(sepia.surface, '#eae1ce');
    assert.equal(sepia.text, '#2a231c');
  });

  it('059: subject grades history stores up to 5 independent snapshots', () => {
    installMockLocalStorage();
    for (let i = 1; i <= 7; i++) {
      pushSubjectGradesVersion(
        'Física',
        {
          subjectName: 'Física',
          credits: 6,
          items: [{ id: `i_${i}`, name: `Parcial ${i}`, type: 'EXAMEN', weight: 100, grade: null }],
          updatedAt: Date.now()
        },
        'Gemini IA',
        `Versión ${i}`
      );
    }
    const hist = getSubjectGradesHistory('Física');
    assert.equal(hist.length, 5);
    assert.equal(hist[0].summary, 'Versión 7');
    assert.equal(hist[4].summary, 'Versión 3');
  });

  it('184: pruneStaleDeletedEvents only purges cloudConfirmed entries older than 30 days', () => {
    const store = installMockLocalStorage();
    const now = Date.now();
    const oldMs = now - 35 * 24 * 60 * 60 * 1000;
    const recentMs = now - 5 * 24 * 60 * 60 * 1000;
    store.set(
      'gcal_deleted_events',
      JSON.stringify([
        { id: 'old_confirmed', deletedAt: oldMs, cloudConfirmed: true },
        { id: 'old_unconfirmed', deletedAt: oldMs, cloudConfirmed: false },
        { id: 'recent_confirmed', deletedAt: recentMs, cloudConfirmed: true }
      ])
    );

    const adapter = GoogleCalendarAdapter.getInstance();
    (adapter as any).loadDeletedEventsFromStorage();
    const pruned = adapter.pruneStaleDeletedEvents(now);
    assert.equal(pruned, 1);

    const remaining = JSON.parse(store.get('gcal_deleted_events') || '[]');
    const ids = remaining.map((r: any) => r.id);
    assert.ok(!ids.includes('old_confirmed'));
    assert.ok(ids.includes('old_unconfirmed'));
    assert.ok(ids.includes('recent_confirmed'));
  });

  it('225 & 226: secureStorage encrypts/decrypts secrets and rotates auto-backups atomically', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-v12-test-'));
    try {
      const secretsDir = path.join(tmpDir, 'secrets');
      const backupsDir = path.join(tmpDir, 'backups');

      // Mock reversible encryption (simulating Windows DPAPI safeStorage)
      const enc = (s: string) => Buffer.from(s, 'utf8').reverse();
      const dec = (b: Buffer) => Buffer.from(b).reverse().toString('utf8');

      saveEncryptedSecret(secretsDir, 'dario_uni_es', 'AIzaSyTEST123456', enc);
      assert.equal(hasEncryptedSecret(secretsDir, 'dario_uni_es'), true);
      assert.equal(readEncryptedSecret(secretsDir, 'dario_uni_es', dec), 'AIzaSyTEST123456');
      deleteEncryptedSecret(secretsDir, 'dario_uni_es');
      assert.equal(hasEncryptedSecret(secretsDir, 'dario_uni_es'), false);

      // Rotating auto-backups with deduplication
      const snap1 = JSON.stringify({ schema: 'cursa-portable-backup', exportedAt: '2026-12-01T10:00:00Z', data: 1 });
      const snap1Dup = JSON.stringify({ schema: 'cursa-portable-backup', exportedAt: '2026-12-01T12:00:00Z', data: 1 });

      const r1 = saveRotatingAutoBackup(backupsDir, snap1, '2026-12-01', 3);
      assert.equal(r1.saved, true);
      assert.equal(r1.count, 1);

      const rDup = saveRotatingAutoBackup(backupsDir, snap1Dup, '2026-12-02', 3);
      assert.equal(rDup.saved, false);
      assert.equal(rDup.skippedDuplicate, true);

      // Create 4 distinct snapshots with maxCopies=3 -> rotates down to 3
      for (let d = 2; d <= 5; d++) {
        saveRotatingAutoBackup(
          backupsDir,
          JSON.stringify({ schema: 'cursa-portable-backup', data: d }),
          `2026-12-0${d}`,
          3
        );
      }
      const stats = getAutoBackupStats(backupsDir);
      assert.equal(stats.count, 3);
      assert.ok(stats.totalBytes > 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Unified edit script generates syntactically valid JS respecting R1 (NFD) and R2 (#xCalSel)', () => {
    const script = buildUnifiedEditEventScript('[EXAMEN] Física - Parcial', '2026-12-10', '09:30', '11:30', 'Temas 1-3', false, true);
    assert.ok(script.includes("normalize('NFD')"));
    assert.ok(script.includes('#xCalSel [role="combobox"]'));
    assert.doesNotThrow(() => new Function(script));
  });

  it('080: getAcademicCalendarsHealth detects missing Exámenes/Entregas without touching user data', () => {
    const prevDoc = (globalThis as any).document;
    try {
      const makeRow = (text: string) => ({
        textContent: text,
        getAttribute: () => text
      });
      // Case 1: Only "Matemáticas" and "Entregas" present -> missing "Exámenes"
      (globalThis as any).document = {
        querySelectorAll: () => [makeRow('Matemáticas'), makeRow('Entregas')]
      };
      const adapter = GoogleCalendarAdapter.getInstance();
      const missingExam = adapter.getAcademicCalendarsHealth();
      assert.equal(missingExam.hydrated, true);
      assert.equal(missingExam.hasExamenes, false);
      assert.equal(missingExam.hasEntregas, true);
      assert.deepEqual(missingExam.missing, ['Exámenes']);

      // Case 2: Both present (including accented "Exámenes") -> healthy
      (globalThis as any).document = {
        querySelectorAll: () => [makeRow('Matemáticas'), makeRow('Exámenes'), makeRow('Entregas')]
      };
      const healthy = adapter.getAcademicCalendarsHealth();
      assert.equal(healthy.hydrated, true);
      assert.equal(healthy.hasExamenes, true);
      assert.equal(healthy.hasEntregas, true);
      assert.deepEqual(healthy.missing, []);
    } finally {
      (globalThis as any).document = prevDoc;
    }
  });

  it('P0 [SEC-005]: legacy storage migrates safely to first account without leaking to a second account', () => {
    const store = installMockLocalStorage();
    // Simulate pre-existing legacy user data before account isolation
    store.set('gcal_academic_meta', JSON.stringify({ exam1: { description: 'Temario 1-4' } }));

    // Account A claims legacy data seamlessly (zero data loss)
    const fromA = getIsolatedItem('gcal_academic_meta', 'alice_uni_es');
    assert.ok(fromA && fromA.includes('Temario 1-4'));

    // Account B MUST NOT read Account A's legacy data
    const fromB = getIsolatedItem('gcal_academic_meta', 'bob_gmail_com');
    assert.equal(fromB, null);

    // Account B writing its own data does not affect Account A
    setIsolatedItem('gcal_academic_meta', JSON.stringify({ examB: { description: 'Solo Bob' } }), 'bob_gmail_com');
    assert.ok(getIsolatedItem('gcal_academic_meta', 'alice_uni_es')?.includes('Temario 1-4'));
    assert.ok(getIsolatedItem('gcal_academic_meta', 'bob_gmail_com')?.includes('Solo Bob'));
  });

  it('P0 [SEC-005]: account-isolated backups never overwrite another account on the same day', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-p0-bak-'));
    try {
      const dirA = getAccountBackupsDir(tmpDir, 'alice_uni_es');
      const dirB = getAccountBackupsDir(tmpDir, 'bob_gmail_com');
      assert.notEqual(dirA, dirB);

      const resA = saveRotatingAutoBackup(dirA, JSON.stringify({ schema: 'cursa-portable-backup', owner: 'A' }), '2026-12-08');
      const resB = saveRotatingAutoBackup(dirB, JSON.stringify({ schema: 'cursa-portable-backup', owner: 'B' }), '2026-12-08');
      assert.equal(resA.saved, true);
      assert.equal(resB.saved, true);
      assert.ok(fs.readFileSync(resA.filePath!, 'utf8').includes('"owner":"A"'));
      assert.ok(fs.readFileSync(resB.filePath!, 'utf8').includes('"owner":"B"'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('P0 [SEC-002]: moveAcademicEvent returns false without calling createAcademicEvent when IPC fails', async () => {
    const prevWin = (globalThis as any).window;
    let createCalled = false;
    try {
      (globalThis as any).window = {
        gcalDesktopAPI: {
          moveAcademicEventBackground: async () => ({ success: false, error: 'Network timeout' }),
          createAcademicEventBackground: async () => {
            createCalled = true;
            return { success: true };
          }
        }
      };
      const adapter = GoogleCalendarAdapter.getInstance();
      const ok = await adapter.moveAcademicEvent('evt_123', {
        type: 'EXAMEN',
        subject: 'Física',
        title: 'Final',
        date: '2026-12-15',
        startTime: '09:00',
        endTime: '11:00'
      });
      assert.equal(ok, false);
      assert.equal(createCalled, false);
    } finally {
      (globalThis as any).window = prevWin;
    }
  });

  it('P0 [SEC-002]: buildDeleteEventWindowScript remains syntactically valid with recurring dialog guard', () => {
    const script = buildDeleteEventWindowScript();
    assert.ok(script.includes('todos los eventos'));
    assert.doesNotThrow(() => new Function(script));
  });

  it('P1 [SEC-014]: parseAcademicDateString handles Dec->Jan year rollover without explicit year', () => {
    const dec2026 = new Date(2026, 11, 15); // Dec 15, 2026
    const janExam = parseAcademicDateString('Examen el 18 de enero a las 10:00', 10, 0, dec2026);
    assert.equal(janExam.matchedYear, 2027);
    assert.equal(janExam.isoDate, '2027-01-18');

    const jan2027 = new Date(2027, 0, 5); // Jan 5, 2027
    const decPast = parseAcademicDateString('Entrega el 20 de diciembre', 9, 0, jan2027);
    assert.equal(decPast.matchedYear, 2026);
    assert.equal(decPast.isoDate, '2026-12-20');
  });

  it('P1 [SEC-013]: sanitizeLogLine redacts API keys, tokens and emails and rotates log files', () => {
    const redacted = sanitizeLogLine('Error for student@uni.es using AIzaSyTestKey123456789012345 and Bearer tok_abc123');
    assert.ok(!redacted.includes('student@uni.es'));
    assert.ok(!redacted.includes('AIzaSyTestKey'));
    assert.ok(!redacted.includes('tok_abc123'));
    assert.ok(redacted.includes('[REDACTED_EMAIL]'));
    assert.ok(redacted.includes('[REDACTED_API_KEY]'));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-p1-log-'));
    try {
      const sink = createRotatingFileLogSink(tmpDir, 60);
      sink('first log line with enough length to rotate on next write 1234567890');
      sink('second log line triggers rotation');
      assert.equal(fs.existsSync(path.join(tmpDir, 'cursa.log')), true);
      assert.equal(fs.existsSync(path.join(tmpDir, 'cursa.prev.log')), true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('P1 [SEC-008]: updateChecker semver comparison and trusted release URL validation', () => {
    assert.equal(isNewerVersion('v1.2.1', '1.2.0'), true);
    assert.equal(isNewerVersion('v1.2.2', '1.2.1'), true);
    assert.equal(isNewerVersion('v1.2.2', '1.2.2'), false);
    assert.equal(isNewerVersion('v2.0.0', '1.9.9'), true);
    assert.equal(isNewerVersion('v1.2.0', '1.2.0'), false);
    assert.equal(isNewerVersion('v1.1.9', '1.2.0'), false);
    assert.equal(isTrustedReleaseUrl('https://github.com/dukecorse1972/cursa-calendar/releases/tag/v1.2.1'), true);
    assert.equal(isTrustedReleaseUrl('https://github.com/dukecorse1972/cursa-calendar/releases/tag/v1.2.2'), true);
    assert.equal(isTrustedReleaseUrl('https://evil.example.com/cursa/releases/tag/v1.2.1'), false);
  });

  it('OPT-01a: saveTermSnapshotToArchive does not recursively re-schedule auto-backup and flushes cleanly on destroy', () => {
    const store = new Map<string, string>();
    const prevLocal = (globalThis as any).localStorage;
    const prevWin = (globalThis as any).window;
    const prevSetTimeout = globalThis.setTimeout;
    const prevClearTimeout = globalThis.clearTimeout;

    const scheduledCallbacks: Array<{ id: number; fn: () => void; cleared: boolean }> = [];
    let nextId = 1;
    const backupCalls: Array<{ jsonContent: string; accountKey?: string }> = [];

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).window = {
        location: { pathname: '/calendar/u/0/r' },
        addEventListener: () => {},
        removeEventListener: () => {},
        gcalDesktopAPI: {
          saveAutoBackup: async (payload: { jsonContent: string; accountKey?: string }) => {
            backupCalls.push(payload);
            return { saved: true, skippedDuplicate: false, count: 1, totalBytes: payload.jsonContent.length };
          }
        }
      };
      (globalThis as any).setTimeout = (fn: () => void) => {
        const entry = { id: nextId++, fn, cleared: false };
        scheduledCallbacks.push(entry);
        return entry.id as any;
      };
      (globalThis as any).clearTimeout = (id: any) => {
        const found = scheduledCallbacks.find((c) => c.id === id);
        if (found) found.cleared = true;
      };

      const plan = getAcademicPlan();
      const subjects = [{ name: 'Física', color: '#98D5E8' }];

      // 1. Trigger single snapshot -> schedules exactly 1 timer
      saveTermSnapshotToArchive(plan, subjects, 'mildliner');
      assert.equal(scheduledCallbacks.filter((c) => !c.cleared).length, 1);

      // 2. Fire scheduled timer -> must invoke saveAutoBackup once and NOT re-schedule another timer
      const firstTimer = scheduledCallbacks.find((c) => !c.cleared)!;
      firstTimer.cleared = true;
      firstTimer.fn();
      assert.equal(backupCalls.length, 1);
      assert.equal(scheduledCallbacks.filter((c) => !c.cleared).length, 0);

      // 3. Pending backup before destroy/logout must be flushed immediately (never silently dropped)
      saveTermSnapshotToArchive(plan, [...subjects, { name: 'Química', color: '#A1D0CA' }], 'nord');
      assert.equal(scheduledCallbacks.filter((c) => !c.cleared).length, 1);
      flushPendingAutoBackup({ detachUnloadListener: true });
      assert.equal(backupCalls.length, 2);
      assert.equal(scheduledCallbacks.filter((c) => !c.cleared).length, 0);

      // 4. Subsequent flush is a no-op
      flushPendingAutoBackup({ detachUnloadListener: true });
      assert.equal(backupCalls.length, 2);

      // 5. Exported backup remains valid and importable
      const exported = exportPortableBackup(subjects, 'mildliner');
      assert.equal(scheduledCallbacks.filter((c) => !c.cleared).length, 0);
      const imported = importPortableBackup(JSON.stringify(exported));
      assert.equal(imported.subjects.length, 1);
      assert.equal(imported.subjects[0].name, 'Física');
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).window = prevWin;
      globalThis.setTimeout = prevSetTimeout;
      globalThis.clearTimeout = prevClearTimeout;
    }
  });

  it('OPT-01b: backup fingerprint ignores volatile savedAt but detects any meaningful data change', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-opt01b-'));
    try {
      const base = {
        schema: 'cursa-portable-backup',
        version: '1.1.2',
        exportedAt: '2026-12-18T10:00:00.000Z',
        activePalette: 'mildliner',
        termsArchive: {
          'Y1-P1': {
            termKey: 'Y1-P1',
            year: 1,
            period: 1,
            label: '1º - C1',
            paletteId: 'mildliner',
            subjects: [{ name: 'Álgebra', color: '#98D5E8' }],
            grades: { 'Álgebra': { subjectName: 'Álgebra', credits: 6, items: [{ id: '1', name: 'Final', weight: 100, grade: 7.5 }] } },
            completed: false,
            savedAt: 1000
          }
        }
      };

      const r1 = saveRotatingAutoBackup(tmpDir, JSON.stringify(base), '2026-12-18');
      assert.equal(r1.saved, true);
      assert.equal(r1.skippedDuplicate, false);

      // Only volatile timestamps change -> must deduplicate
      const sameDataNewTimestamps = JSON.parse(JSON.stringify(base));
      sameDataNewTimestamps.exportedAt = '2026-12-18T10:05:00.000Z';
      sameDataNewTimestamps.termsArchive['Y1-P1'].savedAt = 999999;
      const r2 = saveRotatingAutoBackup(tmpDir, JSON.stringify(sameDataNewTimestamps), '2026-12-18');
      assert.equal(r2.saved, false);
      assert.equal(r2.skippedDuplicate, true);

      // Changing completed flag -> must save
      const changedCompleted = JSON.parse(JSON.stringify(sameDataNewTimestamps));
      changedCompleted.termsArchive['Y1-P1'].completed = true;
      const r3 = saveRotatingAutoBackup(tmpDir, JSON.stringify(changedCompleted), '2026-12-18');
      assert.equal(r3.saved, true);
      assert.equal(r3.skippedDuplicate, false);

      // Changing a grade -> must save
      const changedGrade = JSON.parse(JSON.stringify(changedCompleted));
      changedGrade.termsArchive['Y1-P1'].grades['Álgebra'].items[0].grade = 8.2;
      const r4 = saveRotatingAutoBackup(tmpDir, JSON.stringify(changedGrade), '2026-12-18');
      assert.equal(r4.saved, true);
      assert.equal(r4.skippedDuplicate, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('OPT-08a: chipPollInterval skips work while document.hidden and refreshes immediately on visibilitychange', () => {
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;
    const prevSetInterval = globalThis.setInterval;
    const prevClearInterval = globalThis.clearInterval;

    let hiddenFlag = false;
    const pollCbs: Array<() => void> = [];
    const docListeners = new Map<string, Set<() => void>>();

    try {
      (globalThis as any).document = {
        get hidden() { return hiddenFlag; },
        head: { appendChild: () => {} },
        body: { setAttribute: () => {}, appendChild: () => {} },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ id: '', style: {}, setAttribute: () => {}, appendChild: () => {}, remove: () => {} }),
        addEventListener: (ev: string, fn: () => void) => {
          if (!docListeners.has(ev)) docListeners.set(ev, new Set());
          docListeners.get(ev)!.add(fn);
        },
        removeEventListener: (ev: string, fn: () => void) => {
          docListeners.get(ev)?.delete(fn);
        }
      };
      (globalThis as any).window = {
        location: { pathname: '/calendar/u/0/r', href: 'https://calendar.google.com/calendar/u/0/r' },
        getComputedStyle: () => ({ backgroundColor: 'rgb(255,255,255)' })
      };
      (globalThis as any).setInterval = (fn: () => void) => {
        pollCbs.push(fn);
        return 123 as any;
      };
      (globalThis as any).clearInterval = () => {};

      const adapter = GoogleCalendarAdapter.getInstance();
      let enhanceCalls = 0;
      const origEnhance = adapter.enhanceAcademicChips.bind(adapter);
      (adapter as any).enhanceAcademicChips = () => { enhanceCalls++; };
      (adapter as any).renderCalendarHealthBanner = () => {};
      (adapter as any).setupObserver = () => {};

      adapter.init();
      const baseCalls = enhanceCalls;
      assert.equal(pollCbs.length, 1);

      // Visible tick runs
      hiddenFlag = false;
      pollCbs[0]();
      assert.equal(enhanceCalls, baseCalls + 1);

      // Hidden tick skips
      hiddenFlag = true;
      pollCbs[0]();
      assert.equal(enhanceCalls, baseCalls + 1);

      // Restoring visibility refreshes immediately
      hiddenFlag = false;
      for (const fn of docListeners.get('visibilitychange') || []) fn();
      assert.equal(enhanceCalls, baseCalls + 2);

      // Destroy cleans up visibilitychange listener
      (adapter as any).enhanceAcademicChips = origEnhance;
      adapter.destroy();
      assert.equal(docListeners.get('visibilitychange')?.size || 0, 0);
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
      globalThis.setInterval = prevSetInterval;
      globalThis.clearInterval = prevClearInterval;
    }
  });

  it('OPT-08b: FullEditorNavigation runs polling interval only while /r/eventedit is active', () => {
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;
    const prevSetInterval = globalThis.setInterval;
    const prevClearInterval = globalThis.clearInterval;

    let currentPath = '/calendar/u/0/r';
    let activeIntervals = 0;
    let nextTimerId = 1;

    try {
      (globalThis as any).document = {
        hidden: false,
        body: { appendChild: () => {} },
        getElementById: () => null,
        querySelector: () => null,
        createElement: () => ({
          id: '',
          type: '',
          style: {},
          setAttribute: () => {},
          addEventListener: () => {},
          remove: () => {}
        })
      };
      (globalThis as any).window = {
        location: {
          get pathname() { return currentPath; },
          href: 'https://calendar.google.com/calendar/u/0/r'
        },
        addEventListener: () => {},
        removeEventListener: () => {}
      };
      (globalThis as any).setInterval = () => {
        activeIntervals++;
        return nextTimerId++ as any;
      };
      (globalThis as any).clearInterval = () => {
        activeIntervals = Math.max(0, activeIntervals - 1);
      };

      const nav = FullEditorNavigation.getInstance();
      nav.init();
      // Outside /eventedit: zero polling intervals active
      assert.equal(activeIntervals, 0);

      // Enter /r/eventedit via SPA navigation -> update() starts polling
      currentPath = '/calendar/u/0/r/eventedit/abc123';
      nav.update();
      assert.equal(activeIntervals, 1);

      // Repeated update() while still in editor does not duplicate interval
      nav.update();
      assert.equal(activeIntervals, 1);

      // Exit /r/eventedit -> update() stops polling
      currentPath = '/calendar/u/0/r';
      nav.update();
      assert.equal(activeIntervals, 0);

      nav.destroy();
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
      globalThis.setInterval = prevSetInterval;
      globalThis.clearInterval = prevClearInterval;
    }
  });

  it('OPT-02a: storage eliminates redundant DOM queries/writes while preserving strict multi-account isolation on same slot', () => {
    const localMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    const prevLocal = (globalThis as any).localStorage;
    const prevSession = (globalThis as any).sessionStorage;
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;

    let currentEmail: string | null = null;
    let currentPath = '/calendar/u/0/r';
    let qsCalls = 0;
    let sessionWrites = 0;
    let localWrites = 0;

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (localMap.has(k) ? localMap.get(k)! : null),
        setItem: (k: string, v: string) => { localWrites++; localMap.set(k, String(v)); },
        removeItem: (k: string) => localMap.delete(k),
        clear: () => localMap.clear(),
        key: (i: number) => Array.from(localMap.keys())[i] ?? null,
        get length() { return localMap.size; }
      };
      (globalThis as any).sessionStorage = {
        getItem: (k: string) => (sessionMap.has(k) ? sessionMap.get(k)! : null),
        setItem: (k: string, v: string) => { sessionWrites++; sessionMap.set(k, String(v)); },
        removeItem: (k: string) => sessionMap.delete(k),
        clear: () => sessionMap.clear(),
        key: (i: number) => Array.from(sessionMap.keys())[i] ?? null,
        get length() { return sessionMap.size; }
      };
      (globalThis as any).document = {
        querySelector: () => {
          qsCalls++;
          if (!currentEmail) return null;
          return { getAttribute: (attr: string) => (attr === 'data-email' ? currentEmail : null) };
        }
      };
      (globalThis as any).window = {
        location: { get pathname() { return currentPath; } }
      };

      // 1. Late email resolution: starts as u0, then resolves to alice@uni.test
      setIsolatedItem('gcal_test_key', 'u0_val');
      assert.equal(localWrites, 1);
      assert.equal(getIsolatedItem('gcal_test_key'), 'u0_val');

      // 2. Identity resolves to alice@uni.test on /u/0/ -> exactly 1 querySelector per get/remove, 1 sessionStorage write total
      currentEmail = 'alice@uni.test';
      qsCalls = 0;
      sessionWrites = 0;
      setIsolatedItem('gcal_test_key', 'alice_val');
      assert.equal(qsCalls, 1);
      assert.equal(sessionWrites, 1);

      qsCalls = 0;
      assert.equal(getIsolatedItem('gcal_test_key'), 'alice_val');
      assert.equal(qsCalls, 1);
      assert.equal(sessionWrites, 1); // no redundant sessionStorage write

      // 3. Identity changes to bob@uni.test ON THE SAME SLOT (/u/0/) -> immediately isolated
      currentEmail = 'bob@uni.test';
      assert.equal(getIsolatedItem('gcal_test_key'), null);
      setIsolatedItem('gcal_test_key', 'bob_val');
      assert.equal(getIsolatedItem('gcal_test_key'), 'bob_val');

      // 4. Switch back to alice@uni.test -> alice's data intact
      currentEmail = 'alice@uni.test';
      assert.equal(getIsolatedItem('gcal_test_key'), 'alice_val');

      // 5. removeIsolatedItem executes exactly 1 querySelector
      qsCalls = 0;
      removeIsolatedItem('gcal_test_key');
      assert.equal(qsCalls, 1);
      assert.equal(getIsolatedItem('gcal_test_key'), null);

      // 6. No user detected -> setIsolatedItem writes only once (no duplicate mirror write)
      currentEmail = null;
      currentPath = '/other';
      localWrites = 0;
      setIsolatedItem('gcal_plain_key', 'plain');
      assert.equal(localWrites, 1);
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).sessionStorage = prevSession;
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-03: injectGradesStyles avoids rewriting identical CSS but repairs empty or removed style tags', () => {
    const prevDoc = (globalThis as any).document;
    let storedStyleEl: any = null;
    let textContentWrites = 0;

    try {
      (globalThis as any).document = {
        head: {
          appendChild: (el: any) => { storedStyleEl = el; }
        },
        getElementById: (id: string) => (storedStyleEl && storedStyleEl.id === id ? storedStyleEl : null),
        createElement: () => {
          let _text = '';
          return {
            id: '',
            get textContent() { return _text; },
            set textContent(v: string) {
              textContentWrites++;
              _text = v;
            }
          };
        }
      };

      // 1. First call creates style tag and writes CSS once
      injectGradesStyles();
      assert.ok(storedStyleEl);
      assert.equal(storedStyleEl.id, GRADES_STYLES_ID);
      assert.equal(textContentWrites, 1);

      // 2. Subsequent calls with identical content perform zero rewrites
      injectGradesStyles();
      injectGradesStyles();
      injectGradesStyles();
      assert.equal(textContentWrites, 1);

      // 3. Corrupted/emptied style tag is repaired automatically
      storedStyleEl.textContent = '';
      assert.equal(textContentWrites, 2);
      injectGradesStyles();
      assert.equal(textContentWrites, 3);
      assert.ok(storedStyleEl.textContent.length > 10000);

      // 4. Removed style tag (e.g., after re-init) is re-created cleanly
      storedStyleEl = null;
      injectGradesStyles();
      assert.ok(storedStyleEl);
      assert.equal(textContentWrites, 4);
    } finally {
      (globalThis as any).document = prevDoc;
    }
  });

  it('OPT-09a: GradesChatModal.close() stops active voice capture resources without erasing conversation history', () => {
    const modal = GradesChatModal.getInstance() as any;
    let teardownCalled = false;
    let cancelledFlag = false;
    modal.history = [{ role: 'user', text: 'Guía docente borrador' }];
    modal.activeVoiceTeardown = (cancel: boolean) => {
      teardownCalled = true;
      cancelledFlag = cancel;
    };
    modal.overlayEl = { remove: () => {} };

    modal.close();

    assert.equal(teardownCalled, true);
    assert.equal(cancelledFlag, true);
    assert.equal(modal.activeVoiceTeardown, null);
    assert.equal(modal.overlayEl, null);
    // Conversation history is preserved (not wiped on close)
    assert.equal(modal.history.length, 1);
    assert.equal(modal.history[0].text, 'Guía docente borrador');
  });

  it('OPT-09b: FullEditorNavigation.destroy() removes popstate and hashchange listeners cleanly across cycles', () => {
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;
    const added = new Map<string, Set<any>>();

    try {
      (globalThis as any).document = {
        hidden: false,
        body: { appendChild: () => {} },
        getElementById: () => null,
        querySelector: () => null
      };
      (globalThis as any).window = {
        location: { pathname: '/calendar/u/0/r', href: 'https://calendar.google.com/calendar/u/0/r' },
        addEventListener: (ev: string, fn: any) => {
          if (!added.has(ev)) added.set(ev, new Set());
          added.get(ev)!.add(fn);
        },
        removeEventListener: (ev: string, fn: any) => {
          added.get(ev)?.delete(fn);
        }
      };

      for (let i = 0; i < 4; i++) {
        const nav = FullEditorNavigation.getInstance();
        nav.init();
        assert.equal(added.get('popstate')?.size, 1);
        assert.equal(added.get('hashchange')?.size, 1);
        nav.destroy();
        assert.equal(added.get('popstate')?.size, 0);
        assert.equal(added.get('hashchange')?.size, 0);
      }
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-09c: OnboardingModal.destroyIfInstantiated does not mark completed on logout and CalendarPickerMode cleans up on destroy', () => {
    const store = new Map<string, string>();
    const prevLocal = (globalThis as any).localStorage;
    const prevWin = (globalThis as any).window;
    let removedClicks = 0;

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).window = {
        location: { pathname: '/calendar/u/0/r' },
        removeEventListener: (ev: string) => {
          if (ev === 'click') removedClicks++;
        }
      };

      // Reset singleton first
      OnboardingModal.destroyIfInstantiated();
      // Calling destroyIfInstantiated when never opened must NOT write gcal_academic_onboarding_completed
      OnboardingModal.destroyIfInstantiated();
      assert.equal(store.size, 0);

      // Even if instantiated, destroy() must NOT write gcal_academic_onboarding_completed
      OnboardingModal.getInstance();
      OnboardingModal.destroyIfInstantiated();
      assert.equal(store.has('gcal_academic_onboarding_completed'), false);

      // CalendarPickerMode destroy cleans up active interceptor without invoking onCancelled
      const picker = CalendarPickerMode.getInstance() as any;
      let cancelCbCalled = false;
      picker.isPicking = true;
      picker.clickInterceptor = () => {};
      picker.onCancelled = () => { cancelCbCalled = true; };
      assert.equal(picker.isActive(), true);
      CalendarPickerMode.destroyIfInstantiated();
      assert.equal(removedClicks, 1);
      assert.equal(cancelCbCalled, false);
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-09d: setupFocusTrap cancels its pending focus timeout on cleanup', () => {
    const prevDoc = (globalThis as any).document;
    const prevSetTimeout = globalThis.setTimeout;
    const prevClearTimeout = globalThis.clearTimeout;
    let clearedId: any = null;

    try {
      (globalThis as any).document = { activeElement: null };
      (globalThis as any).setTimeout = () => 9876 as any;
      (globalThis as any).clearTimeout = (id: any) => { clearedId = id; };

      const fakeContainer = {
        addEventListener: () => {},
        removeEventListener: () => {},
        querySelectorAll: () => [],
        contains: () => false
      } as any;

      const cleanup = setupFocusTrap(fakeContainer);
      cleanup();
      assert.equal(clearedId, 9876);
    } finally {
      (globalThis as any).document = prevDoc;
      globalThis.setTimeout = prevSetTimeout;
      globalThis.clearTimeout = prevClearTimeout;
    }
  });

  it('OPT-10a: backup fingerprint cache stays coherent if backup file is modified or deleted externally', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-opt10a-'));
    try {
      const payloadA = JSON.stringify({ schema: 'cursa-portable-backup', exportedAt: '2026-12-18T10:00:00Z', data: { v: 1 } });
      const r1 = saveRotatingAutoBackup(tmpDir, payloadA, '2026-12-18');
      assert.equal(r1.saved, true);
      assert.ok(r1.filePath);

      // Identical payload hits cache -> skippedDuplicate
      const r2 = saveRotatingAutoBackup(tmpDir, payloadA, '2026-12-18');
      assert.equal(r2.saved, false);
      assert.equal(r2.skippedDuplicate, true);

      // External modification of the file on disk invalidates cache (size/mtime mismatch) -> must rewrite
      fs.writeFileSync(r1.filePath!, JSON.stringify({ schema: 'cursa-portable-backup', data: { v: 999, extra: 'external-edit' } }), 'utf8');
      const r3 = saveRotatingAutoBackup(tmpDir, payloadA, '2026-12-18');
      assert.equal(r3.saved, true);
      assert.equal(r3.skippedDuplicate, false);

      // External deletion of the file -> must recreate
      fs.unlinkSync(r1.filePath!);
      const r4 = saveRotatingAutoBackup(tmpDir, payloadA, '2026-12-18');
      assert.equal(r4.saved, true);
      assert.equal(r4.count, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('OPT-10b: rotating file logger tracks size accurately and rotates without losing log entries', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cursa-opt10b-'));
    try {
      const sink = createRotatingFileLogSink(tmpDir, 120);
      for (let i = 0; i < 6; i++) {
        sink(`Entry ${i}: ${'x'.repeat(30)}`);
      }
      const activePath = path.join(tmpDir, 'cursa.log');
      const prevPath = path.join(tmpDir, 'cursa.prev.log');
      assert.equal(fs.existsSync(activePath), true);
      assert.equal(fs.existsSync(prevPath), true);
      const activeContent = fs.readFileSync(activePath, 'utf8');
      const prevContent = fs.readFileSync(prevPath, 'utf8');
      assert.ok(activeContent.includes('Entry 5'));
      assert.ok(prevContent.includes('Entry 0'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('OPT-04: precomputed context yields bit-for-bit identical results across complex cutoffs, bonuses, and simulations', () => {
    const scenarios = [
      {
        minFinal: 4.5,
        blockCutoffs: { 'Exámenes': 4.0, 'Prácticas': 5.0 },
        blockRules: {
          'Exámenes': { minGradeRequired: 4.0 },
          'Prácticas': { minGradeRequired: 5.0, weightCap: 40 }
        },
        items: [
          { id: 'e1', name: 'Parcial 1', weight: 25, grade: 6.2, category: 'Exámenes', minGradeRequired: 4.0 },
          { id: 'e2', name: 'Final', weight: 35, grade: null, category: 'Exámenes', minGradeRequired: 4.5 },
          { id: 'p1', name: 'Práctica 1', weight: 20, grade: 7.8, category: 'Prácticas' },
          { id: 'p2', name: 'Práctica 2', weight: 20, grade: null, category: 'Prácticas' },
          { id: 'b1', name: 'Bonus Clase', weight: 5, grade: 9.0, category: 'Prácticas', isBonus: true }
        ]
      },
      {
        minFinal: 5.0,
        blockCutoffs: { 'Exámenes': 5.0 },
        blockRules: { 'Exámenes': { minGradeRequired: 5.0 } },
        items: [
          { id: 'a1', name: 'Parcial 1', weight: 50, grade: 2.0, category: 'Exámenes' },
          { id: 'a2', name: 'Parcial 2', weight: 50, grade: 3.0, category: 'Exámenes' }
        ]
      },
      {
        minFinal: null,
        blockCutoffs: undefined,
        blockRules: undefined,
        items: Array.from({ length: 45 }, (_, i) => ({
          id: `it_${i}`,
          name: `Hito ${i + 1}`,
          weight: +(100 / 45).toFixed(2),
          grade: i < 25 ? +(4 + (i % 6)).toFixed(1) : null,
          category: i % 3 === 0 ? 'Exámenes' : i % 3 === 1 ? 'Prácticas' : 'Laboratorio'
        }))
      }
    ];

    for (const sc of scenarios) {
      const acc = calculateAccumulatedScore(sc.items as any, sc.blockRules as any);
      const groups = groupGradeItems(sc.items as any, sc.blockCutoffs as any, sc.blockRules as any);
      const cutoffDiagnostics = evaluateCutoffs(
        sc.items as any,
        sc.minFinal,
        sc.blockCutoffs as any,
        undefined,
        null,
        sc.blockRules as any,
        groups
      );
      const precomputed = { accumulated: acc, groups, cutoffDiagnostics };

      for (const target of [5.0, 7.0, 8.35, 9.0, 10.0]) {
        const baseline = calculateTargetRequiredGrade(sc.items as any, target, sc.minFinal, sc.blockCutoffs as any, sc.blockRules as any);
        const optimized = calculateTargetRequiredGrade(sc.items as any, target, sc.minFinal, sc.blockCutoffs as any, sc.blockRules as any, precomputed);
        assert.deepStrictEqual(optimized, baseline);
      }

      const simBase = calculateScenarioSimulation(sc.items as any, { e2: 6.5 }, 7.2, sc.minFinal, sc.blockCutoffs as any, sc.blockRules as any);
      const simOpt = calculateScenarioSimulation(sc.items as any, { e2: 6.5 }, 7.2, sc.minFinal, sc.blockCutoffs as any, sc.blockRules as any, groups);
      assert.deepStrictEqual(simOpt, simBase);
    }
  });

  it('OPT-11a: createAcademicEvent preserves DeletedEventRecord[] format and cloudConfirmed metadata for other deleted events', async () => {
    const store = new Map<string, string>();
    const prevLocal = (globalThis as any).localStorage;
    const prevWin = (globalThis as any).window;
    const prevDoc = (globalThis as any).document;

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).document = {
        head: { appendChild: () => {} },
        body: { setAttribute: () => {} },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ id: '', textContent: '' })
      };
      (globalThis as any).window = {
        location: { pathname: '/calendar/u/0/r' },
        gcalDesktopAPI: {
          createAcademicEventBackground: async () => ({ success: true, usedPrimaryFallback: false })
        }
      };

      const adapter = GoogleCalendarAdapter.getInstance() as any;
      adapter.deletedEventIds.clear();
      adapter.deletedEventRecords.clear();
      adapter.deletedEventIds.add('ev_other_keep');
      adapter.deletedEventRecords.set('ev_other_keep', { id: 'ev_other_keep', deletedAt: 123456, cloudConfirmed: true });
      adapter.deletedEventIds.add('ev_parcial_match');
      adapter.deletedEventRecords.set('ev_parcial_match', { id: 'ev_parcial_match', deletedAt: 123457, cloudConfirmed: false });

      const ok = await adapter.createAcademicEvent({
        type: 'EXAMEN',
        subject: 'Física',
        title: 'parcial_match',
        date: '2026-12-20',
        startTime: '10:00',
        endTime: '12:00'
      });
      assert.equal(ok, true);
      assert.equal(adapter.deletedEventIds.has('ev_parcial_match'), false);
      assert.equal(adapter.deletedEventRecords.has('ev_parcial_match'), false);
      assert.equal(adapter.deletedEventIds.has('ev_other_keep'), true);

      const persistedRaw = getIsolatedItem('gcal_deleted_events');
      assert.ok(persistedRaw);
      const persisted = JSON.parse(persistedRaw!);
      assert.equal(Array.isArray(persisted), true);
      assert.equal(persisted.length, 1);
      assert.deepStrictEqual(persisted[0], { id: 'ev_other_keep', deletedAt: 123456, cloudConfirmed: true });
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).window = prevWin;
      (globalThis as any).document = prevDoc;
    }
  });

  it('OPT-11b: deleteSubjectGrades only deletes grades for the active account and never touches other accounts', () => {
    const store = new Map<string, string>();
    const prevLocal = (globalThis as any).localStorage;
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;
    let activeEmail = 'alice@uni.test';

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).document = {
        querySelector: () => ({ getAttribute: (a: string) => (a === 'data-email' ? activeEmail : null) })
      };
      (globalThis as any).window = { location: { pathname: '/calendar/u/0/r' } };

      const makeCfg = (grade: number) => ({
        subjectName: 'Cálculo',
        credits: 6,
        minFinalGradeRequired: 5,
        items: [{ id: '1', name: 'Final', weight: 100, grade }],
        updatedAt: Date.now()
      });

      activeEmail = 'alice@uni.test';
      saveSubjectGrades(makeCfg(9.1) as any, true);

      activeEmail = 'bob@uni.test';
      saveSubjectGrades(makeCfg(6.4) as any, true);

      // Delete Cálculo in Bob's account
      deleteSubjectGrades('Cálculo', true);
      assert.equal(getSubjectGrades('Cálculo'), null);

      // Alice's Cálculo must remain 100% untouched
      activeEmail = 'alice@uni.test';
      const aliceCfg = getSubjectGrades('Cálculo');
      assert.ok(aliceCfg);
      assert.equal(aliceCfg!.items[0].grade, 9.1);
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-12c: buildCheckCalendarExistsScript uses .XXcuqd fast-path and falls back to full DOM to prevent false negatives', () => {
    const script = buildCheckCalendarExistsScript('Exámenes');
    const fn = new Function('document', `return ${script};`);

    const makeEl = (text: string) => ({
      textContent: text,
      getAttribute: () => null,
      querySelectorAll: () => []
    });

    // Case 1: Found in .XXcuqd fast-path -> must NOT trigger full-DOM query
    let fullDomQueries = 0;
    const docFast = {
      querySelectorAll: (sel: string) => {
        if (sel === '.XXcuqd') return [makeEl('Exámenes')];
        fullDomQueries++;
        return [];
      }
    };
    assert.equal(fn(docFast), true);
    assert.equal(fullDomQueries, 0);

    // Case 2: .XXcuqd rows exist but target is outside .XXcuqd -> must fall back and still return true (no false negative)
    const docFallback = {
      querySelectorAll: (sel: string) => {
        if (sel === '.XXcuqd') return [makeEl('Personal')];
        fullDomQueries++;
        return [makeEl('Exámenes')];
      }
    };
    assert.equal(fn(docFallback), true);
    assert.equal(fullDomQueries, 1);
  });

  it('OPT-15a: injectCleanLayoutStyles and applyDeletedEventsCss skip rewriting identical CSS content', () => {
    const prevDoc = (globalThis as any).document;
    const elements = new Map<string, any>();
    let writesClean = 0;
    let writesDeleted = 0;

    try {
      (globalThis as any).document = {
        head: {
          appendChild: (el: any) => { elements.set(el.id, el); }
        },
        getElementById: (id: string) => elements.get(id) || null,
        createElement: () => {
          let _text = '';
          const obj: any = {
            id: '',
            get textContent() { return _text; },
            set textContent(v: string) {
              if (obj.id === 'gcal-custom-clean-layout') writesClean++;
              if (obj.id === 'gcal-deleted-events-style') writesDeleted++;
              _text = v;
            }
          };
          return obj;
        }
      };

      const adapter = GoogleCalendarAdapter.getInstance() as any;
      adapter.injectCleanLayoutStyles();
      adapter.injectCleanLayoutStyles();
      assert.equal(writesClean, 1);

      adapter.deletedEventIds.clear();
      adapter.deletedEventIds.add('ev_opt15a_1');
      adapter.applyDeletedEventsCss();
      adapter.applyDeletedEventsCss();
      assert.equal(writesDeleted, 1);

      adapter.deletedEventIds.add('ev_opt15a_2');
      adapter.applyDeletedEventsCss();
      assert.equal(writesDeleted, 2);
    } finally {
      (globalThis as any).document = prevDoc;
    }
  });

  it('OPT-13a: getSubjectColorMap skips identical storage writes and tagCalendarRows avoids redundant storage reads', () => {
    const store = new Map<string, string>();
    let setCalls = 0;
    let getCalls = 0;
    const prevLocal = (globalThis as any).localStorage;
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => { getCalls++; return store.has(k) ? store.get(k)! : null; },
        setItem: (k: string, v: string) => { setCalls++; store.set(k, String(v)); },
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).window = { location: { pathname: '/calendar/u/0/r' } };

      const makeRow = (name: string, color: string) => {
        const attrs = new Map<string, string>();
        const row: any = {
          textContent: name,
          getAttribute: (a: string) => attrs.get(a) ?? null,
          setAttribute: (a: string, v: string) => attrs.set(a, v),
          querySelector: (sel: string) =>
            sel.includes('--checkbox-color')
              ? { getAttribute: () => `--checkbox-color: ${color};` }
              : null
        };
        const cb: any = {
          getAttribute: (a: string) => (a === 'aria-label' ? name : null),
          closest: () => row
        };
        return { row, cb };
      };

      const rows = [
        makeRow('Cálculo II', '#98D5E8'),
        makeRow('Física', '#A1D0CA'),
        makeRow('Exámenes', '#d50000'),
        makeRow('Cumpleaños', '#795548')
      ];

      (globalThis as any).document = {
        querySelector: () => ({ getAttribute: (a: string) => (a === 'data-email' ? 'opt13a@uni.test' : null) }),
        querySelectorAll: () => rows.map((r) => r.cb)
      };

      const adapter = GoogleCalendarAdapter.getInstance();
      adapter.getSubjectColorMap();
      const firstPassSets = setCalls;
      assert.ok(firstPassSets >= 1);

      // Second pass with unchanged sidebar colors must NOT rewrite gcal_subject_colors
      setCalls = 0;
      adapter.getSubjectColorMap();
      assert.equal(setCalls, 0);

      // tagCalendarRows over 4 rows should read gcal_academic_subjects only ONCE (O(1) per pass)
      getCalls = 0;
      adapter.tagCalendarRows();
      assert.equal(rows[0].row.getAttribute('data-gcal-type'), 'class');
      assert.equal(rows[2].row.getAttribute('data-gcal-type'), 'academic');
      assert.equal(rows[3].row.getAttribute('data-gcal-type'), 'birthday');
      assert.ok(getCalls <= 4, `Expected <= 4 storage reads for 4 rows, got ${getCalls}`);
    } finally {
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-13b: enhanceAcademicChips completes all DOM geometry reads before any DOM writes and re-enhances recycled chips', () => {
    const prevDoc = (globalThis as any).document;
    const prevLocal = (globalThis as any).localStorage;
    const prevWin = (globalThis as any).window;
    const store = new Map<string, string>();
    const opsLog: string[] = [];

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
      };
      (globalThis as any).window = { location: { pathname: '/calendar/u/0/r' } };

      const makeChip = (id: string, titleText: string) => {
        const attrs = new Map<string, string>([
          ['data-eventid', id],
          ['aria-label', `${titleText}, 10:00 a 11:00, Calendario: Exámenes`]
        ]);
        const classes = new Set<string>();
        let container: any = null;
        const titleSpan = { textContent: titleText };
        const chip: any = {
          innerText: titleText,
          style: { display: '' },
          classList: {
            contains: (c: string) => classes.has(c),
            add: (c: string) => { opsLog.push(`W:${id}:class`); classes.add(c); },
            remove: (c: string) => { opsLog.push(`W:${id}:class`); classes.delete(c); }
          },
          getAttribute: (a: string) => attrs.get(a) ?? null,
          hasAttribute: (a: string) => attrs.has(a),
          setAttribute: (a: string, v: string) => { opsLog.push(`W:${id}:attr:${a}`); attrs.set(a, v); },
          removeAttribute: (a: string) => { opsLog.push(`W:${id}:rmattr:${a}`); attrs.delete(a); },
          getBoundingClientRect: () => { opsLog.push(`R:${id}:rect`); return { height: 80 }; },
          querySelector: (sel: string) => {
            if (sel.includes('.custom-academic-container')) return container;
            if (sel.includes('.I0UMhf')) return titleSpan;
            return null;
          },
          appendChild: (el: any) => { opsLog.push(`W:${id}:append`); container = el; return el; },
          _updateRecycledTitle: (nextTitle: string) => {
            titleSpan.textContent = nextTitle;
            chip.innerText = nextTitle;
            attrs.set('aria-label', `${nextTitle}, 10:00 a 11:00, Calendario: Exámenes`);
          },
          _getContainer: () => container
        };
        return chip;
      };

      const chip1 = makeChip('ev1', '[EXAMEN] Física - Parcial 1');
      const chip2 = makeChip('ev2', '[ENTREGA] Cálculo - Práctica 2');

      (globalThis as any).document = {
        querySelector: () => null,
        querySelectorAll: (sel: string) => (sel === '[data-eventchip]' ? [chip1, chip2] : []),
        createElement: () => ({ className: '', style: {}, innerHTML: '' })
      };

      const adapter = GoogleCalendarAdapter.getInstance();
      adapter.enhanceAcademicChips();

      // Verify strict READ-before-WRITE separation: every R:* must appear before the first W:*
      const firstWriteIdx = opsLog.findIndex((o) => o.startsWith('W:'));
      const lastReadIdx = opsLog.map((o, i) => (o.startsWith('R:') ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
      assert.ok(firstWriteIdx > 0, 'Expected DOM writes');
      assert.ok(lastReadIdx >= 0 && lastReadIdx < firstWriteIdx, `Expected all reads before first write, got ops=${JSON.stringify(opsLog)}`);

      // Simulate Google Calendar recycling chip1 DOM node for a different event title
      chip1._updateRecycledTitle('[EXAMEN] Física - Examen Final');
      adapter.enhanceAcademicChips();
      assert.ok(chip1._getContainer().innerHTML.includes('Examen Final'));
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).localStorage = prevLocal;
      (globalThis as any).window = prevWin;
    }
  });

  it('OPT-14b: GoogleCalendarAdapter filters out Cursa overlay self-mutations while preserving external calendar mutations', () => {
    const adapter = GoogleCalendarAdapter.getInstance() as any;
    const prevInitSync = adapter.initialSyncDone;
    try {
      adapter.initialSyncDone = true;

      // Mutation strictly inside #cursa-grades-view-overlay -> ignored
      const gradesChild: any = {
        nodeType: 1,
        closest: (sel: string) => (sel.includes('#cursa-grades-view-overlay') ? gradesChild : null),
        matches: () => false
      };
      assert.equal(
        adapter.isRelevantCalendarMutation([{ target: gradesChild, addedNodes: [{ nodeType: 1, matches: () => false }], removedNodes: [] }]),
        false
      );

      // Mutation adding .custom-academic-container onto a chip -> ignored (self-trigger)
      const chipEl: any = { nodeType: 1, closest: () => null, matches: () => false };
      const ownContainer: any = { nodeType: 1, matches: (sel: string) => sel.includes('.custom-academic-container') };
      assert.equal(
        adapter.isRelevantCalendarMutation([{ target: chipEl, addedNodes: [ownContainer], removedNodes: [] }]),
        false
      );

      // Legitimate Google Calendar mutation adding a new event chip -> MUST be processed
      const gcalGrid: any = { nodeType: 1, closest: () => null, matches: () => false };
      const newChip: any = { nodeType: 1, matches: () => false };
      assert.equal(
        adapter.isRelevantCalendarMutation([{ target: gcalGrid, addedNodes: [newChip], removedNodes: [] }]),
        true
      );
    } finally {
      adapter.initialSyncDone = prevInitSync;
    }
  });

  it('DEFECT-1: ThemeManager.applyCssVariables drains own style mutations via takeRecords without dropping external theme mutations', () => {
    const prevDoc = (globalThis as any).document;
    const prevWin = (globalThis as any).window;
    let takeRecordsCalls = 0;
    let queuedRecords: any[] = [];
    let isDarkClass = false;

    try {
      const attrs = new Map<string, string>();
      const rootEl: any = {
        style: { setProperty: () => {} },
        getAttribute: (k: string) => attrs.get(k) ?? null,
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        classList: { contains: (c: string) => c === 'dark' && isDarkClass }
      };
      (globalThis as any).document = {
        documentElement: rootEl,
        body: { classList: { contains: () => false } },
        head: null,
        getElementById: () => null
      };
      (globalThis as any).window = {
        getComputedStyle: () => ({ backgroundColor: 'rgb(255, 255, 255)' }),
        matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
      };

      const tm = ThemeManager.getInstance() as any;
      tm.preference = 'AUTO';
      tm.currentMode = 'LIGHT';
      tm.observer = {
        takeRecords: () => {
          takeRecordsCalls++;
          const out = queuedRecords;
          queuedRecords = [];
          return out;
        },
        disconnect: () => {}
      };

      // Case 1: Only self root.style mutation queued -> drained cleanly, stays LIGHT
      queuedRecords = [{ target: rootEl, attributeName: 'style' }];
      tm.applyCssVariables();
      assert.equal(takeRecordsCalls, 1);
      assert.equal(tm.getTheme(), 'LIGHT');

      // Case 2: Legitimate external 'class' mutation queued alongside root.style -> NOT dropped, switches to DARK
      isDarkClass = true;
      queuedRecords = [
        { target: rootEl, attributeName: 'style' },
        { target: rootEl, attributeName: 'class' }
      ];
      tm.applyCssVariables();
      assert.equal(tm.getTheme(), 'DARK');
      tm.destroy();
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).window = prevWin;
    }
  });

  it('DEFECT-2: ensure-academic-calendars-background wraps about:blank reset in try/catch and discards broken bgWindow', () => {
    const windowSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'main', 'window.ts'), 'utf8');
    const handlerIdx = windowSrc.indexOf("ipcMain.handle('ensure-academic-calendars-background'");
    assert.ok(handlerIdx > 0);
    const slice = windowSrc.slice(handlerIdx, handlerIdx + 2600);
    const tryIdx = slice.indexOf('try {');
    const blankIdx = slice.indexOf("await bgWindow.loadURL('about:blank')");
    const catchIdx = slice.indexOf('} catch (err: any) {');
    assert.ok(tryIdx > 0 && blankIdx > tryIdx && blankIdx < catchIdx, 'about:blank reset must be inside per-calendar try/catch');
    assert.ok(slice.includes('bgWindow = null;'), 'broken bgWindow must be discarded and nulled in catch');
  });

  it('DEFECT-3: AcademicPanel observer detects menuitem insertions inside an existing [role="menu"] container', () => {
    const prevDoc = (globalThis as any).document;
    const prevMO = (globalThis as any).MutationObserver;
    const prevEl = (globalThis as any).Element;
    let capturedCallback: ((mutations: any[]) => void) | null = null;
    let injectCalls = 0;

    try {
      class MockElement {}
      (globalThis as any).Element = MockElement;
      (globalThis as any).MutationObserver = class {
        constructor(cb: (m: any[]) => void) { capturedCallback = cb; }
        observe() {}
        disconnect() {}
      };
      (globalThis as any).document = { body: {}, getElementById: () => null };

      const panel = AcademicPanel.getInstance() as any;
      panel.headerTabsContainer = { isConnected: true };
      panel.observer = null;
      panel.observerDebounceTimer = null;
      const origInject = panel.injectSettingsMenuItemIfMenuOpen;
      const origMount = panel.mountInTopHeader;
      panel.mountInTopHeader = () => true;
      panel.injectSettingsMenuItemIfMenuOpen = () => { injectCalls++; return true; };

      panel.setupObservation();
      assert.ok(capturedCallback);

      const existingMenuEl: any = Object.assign(new MockElement(), {
        nodeType: 1,
        closest: (sel: string) => (sel.includes('[role="menu"]') ? existingMenuEl : null)
      });
      const addedMenuItem: any = Object.assign(new MockElement(), { nodeType: 1, matches: () => false, querySelector: () => null });
      // Simulate MutationObserver when Google Calendar populates an already-mounted [role="menu"]
      (capturedCallback as any)([{ target: existingMenuEl, addedNodes: [addedMenuItem], removedNodes: [] }]);
      assert.ok(panel.observerDebounceTimer !== null, 'Observer must schedule injection for existing menu population');

      clearTimeout(panel.observerDebounceTimer);
      panel.observerDebounceTimer = null;
      panel.injectSettingsMenuItemIfMenuOpen = origInject;
      panel.mountInTopHeader = origMount;
      panel.destroy();
      assert.equal(injectCalls, 0);
    } finally {
      (globalThis as any).document = prevDoc;
      (globalThis as any).MutationObserver = prevMO;
      (globalThis as any).Element = prevEl;
    }
  });

  it('DEFECT-4: GradesSimulatorView.updateScenarioReadoutOnly keeps badge.title synchronized with badge.textContent', () => {
    const view = GradesSimulatorView.getInstance() as any;
    const prevContainer = view.containerEl;
    const prevFallback = view.fallbackSimScore;

    try {
      const badge: any = { className: '', textContent: '', title: 'Stale Tooltip' };
      const gradeVal: any = { textContent: '' };
      const scoreVal: any = { textContent: '' };
      const inlineProj: any = { textContent: '', style: { color: '' } };
      const thermoProj: any = { style: { left: '', width: '' } };
      const gradeBox: any = { style: { color: '' } };

      const map: Record<string, any> = {
        '#cursa-sim-status-badge': badge,
        '#cursa-sim-final-grade-val': gradeVal,
        '#cursa-sim-score-val': scoreVal,
        '#cursa-cockpit-inline-proj': inlineProj,
        '#cursa-thermo-proj-bar': thermoProj,
        '#cursa-sim-final-grade-box': gradeBox
      };
      view.containerEl = { querySelector: (sel: string) => map[sel] || null };
      view.fallbackSimScore = 3.5;

      view.updateScenarioReadoutOnly(
        { accumulatedPoints: 2.0 },
        { finalGrade: 4.2, isCutoffFailed: true, failedBlockCutoff: 'Bloque Teoría' }
      );
      assert.equal(badge.textContent, 'Corte: Bloque Teoría');
      assert.equal(badge.title, 'Corte: Bloque Teoría');
      assert.equal(gradeVal.textContent, '4.20');
      assert.equal(inlineProj.textContent, '4.20');

      view.fallbackSimScore = 9.5;
      view.updateScenarioReadoutOnly(
        { accumulatedPoints: 5.0 },
        { finalGrade: 9.2, isCutoffFailed: false, failedBlockCutoff: null }
      );
      assert.equal(badge.textContent, 'Sobresaliente');
      assert.equal(badge.title, 'Sobresaliente');
    } finally {
      view.containerEl = prevContainer;
      view.fallbackSimScore = prevFallback;
    }
  });
});
