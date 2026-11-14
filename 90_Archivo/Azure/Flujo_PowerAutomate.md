# Flujo de Power Automate: de OneDrive a Azure (sin ningún PC)

Qué hace: cada vez que el exportador de la sala deja `lento.json` (cada 5 min aprox.) en la carpeta `Salida` de OneDrive, el flujo toma el
archivo y lo envía tal cual a Azure (`/api/ingest`). Corre en la nube de Microsoft las 24 horas: no depende del ASUS ni de la Lenovo.

Cuenta: `bbocnaveav` (Power Automate Premium; la acción HTTP es Premium).

## Antes de empezar

- La clave de ingesta (la misma de `SIRO_INGEST_KEY` en Azure). Para copiarla desde el ASUS al portapapeles sin verla, en PowerShell:
  ```powershell
  Set-Clipboard ([IO.File]::ReadAllText("$env:USERPROFILE\.siro\clave.txt").Trim())
  ```
  (o en el portal de Azure: Static Web App → Variables de entorno → `SIRO_INGEST_KEY` → *Mostrar valor*).
- Que el exportador de la sala esté instalado (guía, sección C). Se puede armar y probar el flujo antes.

## Armar el flujo

1. Entrar a **make.powerautomate.com** con la cuenta `bbocnaveav`. Entorno: el predeterminado.
2. **Crear** → **Flujo de nube automatizado**. Nombre: `SIRO_Salida_a_Azure`. En el disparador busca **OneDrive para la Empresa** y elige
   **When a file is modified (properties only)** (en español *Cuando se modifica un archivo (solo propiedades)*; operación `OnUpdatedFilesV2`).
   Ojo: reacciona a archivos **modificados**, no a archivos nuevos.
3. En el disparador:
   - **Carpeta:** `/Proyectos CNV-MAJ/SEM/05_Automatizacion/Salida`
   - **Incluir subcarpetas:** No.
   - **Número de archivos a devolver:** 10. Sondeo cada 1 minuto.
4. En el disparador, menú **⋯ → Configuración**:
   - **Control de simultaneidad:** Activado, **grado de paralelismo = 1**. Así los archivos se envían en orden y uno viejo no pisa a uno nuevo.
   - **Condiciones del desencadenador:** agregar
     ```
     @or(endsWith(coalesce(triggerOutputs()?['body/Name'], ''), '.json'), endsWith(coalesce(triggerOutputs()?['body/{FilenameWithExtension}'], ''), '.json'))
     ```
     (La versión que solo usaba `{FilenameWithExtension}` no siempre encontraba el nombre; el disparador entrega `body/Name`.)
     Así el flujo ignora archivos temporales (`.tmp`) y cualquier otra cosa que no sea `.json`.
5. **+ Nuevo paso** → **OneDrive para la Empresa** → **Obtener contenido de archivo**:
   - **Archivo:** el contenido dinámico **Id** (identificador) del disparador (`@triggerOutputs()?['body/Id']`).
   - **Parámetro avanzado** *Infer Content Type*: **Yes**.
6. **+ Nuevo paso** → **HTTP**:
   - **Método:** `POST`
   - **URI:** `https://jolly-forest-0f6c05f10.2.azurestaticapps.net/api/ingest`
   - **Encabezados:**

     | Clave | Valor |
     |---|---|
     | `Content-Type` | `application/json; charset=utf-8` |
     | `X-SIRO-Key` | la clave de ingesta (pegarla) |

   - **Cuerpo (versión que funciona):** esta expresión, **no** el token «Contenido del archivo»:
     ```
     @base64ToString(body('Get_file_content')?['$content'])
     ```
   - Menú **⋯ → Configuración** de esta acción: **Entradas seguras: Activado** (así la clave no se ve en el historial de ejecuciones).
     Transferencia de contenido: *Chunked*. El flujo en uso no define una directiva de reintentos propia (usa la predeterminada).
7. **Guardar**.

### Por qué daba 400 «json invalido» (resuelto el 31-10-2026)
Con *Infer Content Type = Yes*, «Get file content» entrega el archivo en una envoltura con el contenido en base64 (`$content-type` / `$content`).
Al pasar ese token directo al cuerpo, la API recibía la envoltura y no el JSON. La solución es decodificar con `base64ToString(body('Get_file_content')?['$content'])`.
La API además tolera BOM, la envoltura base64 y JSON como texto, y ante un cuerpo ilegible responde `bytes` e `inicio` (solo con clave válida).

### Flujo real en producción (resumen para recrearlo)
Nombre `SIRO_Salida_a_Azure`, cuenta `bbocnaveav` (entorno predeterminado), tres acciones: disparador → `Get file content` → `HTTP` (POST, `Content-Type: application/json; charset=utf-8`, `X-SIRO-Key`, cuerpo con `base64ToString`).
Concurrencia: 1 ejecución a la vez. **Al migrar a otra cuenta de Azure solo cambian la URI de la acción HTTP y el valor de `X-SIRO-Key`.**
La clave **no** se guarda en este documento. Nota: la vista de código (*Code view*) del flujo muestra la clave en claro; no pegarla en chats ni exportar el flujo.

## Probar

1. En la carpeta `Salida` de OneDrive crea un archivo `prueba_flujo.json` con este contenido (no cambia ningún dato; solo prueba la clave y la ruta):
   ```
   {"v":1,"secciones":{},"historial":[]}
   ```
2. En Power Automate abre el flujo → **Historial de ejecuciones**. En 1 a 3 minutos debe aparecer una ejecución **Correcto**.
   Abre la acción **HTTP**: el código de estado debe ser **200** y el cuerpo `{"ok":true,...}`.
3. Borra `prueba_flujo.json` de `Salida`.

Si da **401**: la clave pegada no coincide con la de Azure. Si da **500** con un campo `causa`, pégalo y lo reviso. Si el flujo no se ejecuta,
revisa que la carpeta del disparador sea exactamente `/Proyectos CNV-MAJ/SEM/05_Automatizacion/Salida`.

## Cuando funcione con los datos reales

1. Inicia el exportador en la sala. En 1 a 3 minutos el flujo debe mostrar ejecuciones **Correcto** y el dashboard de Azure debe pasar a verde
   («EN LÍNEA · DATO DE HACE n min»).
2. **Desactiva el subidor del ASUS** para no enviar dos veces (no es dañino, solo redundante). En PowerShell:
   ```powershell
   Disable-ScheduledTask -TaskName "SIRO_Subidor_Azure"; Stop-ScheduledTask -TaskName "SIRO_Subidor_Azure"
   ```

## Qué esperar

- **Demora típica de 2 a 6 minutos:** hasta ~1 min del exportador, la sincronización de OneDrive, y el sondeo del disparador (1 min en Premium).
  El dashboard muestra la **edad real del dato**; verde hasta 12 min, amarillo hasta 25 min y rojo después.
- **Consumo:** menos de 1 000 acciones al día (un archivo cada 5 min) de las 40 000 diarias que permite Premium por usuario.
- **Si el flujo falla varias veces seguidas**, Power Automate lo marca en rojo y envía un correo al propietario.
- **Quién lo ve:** la clave queda guardada en el flujo. No lo compartas con otras personas; con *Entradas seguras* no aparece en el historial.
- **Gobernanza:** el flujo envía datos a un dominio externo. Confirma con TI que la política de datos (DLP) de tu empresa permita el conector HTTP;
  si lo bloquea, Power Automate te lo dirá al guardar.
