@echo off
REM ============================================================================
REM  SIRO Moviles - Inicio del programa lector y del dashboard local
REM  Dashboard: http://localhost:8080  (acceso solo desde este equipo)
REM  (c) 2026 SIRO Moviles. Todos los derechos reservados.
REM  Diseno y desarrollo: Manuel Aguilar Jara y Cristobal Navea Valdes.
REM ============================================================================
cd /d "%~dp0"
title SIRO MOVILES - Programa lector (no cerrar esta ventana)

for %%F in (sistema\SIRO_Moviles.ps1 config\BD_Moviles.csv config\Mapas_Modelos.csv web\index.html web\app.js web\styles.css) do (
  if not exist "%%F" (
    echo No se encuentra el archivo requerido: %%F
    echo Carpeta: %~dp0
    echo.
    pause
    exit /b 1
  )
)

powershell -NoProfile -ExecutionPolicy Bypass -File "sistema\SIRO_Moviles.ps1" -Cada 15 -CadaEstados 30
echo.
echo El programa se detuvo.
pause
