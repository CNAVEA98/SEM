<#
  SIRO Moviles - Subidor a Azure (se ejecuta en el PC FISICO, fuera de la red OT)

  Que hace
    - Lee los archivos que deja el exportador en la carpeta compartida (rapido.json y lento.json).
    - Los envia por HTTPS a Azure (POST /api/ingest) con una clave en la cabecera X-SIRO-Key.
    - Solo envia lo que cambio (un resumen cada seccion) y las lecturas nuevas; cada 10 min reenvia todo por seguridad.
    - Si no hay Internet o Azure no responde, reintenta en el ciclo siguiente: los archivos siguen ahi.
  Es solo salida: no abre puertos ni recibe ordenes.

  Uso:   powershell -NoProfile -ExecutionPolicy Bypass -File Subir_Azure.ps1
  Opciones: -Carpeta C:\SIRO_Salida  -Url https://TU-APP.azurestaticapps.net/api/ingest  -ArchivoClave C:\SIRO_Salida\clave.txt  -Una
#>
param(
    [string]$Carpeta      = "C:\SIRO_Salida",
    [string]$Url          = "",
    [string]$ArchivoClave = "",
    [int]$Cada            = 10,
    [int]$ReenvioTotalMin = 10,
    [switch]$Una
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Web.Extensions
$Ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$Ser.MaxJsonLength = 50000000
$Utf8 = New-Object System.Text.UTF8Encoding($false)

$DirEstado = Join-Path $env:USERPROFILE ".siro"   # clave, URL, estado y registro (fuera de AppData, que algunos equipos virtualizan)
if (-not (Test-Path $DirEstado)) { [void](New-Item -ItemType Directory -Path $DirEstado) }
$RutaEstado = Join-Path $DirEstado "estado_subidor.json"
$RutaLog    = Join-Path $DirEstado "subidor.log"
if (-not $ArchivoClave) { $ArchivoClave = Join-Path $DirEstado "clave.txt" }
if (-not $Url) {
    $rutaUrl = Join-Path $DirEstado "url.txt"
    if (Test-Path $rutaUrl) { $Url = ([System.IO.File]::ReadAllText($rutaUrl)).Trim() }
}

function Log([string]$txt) {
    $linea = "{0}  {1}" -f (Get-Date).ToString("yyyy-MM-dd HH:mm:ss"), $txt
    Write-Host $linea
    try {
        Add-Content -Path $RutaLog -Value $linea -Encoding UTF8
        if ((Get-Item $RutaLog).Length -gt 512KB) {
            $l = Get-Content $RutaLog -Tail 2000
            Set-Content -Path $RutaLog -Value $l -Encoding UTF8
        }
    } catch {}
}

function Hash-Texto([string]$t) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    return (($sha.ComputeHash($Utf8.GetBytes($t)) | ForEach-Object { $_.ToString("x2") }) -join "")
}

function Leer-Estado {
    $e = @{ hashes = @{}; hist_ultimo = ""; total = "" }
    if (Test-Path $RutaEstado) {
        try {
            $o = $Ser.DeserializeObject([System.IO.File]::ReadAllText($RutaEstado))
            if ($o.hashes) { foreach ($k in $o.hashes.Keys) { $e.hashes[$k] = $o.hashes[$k] } }
            if ($o.hist_ultimo) { $e.hist_ultimo = [string]$o.hist_ultimo }
            if ($o.total) { $e.total = [string]$o.total }
        } catch {}
    }
    return $e
}
function Guardar-Estado($e) { [System.IO.File]::WriteAllText($RutaEstado, $Ser.Serialize($e), $Utf8) }

function Enviar([string]$clave, $secciones, $historial) {
    $body = $Ser.Serialize(@{ v = 1; enviado = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss"); secciones = $secciones; historial = [string[]]$historial })
    $r = Invoke-WebRequest -Uri $Url -Method Post -Body $Utf8.GetBytes($body) -ContentType "application/json; charset=utf-8" `
         -Headers @{ "X-SIRO-Key" = $clave } -TimeoutSec 20 -UseBasicParsing
    if ($r.StatusCode -ne 200) { throw ("Azure respondio " + $r.StatusCode) }
}

function Procesar-Archivo([string]$nombre, [string]$clave, $est, [bool]$todo) {
    $ruta = Join-Path $Carpeta $nombre
    if (-not (Test-Path $ruta)) { return 0 }
    $obj = $Ser.DeserializeObject([System.IO.File]::ReadAllText($ruta))
    $cambiadas = @{}
    foreach ($k in $obj["secciones"].Keys) {
        $h = Hash-Texto ([string]$obj["secciones"][$k])
        if ($todo -or $est.hashes[$k] -ne $h) { $cambiadas[$k] = [string]$obj["secciones"][$k] }
    }
    [string[]]$nuevas = @()
    $maxTs = $est.hist_ultimo
    if ($obj.ContainsKey("historial")) {
        foreach ($l in $obj["historial"]) {
            $ts = ([string]$l).Substring(0, 19)
            if ($todo -or $est.hist_ultimo -eq "" -or $ts -ge $est.hist_ultimo) { $nuevas += ([string]$l) }
            if ($ts -gt $maxTs) { $maxTs = $ts }
        }
    }
    if ($cambiadas.Count -eq 0 -and $nuevas.Count -eq 0) { return 0 }
    # Lotes de historial para no superar el limite de Azure; la primera peticion lleva las secciones
    $lote = 1500; $i = 0; $primero = $true
    do {
        [string[]]$parte = @()
        if ($nuevas.Count -gt 0) {
            $fin = [Math]::Min($i + $lote, $nuevas.Count) - 1
            $parte = [string[]]@($nuevas[$i..$fin])
        }
        if ($primero) { $sec = $cambiadas } else { $sec = @{} }
        Enviar $clave $sec $parte
        $primero = $false
        $i += $lote
    } while ($i -lt $nuevas.Count)
    foreach ($k in $cambiadas.Keys) { $est.hashes[$k] = Hash-Texto $cambiadas[$k] }
    if ($maxTs -gt $est.hist_ultimo) { $est.hist_ultimo = $maxTs }
    return ($cambiadas.Count + $nuevas.Count)
}

if (-not $Url) { Write-Host "Falta la direccion de Azure. Guardela en $DirEstado\url.txt o use -Url." -ForegroundColor Red; exit 1 }
if (-not (Test-Path $ArchivoClave)) { Write-Host "Falta la clave de ingesta en $ArchivoClave" -ForegroundColor Red; exit 1 }
$Clave = ([System.IO.File]::ReadAllText($ArchivoClave)).Trim()
if ($Clave.Length -lt 24) { Write-Host "La clave de ingesta es demasiado corta (minimo 24 caracteres)." -ForegroundColor Red; exit 1 }

Log "Subidor iniciado. Carpeta: $Carpeta  Destino: $Url"
$fallos = 0
$ultFallo = [datetime]::MinValue
while ($true) {
    try {
        $est = Leer-Estado
        $todo = $false
        if ($est.total -eq "" -or ((Get-Date) - [datetime]::ParseExact($est.total, "yyyy-MM-dd HH:mm:ss", $null)).TotalMinutes -ge $ReenvioTotalMin) { $todo = $true }
        $n = (Procesar-Archivo "lento.json" $Clave $est $todo) + (Procesar-Archivo "rapido.json" $Clave $est $todo)
        if ($todo) { $est.total = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss") }
        Guardar-Estado $est
        if ($fallos -gt 0) { Log ("Conexion con Azure recuperada tras $fallos intentos fallidos."); $fallos = 0 }
    } catch {
        $fallos++
        if (((Get-Date) - $ultFallo).TotalSeconds -ge 60 -or $fallos -eq 1) {
            Log ("No se pudo enviar (intento $fallos): " + $_.Exception.Message)
            $ultFallo = Get-Date
        }
    }
    if ($Una) { break }
    Start-Sleep -Seconds $Cada
}
