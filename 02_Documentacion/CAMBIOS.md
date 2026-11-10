# SIRO Móviles · Registro de cambios

La versión de la **web** se ve en el pie de página del dashboard («Web v7.1 · 17-10-2026 · Lector v7.0»). Sale de `WEB_VERSION` y `WEB_FECHA`
al comienzo de `web\app.js`. La versión del **lector** es `$Version` en `sistema\SIRO_Moviles.ps1`.

## Cómo registrar un cambio

1. Subir `WEB_VERSION` y `WEB_FECHA` en `web\app.js` (cambio pequeño: 7.1 → 7.2; cambio grande: 7.x → 8.0).
2. Agregar una fila a la tabla de abajo, la más reciente primero, con fecha, qué cambió y qué archivos.
3. Copiar a la sala solo los archivos que cambiaron y comprobar en el pie de página que la versión coincide.
4. Si cambia el lector, subir también `$Version` en el `.ps1` y anotarlo en la columna «Lector».

## Versiones

| Web | Fecha | Lector | Qué cambió | Archivos |
|---|---|---|---|---|
| 7.2 | 29-10-2026 | 7.1 | **Corrección de alarmas reconocidas que volvían a saltar:** `/api/reconocimientos` solo entregaba los reconocimientos de los últimos 7 días (por la fecha en que se reconoció), así que una alarma que seguía abierta más de 7 días perdía su reconocimiento en el dashboard. Ahora entrega el historial completo (hasta 5000 registros). Solo cambia el lector; la web no cambia. | `sistema\SIRO_Moviles.ps1` |
| **7.2** | 17-10-2026 | 7.0 | Solo en Azure: umbrales de la etiqueta de edad del dato (verde hasta 12 min, amarillo hasta 25 min, rojo después) y margen de gracia de 30 min en la API, acordes a un envío cada 5 min. No cambia nada del dashboard local de la sala. | `web\app.js` |
| 7.1 | 17-10-2026 | 7.0 | **Modo mantenimiento:** botón junto a «Modo pantalla»; desactiva alarmas y avisos hasta 4 h (estados y bitácora siguen). **Alimentador 52-10** ahora alimenta SEM 2, SEM 5 y SEM 6; con la barra sin tensión caen todas las móviles y el aviso dice «Barra de 23 kV sin tensión». **Gráficos:** corregido el cursor desplazado tras salir del modo pantalla. **Azure:** modo solo lectura, etiqueta con la edad real del dato y carga manual; pie de página con versión y fecha. | `web\app.js`, `web\index.html`, `web\styles.css`, `config\BD_Moviles.csv` |
| 7.0 | 16-10-2026 | 7.0 | Rediseño IBM Carbon, modo pantalla 4×2, botón «Actualizar lecturas», zoom y comparación en gráficos, tensión entre fases, Sala 12 (topología, pérdida de suministro), mapas S7 (750/760) y UR8 (L90), filtro de falsas aperturas. | Programa completo (`01_Programa`) |

## Componentes de Azure (fuera de `01_Programa`)

| Componente | Estado | Dónde |
|---|---|---|
| Web y API en Azure Static Web Apps | Publicados el 17-10-2026 (commit `061acc3`) | Repositorio `CNAVEA98/SIRO_SEMS`, rama `main` |
| Exportador de la sala | **v1.3 (17-10-2026):** ya no escribe `rapido.json` (opción `-SinRapido`, usada por el `.bat`): un solo `lento.json` con los estados, reescrito solo si hay cambios o cada 5 min, porque OneDrive no sincroniza un archivo que cambia cada minuto. v1.2: `lento.json` lleva también una instantánea de los estados (si `rapido.json` tarda, el dashboard sigue coherente) y se reescribe como máximo cada 5 min; la API ignora un estado más viejo que el que ya tiene. v1.1: avisa si la carpeta de destino no está disponible y confirma «Destino OK»; ya no dice «actualizado» cuando no reescribe. v1.0: escribe cada 60 s en `Salida` de OneDrive, últimas 3 h de lecturas | `05_Azure\Paquete_OT\` |
| Subidor del ASUS (respaldo) | v1.0 (17-10-2026) | `05_Azure\ot\Subir_Azure.ps1` |
| Flujo de Power Automate | En preparación | `05_Azure\Flujo_PowerAutomate.md` |

## Qué copiar a la sala según el cambio

| Si cambió… | Copiar a la sala |
|---|---|
| La web (`app.js`, `index.html`, `styles.css`) | Esos archivos a `...\SEM\web\` y recargar con Ctrl+F5 |
| La base de datos (`BD_Moviles.csv`) | A `...\SEM\config\` y reiniciar el lector |
| El lector (`SIRO_Moviles.ps1`) | A `...\SEM\sistema\` y reiniciar el lector |
| El exportador | `Exportar_Azure.ps1` a `...\SEM\sistema\` y `Exportar_Azure.bat` a `...\SEM\`; reiniciar el exportador |
