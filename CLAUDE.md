# SIRO Móviles · Contexto para Claude

Dashboard de supervisión de las subestaciones móviles SEM 1 a SEM 7 y de la Sala 12 (23 kV) de Minera Los Pelambres, operado por Bbosch S.A. Autores: Manuel Aguilar Jara y Cristóbal Navea Valdes. Se trabaja en español.

**Foco actual (desde el 14-11-2026): solo mejoras de la versión local (`localhost:8080`).** Azure y Power Automate están en pausa en `90_Archivo/Azure/`: no tocarlos salvo que se pida.

## Piezas

- `01_Programa/sistema/SIRO_Moviles.ps1` (PowerShell 5.1, lector v7.4): Modbus TCP puerto 502, **solo la función 04**. Estados del 52 cada 30 s (desde la v7.2) y lectura completa cada 15 min. Sirve la web y la API local con `HttpListener`.
- `01_Programa/web/` (web v10.2): HTML, CSS y JS puros, sin librerías ni recursos externos (fuentes IBM Plex embebidas en `styles.css`). Identidad MLP: los tokens están al inicio de `styles.css`. Tema claro por defecto y tema oscuro grafito.
- `01_Programa/config/BD_Moviles.csv` y `Mapas_Modelos.csv`: separador `;`. Mapas S8 (845/850), UR6 (T60), UR8 (F35 y L90 8.3x), UR79 (L90 7.9x del STMG), 745 y S7 (750/760, con potencia desde la v7.3).
- `03_Demo/demo.html` y `demo_reporte.html` son **generados** por `python3 03_Demo/armar_demo.py`: copian `web/index.html` y `web/reporte.html` e incrustan el CSS, el JS y los datos simulados (`demo_data.js`, `demo_sala12.js`, `demo_stmg.js`, `window.SIRO_DEMO`). No editarlos a mano. **Regenerarlos después de cada cambio de la web.** Son autocontenidos porque Safari no deja que un archivo local cargue `../`.
- La referencia técnica completa (BD, mapas, API, operación) está en `02_Documentacion/Guia_Tecnica_SIRO_Moviles.md`.

## Reglas duras

1. **Los relés solo se leen.** `Leer-Registros` rechaza toda función que no sea la 04. Nunca agregar escritura (05, 06 ni 10/16).
2. **Compatible con Chrome 74** (el PC de la sala). Prohibido: `gap` en contenedores flex (en grid sí se puede), `?.`, `??`, `aspect-ratio`, `clamp()`, `:focus-visible` sin respaldo `:focus`, `replaceAll`, `flatMap` y `Object.fromEntries`.
3. Sin recursos externos (CDN, fuentes remotas). La red OT no tiene Internet.
4. **Colores de estado (desde la web v8.3, según ISA-101 e IEC 60073: un solo tono por significado; lo normal no llama la atención y el color se reserva para lo anormal).** Los tokens están en `styles.css`. No agregar tonos nuevos de estado:
   - `--on`, teal MLP = energizada o cerrado (relleno);
   - anillo gris = sin tensión o abierto (lo distingue la forma, no el color);
   - `--nc`, ámbar con línea discontinua = sin comunicación o dato no confiable (el mismo ámbar del modo mantenimiento y los avisos);
   - `--pd`, gris punteado = pendiente de integrar;
   - `--err`, rojo = alarma (exclusivo);
   - comunicación OK = punto neutro, sin color.

   La selección de una tarjeta es neutra, porque el teal queda reservado a «energizada». Las series de los gráficos (`--c1` a `--c7`) son datos, no estados.
5. Una móvil sin comunicación debe seguir siendo seleccionable en los gráficos (sirve para ver la hora del corte).
   **Pantalla de sala:** orden fijo de tarjetas (nunca reordenar por alarma) y legible a 3 m. **Silenciar o reconocer alarmas siempre pide confirmación** (`dialogo()` en `app.js`); cada alarma tiene un solo botón «Reconocer», en su origen.
6. **Versionado:** en cada cambio de la web, subir `WEB_VERSION` y `WEB_FECHA` (inicio de `web/app.js`) y agregar una fila a `02_Documentacion/CAMBIOS.md`. Si cambia el lector, subir `$Version` en el `.ps1`.
7. **Codificación:**
   - `.ps1` y `.bat` en ASCII con CRLF;
   - BD y mapas en UTF-8 con BOM y CRLF.

   `.gitattributes` fuerza CRLF al sacar los archivos. Al editar en macOS, conservar el BOM de los CSV.
8. Sin IP, claves ni datos reales en documentos nuevos.
9. Cambios acotados: no reescribir `app.js` completo.

## Probar

- Web sin relés: `python3 03_Demo/armar_demo.py` y abrir `03_Demo/demo.html` con doble clic (funciona en Safari y en Chrome). También sirve `python3 -m http.server 8765 --bind 127.0.0.1` desde la raíz (`.claude/launch.json`).
- El lector no corre en macOS. Los cambios del `.ps1` se validan en la sala con `Diagnostico_SIRO_Moviles.bat`.

## Pendientes locales

Ver `02_Documentacion/Pendientes_Internos.md` y la sección 5 de la guía técnica. En resumen:
- SEM 1: activar los 760 (ya tienen mapa S7) y validar el mapa del 745.
- Potencias del 750/760: implementadas en la v7.3, falta validarlas en la sala.
- Confirmar los taps y la razón TP (57,5 o 60).
- 52-07 y 52-08 de la Sala 12: siguen como `pendiente`.
- El reconocimiento de alarmas no identifica a la persona: queda como «Sala de control».
