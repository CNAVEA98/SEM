# 90_Archivo

Material fuera del desarrollo actual. Se conserva para retomarlo; no se mantiene al día con la web local.

| Carpeta | Contenido | Estado |
|---|---|---|
| `Azure/` | Versión en la nube: `swa/` (API en Node 20, login, configuración de Static Web Apps y demo), `Paquete_OT/` (exportador de la sala), `ot/` (subidor del ASUS), `dev/` (servidor de prueba y lector falso), guías de puesta en marcha, flujo de Power Automate, solicitud a TI y resúmenes de contexto | **En pausa** desde el 14-11-2026. Lo publicado en Azure quedó en la web v7.2 (17-10-2026). El flujo de Power Automate quedó con el error 400 «json invalido» sin resolver |
| `Prototipos/` | Especificación de una app iOS (Expo + React Native) | Solo especificación, no integrada |
| `Reportes_anteriores/` | Reportes PDF generados en la sala con el formato anterior al rediseño de la web 9.3 | Solo local: no se sube a git (traen datos reales) |

## Para retomar Azure

1. Leer `Azure/SIRO_Azure_Resumen_para_continuar.md` y `Azure/GUIA_Puesta_en_Marcha.md`.
2. Las copias de la web en `Azure/swa/` (`index.html`, `app.js`, `styles.css`, `reporte.*`) se borraron porque estaban desactualizadas: se regeneran desde `01_Programa/web` con `sh armar_swa.sh`, ejecutado desde `90_Archivo/Azure/`. La web local ya trae el modo nube (banderas `nube` y `solo_lectura` de la API).
3. Las rutas de los documentos de Azure todavía dicen `05_Azure\` (la carpeta anterior) y `C:\Users\Cristóbal N\Documents\Code\SEM\`.
