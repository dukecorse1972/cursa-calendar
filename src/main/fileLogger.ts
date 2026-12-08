import * as fs from 'fs';
import * as path from 'path';

const DEFAULT_MAX_LOG_BYTES = 1024 * 1024; // 1 MB rotation cap

/**
 * Redacts potential secrets, API keys, bearer tokens and email addresses before persisting logs.
 */
export function sanitizeLogLine(line: string): string {
  return String(line || '')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/(key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, '[REDACTED_EMAIL]')
    .slice(0, 2000);
}

/**
 * Creates a safe rotating local file log sink in `logsDir/cursa.log` (max 1 MB + 1 backup).
 */
export function createRotatingFileLogSink(
  logsDir: string,
  maxBytes: number = DEFAULT_MAX_LOG_BYTES
): (line: string) => void {
  const activeLogPath = path.join(logsDir, 'cursa.log');
  const prevLogPath = path.join(logsDir, 'cursa.prev.log');
  let dirReady = false;

  return (line: string) => {
    try {
      if (!dirReady) {
        fs.mkdirSync(logsDir, { recursive: true });
        dirReady = true;
      }
      if (fs.existsSync(activeLogPath)) {
        const stat = fs.statSync(activeLogPath);
        if (stat.size >= maxBytes) {
          try {
            if (fs.existsSync(prevLogPath)) fs.unlinkSync(prevLogPath);
            fs.renameSync(activeLogPath, prevLogPath);
          } catch (_) {}
        }
      }
      fs.appendFileSync(activeLogPath, sanitizeLogLine(line) + '\n', 'utf8');
    } catch (_) {
      // Never crash the app due to logging I/O failures
    }
  };
}
