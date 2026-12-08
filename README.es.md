<div align="center">

  <img src="assets/icon.png" width="88" height="88" alt="Logo de Cursa" />

  <h1>Cursa</h1>

  <p>
    <strong>Tu Google Calendar universitario, sin distracciones y con superpoderes académicos.</strong><br />
    App de escritorio para Windows · Pestañas de foco en 0ms · Simulador de notas What-If con IA y voz · Tema Papel Crema · 100% local-first y privado.
  </p>

  <p>
    <a href="README.md">🇬🇧 English</a> &nbsp;·&nbsp; <strong>🇪🇸 Español</strong>
  </p>

  <p>
    <a href="https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-Setup-1.2.1.exe"><img src="https://img.shields.io/badge/Descargar-Instalador_.exe-2563eb?style=for-the-badge&logo=windows&logoColor=white" alt="Descargar Instalador Windows" /></a>
    <a href="https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-v1.2.1-windows-x64.zip"><img src="https://img.shields.io/badge/Portable-.zip_(x64)-334155?style=for-the-badge&logo=files&logoColor=white" alt="Descargar Portable ZIP" /></a>
    <a href="docs/RELEASE_NOTES_v1.2.1.md"><img src="https://img.shields.io/badge/Release-v1.2.1-059669?style=for-the-badge&logo=github&logoColor=white" alt="Notas de Versión v1.2.1" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Versi%C3%B3n-1.2.1-059669?style=flat-square" alt="Versión 1.2.1" />
    <img src="https://img.shields.io/badge/Tests-133%2F133_Passing-22c55e?style=flat-square&logo=node.js&logoColor=white" alt="133 de 133 Tests pasando" />
    <img src="https://img.shields.io/badge/Windows-10_%7C_11_(x64)-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows 10 y 11" />
    <img src="https://img.shields.io/badge/Electron_44-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="Electron 44 y TypeScript" />
    <img src="https://img.shields.io/badge/Licencia-MIT-eab308?style=flat-square" alt="Licencia MIT" />
  </p>

  <p>
    <a href="#-por-qué-cursa">Por qué Cursa</a> &nbsp;·&nbsp;
    <a href="#-características-principales">Características</a> &nbsp;·&nbsp;
    <a href="#-paletas-de-autor--coolorsco">Paletas</a> &nbsp;·&nbsp;
    <a href="#-descarga-e-instalación">Descarga</a> &nbsp;·&nbsp;
    <a href="#-atajos-de-teclado">Atajos</a> &nbsp;·&nbsp;
    <a href="#-privacidad-y-seguridad-por-diseño">Privacidad</a> &nbsp;·&nbsp;
    <a href="#-desarrollo-local-y-arquitectura">Desarrollo</a>
  </p>

</div>

<p align="center">
  <img src="assets/app-showcase.png" width="100%" alt="Captura real de Cursa v1.2.1 sobre Google Calendar con modo oscuro y chips Badge Pro" />
</p>

---

## 💡 ¿Por qué Cursa?

**Google Calendar** es imbatible sincronizando eventos, pero no fue diseñado para sobrevivir a un cuatrimestre universitario: mezcla clases con cumpleaños, no distingue un parcial del 60% de una entrega menor y te obliga a mantener hojas de Excel aparte para calcular tus notas.

**Cursa** envuelve tu Google Calendar oficial en una estación de trabajo académica nativa para Windows: sin servidores intermedios, sin suscripciones y con tus datos siempre en tu ordenador.

| Flujo habitual | ❌ Antes (Google Calendar + Excel + Notion) | ✅ Con Cursa v1.2.1 |
| :--- | :--- | :--- |
| **Separar clases y exámenes** | Activar y desactivar 10 calendarios a mano cada día | Pestañas **0ms** con teclas <kbd>1</kbd> Clases · <kbd>2</kbd> Entregas · <kbd>3</kbd> Todo |
| **Calcular qué nota necesitas** | Fórmulas rotas en Excel sin notas de corte ni topes | **Simulador What-If** con cortes en 3 niveles, bonos, topes y Undo/Redo |
| **Configurar el temario** | 30 minutos copiando ponderaciones de la guía docente | **Dictado por voz o texto** con Gemini 2.5 Flash (o 100% manual offline) |
| **Estudiar de noche** | Blanco cegador o modo oscuro genérico de alto contraste | **Papel Crema** (mate cálido) + Oscuro + 6 paletas + Coolors.co |
| **Cambiar de cuatrimestre** | Sobrescribir datos o perder el historial del curso anterior | **Plan de Carrera multi-cuatrimestre** + auto-backups `.cursa.json` |

---

## ✨ Características Principales

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎯 Modos de Concentración en 0ms</h3>
      Cambia de contexto instantáneamente sin recargar la página, aplicado a nivel de motor CSS:
      <ul>
        <li><kbd>1</kbd> <strong>CLASES</strong> — Solo tus calendarios lectivos.</li>
        <li><kbd>2</kbd> <strong>ENTREGAS Y EXÁMENES</strong> — Aísla parciales y deadlines críticos.</li>
        <li><kbd>3</kbd> <strong>TODO</strong> — Vista unificada sin ruido (oculta cumpleaños y promos).</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🧮 Simulador de Notas What-If</h3>
      Alterna en 0ms entre <code>Calendar ⇄ Calificaciones</code> y calcula tu nota real:
      <ul>
        <li><strong>Cálculo inverso</strong>: fija tu meta (<code>5.0</code>, <code>7.0</code>, <code>9.0</code>) y ve qué necesitas sacar.</li>
        <li><strong>Reglas universitarias reales</strong>: cortes en 3 niveles, topes, bonos, fracciones y ECTS.</li>
        <li><strong>Undo / Redo</strong> (<kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd>) y vinculación directa con eventos del calendario.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎙️ Onboarding por Voz y Texto con IA</h3>
      Configura una asignatura compleja en segundos usando <strong>Google Gemini 2.5 Flash</strong>:
      <ul>
        <li>Explica de viva voz o pega la guía docente: la IA estructura pesos, exámenes y notas de corte en JSON.</li>
        <li><strong>Opcional y privado</strong>: trae tu propia API key (cifrada con Windows DPAPI) o úsalo 100% manual offline.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎨 Papel Crema, 6 Paletas y Coolors.co</h3>
      Diseñado para pasar horas estudiando sin fatiga visual:
      <ul>
        <li>Modos <strong>Claro</strong>, <strong>Oscuro</strong> y <strong>Papel Crema</strong> (estética cálida mate).</li>
        <li><strong>6 paletas curadas</strong> de estudio (incluida Okabe-Ito dalto-amigable) con rotación automática.</li>
        <li><strong>Dock interactivo de Coolors.co</strong> e importador de Color Hunt / HEX al vuelo.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📅 Badge Pro, Doble Clic y Editor Unificado</h3>
      Interacción quirúrgica mimetizada con el calendario oficial:
      <ul>
        <li><strong>Badge Pro HSL</strong>: exámenes con bloque sólido y borde dorado; entregas en pastel; marca <strong>✓ HECHA</strong> para atenuar.</li>
        <li><strong>Doble clic</strong> sobre cualquier franja para crear eventos académicos al instante.</li>
        <li><strong>Ajustes integrados en ⚙️</strong> (<kbd>Ctrl</kbd>+<kbd>,</kbd>) sin desalinear la barra de Google.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🗂️ Plan de Carrera y Auto-Backups</h3>
      Pensado para acompañarte durante toda la carrera, no solo un mes:
      <ul>
        <li><strong>Multi-cuatrimestre</strong>: organiza cursos y periodos aislados sin mezclar notas ni calendarios.</li>
        <li><strong>Copias automáticas diarias</strong> aisladas por cuenta de Google.</li>
        <li><strong>Exportación portable <code>.cursa.json</code></strong> para llevarte todo tu historial a otro PC.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🎨 Paletas de Autor + Coolors.co

Elige entre **6 paletas curadas** de papelería universitaria en un clic, ajusta cada asignatura individualmente o importa cualquier paleta en vivo desde el **Dock de Coolors.co** integrado (también admite enlaces de **Color Hunt** y listas `#HEX`):

| Paleta | Inspiración | Tonos principales |
| :--- | :--- | :--- |
| **Zebra Mildliner™ Pastel** | Subrayadores japoneses de estudio (*GoodNotes / Notion*) | `#98D5E8` · `#A1D0CA` · `#F0F4A3` · `#FFB6D9` · `#FFDFB5` |
| **Catppuccin™ Pastel** | Paleta comunitaria relajante de alto contraste | `#74C7EC` · `#A6E3A1` · `#FAB387` · `#CBA6F7` · `#F38BA8` |
| **Nord™ Frost & Aurora** | Estética nórdica ártica equilibrada para concentración | `#88C0D0` · `#81A1C1` · `#A3BE8C` · `#EBCB8B` · `#D08770` |
| **Morandi Editorial** | Tonos terrosos apagados de diseño editorial | `#99B9C6` · `#A9B4A1` · `#DAC5C3` · `#B7A9B3` · `#DB787A` |
| **Rosé Pine Dawn** | Editorial suave y cálida para sesiones largas | `#9CCFD8` · `#56949F` · `#EA9D34` · `#D7827E` · `#907AA9` |
| **Okabe-Ito (Dalto-Amigable)** | Paleta científica de accesibilidad y alto contraste | `#56B4E9` · `#009E73` · `#F0E442` · `#E69F00` · `#CC79A7` |

---

## 📥 Descarga e Instalación

| Formato | Recomendado para | Descarga directa (v1.2.1) |
| :--- | :--- | :--- |
| **Instalador Oficial (.exe)** | Uso diario — instala en `%LOCALAPPDATA%\Programs\Cursa` sin permisos de administrador ni UAC y crea accesos directos en Escritorio y Menú Inicio. | [**⬇ Cursa-Setup-1.2.1.exe**](https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-Setup-1.2.1.exe) |
| **Versión Portable (.zip)** | Probar sin instalar ni tocar el registro de Windows *(los datos y backups se guardan en `%APPDATA%\cursa-desktop`)*. | [**📦 Cursa-v1.2.1-windows-x64.zip**](https://github.com/dukecorse1972/cursa-calendar/releases/download/v1.2.1/Cursa-v1.2.1-windows-x64.zip) |

> [!NOTE]
> **Nota sobre Windows SmartScreen y verificación SHA-256**
> Cursa es software libre de código abierto sin certificado comercial de firma de pago, por lo que Windows SmartScreen puede mostrar *"Windows protegió su PC — Editor desconocido"* la primera vez. Puedes verificar la integridad del ejecutable contra `SHA256SUMS.txt` (publicado en cada GitHub Release) antes de pulsar **Más información → Ejecutar de todas formas**:
> ```powershell
> Get-FileHash .\Cursa-Setup-1.2.1.exe -Algorithm SHA256
> ```

---

## ⌨️ Atajos de Teclado

| Atajo | Acción |
| :---: | :--- |
| <kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd> | Cambiar al instante entre **CLASES**, **ENTREGAS Y EXÁMENES** y **TODO** |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Abrir **🎓 Ajustes de Curso** (asignaturas, paletas, periodos y backups) |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Deshacer / Rehacer cambios en el Simulador de Calificaciones |
| <kbd>Doble clic</kbd> | Creación rápida de evento académico directamente en la rejilla del calendario |
| <kbd>Esc</kbd> | Cerrar cualquier modal activo o volver a la vista de Calendario |
| <kbd>t</kbd> · <kbd>j</kbd> / <kbd>k</kbd> | Ir a **Hoy** · Navegar a la semana anterior / siguiente |

---

## 🔒 Privacidad y Seguridad por Diseño

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🛡️ Cero servidores propios y cero telemetría</strong><br />
      Cursa no recopila analíticas ni rastrea tu actividad. Tu inicio de sesión ocurre directamente contra <code>accounts.google.com</code>.<br /><br />
      <strong>🔑 Cifrado Windows DPAPI</strong><br />
      Si decides configurar tu API key de Gemini, se cifra localmente con <code>safeStorage</code> (DPAPI nativo de Windows), nunca en texto plano.
    </td>
    <td width="50%" valign="top">
      <strong>🧱 Sandbox y Context Isolation</strong><br />
      Partición aislada (<code>persist:gcal_session</code>), <code>contextIsolation: true</code>, <code>sandbox: true</code> y validación estricta en el puente IPC.<br /><br />
      <strong>📄 Transparencia total</strong><br />
      Código 100% auditable. Consulta <a href="PRIVACY.md">PRIVACY.md</a> y <a href="SECURITY.md">SECURITY.md</a> para el detalle completo.
    </td>
  </tr>
</table>

---

## ❓ Preguntas Frecuentes

<details>
<summary><strong>¿Necesito una API key de Gemini para usar Cursa?</strong></summary>

No. Todas las funciones del calendario, pestañas de foco, temas, paletas y el Simulador de Notas funcionan **100% sin IA y sin claves**. La API key gratuita de Google Gemini solo es opcional si quieres dictar por voz o pegar tu guía docente para rellenar las ponderaciones automáticamente.
</details>

<details>
<summary><strong>¿Cursa modifica o borra mis eventos de Google Calendar por su cuenta?</strong></summary>

Nunca sin tu acción directa. Cursa aplica sus mejoras visuales y filtros sobre la interfaz oficial de Google Calendar; solo crea, edita o mueve eventos cuando tú lo haces explícitamente desde el editor o con doble clic.
</details>

<details>
<summary><strong>¿Qué pasa con mis datos si cambio de ordenador o de cuatrimestre?</strong></summary>

Cursa guarda copias automáticas diarias aisladas por cuenta de Google en tu PC y te permite exportar/importar tu historial completo en un único archivo portable `.cursa.json`.
</details>

---

## 💻 Desarrollo Local y Arquitectura

<details>
<summary><strong>Requisitos, scripts, arquitectura en 4 capas y Contratos Intocables</strong></summary>

### Requisitos
- **Node.js**: v20+ LTS
- **npm**: v10+
- **OS**: Windows 10 u 11 (x64)

### Inicio Rápido
```bash
# 1. Clonar el repositorio
git clone https://github.com/dukecorse1972/cursa-calendar.git
cd cursa-calendar

# 2. Instalar dependencias
npm install

# 3. Verificar linter y las 133 pruebas automatizadas (27 suites)
npm run lint
npm test

# 4. Arrancar en modo desarrollo
npm start
```

### Scripts del Proyecto
| Comando | Descripción |
| :--- | :--- |
| `npm start` / `npm run dev` | Compila TypeScript + bundle preload y arranca Cursa en Electron |
| `npm test` | Ejecuta las **133 pruebas automatizadas** (27 suites) con el runner nativo de Node.js |
| `npm run lint` | Audita `src/` con ESLint + TypeScript ESLint |
| `npm run pack` | Genera la carpeta portable en `release/win-unpacked/` |
| `npm run dist` | Genera el instalador NSIS `Cursa-Setup-1.2.1.exe` en `release/` |
| `npm run shortcut` | Crea o repara los accesos directos en Windows |

> [!IMPORTANT]
> **Contratos de Arquitectura e Invariantes:** Antes de modificar flujos críticos (eventos, sincronización o aislamiento de periodos), lee el documento canónico [docs/CONTRATOS_INTOCABLES.md](docs/CONTRATOS_INTOCABLES.md).

### Arquitectura en 4 Capas
```mermaid
flowchart TD
    subgraph OS["Windows 10/11"]
        Tray["System Tray & Accesos Directos"]
        DPAPI["Windows DPAPI (safeStorage)"]
    end

    subgraph Main["Electron Main"]
        Session["Sesión Aislada ('persist:gcal_session')"]
        Window["BrowserWindow (Sandbox + ContextIsolation)"]
        IPC["Cola Asíncrona & Handlers IPC"]
    end

    subgraph Preload["Preload Bridge"]
        API["window.gcalDesktopAPI (contextBridge)"]
        Val["Validadores de Runtime"]
    end

    subgraph Injected["Capa Académica Inyectada"]
        State["AppState (Store Reactivo)"]
        Theme["ThemeManager (Claro / Oscuro / Papel Crema)"]
        Adapter["GoogleCalendarAdapter (Filtros CSS & Badge Pro)"]
        Grades["Motor What-If & Onboarding Voz Gemini"]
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

## 🤝 Contribuir y Licencia

¿Has encontrado un bug o tienes una idea para el próximo cuatrimestre? Abre un [Issue](https://github.com/dukecorse1972/cursa-calendar/issues) o envía una Pull Request asegurándote de que `npm run lint` y `npm test` pasen en verde.

Distribuido bajo la [**Licencia MIT**](LICENSE). Desarrollado por **Dario** ([@dukecorse1972](https://github.com/dukecorse1972)). Si Cursa te ayuda a aprobar este cuatrimestre, ¡considera dejar una ⭐ en el repositorio!

> **Aviso Legal y de Marcas:** Este proyecto es un desarrollo independiente de código abierto con fines educativos y de productividad personal. **No** está afiliado, respaldado, patrocinado ni certificado por Google LLC ni Alphabet Inc. *Google*, *Google Calendar* y sus respectivos logotipos son marcas registradas de Google LLC.

---

<p align="center">
  Hecho para estudiantes que prefieren estudiar en calma &nbsp;·&nbsp; <a href="docs/RELEASE_NOTES_v1.2.1.md">Changelog v1.2.1</a> &nbsp;·&nbsp; <a href="PRIVACY.md">Privacidad</a> &nbsp;·&nbsp; <a href="SECURITY.md">Seguridad</a>
</p>
