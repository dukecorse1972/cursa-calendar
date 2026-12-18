# Cursa v1.2.2 — Performance, Stability & Security Release

**A focused maintenance release delivering substantial internal hot-path optimizations, cleaner idle behavior in the System Tray, tighter network/account isolation, and zero breaking changes.**

---

## Downloads & Verification

| Asset | Platform | Description |
| :--- | :--- | :--- |
| **`Cursa-Setup-1.2.2.exe`** | Windows 10/11 x64 | **Per-user NSIS Installer (Recommended):** installs to `%LOCALAPPDATA%\Programs\Cursa` with no admin/UAC prompt, creates shortcuts, and preserves existing profile data in `%APPDATA%\google-calendar-win`. |
| **`SHA256SUMS.txt`** | Verification | Official SHA-256 checksum to verify download integrity. |

> **Windows SmartScreen Notice:** Because Cursa is an open-source project built without a commercial code-signing certificate, Windows may display *"Unknown publisher"* on first run. Verify the installer SHA-256 checksum with `Get-FileHash .\Cursa-Setup-1.2.2.exe -Algorithm SHA256` before clicking *More info → Run anyway*.

---

## Highlights & Demonstrated Improvements

To keep performance claims accurate, metrics below are split between **internal hot-path benchmarks** (measured head-to-head against `v1.2.1` on identical synthetic fixtures) and **global application-level measurements**.

### 1. Internal Hot-Path Optimizations (Subsystem Benchmarks)
- **Calendar chip processing (`enhanceAcademicChips`, 120 fresh chips):** Separated DOM reads and writes into two strict phases to eliminate interleaved forced reflows, and hoisted per-pass `localStorage` reads outside the loop (zero cross-pass caching).
  - Average pass latency: **`95.87 ms → 7.95 ms`** (`p95: 110.9 ms → 12.9 ms`).
  - Steady-state pass (120 already-enhanced chips): **`23.57 ms → 2.61 ms`** (`p50: 18.5 ms → 1.8 ms`).
  - Storage operations per 120-chip pass: **`602` reads / `1,206` writes / `482` JSON parses → `10` reads / `0` writes / `5` JSON parses** (`-98.3%` reads, `-100%` writes, `-99.0%` parses).
- **Tab filtering (`applyTabFilter`):** Average **`18.65 ms → 1.69 ms`** (`p95: 20.5 ms → 2.5 ms`); `tagCalendarRows` (12 rows): **`0.534 ms → 0.178 ms`**.
- **What-If Grade Simulator (60 slider ticks & calculations):**
  - Slider updates mutate readouts in place without recreating cockpit cards: **`1.005 ms → 0.205 ms`** per tick (`p95: 1.6 ms → 0.5 ms`), DOM node churn **`2,280 → 378`** (`-83.4%`).
  - Precomputed grade/cutoff evaluation with bit-exact equivalence (`15` items): **`0.319 ms → 0.053 ms`** (`-83.4%`).
- **Auto-backup deduplication & disk logging:**
  - Fixed a recursive auto-backup loop and excluded volatile `savedAt` from the content fingerprint; added disk-coherent fingerprint caching validated against `(path, mtimeMs, size)`.
  - 250 KB duplicate backup check: **`10.32 ms → 1.66 ms`** (`-83.9%`); new write: **`5.86 ms → 4.11 ms`** (`-29.9%`).
  - Rotating file logger tracks file size in memory and initializes only after acquiring the single-instance lock (`200` lines: **`79.16 ms → 62.79 ms`**, `-20.7%`).
- **Gemini AI fallback serialization & CSS guards:**
  - Hoisted `JSON.stringify(payload)` outside candidate-model retry loops (avoiding redundant re-serialization of large audio payloads) and removed duplicate metadata parses in Chat/Detail modals.
  - Skipped rewriting identical `<style>` content across `gradesStyles`, `GoogleCalendarAdapter`, `ThemeManager`, and `GradesModule`.
- **Preload bundle size:** Minified with `--keep-names` and external source maps (excluded from the packaged installer): **`640,553 B → 468,810 B`** (`-26.8%`).

### 2. Global Application-Level Behavior
- **System Tray idle efficiency (with academic layer active):**
  - Background disk writes during a 16-second hidden window dropped from **`530 KB – 2.99 MB`** (caused by the recursive backup loop) to **`7.3 – 8.9 KB`** (`-98.5%` to `-99.7%`), with **`0`** spurious auto-backups.
  - Renderer CPU pauses cleanly when `document.hidden` is true (`0.0 ms` between minutes 4 and 10 of prolonged Tray idle) and refreshes immediately on restore.
  - `FullEditorNavigation` polling runs only while `/r/eventedit` is active.
- **Startup timing (isolated Google sign-in, cold + `n=4` warm):**
  - Cold `domReady`: **`1,685.0 ms → 1,412.9 ms`** (`-16.1%`); cold `didFinishLoad`: **`5,068.0 ms → 4,668.2 ms`** (`-7.9%`).
  - Warm mean `domReady`: **`937.5 ms → 888.6 ms`** (`-5.2%`); warm mean `didFinishLoad`: **`4,110.8 ms → 4,037.4 ms`** (`-1.8%`).
- **Memory usage (honest baseline):**
  - Overall startup RAM remains structurally dominated by Chromium/Electron and Google web content (`Private Working Set` warm mean: **`352.14 MB → 348.41 MB`**, `Private Bytes`: **`440.04 MB → 436.81 MB`**).
  - No memory leaks observed across repeated open/close/hide/restore cycles or a **15-minute System Tray idle test** (flat JS heap, zero orphaned `<style>` tags on logout).

---

## Fixes, Resource Lifecycle & Security Hardening

- **Scoped CSP adjustment:** `webRequest.onHeadersReceived` Trusted Types stripping is now restricted strictly to `https://calendar.google.com/*` (`mainFrame` and `subFrame`), avoiding relaxing CSP headers on `accounts.google.com` or university SSO identity providers.
- **Header handling:** `onBeforeSendHeaders` avoids cloning request headers when `User-Agent` already matches and no `sec-ch-ua*` headers are present (global SSO compatibility preserved).
- **Strict account isolation & deleted-event integrity:**
  - `deleteSubjectGrades()` now deletes strictly within the active account instead of sweeping `localStorage` across accounts.
  - `createAcademicEvent()` preserves the typed `DeletedEventRecord[]` format without altering retention policies.
- **Resource & lifecycle cleanup:**
  - Closing the Gemini AI chat modal immediately stops microphone tracks, `MediaRecorder`, `AudioContext`, animation frames, and timers while preserving conversation history and drafts.
  - Clean teardown of listeners, orphaned timers, modals (`OnboardingModal`, `CalendarPickerMode`), and residual `<style>` tags on logout.
  - Background automation windows disable spellcheck, block popups (`setWindowOpenHandler`), reuse a single window cleanly during multi-calendar creation (discarding and recreating it safely on error), and enforce a singleton Coolors picker window.
- **Calendar detection & UI edge-case fixes:**
  - Secondary calendar existence check uses `.XXcuqd` rows as a fast path with a full-DOM fallback to avoid false negatives and duplicate calendars.
  - `ThemeManager` drains its own `root.style` mutations via `takeRecords()` without dropping legitimate external theme mutations.
  - `AcademicPanel` detects menu-item insertions inside already-mounted `[role="menu"]` containers (keyboard-opened Settings menu).
  - What-If status pill tooltip (`title`) stays synchronized during slider and preset updates.

---

## Verification Summary

- **Lint:** `npm run lint` — 0 errors, 0 warnings.
- **Automated Tests:** `157 / 157` passing (27 suites).
- **Auth Flow Check:** Isolated Electron `test:auth` passed (`EXIT_CODE=0`).
- **Update Checker:** Verified `v1.2.1 → v1.2.2` upgrade detection and trusted GitHub release URL validation.
- **Packaging:** Clean `app.asar` containing only the 23 production files (zero `.map` files, tests, logs, or user data).

**Upgrade Notes:** Fully backward-compatible with `v1.2.1`. Installing `Cursa-Setup-1.2.2.exe` preserves existing profiles, sessions, and backups in `%APPDATA%\google-calendar-win`.
