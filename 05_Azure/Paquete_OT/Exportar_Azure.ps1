<#
  SIRO Moviles - Exportador de datos para Azure (se ejecuta en el PC de la red OT, junto al programa lector)

  Que hace
    - Consulta SOLO la API local del programa lector (http://localhost:8080/api/...). No se conecta a ningun rele.
    - (Opcional, sin -SinRapido) cada 60 s deja rapido.json con el estado de interruptores. Con OneDrive de por medio se usa -SinRapido.
    - Deja lento.json (configuracion, maniobras, reconocimientos, estados y lecturas de las ultimas 3 h), reescrito solo si hay cambios o cada 5 min.
    - Escribe los archivos en la carpeta compartida de Horizon (carpeta de OneDrive del PC del trabajo, vista como la unidad Z: de la sesion: Z:\OneDrive...\Salida) y una copia local en salida_azure\ (junto a datos\, no dentro).
    - Antes de escribir, reemplaza toda direccion IP por un codigo irreversible (HMAC con una clave local que no sale de este PC)
      y vacia las columnas internas de la BD que el dashboard no usa.
  Es solo salida: no recibe nada ni escribe hacia los reles.

  Uso:   powershell -NoProfile -ExecutionPolicy Bypass -File Exportar_Azure.ps1
  Opciones: -Destino "Z:\OneDrive...\Salida"  -Url http://localhost:8080  -Cada 60  -Horas 3  -Una (una sola pasada)
#>
param(
    [string]$Url     = "http://localhost:8080",
    [string]$Destino = "Z:\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion\Salida",
    [int]$Cada       = 60,
    [int]$CadaLento  = 60,
    [int]$Horas      = 3,
    [int]$RefrescoLentoMin = 5,
    [switch]$SinRapido,
    [switch]$Una
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Web.Extensions
$Ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$Ser.MaxJsonLength = 50000000
$Utf8 = New-Object System.Text.UTF8Encoding($false)

$Dir = $PSScriptRoot
if (-not (Test-Path (Join-Path $Dir "datos"))) { $Dir = Split-Path -Parent $PSScriptRoot }
$DirSalida = Join-Path $Dir "salida_azure"   # fuera de datos\: la clave local (salt.txt) no debe copiarse con los datos
if (-not (Test-Path $DirSalida)) { [void](New-Item -ItemType Directory -Path $DirSalida) }

# Clave local para codificar las IP: se crea una vez y no se envia a ninguna parte
$RutaSalt = Join-Path $DirSalida "salt.txt"
if (-not (Test-Path $RutaSalt)) {
    $b = New-Object byte[] 32
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $rng.GetBytes($b)
    [System.IO.File]::WriteAllText($RutaSalt, (($b | ForEach-Object { $_.ToString("x2") }) -join ""), [System.Text.Encoding]::ASCII)
}
$Salt = [System.Text.Encoding]::ASCII.GetBytes(([System.IO.File]::ReadAllText($RutaSalt)).Trim())
$Hmac = New-Object System.Security.Cryptography.HMACSHA256 (, $Salt)
$ReIp = New-Object System.Text.RegularExpressions.Regex '\b(?:\d{1,3}\.){3}\d{1,3}\b'
$Cache = @{}

function Codigo-Ip([string]$ip) {
    if (-not $Cache.ContainsKey($ip)) {
        $h = $Hmac.ComputeHash([System.Text.Encoding]::ASCII.GetBytes($ip))
        $Cache[$ip] = "r-" + (($h[0..3] | ForEach-Object { $_.ToString("x2") }) -join "")
    }
    return $Cache[$ip]
}
function Sin-Ip([string]$txt) {
    return $ReIp.Replace($txt, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) Codigo-Ip $m.Value })
}

function Obtener([string]$ruta) {
    $req = [System.Net.HttpWebRequest]::Create($Url.TrimEnd("/") + $ruta)
    $req.Timeout = 8000; $req.ReadWriteTimeout = 8000; $req.Method = "GET"
    $resp = $req.GetResponse()
    try {
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        return $sr.ReadToEnd()
    } finally { $resp.Close() }
}

function Escribir-Archivo([string]$nombre, [string]$json) {
    # Copia local (siempre) y carpeta compartida de Horizon (si aparece). Se escribe en .tmp y se renombra: nunca queda a medias.
    foreach ($carpeta in @($DirSalida, $Destino)) {
        try {
            if (-not (Test-Path $carpeta)) {
                if ($carpeta -eq $Destino) { $script:AvisoDestino = "La carpeta de destino no esta disponible: $Destino" }
                continue
            }
            $tmp = Join-Path $carpeta ($nombre + ".tmp")
            [System.IO.File]::WriteAllText($tmp, $json, $Utf8)
            Move-Item -Path $tmp -Destination (Join-Path $carpeta $nombre) -Force
            if ($carpeta -eq $Destino) { $script:DestinoEscrito = $true }
        } catch {
            if ($carpeta -eq $Destino) { $script:AvisoDestino = "No se pudo escribir en $Destino : " + $_.Exception.Message }
        }
    }
}

$Vaciar = @("descripcion", "fuente", "unit", "ci_52a", "polaridad_52a", "ci_52b", "polaridad_52b")
function Preparar-Bd([string]$txt) {
    $txt = $txt.TrimStart([char]0xFEFF)
    $filas = @($txt | ConvertFrom-Csv -Delimiter ";")
    foreach ($f in $filas) { foreach ($c in $Vaciar) { if ($f.PSObject.Properties[$c]) { $f.$c = "" } } }
    return (Sin-Ip (($filas | ConvertTo-Csv -Delimiter ";" -NoTypeInformation) -join "`n"))
}

function Hacer-Rapido {
    $sec = @{ estados = (Sin-Ip (Obtener "/api/estados")); estado = (Obtener "/api/estado") }
    $json = $Ser.Serialize(@{ v = 1; creado = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss"); secciones = $sec })
    Escribir-Archivo "rapido.json" $json
}

function Hash-Texto([string]$t) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    return (($sha.ComputeHash($Utf8.GetBytes($t)) | ForEach-Object { $_.ToString("x2") }) -join "")
}

function Hacer-Lento {
    $sec = @{
        bd      = [string](Preparar-Bd (Obtener "/api/bd"))
        eventos = [string](Sin-Ip (Obtener "/api/eventos"))
        acks    = [string](Sin-Ip (Obtener "/api/reconocimientos"))
    }
    $ahora = Get-Date
    $q = "/api/historial?desde=" + [uri]::EscapeDataString($ahora.AddHours(-$Horas).ToString("yyyy-MM-dd HH:mm")) + "&hasta=" + [uri]::EscapeDataString($ahora.ToString("yyyy-MM-dd HH:mm"))
    [string[]]$lineas = @((Sin-Ip (Obtener $q)) -split "`r?`n" | Select-Object -Skip 1 | Where-Object { $_.Length -ge 19 } | ForEach-Object { [string]$_ })
    # Con OneDrive de por medio: no reescribir lento.json si no cambio nada (salvo un reenvio cada 5 min, con estados frescos)
    $huella = Hash-Texto ($Ser.Serialize(@{ s = $sec; h = $lineas }))
    if ($huella -eq $script:HuellaLento -and ((Get-Date) - $script:UltEscrituraLento).TotalMinutes -lt $RefrescoLentoMin) { return -1 }
    $script:HuellaLento = $huella
    $script:UltEscrituraLento = Get-Date
    # lento.json lleva tambien una instantanea de los estados: si rapido.json tarda o no llega, el dashboard sigue coherente.
    # La API ignora un estado mas viejo que el que ya tiene, asi que el orden de llegada no importa.
    $secEnvio = @{ bd = $sec.bd; eventos = $sec.eventos; acks = $sec.acks; estados = [string](Sin-Ip (Obtener "/api/estados")); estado = [string](Obtener "/api/estado") }
    $json = $Ser.Serialize(@{ v = 1; creado = $ahora.ToString("yyyy-MM-dd HH:mm:ss"); secciones = $secEnvio; historial = $lineas })
    Escribir-Archivo "lento.json" $json
    return $lineas.Count
}

Write-Host "SIRO Moviles - Exportador para Azure v1.3 (17-10-2026) - solo lectura de la API local"
Write-Host "  Lector:  $Url"
Write-Host "  Destino: $Destino  (copia local: $DirSalida)"
$proxLento = Get-Date
$script:HuellaLento = ""
$script:UltEstadoDestino = $null
$script:UltEscrituraLento = [datetime]::MinValue
$ultAviso = [datetime]::MinValue
while ($true) {
    try {
        $script:AvisoDestino = $null
        # Con -SinRapido solo existe lento.json (lleva tambien los estados) y se reescribe cada $RefrescoLentoMin min: OneDrive no alcanza
        # a sincronizar un archivo que cambia cada minuto.
        if (-not $SinRapido) { Hacer-Rapido }
        if ((Get-Date) -ge $proxLento) {
            $n = Hacer-Lento
            $proxLento = (Get-Date).AddSeconds($CadaLento)
            if ($n -ge 0) { Write-Host ("  {0}  lento.json actualizado ({1} lecturas)" -f (Get-Date).ToString("HH:mm:ss"), $n) }
        }
        if ($script:AvisoDestino) { $script:DestinoEscrito = $false }
        # Confirmar en pantalla cuando los archivos empiezan (o dejan) de llegar a la carpeta de OneDrive
        if ($script:UltEstadoDestino -ne $script:DestinoEscrito) {
            if ($script:DestinoEscrito) { Write-Host ("  {0}  Destino OK: los archivos se estan escribiendo en la carpeta de OneDrive" -f (Get-Date).ToString("HH:mm:ss")) -ForegroundColor Green }
            $script:UltEstadoDestino = $script:DestinoEscrito
        }
        if ($script:AvisoDestino -and ((Get-Date) - $ultAviso).TotalSeconds -ge 60) {
            Write-Host ("  Aviso: " + $script:AvisoDestino) -ForegroundColor Yellow
            $ultAviso = Get-Date
        }
    } catch {
        if (((Get-Date) - $ultAviso).TotalSeconds -ge 60) {
            Write-Host ("  Aviso: el programa lector no responde en $Url : " + $_.Exception.Message) -ForegroundColor Yellow
            $ultAviso = Get-Date
        }
    }
    if ($Una) { break }
    Start-Sleep -Seconds $Cada
}
