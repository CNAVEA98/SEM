@echo off
REM ============================================================================
REM  SIRO Moviles - Exportador de datos para Azure (PC de la red OT)
REM  Dejar esta ventana abierta junto al lector (Iniciar_SIRO_Moviles.bat).
REM  Solo consulta la API local (localhost:8080): no se conecta a los reles.
REM  Copiar este archivo a la carpeta del programa (junto a Iniciar_SIRO_Moviles.bat).
REM ============================================================================
cd /d "%~dp0"
title SIRO MOVILES - Exportador para Azure (no cerrar esta ventana)
if not exist "sistema\Exportar_Azure.ps1" (
  echo Falta sistema\Exportar_Azure.ps1
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "sistema\Exportar_Azure.ps1" -SinRapido -Cada 60 -Destino "Z:\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion\Salida"
echo.
echo El exportador se detuvo.
pause
