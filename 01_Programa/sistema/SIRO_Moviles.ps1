<#
.SYNOPSIS
    SIRO Moviles: lector de reles y servidor del dashboard de las subestaciones moviles.

.DESCRIPTION
    Consulta por Modbus TCP (solo lectura, funcion 04) los reles de las moviles marcadas como "activo"
    en config\BD_Moviles.csv, usando el mapa de registros de cada modelo (config\Mapas_Modelos.csv).

      - Lectura completa cada -Cada minutos: tensiones, corrientes, potencias y estado del interruptor 52.
        Se guarda en datos\lecturas_moviles_AAAA-MM.csv (un archivo por mes).
      - Estado de los interruptores cada -CadaEstados segundos. Cada cambio queda en datos\eventos_moviles.csv.
      - Un cambio de estado de un 52 solo se registra si se confirma en 2 consultas seguidas y, tras perder y recuperar la comunicacion,
        pasados 60 s (evita aperturas falsas cuando un rele se apaga o reinicia).
      - Reconocimiento de alarmas por operador, en datos\reconocimientos_moviles.csv.
      - Dashboard en http://localhost:<PuertoWeb>, accesible solo desde este equipo.
      - Lectura manual (boton "Actualizar lecturas"): POST /api/leer adelanta la lectura completa; sigue siendo solo lectura.

    El programa nunca escribe en los reles.

.PARAMETER Cada
    Minutos entre lecturas completas (graficos e historial).

.PARAMETER CadaEstados
    Segundos entre consultas del estado de los interruptores.

.PARAMETER PuertoWeb
    Puerto local del dashboard.

.PARAMETER Diagnostico
    No abre el dashboard: lee una vez cada rele y muestra entradas de contacto, estado del 52 y mediciones.
    El resultado tambien se guarda en datos\diagnosticos\.

.PARAMETER Movil
    Con -Diagnostico, limita la revision a una movil (por ejemplo "SEM 5").

.EXAMPLE
    .\SIRO_Moviles.ps1 -Cada 15 -CadaEstados 30

.EXAMPLE
    .\SIRO_Moviles.ps1 -Diagnostico -Movil "SEM 5"

.NOTES
    Requiere PowerShell 5.1 (incluido en Windows). No necesita Python ni acceso a internet.
    Estructura de carpetas, formato de la BD y mapas: ver 02_Documentacion\Guia_Tecnica_SIRO_Moviles.md.
    Este archivo se mantiene en ASCII con fin de linea CRLF (PowerShell 5.1 lo exige sin BOM).
#>

param(
    [double]$Cada        = 15,                     # minutos entre lecturas completas (graficos y CSV)
    [int]   $CadaEstados = 30,                     # segundos entre consultas del estado de los interruptores (v7.2: antes 10)
    [int]   $PuertoWeb   = 8080,
    [string]$Csv         = "lecturas_moviles.csv",
    [string]$Bd          = "BD_Moviles.csv",
    [switch]$Diagnostico,
    [string]$Movil       = ""
)

$Version    = "7.4"

# ---------------------------------------------------------------- rutas
$Dir        = $PSScriptRoot                   # carpeta del programa (config, web, datos)
if (-not (Test-Path (Join-Path $Dir "config"))) { $Dir = Split-Path -Parent $PSScriptRoot }   # el script puede estar en .\sistema
$DirConfig  = Join-Path $Dir "config"          # BD_Moviles.csv y Mapas_Modelos.csv
$DirWeb     = Join-Path $Dir "web"             # index.html, styles.css, app.js
$DirDatos   = Join-Path $Dir "datos"           # historial, maniobras y reconocimientos
$RutaBd     = Join-Path $DirConfig $Bd
$RutaMapas  = Join-Path $DirConfig "Mapas_Modelos.csv"
$RutaCsv    = Join-Path $DirDatos $Csv         # archivo historico sin mes (solo lectura)
$BaseCsv    = [System.IO.Path]::GetFileNameWithoutExtension($Csv)
$RutaEv     = Join-Path $DirDatos "eventos_moviles.csv"
$RutaAck    = Join-Path $DirDatos "reconocimientos_moviles.csv"
$RutaIni    = Join-Path $DirDatos "inicios_lector.csv"   # inicios del lector y cambios detectados al iniciar (v7.4)
function Ruta-Csv-Mes([datetime]$f) { return (Join-Path $DirDatos ("{0}_{1}.csv" -f $BaseCsv, $f.ToString("yyyy-MM"))) }
if (-not (Test-Path $DirDatos)) { [void](New-Item -ItemType Directory -Path $DirDatos) }

# ---------------------------------------------------------------- parametros de comunicacion
$PuertoMb   = 502
$TimeoutLectura = 3000        # ms, lectura completa
$TimeoutEstado  = 1000        # ms, consulta rapida de estados
$ReintentoIp    = 60          # s: una IP que no responde en la consulta rapida se reintenta cada este tiempo
$Funcion    = 4           # Modbus 04: leer registros de entrada (solo lectura)
$Umbral     = 0.80        # fraccion del nominal desde la cual una barra se considera energizada
$ConfirmaLecturas      = 2    # un cambio de estado del 52 se registra solo si se observa en este numero de consultas seguidas
$ConfirmaTrasRecuperar = 60   # s: tras recuperar la comunicacion con un rele no se registran cambios hasta pasado este tiempo
                              # (un rele que arranca o se reinicia puede informar entradas de contacto en Off y simular una apertura)
$Inv        = [System.Globalization.CultureInfo]::InvariantCulture

$Claves   = @("contact_input","ia","ib","ic","ig","in","i_prom","vab","vbc","vca","v_prom_ll","p_kw","q_kvar","s_kva","fp")
$ClavesV  = @("vab","vbc","vca","v_prom_ll")
$ClavesI  = @("ia","ib","ic","ig","in","i_prom","p_kw","q_kvar","s_kva","fp","mult")   # mult: multiplicador de potencia del 750/760 (no se guarda)
$Columnas = @("fecha_hora","movil","interruptor","nivel","modelo","ip","comunicacion","estado_52","energizada","v_prom_kv") + $Claves

# Mapa de la serie 8 (845/850) de respaldo: se usa solo si falta config\Mapas_Modelos.csv.
$MapaS8Respaldo = @(
    @{K="contact_input"; A=699;  P=0; N=2; E=1;     T="u32"},
    @{K="ia";            A=4419; P=0; N=2; E=0.001; T="s32"},
    @{K="ib";            A=4421; P=0; N=2; E=0.001; T="s32"},
    @{K="ic";            A=4423; P=0; N=2; E=0.001; T="s32"},
    @{K="ig";            A=4425; P=0; N=2; E=0.001; T="s32"},
    @{K="in";            A=4427; P=0; N=2; E=0.001; T="s32"},
    @{K="i_prom";        A=4444; P=0; N=2; E=0.001; T="s32"},
    @{K="vab";           A=4651; P=0; N=2; E=0.01;  T="s32"},
    @{K="vbc";           A=4653; P=0; N=2; E=0.01;  T="s32"},
    @{K="vca";           A=4655; P=0; N=2; E=0.01;  T="s32"},
    @{K="v_prom_ll";     A=4669; P=0; N=2; E=0.01;  T="s32"},
    @{K="p_kw";          A=5689; P=0; N=2; E=0.1;   T="s32"},
    @{K="q_kvar";        A=5691; P=0; N=2; E=0.1;   T="s32"},
    @{K="s_kva";         A=5693; P=0; N=2; E=0.1;   T="s32"},
    @{K="fp";            A=5713; P=0; N=1; E=0.01;  T="s16"}
)

# ---------------------------------------------------------------- utilidades
function Leer-TextoArchivo([string]$ruta) {
    $fs = New-Object System.IO.FileStream($ruta, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try { $b = New-Object byte[] $fs.Length; [void]$fs.Read($b, 0, $b.Length) } finally { $fs.Close() }
    if ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) {
        return [System.Text.Encoding]::UTF8.GetString($b, 3, $b.Length - 3)
    }
    try { return (New-Object System.Text.UTF8Encoding($false, $true)).GetString($b) }
    catch { return [System.Text.Encoding]::GetEncoding(1252).GetString($b) }   # Excel en espanol suele guardar en ANSI
}

function Leer-Csv([string]$ruta) {
    $texto = Leer-TextoArchivo $ruta
    $sep = ";"
    $primera = ($texto -split "`r?`n")[0]
    if ($primera -notmatch ";" -and $primera -match ",") { $sep = "," }
    return @($texto | ConvertFrom-Csv -Delimiter $sep)
}

function Cargar-Bd {
    if (-not (Test-Path $RutaBd)) { throw "No se encuentra $RutaBd" }
    return @(Leer-Csv $RutaBd | Where-Object { $_.movil })
}

function T($x) { if ($null -eq $x) { return "" }; return ("" + $x).Trim() }

function A-Numero($txt, [double]$defecto) {
    $t = (T $txt).Replace(",", ".")
    if ($t -eq "") { return $defecto }
    $v = 0.0
    if ([double]::TryParse($t, [System.Globalization.NumberStyles]::Float, $Inv, [ref]$v)) { return $v }
    return $defecto
}

function Num($v) { return ([double]$v).ToString("0.###", $Inv) }

# ---------------------------------------------------------------- mapas por modelo
function Cargar-Mapas {
    $m = @{}
    if (Test-Path $RutaMapas) {
        foreach ($r in (Leer-Csv $RutaMapas)) {
            $mapa = T $r.mapa; $k = T $r.clave
            if ($mapa -eq "" -or $k -eq "" -or (T $r.direccion_hex) -eq "") { continue }
            if (-not $m.ContainsKey($mapa)) { $m[$mapa] = New-Object System.Collections.ArrayList }
            $paso = 0; if ((T $r.paso_fuente_hex) -ne "") { $paso = [Convert]::ToInt32((T $r.paso_fuente_hex), 16) }
            [void]$m[$mapa].Add(@{
                K = $k
                A = [Convert]::ToInt32((T $r.direccion_hex), 16)
                P = $paso
                N = [int](A-Numero $r.n 2)
                E = A-Numero $r.escala 1
                T = (T $r.tipo).ToLower()
            })
        }
    }
    if (-not $m.ContainsKey("S8")) { $m["S8"] = $MapaS8Respaldo }
    return $m
}

# Senales a leer para una fila de la BD: lista de @{K;A;N;E;T}
function Senales-De($fila, $mapas) {
    $mapa = T $fila.mapa
    if ($mapa -eq "") {
        $mod = T $fila.modelo
        if ($mod -eq "845" -or $mod -eq "850") { $mapa = "S8" }
    }
    if ($mapa -eq "" -or -not $mapas.ContainsKey($mapa)) { return $null }
    $fuente = [int](A-Numero $fila.fuente 1); if ($fuente -lt 1) { $fuente = 1 }
    $ci = [int](A-Numero $fila.ci_52a 1); if ($ci -lt 1) { $ci = 1 }
    $med = (T $fila.medicion).ToUpper(); if ($med -eq "") { $med = "VI" }
    $lista = @()
    foreach ($s in $mapas[$mapa]) {
        if ($ClavesV -contains $s.K -and $med -notmatch "V") { continue }
        if ($ClavesI -contains $s.K -and $med -notmatch "I") { continue }
        if ($s.K -eq "contact_input") {
            if ($s.T -eq "u16") { $a = $s.A + ($ci - 1) } else { $a = $s.A }   # UR: un registro por entrada; S8: campo de bits
        } else {
            $a = $s.A + $s.P * ($fuente - 1)
        }
        $lista += @{K=$s.K; A=$a; N=$s.N; E=$s.E; T=$s.T}
    }
    # Segunda entrada (52b), solo para contrastar la coherencia con el 52a
    $cib = [int](A-Numero $fila.ci_52b 0)
    if ($cib -ge 1) {
        foreach ($s in $mapas[$mapa]) {
            if ($s.K -eq "contact_input") {
                if ($s.T -eq "u16") { $ab = $s.A + ($cib - 1) } else { $ab = $s.A }
                $lista += @{K="contact_input_b"; A=$ab; N=$s.N; E=$s.E; T=$s.T}
            }
        }
    }
    # Entrada de selector (columna opcional ci_selector): el 52 se informa CERRADO solo si ademas esta entrada esta en On.
    # Caso STMG: J08 y J09 son dos interruptores con un mismo 850; el contacto "52-J9" (CI2) indica que el interruptor
    # escogido esta cerrado y el selector (CI13 = posicion 1 = J08, CI14 = posicion 2 = J09) indica cual es.
    $cis = [int](A-Numero $fila.ci_selector 0)
    if ($cis -ge 1) {
        foreach ($s in $mapas[$mapa]) {
            if ($s.K -eq "contact_input") {
                if ($s.T -eq "u16") { $asel = $s.A + ($cis - 1) } else { $asel = $s.A }
                $lista += @{K="contact_input_sel"; A=$asel; N=$s.N; E=$s.E; T=$s.T}
            }
        }
    }
    return ,$lista
}

# ---------------------------------------------------------------- Modbus
function Leer-Exacto($stream, [int]$n) {
    $buf = New-Object byte[] $n; $off = 0
    while ($off -lt $n) {
        $r = $stream.Read($buf, $off, $n - $off)
        if ($r -le 0) { throw "conexion cerrada por el equipo" }
        $off += $r
    }
    return ,$buf
}

function Abrir-Conexion([string]$ip, [int]$timeout) {
    $cli = New-Object System.Net.Sockets.TcpClient
    $iar = $cli.BeginConnect($ip, $PuertoMb, $null, $null)
    if (-not $iar.AsyncWaitHandle.WaitOne($timeout)) { $cli.Close(); throw "sin respuesta (tiempo agotado)" }
    try { $cli.EndConnect($iar) } catch { $cli.Close(); throw }
    $cli.ReceiveTimeout = $timeout; $cli.SendTimeout = $timeout
    return @{ Cli = $cli; St = $cli.GetStream(); Tid = 0; Cache = @{} }
}

function Cerrar-Conexion($c) { if ($c) { try { $c.Cli.Close() } catch {} } }

function Leer-Registros($con, [int]$unidad, [int]$inicio, [int]$cantidad) {
    # SEGURIDAD: este programa solo lee. Unica funcion Modbus permitida: 04 (lectura de registros). Nunca 05, 06, 15 ni 16 (escritura).
    if ($Funcion -ne 4) { throw "funcion Modbus no permitida: este programa es de solo lectura" }
    if ($inicio -lt 0 -or $inicio -gt 65535) { throw "direccion fuera de rango: $inicio" }
    $clave = "$unidad|$inicio|$cantidad"
    if ($con.Cache.ContainsKey($clave)) { return ,$con.Cache[$clave] }
    $con.Tid = ($con.Tid + 1) % 65536; $tid = $con.Tid
    [byte[]]$req = @(
        (($tid -shr 8) -band 0xFF), ($tid -band 0xFF), 0, 0, 0, 6, ($unidad -band 0xFF), $Funcion,
        (($inicio -shr 8) -band 0xFF), ($inicio -band 0xFF),
        (($cantidad -shr 8) -band 0xFF), ($cantidad -band 0xFF))
    $con.St.Write($req, 0, $req.Length)
    $cab = Leer-Exacto $con.St 7
    $largo = ([int]$cab[4] -shl 8) -bor [int]$cab[5]
    $cuerpo = Leer-Exacto $con.St ($largo - 1)
    if ($cuerpo[0] -band 0x80) { throw ("excepcion Modbus codigo {0} (dir 0x{1:X4})" -f $cuerpo[1], $inicio) }
    $nb = [int]$cuerpo[1]
    $regs = New-Object int[] ([int]($nb / 2))
    for ($i = 0; $i -lt $regs.Length; $i++) { $regs[$i] = ([int]$cuerpo[2 + 2*$i] -shl 8) -bor [int]$cuerpo[3 + 2*$i] }
    if ($regs.Length -lt $cantidad) { throw ("respuesta incompleta (dir 0x{0:X4})" -f $inicio) }
    $con.Cache[$clave] = $regs
    return ,$regs
}

function Decodificar($regs, [int]$off, [int]$n, [string]$tipo) {
    switch ($tipo) {
        "f32" {
            $hi = $regs[$off]; $lo = $regs[$off + 1]
            [byte[]]$b = @(($lo -band 0xFF), (($lo -shr 8) -band 0xFF), ($hi -band 0xFF), (($hi -shr 8) -band 0xFF))
            $f = [double][BitConverter]::ToSingle($b, 0)
            if ([double]::IsNaN($f) -or [double]::IsInfinity($f)) { return 0.0 }
            return $f
        }
        "u16" { return [int64]$regs[$off] }
        "s16" { [int64]$v = $regs[$off]; if ($v -ge 32768) { $v -= 65536 }; return $v }
        "u32" { return [int64]$regs[$off] * 65536 + [int64]$regs[$off + 1] }
        default {   # s32 (y n=1 tratado como s16)
            if ($n -eq 1) { [int64]$v = $regs[$off]; if ($v -ge 32768) { $v -= 65536 }; return $v }
            [int64]$v = [int64]$regs[$off] * 65536 + [int64]$regs[$off + 1]
            if ($v -ge 2147483648) { $v -= 4294967296 }
            return $v
        }
    }
}

# Lee una lista de senales agrupando direcciones cercanas en bloques (igual que la version en servicio)
function Leer-Senales($con, [int]$unidad, $senales) {
    $bloques = New-Object System.Collections.ArrayList
    $grupo = New-Object System.Collections.ArrayList
    foreach ($s in ($senales | Sort-Object { $_.A })) {
        if ($grupo.Count -gt 0 -and ($s.A + $s.N - $grupo[0].A) -gt 60) {
            [void]$bloques.Add($grupo.ToArray()); $grupo = New-Object System.Collections.ArrayList
        }
        [void]$grupo.Add($s)
    }
    if ($grupo.Count -gt 0) { [void]$bloques.Add($grupo.ToArray()) }
    $val = @{}
    foreach ($g in $bloques) {
        $ini = $g[0].A; $fin = 0
        foreach ($s in $g) { if (($s.A + $s.N) -gt $fin) { $fin = $s.A + $s.N } }
        $regs = Leer-Registros $con $unidad $ini ($fin - $ini)
        foreach ($s in $g) {
            $crudo = Decodificar $regs ($s.A - $ini) $s.N $s.T
            if ($s.K -like "contact_input*") { $val[$s.K] = $crudo } else { $val[$s.K] = $crudo * $s.E }
        }
    }
    # 750/760 (formato F86): P, Q y S vienen en kW, kvar y kVA divididos por el multiplicador auto-rango (registro 0x0316)
    if ($val.ContainsKey("mult")) {
        $m = [double]$val["mult"]
        if ($m -ge 1 -and $m -le 100) { foreach ($k in @("p_kw","q_kvar","s_kva")) { if ($val.ContainsKey($k)) { $val[$k] = [double]$val[$k] * $m } } }
        else { foreach ($k in @("p_kw","q_kvar","s_kva")) { [void]$val.Remove($k) } }   # multiplicador fuera de rango: no se informa potencia
    }
    return $val
}

# Estado del 52 segun la entrada de contacto y su polaridad
function Ci-On($sc, $crudo, [int]$ci) {
    if ($sc.T -eq "u16") { return ([int64]$crudo -ne 0) }                                   # UR/S7: un registro por entrada, 1 = On
    return (((([int64]$crudo) -shr ($ci - 1)) -band 1) -eq 1)                               # S8/745: bit (ci-1) del campo
}

# Estado del 52. $v = valores leidos (contact_input y, si corresponde, contact_input_sel). Con -SinSelector se ignora
# el selector (sirve para contrastar el contacto del interruptor con su 52b).
function Estado-52($fila, $senales, $v, [switch]$SinSelector) {
    $ci = [int](A-Numero $fila.ci_52a 1); if ($ci -lt 1) { $ci = 1 }
    $sc = @($senales | Where-Object { $_.K -eq "contact_input" })[0]
    $on = Ci-On $sc $v["contact_input"] $ci
    $pol = (T $fila.polaridad_52a).ToLower()
    if ($pol -eq "off") { $cerrado = -not $on } else { $cerrado = $on }
    $cis = [int](A-Numero $fila.ci_selector 0)
    if ($cerrado -and $cis -ge 1 -and -not $SinSelector) {
        $cerrado = $v.ContainsKey("contact_input_sel") -and (Ci-On $sc $v["contact_input_sel"] $cis)
    }
    if ($cerrado) { return "CERRADO" } else { return "ABIERTO" }
}

# Coherencia entre el 52a y el 52b (solo si la BD declara ci_52b). Devuelve "OK", "DISCREPANCIA" o "" (sin 52b).
function Coherencia-52($fila, $senales, $v) {
    $cib = [int](A-Numero $fila.ci_52b 0)
    if ($cib -lt 1 -or -not $v.ContainsKey("contact_input_b")) { return "" }
    $sc = @($senales | Where-Object { $_.K -eq "contact_input" })[0]
    $onb = Ci-On $sc $v["contact_input_b"] $cib
    $polb = (T $fila.polaridad_52b).ToLower()
    if ($polb -eq "off") { $cerradoB = -not $onb } else { $cerradoB = $onb }
    $cerradoA = ((Estado-52 $fila $senales $v -SinSelector) -eq "CERRADO")
    if ($cerradoA -eq $cerradoB) { return "OK" } else { return "DISCREPANCIA" }
}

function Mensaje-Error($err) {
    $msg = $err.Exception.Message
    if ($err.Exception.InnerException) { $msg = $err.Exception.InnerException.Message }
    return ($msg -replace "[;\r\n]", " ").Trim()
}

# ---------------------------------------------------------------- estados de interruptores
$script:Estados = @{}        # "movil|interruptor" -> @{estado; desde; cambio; consulta; com}
$script:UltimoEvento = @{}   # "movil|interruptor" -> ultimo evento registrado (para recuperar al reiniciar)
$script:ColEv = "fecha_hora;movil;interruptor;de;a"
$script:FallaIp = @{}        # ip -> hora del proximo reintento en la consulta rapida
$script:Coherencia = @{}     # "movil|interruptor" -> OK / DISCREPANCIA / "" (52a vs 52b)
$script:ColAck = "fecha_hora;movil;interruptor;desde;operador"
$script:Acks = @{}           # "movil|interruptor|desde" -> alarma ya reconocida por un operador
$script:Pend = @{}           # "movil|interruptor" -> cambio observado aun sin confirmar (estado, veces, primera hora)
$script:SinComDesde = @{}    # "movil|interruptor" -> hora en que se perdio la comunicacion
$script:Confirma = @{}       # "movil|interruptor" -> hora hasta la cual no se aceptan cambios (recuperacion de comunicacion)
# v7.4: el sistema se apaga entre turnos (7x7). Un interruptor que cambio mientras estaba apagado se registra con la hora
# en que el lector lo vuelve a ver, no con la hora real. Esos cambios se anotan en inicios_lector.csv (CAMBIO_AL_INICIAR)
# junto con cada inicio (INICIO, con la ultima lectura anterior) para que la web los marque como hora aproximada.
$script:ColIni = "fecha_hora;tipo;movil;interruptor;detalle"
$script:AlIniciar = @{}      # "movil|interruptor" -> su primer estado en esta ejecucion difiere del ultimo evento registrado
$script:SinDatosDesde = ""   # ultima lectura completa anterior a este inicio

if (-not $Diagnostico -and (Test-Path $RutaEv)) {
    foreach ($l in @(Get-Content -Path $RutaEv -Encoding UTF8 | Select-Object -Skip 1)) {
        $c = $l -split ";"
        if ($c.Count -ge 5) { $script:UltimoEvento["$($c[1])|$($c[2])"] = @{ a = $c[4]; t = $c[0] } }
    }
}
if (-not $Diagnostico -and (Test-Path $RutaAck)) {
    foreach ($l in @(Get-Content -Path $RutaAck -Encoding UTF8 | Select-Object -Skip 1)) {
        $c = $l -split ";"
        if ($c.Count -ge 5) { $script:Acks["$($c[1])|$($c[2])|$($c[3])"] = @{ t = $c[0]; por = $c[4] } }
    }
}

# Agrega una linea a un CSV (lo crea con su encabezado). Reintenta si otro programa lo tiene abierto (por ejemplo Excel).
function Agregar-Linea([string]$ruta, [string]$cabecera, [string]$linea) {
    for ($i = 0; $i -lt 5; $i++) {
        try {
            if (-not (Test-Path $ruta)) { Add-Content -Path $ruta -Value $cabecera -Encoding UTF8 -ErrorAction Stop }
            Add-Content -Path $ruta -Value $linea -Encoding UTF8 -ErrorAction Stop
            return $true
        } catch { Start-Sleep -Milliseconds 500 }
    }
    return $false
}

function Registrar-Evento($movil, $int, $de, $a, $ahora) {
    $t = $ahora.ToString("yyyy-MM-dd HH:mm:ss")
    [void](Agregar-Linea $RutaEv $script:ColEv "$t;$movil;$int;$de;$a")
    $script:UltimoEvento["$movil|$int"] = @{ a = $a; t = $t }
    $color = "Green"; if ($a -eq "ABIERTO") { $color = "Red" }
    Write-Host ("  >> {0}  {1} {2}: {3} -> {4}" -f $ahora.ToString("HH:mm:ss"), $movil, $int, $de, $a) -ForegroundColor $color
}

function Actualizar-Estado($movil, $int, $nuevo, $ahora) {
    $k = "$movil|$int"
    $ts = $ahora.ToString("yyyy-MM-dd HH:mm:ss")
    # Comunicacion recuperada: durante $ConfirmaTrasRecuperar s no se acepta ningun cambio de estado
    if ($script:SinComDesde.ContainsKey($k)) {
        $script:SinComDesde.Remove($k)
        $script:Confirma[$k] = $ahora.AddSeconds($ConfirmaTrasRecuperar)
    }
    if (-not $script:Estados.ContainsKey($k) -or (T $script:Estados[$k].estado) -eq "") {
        $ev = $script:UltimoEvento[$k]
        if ($ev -and $ev.a -eq $nuevo) {
            $script:Estados[$k] = @{ estado = $nuevo; desde = $ev.t; cambio = $true }
        } elseif ($ev) {
            # Al iniciar, el ultimo estado registrado es el de partida: si ahora es distinto, debe confirmarse como cualquier cambio
            $script:Estados[$k] = @{ estado = $ev.a; desde = $ev.t; cambio = $true }
            $script:AlIniciar[$k] = $true   # el cambio ocurrio con el lector detenido: su hora real es desconocida
        } else {
            $script:Estados[$k] = @{ estado = $nuevo; desde = $ts; cambio = $false }   # desde = primera observacion
        }
    }
    if ($script:Estados[$k].estado -eq $nuevo) {
        $script:Pend.Remove($k)
        $script:AlIniciar.Remove($k)
    } else {
        $p = $script:Pend[$k]
        if (-not $p -or $p.estado -ne $nuevo) { $p = @{ estado = $nuevo; n = 0; t = $ts }; $script:Pend[$k] = $p }
        $p.n = $p.n + 1
        $espera = $script:Confirma.ContainsKey($k) -and ($ahora -lt $script:Confirma[$k])
        if ($p.n -ge $ConfirmaLecturas -and -not $espera) {
            $hora = $ahora; try { $hora = [datetime]::ParseExact($p.t, "yyyy-MM-dd HH:mm:ss", $Inv) } catch {}
            Registrar-Evento $movil $int $script:Estados[$k].estado $nuevo $hora
            if ($script:AlIniciar.ContainsKey($k)) {
                [void](Agregar-Linea $RutaIni $script:ColIni ("{0};CAMBIO_AL_INICIAR;{1};{2};{3}" -f $hora.ToString("yyyy-MM-dd HH:mm:ss"), $movil, $int, $script:SinDatosDesde))
                $script:AlIniciar.Remove($k)
            }
            $script:Estados[$k] = @{ estado = $nuevo; desde = $p.t; cambio = $true }
            $script:Pend.Remove($k)
        }
    }
    $script:Estados[$k].consulta = $ts
    $script:Estados[$k].com = $true
}

function Marcar-SinCom($movil, $int) {
    $k = "$movil|$int"
    if (-not $script:Estados.ContainsKey($k)) { $script:Estados[$k] = @{ estado = ""; desde = ""; cambio = $false; consulta = "" } }
    $script:Estados[$k].com = $false
    if (-not $script:SinComDesde.ContainsKey($k)) { $script:SinComDesde[$k] = Get-Date }
    $script:Pend.Remove($k)
}

# Agrupa las filas activas por IP + unit (una conexion por equipo)
function Grupos-Por-Ip($filas) {
    $g = [ordered]@{}
    foreach ($r in $filas) {
        $k = (T $r.ip) + "|" + [int](A-Numero $r.unit 254)
        if (-not $g.Contains($k)) { $g[$k] = New-Object System.Collections.ArrayList }
        [void]$g[$k].Add($r)
    }
    return $g
}

function Filas-Activas($bd) {
    return @($bd | Where-Object { (T $_.estado).ToLower() -eq "activo" -and (T $_.ip) -ne "" })
}

function Sondear-Estados {
    try { $bd = Cargar-Bd } catch { return }
    $ahora = Get-Date
    $grupos = Grupos-Por-Ip (Filas-Activas $bd)
    foreach ($k in $grupos.Keys) {
        $filas = $grupos[$k]; $ip = T $filas[0].ip; $unidad = [int](A-Numero $filas[0].unit 254)
        if ($script:FallaIp.ContainsKey($ip) -and $ahora -lt $script:FallaIp[$ip]) { continue }
        $con = $null
        try {
            $con = Abrir-Conexion $ip $TimeoutEstado
            foreach ($r in $filas) {
                $sen = Senales-De $r $script:Mapas
                if ($null -eq $sen) { continue }
                $sc = @($sen | Where-Object { $_.K -like "contact_input*" })
                if ($sc.Count -eq 0) { continue }
                try {
                    $v = Leer-Senales $con $unidad $sc
                    Actualizar-Estado (T $r.movil) (T $r.interruptor) (Estado-52 $r $sen $v) (Get-Date)
                    $script:Coherencia[(T $r.movil) + "|" + (T $r.interruptor)] = Coherencia-52 $r $sen $v
                } catch { Marcar-SinCom (T $r.movil) (T $r.interruptor) }
            }
            $script:FallaIp.Remove($ip)
        } catch {
            foreach ($r in $filas) { Marcar-SinCom (T $r.movil) (T $r.interruptor) }
            $script:FallaIp[$ip] = (Get-Date).AddSeconds($ReintentoIp)
        } finally { Cerrar-Conexion $con }
        Atender-Pendientes
    }
}

# ---------------------------------------------------------------- lectura completa
$script:UltimaLectura = $null
$script:Leyendo = $false
$script:UltimoManual = [datetime]::MinValue

function Hacer-Lectura {
    $script:Leyendo = $true
    try { Hacer-Lectura-Interna } finally { $script:Leyendo = $false }
}

function Hacer-Lectura-Interna {
    try { $bd = Cargar-Bd } catch { Write-Host $_.Exception.Message -ForegroundColor Red; return }
    $script:Mapas = Cargar-Mapas
    $activos = Filas-Activas $bd
    $ahora = Get-Date
    Write-Host ""
    Write-Host ("Lectura {0}  ({1} interruptores activos)" -f $ahora.ToString("dd-MM-yyyy HH:mm:ss"), $activos.Count)
    $lineas = @()
    $grupos = Grupos-Por-Ip $activos
    foreach ($gk in $grupos.Keys) {
        $filas = $grupos[$gk]; $ip = T $filas[0].ip; $unidad = [int](A-Numero $filas[0].unit 254)
        $con = $null; $errCon = $null
        try { $con = Abrir-Conexion $ip $TimeoutLectura } catch { $errCon = Mensaje-Error $_ }
        foreach ($r in $filas) {
            $fila = [ordered]@{}
            foreach ($c in $Columnas) { $fila[$c] = "" }
            $fila.fecha_hora = $ahora.ToString("yyyy-MM-dd HH:mm:ss")
            $fila.movil = T $r.movil; $fila.interruptor = T $r.interruptor
            $fila.nivel = T $r.nivel; $fila.modelo = T $r.modelo; $fila.ip = $ip
            $kvRef = A-Numero $r.kv_ref 23
            try {
                if ($errCon) { throw $errCon }
                $sen = Senales-De $r $script:Mapas
                if ($null -eq $sen) { throw ("sin mapa Modbus para el modelo " + (T $r.modelo)) }
                $v = Leer-Senales $con $unidad $sen
                foreach ($par in @(@("i_prom", @("ia","ib","ic")), @("v_prom_ll", @("vab","vbc","vca")))) {
                    if (-not $v.ContainsKey($par[0]) -and $v.ContainsKey($par[1][0])) {
                        $v[$par[0]] = ($v[$par[1][0]] + $v[$par[1][1]] + $v[$par[1][2]]) / 3.0
                    }
                }
                $e52 = Estado-52 $r $sen $v
                $fila.comunicacion = "OK"; $fila.estado_52 = $e52
                Actualizar-Estado $fila.movil $fila.interruptor $e52 $ahora
                $script:Coherencia[$fila.movil + "|" + $fila.interruptor] = Coherencia-52 $r $sen $v
                $txtV = "      -   "
                if ($v.ContainsKey("v_prom_ll")) {
                    $kv = $v["v_prom_ll"] / 1000.0
                    if ($kv -ge $Umbral * $kvRef) { $fila.energizada = "ENERGIZADA" } else { $fila.energizada = "SIN TENSION" }
                    $fila.v_prom_kv = Num ([math]::Round($kv, 3))
                    $txtV = "{0,8:N2} kV" -f $kv
                }
                foreach ($k in $Claves) { if ($v.ContainsKey($k)) { $fila[$k] = Num ([math]::Round([double]$v[$k], 3)) } }
                $txtI = ""; if ($v.ContainsKey("i_prom")) { $txtI = "{0,8:N1} A" -f $v["i_prom"] }
                Write-Host ("  {0,-6} {1,-6} {2,-8} {3,-11} {4} {5}" -f $fila.movil, $fila.interruptor, $e52, $fila.energizada, $txtV, $txtI)
            } catch {
                $msg = Mensaje-Error $_
                $fila.comunicacion = "SIN COMUNICACION: $msg"
                Marcar-SinCom $fila.movil $fila.interruptor
                Write-Host ("  {0,-6} {1,-6} SIN COMUNICACION ({2})" -f $fila.movil, $fila.interruptor, $msg) -ForegroundColor Red
            }
            $lineas += (($Columnas | ForEach-Object { $fila[$_] }) -join ";")
        }
        Cerrar-Conexion $con
        Atender-Pendientes
    }
    $rutaMes = Ruta-Csv-Mes $ahora
    $escrito = $false
    for ($intento = 0; $intento -lt 5 -and -not $escrito; $intento++) {
        try {
            if (-not (Test-Path $rutaMes)) { Add-Content -Path $rutaMes -Value ($Columnas -join ";") -Encoding UTF8 -ErrorAction Stop }
            if ($lineas.Count -gt 0) { Add-Content -Path $rutaMes -Value $lineas -Encoding UTF8 -ErrorAction Stop }
            $escrito = $true
        } catch { Start-Sleep -Seconds 2 }
    }
    if (-not $escrito) { Write-Host "  No se pudo guardar en $rutaMes (abierto en Excel?)" -ForegroundColor Yellow }
    $script:UltimaLectura = $ahora
}

# ---------------------------------------------------------------- diagnostico
# Revisa que las escalas de un rele sean coherentes (solo en el diagnostico): la tension implicita S/(raiz3 x I)
# debe parecerse a la tension medida y el FP debe estar entre -1 y 1. Devuelve una lista de avisos (vacia si todo calza).
function Validar-Escalas($v) {
    $av = @()
    if ($v.ContainsKey("fp") -and [math]::Abs([double]$v["fp"]) -gt 1.001) { $av += ("FP fuera de rango ({0}): revisar escala o direccion" -f (Num ([math]::Round([double]$v["fp"], 3)))) }
    $ii = @(); foreach ($k in @("ia","ib","ic")) { if ($v.ContainsKey($k)) { $ii += [double]$v[$k] } }
    $vv = @(); foreach ($k in @("vab","vbc","vca")) { if ($v.ContainsKey($k) -and [double]$v[$k] -gt 0) { $vv += [double]$v[$k] } }
    if ($ii.Count -eq 0 -or $vv.Count -eq 0 -or -not $v.ContainsKey("s_kva")) { return $av }
    $i = ($ii | Measure-Object -Average).Average
    $vm = ($vv | Measure-Object -Average).Average / 1000
    if ($i -lt 5 -or $vm -le 0) { return $av }   # con poca corriente la comparacion no es confiable
    $vi = [math]::Abs([double]$v["s_kva"]) / ([math]::Sqrt(3) * $i)
    if ([math]::Abs($vi - $vm) / $vm -gt 0.15) {
        $av += ("S/(raiz3 x I) = {0} kV y tension medida = {1} kV (diferencia sobre 15 %): revisar escala de P/Q/S o I, o la fuente. Puede ser normal si el rele mide tension y corriente en niveles distintos" -f (Num ([math]::Round($vi, 2))), (Num ([math]::Round($vm, 2))))
    }
    return $av
}

function Hacer-Diagnostico {
    $script:Mapas = Cargar-Mapas
    $bd = Cargar-Bd
    if ($Movil -ne "") { $filas = @($bd | Where-Object { (T $_.movil) -eq $Movil.Trim() -and (T $_.ip) -ne "" }) }
    else { $filas = Filas-Activas $bd }
    $salida = New-Object System.Collections.ArrayList
    function Out-D([string]$t, [string]$color = "") {
        [void]$salida.Add($t)
        if ($color) { Write-Host $t -ForegroundColor $color } else { Write-Host $t }
    }
    Out-D ("DIAGNOSTICO SUBESTACIONES MOVILES  {0}   (solo lectura, funcion 04)" -f (Get-Date).ToString("dd-MM-yyyy HH:mm:ss"))
    if ($filas.Count -eq 0) { Out-D "No hay interruptores con IP para revisar." "Yellow" }
    $grupos = Grupos-Por-Ip $filas
    foreach ($gk in $grupos.Keys) {
        $g = $grupos[$gk]; $ip = T $g[0].ip; $unidad = [int](A-Numero $g[0].unit 254)
        Out-D ""
        Out-D ("=== {0}  IP {1}  unit {2}  modelo {3}  mapa {4}" -f (T $g[0].movil), $ip, $unidad, (T $g[0].modelo), (T $g[0].mapa)) "Cyan"
        $con = $null
        try { $con = Abrir-Conexion $ip $TimeoutLectura }
        catch { Out-D ("  SIN COMUNICACION: " + (Mensaje-Error $_)) "Red"; continue }
        try {
            $sen0 = Senales-De $g[0] $script:Mapas
            if ($null -eq $sen0) { Out-D "  Sin mapa Modbus para este modelo: no se puede leer." "Yellow"; continue }
            $sc0 = @($sen0 | Where-Object { $_.K -eq "contact_input" })[0]
            try {
                if ($sc0.T -eq "u16") {
                    $base = $sc0.A - ([int](A-Numero $g[0].ci_52a 1) - 1)
                    $regs = Leer-Registros $con $unidad $base 16
                    $on = @(); for ($i = 0; $i -lt 16; $i++) { if ($regs[$i] -ne 0) { $on += ($i + 1) } }
                    Out-D ("  Entradas de contacto 1-16 en On: " + $(if ($on.Count) { "CI" + ($on -join ", CI") } else { "ninguna" }))
                } else {
                    if ($sc0.N -eq 1) {   # campo de bits de 16 bits (745)
                        $regs = Leer-Registros $con $unidad $sc0.A 1
                        $val = [int64]$regs[0]; $regs = @($regs[0], 0)
                    } else {
                        $regs = Leer-Registros $con $unidad $sc0.A 2
                        $val = [int64]$regs[0] * 65536 + [int64]$regs[1]
                    }
                    $on = @(); for ($i = 0; $i -lt 32; $i++) { if ((($val -shr $i) -band 1) -eq 1) { $on += ($i + 1) } }
                    Out-D ("  Campo de entradas (0x{0:X4}): {1:X4} {2:X4}  ->  en On: {3}" -f $sc0.A, $regs[0], $regs[1], $(if ($on.Count) { "CI" + ($on -join ", CI") } else { "ninguna" }))
                }
            } catch { Out-D ("  No se pudieron leer las entradas de contacto: " + (Mensaje-Error $_)) "Red" }
            foreach ($r in $g) {
                $txtSel = ""; if ((T $r.ci_selector) -ne "") { $txtSel = ", selector CI" + (T $r.ci_selector) }
                Out-D ("  -- {0}  ({1}, fuente {2}, CI{3} {4}{5}, medicion {6})" -f (T $r.interruptor), (T $r.nivel), (T $r.fuente), (T $r.ci_52a), (T $r.polaridad_52a), $txtSel, (T $r.medicion))
                try {
                    $sen = Senales-De $r $script:Mapas
                    $v = Leer-Senales $con $unidad $sen
                    Out-D ("     Estado 52 segun BD: {0}" -f (Estado-52 $r $sen $v))
                    $coh = Coherencia-52 $r $sen $v
                    if ($coh -ne "") { Out-D ("     Coherencia 52a/52b (CI{0} {1}): {2}" -f (T $r.ci_52b), (T $r.polaridad_52b), $coh) $(if ($coh -eq "OK") { "" } else { "Yellow" }) }
                    foreach ($s in ($sen | Sort-Object { $_.A })) {
                        if ($s.K -like "contact_input*") { continue }
                        if (-not $v.ContainsKey($s.K)) { Out-D ("     {0,-10} 0x{1:X4}  sin dato (multiplicador de potencia fuera de rango)" -f $s.K, $s.A) "Yellow"; continue }
                        Out-D ("     {0,-10} 0x{1:X4}  {2}" -f $s.K, $s.A, (Num ([math]::Round([double]$v[$s.K], 3))))
                    }
                    foreach ($av in (Validar-Escalas $v)) { Out-D ("     AVISO: " + $av) "Yellow" }
                } catch { Out-D ("     ERROR: " + (Mensaje-Error $_)) "Red" }
            }
        } finally { Cerrar-Conexion $con }
    }
    $dirDiag = Join-Path $DirDatos "diagnosticos"
    if (-not (Test-Path $dirDiag)) { [void](New-Item -ItemType Directory -Path $dirDiag) }
    $arch = Join-Path $dirDiag ("diagnostico_{0}.txt" -f (Get-Date).ToString("yyyyMMdd_HHmmss"))
    try { [System.IO.File]::WriteAllLines($arch, [string[]]$salida.ToArray(), (New-Object System.Text.UTF8Encoding($true))); Write-Host ""; Write-Host "Resultado guardado en: $arch" -ForegroundColor Green } catch {}
}

if ($Diagnostico) { Hacer-Diagnostico; return }

# ---------------------------------------------------------------- web
function Responder($ctx, [int]$codigo, [string]$tipo, [string]$texto) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($texto)
    $ctx.Response.StatusCode = $codigo
    $ctx.Response.ContentType = $tipo
    $ctx.Response.Headers.Add("Cache-Control", "no-store")
    $ctx.Response.Headers.Add("Expires", "0")
    $ctx.Response.Headers.Add("X-UA-Compatible", "IE=edge")
    $ctx.Response.Headers.Add("X-Content-Type-Options", "nosniff")
    $ctx.Response.ContentLength64 = $bytes.Length
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $ctx.Response.OutputStream.Close()
}

# Lee solo el final de un archivo de historial (hasta 4 MB) y devuelve las lineas posteriores a $limite
function Leer-Cola([string]$ruta, [string]$limite) {
    if (-not (Test-Path $ruta)) { return @() }
    if ((Get-Item $ruta).LastWriteTime -lt (Get-Date).AddHours(-25)) { return @() }   # archivo sin datos recientes
    $maxBytes = 4MB
    $fs = New-Object System.IO.FileStream($ruta, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
        $sr = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8, $true)
        [void]$sr.ReadLine()   # encabezado
        $desde = [math]::Max([int64]0, $fs.Length - $maxBytes)
        $saltar = $desde -gt 0
        if ($saltar) { [void]$fs.Seek($desde, [System.IO.SeekOrigin]::Begin); $sr.DiscardBufferedData() }
        $resto = $sr.ReadToEnd()
    } finally { $fs.Close() }
    $l = $resto -split "`r?`n"
    if ($saltar -and $l.Count -gt 0) { $l = $l[1..($l.Count - 1)] }
    return @($l | Where-Object { $_.Length -ge 19 -and $_.Substring(0, 19) -ge $limite })
}

# Ultimas 24 h: mes en curso + mes anterior (para el dia 1) + archivo antiguo sin mes, si aun tiene datos recientes
function Historial-Texto {
    $ahora = Get-Date
    $limite = $ahora.AddHours(-24).ToString("yyyy-MM-dd HH:mm:ss")
    $datos = @()
    foreach ($ruta in @($RutaCsv, (Ruta-Csv-Mes $ahora.AddMonths(-1)), (Ruta-Csv-Mes $ahora))) {
        $datos += @(Leer-Cola $ruta $limite)
    }
    return ((@($Columnas -join ";") + $datos) -join "`n")
}

# Historial entre dos fechas (AAAA-MM-DD HH:mm), de una sola movil si se indica; recorre los archivos mensuales del rango (maximo 62 dias)
function Historial-Rango([string]$movil, [string]$desde, [string]$hasta) {
    $ci = [System.Globalization.CultureInfo]::InvariantCulture
    $d = [datetime]::ParseExact($desde, "yyyy-MM-dd HH:mm", $ci)
    $h = [datetime]::ParseExact($hasta, "yyyy-MM-dd HH:mm", $ci)
    if ($h -le $d) { throw "rango invalido" }
    if (($h - $d).TotalDays -gt 62) { $d = $h.AddDays(-62) }
    $l0 = $d.ToString("yyyy-MM-dd HH:mm:ss"); $l1 = $h.ToString("yyyy-MM-dd HH:mm:59")
    $rutas = @($RutaCsv)
    $m = New-Object DateTime($d.Year, $d.Month, 1)
    while ($m -le $h) { $rutas += (Ruta-Csv-Mes $m); $m = $m.AddMonths(1) }
    $clave = ""; if ($movil) { $clave = ";" + $movil + ";" }
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($ruta in $rutas) {
        if (-not (Test-Path $ruta)) { continue }
        $fs = New-Object System.IO.FileStream($ruta, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $sr = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8, $true)
            [void]$sr.ReadLine()   # encabezado
            while ($null -ne ($ln = $sr.ReadLine())) {
                if ($ln.Length -lt 19) { continue }
                $ts = $ln.Substring(0, 19)
                if ($ts -lt $l0) { continue }
                if ($ts -gt $l1) { break }
                if ($clave -ne "" -and $ln.IndexOf($clave, [System.StringComparison]::Ordinal) -ne 19) { continue }
                $out.Add($ln)
                if ($out.Count -ge 250000) { break }
            }
        } finally { $fs.Close() }
    }
    return ((@($Columnas -join ";") + $out.ToArray()) -join "`n")
}

# Ultimas lineas de un CSV con fecha_hora en la primera columna, de los ultimos $dias dias
function Lineas-Recientes([string]$ruta, [int]$dias, [int]$max) {
    if (-not (Test-Path $ruta)) { return @() }
    $limite = (Get-Date).AddDays(-$dias).ToString("yyyy-MM-dd HH:mm:ss")
    $l = @(Get-Content -Path $ruta -Encoding UTF8 | Select-Object -Skip 1)
    return @($l | Where-Object { $_.Length -ge 19 -and $_.Substring(0, 19) -ge $limite } | Select-Object -Last $max)
}

# Archivos estaticos del dashboard (carpeta web): solo nombres simples y tipos de texto
$script:TiposMime = @{ ".html" = "text/html; charset=utf-8"; ".css" = "text/css; charset=utf-8"; ".js" = "application/javascript; charset=utf-8"; ".svg" = "image/svg+xml" }

function Servir-Estatico($ctx, [string]$ruta) {
    $nombre = $ruta.TrimStart("/")
    $ext = [System.IO.Path]::GetExtension($nombre)
    $archivo = Join-Path $DirWeb $nombre
    if ($nombre -notmatch '^[a-z0-9_-]+\.[a-z0-9]+$' -or -not $script:TiposMime.ContainsKey($ext) -or -not (Test-Path $archivo)) {
        Responder $ctx 404 "text/plain; charset=utf-8" "No encontrado"
        return
    }
    Responder $ctx 200 $script:TiposMime[$ext] (Leer-TextoArchivo $archivo)
}

# Cuerpo "clave=valor&clave=valor" (application/x-www-form-urlencoded) -> tabla hash
function Leer-Formulario([string]$cuerpo) {
    $p = @{}
    foreach ($par in ($cuerpo -split "&")) {
        $kv = $par -split "=", 2
        if ($kv.Count -eq 2 -and $kv[0] -ne "") {
            try { $p[[uri]::UnescapeDataString($kv[0].Replace("+", " "))] = [uri]::UnescapeDataString($kv[1].Replace("+", " ")) } catch {}
        }
    }
    return $p
}

# Registra que un operador reconocio una alarma (interruptor fuera de su estado normal)
function Registrar-Reconocimiento($p) {
    $movil = T $p["movil"]; $int = T $p["interruptor"]; $desde = T $p["desde"]
    $op = ((T $p["operador"]) -replace "[;\r\n]", " ").Trim()
    if ($op.Length -gt 40) { $op = $op.Substring(0, 40) }
    if ($movil -notmatch '^[A-Za-z0-9 ._-]{1,20}$' -or $int -notmatch '^[A-Za-z0-9._-]{1,12}$' -or
        $desde -notmatch '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$' -or $op.Length -lt 1) {
        return @{ ok = $false; error = "datos invalidos" }
    }
    try { $bd = Cargar-Bd } catch { return @{ ok = $false; error = "BD no disponible" } }
    if (@($bd | Where-Object { (T $_.movil) -eq $movil -and (T $_.interruptor) -eq $int }).Count -eq 0) {
        return @{ ok = $false; error = "interruptor desconocido" }
    }
    $k = "$movil|$int|$desde"
    if ($script:Acks.ContainsKey($k)) { return @{ ok = $true } }       # ya reconocida: no se duplica
    $t = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    if (-not (Agregar-Linea $RutaAck $script:ColAck "$t;$movil;$int;$desde;$op")) {
        return @{ ok = $false; error = "no se pudo guardar el reconocimiento" }
    }
    $script:Acks[$k] = @{ t = $t; por = $op }
    Write-Host ("  >> {0}  Alarma {1} {2} reconocida por {3}" -f (Get-Date).ToString("HH:mm:ss"), $movil, $int, $op) -ForegroundColor Cyan
    return @{ ok = $true }
}

function Atender-Post($ctx, [string]$ruta) {
    $req = $ctx.Request
    if ($ruta -ne "/api/reconocer" -and $ruta -ne "/api/leer") { Responder $ctx 404 "text/plain; charset=utf-8" "No encontrado"; return }
    # La cabecera propia obliga a las paginas externas a pasar por CORS (que este servidor no concede)
    if (-not $req.Headers["X-SIRO"]) { Responder $ctx 403 "text/plain; charset=utf-8" "Solicitud no autorizada"; return }
    if ($req.ContentLength64 -gt 2048) { Responder $ctx 413 "text/plain; charset=utf-8" "Solicitud demasiado grande"; return }
    if ($ruta -eq "/api/leer") {
        # Lectura manual: solo adelanta la proxima lectura completa (Modbus de solo lectura). Minimo 10 s entre solicitudes.
        $ahoraM = Get-Date
        if ($script:Leyendo) { Responder $ctx 200 "application/json; charset=utf-8" '{"ok":true,"leyendo":true}'; return }
        if (($ahoraM - $script:UltimoManual).TotalSeconds -lt 10) { Responder $ctx 429 "application/json; charset=utf-8" '{"ok":false,"error":"espere unos segundos"}'; return }
        $script:UltimoManual = $ahoraM
        $script:Proxima = $ahoraM
        Write-Host ("  >> {0}  Lectura manual solicitada desde el dashboard" -f $ahoraM.ToString("HH:mm:ss")) -ForegroundColor Cyan
        Responder $ctx 200 "application/json; charset=utf-8" '{"ok":true,"leyendo":false}'
        return
    }
    $sr = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
    try { $cuerpo = $sr.ReadToEnd() } finally { $sr.Close() }
    $res = Registrar-Reconocimiento (Leer-Formulario $cuerpo)
    if ($res.ok) { Responder $ctx 200 "application/json; charset=utf-8" '{"ok":true}' }
    else { Responder $ctx 400 "application/json; charset=utf-8" ('{{"ok":false,"error":"{0}"}}' -f $res.error) }
}

function Atender($ctx) {
    try {
        $ruta = $ctx.Request.Url.AbsolutePath.ToLower()
        if ($ctx.Request.HttpMethod -eq "POST") { Atender-Post $ctx $ruta; return }
        switch ($ruta) {
            { $_ -eq "/" -or $_ -eq "/index.html" -or $_ -eq "/dashboard.html" } {
                $indice = Join-Path $DirWeb "index.html"
                if (Test-Path $indice) { Responder $ctx 200 "text/html; charset=utf-8" (Leer-TextoArchivo $indice) }
                else { Responder $ctx 404 "text/plain; charset=utf-8" "Falta web\index.html en la carpeta del programa" }
            }
            "/api/bd"        { Responder $ctx 200 "text/plain; charset=utf-8" (Leer-TextoArchivo $RutaBd) }
            "/api/historial" {
                $qd = $ctx.Request.QueryString["desde"]; $qh = $ctx.Request.QueryString["hasta"]
                if ($qd -and $qh) {
                    $txt = $null
                    try { $txt = Historial-Rango ([string]$ctx.Request.QueryString["movil"]) $qd $qh } catch { $txt = $null }
                    if ($null -eq $txt) { Responder $ctx 400 "text/plain; charset=utf-8" "Rango invalido" }
                    else { Responder $ctx 200 "text/plain; charset=utf-8" $txt }
                } else { Responder $ctx 200 "text/plain; charset=utf-8" (Historial-Texto) }
            }
            "/api/estados" {
                $l = @("movil;interruptor;estado;desde;cambio;consulta;com;coherencia")
                foreach ($k in $script:Estados.Keys) {
                    $e = $script:Estados[$k]; $p = $k -split "\|"
                    $cb = "0"; if ($e.cambio) { $cb = "1" }
                    $cm = "0"; if ($e.com) { $cm = "1" }
                    $co = ""; if ($script:Coherencia.ContainsKey($k)) { $co = $script:Coherencia[$k] }
                    $l += "$($p[0]);$($p[1]);$($e.estado);$($e.desde);$cb;$($e.consulta);$cm;$co"
                }
                Responder $ctx 200 "text/plain; charset=utf-8" ($l -join "`n")
            }
            "/api/eventos" {
                Responder $ctx 200 "text/plain; charset=utf-8" ((@($script:ColEv) + (Lineas-Recientes $RutaEv 7 300)) -join "`n")
            }
            "/api/inicios" {
                Responder $ctx 200 "text/plain; charset=utf-8" ((@($script:ColIni) + (Lineas-Recientes $RutaIni 30 500)) -join "`n")
            }
            "/api/reconocimientos" {
                Responder $ctx 200 "text/plain; charset=utf-8" ((@($script:ColAck) + (Lineas-Recientes $RutaAck 3650 5000)) -join "`n")
            }
            "/api/estado" {
                $u = ""; $p = ""
                if ($script:UltimaLectura) { $u = $script:UltimaLectura.ToString("yyyy-MM-dd HH:mm:ss") }
                if ($script:Proxima) { $p = $script:Proxima.ToString("yyyy-MM-dd HH:mm:ss") }
                $h = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
                $ini = ""; if ($script:Inicio) { $ini = $script:Inicio.ToString("yyyy-MM-dd HH:mm:ss") }
                Responder $ctx 200 "application/json; charset=utf-8" ('{{"ultima":"{0}","proxima":"{1}","cada":{2},"cada_estados":{3},"ahora":"{4}","version":"{5}","leyendo":{6},"inicio":"{7}"}}' -f $u, $p, (Num $Cada), $CadaEstados, $h, $Version, $(if ($script:Leyendo) { "true" } else { "false" }), $ini)
            }
            default { Servir-Estatico $ctx $ruta }
        }
    } catch {
        Write-Host ("  Aviso: no se pudo atender una solicitud del dashboard: " + (Mensaje-Error $_)) -ForegroundColor Yellow
        try { $ctx.Response.Abort() } catch {}
    }
}

# Atiende las peticiones del dashboard que esten esperando (se llama tambien entre equipos durante una lectura)
function Atender-Pendientes {
    if (-not $script:Tarea) { return }
    while ($script:Tarea.IsCompleted) {
        try { $ctx = $script:Tarea.Result } catch { $ctx = $null }
        $script:Tarea = $script:Listener.GetContextAsync()
        if ($ctx) { Atender $ctx }
    }
}

# ---------------------------------------------------------------- programa principal
$script:Mapas = Cargar-Mapas
$script:Listener = New-Object System.Net.HttpListener
$script:Listener.Prefixes.Add("http://localhost:$PuertoWeb/")
try { $script:Listener.Start() }
catch {
    Write-Host "No se pudo abrir el puerto $PuertoWeb : $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Puede que otro programa lo use. Pruebe con: -PuertoWeb 8090"
    exit 1
}

# Registro del inicio (v7.4): hora de inicio y ultima lectura completa anterior (el sistema se apaga entre turnos)
$script:Inicio = Get-Date
foreach ($r in @((Ruta-Csv-Mes $script:Inicio), (Ruta-Csv-Mes $script:Inicio.AddMonths(-1)), $RutaCsv)) {
    if ($script:SinDatosDesde -or -not (Test-Path $r)) { continue }
    try { $u = @(Get-Content -Path $r -Encoding UTF8 -Tail 1); if ($u.Count -and $u[0].Length -ge 19 -and $u[0] -match "^\d{4}-") { $script:SinDatosDesde = $u[0].Substring(0, 19) } } catch {}
}
[void](Agregar-Linea $RutaIni $script:ColIni ("{0};INICIO;;;{1}" -f $script:Inicio.ToString("yyyy-MM-dd HH:mm:ss"), $script:SinDatosDesde))

Write-Host "==============================================================="
Write-Host "  SIRO MOVILES  -  Subestaciones moviles  (v$Version)"
Write-Host "  Dashboard: http://localhost:$PuertoWeb"
Write-Host ("  Lectura completa cada $Cada min. Historial en: {0}" -f (Ruta-Csv-Mes (Get-Date)))
Write-Host "  Estado de interruptores cada $CadaEstados s. Maniobras en: $RutaEv"
Write-Host ("  Mapas cargados: " + (($script:Mapas.Keys | Sort-Object) -join ", "))
Write-Host "  Configuracion de moviles (PM, equipos): $RutaBd"
Write-Host "  Ctrl+C para detener."
Write-Host "==============================================================="
# Abrir el dashboard: Edge o Chrome si existen (se ven mejor); si no, el navegador predeterminado
if (-not $env:SIRO_SIN_NAVEGADOR) {
    $url = "http://localhost:$PuertoWeb"
    $abierto = $false
    foreach ($nav in @("msedge", "chrome")) {
        if (-not $abierto) { try { Start-Process $nav $url -ErrorAction Stop; $abierto = $true } catch {} }
    }
    if (-not $abierto) { try { Start-Process $url } catch {} }
}

$script:Proxima = Get-Date
$proxEstados = Get-Date
$script:Tarea = $script:Listener.GetContextAsync()
try {
    while ($true) {
        if ((Get-Date) -ge $script:Proxima) {
            Hacer-Lectura
            $script:Proxima = (Get-Date).AddMinutes($Cada)
            Write-Host ("  Proxima lectura: {0}" -f $script:Proxima.ToString("HH:mm:ss"))
            $proxEstados = (Get-Date).AddSeconds($CadaEstados)
        }
        if ((Get-Date) -ge $proxEstados) {
            Sondear-Estados
            $proxEstados = (Get-Date).AddSeconds($CadaEstados)
        }
        if ($script:Tarea.Wait(500)) { Atender-Pendientes }
    }
} finally {
    $script:Listener.Stop(); $script:Listener.Close()
    Write-Host "Detenido."
}
