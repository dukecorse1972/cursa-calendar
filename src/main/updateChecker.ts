const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/dukecorse1972/cursa-calendar/releases/latest';
const TRUSTED_RELEASE_PREFIX = 'https://github.com/dukecorse1972/cursa-calendar/releases/';

export interface UpdateCheckResult {
  version: string;
  releaseUrl: string;
}

function parseSemverParts(raw: string): [number, number, number] | null {
  const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
  const m = clean.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
}

/**
 * Compares a remote GitHub tag (e.g. "v1.2.1") against the installed app version (e.g. "1.2.0").
 */
export function isNewerVersion(remoteTag: string, currentVersion: string): boolean {
  const r = parseSemverParts(remoteTag);
  const c = parseSemverParts(currentVersion);
  if (!r || !c) return false;
  if (r[0] !== c[0]) return r[0] > c[0];
  if (r[1] !== c[1]) return r[1] > c[1];
  return r[2] > c[2];
}

export function isTrustedReleaseUrl(urlStr: unknown): boolean {
  if (typeof urlStr !== 'string' || !urlStr) return false;
  return urlStr.startsWith(TRUSTED_RELEASE_PREFIX);
}

/**
 * Passive, read-only check against GitHub Releases API (sends zero personal data).
 */
export async function checkForGitHubReleaseUpdate(currentVersion: string): Promise<UpdateCheckResult | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    let res: Response;
    try {
      res = await fetch(GITHUB_LATEST_RELEASE_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Cursa-Desktop/${currentVersion}`
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) return null;
    const data = (await res.json()) as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean };
    if (!data || data.draft || data.prerelease) return null;
    if (!data.tag_name || !isNewerVersion(data.tag_name, currentVersion)) return null;

    const releaseUrl = isTrustedReleaseUrl(data.html_url)
      ? data.html_url!
      : `${TRUSTED_RELEASE_PREFIX}latest`;

    return {
      version: data.tag_name.replace(/^v/i, ''),
      releaseUrl
    };
  } catch {
    return null;
  }
}
