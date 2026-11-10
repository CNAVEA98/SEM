"use strict";
/*
 * "Lector falso" para probar el exportador SIN reles: sirve por HTTP (puerto 8081) los mismos puntos de la API local
 * del programa lector, tomando como base los CSV reales de 01_Programa (datos\ y config\) con las fechas
 * desplazadas para que lo ultimo registrado caiga en este momento. Solo lectura. Uso: node mock_lector.js [puerto]
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PUERTO = +process.argv[2] || 8081;
const PROG = path.join(__dirname, "..", "..", "01_Programa");
// MOCK_DATOS = carpeta "datos" de una copia real (por ejemplo, la extraida de un zip). MOCK_SIN_DESFASE=1 no mueve las fechas.
const DATOS = process.env.MOCK_DATOS || path.join(PROG, "datos");
const SIN_DESFASE = process.env.MOCK_SIN_DESFASE === "1";
const leer = (p) => fs.readFileSync(p, "utf8").replace(/^﻿/, "");
const p2 = (n) => (n < 10 ? "0" : "") + n;
const fs_ = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const aFecha = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(s); return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]); };

const csvMes = fs.readdirSync(DATOS).filter((f) => /^lecturas_moviles_.*\.csv$/.test(f)).sort().pop();
const lineas = leer(path.join(DATOS, csvMes)).split(/\r?\n/).filter(Boolean);
const cabecera = lineas[0];
const filas = lineas.slice(1);
const tMax = Math.max.apply(null, filas.map((l) => aFecha(l.substr(0, 19)).getTime()));
const desfase = () => (SIN_DESFASE ? 0 : Date.now() - 90000 - tMax); // lo ultimo de los datos queda "hace 90 s"
const mover = (l) => fs_(new Date(aFecha(l.substr(0, 19)).getTime() + desfase())) + l.substr(19);

function estados() {
  const ult = {};
  filas.forEach((l) => { const c = l.split(";"); ult[c[1] + "|" + c[2]] = c; });
  const ahora = fs_(new Date());
  return ["movil;interruptor;estado;desde;cambio;consulta;com;coherencia"].concat(
    Object.keys(ult).map((k) => { const c = ult[k], p = k.split("|"); return `${p[0]};${p[1]};${c[7] || "CERRADO"};${fs_(new Date(Date.now() - 3600000))};0;${ahora};${c[6] === "OK" ? 1 : 0};`; })
  ).join("\n");
}

http.createServer((req, res) => {
  const u = new URL(req.url, "http://localhost");
  const ok = (t, tipo) => { res.writeHead(200, { "Content-Type": tipo || "text/plain; charset=utf-8" }); res.end(t); };
  switch (u.pathname) {
    case "/api/bd": return ok(leer(path.join(PROG, "config", "BD_Moviles.csv")));
    case "/api/estados": return ok(estados());
    case "/api/eventos": return ok(leer(path.join(DATOS, "eventos_moviles.csv")));
    case "/api/reconocimientos": return ok(leer(path.join(DATOS, "reconocimientos_moviles.csv")));
    case "/api/estado": return ok(JSON.stringify({ ultima: fs_(new Date(tMax + desfase())), proxima: fs_(new Date(tMax + desfase() + 900000)), cada: 15, cada_estados: 10, ahora: fs_(new Date()), version: "7.0", leyendo: false }), "application/json; charset=utf-8");
    case "/api/historial": {
      const d = u.searchParams.get("desde"), h = u.searchParams.get("hasta");
      const a = d ? fs_(new Date(aFecha(d + ":00"))) : fs_(new Date(Date.now() - 86400000));
      const z = h ? h + ":59" : fs_(new Date());
      return ok([cabecera].concat(filas.map(mover).filter((l) => l.substr(0, 19) >= a && l.substr(0, 19) <= z)).join("\n"));
    }
    default: res.writeHead(404); res.end("No encontrado");
  }
}).listen(PUERTO, "127.0.0.1", () => console.log("mock_lector en http://127.0.0.1:" + PUERTO));
