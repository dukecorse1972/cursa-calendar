<div align="center">

  <img src="assets/icon.png" width="88" height="88" alt="Cursa Logo" />

  <h1>Cursa</h1>

  <p>
    <strong>Your Google Calendar, supercharged for university life on Windows.</strong><br />
    Distraction-free desktop workstation · 0ms focus tabs · AI &amp; voice What-If grade simulator · Warm Paper Cream theme · 100% local-first &amp; private.
  </p>

  <p>
    <strong>🇬🇧 English</strong> &nbsp;·&nbsp; <a href="README.es.md">🇪🇸 Leer en Español</a>
  </p>

  <p>
    <a href="https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-Setup-1.2.1.exe"><img src="https://img.shields.io/badge/Download-Installer_.exe-2563eb?style=for-the-badge&logo=windows&logoColor=white" alt="Download Windows Installer" /></a>
    <a href="https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-v1.2.1-windows-x64.zip"><img src="https://img.shields.io/badge/Portable-.zip_(x64)-334155?style=for-the-badge&logo=files&logoColor=white" alt="Download Portable ZIP" /></a>
    <a href="docs/RELEASE_NOTES_v1.2.1.md"><img src="https://img.shields.io/badge/Release-v1.2.1-059669?style=for-the-badge&logo=github&logoColor=white" alt="Release v1.2.1 Notes" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Version-1.2.1-059669?style=flat-square" alt="Version 1.2.1" />
    <img src="https://img.shields.io/badge/Tests-133%2F133_Passing-22c55e?style=flat-square&logo=node.js&logoColor=white" alt="133 of 133 Tests Passing" />
    <img src="https://img.shields.io/badge/Windows-10_%7C_11_(x64)-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows 10 and 11" />
    <img src="https://img.shields.io/badge/Electron_44-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="Electron 44 and TypeScript" />
    <img src="https://img.shields.io/badge/License-MIT-eab308?style=flat-square" alt="MIT License" />
  </p>

  <p>
    <a href="#-why-cursa">Why Cursa</a> &nbsp;·&nbsp;
    <a href="#-key-features">Features</a> &nbsp;·&nbsp;
    <a href="#-curated-study-palettes--coolorsco">Palettes</a> &nbsp;·&nbsp;
    <a href="#-download--install">Download</a> &nbsp;·&nbsp;
    <a href="#-keyboard-shortcuts">Shortcuts</a> &nbsp;·&nbsp;
    <a href="#-privacy--security-by-design">Privacy</a> &nbsp;·&nbsp;
    <a href="#-local-development--architecture">Developers</a>
  </p>

</div>

<p align="center">
  <img src="assets/app-showcase.png" width="100%" alt="Cursa v1.2.1 running over Google Calendar with Dark Mode and Badge Pro chips" />
</p>

---

## 💡 Why Cursa?

**Google Calendar** is unbeatable at syncing events, but it was never built for university life: it mixes lectures with birthdays, treats a 60% final exam the same as a minor reminder, and forces you into fragile spreadsheets to figure out what score you need to pass.

**Cursa** wraps your official Google Calendar in a calm, native Windows academic workstation — zero middleware servers, zero subscriptions, and all your data stays on your machine.

| Daily Workflow | ❌ Before (Google Calendar + Excel + Notion) | ✅ With Cursa v1.2.1 |
| :--- | :--- | :--- |
| **Separating classes & exams** | Manually toggling 10 calendars every morning | **0ms focus tabs** via <kbd>1</kbd> Classes · <kbd>2</kbd> Exams & Deadlines · <kbd>3</kbd> All |
| **Solving required exam scores** | Broken Excel formulas with no cutoff rules | **What-If Simulator** with 3-level cutoffs, caps, bonuses & Undo/Redo |
| **Setting up a syllabus** | 30 minutes copying weights from a PDF | **Voice or text onboarding** via Gemini 2.5 Flash (or 100% manual offline) |
| **Late-night study sessions** | Harsh white glare or generic dark mode | **Papel Crema** warm matte theme + Dark + 6 palettes + Coolors.co |
| **Switching semesters** | Overwriting data or losing past courses | **Multi-term Career Plan** + automatic daily `.cursa.json` backups |

---

## ✨ Key Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎯 0ms Focus Tabs</h3>
      Switch academic context instantly at the CSS rendering layer — no page reloads:
      <ul>
        <li><kbd>1</kbd> <strong>CLASSES</strong> — Show only your lecture calendars.</li>
        <li><kbd>2</kbd> <strong>EXAMS &amp; DEADLINES</strong> — Isolate midterms, finals &amp; submissions.</li>
        <li><kbd>3</kbd> <strong>ALL</strong> — Unified academic view with zero birthday/promo clutter.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🧮 What-If Grade Simulator</h3>
      Flip between <code>Calendar ⇄ Grades</code> in 0ms and model real university rules:
      <ul>
        <li><strong>Reverse solver</strong>: pick a target (<code>5.0</code>, <code>7.0</code>, <code>9.0</code>) and see the exact score needed.</li>
        <li><strong>Real grading math</strong>: 3-level cutoffs, caps, bonuses, fractions &amp; ECTS weighting.</li>
        <li><strong>Undo / Redo</strong> (<kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd>) and direct linking to calendar events.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎙️ Voice &amp; AI Syllabus Onboarding</h3>
      Set up a complex grading scheme in seconds with <strong>Google Gemini 2.5 Flash</strong>:
      <ul>
        <li>Dictate out loud or paste your syllabus — Gemini outputs structured weights, exams &amp; cutoffs in JSON.</li>
        <li><strong>Optional &amp; BYOK</strong>: bring your own API key (encrypted via Windows DPAPI) or run 100% offline.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎨 Papel Crema, 6 Palettes &amp; Coolors.co</h3>
      Crafted for long study sessions without eye strain:
      <ul>
        <li><strong>Light</strong>, <strong>Dark</strong>, and warm matte <strong>Papel Crema</strong> themes.</li>
        <li><strong>6 curated study palettes</strong> (including colorblind-friendly Okabe-Ito) with per-subject rotation.</li>
        <li><strong>Embedded Coolors.co dock</strong> &amp; Color Hunt / HEX importer for harmonic palettes on the fly.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📅 Badge Pro, Double-Click &amp; Unified Editor</h3>
      Surgical UI integration that blends natively into Google Calendar:
      <ul>
        <li><strong>Badge Pro HSL</strong>: solid gold-bordered exam cards, soft pastel deadlines &amp; <strong>✓ DONE</strong> dimming.</li>
        <li><strong>Double-click</strong> any grid slot for instant academic event creation.</li>
        <li><strong>Native ⚙️ Gear Integration</strong> (<kbd>Ctrl</kbd>+<kbd>,</kbd>) without breaking Google's top bar.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🗂️ Multi-Term Career Plan &amp; Auto-Backups</h3>
      Built to follow you through your entire degree, not just one semester:
      <ul>
        <li><strong>Isolated academic terms</strong> so past courses never collide with current ones.</li>
        <li><strong>Account-isolated daily backups</strong> stored locally per Google account.</li>
        <li><strong>Portable <code>.cursa.json</code> archives</strong> for 1-click export/import across machines.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🎨 Curated Study Palettes + Coolors.co

Pick from **6 curated study palettes** in one click, fine-tune each subject individually, or import any palette live from the embedded **Coolors.co** dock (also supports **Color Hunt** URLs and raw `#HEX` lists):

| Palette | Inspiration | Signature Swatches |
| :--- | :--- | :--- |
| **Zebra Mildliner™ Pastel** | Japanese study highlighters (*GoodNotes / Notion*) | `#98D5E8` · `#A1D0CA` · `#F0F4A3` · `#FFB6D9` · `#FFDFB5` |
| **Catppuccin™ Pastel** | Soothing high-contrast community palette | `#74C7EC` · `#A6E3A1` · `#FAB387` · `#CBA6F7` · `#F38BA8` |
| **Nord™ Frost & Aurora** | Balanced arctic aesthetics for deep focus | `#88C0D0` · `#81A1C1` · `#A3BE8C` · `#EBCB8B` · `#D08770` |
| **Morandi Editorial** | Muted earthy editorial tones | `#99B9C6` · `#A9B4A1` · `#DAC5C3` · `#B7A9B3` · `#DB787A` |
| **Rosé Pine Dawn** | Soft warm editorial tones for long study sessions | `#9CCFD8` · `#56949F` · `#EA9D34` · `#D7827E` · `#907AA9` |
| **Okabe-Ito (Colorblind-Friendly)** | Scientific accessibility & high-contrast universal design | `#56B4E9` · `#009E73` · `#F0E442` · `#E69F00` · `#CC79A7` |

---

## 📥 Download & Install

| Package | Best for | Direct Download (v1.2.1) |
| :--- | :--- | :--- |
| **Official Installer (.exe)** | Daily use — installs to `%LOCALAPPDATA%\Programs\Cursa` with no admin/UAC prompts and creates Desktop & Start Menu shortcuts. | [**⬇ Cursa-Setup-1.2.1.exe**](https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-Setup-1.2.1.exe) |
| **Portable Build (.zip)** | Trying Cursa without registry changes *(session & backups stored locally in `%APPDATA%\cursa-desktop`)*. | [**📦 Cursa-v1.2.1-windows-x64.zip**](https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-v1.2.1-windows-x64.zip) |

> [!NOTE]
> **Windows SmartScreen & SHA-256 Verification**
> Because Cursa is an independent open-source release without a paid commercial code-signing certificate, Windows SmartScreen may display *"Windows protected your PC — Unknown publisher"* on first launch. You can verify the installer against `SHA256SUMS.txt` (published in every GitHub Release) before clicking **More info → Run anyway**:
> ```powershell
> Get-FileHash .\Cursa-Setup-1.2.1.exe -Algorithm SHA256
> ```

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :---: | :--- |
| <kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd> | Switch instantly between **CLASSES**, **EXAMS & DEADLINES**, and **ALL** |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Open **🎓 Course Settings** (subjects, palettes, terms & backups) |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Undo / Redo inside the What-If Grade Simulator |
| <kbd>Double-click</kbd> | Quick-create an academic event directly on the calendar grid |
| <kbd>Esc</kbd> | Close active modal or return to Calendar view |
| <kbd>t</kbd> · <kbd>j</kbd> / <kbd>k</kbd> | Jump to **Today** · Navigate previous / next week |

---

## 🔒 Privacy & Security by Design

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🛡️ Zero Telemetry &amp; Zero Middleware</strong><br />
      No analytics, no tracking, no third-party servers. Authentication happens directly with <code>accounts.google.com</code>.<br /><br />
      <strong>🔑 Windows DPAPI Encryption</strong><br />
      Optional Gemini API keys are encrypted locally using Electron <code>safeStorage</code> (Windows DPAPI), never stored in plaintext.
    </td>
    <td width="50%" valign="top">
      <strong>🧱 Sandboxed &amp; Context-Isolated</strong><br />
      Isolated Chromium partition (<code>persist:gcal_session</code>), <code>contextIsolation: true</code>, <code>sandbox: true</code>, and strict IPC validation.<br /><br />
      <strong>📄 Full Transparency</strong><br />
      100% auditable source. Read <a href="PRIVACY.md">PRIVACY.md</a> and <a href="SECURITY.md">SECURITY.md</a> for full architecture details.
    </td>
  </tr>
</table>

---

## ❓ FAQ

<details>
<summary><strong>Do I need a Gemini API key to use Cursa?</strong></summary>

No. Calendar focus tabs, themes, palettes, and the full What-If Grade Simulator work **100% offline with no API key**. Gemini 2.5 Flash is strictly optional if you want to dictate or paste your syllabus to auto-populate grading weights.
</details>

<details>
<summary><strong>Does Cursa modify or delete my Google Calendar events automatically?</strong></summary>

Never without your explicit action. Cursa only enhances rendering and filtering on top of Google Calendar; events are created, edited, or moved only when you do so directly from the editor or via double-click.
</details>

<details>
<summary><strong>How do I move my data to a new PC or semester?</strong></summary>

Cursa keeps automatic daily backups isolated per Google account and lets you export/import your entire multi-term career plan in a single portable `.cursa.json` file.
</details>

---

## 💻 Local Development & Architecture

<details>
<summary><strong>Requirements, npm scripts, 4-layer architecture &amp; Architectural Contracts</strong></summary>

### Requirements
- **Node.js**: v20+ LTS
- **npm**: v10+
- **OS**: Windows 10 or 11 (x64)

### Quick Start
```bash
# 1. Clone the repository
git clone https://github.com/dukecorse1972/cursa-calendar.git
cd cursa-calendar

# 2. Install dependencies
npm install

# 3. Run linter & all 133 automated tests (27 suites)
npm run lint
npm test

# 4. Launch in development mode
npm start
```

### Project Scripts
| Command | Description |
| :--- | :--- |
| `npm start` / `npm run dev` | Compiles TypeScript + preload bundle and launches Cursa in Electron |
| `npm test` | Runs all **133 automated tests** (27 suites) with Node's native test runner |
| `npm run lint` | Audits `src/` with ESLint + TypeScript ESLint |
| `npm run pack` | Builds unpacked portable folder in `release/win-unpacked/` |
| `npm run dist` | Packages NSIS installer `Cursa-Setup-1.2.1.exe` in `release/` |
| `npm run shortcut` | Creates or repairs Windows Desktop & Start Menu shortcuts |

> [!IMPORTANT]
> **Architectural Contracts & Invariants:** Before modifying critical calendar, sync, or term-isolation flows, review the canonical contract document [docs/CONTRATOS_INTOCABLES.md](docs/CONTRATOS_INTOCABLES.md).

### 4-Layer Architecture
```mermaid
flowchart TD
    subgraph OS["Windows 10/11"]
        Tray["System Tray & Shortcuts"]
        DPAPI["Windows DPAPI (safeStorage)"]
    end

    subgraph Main["Electron Main"]
        Session["Isolated Session ('persist:gcal_session')"]
        Window["BrowserWindow (Sandbox + ContextIsolation)"]
        IPC["Async Queue & IPC Handlers"]
    end

    subgraph Preload["Preload Bridge"]
        API["window.gcalDesktopAPI (contextBridge)"]
        Val["Runtime Validators"]
    end

    subgraph Injected["Injected Academic Layer"]
        State["AppState (Reactive Store)"]
        Theme["ThemeManager (Light / Dark / Papel Crema)"]
        Adapter["GoogleCalendarAdapter (CSS Filters & Badge Pro)"]
        Grades["What-If Grade Engine & Gemini Voice Onboarding"]
    end

    Tray --> Window
    DPAPI --> IPC
    Window --> Session
    Window --> IPC
    IPC <--> API
    API --> Val
    API --> Injected
    Injected --> Adapter
    Injected --> Grades
    Injected --> Theme
```

</details>

---

## 🤝 Contributing & License

Found a bug or have an idea for next semester? Open an [Issue](https://github.com/dukecorse1972/cursa-calendar/issues) or submit a Pull Request making sure `npm run lint` and `npm test` pass.

Distributed under the [**MIT License**](LICENSE). Developed by **Dario** ([@dukecorse1972](https://github.com/dukecorse1972)). If Cursa helps you ace your semester, consider dropping a ⭐ on the repo!

> **Trademark & Independence Notice:** Cursa is an independent open-source project for educational and personal productivity use. It is **not** affiliated with, endorsed, sponsored, or certified by Google LLC or Alphabet Inc. *Google*, *Google Calendar*, and their logos are registered trademarks of Google LLC.

---

<p align="center">
  Built for students who prefer calm focus &nbsp;·&nbsp; <a href="docs/RELEASE_NOTES_v1.2.1.md">Changelog v1.2.1</a> &nbsp;·&nbsp; <a href="PRIVACY.md">Privacy</a> &nbsp;·&nbsp; <a href="SECURITY.md">Security</a>
</p>
