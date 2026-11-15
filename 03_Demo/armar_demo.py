#!/usr/bin/env python3
"""SIRO Moviles - Arma la demostracion autocontenida.

Genera demo.html y demo_reporte.html a partir de la web real (01_Programa/web) con el CSS
y el JavaScript incrustados, para que se abran con doble clic en cualquier navegador.
Safari no deja que un archivo local cargue archivos de una carpeta superior (../), por eso
la demo no puede enlazar a 01_Programa/web.

Uso (desde cualquier carpeta):  python3 03_Demo/armar_demo.py
Ejecutarlo despues de cada cambio en web/index.html, styles.css, app.js o el reporte.
Fuentes propias de la demo: demo_data.js (lecturas de ejemplo), demo_sala12.js (simulador de la Sala 12)
y demo_stmg.js (estaciones del STMG con estados de ejemplo).
"""
import os
import re
import sys

DEMO = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(DEMO), "01_Programa", "web")
AVISO = "<!-- GENERADO por 03_Demo/armar_demo.py a partir de 01_Programa/web/{0}. No editar a mano: los cambios se pierden al volver a generarlo. -->\n"


def leer(ruta):
    with open(ruta, encoding="utf-8") as f:
        return f.read()


def css(nombre):
    return "<style>\n" + leer(os.path.join(WEB, nombre)) + "\n</style>"


def js(ruta):
    codigo = leer(ruta)
    if "</script" in codigo.lower():
        sys.exit("ERROR: " + ruta + " contiene '</script' y no se puede incrustar.")
    return "<script>\n" + codigo + "\n</script>"


def reemplazar(html, buscar, nuevo, origen):
    if html.count(buscar) != 1:
        sys.exit("ERROR: no se encontro exactamente una vez en " + origen + ": " + buscar)
    return html.replace(buscar, nuevo)


def titulo(html, nuevo, origen):
    html2, n = re.subn(r"<title>[^<]*</title>", "<title>" + nuevo + "</title>", html, count=1)
    if n != 1:
        sys.exit("ERROR: sin <title> en " + origen)
    return html2


def armar(origen, destino, nuevo_titulo, estilos, scripts_web, scripts_demo):
    html = leer(os.path.join(WEB, origen))
    html = titulo(html, nuevo_titulo, origen)
    for hoja in estilos:
        html = reemplazar(html, '<link rel="stylesheet" href="' + hoja + '">', css(hoja), origen)
    for i, s in enumerate(scripts_web):
        extra = "".join(js(os.path.join(DEMO, d)) + "\n" for d in scripts_demo) if i == 0 else ""
        html = reemplazar(html, '<script src="' + s + '"></script>', extra + js(os.path.join(WEB, s)), origen)
    # el aviso va despues del <!doctype> (antes de el, algunos navegadores entran en modo de compatibilidad)
    cab, _, resto = html.partition("\n")
    html = cab + "\n" + AVISO.format(origen) + resto if cab.lower().startswith("<!doctype") else AVISO.format(origen) + html
    with open(os.path.join(DEMO, destino), "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("OK  " + destino + "  (" + str(round(len(html.encode("utf-8")) / 1024)) + " KB)")


armar("index.html", "demo.html", "Subestaciones Móviles · Demostración",
      ["styles.css"], ["app.js"], ["demo_data.js", "demo_sala12.js", "demo_stmg.js"])
armar("reporte.html", "demo_reporte.html", "Reporte SIRO SEMS (demostración)",
      ["reporte.css"], ["reporte_img.js", "reporte.js"], ["demo_data.js"])
