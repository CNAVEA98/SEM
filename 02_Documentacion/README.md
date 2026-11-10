# SIRO Móviles

Dashboard de supervisión de las subestaciones móviles SEM 1 a SEM 7 de Minera Los Pelambres, operado por Bbosch S.A.

Un programa en PowerShell lee los relés de protección (GE 845/850, T60/F35 y 745/760) por Modbus TCP, **solo lectura**, y publica el dashboard en `http://localhost:8080`, accesible solo desde el equipo que lo ejecuta.

© 2026 SIRO Móviles. Todos los derechos reservados.
Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes.

## Estructura

```
SEM/
├── 01_Programa/
│   ├── Iniciar_SIRO_Moviles.bat    Inicio del programa
│   ├── sistema/
│   │   ├── SIRO_Moviles.ps1        Programa lector y servidor local
│   │   └── Diagnostico_SIRO_Moviles.bat   Lectura puntual de relés (solo lectura)
│   ├── config/
│   │   ├── BD_Moviles.csv          Móviles, interruptores, relés y señales
│   │   └── Mapas_Modelos.csv       Mapas Modbus por modelo de relé
│   ├── web/
│   │   ├── index.html              Estructura del dashboard
│   │   ├── reporte.html / .css / .js   Reporte PDF con formato MLP
│   │   ├── reporte_img.js          Portada y logo del reporte
│   │   ├── styles.css              Estilos (modo día / noche / pantalla)
│   │   └── app.js                  Lógica del dashboard
│   └── datos/                      Generado por el programa
│       ├── lecturas_moviles_AAAA-MM.csv   Historial de mediciones
│       ├── eventos_moviles.csv            Registro de maniobras
│       ├── reconocimientos_moviles.csv    Reconocimiento de alarmas
│       └── diagnosticos/                  Resultados del diagnóstico
├── 02_Documentacion/               Documentación, recursos (ícono) y respaldos
├── 03_Demo/
    ├── demo.html                   Dashboard con datos de ejemplo (sin red)
    ├── demo_reporte.html           Reporte con datos de ejemplo
    ├── Reporte_SIRO_SEMS_ejemplo.pdf  Ejemplo del reporte generado
    └── demo_data.js                Datos simulados
├── 04_Referencia/                  Proyecto de referencia: app Expo (cristobal)
└── 05_Azure/                       Publicación en Azure: swa/ (web y API), Paquete_OT/ (exportador), ot/ (subidor), dev/
```

## Uso

1. Ejecutar `01_Programa\Iniciar_SIRO_Moviles.bat` y no cerrar la ventana.
2. Abrir `http://localhost:8080` en el navegador.
3. Para una presentación sin conexión a los relés, abrir `03_Demo\demo.html`.

Requisitos: Windows con PowerShell 5.1 y acceso a la red OT de los relés. No requiere instalación ni conexión a Internet.

## Documentación

- `Guia_Tecnica_SIRO_Moviles.md`: arquitectura, base de datos, API y operación.
