# SIRO Móviles

Dashboard de supervisión de las subestaciones móviles SEM 1 a SEM 7, de la Sala 12 (23 kV) y del STMG (Sala 1, TP2, TP1 y Estación Motriz) de Minera Los Pelambres, operado por Bbosch S.A.

Un programa en PowerShell lee los relés de protección (GE 845/850, T60/F35, L90, 745 y 750/760) por Modbus TCP, **solo lectura**, y publica el dashboard en `http://localhost:8080`, accesible solo desde el equipo que lo ejecuta.

© 2026 SIRO Móviles. Todos los derechos reservados.
Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes.

## Estructura

```
SEM/
├── 01_Programa/                    Lo que se lleva a la sala de control (red OT)
│   ├── Iniciar_SIRO_Moviles.bat    Inicio del programa
│   ├── sistema/
│   │   ├── SIRO_Moviles.ps1        Lector Modbus y servidor local
│   │   └── Diagnostico_SIRO_Moviles.bat   Lectura puntual de relés (solo lectura)
│   ├── config/
│   │   ├── BD_Moviles.csv          Móviles, interruptores, relés y señales
│   │   └── Mapas_Modelos.csv       Mapas Modbus por modelo de relé
│   ├── web/
│   │   ├── index.html · styles.css · app.js     Dashboard
│   │   └── reporte.html · .css · .js · reporte_img.js   Reporte PDF con formato MLP
│   └── datos/                      Generado por el programa (historial, maniobras, reconocimientos)
├── 02_Documentacion/
│   ├── Guia_Tecnica_SIRO_Moviles.md   Arquitectura, BD, mapas, API y operación
│   ├── CAMBIOS.md                  Registro de versiones
│   ├── Pendientes_Internos.md      Puntos por confirmar en terreno
│   ├── Ajustes_Reles/              Ajustes de los relés (solo local: traen IP reales)
│   ├── Manuales_Comunicacion/      Manuales Modbus de los relés (+ texto/ para buscar)
│   ├── Planillas/                  Levantamientos de equipos, TT/PP, TT/CC y entradas de contacto
│   │                               (la planilla de IP de los relés es solo local, no se sube)
│   ├── Comercial/                  Cotización
│   └── Recursos/                   Ícono del programa
├── 03_Demo/
│   ├── demo.html                   Dashboard con datos simulados (generado, autocontenido)
│   ├── demo_reporte.html           Reporte con datos simulados (generado, autocontenido)
│   ├── armar_demo.py               Genera las dos demos desde 01_Programa/web
│   ├── demo_data.js · demo_sala12.js · demo_stmg.js   Datos simulados (fuentes de la demo)
│   └── Reporte_SIRO_SEMS_ejemplo*.pdf   Reporte de ejemplo, con y sin anexo de tendencias
└── 90_Archivo/                     Fuera de desarrollo (ver 90_Archivo/LEEME.md)
    ├── Azure/                      Versión en la nube y Power Automate (en pausa)
    ├── Prototipos/                 App iOS (Expo), solo especificación
    └── Reportes_anteriores/        Reportes de la sala con el formato antiguo (solo local)
```

## Uso

1. Ejecutar `01_Programa\Iniciar_SIRO_Moviles.bat` y no cerrar la ventana.
2. Abrir `http://localhost:8080` en el navegador (modo pantalla: `http://localhost:8080/#pantalla`).
3. Para una presentación sin conexión a los relés, abrir `03_Demo\demo.html`.

Requisitos: Windows con PowerShell 5.1, acceso a la red OT de los relés y Chrome 74 o posterior. No requiere instalación ni conexión a Internet.

## Desarrollo en macOS

El lector solo corre en Windows. Para trabajar la web sin relés se usa la demo: después de cada cambio en `01_Programa/web`, ejecutar `python3 03_Demo/armar_demo.py` y abrir `03_Demo/demo.html` con doble clic. La demo lleva el CSS y el JS incrustados porque Safari no deja que un archivo local cargue archivos de una carpeta superior. Los `.ps1`, `.bat` y `.csv` salen con CRLF por `.gitattributes`, listos para copiar a la sala.

## Llevar cambios a la sala

Ver la tabla «Qué copiar a la sala según el cambio» en `02_Documentacion/CAMBIOS.md`. Tras copiar archivos de la web, recargar con Ctrl+F5.
