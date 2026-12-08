# Política de Privacidad — Cursa Desktop

**Última actualización:** Diciembre de 2026

## 1. Arquitectura 100 % local (sin servidores propios ni telemetría)

**Cursa Desktop** es una aplicación de escritorio de código abierto para Windows que se ejecuta íntegramente en tu dispositivo.

- El desarrollador **no opera servidores propios**, **no recopila telemetría**, **no utiliza analíticas ni rastreadores** y **no tiene acceso** a tu cuenta de Google, tus calendarios, tus calificaciones, tus notas ni tus grabaciones de voz.

## 2. Qué datos se almacenan localmente en tu equipo

Todos tus datos permanecen exclusivamente en tu ordenador, dentro de tu perfil de usuario de Windows (`%APPDATA%\cursa-desktop`, o rutas heredadas de versiones anteriores):

- **Sesión web de Google Calendar:** Cookies y estado de sesión gestionados por Chromium en la partición aislada `persist:gcal_session`.
- **Configuración académica, asignaturas, calificaciones y notas:** Almacenados en `localStorage` aislados por cuenta de Google.
- **Copias de seguridad automáticas:** Archivos `.cursa.json` rotativos (hasta 10 copias por cuenta) en `%APPDATA%\cursa-desktop\backups\<cuenta>\`.
- **Clave API de Google Gemini (opcional):** Cifrada de forma nativa mediante Windows DPAPI (`safeStorage`) en `%APPDATA%\cursa-desktop\secrets\`.

> **Aviso sobre equipos compartidos y versión portable:** Tanto la versión instalada como la versión `.zip` escriben su perfil en `%APPDATA%` del usuario activo de Windows. Si utilizas Cursa en un ordenador compartido, cierra sesión y elimina los datos locales al terminar.

## 3. Servicios externos con los que se comunica la aplicación

Cursa solo se comunica directamente desde tu equipo con los siguientes servicios de terceros cuando tú los utilizas:

1. **Google Calendar / Google Accounts (`calendar.google.com`, `accounts.google.com`):** Para iniciar sesión y mostrar/gestionar tus calendarios directamente con Google. El tratamiento de estos datos se rige por la [Política de Privacidad de Google](https://policies.google.com/privacy).
2. **Google Gemini API (`generativelanguage.googleapis.com`) — Opcional (BYOK):** Solo si introduces tu propia clave API de Google AI Studio y utilizas el asistente de guía docente o las notas de voz. En ese caso, el texto o audio que envíes se transmite directamente a Google bajo los [Términos de la API de Gemini](https://ai.google.dev/gemini-api/terms). Si no deseas enviar datos a la nube, puedes usar siempre el **Modo Local** sin clave API.
3. **Coolors.co (`coolors.co`) — Opcional:** Solo cuando abres el selector integrado de paletas de color, en una ventana con sesión aislada.

## 4. Control y eliminación de tus datos

- Puedes exportar o respaldar tus datos académicos en cualquier momento desde **Ajustes de Curso → Exportar `.cursa`**.
- Puedes eliminar tu clave API de Gemini en cualquier momento o borrar manualmente todos los datos locales eliminando la carpeta `%APPDATA%\cursa-desktop`.

## 5. Contacto

Para consultas relacionadas con la privacidad de este proyecto de código abierto, abre un issue o consulta el repositorio oficial en [github.com/dukecorse1972/cursa-calendar](https://github.com/dukecorse1972/cursa-calendar).
