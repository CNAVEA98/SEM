<#
  SIRO Moviles - Instala el subidor como tarea programada en el PC FISICO.
  Se inicia solo al iniciar sesion, oculto, y se reinicia si falla. Ejecutar UNA vez:
     powershell -NoProfile -ExecutionPolicy Bypass -File Instalar_Subidor.ps1 -Url https://TU-APP.azurestaticapps.net/api/ingest
  Antes: guardar la clave en %USERPROFILE%\.siro\clave.txt (una sola linea, minimo 24 caracteres).
  Para quitarla:  Unregister-ScheduledTask -TaskName SIRO_Subidor_Azure -Confirm:$false
#>
param(
    [Parameter(Mandatory = $true)][string]$Url,
    [string]$Carpeta = "C:\SIRO_Salida"
)
$ErrorActionPreference = "Stop"
$dirEstado = Join-Path $env:USERPROFILE ".siro"
if (-not (Test-Path $dirEstado)) { [void](New-Item -ItemType Directory -Path $dirEstado) }
[System.IO.File]::WriteAllText((Join-Path $dirEstado "url.txt"), $Url, [System.Text.Encoding]::ASCII)
if (-not (Test-Path $Carpeta)) { [void](New-Item -ItemType Directory -Path $Carpeta) }
if (-not (Test-Path (Join-Path $dirEstado "clave.txt"))) {
    Write-Host "Falta la clave: cree $dirEstado\clave.txt con la clave de ingesta (una linea) y vuelva a ejecutar." -ForegroundColor Red
    exit 1
}
$script = Join-Path $PSScriptRoot "Subir_Azure.ps1"
$accion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument ('-WindowStyle Hidden -NoProfile -ExecutionPolicy Bypass -File "{0}" -Carpeta "{1}"' -f $script, $Carpeta)
$disparo = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 0) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "SIRO_Subidor_Azure" -Action $accion -Trigger $disparo -Settings $ajustes -Description "Envia los datos de SIRO Moviles a Azure (solo salida)" -Force | Out-Null
Start-ScheduledTask -TaskName "SIRO_Subidor_Azure"
Write-Host "Tarea SIRO_Subidor_Azure instalada y iniciada. Registro: $dirEstado\subidor.log"
Write-Host "Recuerde: el PC no debe suspenderse (Configuracion > Energia > Suspender: Nunca)."
