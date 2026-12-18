import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface AutoBackupSaveResult {
  saved: boolean;
  skippedDuplicate: boolean;
  filePath?: string;
  count: number;
  totalBytes: number;
  error?: string;
}

export interface AutoBackupStats {
  count: number;
  totalBytes: number;
  dirPath: string;
  latestAt: number | null;
}

export const MAX_AUTO_BACKUP_BYTES = 2 * 1024 * 1024; // 2 MB hard cap
export const DEFAULT_MAX_AUTO_BACKUPS = 10;

export function sanitizeAccountKey(accountKey: string): string {
  const clean = (accountKey || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 80);
  return clean || 'default';
}

export function getAccountBackupsDir(baseBackupsDir: string, accountKey?: string): string {
  if (!accountKey || !accountKey.trim()) return baseBackupsDir;
  return path.join(baseBackupsDir, sanitizeAccountKey(accountKey));
}

function atomicWriteFileSync(targetPath: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {}
    throw err;
  }
}

/**
 * Stores an encrypted secret buffer atomically on disk using an injected encryption function (Electron safeStorage).
 */
export function saveEncryptedSecret(
  secretsDir: string,
  accountKey: string,
  plaintext: string,
  encryptFn: (value: string) => Buffer
): boolean {
  const clean = (plaintext || '').trim();
  const filePath = path.join(secretsDir, `gemini-${sanitizeAccountKey(accountKey)}.bin`);
  if (!clean) {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  }
  const encrypted = encryptFn(clean);
  atomicWriteFileSync(filePath, encrypted);
  return true;
}

/**
 * Reads and decrypts a stored secret buffer using an injected decryption function.
 */
export function readEncryptedSecret(
  secretsDir: string,
  accountKey: string,
  decryptFn: (buf: Buffer) => string
): string {
  const filePath = path.join(secretsDir, `gemini-${sanitizeAccountKey(accountKey)}.bin`);
  if (!fs.existsSync(filePath)) return '';
  try {
    const buf = fs.readFileSync(filePath);
    if (!buf || buf.length === 0) return '';
    return decryptFn(buf).trim();
  } catch {
    return '';
  }
}

export function deleteEncryptedSecret(secretsDir: string, accountKey: string): boolean {
  const filePath = path.join(secretsDir, `gemini-${sanitizeAccountKey(accountKey)}.bin`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  return true;
}

export function hasEncryptedSecret(secretsDir: string, accountKey: string): boolean {
  const filePath = path.join(secretsDir, `gemini-${sanitizeAccountKey(accountKey)}.bin`);
  return fs.existsSync(filePath);
}

function listAutoBackupFiles(backupsDir: string): Array<{ name: string; fullPath: string; mtimeMs: number; size: number }> {
  if (!fs.existsSync(backupsDir)) return [];
  try {
    return fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('auto-') && f.endsWith('.cursa.json'))
      .map((name) => {
        const fullPath = path.join(backupsDir, name);
        const st = fs.statSync(fullPath);
        return { name, fullPath, mtimeMs: st.mtimeMs, size: st.size };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

function computeContentFingerprint(jsonContent: string): string {
  // Ignore volatile export/snapshot timestamps when checking whether meaningful data changed
  try {
    const parsed = JSON.parse(jsonContent);
    if (parsed && typeof parsed === 'object') {
      const clone: Record<string, any> = { ...parsed };
      delete clone.exportedAt;
      if (clone.termsArchive && typeof clone.termsArchive === 'object' && !Array.isArray(clone.termsArchive)) {
        const normalizedArchive: Record<string, any> = {};
        for (const [termKey, snap] of Object.entries(clone.termsArchive)) {
          if (snap && typeof snap === 'object' && !Array.isArray(snap)) {
            const snapClone: Record<string, any> = { ...(snap as Record<string, any>) };
            delete snapClone.savedAt;
            normalizedArchive[termKey] = snapClone;
          } else {
            normalizedArchive[termKey] = snap;
          }
        }
        clone.termsArchive = normalizedArchive;
      }
      return crypto.createHash('sha256').update(JSON.stringify(clone)).digest('hex');
    }
  } catch (_) {}
  return crypto.createHash('sha256').update(jsonContent).digest('hex');
}

interface CachedFingerprintEntry {
  fullPath: string;
  mtimeMs: number;
  size: number;
  fingerprint: string;
}

const latestFingerprintCache = new Map<string, CachedFingerprintEntry>();

function getLatestBackupFingerprint(
  backupsDir: string,
  latest: { fullPath: string; mtimeMs: number; size: number }
): string {
  const cached = latestFingerprintCache.get(backupsDir);
  if (
    cached &&
    cached.fullPath === latest.fullPath &&
    cached.mtimeMs === latest.mtimeMs &&
    cached.size === latest.size
  ) {
    return cached.fingerprint;
  }
  const latestContent = fs.readFileSync(latest.fullPath, 'utf8');
  const fingerprint = computeContentFingerprint(latestContent);
  latestFingerprintCache.set(backupsDir, {
    fullPath: latest.fullPath,
    mtimeMs: latest.mtimeMs,
    size: latest.size,
    fingerprint
  });
  return fingerprint;
}

/**
 * Atomically saves a rotating automatic `.cursa.json` backup on disk, deduplicating identical snapshots
 * and keeping at most `maxCopies` backups.
 */
export function saveRotatingAutoBackup(
  backupsDir: string,
  jsonContent: string,
  dateStr?: string,
  maxCopies: number = DEFAULT_MAX_AUTO_BACKUPS
): AutoBackupSaveResult {
  if (typeof jsonContent !== 'string' || !jsonContent.trim()) {
    return { saved: false, skippedDuplicate: false, count: 0, totalBytes: 0, error: 'Empty backup payload' };
  }

  const byteLen = Buffer.byteLength(jsonContent, 'utf8');
  if (byteLen > MAX_AUTO_BACKUP_BYTES) {
    return { saved: false, skippedDuplicate: false, count: 0, totalBytes: 0, error: 'Backup payload exceeds 2 MB limit' };
  }

  fs.mkdirSync(backupsDir, { recursive: true });
  const existing = listAutoBackupFiles(backupsDir);
  const newFingerprint = computeContentFingerprint(jsonContent);

  if (existing.length > 0) {
    try {
      if (getLatestBackupFingerprint(backupsDir, existing[0]) === newFingerprint) {
        const totalBytes = existing.reduce((s, f) => s + f.size, 0);
        return {
          saved: false,
          skippedDuplicate: true,
          filePath: existing[0].fullPath,
          count: existing.length,
          totalBytes
        };
      }
    } catch (_) {}
  }

  const safeDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : new Date().toISOString().slice(0, 10);
  const fileName = `auto-${safeDate}.cursa.json`;
  const filePath = path.join(backupsDir, fileName);
  atomicWriteFileSync(filePath, jsonContent);

  const writtenStat = fs.statSync(filePath);
  const newEntry = { name: fileName, fullPath: filePath, mtimeMs: writtenStat.mtimeMs, size: writtenStat.size };
  latestFingerprintCache.set(backupsDir, {
    fullPath: filePath,
    mtimeMs: writtenStat.mtimeMs,
    size: writtenStat.size,
    fingerprint: newFingerprint
  });

  // Update file list in memory instead of scanning the directory 2 additional times
  const updated = [newEntry, ...existing.filter((f) => f.fullPath !== filePath)].sort(
    (a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name)
  );
  if (updated.length > maxCopies) {
    const toRemove = updated.slice(maxCopies);
    for (const oldFile of toRemove) {
      try {
        fs.unlinkSync(oldFile.fullPath);
      } catch (_) {}
    }
  }

  const finalFiles = updated.slice(0, maxCopies);
  const totalBytes = finalFiles.reduce((s, f) => s + f.size, 0);

  return {
    saved: true,
    skippedDuplicate: false,
    filePath,
    count: finalFiles.length,
    totalBytes
  };
}

export function getAutoBackupStats(backupsDir: string): AutoBackupStats {
  const files = listAutoBackupFiles(backupsDir);
  return {
    count: files.length,
    totalBytes: files.reduce((s, f) => s + f.size, 0),
    dirPath: backupsDir,
    latestAt: files.length > 0 ? Math.round(files[0].mtimeMs) : null
  };
}
