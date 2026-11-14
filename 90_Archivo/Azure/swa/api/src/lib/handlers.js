"use strict";
/*
 * Logica de la API de SIRO Moviles en Azure (sin dependencias de Azure: se prueba sola).
 * Cada funcion devuelve {status, tipo, cuerpo}. Replica los puntos de la API del lector local
 * para que el dashboard (app.js) funcione sin cambios:  /api/bd, /estados, /eventos, /reconocimientos, /estado, /historial.
 * Solo lectura: el reconocimiento y la lectura manual no existen en la nube.
 */
const crypto = require("crypto");

const COLUMNAS = "fecha_hora;movil;interruptor;nivel;modelo;ip;comunicacion;estado_52;energizada;v_prom_kv;contact_input;ia;ib;ic;ig;in;i_prom;vab;vbc;vca;v_prom_ll;p_kw;q_kvar;s_kva;fp";
const CABECERA = {
  eventos: "fecha_hora;movil;interruptor;de;a",
  acks: "fecha_hora;movil;interruptor;desde;operador",
  estados: "movil;interruptor;estado;desde;cambio;consulta;com;coherencia",
};
const SECCIONES = ["bd", "estados", "estado", "eventos", "acks"];
const MAX_SECCION = 300000;      // caracteres por seccion
const MAX_HIST_LINEAS = 3000;    // lineas de historial por envio
const TTL_HIST_SEG = 7 * 86400;  // las lecturas se conservan 7 dias
const RE_FECHA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const RE_LINEA = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2});([A-Za-z0-9 ._-]{1,20});([A-Za-z0-9._-]{1,12});/;
const RE_IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

const T = (status, tipo, cuerpo) => ({ status, tipo, cuerpo });
const TXT = "text/plain; charset=utf-8";
const JSN = "application/json; charset=utf-8";

// Defensa en profundidad: ninguna direccion IPv4 se guarda en la nube (el exportador ya las reemplaza por un codigo)
function sinIp(s) { return s.replace(RE_IPV4, "ip-oculta"); }

function claveValida(recibida, esperada) {
  if (!esperada || typeof recibida !== "string" || !recibida) return false;
  const a = crypto.createHash("sha256").update(recibida).digest();
  const b = crypto.createHash("sha256").update(esperada).digest();
  return crypto.timingSafeEqual(a, b);
}

/* ---- fecha del reloj de la red OT (cadenas locales "AAAA-MM-DD HH:mm:ss", sin zona horaria) ---- */
function aMs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(s || "");
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null;
}
function p2(n) { return (n < 10 ? "0" : "") + n; }
function deMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/* Hora local de la sala (por defecto America/Santiago; configurable con SIRO_TZ) a partir de un instante UTC.
   Los relojes de la OT llegan como texto local sin zona horaria: comparar con esto da la edad real del dato. */
const TZ = process.env.SIRO_TZ || "America/Santiago";
const GRACIA_S = 30 * 60; // con OneDrive/Power Automate de por medio el dato llega cada 5 min y con minutos de demora
function localMs(ms, tz) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz || TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ms));
  const g = (t) => +p.find((x) => x.type === t).value;
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
}

function esManual(o) { return o && (o.carga_manual === true || o.carga_manual === "1" || o.carga_manual === 1); }

/* Acepta el cuerpo tal como lo entregue el emisor: JSON limpio, con marca BOM, como contenido binario de Power Automate
   ({"$content-type": "...", "$content": "<base64>"}) o como texto JSON dentro de otro JSON. */
function leerCuerpo(texto) {
  let b = JSON.parse(texto.replace(/^﻿/, "").trim());
  if (b && typeof b === "object" && !Array.isArray(b) && typeof b["$content"] === "string") {
    b = JSON.parse(Buffer.from(b["$content"], "base64").toString("utf8").replace(/^﻿/, "").trim());
  }
  if (typeof b === "string") b = JSON.parse(b.replace(/^﻿/, "").trim());
  return b;
}

/* ---------------------------------------------------------------- ingesta */
async function ingest(store, cabClave, claveEsperada, cuerpoTexto, ahoraMs) {
  if (!claveEsperada) return T(503, JSN, '{"ok":false,"error":"ingesta no configurada"}');
  if (!claveValida(cabClave, claveEsperada)) return T(401, JSN, '{"ok":false,"error":"clave invalida"}');
  if (typeof cuerpoTexto !== "string" || cuerpoTexto.length > 2000000) return T(413, JSN, '{"ok":false,"error":"cuerpo demasiado grande"}');
  let b;
  try { b = leerCuerpo(cuerpoTexto); } catch (e) {
    // La clave ya se valido: se puede decir que llego (largo y primeros caracteres imprimibles), para depurar el origen del envio
    return T(400, JSN, JSON.stringify({ ok: false, error: "json invalido", bytes: cuerpoTexto.length, inicio: cuerpoTexto.slice(0, 40).replace(/[^\x20-\x7E]/g, "?") }));
  }
  if (!b || typeof b !== "object" || b.v !== 1) return T(400, JSN, '{"ok":false,"error":"version no soportada"}');

  const secc = b.secciones && typeof b.secciones === "object" ? b.secciones : {};
  const cola = [];
  for (const k of Object.keys(secc)) {
    if (SECCIONES.indexOf(k) < 0) return T(400, JSN, '{"ok":false,"error":"seccion desconocida"}');
    const v = secc[k];
    if (typeof v !== "string" || v.length > MAX_SECCION) return T(400, JSN, '{"ok":false,"error":"seccion invalida"}');
    if (k === "estado") {
      try { const o = JSON.parse(v); if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("x"); }
      catch (e) { return T(400, JSN, '{"ok":false,"error":"estado invalido"}'); }
    }
    cola.push([k, sinIp(v)]);
  }

  const filas = [];
  const hist = Array.isArray(b.historial) ? b.historial : [];
  if (hist.length > MAX_HIST_LINEAS) return T(400, JSN, '{"ok":false,"error":"demasiadas lineas de historial"}');
  for (const linea of hist) {
    if (typeof linea !== "string" || linea.length > 600) return T(400, JSN, '{"ok":false,"error":"linea invalida"}');
    const m = RE_LINEA.exec(linea);
    if (!m) return T(400, JSN, '{"ok":false,"error":"linea de historial invalida"}');
    filas.push({ id: `${m[2]}|${m[3]}|${m[1]}`, f: m[1], m: m[2], linea: sinIp(linea) });
  }

  // Un estado mas antiguo no pisa a uno mas nuevo (OneDrive puede entregar los archivos en desorden: rapido.json y lento.json
  // llevan ambos una instantanea). La carga manual se acepta siempre. El reloj de la red OT va en el estado (campo "ahora").
  let omitido = false;
  const iEst = cola.findIndex((c) => c[0] === "estado");
  if (iEst >= 0) {
    try {
      const nuevo = JSON.parse(cola[iEst][1]);
      const previo = await store.getDoc("estado");
      if (previo && !esManual(nuevo)) {
        const viejo = JSON.parse(previo.texto);
        const a = aMs(nuevo.ahora), z = aMs(viejo.ahora);
        if (a != null && z != null && a < z && !esManual(viejo)) omitido = true;
      }
    } catch (e) { /* si el estado previo no se puede leer, se guarda el nuevo */ }
  }
  const aGuardar = omitido ? cola.filter((c) => c[0] !== "estado" && c[0] !== "estados") : cola;
  for (const [k, v] of aGuardar) await store.putDoc(k, v, ahoraMs);
  if (filas.length) await store.putHist(filas, TTL_HIST_SEG);
  return T(200, JSN, JSON.stringify({ ok: true, secciones: aGuardar.length, historial: filas.length, estado_omitido: omitido }));
}

/* ---------------------------------------------------------------- lectura */
async function textoDe(store, id, cabecera) {
  const d = await store.getDoc(id);
  if (!d) return cabecera ? T(200, TXT, cabecera) : T(503, TXT, "Sin datos todavia");
  return T(200, TXT, d.texto);
}

async function estado(store, ahoraMs) {
  const d = await store.getDoc("estado");
  if (!d) return T(503, TXT, "Sin datos todavia");
  let o;
  try { o = JSON.parse(d.texto); } catch (e) { return T(503, TXT, "Estado ilegible"); }
  const base = aMs(o.ahora);
  const hace = Math.max(0, Math.round((ahoraMs - d.recibido) / 1000));
  // Carga manual (corte copiado a mano): la hora de la sala queda congelada en el corte y los estados no envejecen.
  // Envio continuo: edad_dato_s = demora real del dato (hora local de la sala menos la hora con que se genero). La hora de la sala
  // se mantiene tal como se envio durante el margen de gracia (asi las tarjetas no parpadean a "sin comunicacion" entre envios);
  // pasado el margen sigue corriendo y los estados pasan a "sin comunicacion".
  if (base != null && !esManual(o)) {
    const ahoraLocal = localMs(ahoraMs);
    const edad = Math.max(0, Math.round((ahoraLocal - base) / 1000));
    o.edad_dato_s = edad;
    if (edad > GRACIA_S) o.ahora = deMs(ahoraLocal);
  }
  o.recibido_hace = hace;
  o.solo_lectura = true;
  o.nube = true;
  o.leyendo = false;
  return T(200, JSN, JSON.stringify(o));
}

async function historial(store, params, ahoraMs) {
  const doc = await store.getDoc("estado");
  let ahoraOt = localMs(ahoraMs);
  if (doc) {
    try {
      const o = JSON.parse(doc.texto), b = aMs(o.ahora);
      if (b != null && esManual(o)) ahoraOt = b;
    } catch (e) { /* usa la hora local de la sala */ }
  }
  let l0, l1;
  const d = params.desde, h = params.hasta;
  if (d && h) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(d) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(h)) return T(400, TXT, "Rango invalido");
    let a = aMs(d + ":00"), z = aMs(h + ":59");
    if (z <= a) return T(400, TXT, "Rango invalido");
    if (z - a > 62 * 86400000) a = z - 62 * 86400000;
    l0 = deMs(a); l1 = deMs(z);
  } else {
    l0 = deMs(ahoraOt - 86400000); l1 = deMs(ahoraOt);
  }
  const movil = params.movil && /^[A-Za-z0-9 ._-]{1,20}$/.test(params.movil) ? params.movil : "";
  const lineas = await store.queryHist(l0, l1, movil, 100000);
  return T(200, TXT, [COLUMNAS].concat(lineas).join("\n"));
}

function soloLectura() { return T(403, JSN, '{"ok":false,"error":"solo lectura en la nube"}'); }

module.exports = {
  ingest, estado, historial, textoDe, soloLectura, claveValida, sinIp, aMs, deMs, localMs, GRACIA_S,
  CABECERA, COLUMNAS, TTL_HIST_SEG, RE_FECHA,
};
