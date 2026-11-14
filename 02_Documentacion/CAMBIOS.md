# SIRO Móviles · Registro de cambios

La versión de la **web** se ve en el pie de página del dashboard («Web v8.2 · 14-11-2026 · Lector v7.1»). Sale de `WEB_VERSION` y `WEB_FECHA`
al comienzo de `web\app.js`. La versión del **lector** es `$Version` en `sistema\SIRO_Moviles.ps1`.

## Cómo registrar un cambio

1. Subir `WEB_VERSION` y `WEB_FECHA` en `web\app.js` (cambio pequeño: 7.1 → 7.2; cambio grande: 7.x → 8.0).
2. Agregar una fila a la tabla de abajo, la más reciente primero, con fecha, qué cambió y qué archivos.
3. Copiar a la sala solo los archivos que cambiaron y comprobar en el pie de página que la versión coincide.
4. Si cambia el lector, subir también `$Version` en el `.ps1` y anotarlo en la columna «Lector».

## Versiones

| Web | Fecha | Lector | Qué cambió | Archivos |
|---|---|---|---|---|
| **8.2** | 14-11-2026 | 7.1 | **Modo pantalla:** cada tarjeta muestra el mini gráfico de tensión de 24 h; en una móvil sin comunicación quedan la hora del corte y el gráfico (se ocultan el texto de ayuda y la fila de potencia, que no tiene datos). **Tema oscuro en negro y grafito neutro**, con teal, menta y naranja de MLP solo como acentos. **Pulido:** la cabecera ya no se monta bajo 1700 px de ancho (los botones quedan solo con ícono); avisos y notas sin franja lateral de color (el estado va en borde, fondo e ícono); texto secundario del tema claro con contraste 4,5:1; barras de desplazamiento y selección de texto con la paleta; un solo fundido corto al cargar. Solo cambia la hoja de estilos (y el número de versión). No cambia el lector. | `web\styles.css`, `web\app.js` |
| **8.1** | 14-11-2026 | 7.1 | **Interfaz:** panel lateral de detalle al hacer clic en una móvil (unifilar, tendencias de 24 h, relés y últimas maniobras); mini gráfico de tensión de 24 h y franja de estado en cada tarjeta; sección «Últimas 24 horas» con una línea de tiempo por móvil (energizada, sin tensión, sin comunicación, aperturas); maniobras y alarmas unidas en «Registro» con pestañas; rangos rápidos de 6 h, 24 h, 7 d y 30 d; cursor sincronizado entre gráficos; zoom compacto; logo de MLP en la cabecera; esqueletos de carga; atajos de teclado (1 a 7, G, P, T, Esc). El historial se analiza solo cuando cambia. No cambia el lector. | `web\app.js`, `web\index.html`, `web\styles.css` (y `03_Demo\demo.html`) |
| **8.0** | 14-11-2026 | 7.1 | **Gráficos disponibles sin comunicación:** cualquier móvil se puede abrir en los gráficos aunque sus relés no respondan (antes la pestaña y la tarjeta quedaban bloqueadas). Cada gráfico marca con una franja morada el período sin comunicación y sobre ellos se indica la hora del último contacto con los relés: si la móvil no tiene respaldo, es la hora probable del corte de energía (precisión de la consulta rápida, unos 10 s). La tarjeta muestra «Sin comunicación desde HH:MM:SS» y deja de mostrar como vigentes los valores de la última lectura completa. **Nuevo diseño con la identidad de Minera Los Pelambres** (teal, menta, naranja y grafito; esquinas redondeadas; tema claro por defecto y tema oscuro para la sala), navegación por secciones, botón «Gráficos» en cada tarjeta y transiciones (giro al unifilar, entrada de gráficos, avisos). **Correcciones:** las tarjetas ya no se reconstruyen cada 5 s (se perdían el cursor y las animaciones); el historial de 24 h se pide solo cuando hay una lectura nueva, no cada 5 s; las consultas no se apilan ni quedan colgadas si el lector está ocupado; «Pérdida de suministro» ya no queda en rojo por una alarma sin reconocer de otro alimentador; durante una lectura completa no se muestra «sin com.» por la demora del lector; la barra de 6,9 kV sin dato mostraba «—kV»; el gráfico no se redibujaba al cambiar de móvil con el cursor sobre él; las maniobras de la Sala 12 que dejan sin suministro a la móvil aparecen como marcas en sus gráficos. No cambia el lector. | `web\app.js`, `web\index.html`, `web\styles.css` (y `03_Demo\demo.html`, `demo_sala12.js`) |
| 7.2 | 29-10-2026 | 7.1 | **Corrección de alarmas reconocidas que volvían a saltar:** `/api/reconocimientos` solo entregaba los reconocimientos de los últimos 7 días (por la fecha en que se reconoció), así que una alarma que seguía abierta más de 7 días perdía su reconocimiento en el dashboard. Ahora entrega el historial completo (hasta 5000 registros). Solo cambia el lector; la web no cambia. | `sistema\SIRO_Moviles.ps1` |
| **7.2** | 17-10-2026 | 7.0 | Solo en Azure: umbrales de la etiqueta de edad del dato (verde hasta 12 min, amarillo hasta 25 min, rojo después) y margen de gracia de 30 min en la API, acordes a un envío cada 5 min. No cambia nada del dashboard local de la sala. | `web\app.js` |
| 7.1 | 17-10-2026 | 7.0 | **Modo mantenimiento:** botón junto a «Modo pantalla»; desactiva alarmas y avisos hasta 4 h (estados y bitácora siguen). **Alimentador 52-10** ahora alimenta SEM 2, SEM 5 y SEM 6; con la barra sin tensión caen todas las móviles y el aviso dice «Barra de 23 kV sin tensión». **Gráficos:** corregido el cursor desplazado tras salir del modo pantalla. **Azure:** modo solo lectura, etiqueta con la edad real del dato y carga manual; pie de página con versión y fecha. | `web\app.js`, `web\index.html`, `web\styles.css`, `config\BD_Moviles.csv` |
| 7.0 | 16-10-2026 | 7.0 | Rediseño IBM Carbon, modo pantalla 4×2, botón «Actualizar lecturas», zoom y comparación en gráficos, tensión entre fases, Sala 12 (topología, pérdida de suministro), mapas S7 (750/760) y UR8 (L90), filtro de falsas aperturas. | Programa completo (`01_Programa`) |

## Componentes de Azure (en pausa, archivados en `90_Archivo\Azure`)

Desde el 14-11-2026 no se desarrolla la versión en la nube. Estado al momento de pausarla:

| Componente | Estado | Dónde |
|---|---|---|
| Web y API en Azure Static Web Apps | Publicados el 17-10-2026 (commit `061acc3`) | Repositorio `CNAVEA98/SIRO_SEMS`, rama `main` |
| Exportador de la sala | **v1.3 (17-10-2026):** ya no escribe `rapido.json` (opción `-SinRapido`, usada por el `.bat`): un solo `lento.json` con los estados, reescrito solo si hay cambios o cada 5 min, porque OneDrive no sincroniza un archivo que cambia cada minuto. v1.2: `lento.json` lleva también una instantánea de los estados (si `rapido.json` tarda, el dashboard sigue coherente) y se reescribe como máximo cada 5 min; la API ignora un estado más viejo que el que ya tiene. v1.1: avisa si la carpeta de destino no está disponible y confirma «Destino OK»; ya no dice «actualizado» cuando no reescribe. v1.0: escribe cada 60 s en `Salida` de OneDrive, últimas 3 h de lecturas | `90_Archivo\Azure\Paquete_OT\` |
| Subidor del ASUS (respaldo) | v1.0 (17-10-2026) | `90_Archivo\Azure\ot\Subir_Azure.ps1` |
| Flujo de Power Automate | En preparación; quedó con error 400 «json invalido» | `90_Archivo\Azure\Flujo_PowerAutomate.md` |

## Qué copiar a la sala según el cambio

| Si cambió… | Copiar a la sala |
|---|---|
| La web (`app.js`, `index.html`, `styles.css`) | Esos archivos a `...\SEM\web\` y recargar con Ctrl+F5 |
| La base de datos (`BD_Moviles.csv`) | A `...\SEM\config\` y reiniciar el lector |
| El lector (`SIRO_Moviles.ps1`) | A `...\SEM\sistema\` y reiniciar el lector |
| El exportador (solo si se retoma Azure) | `Exportar_Azure.ps1` a `...\SEM\sistema\` y `Exportar_Azure.bat` a `...\SEM\`; reiniciar el exportador |
