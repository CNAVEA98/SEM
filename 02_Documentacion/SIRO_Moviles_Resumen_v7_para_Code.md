# SIRO Móviles v7 · Resumen de lo realizado (para continuar en otro chat de Claude Code)

> Fecha: 16-10-2026. Sin direcciones IP ni datos reales de la red OT.
> Carpeta del proyecto: `C:\Users\Cristóbal N\Documents\Code\SEM\` (abrir Claude Code ahí).

## 1. Qué es el proyecto

Dashboard web de supervisión de las subestaciones móviles **SEM 1 a SEM 7** y de la **Sala 12** (Minera Los Pelambres, operación Bbosch S.A.). Autores: Manuel Aguilar Jara y Cristóbal Navea Valdes.

- Corre en **un solo PC de la sala de control** (red OT, sin Internet): `Iniciar_SIRO_Moviles.bat` → `http://localhost:8080`.
- **PowerShell 5.1** (lector + servidor HTTP) y frontend en HTML/CSS/JS sin librerías ni recursos externos.
- **Navegador del PC: Chrome 74 (64 bits)**, de 2019. Se evita todo lo posterior (flex `gap`, `:focus-visible`, etc.).
- Lee relés GE por **Modbus TCP, solo lectura (función 04)**. Frecuencias: estados cada 3 a 10 s, lectura completa cada 15 min.
- Semántica de colores (no se altera): amarillo = energizada/cerrado · anillo gris = sin tensión/abierto · morado punteado = sin comunicación · cian punteado = pendiente · rojo = alarma · teal = comunicación OK.

## 2. Estructura de carpetas (reordenada)

```
SEM\
├─ 01_Programa\       programa para llevar a la red OT: Iniciar_SIRO_Moviles.bat, config\, sistema\, web\, datos\
├─ 02_Documentacion\  guía técnica, README, pendientes, manuales de comunicación (+ texto\), ajustes, planillas, Referencia\
├─ 03_Demo\           demo.html (datos simulados), demo_sala12.js, maqueta v7 Carbon
├─ 04_Referencia\     app Expo (cristobal); las skills y referencias de diseño están en ..\SKILLS Generales
└─ 05_Azure\         publicación en Azure: swa\ (web y API), Paquete_OT\ (exportador), ot\ (subidor), dev\, guías
```

Archivos clave: `sistema\SIRO_Moviles.ps1` (ASCII, CRLF, v7.0), `config\BD_Moviles.csv`, `config\Mapas_Modelos.csv`, `web\index.html`, `web\styles.css` (fuentes IBM Plex en base64), `web\app.js`, `web\reporte.*` (reporte PDF).

## 3. Lo realizado en esta etapa

### 3.1 Nuevo diseño (IBM Carbon, temas Gray 100 / White)
Elegido sobre otras 80 marcas de `awesome-design-md` por ser plano, denso y no chocar con los colores de estado. Se hizo primero una maqueta (`03_Demo\SIRO_Moviles_v7_Carbon.html`) y luego se portó al programa real conectado a la API.

### 3.2 Los 8 cambios pedidos por el usuario
1. **Modo pantalla** real: pantalla completa, reloj, contador de alarmas, botón «Reconocer todas», sale con Esc; enlace `/#pantalla`. Layout fijo **4 × 2 tarjetas** que llena 1920×1080 (ThinkVision T22i-10) sin desplazamiento.
2. **Botón «Actualizar lecturas»** (cabecera): `POST /api/leer` adelanta la lectura completa; mínimo 10 s entre solicitudes; muestra avance.
3. **Alarma reconocida deja de estar en rojo** (tarjeta, unifilar, Sala 12).
4. Eliminado «Estado del sistema y comunicación».
5. **Zoom en gráficos**: arrastrar para acercar, botones, Ctrl+rueda, doble clic restablece.
6. **Comparación** con selección de móviles, variables (tensión 23 kV, tensión 6,9 kV, corriente, kVA) y fases.
7. Contador de alarmas: «N sin reconocer» (0 cuando todas están reconocidas).
8. **Tarjeta Sala 12** en el espacio sobrante del grilla (ver 3.4).

### 3.3 Cambios posteriores
- Tensión **entre fases (VAB, VBC, VCA)** en vez del promedio (un promedio de 4 kV ocultaba 2 fases en 6,6 kV y otra en 90 V). Un gráfico por nivel de tensión; cada fase con color y grosor propios; sin mínimos/máximos.
- Registro de maniobras: columna **«Tiempo fuera de servicio»** solo en aperturas (de la apertura al cierre).
- **Falsas aperturas por pérdida de comunicación** (problema recurrente): el lector ahora exige **2 consultas seguidas** para registrar un cambio de estado y **60 s tras recuperar la comunicación** (un relé que arranca informa entradas en Off). Parámetros `$ConfirmaLecturas` y `$ConfirmaTrasRecuperar`. Probado con relé simulado que parpadea.
- Espaciado con **márgenes** en lugar de `gap` en flex (Chrome 74); respaldo de `:focus` para `:focus-visible`.
- Pie de página: franja a todo el ancho, aviso legal desplegable.
- Botón de actualizar duplicado eliminado (queda el de la cabecera).

### 3.4 Sala 12 (topología)
2 incoming **L90 (52-03, 52-05)** → barra 23 kV con **acoplador** (interruptor sin relé, se muestra siempre cerrado) → alimentadores **52-06, 52-09 y 52-10, todos del lado de 52-05** (derecha del acoplador). En el diagrama cada alimentador muestra solo su tag; el detalle va en la lista de debajo.
- 52-06 → Fondo Mina + GIS Móvil (SEM 1 y SEM 3) · 52-09 → SEM 7 · 52-10 → loop mina (SEM 2, SEM 5 y SEM 6). Con ambos incoming abiertos caen todas. 52-07 y 52-08 están en la BD como `pendiente`.
- Columna nueva **`alimenta`** en la BD: de ese texto se leen las «SEM n». Si el alimentador queda abierto o la barra sin tensión, esas móviles muestran **«Pérdida de suministro»** (se reconoce junto con la alarma de la Sala 12). Motivo: la SEM 7 perdió tensión una vez y no quedó registro visual.
- Una apertura queda en la bitácora y genera alarma.

### 3.5 Mapas Modbus (de los manuales en `02_Documentacion\Man. Comunicación`)
- **S7 = SR 750/760** (nuevo): corrientes 0300/0301/0302 (u16 A), tensión A-B/B-C/C-A 0308/0309/030A (F3: kV con 2 decimales, el mapa aplica ×10 → V), FP 0313, entradas lógicas 0241+(n−1). Potencias del 750/760 (F86, auto-rango con multiplicador en 0316) **no implementadas**.
- **L90 8.3x** usa el mapa **UR8** ya existente (corrientes 4F60, tensiones 170F, potencias 1B00, contactos 2D00).
- Existentes: S8 (845/850), UR6 (T60/F35), 745 (solo corrientes).
- Texto de los manuales 750/760 y L90 en `Man. Comunicación\texto\` para buscar sin abrir PDF.

### 3.6 Seguridad de solo lectura
`Leer-Registros` lanza error si la función Modbus no es la 04; no existe código para 05/06/16 (en el 750/760 la 05 puede abrir o cerrar el interruptor). Un relé Modbus simulado (`mock_modbus.py`, en el scratchpad de la sesión, no en el proyecto) registró cada función recibida: **solo la 04**.

### 3.7 Auditoría con las Web Interface Guidelines (Vercel)
Se aplicó a mano (la skill no está instalada): `aria-label` en botones de ícono, tarjetas sin `role=button` anidado, región `aria-live` solo en el contador de alarmas, enlace «Saltar al contenido», tablas con foco de teclado, `color-scheme`, `overscroll-behavior`, cifras tabulares, `autocomplete="off"` en fechas. `taste-skill` no se usó (no es para dashboards). Formato de números propio (no `Intl`) para que se vea igual en cualquier PC.

### 3.8 Documentación y demo
- `Guia_Tecnica_SIRO_Moviles.md` actualizada (mapas, API, seguridad, Sala 12, modo pantalla, navegador).
- Demo: `03_Demo\demo.html` + `demo_sala12.js` con panel para abrir/cerrar interruptores de la Sala 12 y ver la reacción; la demo publicada vive en `05_Azure\swa\` (`demo.html`).
- El reporte PDF **excluye la Sala 12** (no es una móvil).

## 4. Pruebas hechas
- Lector contra relé simulado: lectura L90 y 760, apertura de 52-09, lectura manual (200 / 429 / 403), parpadeo de 2 s sin evento, caída de comunicación con regreso en Off sin evento, apertura real registrada una vez, solo función 04 recibida.
- Frontend: demo con simulador, reconocimiento, zoom, comparación, modo pantalla a 1920×1080, reporte PDF con datos de la Sala 12 en la fuente, accesibilidad.
- **Validado en la red OT (16-10-2026), midiendo con relés reales en el PC de la sala:**
  - Estado de los interruptores de la Sala 12 (52-03, 52-05, 52-06, 52-09, 52-10) coincide con la realidad: `ci_52a = 1`, polaridad `On`, confirmado.
  - Tensiones entre fases de los 760 (F3 ×10) y de los L90 correctas.
  - Corrientes y factor de potencia correctos con los mapas S7 y UR8/L90.
  - Sin falsas aperturas por pérdida de comunicación desde el filtro de 2 lecturas + 60 s.
  - Diseño correcto en el Chrome 74 de la sala.

### 3.9 Modo mantenimiento y alimentadores (16-10-2026)
- Botón «Modo mantenimiento» junto a «Modo pantalla»: desactiva alarmas y avisos durante maniobras (estados y bitácora siguen); aviso amarillo visible, barra amarilla en modo pantalla, se apaga solo a las 4 h, guardado en el navegador.
- 52-10 ahora alimenta SEM 2, 5 y 6 (columna `alimenta`); la nota de pérdida dice «Barra de 23 kV sin tensión» cuando los incoming están abiertos.
- Corregido el cursor desplazado en los gráficos (zoom de modo pantalla que no se quitaba al salir).
- Demo publicada en Azure Static Web Apps desde GitHub (CNAVEA98/SIRO_SEMS, rama main).

### 3.10 Datos hacia Azure (16-10-2026, en preparación)
- Carpeta `05_Azure\`: `swa\` (lo que se publica: web + `api\` en Node.js), `ot\` (scripts de la red OT y del PC físico), `dev\` (servidor de prueba y lector falso), `GUIA_Puesta_en_Marcha.md`.
- Flujo solo de salida: lector (sin cambios) → `Exportar_Azure.ps1` (PC OT, lee `localhost:8080`, cambia las IP por un código irreversible y vacía columnas internas) → `\\tsclient\...` (carpeta de OneDrive corporativo del PC del trabajo, `Proyectos CNV-MAJ\SEM\05_Automatizacion\Salida`) → OneDrive sincroniza → `Subir_Azure.ps1` (notebook ASUS; en el PC del trabajo Cylance bloquea PowerShell; HTTPS, reintenta, envía solo cambios) → `/api/ingest` → Cosmos DB (TTL 7 días).
- La API en Azure replica `/api/bd, estados, eventos, reconocimientos, estado, historial`: `app.js` casi no cambia. En la nube es solo lectura (`body.ro`) y muestra «último dato hace X s».
- Acceso: todo el sitio exige el rol `siro` por invitación; `/api/ingest` es anónimo pero exige la clave `X-SIRO-Key`. La demo queda en `/demo.html`.
- Probado de punta a punta en local (lector falso con los CSV reales → exportador → subidor → API de prueba → dashboard): sin IPs en la salida, reintento tras corte y clave incorrecta. Probado después en Azure real (Cosmos DB, login por invitación y carga de los datos reales de la OT, sin IPs). **Sin probar aún**: el canal Horizon/`\\tsclient` y el envío continuo desde el PC del trabajo y la sala.
- Pendiente de publicar: rama `nube` (commit local en el clon del repositorio) hasta que existan Cosmos, variables de entorno e invitaciones.
## 5. Pendientes
1. Integrar **SEM 1** (mapa del 745 pendiente; sus 760 ya tienen mapa S7).
2. 52-07 y 52-08: decidir si van al diagrama.
3. Potencias del 750/760 (multiplicador 0316).
4. Fase futura: publicar en Azure con login corporativo (Entra ID), con datos saliendo de la red OT solo en un sentido: sin definir quién crea el registro de la app, quién paga la suscripción ni qué política lo permite.
5. Sin autenticación: el reconocimiento queda como «Sala de control», no identifica a la persona.

## 6. Cómo llevarlo a la red OT
1. Copiar solo `01_Programa` (conservar la versión anterior en la sala). Vaciar `datos\` si se quiere historial limpio.
2. Ejecutar `sistema\Diagnostico_SIRO_Moviles.bat` con «Sala 12» (solo lectura) y validar contra el estado real.
3. Iniciar `Iniciar_SIRO_Moviles.bat`. Para la pantalla: `http://localhost:8080/#pantalla`.
4. Recargar con Ctrl+F5 tras copiar archivos nuevos (Chrome guarda en caché el CSS y el JS).

## 7. Reglas del proyecto (respetar en cualquier cambio)
- Los relés **solo se leen**. Nunca agregar escritura.
- Sin recursos externos en la web (CDN, fuentes remotas).
- No cambiar la semántica de colores de estado.
- Compatible con **Chrome 74**: nada de flex `gap`, `:focus-visible` como única regla de foco, `aspect-ratio`, `?.`, `??`.
- `SIRO_Moviles.ps1` en ASCII con CRLF (PowerShell 5.1); la BD y los mapas en UTF-8 con BOM y CRLF.
- Un commit por cambio, sin reescribir `app.js` completo. No incluir IPs ni datos reales en documentos.
- **Versionado:** en cada cambio de la web subir `WEB_VERSION` y `WEB_FECHA` (inicio de `app.js`, se ve en el pie de página) y anotarlo en `02_Documentacion\CAMBIOS.md`.
- Desde la web v8.0 (14-11-2026) el diseño sigue la identidad de Minera Los Pelambres (tokens al inicio de `web\styles.css`), no IBM Carbon. La semántica de colores de estado no cambió.
- Una móvil sin comunicación debe seguir siendo seleccionable en los gráficos (sirve para ver a qué hora se cortó la energía).

## 8. Prompt sugerido para el otro chat

```text
Eres mi ingeniero en el proyecto SIRO Móviles (dashboard de subestaciones móviles y Sala 12, Minera Los Pelambres, red OT sin Internet, PowerShell 5.1 + HTML/CSS/JS, Chrome 74). Lee primero SEM\02_Documentacion\SIRO_Moviles_Resumen_v7_para_Code.md y Guia_Tecnica_SIRO_Moviles.md.

REGLAS DURAS: los relés solo se leen (Modbus función 04), nunca escritura. Sin recursos externos. No alterar la semántica de colores. Compatible con Chrome 74. Un cambio por commit.

Objetivo de esta sesión: <describir aquí: integrar SEM 1 / potencias del 750/760 / 52-07 y 52-08 / otra>.
Antes de cambiar nada, revisa los pendientes de la sección 5 y dime qué necesitas de mí.
```
