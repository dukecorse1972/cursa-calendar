import { session, Session } from 'electron';
import { PARTITION_NAME } from '../shared/constants';

// Standard modern desktop User-Agent that Google Accounts accepts legitimately
// without triggering the embedded Chromium disallowed_useragent security rejection
export const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

export function setupSession(): Session {
  const ses = session.fromPartition(PARTITION_NAME);

  // Set desktop User-Agent
  ses.setUserAgent(DESKTOP_USER_AGENT);

  // Ensure request headers do not leak Electron or contradictory Client Hints
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const orig = details.requestHeaders;
    const needsUa = orig['User-Agent'] !== DESKTOP_USER_AGENT;
    const hasClientHints =
      'sec-ch-ua' in orig ||
      'sec-ch-ua-mobile' in orig ||
      'sec-ch-ua-platform' in orig;

    if (!needsUa && !hasClientHints) {
      callback({ cancel: false });
      return;
    }

    const requestHeaders = { ...orig };
    if (needsUa) {
      requestHeaders['User-Agent'] = DESKTOP_USER_AGENT;
    }
    if (hasClientHints) {
      delete requestHeaders['sec-ch-ua'];
      delete requestHeaders['sec-ch-ua-mobile'];
      delete requestHeaders['sec-ch-ua-platform'];
    }

    callback({ requestHeaders });
  });

  // Strip CSP Trusted Types requirements only on Google Calendar documents so injected UI mounts cleanly
  ses.webRequest.onHeadersReceived(
    {
      urls: ['https://calendar.google.com/*'],
      types: ['mainFrame', 'subFrame']
    },
    (details, callback) => {
      const origHeaders = details.responseHeaders;
      if (!origHeaders) {
        callback({ cancel: false });
        return;
      }

      const cspKeys = Object.keys(origHeaders).filter((key) => {
        const lower = key.toLowerCase();
        return lower === 'content-security-policy' || lower === 'content-security-policy-report-only';
      });
      if (cspKeys.length === 0) {
        callback({ cancel: false });
        return;
      }

      const responseHeaders = { ...origHeaders };
      for (const key of cspKeys) {
        responseHeaders[key] = (responseHeaders[key] || []).map((policy) =>
          policy
            .replace(/require-trusted-types-for\s+'script';?/gi, '')
            .replace(/trusted-types[^;]+;?/gi, '')
        );
      }

      callback({ responseHeaders });
    }
  );

  // Handle permission requests securely (grant notifications & microphone only for calendar.google.com, deny all else)
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    if (url.startsWith('https://calendar.google.com') && (permission === 'notifications' || permission === 'media')) {
      return callback(true);
    }
    return callback(false);
  });

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (
      requestingOrigin &&
      requestingOrigin.startsWith('https://calendar.google.com') &&
      (permission === 'notifications' || permission === 'media')
    ) {
      return true;
    }
    return false;
  });

  return ses;
}
