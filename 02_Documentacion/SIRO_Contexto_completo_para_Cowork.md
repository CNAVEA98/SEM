# SIRO Móviles · Contexto completo (versión red OT y versión Azure)

> Pensado para pegar en un chat nuevo (Cowork). Sin claves ni direcciones IP. Fecha de corte: 22-10-2026; el estado de Azure está documentado hasta el 17-10-2026.
> Idioma de trabajo: español. Autores: Manuel Aguilar Jara y Cristóbal Navea Valdes. © 2026 SIRO Móviles.

## 1. Qué es SIRO Móviles
Dashboard web de supervisión de las subestaciones móviles **SEM 1 a SEM 7** y de la **Sala 12** (subestación de 23 kV que las alimenta) de **Minera Los Pelambres (MLP)**, operación de **Bbosch S.A.**
Lee relés de protección GE por Modbus TCP, **solo lectura**, y muestra estados, tensiones, corrientes, alarmas y maniobras. Existen **dos versiones del mismo producto**:

| | **Versión de la red OT (local)** | **Versión en Azure (nube)** |
|---|---|---|
| Para qué | Operación real en la sala de control | Consulta remota para gerencia (maqueta, luego producción) |
| Dónde corre | PC de la sala de control (sistema virtual por Horizon), sin Internet | Azure Static Web Apps + Azure Functions + Cosmos DB |
| Quién la usa | Operadores | Usuarios invitados (gerencia, superintendente) |

## 2. Conceptos del dominio
- **SEM n:** subestación móvil n. **PM:** patio de maniobras donde está. **Sala 12:** subestación de 23 kV con 2 incoming (52-03 y 52-05), barra y alimentadores (52-06, 52-09, 52-10).
- **52-00 … 52-05:** interruptores de cada móvil (52-00 = general 23 kV; 52-01 = general 6,9 kV; 52-02 a 52-05 = alimentadores). **52a/52b:** contactos que indican la posición del interruptor.
- **Relés GE Multilin:** 845/850 (mapa S8), T60 (mapa UR6), F35 y L90 8.3x (mapa UR8), 745 (solo corrientes) y 750/760 (mapa S7).
- **Alarma:** interruptor fuera de su posición normal. **Pérdida de suministro:** una móvil que cuelga de un alimentador de la Sala 12 abierto o de una barra sin tensión.
- **TAP:** posición del cambiador de tomas del transformador (solo la SEM 2 confirmada).
- Semántica de colores (no se altera): amarillo = energizada o cerrado · anillo gris = sin tensión o abierto · morado punteado = sin comunicación · cian punteado = pendiente de integrar · rojo = alarma · teal = comunicación OK.

## 3. Tecnologías: qué usa cada cosa (respuesta a «Python, Java, etc.»)
| Componente | Tecnología | Versión OT | Versión Azure |
|---|---|---|---|
| **Programa lector** (Modbus, CSV, servidor local) | **PowerShell 5.1** (.NET, sockets, `HttpListener`) | Sí | No (queda en la sala) |
| **Dashboard (web)** | **HTML + CSS + JavaScript puro** (sin librerías ni recursos externos; compatible con Chrome 74) | Sí | Sí, el mismo código |
| **API en la nube** | **Node.js 20** (Azure Functions, modelo v4; paquetes `@azure/functions` y `@azure/cosmos`) | No | Sí |
| **Base de datos** | Archivos **CSV** | Sí | No |
| | **Azure Cosmos DB** (NoSQL, nivel gratis, Chile Central) | No | Sí |
| **Alojamiento** | El propio PC (`localhost:8080`) | Sí | **Azure Static Web Apps** (plan Free; publicación con GitHub Actions desde un repositorio privado) |
| **Transporte de datos** | — | — | Exportador PowerShell → OneDrive corporativo → **Power Automate** → HTTPS |
| **Pruebas y herramientas** | — | — | Node (`node --test`, servidor de prueba y lector falso) |

- **Python:** **no** se usa en SIRO. Aparece en dos lugares ajenos al producto: un relé Modbus simulado para pruebas del lector, y un **proyecto aparte** («Python portable») que lee demandas máximas de relés, relacionado con DIgSILENT PowerFactory.
- **Java:** **no** se usa en ninguna parte. Azure admite varios lenguajes (Node.js, Python, .NET, Java); aquí se eligió Node.js porque las funciones administradas de Static Web Apps lo soportan sin servidor aparte.
- **Prototipo aparte (no integrado):** app iOS con **Expo + React Native + TypeScript**, solo especificación con datos de ejemplo.

## 4. Versión de la red OT (local): cómo funciona
- **Lector** (`01_Programa\sistema\SIRO_Moviles.ps1`): consulta los relés por Modbus TCP puerto 502, **solo función 04**; no existe en el código ninguna ruta para escritura (05, 06, 16). Verificado con un relé simulado.
  - **Lectura completa** cada 15 min (tensiones, corrientes, potencias, FP) en `datos\lecturas_moviles_AAAA-MM.csv`.
  - **Consulta rápida de estado** cada 10 s del interruptor 52; cada cambio en `datos\eventos_moviles.csv`.
  - **Filtro de falsas aperturas:** un cambio se registra tras 2 consultas seguidas y 60 s después de recuperar la comunicación; la pérdida de comunicación nunca se interpreta como apertura.
  - Reconocimientos de alarmas en `datos\reconocimientos_moviles.csv`. API local de lectura (`bd`, `historial`, `estados`, `eventos`, `reconocimientos`, `estado`) y dos acciones POST (`reconocer`, `leer`) protegidas con una cabecera propia.
- **Configuración:** `config\BD_Moviles.csv` (móviles, interruptores, relés, entradas de contacto, tap, y qué móviles alimenta cada interruptor de la Sala 12) y `config\Mapas_Modelos.csv` (direcciones Modbus por modelo, en hexadecimal).
- **Dashboard** (`web\`): se abre en `http://localhost:8080`, accesible solo desde ese equipo y sin login. Se actualiza cada 5 s consultando la API local.
- **Funciones del dashboard:**
  - Tarjetas por móvil con estado de cada interruptor, tensiones, corriente, kVA y FP; diagrama unifilar; filtros.
  - Alarmas con reconocimiento (individual o «Reconocer todas»), contador e historial de alarmas con duración.
  - Tarjeta de la **Sala 12** con topología y «Pérdida de suministro» en las móviles afectadas.
  - Gráficos de tensión entre fases con zoom; pestaña **Comparar**; bitácora de maniobras con «Tiempo fuera de servicio»; exportación a CSV.
  - **Modo pantalla** (1920×1080, 8 tarjetas en 4×2) y **modo mantenimiento** (desactiva alarmas hasta 4 h).
  - **Reporte PDF** con formato MLP; temas oscuro y claro; botón «Actualizar lecturas».
  - Pie de página con la versión de la web y del lector.
- **Se inicia con** `Iniciar_SIRO_Moviles.bat`. Requisitos: Windows con PowerShell 5.1, acceso a la red de los relés, navegador Chrome 74 o posterior. No necesita Internet.

## 5. Versión en Azure: cómo funciona
```
Relés ─Modbus (solo lectura)─> lector (localhost:8080, sala)
   └> Exportar_Azure.ps1 v1.3 (sala) ──> carpeta de OneDrive: lento.json  (un archivo, cada ≤5 min)
        └> OneDrive corporativo sincroniza ──> flujo de Power Automate "SIRO_Salida_a_Azure"
             └> HTTP POST a /api/ingest (cabecera X-SIRO-Key)
                  └> Azure Functions (Node 20) ──> Cosmos DB ──> dashboard (login por invitación)
Respaldo: subidor en el notebook ASUS (tarea programada) que lee la misma carpeta y envía por HTTPS.
```
- **Exportador** (`05_Azure\Paquete_OT\Exportar_Azure.ps1`, PowerShell 5.1, en la sala): no toca los relés; pregunta a la API local del lector. Reemplaza cada IP por un código irreversible (HMAC con una clave local que no sale de la sala) y vacía las columnas internas de la BD. `lento.json` lleva: configuración, maniobras, reconocimientos, **estados** e historial de las últimas 3 h.
- **API en Azure:**
  - `/api/ingest` (recibe, exige clave; tolera BOM, envoltura base64 y JSON como texto) y `/api/bd`, `/estados`, `/eventos`, `/reconocimientos`, `/estado`, `/historial` (sirve; mismo formato que el lector local, por lo que **la web casi no cambia**).
  - Un estado más viejo no pisa a uno más nuevo. Las lecturas se conservan **7 días**.
  - `/api/reconocer` y `/api/leer` responden 403: **la nube es solo lectura**.
- **Web en Azure:** el mismo `app.js`, con diferencias por banderas que manda la API (`nube`, `solo_lectura`): sin botones de reconocer ni de actualizar lecturas, y una etiqueta que muestra la **edad real del dato** (verde hasta 12 min, amarillo hasta 25, rojo después). Las tarjetas pasan a «sin comunicación» solo pasados 30 min sin datos. Demo con datos de ejemplo en `/demo.html`.
- **Acceso:** todo el sitio exige iniciar sesión (GitHub o cuenta Microsoft) con el rol **`siro`**, que se da por **invitación** en el portal. `/api/ingest` es el único anónimo, y exige la clave.
- **Cuentas:** Azure en una **cuenta personal** (para la maqueta); OneDrive y Power Automate en la **cuenta corporativa**. No están conectadas entre sí: solo se unen por la URL y la clave de ingesta (el lado corporativo empuja los datos).

## 6. Diferencias clave entre las dos versiones
| Aspecto | Red OT (local) | Azure (nube) |
|---|---|---|
| Fuente de datos | Relés, directo por Modbus | Una copia enviada desde la sala |
| Frescura | Estados cada 10 s, lectura cada 15 min | Dato de 2 a 11 min de edad (por OneDrive y Power Automate) |
| Almacenamiento | CSV mensuales, historial completo | Cosmos DB, **7 días** |
| Escritura | Reconoce alarmas, pide lecturas | **Solo lectura** |
| Acceso | `localhost`, sin login | Login por invitación y rol |
| Dirección IP de los relés | Visibles internamente | **Nunca salen** (código irreversible) |
| Columnas internas de la BD | Completas | Vaciadas (descripción, entradas de contacto, etc.) |
| Alarmas | Se reconocen en pantalla | Se ven las que reconoce la sala; no se pueden reconocer desde la nube |
| Modo mantenimiento | Sí (guardado en el navegador) | Sí (guardado en el navegador de cada visitante) |
| Reporte PDF | Completo | Disponible, limitado por la retención de 7 días |
| Internet | No requiere | Sí |
| Lenguajes | PowerShell + JavaScript | JavaScript (web) + Node.js (API) + PowerShell (exportador) |

## 7. Seguridad y reglas (no negociables)
1. **Los relés solo se leen** (función Modbus 04). Nunca agregar escritura.
2. **Nada entra a la red OT**: solo salida de datos.
3. **Sin direcciones IP ni claves** en documentos, mensajes ni en el repositorio. Claves en las variables de Azure, en un archivo local del equipo que envía y en el flujo.
4. **No evadir el bloqueo de Cylance** (seguridad corporativa de la estación de trabajo): la salida correcta es la autorización de TI (solicitud ya redactada).
5. La web debe seguir siendo compatible con **Chrome 74**: nada de `gap` en flex, `:focus-visible` como única regla de foco, `?.`, `??` ni `aspect-ratio`; sin recursos externos.
6. No cambiar la semántica de colores de estado.
7. **Versionado:** en cada cambio de la web subir `WEB_VERSION` y `WEB_FECHA` (inicio de `app.js`, se ve en el pie de página) y anotarlo en `02_Documentacion\CAMBIOS.md`.
8. Codificación: scripts `.ps1` y `.bat` en ASCII con CRLF; BD y mapas en UTF-8 con BOM.
9. **Confirmar con el usuario antes de publicar en Azure o de guardar un flujo.**

## 8. Los tres equipos
| Equipo | Papel | Limitación |
|---|---|---|
| Sistema virtual de la red OT (Horizon) | Corre el lector y el exportador | Sin Internet |
| Estación Lenovo (trabajo), siempre encendida | Recibe los archivos por OneDrive | Cylance bloquea PowerShell: no ejecuta scripts |
| Notebook ASUS (personal) | Desarrollo y subidor de respaldo | No queda encendido 24/7 |

En la sala, el OneDrive de la Lenovo se ve como la unidad `Z:`.

## 9. Estado y pendientes (según el último resumen, 17-10-2026)
- **En operación y validado en la red OT:** todo lo de la versión local, incluidos los mapas S7 y UR8, la Sala 12, el filtro de falsas aperturas y el diseño en Chrome 74.
- **Publicado en Azure y probado:** web v7.2, API, login por invitación, Cosmos, exportador v1.3. La cadena completa se probó con datos reales cargados.
- **Problema abierto:** en el flujo de Power Automate la acción HTTP responde 400 «json inválido». El disparador y la lectura del archivo funcionan, y la clave es correcta. Falta ver qué cuerpo entrega Power Automate (la API ahora devuelve el largo y el inicio de lo recibido) y corregirlo.
- **Pendientes:**
  1. Terminar el flujo hasta ver ejecuciones correctas y el dashboard en verde.
  2. Confirmar el exportador v1.3 y la actualización web en la sala.
  3. Enviar la solicitud a TI (excepción de Cylance; confirmar la política de datos del conector HTTP).
  4. Probar el acceso desde un PC corporativo e invitar al superintendente.
  5. Potencias del 750/760, mapa del 745 (SEM 1), confirmar taps.
  6. Traspaso a la suscripción de AMINERASL (Static Web App Standard, Entra ID con grupos como roles).

## 10. Dónde está cada cosa (proyecto en `C:\Users\Cristóbal N\Documents\Code\SEM\`)
| Carpeta | Contenido |
|---|---|
| `01_Programa\` | Lector, web y configuración que se lleva a la red OT |
| `02_Documentacion\` | Guía técnica, README, `CAMBIOS.md`, resúmenes (`SIRO_Moviles_Resumen_v7_para_Code.md`, `SIRO_Azure_Resumen_para_continuar.md`) y este documento |
| `03_Demo\` | Demo con datos simulados |
| `04_Referencia\` | App Expo de referencia |
| `05_Azure\` | `swa\` (web y API publicadas), `Paquete_OT\` (exportador), `ot\` (subidor), `dev\` (pruebas), guías de puesta en marcha, de Power Automate y solicitud a TI |

## 11. Cómo conviene trabajar con el usuario
- Responder en español, directo y con pasos numerados.
- Preguntar antes de ejecutar comandos que lean su notebook o su OneDrive; él cuenta qué ve.
- No puede pegarse claves por chat; las pega él en cada formulario.
- Windows: para archivos con rutas con `\\` usar herramientas de escritura de archivos, no heredocs de shell.
