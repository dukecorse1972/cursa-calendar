# 🎓 Cursa — v1.2.0 Official Release

**The High-Performance Academic Workstation & Productivity Companion for Google Calendar on Windows.**

We are pleased to announce **Cursa v1.2.0**! This release brings major upgrades across security & local privacy, unified calendar editing, warm matte Paper Cream (*Papel Crema*) appearance, an integrated Coolors.co palette generator, and multimodal voice notes powered by Google Gemini 2.5 Flash.

---

## 📥 Downloads & Assets

| Asset | Platform | Description | Size |
| :--- | :--- | :--- | :--- |
| 🚀 **Cursa-Setup-1.2.0.exe** | Windows 10/11 x64 | **Official NSIS Installer (Recommended):** Per-user install, zero UAC elevation, desktop & start menu shortcuts. | ~80 MB |
| 📦 **Cursa-v1.2.0-windows-x64.zip** | Windows 10/11 x64 | **Portable Distribution:** Unzip anywhere, run on USB drives without touching registry. | ~115 MB |
| 📝 **Source Code (zip)** | Multi-platform | Full TypeScript codebase, 126 automated tests, and build scripts. | — |

---

## 🌟 What's New in v1.2.0

### 1. 🔐 Security, Privacy & Local Data Health
- **Windows DPAPI Encryption (`safeStorage`):** Gemini API keys are now encrypted natively via Windows DPAPI and stored atomically in `userData/secrets/`, with automatic transparent migration from legacy local storage.
- **Automatic Daily Rotating Backups:** Silent SHA-256 deduplicated `.cursa.json` backups saved atomically on disk (up to 10 rolling copies) with 1-click folder access.
- **Safe Deleted-Event Pruning:** Retrocompatible deletion records automatically purge stale entries only when cloud-confirmed, older than 30 days, and absent from the calendar DOM.
- **Top-Level `🔒 Privacidad` Panel:** Immediately accessible from the *Ajustes de Curso* header showing local storage usage, DPAPI encryption status, auto-backup stats, and calendar health diagnostics.

### 2. 📅 Calendar Productivity Upgrades
- **Unified Event Editor (`✏️ Editar evento`):** Edit event type (`Examen ⇄ Entrega`), subject, title, date, start/end time, and notes from a single unified inline panel inside the detail modal.
- **Empty-Slot Quick Create:** Double-click or `Alt + Click` any empty slot on the *Exámenes y Entregas* grid to open the academic creator pre-filled with the exact date and 30-minute snapped time — cleanly intercepted without triggering native Google Calendar popups.
- **Secondary Calendar Diagnostics:** Automatic detection and 1-click repair if the `Exámenes` or `Entregas` secondary calendars are missing.

### 3. 🎨 Aesthetics, Appearance & Integrated Coolors.co
- **Warm Matte *Papel Crema* Theme (`📜`) + Quick Switcher:** Switch seamlessly between **Light (`☀️`)**, **Dark (`🌙`)**, and low-luminance **Papel Crema (`📜`)** directly from Google Calendar's gear menu (`⚙️`) or *Ajustes de Curso*, harmonized across both Google Calendar Material 3 tokens and the Grade Simulator.
- **160ms Morph Transition:** Smooth animated transition when switching between Calendar and Calificaciones (respecting `prefers-reduced-motion`).
- **Expanded Palette Studio & Coolors.co Integration:** Includes *Rosé Pine Dawn* and *Okabe-Ito* palettes, safe palette deletion (enforcing minimum 1), direct URL/`#HEX` import, and an integrated **Coolors.co** window with a floating dock supporting 2–10 harmonic colors and 1-click installation.

### 4. 🧮 Grade Simulator & Multimodal Gemini AI
- **Direct Points (`/pts`) & Fractions Input:** Toggle `/10 ⇄ /pts` or enter fractions directly (e.g., `2.5/3`, `14/20`) with automatic scale conversion.
- **Undo / Redo (`Ctrl+Z` / `Ctrl+Y`):** Full state history stack with toolbar buttons (`↶` / `↷`) for stress-free What-If experimentation.
- **Subject Version History (`🕒`):** Automatic snapshots of the last 5 evaluation configurations per subject with 1-click restore.
- **Ambiguity Detector:** Gemini detects ambiguous or contradictory syllabus rules and offers quick-reply clarification buttons before applying changes.
- **Voice Notes (`🎤`) with Literal Transcription:** Record your grading scheme with a live timer and microphone level meter, encoded cleanly as 16 kHz PCM `audio/wav` for Gemini 2.5 Flash, displaying the literal transcript directly in your chat bubble.

### 5. 🛡️ Quality Gate & Reliability
- **126 Automated Unit & Integration Tests:** 27 test suites passing at 100% with 0 ESLint errors/warnings and zero regressions.

---

## 💻 System Requirements
- **OS:** Windows 10 or Windows 11 (64-bit)
- **Account:** Google Account with Google Calendar
- **Installation:** No administrative privileges required (`%LOCALAPPDATA%\Programs\Cursa`)
