"use strict";
/*
 * Puntos de la API de SIRO Moviles (Azure Static Web Apps, funciones administradas).
 *   POST /api/ingest          recibe los datos desde la red OT (clave en la cabecera X-SIRO-Key)
 *   GET  /api/bd | estados | eventos | reconocimientos | estado | historial     lectura para el dashboard
 *   POST /api/reconocer | /api/leer                                              no disponibles en la nube (solo lectura)
 * El acceso de lectura lo exige staticwebapp.config.json (rol "siro"); aqui se vuelve a comprobar.
 */
const { app } = require("@azure/functions");
const { obtenerStore } = require("../lib/store");
const { conCache } = require("../lib/cache");
const H = require("../lib/handlers");

let almacen = null;
function store() { if (!almacen) almacen = conCache(obtenerStore(), 4000, 20000); return almacen; }
// El almacenamiento se crea solo cuando hace falta: una clave incorrecta responde 401 aunque Cosmos este mal configurado
const perezoso = {
  getDoc: (...a) => store().getDoc(...a),
  putDoc: (...a) => store().putDoc(...a),
  putHist: (...a) => store().putHist(...a),
  queryHist: (...a) => store().queryHist(...a),
};

function respuesta(r) {
  return { status: r.status, body: r.cuerpo, headers: { "Content-Type": r.tipo, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } };
}

function tieneRol(req) {
  if (process.env.SIRO_SIN_AUTH === "1") return true;
  const h = req.headers.get("x-ms-client-principal");
  if (!h) return false;
  try {
    const p = JSON.parse(Buffer.from(h, "base64").toString("utf8"));
    return Array.isArray(p.userRoles) && p.userRoles.indexOf("siro") >= 0;
  } catch (e) { return false; }
}

function lectura(ruta, fn) {
  app.http("get_" + ruta, {
    methods: ["GET"], authLevel: "anonymous", route: ruta,
    handler: async (req) => {
      if (!tieneRol(req)) return respuesta({ status: 401, tipo: "text/plain; charset=utf-8", cuerpo: "No autorizado" });
      try { return respuesta(await fn(req)); }
      catch (e) { return respuesta({ status: 500, tipo: "text/plain; charset=utf-8", cuerpo: "Error interno" }); }
    },
  });
}

lectura("bd", () => H.textoDe(store(), "bd", null));
lectura("estados", () => H.textoDe(store(), "estados", H.CABECERA.estados));
lectura("eventos", () => H.textoDe(store(), "eventos", H.CABECERA.eventos));
lectura("reconocimientos", () => H.textoDe(store(), "acks", H.CABECERA.acks));
lectura("estado", () => H.estado(store(), Date.now()));
lectura("historial", (req) => H.historial(store(), {
  desde: req.query.get("desde") || "", hasta: req.query.get("hasta") || "", movil: req.query.get("movil") || "",
}, Date.now()));

app.http("ingest", {
  methods: ["POST"], authLevel: "anonymous", route: "ingest",
  handler: async (req, ctx) => {
    const clave = req.headers.get("x-siro-key");
    try {
      const cuerpo = await req.text();
      return respuesta(await H.ingest(perezoso, clave, process.env.SIRO_INGEST_KEY, cuerpo, Date.now()));
    } catch (e) {
      if (ctx && ctx.error) ctx.error("ingest: " + (e && e.stack ? e.stack : e));
      // La causa solo se muestra a quien presenta la clave correcta (nunca a un visitante anonimo)
      const causa = H.claveValida(clave, process.env.SIRO_INGEST_KEY) ? String((e && e.message) || e).slice(0, 300) : undefined;
      return respuesta({ status: 500, tipo: "application/json; charset=utf-8", cuerpo: JSON.stringify({ ok: false, error: "error interno", causa }) });
    }
  },
});

["reconocer", "leer"].forEach((ruta) => {
  app.http("post_" + ruta, {
    methods: ["POST"], authLevel: "anonymous", route: ruta,
    handler: async (req) => (tieneRol(req) ? respuesta(H.soloLectura()) : respuesta({ status: 401, tipo: "text/plain; charset=utf-8", cuerpo: "No autorizado" })),
  });
});
