# Resumen para otro chat: lecturas instantáneas de relés para PowerFactory

> Uso: abrir Claude Code **dentro de la carpeta del proyecto Python** y pegar el bloque «Prompt» de la sección 6.
> Los manuales están en `SEM\02_Documentacion\Man. Comunicación\` (PDF) y, para buscar texto, en `...\texto\` (750/760 y L90).
> Sin direcciones IP ni datos reales de la red OT.

---

## 1. Contexto

- Red OT sin Internet. Existe un proyecto en **Python portable** que lee relés de una base de datos (modelo, IP, unit-id) y guarda cada mes las **demandas máximas**: corriente máxima, potencia activa máxima y potencia reactiva máxima. Funciona, pero nunca se auditó.
- Nuevo objetivo, con la **misma base de datos**: tomar una **foto instantánea** de potencia activa (P), potencia reactiva (Q) e intensidad (I) en cada relé, para usarla como referencia en **DIgSILENT PowerFactory** (flujo de carga con valores reales del sistema).
- Restricción absoluta: **solo lectura**. Nada de escritura a los relés (evitar disparos involuntarios).

## 2. Cómo se usan los manuales de comunicación (lo aprendido en el proyecto SIRO Móviles)

Cada manual trae un **mapa de memoria Modbus**: tabla con *dirección*, *descripción*, *unidades*, *formato* (F1, F3, F60…) y factor de escala. El método fue:

1. Buscar en el manual el registro de la magnitud **instantánea** (no el de demanda ni el de máxima). Palabras clave: `Phase A Current`, `RMS`, `Real Power`, `Three Phase`, `Source 1`, `Voltage`.
2. Anotar **dirección (hex)**, **formato** y **escala/unidad**. Convertir según el formato: entero sin signo (u16), con signo (s16), 32 bits (s32/u32) o coma flotante (f32).
3. Probar con el relé real usando una lectura de diagnóstico y comparar con la pantalla del relé o EnerVista.
4. Guardar todo en una **tabla de mapas por modelo** (CSV), no en el código: `mapa;clave;direccion_hex;paso_fuente_hex;n;escala;tipo;descripcion`. Así agregar un modelo es agregar filas.

Reglas de lectura Modbus TCP usadas (solo lectura):
- **Función 04** (leer registros de entrada). En GE 750/760 las funciones 03 y 04 son idénticas. **Nunca** usar 05, 06 ni 16 (en el 750/760 la 05 puede abrir o cerrar el interruptor).
- Puerto 502. El **unit-id** puede variar por relé (varios relés detrás de una misma IP con unit distinto).
- Leer en **bloques** de registros contiguos (máx. 125), no registro por registro.
- Valores de 32 bits y flotantes: **primer registro = palabra alta** (big-endian entre registros).
- Timeouts cortos (1 a 3 s), una conexión por equipo, y tratar la falta de respuesta como «sin comunicación», nunca como valor 0.

## 3. Mapas por modelo ya resueltos (instantáneos)

Direcciones en hexadecimal tal como aparecen en cada manual.

| Mapa | Relés | Corriente | Tensión (V entre fases) | P / Q / S | FP |
|---|---|---|---|---|---|
| **S8** | GE 845 / 850 | ia 1143, ib 1145, ic 1147 · s32 ×0,001 A | vab 122B, vbc 122D, vca 122F · s32 ×0,01 V | p 1639, q 163B, s 163D · s32 ×0,1 (kW, kvar, kVA) | 1651 · s16 ×0,01 |
| **UR6** | T60 / F35 (6.0x) | ia 1800, ib 1802, ic 1804 · f32 A (RMS) · paso por fuente 0x40 | vab 1A0F, vbc 1A11, vca 1A13 · f32 V | p 1C00, q 1C08, s 1C10 · f32 W/var/VA ×0,001 · paso por fuente 0x20 | 1C18 · s16 ×0,001 |
| **UR8** | **L90 8.3x** (en SIRO también se usa para F35) | ia 4F60, ib 4F62, ic 4F64 · f32 A · paso fuente 0x3D | vab 170F, vbc 1711, vca 1713 · f32 V | p 1B00, q 1B08, s 1B10 · f32 ×0,001 · paso fuente 0x20 | 1B18 · ×0,001 |
| **S7** | **GE 750 / 760** | ia 0300, ib 0301, ic 0302, promedio 030C · u16 A (F1) | vab 0308, vbc 0309, vca 030A · u16, **kV con 2 decimales** (F3): ×10 = V | **ver advertencia** | 0313 · s16 ×0,01 |
| 745 | SR 745 | solo corrientes de devanado 0280… | no mide tensión | no | no |

Advertencias importantes:
- **750/760: potencias.** Son registros de 16 bits con signo en formato F86 (**auto-rango**): kW = registro × **multiplicador del registro 0316**. Reales: 0310 (P), 0311 (Q), 0312 (S). Hay que leer 0316 y multiplicar; no se implementó en SIRO Móviles.
- **S8:** la dirección del manual es `registro − 30001`; el mapa ya guarda la dirección resultante en hex.
- **UR:** el número de fuente (Source 1…n) cambia la dirección con el «paso por fuente». Hay que saber a qué fuente está conectado cada TC/TP en cada relé.
- **Signo de P y Q** (consumo o generación) depende de la convención del relé y de la polaridad de los TC: verificar con un caso conocido antes de llevar a PowerFactory.
- **Escalas ocultas por ajuste:** corriente de los 745 depende del TC primario (F78/F79); tensión del 760 depende de la razón del TP. Comparar siempre con la pantalla del relé.
- Los registros de **demanda y máxima** (los que usa hoy el script mensual) son otros registros distintos; no mezclarlos con los instantáneos.

## 4. Qué se pide al otro chat

**A. Auditoría del código Python actual** (sin cambiar el comportamiento que funciona):
- Garantizar **solo lectura**: lista blanca de funciones Modbus (solo 03/04), error si se pide otra.
- Revisar manejo de errores y timeouts, reconexiones, relés caídos (no registrar 0 como dato válido), duplicados, decodificación (signos, orden de palabras en 32 bits y f32), escala y unidades, y que un fallo de un relé no detenga a los demás.
- Revisar la lógica mensual: fechas, archivos CSV/Excel, escritura segura (sin corromper si se abre en Excel), registro (log) y reintentos.
- Separar configuración (BD y mapas) del código; agregar pruebas con un **relé simulado** que registre qué funciones recibe.

**B. Nueva función: foto instantánea**
- Para cada relé de la BD, leer en un solo ciclo: P, Q, S, I (fases y promedio), V entre fases y FP.
- Guardar un CSV con marca de tiempo, relé, magnitudes y unidades, más una columna de **calidad** (OK / sin comunicación / valor sospechoso).
- Salida lista para PowerFactory: tabla por barra/relé con P (MW), Q (Mvar), I (A), V (kV), idealmente en formato que se pueda importar (CSV por elemento de carga o generación) y con la **convención de signo documentada**.
- Modo diagnóstico: mostrar los registros crudos junto al valor convertido, para validar contra la pantalla del relé.

## 5. Datos que el otro chat necesita del usuario

- La carpeta del proyecto Python y su base de datos (modelos, IP, unit-id, a qué fuente/TC está cada relé).
- Qué modelos de relé hay en esa base (los manuales disponibles cubren 845/850, T60, F35, L90, 750/760 y 745).
- Cómo se identifica cada relé en PowerFactory (nombre de la carga o línea) para armar la tabla de salida.
- Si el sentido de la potencia (importación/exportación) debe invertirse en algún relé.

## 6. Prompt (copiar y pegar en Claude Code, dentro de la carpeta del proyecto)

```text
Eres mi ingeniero Python. Trabajas en la red OT de una minera (sin Internet). Este proyecto lee relés GE/Multilin por Modbus TCP desde una base de datos y guarda cada mes las demandas máximas (corriente máxima, potencia activa máxima, potencia reactiva máxima). Funciona, pero nunca se auditó.

REGLA DURA: solo lectura. Modbus función 03/04 únicamente. Nunca escribir a los relés (05, 06, 16): se debe evitar cualquier disparo involuntario.

Lee primero: Prompt_Lecturas_Instantaneas_PowerFactory.md (secciones 2, 3 y 4) y los manuales en SEM\02_Documentacion\Man. Comunicación (PDF y carpeta texto\).

TAREAS, EN ORDEN (detente y espera mi OK al cerrar cada una)
1. Audita el código actual: seguridad de solo lectura (lista blanca de funciones), errores, timeouts, relés caídos, decodificación (signos, orden de palabras 32 bits, f32), escalas, escritura segura de archivos, lógica mensual. Entrégame los hallazgos ordenados por gravedad antes de tocar nada.
2. Corrige solo lo necesario, sin cambiar lo que funciona. Agrega un relé Modbus simulado y pruebas que verifiquen que solo llegan funciones de lectura.
3. Agrega la «foto instantánea»: en un ciclo, para cada relé de la BD lee P, Q, S, I de fases y promedio, V entre fases y FP, usando los mapas por modelo (tabla CSV, no en el código). Guarda CSV con fecha/hora, relé, valores, unidades y calidad (OK / sin comunicación / sospechoso).
4. Genera una salida lista para PowerFactory (P en MW, Q en Mvar, I en A, V en kV) con la convención de signo documentada, y un modo diagnóstico que muestre registro crudo y valor convertido para validar contra la pantalla del relé.
5. Para 750/760 las potencias requieren el multiplicador del registro 0316 (formato F86); para UR el número de fuente cambia la dirección; verifica cada mapa en los manuales antes de usarlo y márcame lo que no puedas confirmar.

Pregúntame lo que falte (modelos en la BD, fuente de cada TC, nombres en PowerFactory, sentido de potencia) antes de suponer.
```
