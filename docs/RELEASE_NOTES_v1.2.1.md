# 🛡️ Cursa — v1.2.1 Security & Reliability Release

**Endurecimiento integral de seguridad, privacidad, fiabilidad de sincronización y transparencia previa al lanzamiento público.**

---

## 📥 Descargas y verificación

| Asset | Plataforma | Descripción |
| :--- | :--- | :--- |
| 🚀 **Cursa-Setup-1.2.1.exe** | Windows 10/11 x64 | **Instalador NSIS por usuario (Recomendado):** sin permisos UAC, accesos directos automáticos. |
| 📦 **Cursa-v1.2.1-windows-x64.zip** | Windows 10/11 x64 | **Distribución Portable:** descomprimir y ejecutar `Cursa.exe` sin tocar el registro. |
| 🔐 **SHA256SUMS.txt** | Verificación | Hashes SHA-256 oficiales para comprobar la integridad de las descargas. |

> **Nota sobre Windows SmartScreen:** Al ser un proyecto de código abierto sin certificado comercial de firma de código, Windows puede mostrar *"Editor desconocido"* la primera vez. Verifica el hash con `Get-FileHash .\Cursa-Setup-1.2.1.exe -Algorithm SHA256` contra `SHA256SUMS.txt` antes de pulsar *Más información → Ejecutar de todas formas*.

---

## 🔒 Mejoras de Seguridad y Privacidad (P0 + P1)

- **Navegación endurecida en `mainWindow` y Coolors.co:** El flujo SSO queda fijado al origen del proveedor redirigido mostrando su dominio en el título de ventana; la ventana de Coolors.co corre en partición aislada sin permisos y restringida estrictamente a `https://coolors.co`.
- **Aislamiento multi-cuenta sin pérdida de datos:** Migración segura de claves heredadas sin fuga entre cuentas y copias automáticas separadas por cuenta (`backups/<cuenta>/auto-YYYY-MM-DD.cursa.json`).
- **Protección de clave Gemini API:** La clave se envía mediante cabecera HTTP `x-goog-api-key` (nunca en la URL), ligada al identificador de cuenta y sin fallback silencioso a texto plano en `localStorage` si DPAPI falla.
- **Documentación y transparencia:** Incorporados `PRIVACY.md`, `SECURITY.md`, aviso explícito previo al uso de Gemini/notas de voz, restauración de enlaces `Términos – Privacidad` de Google Calendar y título independiente `Cursa Desktop`.

## 🛠️ Fiabilidad y Mantenimiento

- **Cero fallos silenciosos:** Confirmación explícita al editar, mover y guardar notas en Google Calendar, avisos reales ante fallos de creación de calendarios secundarios o fallback al calendario primario, y supresión de chips estricta por `eventId`.
- **Cambio de año Diciembre → Enero:** Detección correcta del año en exámenes y entregas de enero vistos en diciembre sin año explícito.
- **Logs rotativos sanitizados y recuperación de crashes:** Registro local rotativo (1 MB) en `userData/logs/cursa.log` con redacción automática de claves API, tokens y correos, más recuperación automática ante caídas del renderer.
- **Aviso pasivo de actualizaciones:** Notificación discreta y descartable cuando haya una nueva versión oficial en GitHub Releases.
- **133/133 tests automatizados** (27 suites) y **0 errores/warnings en ESLint**.
