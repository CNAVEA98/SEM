# Guía técnica · SIRO Móviles

## 1. Arquitectura

Estructura de carpetas: `01_Programa\` (`Iniciar_SIRO_Moviles.bat`, `config\`, `datos\`, `sistema\`, `web\`), `02_Documentacion\` (esta guía, `CAMBIOS.md`, pendientes, `Ajustes_Reles\`, `Manuales_Comunicacion\`, `Planillas\`), `03_Demo\` y `90_Archivo\` (Azure y prototipos, fuera de desarrollo). Para operar solo se usa `Iniciar_SIRO_Moviles.bat`; a la sala solo se lleva `01_Programa\`.

- **Programa lector** (`SIRO_Moviles.ps1`, PowerShell 5.1): consulta los relés por Modbus TCP (puerto 502, función 04, lectura de registros de entrada) y sirve el dashboard mediante `HttpListener` en `localhost`.
- **Lectura completa** cada `-Cada` minutos (por defecto 15): tensiones, corrientes, potencias y factor de potencia. Se guarda en `datos\lecturas_moviles_AAAA-MM.csv`.
- **Consulta rápida de estado** cada `-CadaEstados` segundos (por defecto 30 desde el lector v7.2; antes 10): estado del interruptor 52 por entradas de contacto. Cada cambio queda en `datos\eventos_moviles.csv`.
- **Dashboard** (`web\`: `index.html`, `styles.css`, `app.js`): cliente de solo lectura con la identidad visual de Minera Los Pelambres (teal, menta, naranja y grafito; tema claro por defecto y tema oscuro para la sala; tipografía IBM Plex embebida), sin dependencias externas ni recursos de Internet. Requiere Edge o Chrome (usa variables CSS y grid; no funciona en Internet Explorer 11). El PC de la sala de control tiene Chrome 74 (64 bits): el diseño evita funciones posteriores a esa versión (por ejemplo `gap` en flex y `:focus-visible`, que se reemplazan por márgenes y `:focus`).
- **Vistas «Loop Mina» y «STMG»**: pantallas separadas. El registro de maniobras, las alarmas y la línea de tiempo del Loop Mina no incluyen eventos del STMG (Sala 1, TP2, TP1, EM ni el 52-01 de la Sala 12); la vista STMG tiene su propio «Registro de maniobras · STMG» (oculto en modo pantalla). Pestañas bajo la cabecera; en modo pantalla, botón «Ver STMG» / «Ver Loop Mina» en la barra superior. STMG es un solo unilineal interconectado (cada estación es una barra; los cables de salida entran a la estación siguiente; resumen de barra, motores y acopladores a la derecha). Loop Mina es la vista de las SEM y la Sala 12. STMG muestra, solo con estados de interruptores: 1) la ruta Sala 1 → TP2 → TP1 → Sala 12 → EM en dos circuitos paralelos (A: 52-02 → J02/J04 → J02/J04 → 52-03; B: 52-18 → J03/J05 → J03/J05 → 52-05; luego 52-01 → EM J02); 2) las celdas de TP2, TP1 y EM: sección 1 (J01 SS/AA; J02–J03 llegadas; J04–J05 salidas; J06 Hotel Mina AUX en TP1, Reserva en TP2; en EM, J03–J06 de reserva) → J07 seccionador (leído desde el 850 de J08/J09; sin dato se toma cerrado) → J08 y J09 en paralelo (J09 rama normal NC; J08 respaldo NA, se cierra en caso de falla) → sección 2 (J10–J13 motores, TP2 con 3 y J13 de reserva; J14 puesta a tierra). La Sala 12 aparece centrada con barra 1 (52-01, 52-03), acoplador 52-04 y barra 2 (52-05 a 52-10). Jnn equivale a 52-Enn de la base SUMELEC. La topología se verificó con los unilineales as built 1001-04-ID-CI-006-0125-E-DW-00001 (TP2), -0123-E-DW-00001 (TP1) y -0121-E-DW-00001 (EM): J07 es la celda con TC y seccionador de tres posiciones que une la barra incoming con J08 y J09, en paralelo y con enclavamiento eléctrico, hacia la barra de accionamiento; J14 aterriza esa barra solo con J08 y J09 abiertos (llave Kirk). Las celdas sin uso figuran como «Reserva». Los relés están en `BD_Moviles.csv` (móvil `Sala 1`, `TP2`, `TP1`, `EM` y `Sala 12` 52-01) con `estado` = `pendiente`, así que el lector no los consulta. **Para activarlos:** correr en la sala `SIRO_Moviles.ps1 -Diagnostico -Movil "TP2"` (lee también las filas pendientes), comprobar que el estado de cada interruptor coincide con terreno y que la coherencia 52a/52b da «OK» (las entradas ya vienen de los ajustes, ver más abajo), y cambiar `estado` a `activo`. Activarlos por estación, porque cada IP sin respuesta suma hasta 1 s al ciclo de estados. J08 y J09 se leen desde un mismo 850: CI2 «52-J9 CERRADO» más el selector (`ci_selector`: CI13 = J08, CI14 = J09); J07 (seccionador) se lee desde el 850 de J08/J09, entrada CI11 «89B-J7 CERR». La topología se define en `STMG_RUTA` y `celdasSTMG` (`app.js`). Estas estaciones no aparecen en Loop Mina ni en el reporte PDF. **Alimentación (web 9.7):** la energía entra por la Sala 1 y baja por TP2 → TP1 → Sala 12 → EM (52-01) y Loop Mina; `alimentacion()` en `app.js` calcula cada tramo (energizado, sin tensión o sin dato) y lo usan las dos vistas. Una barra se energiza si una llegada cierra y su cable viene con tensión; solo un tramo confirmado sin tensión corta la propagación (sin dato aguas arriba mandan los interruptores). La barra de la Sala 1 se toma energizada (es el origen). Si la barra de la Sala 12 queda sin tensión por falta de alimentación, el Loop Mina lo indica como «Sin alimentación desde la Sala 1 (STMG)». **Alarmas del STMG (web 9.6):** solo la ruta de alimentación y los acopladores (Sala 1 52-02 y 52-18; TP2 y TP1 J02 a J05, J08 y J09; EM J02, J08 y J09; Sala 12 52-01; lista `STMG_ALARMA`), con la misma regla del Loop Mina. Se muestran y reconocen en la vista STMG; cada pestaña tiene un contador rojo de alarmas sin reconocer y, en modo pantalla, el botón de vista avisa cuando la otra vista tiene alarmas. «Reconocer todas» y la barra del modo pantalla actúan sobre la vista visible.
- **Reporte PDF** (portada y 2 a 3 páginas, en la paleta MLP): 1) **Resumen del período**: seis indicadores de la flota (móviles con datos sobre el total de la BD, comunicación, tensión de 23 kV y 6,9 kV en banda, maniobras y alimentadores en servicio), síntesis redactada y hallazgos priorizados (Atención / Observación) con su acción; 2) **Indicadores por móvil**: una ficha por móvil con barras de tensión (banda ±5 %, rango y promedio) y de comunicación (meta 95 %), carga máxima y alimentadores en servicio y abiertos; 3) **Registro de maniobras** con el detalle de cada apertura y cierre. Criterios automáticos: el lado de 23 kV se evalúa sobre **24 kV**, la tensión normal del área mina por las distancias (banda 22,80 a 25,20 kV; constante `VREF_AT` en `reporte.js`), y la barra sobre 6,9 kV (6,56 a 7,25 kV); condición sostenida si ocurre en el 20 % o más de las lecturas (Atención desde el 50 %); comunicación aceptable desde el 95 % (Atención bajo el 80 %); apertura que sigue con la alarma sin reconocer = Observación. Un interruptor abierto no es hallazgo: una móvil opera normalmente con 1 a 3 cubículos cerrados. La casilla «Anexo con gráficos» agrega las tendencias por móvil (tensión en % de la referencia y corrientes con carga). El código, la revisión y el área son editables en la vista previa. Excluye la Sala 12.

El programa nunca escribe en los relés. Medidas de seguridad: el lector solo construye peticiones Modbus de la función 04 (lectura de registros) y `Leer-Registros` se detiene con un error si la función no es la 04, de modo que no existe ruta de código para las funciones de escritura o de operación (05h, 06h, 10h; en el 750/760 la 05h puede cerrar o abrir el interruptor). Se verificó con un relé simulado que registra cada función recibida: solo llegó la 04.

Un cambio de estado del 52 no se registra al primer dato: debe observarse en **2 consultas seguidas** y, si se perdió la comunicación con el relé, **60 s después de recuperarla**. Así un relé que se apaga, reinicia o parpadea (entradas de contacto en Off) no genera una apertura y cierre falsos. La pérdida de comunicación nunca se interpreta como apertura: la tarjeta muestra «sin com.» y conserva el último estado confirmado. Una apertura real se registra con la hora de su primera detección (retraso de alarma de unos 10 a 20 s; hasta 60 s justo tras recuperar la comunicación). Parámetros en el encabezado de `SIRO_Moviles.ps1`: `$ConfirmaLecturas` (2) y `$ConfirmaTrasRecuperar` (60 s).

## 2. Configuración (`config\`)

### BD_Moviles.csv (separador `;`)

| Columna | Descripción |
|---|---|
| movil, parron | Identificación de la subestación móvil y su patio de maniobras (PM) |
| interruptor, etiqueta | Código interno (52-00 … 52-05) y etiqueta mostrada en el dashboard |
| nivel | Nivel de tensión del interruptor |
| modelo, ip, unit | Modelo del relé, dirección IP y unit-id Modbus |
| kv_ref | Tensión nominal de referencia |
| estado | `activo`, `pendiente` o `sin comunicacion` (solo las filas `activo` se leen) |
| normal | Posición normal del interruptor (`CERRADO` / `ABIERTO`); una desviación genera alarma |
| mapa, fuente | Mapa Modbus de `Mapas_Modelos.csv` y fuente de medición (T60/F35: fuente CT/VT; 745: devanado, 1 = W1 y 2 = W2) |
| ci_52a, polaridad_52a, ci_52b, polaridad_52b | Entradas de contacto que indican el estado del 52 y su polaridad |
| ci_selector | Opcional (lector v7.3): entrada que debe estar en On para que el 52 se informe CERRADO. Se usa en J08/J09 del STMG, dos interruptores con un mismo 850: CI2 «52-J9 CERRADO» indica que el interruptor escogido está cerrado y el selector indica cuál (CI13 posición 1 = J08, CI14 posición 2 = J09). La coherencia con el 52b se calcula sin el selector |
| medicion | Magnitudes que se leen del relé: `V` tensión, `I` corriente, `VI` ambas, `-` ninguna (solo estado) |
| descripcion | Referencia de cableado y configuración del relé |
| alimenta | Solo Sala 12: destino que cuelga del interruptor (`SEM 7`, `Loop mina (SEM 2, SEM 5 y SEM 6)`; vacío = sin carga). Las «SEM n» del texto son las que pierden suministro; con la barra sin tensión (ambos incoming abiertos) caen todas las de la lista. Si una móvil figura aquí y su alimentador queda sin tensión, la tarjeta de la móvil muestra «Pérdida de suministro» |
| tap_pos, tap_kv | Posición del cambiador de tap y tensión nominal resultante |

### Mapas_Modelos.csv

Una fila por magnitud y modelo: `mapa;clave;direccion_hex;paso_fuente_hex;n;escala;tipo;descripcion`. Mapas disponibles: S8 (845/850), UR6 (T60), UR8 (F35 y L90 8.3x), UR79 (L90 7.9x del STMG), 745 (SR 745) y S7 (SR 750/760).

Tipos de dato: `f32` (coma flotante), `s32`, `u32`, `s16`, `u16`. En `contact_input`, el tipo `u16` indica un registro por entrada (UR); cualquier otro tipo indica un campo de bits (S8 de 32 bits; 745 de 16 bits con `n=1`). Las direcciones se escriben en hexadecimal tal como aparecen en el manual de cada relé.

**Mapa 745** (fuente: *SR 745 Communications Guide*, funciones 03h y 04h equivalentes):

| Señal | Dirección | Formato | Observación |
|---|---|---|---|
| Corriente fase A / B / C / neutro del devanado 1 | 0280 / 0282 / 0284 / 0286 | F78, 16 bit | Escala 1 A con TC primario entre 200 y 2000 A |
| Corriente fase A / B / C / neutro del devanado 2 | 0290 / 0292 / 0294 / 0296 | F79, 16 bit | Mismo criterio de escala (paso 0x10 por devanado, columna `fuente`) |
| Estado de entradas lógicas | 0204 | F49, bitmask | Bit 0 = entrada lógica 1; 1 = cerrada |

**Mapa S7 (SR 750/760)** (fuente: *SR 750/760 Instruction Manual*, tabla 6; funciones 03h y 04h idénticas):

| Señal | Dirección | Formato | Observación |
|---|---|---|---|
| Corriente fase A / B / C | 0300 / 0301 / 0302 | F1, 16 bit | A (RMS) |
| Corriente de tierra / promedio / neutro | 0304 / 030C / 030F | F1, 16 bit | A |
| Tensión A-B / B-C / C-A | 0308 / 0309 / 030A | F3, 16 bit | kV con 2 decimales; el mapa aplica ×10 para guardar V |
| Tensión de línea promedio | 030D | F3, 16 bit | Igual que las anteriores |
| Factor de potencia trifásico | 0313 | 16 bit con signo | 2 decimales |
| Estado de entrada lógica n | 0240 + n | 16 bit | Un registro por entrada; 1 = On. `ci_52a` / `ci_52b` indican n |

Potencias del 750/760 (desde el lector v7.3): P, Q y S en 0310, 0311 y 0312 (16 bit con signo, formato F86) se multiplican por el multiplicador de rango automático del registro 0316 (1 a 100; clave `mult`, no se guarda). Si el multiplicador viene fuera de rango, la potencia queda vacía. Direcciones confirmadas en el manual y probadas en terreno por el programa Demandas Instantáneas.

**L90 (UR 8.3x)**: usa el mapa `UR8` (mismas direcciones: corrientes 4F60…, tensiones 170F/1711/1713, potencias 1B00…, entradas de contacto 2D00 + n − 1, formato `f32`).

**L90 del STMG (UR 7.9x, TP2, TP1 y EM)**: mapa `UR79`. Corrientes en 4F60 (igual), pero tensiones en 1A0F/1A11/1A13 y potencias en 1C00… (como UR6). Entradas de contacto en 2D00 + n − 1, como en toda la familia UR. Los L90 de la Sala 1 y la Sala 12 son 8.3x y siguen en `UR8`.

**Entradas de contacto del STMG (desde los ajustes descargados el 15-11-2026, `02_Documentacion/Ajustes_Reles/STMG/`)**: todos los L90 (fw 7.90) y los 850 de J01 y J10–J14 usan CI2 «52 CERRADO» = 52a (On = cerrado) y CI1 «52 ABIERTO» = 52b; en la BD quedaron `ci_52a = 2 On` y `ci_52b = 1 Off`, así que el diagnóstico muestra la coherencia 52a/52b. J08 y J09 son dos interruptores controlados por un mismo 850 (breaker «J08(1)/J09(2)»): el selector SELEC POS 1/2 (CI13/CI14) escoge cuál se puede cerrar y los contactos «52-J9» (CI1 abierto, CI2 cerrado) indican si el escogido está cerrado. En la BD: J08 = CI2 On con `ci_selector` 13 y J09 = CI2 On con `ci_selector` 14. Confirmado en terreno el 15-11-2026 con EnerVista (fotos en `Ajustes_Reles/STMG/Evidencia_terreno/`): TP1 operaba con J08 (CI2 y SELEC POS 1 en On) y TP2 y EM con J09 (CI2 y SELEC POS 2 en On). El orden de las entradas del `.CID` es el de la lista de EnerVista (la 13 es [G19] porque no existe [G18]). Mover el selector abre automáticamente el interruptor, por lo que el estado calculado con el selector no puede cambiar de J09 a J08 sin pasar por una apertura. El mismo 850 trae el seccionador J07: CI10 «89B-J7 ABIER», CI11 «89B-J7 CERR» (52a del J07) y CI12 «89T-J7 CERR» (tierra). En los 850, el operando de un ajuste vale 512 + (n − 1) para «CI n On» y 768 + (n − 1) para «CI n Off». Sala 1 52-02 y 52-18 (L90 fw 8.20): 52a = CI1 «52-x CERRADO» On, sin 52b (CI2 = «INSERTADO»). Sala 12 52-01 (760 fw 5.00): 52a = Logic Input 1 (Contact Close), sin 52b.

**Diagnóstico, aviso de escalas (lector v7.3)**: con corriente sobre 5 A, compara la tensión implícita S/(raíz3 x I) con la medida; si difieren más de 15 %, muestra un aviso (revisar escala de P/Q/S o I, o la fuente). También avisa si el FP sale de −1 a 1. Puede dar aviso sin error real cuando el relé mide tensión y corriente en niveles distintos (por ejemplo, el 845 de la SEM 2).

El 745 no mide tensión: sus filas llevan `medicion = I`. Si cambia el TC primario de un devanado a ≤ 200 A, la escala del mapa debe pasar a 0,1 (≤ 20 A: 0,01). Según el archivo de ajustes de SEM 1, los TC son 300 A (W1) y 800 A (W2). Mapa aún sin validar con el relé real.

## 3. API local

Todas las rutas responden solo a conexiones locales.

| Ruta | Método | Descripción |
|---|---|---|
| `/` | GET | Dashboard (`web\index.html`) |
| `/api/bd` | GET | Configuración de móviles |
| `/api/historial` | GET | Últimas 24 h; con `?movil=&desde=&hasta=` devuelve un rango |
| `/api/estados` | GET | Estado actual de cada interruptor |
| `/api/eventos` | GET | Maniobras de los últimos 7 días |
| `/api/reconocimientos` | GET | Alarmas reconocidas |
| `/api/estado` | GET | Última y próxima lectura, versión del programa e indicador `leyendo` |
| `/api/leer` | POST | Adelanta la lectura completa (botón *Actualizar lecturas*). Solo lectura Modbus. Mínimo 10 s entre solicitudes (responde 429). Requiere la cabecera `X-SIRO` |
| `/api/reconocer` | POST | Registra el reconocimiento de una alarma. Cuerpo `application/x-www-form-urlencoded` con `movil`, `interruptor`, `desde`, `operador` (opcional; el dashboard envía «Sala de control»). Requiere la cabecera `X-SIRO` |

Los archivos estáticos se sirven solo desde `web\` (`.html`, `.css`, `.js`, `.svg`).

## 4. Operación

- **Alarma**: un interruptor fuera de su posición normal, detectado en la consulta rápida. Se reconoce desde la tarjeta (o «Reconocer todas» en el modo pantalla) **con un diálogo de confirmación** que lista las alarmas; queda registrado como «Sala de control» en `datos\reconocimientos_moviles.csv` y es visible desde cualquier navegador conectado. Una vez reconocida deja de mostrarse en las tarjetas (el interruptor sigue indicado como abierto con su anillo gris); el reconocimiento queda en Registro › Alarmas. Solo un nuevo cambio de cerrado a abierto vuelve a generar alarma. La pérdida de suministro de una móvil se reconoce en su origen, la tarjeta de la Sala 12 (la móvil muestra «Ver Sala 12»), para que haya un solo botón por alarma.
- **Paneles del dashboard**: tarjetas con unifilar (botón *Unifilar*, no disponible en móviles sin comunicación), gráficos de 24 h con rango de fechas, pestaña *Comparar*, historial de alarmas, bitácora de maniobras con duración y la tarjeta de la **Sala 12** (topología de la sala de 23 kV). El panel *Estado del sistema y comunicación* se eliminó en la v7.
- **Sala 12**: 2 incoming L90 (52-03 y 52-05), barra de 23 kV con acoplador (sin relé, se muestra siempre cerrado) y alimentadores 52-06 (Fondo Mina y GIS Móvil, que energiza la SEM 1 y la SEM 3), 52-09 (SEM 7) y 52-10 (loop mina: SEM 2, SEM 5 y SEM 6), estos tres del lado de 52-05. En el diagrama cada alimentador muestra solo su tag; el detalle va en la lista de debajo. Cada maniobra queda en la bitácora y una apertura genera alarma. Si un alimentador queda abierto o la barra sin tensión, las móviles que cuelgan de él (columna `alimenta` de la BD; se leen las "SEM n" del texto) muestran «Pérdida de suministro» (por ejemplo, 52-09 abierto deja sin suministro a la SEM 7 y 52-06 abierto a la SEM 1 y la SEM 3; se reconoce junto con la alarma de la Sala 12). Los interruptores 52-07 y 52-08 están en la BD como `pendiente`.
- **Móvil sin comunicación**: si ningún relé de una móvil activa responde, la tarjeta queda con borde ámbar discontinuo y el aviso «Sin comunicación desde HH:MM:SS» (hora del último contacto en la consulta rápida, con unos 30 s de precisión; si el lector se reinició, la de la última lectura completa con datos). Los gráficos siguen disponibles: muestran lo registrado hasta ese momento y una franja ámbar marca cada período sin comunicación (de la última lectura con datos a la primera que vuelve a tenerlos). Si la móvil no tiene respaldo y sus relés se apagan, esa hora es la hora probable del corte de energía. Una franja gris indica que no hay registros porque el programa lector estuvo detenido. La casilla «Sin comunicación» oculta las franjas.
- **Gráficos**: tensiones entre fases (VAB continua, VBC discontinua y VCA punteada, para distinguirlas sin depender del color); zoom arrastrando sobre el gráfico (también botones, Ctrl + rueda; doble clic restablece); la pestaña *Comparar* permite elegir móviles, variables y fases. Las capas (maniobras, sin comunicación, límites), el rango personalizado y la exportación están en el desplegable «Opciones» bajo los gráficos.
- **Colores de estado** (web v8.3, según ISA-101 e IEC 60073): teal = energizada o cerrado; anillo gris = sin tensión o abierto; ámbar discontinuo = sin comunicación (el mismo ámbar del modo mantenimiento y de los avisos de datos); gris punteado = pendiente de integrar; rojo = alarma, exclusivo. Lo que funciona normal no lleva color llamativo.
- **Modo pantalla**: pantalla completa (diseñado para 1920 × 1080, p. ej. ThinkVision T22i-10) para leerse a unos 3 m: la barra superior muestra en grande el estado y **qué alarma hay y dónde** (p. ej. «1 alarma · Sala 12 · 52-06 abierto»), con el reloj, la hora de la última lectura y los botones «Actualizar lecturas» y «Reconocer todas». Las 8 tarjetas van en 4 × 2 **en orden fijo** (SEM 1 a SEM 7 y Sala 12: una alarma no las reordena), con la leyenda de estados visible, franja de estado de 5 px y textos de 12 a 25 px. Se sale con Esc.
- **Modo mantenimiento**: botón al final de la cabecera. **Pide confirmación y la duración (1, 2 o 4 h)**. Desactiva las alarmas y avisos (notas rojas, bordes, contador, «Pérdida de suministro» y «Barra sin tensión») mientras se hacen maniobras; los estados, el unifilar y la bitácora de maniobras siguen registrándose. Se muestra un aviso amarillo con el tiempo restante (y la barra amarilla en modo pantalla, también con el tiempo restante) y se apaga solo al cumplirse la duración. Se guarda en el navegador (`localStorage`), no en el servidor: vale para ese navegador. Al desactivarlo, un interruptor que siga fuera de su posición normal vuelve a alarmar.
- **Registro de maniobras**: cada cambio se muestra en neutro con el símbolo del estado final (cuadrado relleno = cerrado, anillo = abierto); el rojo queda reservado a las alarmas. La columna *Tiempo fuera de servicio* muestra cuánto quedó cada interruptor fuera de su posición normal (de la apertura al cierre); los cierres no llevan duración.
- **Teclado**: las tarjetas se recorren con Tab y se abren con Enter; atajos `1`–`7` (móvil), `8` (Sala 12), `G` (gráficos), `P` (pantalla), `T` (tema) y `Esc` (cerrar). Al abrir el panel de detalle el foco entra en él y al cerrarlo vuelve a la tarjeta.
- **Actualizar lecturas**: el botón pide una lectura completa inmediata (`/api/leer`).
- **Reporte PDF** (portada y 3 páginas, en la paleta MLP): 1) **Resumen del período**: seis indicadores de la flota (móviles con datos, comunicación, tensión de 23 kV y 6,9 kV en banda, maniobras e interruptores fuera de su posición normal), síntesis redactada y hallazgos priorizados (Atención / Observación / Informativo) con su acción; 2) **Indicadores por móvil**: una ficha por móvil con barras de tensión (banda ±5 %, rango y promedio) y de comunicación (meta 95 %), carga máxima, alimentadores con y sin carga e interruptores fuera de su posición normal; 3) **Registro de maniobras** con su interpretación. Criterios automáticos: tensión fuera de ±5 % del nominal, sostenida si ocurre en el 20 % o más de las lecturas (Atención desde el 50 %); comunicación aceptable desde el 95 % (Atención bajo el 80 %); interruptor que salió de su posición normal en el período y sigue así al cierre = Atención; interruptor que ya estaba fuera de su posición normal desde antes del período = Observación (si es un alimentador de reserva, cambiar su columna `normal` en `BD_Moviles.csv`). La posición al cierre sale del último estado leído, no solo de los eventos. La casilla «Anexo con gráficos» agrega las tendencias por móvil (tensión en % del nominal y corrientes con carga). El código, la revisión y el área son editables en la vista previa. Excluye la Sala 12.
- **Diagnóstico**: `Diagnostico_SIRO_Moviles.bat` lee una vez los relés y guarda el resultado en `datos\diagnosticos\`.
- **Puertos**: el puerto del dashboard se cambia con `-PuertoWeb` (por defecto 8080).
- **Respaldo**: copiar la carpeta `datos\` conserva todo el historial. Para iniciar un historial nuevo (por ejemplo, tras pruebas) basta con vaciar `datos\` con el programa detenido; los archivos se recrean solos.
- **Modo demostración**: `03_Demo\demo.html` usa datos simulados y no se conecta a ningún relé.

## 5. Pendientes técnicos

- Validado en la red OT con relés reales (16-10-2026): mapas `S7` (750/760) y L90 (`UR8`) con tensiones entre fases, corrientes y FP correctos; estado de los interruptores de la Sala 12 (`ci_52a = 1`, polaridad `On`) coincide con la realidad; sin falsas aperturas por pérdida de comunicación; diseño correcto en el Chrome 74 de la sala.
- SEM 1: sus 760 ya tienen mapa `S7`; falta activarlos en la BD y completar el 745.
- Mapa 745 y valores de TAP y 23 kV de las móviles distintas de SEM 2: por validar en terreno con `Diagnostico_SIRO_Moviles.bat`.
- Potencias del 750/760 (F86, multiplicador en 0316): implementadas en el lector v7.3; validar en la sala contra el panel del relé.

## 6. Derechos

© 2026 SIRO Móviles. Todos los derechos reservados. Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes. Obra protegida por la Ley N.º 17.336 sobre Propiedad Intelectual (Chile).
