@echo off
REM ============================================================================
REM  SIRO Moviles - Diagnostico de reles (SOLO LECTURA, funcion Modbus 04)
REM  Lee una vez cada rele y muestra entradas de contacto, estado del 52 segun
REM  la configuracion y todas las mediciones. Puede usarse con el programa
REM  principal en funcionamiento. El resultado se guarda en datos\diagnosticos\.
REM  (c) 2026 SIRO Moviles. Todos los derechos reservados.
REM ============================================================================
cd /d "%~dp0"
title SIRO MOVILES - Diagnostico de reles
echo.
echo Escriba la movil a revisar (por ejemplo: SEM 5 o Sala 12) o presione ENTER para revisar todas las activas.
set "M="
set /p M=Movil:
if "%M%"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "SIRO_Moviles.ps1" -Diagnostico
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "SIRO_Moviles.ps1" -Diagnostico -Movil "%M%"
)
echo.
echo El resultado tambien quedo guardado en la carpeta datos\diagnosticos.
pause
