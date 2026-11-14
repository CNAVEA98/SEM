#!/bin/sh
# Actualiza la web de swa/ (lo que se publica en Azure Static Web Apps) desde 01_Programa\web.
# La demostracion (demo.html, demo_data.js, demo_sala12.js, demo_reporte.html) vive directamente en swa/.
# Ejecutar desde 90_Archivo/Azure:  sh armar_swa.sh
set -e
W=../../01_Programa/web
cp $W/index.html $W/app.js $W/styles.css swa/
for f in reporte.html reporte.css reporte.js reporte_img.js; do [ -f $W/$f ] && cp $W/$f swa/; done
echo "swa/ actualizado"
