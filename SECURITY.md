# Política de Seguridad — Cursa Desktop

## Versiones soportadas

| Versión | Soporte de seguridad |
| ------- | -------------------- |
| 1.2.x   | :white_check_mark: Soportada |
| < 1.2.0 | :x: Actualizar a la última versión |

## Cómo reportar una vulnerabilidad

Si descubres una vulnerabilidad de seguridad en **Cursa Desktop**, por favor **no abras un issue público** con detalles explotables.

En su lugar, utiliza uno de los siguientes canales privados:

1. **GitHub Private Vulnerability Reporting (Recomendado):** Ve a la pestaña **Security → Advisories → Report a vulnerability** en [github.com/dukecorse1972/cursa-calendar/security](https://github.com/dukecorse1972/cursa-calendar/security).
2. Incluye en tu reporte:
   - Descripción clara del problema y componente afectado.
   - Pasos mínimos para reproducirlo.
   - Impacto estimado.

## Compromiso de respuesta

- Acuse de recibo inicial en un plazo objetivo de **72 horas**.
- Evaluación y plan de corrección coordinada antes de la divulgación pública.

## Verificación de descargas

Cada lanzamiento oficial publicado en GitHub Releases incluye un archivo `SHA256SUMS.txt` generado automáticamente en CI para que puedas verificar la integridad del instalador (`.exe`) y del paquete portable (`.zip`) antes de ejecutarlos:

```powershell
Get-FileHash .\Cursa-Setup-1.2.0.exe -Algorithm SHA256
```
