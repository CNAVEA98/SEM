/*
 * SIRO Móviles · Reporte de subestaciones móviles (formato corporativo MLP)
 * (c) 2026 SIRO Móviles. Todos los derechos reservados.
 * Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes.
 *
 * Genera el reporte a partir de la API local del programa lector y lo deja listo
 * para imprimir o guardar como PDF (Ctrl+P > Guardar como PDF). Solo lectura.
 * Modo demostración: se activa solo si existe window.SIRO_DEMO (ver 03_Demo).
 */
(function () {
"use strict";

var DEMO = !!window.SIRO_DEMO;
var IMG = window.SIRO_IMG || {};
var MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
var COL = ["#007789","#F79417","#3C3C3B","#79BCB6","#87898C","#B5630A"];   // paleta MLP: teal, naranjo, grafito, menta, gris, ocre
var UMBRAL_I = 2;
var ES_MOVIL = /^SEM\s*\d+$/i;   // solo las SEM son moviles: la Sala 12 y las estaciones del STMG (o una nueva) no entran al reporte
var C_ATENCION = COL[1];   // naranjo MLP: fuera de criterio (un solo tono en todo el reporte)
var VREF_AT = 24;   // kV: tension normal de operacion del area mina en el lado de 23 kV (por las distancias se opera en 24 kV). La banda de ±5 % se mide sobre este valor.
var base = {bd: [], estado: null, moviles: []};

/* ------------------------------------------------------------------ utilidades */
function el(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
function num(v) { if (v == null || v === "") return null; var x = parseFloat(String(v).replace(",", ".")); return isNaN(x) ? null : x; }
function fmt(v, d) { return v == null ? "—" : v.toLocaleString("es-CL", {minimumFractionDigits: d, maximumFractionDigits: d}); }
function p2(n) { return (n < 10 ? "0" : "") + n; }
function splitCsv(l, sep) {
  if (l.indexOf('"') < 0) return l.split(sep);
  var out = [], cur = "", q = false;
  for (var i = 0; i < l.length; i++) {
    var ch = l.charAt(i);
    if (q) { if (ch === '"') { if (l.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur); return out;
}
function parseCsv(t) {
  var lines = String(t || "").replace(/^﻿/, "").split(/\r?\n/).filter(function (l) { return l.trim() && l.indexOf("sep=") !== 0; });
  if (!lines.length) return [];
  var sep = lines[0].indexOf(";") >= 0 ? ";" : ",";
  var h = splitCsv(lines[0], sep).map(function (s) { return s.trim(); });
  return lines.slice(1).map(function (l) { var c = splitCsv(l, sep), o = {}; h.forEach(function (k, i) { o[k] = (c[i] || "").trim(); }); return o; });
}
function fechaDe(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(s || ""); if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
}
function hhmm(d) { return d ? p2(d.getHours()) + ":" + p2(d.getMinutes()) : "—"; }
function fh(d) { return d ? p2(d.getDate()) + "-" + p2(d.getMonth() + 1) + "-" + d.getFullYear() + " " + hhmm(d) : "—"; }
function fhs(s, seg) { var d = fechaDe(s); return d ? p2(d.getDate()) + "-" + p2(d.getMonth() + 1) + "-" + d.getFullYear() + " " + hhmm(d) + (seg ? ":" + p2(d.getSeconds()) : "") : esc(s || "—"); }
function fechaSrv(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); }
function fhInput(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "T" + p2(d.getHours()) + ":" + p2(d.getMinutes()); }
function parseFh(t) {
  var m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})[ T]+(\d{1,2}):(\d{2})/.exec(t || ""); if (!m) return null;
  var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0);
  return isNaN(d.getTime()) ? null : d;
}
function prom(a) { var t = 0, i; for (i = 0; i < a.length; i++) t += a[i]; return t / a.length; }
/* Igual que en app.js: un 0 kV de un rele con comunicacion intermitente no baja la tension de la barra si los demas miden tension */
function promBarra(a) { var mx = Math.max.apply(null, a), b = a.filter(function (v) { return v >= mx * 0.5; }); return prom(b.length ? b : a); }
function durTxt(ms) {
  var s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return s + " s";
  var m = Math.round(s / 60); if (m < 90) return m + " min";
  var h = Math.floor(m / 60), mm = m % 60; if (h < 48) return h + " h" + (mm ? " " + mm + " min" : "");
  var d = Math.floor(h / 24); return d + " d " + (h % 24) + " h";
}
function get(url, cb) {
  if (DEMO) return window.SIRO_DEMO.get(url, cb);
  var x = new XMLHttpRequest();
  x.open("GET", url + (url.indexOf("?") < 0 ? "?" : "&") + "_=" + new Date().getTime(), true);
  x.onreadystatechange = function () { if (x.readyState === 4) cb(x.status === 200 ? null : new Error(url), x.responseText); };
  x.send();
}

/* ------------------------------------------------------------------ base de datos de móviles */
function construirBase() {
  var by = {}, ms = [];
  base.bd.forEach(function (r) {
    if (!r.movil || !ES_MOVIL.test(r.movil)) return;   // la Sala 12 y las estaciones del STMG no son moviles: no entran al reporte
    if (!by[r.movil]) { by[r.movil] = {id: r.movil, parron: r.parron || "", activa: (r.estado || "").toLowerCase().trim() === "activo", reles: []}; ms.push(by[r.movil]); }
    var med = (r.medicion || "VI").toUpperCase();
    by[r.movil].reles.push({int: r.interruptor, etq: nomKv(r.etiqueta || r.interruptor), kv: num(r.kv_ref) || 23, normal: (r.normal || "CERRADO").toUpperCase(),
      mideV: med.indexOf("V") >= 0, mideI: med.indexOf("I") >= 0, tapKv: num(r.tap_kv), tapPos: r.tap_pos, modelo: r.modelo});
  });
  ms.forEach(function (m) {
    m.main = m.reles.filter(function (r) { return r.int === "52-00"; })[0] || m.reles[0];
    m.tapKv = m.main ? m.main.tapKv : null; m.tapPos = m.main ? m.main.tapPos : "";
  });
  base.moviles = ms;
}
function nomKv(t) { return String(t || "").replace(/(\d)[.,](\d)\s*[kK][vV](?![a-zA-Z])/g, "$1,$2 kV").replace(/(\d)\s*[kK][vV](?![a-zA-Z])/g, "$1 kV"); }
function relDe(m, i) { return m.reles.filter(function (r) { return r.int === i; })[0]; }

/* ------------------------------------------------------------------ cálculo por móvil */
function serieDe(m, filas) {
  var f = filas.filter(function (h) { return h.movil === m.id; }), porTs = {};
  f.forEach(function (h) { (porTs[h.fecha_hora] = porTs[h.fecha_hora] || []).push(h); });
  var tss = Object.keys(porTs).sort(), s23 = [], s23d = [], s69 = [], sI = {}, kva = [], com = {n: tss.length, mal: 0};
  m.reles.forEach(function (r) { sI[r.int] = []; });
  tss.forEach(function (ts) {
    var t = fechaDe(ts), rows = porTs[ts], bus = [], q0 = null, mal = false;
    rows.forEach(function (h) {
      if (h.comunicacion !== "OK") { mal = true; return; }
      var r = relDe(m, h.interruptor); if (!r) return;
      var v = num(h.v_prom_kv);
      if (v != null && r.mideV) { if (r.kv >= 20) { if (h.interruptor === "52-00") s23.push({t: t, v: v}); } else bus.push(v); }
      if (h.interruptor === "52-00") q0 = h;
      var a = num(h.i_prom); if (a != null && r.mideI) sI[h.interruptor].push({t: t, v: a});
      if (h.interruptor === "52-00") { var k = num(h.s_kva); if (k != null) kva.push({t: t, v: k}); }
    });
    if (mal) com.mal++;
    if (bus.length) { var vb = promBarra(bus); s69.push({t: t, v: vb}); if (m.tapKv && q0 && q0.estado_52 === "CERRADO") s23d.push({t: t, v: vb * m.tapKv / 6.9}); }
  });
  var calc = !s23.length && s23d.length;
  var ult = {}; tss.forEach(function (ts) { porTs[ts].forEach(function (h) { ult[h.interruptor] = h; }); });
  return {tss: tss, s23: calc ? s23d : s23, calc: calc, s69: s69, sI: sI, kva: kva, com: com, ult: ult, ts: tss.length ? tss[tss.length - 1] : null};
}
function est(pts) {
  if (!pts || !pts.length) return null;
  var mn = pts[0], mx = pts[0], t = 0, i;
  for (i = 0; i < pts.length; i++) { if (pts[i].v < mn.v) mn = pts[i]; if (pts[i].v > mx.v) mx = pts[i]; t += pts[i].v; }
  return {min: mn.v, tmin: mn.t, max: mx.v, tmax: mx.t, avg: t / pts.length, n: pts.length};
}

/* ------------------------------------------------------------------ gráficos SVG */
function ticks(min, max, n) {
  var span = max - min || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), r = raw / mag;
  var st = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag, out = [], v = Math.ceil(min / st) * st;
  while (v <= max + st * 0.001) { out.push(v); v += st; }
  return out;
}
function grafico(series, o) {
  var pts = []; series.forEach(function (s) { pts = pts.concat(s.pts); });
  if (!pts.length) return '<div class="sin">Sin lecturas en el período</div>';
  var W = o.w || 360, H = o.h || 170, ml = 44, mr = 10, mt = 8, mb = 32, pw = W - ml - mr, ph = H - mt - mb;
  var vmin = Infinity, vmax = -Infinity;
  pts.forEach(function (p) { if (p.v < vmin) vmin = p.v; if (p.v > vmax) vmax = p.v; });
  if (o.nom) { vmin = Math.min(vmin, o.nom * 0.95); vmax = Math.max(vmax, o.nom * 1.05); }
  if (o.zero) vmin = Math.min(0, vmin);
  var pad = (vmax - vmin) * 0.08 || 1; vmax += pad; if (!o.zero || vmin < 0) vmin -= pad;
  var t0 = o.t0, t1 = o.t1; if (t1 <= t0) t1 = t0 + 1;
  function X(t) { return ml + (t - t0) / (t1 - t0) * pw; }
  function Y(v) { return mt + (1 - (v - vmin) / (vmax - vmin)) * ph; }
  var g = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Tahoma,Segoe UI,Arial,sans-serif" font-size="8">';
  ticks(vmin, vmax, 5).forEach(function (v) {
    var y = Y(v); g += '<line x1="' + ml + '" y1="' + y + '" x2="' + (W - mr) + '" y2="' + y + '" stroke="#d9dde0" stroke-width="0.6"/><text x="' + (ml - 4) + '" y="' + (y + 2.8) + '" text-anchor="end" fill="#555">' + fmt(v, o.d != null ? o.d : 1) + '</text>';
  });
  var span = t1 - t0, nt = 5, i, diaAnt = "";
  for (i = 0; i <= nt; i++) {
    var t = t0 + span * i / nt, d = new Date(t), x = X(t), dia = p2(d.getDate()) + "-" + p2(d.getMonth() + 1) + "-" + d.getFullYear(), verDia = dia !== diaAnt; diaAnt = dia;
    g += '<line x1="' + x + '" y1="' + mt + '" x2="' + x + '" y2="' + (mt + ph) + '" stroke="#eceff1" stroke-width="0.5"/><text x="' + x + '" y="' + (H - 16) + '" text-anchor="' + (i === nt ? "end" : "middle") + '" fill="#555">' + hhmm(d) + '</text><text x="' + x + '" y="' + (H - 6) + '" text-anchor="' + (i === nt ? "end" : "middle") + '" fill="#777" font-size="7">' + (verDia ? dia : "") + '</text>';
  }
  if (o.nom) [0.95, 1.05].forEach(function (k) { var y = Y(o.nom * k); g += '<line x1="' + ml + '" y1="' + y + '" x2="' + (W - mr) + '" y2="' + y + '" stroke="#3C3C3B" stroke-width="0.7" stroke-dasharray="3,2"/>'; });
  g += '<rect x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#999" stroke-width="0.6"/>';
  series.forEach(function (s) {
    var d = "", prev = null;
    s.pts.forEach(function (p) { d += (prev === null || p.t.getTime() - prev > (o.gap || 3 * 900000) ? "M" : "L") + X(p.t.getTime()).toFixed(1) + "," + Y(p.v).toFixed(1); prev = p.t.getTime(); });
    g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.w || 1.3) + '" stroke-linejoin="round"/>';
    if (s.pts.length === 1) g += '<circle cx="' + X(s.pts[0].t.getTime()) + '" cy="' + Y(s.pts[0].v) + '" r="1.8" fill="' + s.color + '"/>';
  });
  g += '<text x="4" y="' + (mt + 4) + '" fill="#555" font-size="8" font-weight="bold">' + esc(o.unit) + '</text></svg>';
  var leg = '<div class="leg">' + series.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>'; }).join("") + (o.nom ? '<span><i class="dash"></i>' + (o.nomTxt || '±5 % de ' + fmt(o.nom, 1) + ' kV') + '</span>' : "") + '</div>';
  return g + leg;
}

/* ------------------------------------------------------------------ eventos y alarmas */
function episodios(ev, acks, d0, d1) {
  var porK = {}, out = [];
  ev.slice().sort(function (a, b) { return a.fecha_hora < b.fecha_hora ? -1 : 1; }).forEach(function (e) { var k = e.movil + "|" + e.interruptor; (porK[k] = porK[k] || []).push(e); });
  Object.keys(porK).forEach(function (k) {
    var p = k.split("|"), m = base.moviles.filter(function (x) { return x.id === p[0]; })[0], r = m && relDe(m, p[1]), norm = r ? r.normal : "CERRADO", cur = null;
    porK[k].forEach(function (e) {
      if (e.a !== norm) { if (!cur) cur = {movil: p[0], int: p[1], pos: e.a, ini: e.fecha_hora, fin: null}; }
      else if (cur) { cur.fin = e.fecha_hora; out.push(cur); cur = null; }
    });
    if (cur) out.push(cur);
  });
  var ahora = new Date().getTime();
  out.forEach(function (x) {
    var di = fechaDe(x.ini), df = x.fin ? fechaDe(x.fin) : null, a = null, k, pre = x.movil + "|" + x.int + "|", best = 121000;
    for (k in acks) { if (k.indexOf(pre) !== 0) continue; var dd = fechaDe(k.substr(pre.length)); if (dd && di && Math.abs(dd.getTime() - di.getTime()) < best) { best = Math.abs(dd.getTime() - di.getTime()); a = acks[k]; } }
    x.ack = a; x.est = x.fin ? "Normalizada" : (a ? "Reconocida" : "Activa"); x.dur = di ? ((df ? df.getTime() : ahora) - di.getTime()) : null;
  });
  return out.filter(function (x) { var d = fechaDe(x.ini); return d && d >= d0 && d <= d1; }).sort(function (a, b) { return a.ini < b.ini ? 1 : -1; });
}

/* ------------------------------------------------------------------ construcción del documento */
function tabla(h, filas, o) {
  o = o || {};
  var wr = o.wrap || [];   // columnas con texto largo (se ajustan en varias lineas)
  return '<table class="dt"><thead><tr>' + h.map(function (x) { return '<th>' + x + '</th>'; }).join("") + '</tr></thead><tbody>' +
    (filas.length ? filas.map(function (f) { return '<tr>' + f.map(function (x, i) { return '<td' + (wr.indexOf(i) >= 0 ? ' class="w"' : "") + '>' + x + '</td>'; }).join("") + '</tr>'; }).join("") : '<tr><td colspan="' + h.length + '" class="c vacio">' + (o.vacio || "Sin registros en el período") + '</td></tr>') + '</tbody></table>';
}

function generar() {
  var d0 = parseFh(el("fd").value), d1 = parseFh(el("fh").value);
  var msg = el("msg");
  if (!d0 || !d1 || d1 <= d0) { msg.textContent = "Revise el rango: la fecha de inicio debe ser anterior a la de término."; return; }
  var sel = base.moviles.filter(function (m) { var c = el("mv_" + m.id.replace(/\W/g, "_")); return m.activa && c && c.checked; });
  if (!sel.length) { msg.textContent = "Seleccione al menos una móvil con comunicación."; return; }
  msg.textContent = "Generando el reporte…"; el("btnGen").disabled = true;
  var res = {hist: {}, ev: "", acks: "", estado: null}, pend = sel.length + 3, fallo = false;
  function listo() { if (--pend > 0) return; el("btnGen").disabled = false; if (fallo) { msg.textContent = "No se pudieron leer los datos. Verifique que el programa lector esté en ejecución y actualizado."; return; } msg.textContent = ""; armar(d0, d1, sel, res); }
  get("/api/eventos", function (e, t) { res.ev = e ? "" : t; listo(); });
  get("/api/reconocimientos", function (e, t) { res.acks = e ? "" : t; listo(); });
  get("/api/estado", function (e, t) { try { res.estado = e ? null : JSON.parse(t); } catch (x) { res.estado = null; } listo(); });
  sel.forEach(function (m) {
    get("/api/historial?movil=" + encodeURIComponent(m.id) + "&desde=" + encodeURIComponent(fechaSrv(d0)) + "&hasta=" + encodeURIComponent(fechaSrv(d1)), function (e, t) { if (e) fallo = true; res.hist[m.id] = e ? [] : parseCsv(t); listo(); });
  });
}

function armar(d0, d1, sel, res) {
  var ev = parseCsv(res.ev), acks = {};
  parseCsv(res.acks).forEach(function (r) { acks[r.movil + "|" + r.interruptor + "|" + r.desde] = {por: r.operador, t: r.fecha_hora}; });
  var t0 = d0.getTime(), t1 = d1.getTime(), cod = el("cod").value || "RP-SIRO-SEMS", rev = el("rev").value || "0", area = el("area").value || "";
  var datos = sel.map(function (m) { return {m: m, s: serieDe(m, res.hist[m.id] || [])}; });
  var evP = ev.filter(function (e) { var d = fechaDe(e.fecha_hora); return d && d >= d0 && d <= d1 && sel.some(function (m) { return m.id === e.movil; }); }).sort(function (a, b) { return a.fecha_hora < b.fecha_hora ? 1 : -1; });
  var alP = episodios(ev, acks, d0, d1).filter(function (x) { return sel.some(function (m) { return m.id === x.movil; }); });
  var etq = function (mv, i) { var m = base.moviles.filter(function (x) { return x.id === mv; })[0], r = m && relDe(m, i); return r ? r.etq : i; };
  var mesN = MESES[d1.getMonth()], anio = d1.getFullYear();
  var periodo = fh(d0) + " al " + fh(d1);
  var h = "";

  /* portada */
  h += '<section class="cover"><img class="bg" src="' + (IMG.portada || "") + '" alt=""><img class="logo" src="' + (IMG.logo || "") + '" alt="Los Pelambres · Antofagasta Minerals">' +
    '<div class="c-tit">Reporte SIRO SEMS</div>' + (DEMO ? '<div class="c-demo">Datos de demostración (lecturas de ejemplo)</div>' : '') + '<div class="c-l1"></div><div class="c-cod">' + esc(cod) + ' · Rev. ' + esc(rev) + '</div><div class="c-area">' + esc(area) + '</div><div class="c-l2"></div>' +
    '<div class="c-mes">' + mesN + '</div><div class="c-anio">' + anio + '</div></section>';

  /* ================= Cuerpo: resumen con indicadores, fichas por movil y maniobras ================= */
  var SEV = {aten: {n: 3, t: "Atención"}, obs: {n: 2, t: "Observación"}, info: {n: 1, t: "Informativo"}};
  var hall = [], sevMovil = {};
  function marcar(ids, sev) { ids.forEach(function (id) { if (!sevMovil[id] || SEV[sev].n > SEV[sevMovil[id]].n) sevMovil[id] = sev; }); }
  function agregar(sev, titulo, texto, accion, ids) { hall.push({sev: sev, titulo: titulo, texto: texto, accion: accion}); if (sev !== "info") marcar(ids || [], sev); }
  function listaY(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " y " + a[a.length - 1]; }
  function pct(n, d) { return d ? fmt(100 * n / d, 0) + " %" : "—"; }
  /* Tension por nivel: sobre +5 %, bajo -5 % (solo con la movil energizada) y la peor caida */
  function rango(pts, nom) {
    var o = {over: 0, under: 0, tot: 0, peor: null};
    pts.forEach(function (p) { if (p.v < 0.5 * nom) return; o.tot++; if (p.v > nom * 1.05) o.over++; else if (p.v < nom * 0.95) { o.under++; if (!o.peor || p.v < o.peor.v) o.peor = p; } });
    return o;
  }
  datos.forEach(function (x) {
    x.e23 = est(x.s.s23); x.e69 = est(x.s.s69); x.r23 = rango(x.s.s23, VREF_AT); x.r69 = rango(x.s.s69, 6.9);
    x.disp = x.s.com.n ? (x.s.com.n - x.s.com.mal) / x.s.com.n : null;
  });

  /* 1) Moviles sin lecturas */
  var sinL = datos.filter(function (x) { return !x.s.com.n; }).map(function (x) { return x.m.id; });
  if (sinL.length) agregar("aten", "Sin registros de medición", listaY(sinL) + (sinL.length > 1 ? " no registraron" : " no registró") + " lecturas completas durante el período, por lo que no es posible evaluar su operación.", "Verificar que la móvil esté energizada y que sus relés respondan a la consulta (ejecutar Diagnostico_SIRO_Moviles.bat).", sinL);

  /* 2) Aperturas con alarma sin reconocer al cierre. Una movil no tiene todos sus cubiculos cerrados (lo normal
        es tener 1 a 3 en servicio), por lo que un interruptor abierto no es por si mismo un hallazgo. */
  var sinAck = alP.filter(function (a) { return !a.fin && !a.ack; });
  if (sinAck.length) agregar("obs", sinAck.length === 1 ? "Alarma de apertura sin reconocer" : sinAck.length + " alarmas de apertura sin reconocer",
    sinAck.map(function (a) { return '<b>' + esc(a.movil) + ' · ' + esc(etq(a.movil, a.int)) + ':</b> abierto desde el ' + fhs(a.ini) + ' (' + durTxt(a.dur) + ').'; }).join("<br>"),
    "Reconocer la alarma en el dashboard y registrar el motivo de la apertura.", sinAck.map(function (a) { return a.movil; }));

  /* 3) Tension fuera de ±5 % sostenida (agrupada por nivel) y caidas puntuales */
  [["23 kV", "r23", VREF_AT, "en 23 kV"], ["6,9 kV", "r69", 6.9, "en la barra de 6,9 kV"]].forEach(function (n) {
    var sobre = datos.filter(function (x) { var r = x[n[1]]; return r.tot && r.over / r.tot >= 0.2; });
    if (sobre.length) {
      var peor = 0; sobre.forEach(function (x) { peor = Math.max(peor, x[n[1]].over / x[n[1]].tot); });
      var bajo69 = n[1] === "r23" && sobre.every(function (x) { return x.r69.tot && !x.r69.over && !x.r69.under; });
      var avs = sobre.map(function (x) { return (n[1] === "r23" ? x.e23 : x.e69).avg; });
      agregar(peor >= 0.5 ? "aten" : "obs", "Sobretensión sostenida " + n[3],
        "La tensión superó el límite de +5 % (" + fmt(n[2] * 1.05, 2) + " kV) en " + listaY(sobre.map(function (x) { return x.m.id + " (" + pct(x[n[1]].over, x[n[1]].tot) + " de las lecturas)"; })) + ". Los promedios del período estuvieron entre " + fmt(Math.min.apply(null, avs), 2) + " y " + fmt(Math.max.apply(null, avs), 2) + " kV.",
        n[1] === "r23" ? (bajo69 ? "Informar al operador de la red de 23 kV. La barra de 6,9 kV de estas móviles se mantuvo dentro de ±5 %: el tap compensa la diferencia y no se requiere maniobra en las móviles." : "Informar al operador de la red de 23 kV y evaluar la posición del tap.") : "Evaluar bajar un paso el tap del transformador.",
        []);
      sobre.forEach(function (x) { marcar([x.m.id], x[n[1]].over / x[n[1]].tot >= 0.5 ? "aten" : "obs"); });
    }
    var bajoS = datos.filter(function (x) { var r = x[n[1]]; return r.tot && r.under / r.tot >= 0.2; });
    if (bajoS.length) agregar("aten", "Subtensión sostenida " + n[3],
      "La tensión estuvo bajo el límite de −5 % (" + fmt(n[2] * 0.95, 2) + " kV) en " + listaY(bajoS.map(function (x) { return x.m.id + " (" + pct(x[n[1]].under, x[n[1]].tot) + " de las lecturas)"; })) + ".", "Evaluar subir un paso el tap y revisar la carga de la móvil.", bajoS.map(function (x) { return x.m.id; }));
    datos.forEach(function (x) {
      var r = x[n[1]]; if (!r.under || (r.tot && r.under / r.tot >= 0.2)) return;
      agregar("obs", "Caída de tensión puntual en " + x.m.id + " (" + n[0] + ")", "Mínimo de " + fmt(r.peor.v, 2) + " kV (" + fmt(100 * (r.peor.v / n[2] - 1), 1) + " %) el " + fh(r.peor.t) + "; " + r.under + (r.under === 1 ? " lectura" : " lecturas") + " bajo el límite de −5 %.", "Contrastar con el registro de eventos y la oscilografía del relé a esa hora.", [x.m.id]);
    });
  });

  /* 4) Comunicacion con los reles (agrupada por severidad) */
  ["aten", "obs"].forEach(function (sv) {
    var g = datos.filter(function (x) { return x.disp != null && x.disp < 0.95 && (sv === "aten" ? x.disp < 0.8 : x.disp >= 0.8); });
    if (!g.length) return;
    agregar(sv, "Disponibilidad de comunicación bajo la meta de 95 %",
      listaY(g.map(function (x) { return x.m.id + ": " + fmt(100 * x.disp, 1) + " % (" + x.s.com.mal + " de " + x.s.com.n + " lecturas con algún relé sin respuesta)"; })) + ". Sus indicadores se calculan con menos datos y deben leerse con cautela.",
      "Revisar el enlace de comunicación de los relés (red OT, switch y cableado).", g.map(function (x) { return x.m.id; }));
  });

  hall.sort(function (a, b) { return SEV[b.sev].n - SEV[a.sev].n; });
  var nA = hall.filter(function (x) { return x.sev === "aten"; }).length, nO = hall.filter(function (x) { return x.sev === "obs"; }).length;
  function chip(sev) { return '<span class="sv sev-' + (sev || "ok") + '">' + (sev ? SEV[sev].t : "Normal") + '</span>'; }

  /* Indicadores de la flota */
  function enBanda(k) { var t = 0, f = 0; datos.forEach(function (x) { t += x[k].tot; f += x[k].over + x[k].under; }); return t ? (t - f) / t : null; }
  function sostenida(k) { return datos.some(function (x) { var r = x[k]; return r.tot && (r.over + r.under) / r.tot >= 0.2; }); }
  var conL = datos.filter(function (x) { return x.s.com.n; }), dispP = conL.length ? prom(conL.map(function (x) { return x.disp; })) : null;
  var b23 = enBanda("r23"), b69 = enBanda("r69");
  var sinCom = base.moviles.filter(function (m) { return !m.activa; }).map(function (m) { return m.id; });
  function salidas(x) {   // alimentadores (sin la entrada ni el 52-01) segun su ultimo estado leido
    var o = {cer: [], abi: []};
    x.m.reles.forEach(function (r) {
      if (r === x.m.main || r.int === "52-01") return;
      var u = x.s.ult[r.int]; if (!u || u.comunicacion !== "OK") return;
      if (u.estado_52 === "CERRADO") o.cer.push(r); else if (u.estado_52 === "ABIERTO") o.abi.push(r);
    });
    return o;
  }
  var nCer = 0, nAli = 0; datos.forEach(function (x) { var o = salidas(x); x.sal = o; nCer += o.cer.length; nAli += o.cer.length + o.abi.length; });
  var epi = {}; alP.forEach(function (a) { epi[a.movil + "|" + a.int + "|" + a.ini] = a; });
  var evA = evP.slice().sort(function (a, b) { return a.fecha_hora < b.fecha_hora ? -1 : 1; });
  function kpi(valor, etiqueta, sub, estado) { return '<div class="kpi ' + (estado || "") + '"><b>' + valor + '</b><span>' + etiqueta + '</span><small>' + sub + '</small></div>'; }

  /* Barras de indicador (SVG): banda de ±5 % con rango y promedio; disponibilidad con la meta de 95 % */
  function barraV(e, r, nom) {
    if (!e) return '<span class="nd">Sin datos</span>';
    var lo = nom * 0.9, hi = nom * 1.1, W = 160, H = 16;
    function X(v) { return Math.max(1, Math.min(W - 1, (v - lo) / (hi - lo) * W)); }
    var fueraB = r.tot && (r.over + r.under) / r.tot >= 0.2, c = fueraB ? C_ATENCION : COL[0];
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="5" width="' + W + '" height="6" rx="3" fill="#eceeef"/>' +
      '<rect x="' + X(nom * 0.95) + '" y="5" width="' + (X(nom * 1.05) - X(nom * 0.95)) + '" height="6" fill="#cfe7e2"/>' +
      '<line x1="' + X(nom) + '" y1="3" x2="' + X(nom) + '" y2="13" stroke="#87898C" stroke-width=".8"/>' +
      '<line x1="' + X(e.min) + '" y1="8" x2="' + X(e.max) + '" y2="8" stroke="#3C3C3B" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="' + X(e.avg) + '" cy="8" r="3.6" fill="' + c + '" stroke="#fff" stroke-width="1"/></svg>';
  }
  function barraP(v, meta) {
    if (v == null) return '<span class="nd">Sin datos</span>';
    var W = 160, c = v < meta ? C_ATENCION : COL[0];
    return '<svg viewBox="0 0 ' + W + ' 16" width="100%" height="16" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="5" width="' + W + '" height="6" rx="3" fill="#eceeef"/><rect x="0" y="5" width="' + (W * v).toFixed(1) + '" height="6" rx="3" fill="' + c + '"/>' +
      '<line x1="' + W * meta + '" y1="2" x2="' + W * meta + '" y2="14" stroke="#3C3C3B" stroke-width=".9"/></svg>';
  }

  h += '<div class="cuerpo">';
  h += '<div class="ficha-p"><span><b>Período</b> ' + periodo + '</span><span><b>Móviles</b> ' + sel.map(function (m) { return esc(m.id); }).join(", ") + '</span><span><b>Emitido</b> ' + fh(new Date()) + '</span></div>';

  /* 1. Resumen del periodo */
  h += '<h2>Resumen del período</h2>';
  h += '<div class="kpis">' +
    kpi(conL.length + '<i> de ' + base.moviles.length + '</i>', "Móviles con datos", sinCom.length ? listaY(sinCom) + " sin comunicación" : "en el período", sinCom.length ? "mal" : "bien") +
    kpi(dispP == null ? "—" : fmt(100 * dispP, 1) + '<i> %</i>', "Comunicación", "disponibilidad · meta 95 %", dispP == null ? "" : (dispP < 0.95 ? "mal" : "bien")) +
    kpi(b23 == null ? "—" : fmt(100 * b23, 0) + '<i> %</i>', "23 kV en banda", "lecturas en 24 kV ±5 %", b23 == null ? "" : (sostenida("r23") ? "mal" : "bien")) +
    kpi(b69 == null ? "—" : fmt(100 * b69, 0) + '<i> %</i>', "6,9 kV en banda", "lecturas en 6,9 kV ±5 %", b69 == null ? "" : (sostenida("r69") ? "mal" : "bien")) +
    kpi(String(evA.length), "Maniobras", "en el período", "") +
    kpi(nCer + '<i> de ' + nAli + '</i>', "Alimentadores en servicio", "cerrados al cierre", "") + '</div>';
  var sint = "Entre el " + periodo.replace(" al ", " y el ") + " se supervisaron " + (datos.length === 1 ? "la móvil " + sel[0].id : datos.length + " de las " + base.moviles.length + " subestaciones móviles") + "" + (sinCom.length ? "; " + listaY(sinCom) + (sinCom.length === 1 ? " no tiene" : " no tienen") + " comunicación con el sistema" : "") + ". ";
  sint += nA || nO ? "Se " + (nA + nO === 1 ? "identifica " : "identifican ") + (nA ? nA + (nA === 1 ? " condición que requiere atención" : " condiciones que requieren atención") : "") + (nA && nO ? " y " : "") + (nO ? nO + (nO === 1 ? " observación" : " observaciones") : "") + ", detalladas a continuación con su acción recomendada. "
    : "La operación fue normal: sin condiciones que requieran atención. ";
  if (dispP != null) sint += "La disponibilidad de comunicación promedió " + fmt(100 * dispP, 1) + " %";
  if (b23 != null && b69 != null) sint += (dispP != null ? "; el " : "El ") + fmt(100 * b23, 0) + " % de las lecturas de 23 kV y el " + fmt(100 * b69, 0) + " % de las de 6,9 kV estuvieron dentro de su banda (24 kV y 6,9 kV, ±5 %)";
  sint += ". Se " + (evA.length === 1 ? "registró 1 maniobra." : "registraron " + evA.length + " maniobras.");
  h += '<p class="sint">' + sint + '</p>';
  h += '<h3>Hallazgos y acciones</h3>';
  h += hall.length ? '<ol class="hall">' + hall.map(function (x) {
    return '<li class="sev-' + x.sev + '"><div class="hh"><b>' + esc(x.titulo) + '</b>' + chip(x.sev) + '</div><p>' + x.texto + '</p><p class="acc"><b>Acción</b> ' + esc(x.accion) + '</p></li>';
  }).join("") + '</ol>' : '<p class="sint">Sin hallazgos en el período.</p>';

  /* 2. Indicadores por movil (una ficha por movil en lugar de tablas de valores) */
  h += '<div class="sec"><h2>Indicadores por móvil</h2><p class="lead">La barra de tensión muestra la banda de ±5 % (franja menta: 22,80 a 25,20 kV sobre la referencia de 24 kV del área mina; 6,56 a 7,25 kV en 6,9 kV), el rango del período (trazo) y el promedio (punto). La barra de comunicación marca la meta de 95 %. Naranjo: fuera de criterio.</p><div class="mvs">';
  h += datos.map(function (x) {
    var m = x.m, s = x.s, ei = est(s.sI[m.main.int]), ek = est(s.kva);
    var cer = x.sal.cer.map(function (r) { var e = est(s.sI[r.int]); return esc(r.etq) + (e && e.max >= UMBRAL_I ? " (" + fmt(e.max, 0) + " A máx.)" : " (sin carga)"); });
    var abi = x.sal.abi.map(function (r) { return esc(r.etq); });
    function filaV(nombre, e, r, nom) {
      return '<tr><th>' + nombre + '</th><td class="v">' + (e ? fmt(e.avg, 2) + ' kV' : '—') + '</td><td class="g">' + barraV(e, r, nom) + '</td></tr>' +
        (e ? '<tr class="d"><td></td><td colspan="2">Rango ' + fmt(e.min, 2) + '–' + fmt(e.max, 2) + ' kV · ' + pct(r.over + r.under, r.tot) + ' fuera de banda</td></tr>' : '');
    }
    return '<div class="mv"><div class="mv-h"><b>' + esc(m.id) + '</b><span>' + esc(m.parron) + (m.tapPos ? ' · TAP ' + esc(m.tapPos) : '') + '</span>' + chip(sevMovil[m.id]) + '</div><table class="mvt">' +
      filaV("Tensión 23 kV" + (s.calc ? "*" : ""), x.e23, x.r23, VREF_AT) + filaV("Tensión 6,9 kV", x.e69, x.r69, 6.9) +
      '<tr><th>Comunicación</th><td class="v">' + (x.disp == null ? '—' : fmt(100 * x.disp, 1) + ' %') + '</td><td class="g">' + barraP(x.disp, 0.95) + '</td></tr>' +
      '<tr class="sep"><th>Carga máxima</th><td class="v">' + (ei ? fmt(ei.max, 0) + ' A' : '—') + '</td><td>' + (ek ? fmt(ek.max, 0) + ' kVA' : '') + (ei ? ' · ' + p2(ei.tmax.getDate()) + '-' + p2(ei.tmax.getMonth() + 1) + ' ' + hhmm(ei.tmax) : '') + '</td></tr>' +
      '<tr><th>En servicio</th><td colspan="2">' + (cer.length ? cer.join(", ") : "Ninguno") + '</td></tr>' +
      '<tr><th>Abiertos</th><td colspan="2" class="gris">' + (abi.length ? abi.join(", ") : "Ninguno") + '</td></tr>' +
      '</table></div>';
  }).join("") + '</div>';
  if (datos.some(function (x) { return x.s.calc; })) h += '<p class="pie">* Calculada desde la barra de 6,9 kV con la relación del tap en servicio (la móvil no tiene TP en 23 kV).</p>';
  h += '</div>';

  /* 3. Maniobras: una sola cronologia que explica cada cambio */
  h += '<div class="sec"><h2>Registro de maniobras</h2><p class="lead">' + (evA.length ? evA.length + (evA.length === 1 ? " cambio" : " cambios") + " de posición de interruptores, en orden cronológico." : "") + '</p>';
  h += tabla(["Fecha y hora", "Móvil", "Interruptor", "Maniobra", "Detalle"], evA.slice(-200).map(function (e) {
    var a = epi[e.movil + "|" + e.interruptor + "|" + e.fecha_hora], sig;
    if (e.a === "CERRADO") sig = "Cierre: queda en servicio.";
    else if (a) sig = "Apertura. " + (a.fin ? "Cerrado " + (String(a.fin).substr(0, 10) === String(a.ini).substr(0, 10) ? "a las " + hhmm(fechaDe(a.fin)) : "el " + fhs(a.fin)) + " (" + durTxt(a.dur) + " abierto)." : "Sigue abierto al cierre (" + durTxt(a.dur) + ")" + (a.ack ? "; alarma reconocida." : "; <b>alarma sin reconocer</b>."));
    else sig = "Apertura.";
    return [fhs(e.fecha_hora, true), esc(e.movil), esc(etq(e.movil, e.interruptor)), esc(String(e.de).toLowerCase()) + " → " + esc(String(e.a).toLowerCase()), sig];
  }), {wrap: [4], vacio: "Sin maniobras en el período."});
  if (evA.length > 200) h += '<p class="pie">Se muestran las 200 maniobras más recientes de ' + evA.length + '.</p>';
  h += '</div>';

  /* Anexo opcional: graficos (tension en % del nominal, para comparar ambos niveles en una escala) */
  if (el("anx") && el("anx").checked) {
    h += '<div class="sec nueva"><h2 class="plano">Anexo · Tendencias por móvil</h2><p class="lead">Tensión de ambos niveles en porcentaje del nominal, con la banda de ±5 %, y corriente de los interruptores con carga.</p>';
    datos.forEach(function (x) {
      var m = x.m, s = x.s;
      var sv = [{name: "23 kV" + (s.calc ? " (calculada)" : ""), color: COL[0], pts: s.s23.map(function (p) { return {t: p.t, v: 100 * p.v / VREF_AT}; })}, {name: "6,9 kV", color: COL[1], pts: s.s69.map(function (p) { return {t: p.t, v: 100 * p.v / 6.9}; })}];
      var si = m.reles.map(function (r, i) { return {name: r.etq + (r === m.main ? " (entrada)" : ""), color: COL[i % COL.length], w: r === m.main ? 1.8 : 1.2, pts: s.sI[r.int] || []}; }).filter(function (q) { var e = est(q.pts); return e && e.max >= UMBRAL_I; });
      h += '<div class="anx"><div class="mv-h"><b>' + esc(m.id) + '</b><span>' + esc(m.parron) + (m.tapPos ? ' · TAP ' + esc(m.tapPos) : '') + '</span>' + chip(sevMovil[m.id]) + '</div><div class="g2"><div><h4>Tensión [% del nominal]</h4>' + grafico(sv, {t0: t0, t1: t1, unit: "%", nom: 100, nomTxt: "±5 %", d: 0, w: 330, h: 170}) +
        '</div><div><h4>Corriente [A]</h4>' + grafico(si, {t0: t0, t1: t1, unit: "A", zero: true, d: 0, w: 330, h: 170}) + '</div></div></div>';
    });
    h += '</div>';
  }

  var ahoraG = new Date();
  h += '<div class="generado">Informe generado automáticamente por SIRO Móviles el ' + p2(ahoraG.getDate()) + '-' + p2(ahoraG.getMonth() + 1) + '-' + ahoraG.getFullYear() + ' a las ' + hhmm(ahoraG) + ' h. Criterios: banda de tensión ±5 % sobre 24 kV (lado de 23 kV, tensión normal del área mina) y sobre 6,9 kV; condición sostenida desde el 20 % de las lecturas (Atención desde el 50 %); meta de comunicación 95 % (Atención bajo 80 %).</div>';
  h += '</div>';
  el("doc").innerHTML = h;
  cabeceraPagina(cod, rev);
  document.title = "Reporte SIRO SEMS " + p2(d1.getDate()) + "-" + p2(d1.getMonth() + 1) + "-" + d1.getFullYear();
}
function cabeceraPagina(cod, rev) {
  var st = el("hdrpag");
  if (!st) { st = document.createElement("style"); st.id = "hdrpag"; document.getElementsByTagName("head")[0].appendChild(st); }
  var txt = "Reporte SIRO SEMS \u00B7 " + cod + " \u00B7 Rev. " + rev;
  st.textContent = "@media print{@page{@top-left{content:url(\"" + (IMG.logoh || "") + "\");width:40%;vertical-align:bottom;border-bottom:.75pt solid #007789;padding-bottom:1.5mm}" +
    "@top-right{content:\"" + txt.replace(/["\\]/g, "") + "\";width:60%;vertical-align:bottom;text-align:right;font:bold 10pt Arial,sans-serif;color:#444;border-bottom:.75pt solid #007789;padding-bottom:2.5mm}}" +
    "@page cover{@top-left{content:none;border:0}@top-right{content:none;border:0}}}";
}

/* ------------------------------------------------------------------ controles */
function preset(horas) { var h = new Date(), d = new Date(h.getTime() - horas * 3600000); el("fd").value = fhInput(d); el("fh").value = fhInput(h); }
function iniciar() {
  preset(24);
  el("p24").addEventListener("click", function () { preset(24); });
  el("p7").addEventListener("click", function () { preset(24 * 7); });
  el("p12").addEventListener("click", function () { preset(12); });
  el("btnGen").addEventListener("click", generar);
  el("btnPdf").addEventListener("click", function () { window.print(); });
  get("/api/bd", function (e, t) {
    if (e) { el("msg").textContent = "No se pudo leer la configuración. Abra el reporte desde el dashboard con el programa lector en ejecución."; return; }
    base.bd = parseCsv(t); construirBase();
    el("mvs").innerHTML = base.moviles.map(function (m) { var id = "mv_" + m.id.replace(/\W/g, "_"); return '<label class="' + (m.activa ? "" : "off") + '"><input type="checkbox" id="' + id + '"' + (m.activa ? " checked" : " disabled") + '> ' + esc(m.id) + '</label>'; }).join("");
    generar();
  });
}
iniciar();
})();
