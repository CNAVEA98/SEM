# SIRO Móviles · Inventario de recursos en Azure (cuenta personal)

> Fuente: exportación de la lista de recursos del portal (31-10-2026). Sin claves, cadenas de conexión ni identificadores de suscripción.
> Sirve para recrear el entorno en la suscripción de AMINERASL (ver `GUIA_Puesta_en_Marcha.md`, sección G).

## Recursos (solo hay estos dos, en el mismo grupo)

| Recurso | Tipo | Ubicación | Grupo de recursos |
|---|---|---|---|
| `siro-moviles-demo` | Static Web App | Central US | `rg-siro-moviles-demo` |
| `cosmos-siro-moviles` | Cuenta de Azure Cosmos DB | Chile Central | `rg-siro-moviles-demo` |

- Suscripción: «Azure subscription 1» (cuenta personal).
- No hay Application Insights, Storage ni otros recursos asociados.
- La Static Web App está en Central US y Cosmos en Chile Central: en la cuenta corporativa conviene poner ambos en regiones cercanas.

## Deducido del código (`05_Azure\swa\api\src\lib\store.js`)

- Cosmos: base `siro`, contenedor `datos`, clave de partición `/tipo`, TTL por documento habilitado. Se crean solos (`createIfNotExists`) al primer uso.
- Variables de entorno de la Static Web App: `COSMOS_CONNECTION` y `SIRO_INGEST_KEY` (valores solo en el portal; no se guardan aquí).

## Pendiente de confirmar en el portal

- Plan de la Static Web App (Free o Standard) y repositorio/rama enlazados (`CNAVEA98/SIRO_SEMS`, `main`).
- Modo de capacidad de Cosmos (nivel gratis, 400 RU/s).
- Usuarios con rol `siro` (Administración de roles).
- Archivo `.github/workflows/azure-static-web-apps-*.yml` del repositorio (no está en esta carpeta).
