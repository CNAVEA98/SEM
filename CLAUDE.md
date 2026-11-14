# SIRO Móviles · Contexto para Claude

Dashboard de supervisión de las subestaciones móviles SEM 1 a SEM 7 y de la Sala 12 (23 kV) de Minera Los Pelambres, operado por Bbosch S.A. Autores: Manuel Aguilar Jara y Cristóbal Navea Valdes. Se trabaja en español.

**Foco actual (desde el 14-11-2026): solo mejoras de la versión local (`localhost:8080`).** Azure y Power Automate están en pausa en `90_Archivo/Azure/`: no tocarlos salvo que se pida.

## Piezas

- `01_Programa/sistema/SIRO_Moviles.ps1` (PowerShell 5.1, lector v7.1): Modbus TCP puerto 502, **solo la función 04**. Estados del 52 cada 10 s y lectura completa cada 15 min. Sirve la web y la API local con `HttpListener`.
- `01_Programa/web/` (web v8.2): HTML, CSS y JS puros, sin librerías ni recursos externos (fuentes IBM Plex embebidas en `styles.css`). Identidad MLP: los tokens están al inicio de `styles.css`. Tema claro por defecto y tema oscuro grafito.
- `01_Programa/config/BD_Moviles.csv` y `Mapas_Modelos.csv`: separador `;`. Mapas S8 (845/850), UR6 (T60), UR8 (F35 y L90), 745 y S7 (750/760).
- `03_Demo/demo.html`: carga `../01_Programa/web/app.js` y `styles.css` con datos simulados (`window.SIRO_DEMO`). Si cambia `web/index.html`, replicar la estructura en `demo.html`.
- La referencia técnica completa (BD, mapas, API, operación) está en `02_Documentacion/Guia_Tecnica_SIRO_Moviles.md`.

## Reglas duras

1. **Los relés solo se leen.** `Leer-Registros` rechaza toda función que no sea la 04. Nunca agregar escritura (05, 06 ni 10/16).
2. **Compatible con Chrome 74** (el PC de la sala). Prohibido: `gap` en contenedores flex (en grid sí se puede), `?.`, `??`, `aspect-ratio`, `clamp()`, `:focus-visible` sin respaldo `:focus`, `replaceAll`, `flatMap` y `Object.fromEntries`.
3. Sin recursos externos (CDN, fuentes remotas). La red OT no tiene Internet.
4. **No cambiar la semántica de colores de estado:**
   - amarillo = energizada o cerrado;
   - anillo gris = sin tensión o abierto;
   - morado punteado = sin comunicación;
   - cian punteado = pendiente;
   - rojo = alarma;
   - teal = comunicación OK.
5. Una móvil sin comunicación debe seguir siendo seleccionable en los gráficos (sirve para ver la hora del corte).
6. **Versionado:** en cada cambio de la web, subir `WEB_VERSION` y `WEB_FECHA` (inicio de `web/app.js`) y agregar una fila a `02_Documentacion/CAMBIOS.md`. Si cambia el lector, subir `$Version` en el `.ps1`.
7. **Codificación:**
   - `.ps1` y `.bat` en ASCII con CRLF;
   - BD y mapas en UTF-8 con BOM y CRLF.

   `.gitattributes` fuerza CRLF al sacar los archivos. Al editar en macOS, conservar el BOM de los CSV.
8. Sin IP, claves ni datos reales en documentos nuevos.
9. Cambios acotados: no reescribir `app.js` completo.

## Probar

- Web sin relés: `python3 -m http.server 8765 --bind 127.0.0.1` desde la raíz y abrir `/03_Demo/demo.html` (configurado en `.claude/launch.json`).
- El lector no corre en macOS. Los cambios del `.ps1` se validan en la sala con `Diagnostico_SIRO_Moviles.bat`.

## Pendientes locales

Ver `02_Documentacion/Pendientes_Internos.md` y la sección 5 de la guía técnica. En resumen:
- SEM 1: activar los 760 (ya tienen mapa S7) y validar el mapa del 745.
- Potencias del 750/760 (F86, multiplicador en 0316).
- Confirmar los taps y la razón TP (57,5 o 60).
- 52-07 y 52-08 de la Sala 12: siguen como `pendiente`.
- El reconocimiento de alarmas no identifica a la persona: queda como «Sala de control».
