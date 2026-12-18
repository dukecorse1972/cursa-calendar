import { ThemeMode, ThemePreference, ThemeTokens } from '../../shared/types';
import { getTokens } from './tokens';
import { getIsolatedItem, setIsolatedItem } from '../utils/storage';

const THEME_PREF_KEY = 'gcal_theme_override';

export class ThemeManager {
  private static instance: ThemeManager | null = null;
  private currentMode: ThemeMode = 'LIGHT';
  private preference: ThemePreference = 'AUTO';
  private nativeTheme: 'LIGHT' | 'DARK' | null = null;
  private listeners: Set<(mode: ThemeMode, tokens: ThemeTokens) => void> = new Set();
  private observer: MutationObserver | null = null;
  private mediaQuery: MediaQueryList | null = null;
  private mediaListener: ((e: MediaQueryListEvent) => void) | null = null;
  private isApplyingVariables: boolean = false;

  public static getInstance(): ThemeManager {
    if (!ThemeManager.instance) {
      ThemeManager.instance = new ThemeManager();
    }
    return ThemeManager.instance;
  }

  private constructor() {
    this.preference = this.loadPreference();
    const detected = this.detectCurrentTheme();
    this.nativeTheme = detected === 'DARK' ? 'DARK' : 'LIGHT';
    this.currentMode = this.preference === 'AUTO' ? detected : this.preference;
  }

  private loadPreference(): ThemePreference {
    try {
      const raw = getIsolatedItem(THEME_PREF_KEY);
      if (raw === 'LIGHT' || raw === 'DARK' || raw === 'SEPIA' || raw === 'AUTO') {
        return raw;
      }
    } catch (_) {}
    return 'AUTO';
  }

  public getThemePreference(): ThemePreference {
    return this.preference;
  }

  public setThemePreference(pref: ThemePreference): void {
    this.preference = pref;
    try {
      setIsolatedItem(THEME_PREF_KEY, pref);
    } catch (_) {}
    const resolved = pref === 'AUTO' ? this.detectCurrentTheme() : pref;
    this.setTheme(resolved);
  }

  public init(): void {
    this.preference = this.loadPreference();
    this.currentMode = this.preference === 'AUTO' ? this.detectCurrentTheme() : this.preference;
    this.applyCssVariables();

    // 1. Observe DOM attributes on documentElement and body
    if (!this.observer) {
      this.observer = new MutationObserver(() => {
        if (this.isApplyingVariables || this.preference !== 'AUTO') return;
        const detected = this.detectCurrentTheme();
        if (detected !== this.currentMode) {
          this.setTheme(detected);
        }
      });

      this.observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'data-color-mode', 'style']
      });

      if (document.body) {
        this.observer.observe(document.body, {
          attributes: true,
          attributeFilter: ['class', 'style']
        });
      }
    }

    // 2. Observe system color scheme
    if (!this.mediaQuery && typeof window !== 'undefined' && window.matchMedia) {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.mediaListener = () => {
        if (this.preference !== 'AUTO') return;
        const detected = this.detectCurrentTheme();
        if (detected !== this.currentMode) {
          this.setTheme(detected);
        }
      };
      this.mediaQuery.addEventListener('change', this.mediaListener);
    }
  }

  public detectCurrentTheme(): ThemeMode {
    try {
      // 1. Check data attributes & classes
      const root = document.documentElement;
      const body = document.body;

      const isDarkAttr =
        root.getAttribute('data-theme') === 'dark' ||
        root.getAttribute('data-color-mode') === 'dark' ||
        root.classList.contains('dark') ||
        (body && body.classList.contains('dark'));

      if (isDarkAttr) {
        return 'DARK';
      }

      // 2. Check computed background color
      const targetElement = body || root;
      if (targetElement) {
        const bg = window.getComputedStyle(targetElement).backgroundColor;
        const rgbMatch = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (rgbMatch) {
          const r = parseInt(rgbMatch[1], 10);
          const g = parseInt(rgbMatch[2], 10);
          const b = parseInt(rgbMatch[3], 10);
          // Perceived luminance formula
          const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
          if (luminance < 120) {
            return 'DARK';
          }
        }
      }

      // 3. Fallback to prefers-color-scheme
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'DARK';
      }
    } catch {
      // Default to LIGHT on any error
    }

    return 'LIGHT';
  }

  public getTheme(): ThemeMode {
    return this.currentMode;
  }

  public getTokens(): ThemeTokens {
    return getTokens(this.currentMode);
  }

  public setTheme(mode: ThemeMode): void {
    if (this.currentMode === mode) return;
    this.currentMode = mode;
    this.applyCssVariables();
    const tokens = this.getTokens();
    this.listeners.forEach((listener) => {
      try {
        listener(mode, tokens);
      } catch (err) {
        console.error('[ThemeManager] Listener error:', err);
      }
    });
  }

  public onThemeChange(listener: (mode: ThemeMode, tokens: ThemeTokens) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private applyCssVariables(): void {
    this.isApplyingVariables = true;
    try {
      const tokens = this.getTokens();
      const root = document.documentElement;
      root.style.setProperty('--gcal-bg', tokens.background);
      root.style.setProperty('--gcal-background', tokens.background);
      root.style.setProperty('--gcal-surface', tokens.surface);
      root.style.setProperty('--gcal-surface-hover', tokens.surfaceHover);
      root.style.setProperty('--gcal-border', tokens.border);
      root.style.setProperty('--gcal-text', tokens.text);
      root.style.setProperty('--gcal-secondary-text', tokens.secondaryText);
      root.style.setProperty('--gcal-accent', tokens.accent);
      root.style.setProperty('--gcal-selected', tokens.selected);
      root.style.setProperty('--gcal-disabled', tokens.disabled);
      const nextThemeAttr = this.currentMode.toLowerCase();
      if (root.getAttribute('data-cursa-theme') !== nextThemeAttr) {
        root.setAttribute('data-cursa-theme', nextThemeAttr);
      }
      this.syncCalendarThemeStyles();
    } finally {
      const queuedRecords = typeof this.observer?.takeRecords === 'function' ? this.observer.takeRecords() : [];
      this.isApplyingVariables = false;
      // Preserve any legitimate external theme mutation queued alongside our own root.style writes
      const hasExternalMutation = queuedRecords.some(
        (r) => !(r.target === document.documentElement && r.attributeName === 'style')
      );
      if (hasExternalMutation && this.preference === 'AUTO') {
        const detected = this.detectCurrentTheme();
        if (detected !== this.currentMode) {
          this.setTheme(detected);
        }
      }
    }
  }

  private syncCalendarThemeStyles(): void {
    if (typeof document === 'undefined' || !document.head) return;
    const styleId = 'cursa-sepia-gcal-styles';
    const existing = document.getElementById(styleId);
    const native = this.nativeTheme || 'LIGHT';

    // When chosen theme matches Google Calendar's native theme (e.g. DARK on native dark, LIGHT on native light),
    // do not inject any calendar override stylesheet so Google Calendar stays 100% authentic.
    if (
      (this.currentMode === 'DARK' && native === 'DARK') ||
      (this.currentMode === 'LIGHT' && native === 'LIGHT')
    ) {
      if (existing) existing.remove();
      return;
    }

    let style = existing as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = styleId;
      document.head.appendChild(style);
    }

    let nextCss = '';
    if (this.currentMode === 'SEPIA') {
      nextCss = `
        html[data-cursa-theme="sepia"],
        html[data-cursa-theme="sepia"] body {
          color-scheme: light !important;
          --gm3-sys-color-background: #e2d8c3 !important;
          --gm3-sys-color-surface: #e9e0cd !important;
          --gm3-sys-color-surface-dim: #dad0b9 !important;
          --gm3-sys-color-surface-bright: #eee6d5 !important;
          --gm3-sys-color-surface-container-lowest: #eee6d5 !important;
          --gm3-sys-color-surface-container-low: #e6ddc9 !important;
          --gm3-sys-color-surface-container: #e2d8c3 !important;
          --gm3-sys-color-surface-container-high: #dad0b9 !important;
          --gm3-sys-color-surface-container-highest: #d1c6ad !important;
          --gm3-sys-color-on-background: #2a231c !important;
          --gm3-sys-color-on-surface: #2a231c !important;
          --gm3-sys-color-on-surface-variant: #5f5446 !important;
          --gm3-sys-color-outline: #9e8f75 !important;
          --gm3-sys-color-outline-variant: #bfb196 !important;
          --gm3-sys-color-primary: #824d22 !important;
          --gm3-sys-color-on-primary: #fffaf0 !important;
          --gm3-sys-color-primary-container: #d8c3a5 !important;
          --gm3-sys-color-on-primary-container: #2a231c !important;
          --gm3-sys-color-secondary-container: #d5c7ad !important;
          --gm3-sys-color-on-secondary-container: #2a231c !important;
          --surface: #e9e0cd !important;
          --on-surface: #2a231c !important;
          --hairline: #bfb196 !important;
          --textfield-surface: #eee6d5 !important;
          background-color: #e2d8c3 !important;
          color: #2a231c !important;
        }
        html[data-cursa-theme="sepia"] header,
        html[data-cursa-theme="sepia"] #gb,
        html[data-cursa-theme="sepia"] [role="banner"],
        html[data-cursa-theme="sepia"] [role="complementary"],
        html[data-cursa-theme="sepia"] nav {
          background-color: #e2d8c3 !important;
          color: #2a231c !important;
          border-color: #bfb196 !important;
        }
        html[data-cursa-theme="sepia"] [role="main"],
        html[data-cursa-theme="sepia"] [role="grid"],
        html[data-cursa-theme="sepia"] [role="columnheader"],
        html[data-cursa-theme="sepia"] .t8qpF,
        html[data-cursa-theme="sepia"] .SGWAac,
        html[data-cursa-theme="sepia"] .MGaLHf {
          background-color: #e9e0cd !important;
          color: #2a231c !important;
          border-color: #c9bca2 !important;
        }
        html[data-cursa-theme="sepia"] [role="banner"] svg,
        html[data-cursa-theme="sepia"] [role="complementary"] svg,
        html[data-cursa-theme="sepia"] header svg {
          fill: #4a3f33 !important;
          color: #4a3f33 !important;
        }
        html[data-cursa-theme="sepia"] .gcal-tabs-pill-box {
          background: #d9ceb7 !important;
          border-color: #bfb196 !important;
        }
      `;
    } else if (this.currentMode === 'LIGHT') {
      nextCss = `
        html[data-cursa-theme="light"],
        html[data-cursa-theme="light"] body {
          color-scheme: light !important;
          --gm3-sys-color-background: #f8fafd !important;
          --gm3-sys-color-surface: #ffffff !important;
          --gm3-sys-color-surface-dim: #e9eef6 !important;
          --gm3-sys-color-surface-bright: #ffffff !important;
          --gm3-sys-color-surface-container-lowest: #ffffff !important;
          --gm3-sys-color-surface-container-low: #f8fafd !important;
          --gm3-sys-color-surface-container: #f0f4f9 !important;
          --gm3-sys-color-surface-container-high: #e9eef6 !important;
          --gm3-sys-color-surface-container-highest: #dde3ea !important;
          --gm3-sys-color-on-background: #1f1f1f !important;
          --gm3-sys-color-on-surface: #1f1f1f !important;
          --gm3-sys-color-on-surface-variant: #444746 !important;
          --gm3-sys-color-outline: #747775 !important;
          --gm3-sys-color-outline-variant: #dadce0 !important;
          --gm3-sys-color-primary: #0b57d0 !important;
          --gm3-sys-color-on-primary: #ffffff !important;
          --gm3-sys-color-primary-container: #d3e3fd !important;
          --gm3-sys-color-on-primary-container: #041e49 !important;
          --gm3-sys-color-secondary-container: #c2e7ff !important;
          --gm3-sys-color-on-secondary-container: #001d35 !important;
          --surface: #ffffff !important;
          --on-surface: #1f1f1f !important;
          --hairline: #dadce0 !important;
          --textfield-surface: #f1f3f4 !important;
          background-color: #f8fafd !important;
          color: #1f1f1f !important;
        }
        html[data-cursa-theme="light"] header,
        html[data-cursa-theme="light"] #gb,
        html[data-cursa-theme="light"] [role="banner"],
        html[data-cursa-theme="light"] [role="complementary"],
        html[data-cursa-theme="light"] nav {
          background-color: #f8fafd !important;
          color: #1f1f1f !important;
          border-color: #dadce0 !important;
        }
        html[data-cursa-theme="light"] [role="main"],
        html[data-cursa-theme="light"] [role="grid"],
        html[data-cursa-theme="light"] [role="columnheader"],
        html[data-cursa-theme="light"] .t8qpF,
        html[data-cursa-theme="light"] .SGWAac,
        html[data-cursa-theme="light"] .MGaLHf {
          background-color: #ffffff !important;
          color: #1f1f1f !important;
          border-color: #dadce0 !important;
        }
        html[data-cursa-theme="light"] [role="banner"] svg,
        html[data-cursa-theme="light"] [role="complementary"] svg,
        html[data-cursa-theme="light"] header svg {
          fill: #444746 !important;
          color: #444746 !important;
        }
      `;
    } else if (this.currentMode === 'DARK') {
      nextCss = `
        html[data-cursa-theme="dark"],
        html[data-cursa-theme="dark"] body {
          color-scheme: dark !important;
          --gm3-sys-color-background: #131314 !important;
          --gm3-sys-color-surface: #1b1b1b !important;
          --gm3-sys-color-surface-container-lowest: #0e0e0e !important;
          --gm3-sys-color-surface-container-low: #1b1b1b !important;
          --gm3-sys-color-surface-container: #1e1f20 !important;
          --gm3-sys-color-surface-container-high: #282a2c !important;
          --gm3-sys-color-surface-container-highest: #333537 !important;
          --gm3-sys-color-on-background: #e3e3e3 !important;
          --gm3-sys-color-on-surface: #e3e3e3 !important;
          --gm3-sys-color-on-surface-variant: #c4c7c5 !important;
          --gm3-sys-color-outline-variant: #444746 !important;
          --surface: #1b1b1b !important;
          --on-surface: #e3e3e3 !important;
          --hairline: #444746 !important;
          background-color: #131314 !important;
          color: #e3e3e3 !important;
        }
      `;
    }
    if (nextCss && style.textContent !== nextCss) {
      style.textContent = nextCss;
    }
  }

  public destroy(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.mediaQuery && this.mediaListener) {
      this.mediaQuery.removeEventListener('change', this.mediaListener);
      this.mediaQuery = null;
      this.mediaListener = null;
    }
    this.listeners.clear();
    if (typeof document !== 'undefined') {
      document.getElementById('cursa-sepia-gcal-styles')?.remove();
    }
    ThemeManager.instance = null;
  }
}
