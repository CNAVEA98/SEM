"use strict";
/*
 * Servidor de PRUEBA local (no se publica). Hace lo que hara Azure Static Web Apps:
 * sirve la carpeta swa/ y atiende /api/* con las mismas funciones de swa/api/src/functions/api.js
 * (se sustituye solo el paquete @azure/functions por un adaptador minimo). Almacenamiento en memoria.
 *   node dev_server.js [puerto]      Clave de ingesta: variable SIRO_INGEST_KEY (por defecto, una de prueba)
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const Module = require("module");

const PUERTO = +process.argv[2] || 8090;
process.env.SIRO_SIN_AUTH = "1";
process.env.SIRO_INGEST_KEY = process.env.SIRO_INGEST_KEY || "clave-de-prueba-larga-0123456789";

const registros = [];
const cargar = Module._load;
Module._load = function (req) {
  if (req === "@azure/functions") return { app: { http: (nombre, o) => registros.push(Object.assign({ nombre }, o)) } };
  return cargar.apply(this, arguments);
};
const RAIZ_API = path.join(__dirname, "..", "swa", "api", "src", "functions");
fs.readdirSync(RAIZ_API).filter((f) => f.endsWith(".js")).forEach((f) => require(path.join(RAIZ_API, f)));

const RAIZ_WEB = path.join(__dirname, "..", "swa");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const ruta = url.pathname.slice(5);
    const reg = registros.find((r) => r.route === ruta && r.methods.indexOf(req.method) >= 0);
    if (!reg) { res.writeHead(404); res.end("No encontrado"); return; }
    const trozos = [];
    req.on("data", (c) => trozos.push(c));
    req.on("end", async () => {
      const cuerpo = Buffer.concat(trozos).toString("utf8");
      const shim = {
        headers: { get: (k) => req.headers[k.toLowerCase()] || null },
        query: { get: (k) => url.searchParams.get(k) },
        text: async () => cuerpo,
      };
      const r = await reg.handler(shim, {});
      res.writeHead(r.status, r.headers);
      res.end(r.body);
    });
    return;
  }
  const nombre = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const archivo = path.join(RAIZ_WEB, nombre);
  if (!archivo.startsWith(RAIZ_WEB) || !fs.existsSync(archivo) || !fs.statSync(archivo).isFile()) { res.writeHead(404); res.end("No encontrado"); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(archivo)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(archivo).pipe(res);
}).listen(PUERTO, "127.0.0.1", () => console.log("dev_server en http://127.0.0.1:" + PUERTO + "  (" + registros.length + " funciones)"));
