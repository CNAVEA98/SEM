# SIRO Móviles en Azure · Resumen para continuar en otro chat (17-10-2026)

> Sin claves ni direcciones IP. Carpeta del proyecto: `C:\Users\Cristóbal N\Documents\Code\SEM\` (abrir Claude Code ahí).
> Lee también: `02_Documentacion\SIRO_Moviles_Resumen_v7_para_Code.md`, `02_Documentacion\CAMBIOS.md` y `05_Azure\GUIA_Puesta_en_Marcha.md`.

## 1. Objetivo
Mostrar el dashboard de SIRO (subestaciones móviles SEM 1–7 y Sala 12, Minera Los Pelambres, operación Bbosch) en **Azure Static Web Apps** con datos de la red OT casi en vivo,
para una presentación al superintendente y, después, pasarlo a la cuenta corporativa de AMINERASL. Solo salida desde la OT; los relés solo se leen (Modbus función 04).

## 2. Los tres equipos (lo que cada uno puede y no puede)
| Equipo | Usuario | Papel | Limitación |
|---|---|---|---|
| Sistema virtual (red OT, Horizon) | `c.navea` | Corre el lector (`...\Desktop\Turno B\SEM`) y el exportador | Sin Internet |
| Estación Lenovo (trabajo) | `bbocnaveav` | Encendida 24/7; solo recibe archivos por OneDrive | **Cylance Script Control bloquea PowerShell**; no se instala nada |
| Notebook ASUS (personal) | `Cristóbal N` | Aquí se trabaja con Claude; tiene el OneDrive corporativo | **No queda encendido 24/7** |

- OneDrive corporativo (cuenta `bbocnaveav`): carpeta `Proyectos CNV-MAJ\SEM\05_Automatizacion\` con `Salida\` (datos), y `Paquete_OT\` (exportador para la sala).
- En la sala, el OneDrive de la Lenovo se ve como la unidad **`Z:`** (`Z:\OneDrive - Grupo Minero Antofagasta Minerals\...`).
- **No se puede evadir Cylance** (ni con `cmd`, curl ni otro intérprete): la salida es una excepción de TI. `05_Azure\Solicitud_TI.md` está lista (falta completar la referencia de autorización de MLP y el correo corporativo).

## 3. Arquitectura actual
```
Relés ─Modbus (solo lectura)─> lector (localhost:8080, sala)
   └> Exportar_Azure.ps1 v1.3 (sala) ──> Z:\OneDrive...\Salida\lento.json   (un archivo, cada ≤5 min; sin rapido.json)
        └> OneDrive sincroniza ──> flujo de Power Automate "SIRO_Salida_a_Azure" (cuenta bbocnaveav, Premium)
             └> HTTP POST https://jolly-forest-0f6c05f10.2.azurestaticapps.net/api/ingest  (cabecera X-SIRO-Key)
                  └> Azure Functions (Node 20) ──> Cosmos DB ──> dashboard (login por invitación, rol `siro`)
Respaldo: subidor del ASUS (tarea SIRO_Subidor_Azure) lee la misma carpeta y envía por HTTPS (solo si el ASUS está encendido).
```
- `lento.json` lleva: bd (columnas internas vaciadas), eventos, acks, **estados y estado** (foto), e historial de las últimas 3 h. **Las IP se reemplazan por un código irreversible** (HMAC con `salt.txt` local en `SEM\salida_azure\`, que no debe salir de la sala).
- Azure: Static Web App `siro-moviles-demo` (cuenta personal hotmail), Cosmos `cosmos-siro-moviles` (Chile Central, nivel gratis, 400 RU/s), variables `COSMOS_CONNECTION` y `SIRO_INGEST_KEY`. Invitado: `CNAVEA98` (GitHub) con rol `siro`.
- La cuenta personal de Azure y el OneDrive de la empresa **no se conectan entre sí**: solo se une por la URL y la clave de ingesta (empuje desde el lado corporativo).

## 4. Estado de cada pieza
**Publicado en Azure** (repo privado `CNAVEA98/SIRO_SEMS`, rama `main`, último commit `e7cabbf`):
- Web **v7.2** (pie de página «Web v7.2 · 17-10-2026 · Lector v7.0 · en Azure»), solo lectura en la nube, etiqueta de edad real del dato (verde ≤12 min, amarillo ≤25 min, rojo después) y margen de gracia de 30 min.
- API: `/api/ingest` (clave, tolera BOM / envoltura base64 / JSON como texto, y ante un cuerpo ilegible responde `bytes` e `inicio` **solo con clave válida**), `/api/bd|estados|eventos|reconocimientos|estado|historial`; un estado más viejo no pisa a uno más nuevo; carga manual (hora congelada). 14 pruebas pasan (`05_Azure\swa\api`, `node --test test/handlers.test.js`).
- Login: todo el sitio exige rol `siro` (invitación); demo en `/demo.html`.

**En la sala (hecho por el usuario):** dashboard web 7.1 cargado; exportador funcionando (se vio v1.1 con destino `\\tsclient`). **Verificar** que tenga la v1.3 (`-SinRapido`, ruta `Z:`) y que en el 52-10 de `config\BD_Moviles.csv` diga `Loop mina (SEM 2, SEM 5 y SEM 6)`.

**Power Automate (`SIRO_Salida_a_Azure`):** guardado y **activo**; disparador «When a file is modified (properties only)» sobre `/Proyectos CNV-MAJ/SEM/05_Automatizacion/Salida` (paralelismo 1, condición `.json` ya corregida para leer `body/Name`), «Get file content» (infer content type = Yes), HTTP POST con `Content-Type` y `X-SIRO-Key` (clave pegada por el usuario) y cuerpo = «File content»; *Secure inputs* activado.
- **El disparador ya se activa y «Get file content» sale bien**, y la clave es correcta (no hay 401).

## 5. PROBLEMA ABIERTO (donde nos quedamos)
La acción **HTTP falla con 400 `json invalido`** (dos ejecuciones antes de publicar la API tolerante; una reenviada después, sigue `BadRequest`). Falta leer la **salida (Outputs → Body)** de la acción HTTP de la ejecución más reciente en el historial: ahora la API responde `{"ok":false,"error":"json invalido","bytes":N,"inicio":"…"}`.
Con `bytes` e `inicio` se sabe qué envía Power Automate. Opciones para corregir el cuerpo del HTTP, según lo que se vea:
- Si `bytes` es 0: el cuerpo llega vacío → usar una expresión en vez del token, p. ej. `string(body('Get_file_content'))` o `base64ToString(body('Get_file_content')?['$content'])`.
- Si `inicio` muestra algo como `{"$content-type"…`: ya lo tolera la API; si aun así falla, cambiar *Infer Content Type* a No.
- Si el archivo disparador no es `lento.json` (otro `.json`), revisar qué archivos hay en `Salida`.
Probar con «Resubmit» en la ejecución fallida, o reemplazando `lento.json` en `Salida` (el disparador reacciona a archivos **modificados**, no a nuevos).

## 6. Pendientes (orden sugerido)
1. Resolver el HTTP del flujo (sección 5) hasta ver ejecuciones **Succeeded** con código 200 y la etiqueta del dashboard en verde.
2. Confirmar/copiar a la sala el exportador v1.3 (`Paquete_OT`), borrar `rapido.json` viejo de `Salida`.
3. Desactivar el subidor del ASUS cuando el flujo funcione: `Disable-ScheduledTask -TaskName "SIRO_Subidor_Azure"`.
4. Enviar `Solicitud_TI.md` (excepción de Cylance o método aprobado; confirmar DLP del conector HTTP); medir el retraso real de OneDrive (≈2–6 min esperado).
5. Probar el acceso al link de Azure desde un PC corporativo (proxy y política de inicio de sesión) e invitar al superintendente con el rol `siro`.
6. Más adelante: traspaso a la suscripción de AMINERASL (Static Web App **Standard**, Entra ID con grupos como roles, misma API; guía sección G).

## 7. Reglas del proyecto
- Los relés solo se leen (función Modbus 04). Sin recursos externos en la web. Colores de estado intactos. Compatible con **Chrome 74**.
- `SIRO_Moviles.ps1` y los scripts `.ps1`/`.bat` en ASCII con CRLF; BD y mapas UTF-8 con BOM. Sin IP ni claves en documentos.
- En cada cambio de la web: subir `WEB_VERSION` y `WEB_FECHA` (inicio de `app.js`) y anotar en `02_Documentacion\CAMBIOS.md`.
- Nunca pegar claves en el chat. Las claves viven en las variables de Azure, en `%USERPROFILE%\.siro\clave.txt` (ASUS) y en el flujo.

## 8. Cómo trabajar con el usuario (aprendido)
- Responder en español, directo y con pasos numerados. Pedir confirmación **antes de publicar** en Azure (commit a `main`) o de guardar flujos; el usuario ya aprobó cada publicación por separado.
- El usuario **ha rechazado varias veces** que se ejecuten comandos de lectura sobre su ASUS/OneDrive sin pedirlo: preguntar antes y dejar que él reporte lo que ve.
- Claude in Chrome está instalado; mi sesión abre su propia ventana (no ve el grupo de pestañas del usuario). No puedo escribir claves en formularios: el usuario las pega.
- Windows: usar la herramienta Write (no heredocs de bash) para archivos con `\\` en rutas; los heredocs colapsan las barras invertidas dobles.

## 9. Archivos clave
| Qué | Dónde |
|---|---|
| Guía de puesta en marcha | `05_Azure\GUIA_Puesta_en_Marcha.md` |
| Pasos del flujo de Power Automate | `05_Azure\Flujo_PowerAutomate.md` |
| Solicitud a TI | `05_Azure\Solicitud_TI.md` |
| Web y API publicadas (fuente) | `05_Azure\swa\` (`armar_swa.sh` copia la web desde `01_Programa\web`) |
| Exportador (sala) | `05_Azure\Paquete_OT\Exportar_Azure.ps1` y `.bat` |
| Subidor (PC con acceso a Internet) | `05_Azure\ot\Subir_Azure.ps1`, `Instalar_Subidor.ps1` |
| Actualizar la web de la sala | copiar `app.js`, `index.html` y `styles.css` desde `01_Programa\web\` (versión en `CAMBIOS.md`) |
| Paquete para la sala | `05_Azure\Paquete_OT\` (copia en OneDrive: `...\05_Automatizacion\Paquete_OT`) |
| Servidor de prueba y lector falso | `05_Azure\dev\dev_server.js`, `mock_lector.js` |
| Clon del repositorio para publicar | Carpeta temporal de la sesión anterior (se pierde): volver a clonar `https://github.com/CNAVEA98/SIRO_SEMS.git`, copiar `05_Azure\swa\*` y subir a `main` |

## 10. Prompt sugerido para el otro chat
```text
Continúo el proyecto SIRO Móviles en Azure (ver SEM\02_Documentacion\SIRO_Azure_Resumen_para_continuar.md y GUIA_Puesta_en_Marcha.md).
Responde en español. No ejecutes comandos de lectura sobre mi ASUS ni mi OneDrive sin preguntarme, no evadas Cylance y pídeme confirmación antes de publicar en Azure.
Estado: el flujo de Power Automate «SIRO_Salida_a_Azure» ya se dispara, pero la acción HTTP responde 400 «json invalido». La API publicada (commit e7cabbf) ahora devuelve «bytes» e «inicio» del cuerpo recibido.
Objetivo de esta sesión: ver esa salida en el historial del flujo (con Claude in Chrome), corregir el cuerpo del HTTP y lograr ejecuciones Succeeded con el dashboard en verde.
```
