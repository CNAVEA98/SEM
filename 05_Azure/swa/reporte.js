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
var COL = ["#007789","#F79417","#4470C3","#7a8087","#3a9c6e","#c0392b"];
var UMBRAL_I = 2;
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
    if (!r.movil || r.movil === "Sala 12") return;   // la Sala 12 no es una movil: no entra al reporte
    if (!by[r.movil]) { by[r.movil] = {id: r.movil, parron: r.parron || "", activa: (r.estado || "").toLowerCase().trim() === "activo", reles: []}; ms.push(by[r.movil]); }
    var med = (r.medicion || "VI").toUpperCase();
    by[r.movil].reles.push({int: r.interruptor, etq: r.etiqueta || r.interruptor, kv: num(r.kv_ref) || 23, normal: (r.normal || "CERRADO").toUpperCase(),
      mideV: med.indexOf("V") >= 0, mideI: med.indexOf("I") >= 0, tapKv: num(r.tap_kv), tapPos: r.tap_pos, modelo: r.modelo});
  });
  ms.forEach(function (m) {
    m.main = m.reles.filter(function (r) { return r.int === "52-00"; })[0] || m.reles[0];
    m.tapKv = m.main ? m.main.tapKv : null; m.tapPos = m.main ? m.main.tapPos : "";
  });
  base.moviles = ms;
}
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
    if (bus.length) { var vb = prom(bus); s69.push({t: t, v: vb}); if (m.tapKv && q0 && q0.estado_52 === "CERRADO") s23d.push({t: t, v: vb * m.tapKv / 6.9}); }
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
function fuera(pts, nom) {
  var n = 0, tot = 0;
  pts.forEach(function (p) { if (p.v >= 0.5 * nom) { tot++; if (Math.abs(p.v - nom) / nom > 0.05) n++; } });
  return {n: n, tot: tot};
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
    var y = Y(v); g += '<line x1="' + ml + '" y1="' + y + '" x2="' + (W - mr) + '" y2="' + y + '" stroke="#d9dde0" stroke-width="0.6"/><text x="' + (ml - 4) + '" y="' + (y + 2.8) + '" text-anchor="end" fill="#555">' + fmt(v, o.d || 1) + '</text>';
  });
  var span = t1 - t0, nt = 5, i;
  for (i = 0; i <= nt; i++) {
    var t = t0 + span * i / nt, d = new Date(t), x = X(t);
    g += '<line x1="' + x + '" y1="' + mt + '" x2="' + x + '" y2="' + (mt + ph) + '" stroke="#eceff1" stroke-width="0.5"/><text x="' + x + '" y="' + (H - 16) + '" text-anchor="middle" fill="#555">' + hhmm(d) + '</text><text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle" fill="#777" font-size="7">' + p2(d.getDate()) + "-" + p2(d.getMonth() + 1) + "-" + d.getFullYear() + '</text>';
  }
  if (o.nom) [0.95, 1.05].forEach(function (k) { var y = Y(o.nom * k); g += '<line x1="' + ml + '" y1="' + y + '" x2="' + (W - mr) + '" y2="' + y + '" stroke="#c0392b" stroke-width="0.7" stroke-dasharray="3,2"/>'; });
  g += '<rect x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#999" stroke-width="0.6"/>';
  series.forEach(function (s) {
    var d = "", prev = null;
    s.pts.forEach(function (p) { d += (prev === null || p.t.getTime() - prev > (o.gap || 3 * 900000) ? "M" : "L") + X(p.t.getTime()).toFixed(1) + "," + Y(p.v).toFixed(1); prev = p.t.getTime(); });
    g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.w || 1.3) + '" stroke-linejoin="round"/>';
    if (s.pts.length === 1) g += '<circle cx="' + X(s.pts[0].t.getTime()) + '" cy="' + Y(s.pts[0].v) + '" r="1.8" fill="' + s.color + '"/>';
  });
  g += '<text x="4" y="' + (mt + 4) + '" fill="#555" font-size="8" font-weight="bold">' + esc(o.unit) + '</text></svg>';
  var leg = '<div class="leg">' + series.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>'; }).join("") + (o.nom ? '<span><i class="dash"></i>±5 % de ' + fmt(o.nom, 1) + ' kV</span>' : "") + '</div>';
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
  var c = o.centrar || [], wr = o.wrap || [];
  return '<table class="dt"><thead><tr>' + h.map(function (x, i) { return '<th' + (c.indexOf(i) >= 0 ? ' class="c"' : "") + '>' + x + '</th>'; }).join("") + '</tr></thead><tbody>' +
    (filas.length ? filas.map(function (f) { return '<tr>' + f.map(function (x, i) { return '<td' + (c.indexOf(i) >= 0 || wr.indexOf(i) >= 0 ? ' class="' + (c.indexOf(i) >= 0 ? "c " : "") + (wr.indexOf(i) >= 0 ? "w" : "") + '"' : "") + '>' + x + '</td>'; }).join("") + '</tr>'; }).join("") : '<tr><td colspan="' + h.length + '" class="c vacio">' + (o.vacio || "Sin registros en el período") + '</td></tr>') + '</tbody></table>';
}
function caja(titulo, cuerpo) { return '<div class="caja"><div class="caja-h">' + titulo + '</div><div class="caja-b">' + cuerpo + '</div></div>'; }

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
  var durs = {}, sig = {};
  ev.slice().sort(function (a, b) { return a.fecha_hora < b.fecha_hora ? -1 : 1; }).forEach(function (e) { var k = e.movil + "|" + e.interruptor; if (sig[k]) durs[sig[k].fecha_hora + "|" + k] = e.fecha_hora; sig[k] = e; });
  var alP = episodios(ev, acks, d0, d1).filter(function (x) { return sel.some(function (m) { return m.id === x.movil; }); });
  var etq = function (mv, i) { var m = base.moviles.filter(function (x) { return x.id === mv; })[0], r = m && relDe(m, i); return r ? r.etq : i; };
  var mesN = MESES[d1.getMonth()], anio = d1.getFullYear();
  var periodo = fh(d0) + " al " + fh(d1);
  var h = "";

  /* portada */
  h += '<section class="cover"><img class="bg" src="' + (IMG.portada || "") + '" alt=""><img class="logo" src="' + (IMG.logo || "") + '" alt="Los Pelambres · Antofagasta Minerals">' +
    '<div class="c-tit">Reporte SIRO SEMS</div>' + (DEMO ? '<div class="c-demo">Datos de demostración (lecturas de ejemplo)</div>' : '') + '<div class="c-l1"></div><div class="c-cod">' + esc(cod) + ' · Rev. ' + esc(rev) + '</div><div class="c-area">' + esc(area) + '</div><div class="c-l2"></div>' +
    '<div class="c-mes">' + mesN + '</div><div class="c-anio">' + anio + '</div></section>';

  /* encabezado y pie (se repiten en cada página impresa) */

  h += '<div class="cuerpo">';
  /* resumen */
  var aperturas = evP.filter(function (e) { return e.a === "ABIERTO"; }).length;
  var comTot = 0, comMal = 0; datos.forEach(function (x) { comTot += x.s.com.n; comMal += x.s.com.mal; });
  h += caja("Propósito y aplicación", '<p>Presentar el estado, las tensiones, las corrientes, las maniobras y las alarmas de las subestaciones móviles (SEM) supervisadas por el sistema SIRO Móviles durante el período indicado. Los datos provienen de la lectura en modo solo lectura de los relés de protección de cada móvil.</p><p><b>Período:</b> ' + periodo + '. <b>Emitido:</b> ' + fh(new Date()) + '. <b>Móviles incluidas:</b> ' + sel.map(function (m) { return esc(m.id); }).join(", ") + '.</p>');

  h += '<h2>Resumen del período</h2>';
  h += '<div class="kpis"><div><b>' + sel.length + '</b><span>móviles incluidas</span></div><div><b>' + evP.length + '</b><span>maniobras (' + aperturas + ' aperturas)</span></div><div><b>' + alP.length + '</b><span>alarmas</span></div><div><b>' + (comTot ? fmt(100 * (comTot - comMal) / comTot, 1) + " %" : "—") + '</b><span>lecturas completas sin falla</span></div></div>';
  h += '<h3>Estado según la última lectura del período</h3>';
  h += tabla(["Móvil", "Última lectura", "23 kV [kV]", "6,9 kV [kV]", "Corriente de entrada [A]", "Interruptores abiertos"], datos.map(function (x) {
    var m = x.m, s = x.s, u23 = s.s23.length ? s.s23[s.s23.length - 1].v : null, u69 = s.s69.length ? s.s69[s.s69.length - 1].v : null, ia = s.sI["52-00"] && s.sI["52-00"].length ? s.sI["52-00"][s.sI["52-00"].length - 1].v : null;
    var ab = m.reles.filter(function (r) { var u = s.ult[r.int]; return u && u.comunicacion === "OK" && u.estado_52 === "ABIERTO"; }).map(function (r) { return esc(r.etq); });
    return [esc(m.id), s.ts ? fhs(s.ts) : "—", fmt(u23, 2) + (s.calc && u23 != null ? "*" : ""), fmt(u69, 2), fmt(ia, 1), ab.length ? ab.join(", ") : "Ninguno"];
  }), {centrar: [1, 2, 3, 4], wrap: [5]});

  /* tensiones */
  function celda(v, t, d) { return v == null ? "—" : fmt(v, d); }
  function fcel(t) { return '<span class="fh">' + fh(t) + '</span>'; }
  h += '<div class="sec"><h2>Tensiones mínimas y máximas</h2><p>Valores de tensión de línea (kV) registrados en las lecturas completas del período. Se indica la cantidad de lecturas energizadas fuera de ±5 % del valor nominal.</p>';
  var filasV = [];
  datos.forEach(function (x) {
    [["23 kV", x.s.s23, 23, x.s.calc], ["6,9 kV", x.s.s69, 6.9, false]].forEach(function (n) {
      var e = est(n[1]); if (!e) { filasV.push([esc(x.m.id), n[0], "—", "—", "—", "—", "—", fmt(n[2], 1), "—"]); return; }
      var f = fuera(n[1], n[2]);
      filasV.push([esc(x.m.id), n[0] + (n[3] ? "*" : ""), fmt(e.min, 2), fcel(e.tmin), fmt(e.max, 2), fcel(e.tmax), fmt(e.avg, 2), fmt(n[2], 1), f.n + " de " + f.tot]);
    });
  });
  h += tabla(["Móvil", "Nivel", "Mínima [kV]", "Fecha y hora", "Máxima [kV]", "Fecha y hora", "Promedio [kV]", "Nominal [kV]", "Fuera de ±5 %"], filasV, {centrar: [2, 3, 4, 5, 6, 7, 8]}) + (datos.some(function (x) { return x.s.calc; }) ? '<p class="pie">* Tensión del lado 23 kV calculada desde la barra de 6,9 kV con la relación del tap en servicio.</p>' : '') + '</div>';

  h += '<div class="sec nueva"><h2>Corrientes</h2><p>Corriente promedio de fases (A) por interruptor. La potencia aparente máxima corresponde al interruptor de entrada de cada móvil.</p>';
  var filasI = [];
  datos.forEach(function (x) {
    x.m.reles.forEach(function (r) {
      var e = est(x.s.sI[r.int]); if (!e) return;
      var kv = r.int === "52-00" ? est(x.s.kva) : null;
      filasI.push([esc(x.m.id), esc(r.etq) + (r.int === "52-00" ? " (entrada)" : ""), fmt(e.max, 1), fcel(e.tmax), fmt(e.avg, 1), kv ? fmt(kv.max, 0) : "—"]);
    });
  });
  h += tabla(["Móvil", "Interruptor", "Máxima [A]", "Fecha y hora", "Promedio [A]", "S máxima [kVA]"], filasI, {centrar: [2, 3, 4, 5]}) + '</div>';

  /* fichas por móvil */
  datos.forEach(function (x, ix) {
    var m = x.m, s = x.s, ser23 = [{name: s.calc ? "Lado 23 kV (calculado, tap " + (m.tapPos || "?") + ")" : "Lado 23 kV", color: COL[0], pts: s.s23}], ser69 = [{name: "Barra 6,9 kV", color: COL[1], pts: s.s69}];
    var serI = m.reles.map(function (r, i) { return {name: r.etq + (r.int === "52-00" ? " (entrada)" : ""), color: COL[i % COL.length], w: r.int === "52-00" ? 1.8 : 1.2, pts: s.sI[r.int] || []}; }).filter(function (q) { return q.pts.length; });
    var fil = [];
    function fila(nombre, pts, u, d) { var e = est(pts); fil.push([esc(nombre), e ? fmt(e.min, d) + " " + u : "—", e ? fcel(e.tmin) : "—", e ? fmt(e.max, d) + " " + u : "—", e ? fcel(e.tmax) : "—", e ? fmt(e.avg, d) + " " + u : "—"]); }
    fila(s.calc ? "Tensión lado 23 kV (calculada)" : "Tensión lado 23 kV", s.s23, "kV", 2);
    fila("Tensión barra 6,9 kV", s.s69, "kV", 2);
    m.reles.forEach(function (r) { if (s.sI[r.int] && s.sI[r.int].length) fila("Corriente " + r.etq + (r.int === "52-00" ? " (entrada)" : ""), s.sI[r.int], "A", 1); });
    h += '<section class="ficha">' + (ix === 0 ? '<h2>Detalle por móvil</h2>' : '') + '<h3 class="fm">' + esc(m.id) + ' · ' + esc(m.parron) + (m.tapPos ? ' · TAP ' + esc(m.tapPos) : '') + '</h3>' +
      '<h4>Valores medidos en el período</h4>' + tabla(["Magnitud", "Mínimo", "Fecha y hora", "Máximo", "Fecha y hora", "Promedio"], fil, {centrar: [1, 2, 3, 4, 5]}) +
      '<div class="g2"><div><h4>Tensión lado 23 kV</h4>' + grafico(ser23, {t0: t0, t1: t1, unit: "kV", nom: 23, d: 2, w: 330, h: 200}) +
      '</div><div><h4>Tensión barra 6,9 kV</h4>' + grafico(ser69, {t0: t0, t1: t1, unit: "kV", nom: 6.9, d: 2, w: 330, h: 200}) + '</div></div><h4>Corrientes por interruptor</h4>' + grafico(serI, {t0: t0, t1: t1, unit: "A", zero: true, d: 1, w: 680, h: 230}) + '</section>';
  });

  /* maniobras */
  h += '<div class="sec nueva"><h2>Maniobras del período</h2><p>Cambios de estado de los interruptores detectados por el sistema, con la duración en el estado resultante.</p>';
  h += tabla(["Fecha y hora", "Móvil", "Interruptor", "Cambio", "Duración en el estado"], evP.slice(0, 200).map(function (e) {
    var k = e.movil + "|" + e.interruptor, a = fechaDe(e.fecha_hora), fin = durs[e.fecha_hora + "|" + k], b = fin ? fechaDe(fin) : null;
    return [fhs(e.fecha_hora, true), esc(e.movil), esc(etq(e.movil, e.interruptor)), esc(e.de) + " → " + esc(e.a), a ? (b ? durTxt(b.getTime() - a.getTime()) : durTxt(new Date().getTime() - a.getTime()) + " (en curso)") : "—"];
  }), {vacio: "Sin maniobras en el período"});
  if (evP.length > 200) h += '<p class="pie">Se muestran las 200 maniobras más recientes de ' + evP.length + '.</p>';
  h += '</div>';

  /* alarmas */
  h += '<div class="sec"><h2>Alarmas del período</h2><p>Se considera alarma todo interruptor que queda fuera de su posición normal.</p>';
  h += tabla(["Estado", "Inicio", "Móvil", "Interruptor", "Posición", "Reconocida", "Normalizada", "Duración"], alP.map(function (x) {
    return [x.est, fhs(x.ini), esc(x.movil), esc(etq(x.movil, x.int)), esc(x.pos), x.ack ? fhs(x.ack.t) : "—", x.fin ? fhs(x.fin) : "—", x.dur != null ? durTxt(x.dur) + (x.fin ? "" : " (en curso)") : "—"];
  }), {vacio: "Sin alarmas en el período"}) + '</div>';

  /* comunicación */
  h += '<div class="sec"><h2>Comunicación con los relés</h2><p>Lecturas completas realizadas en el período y cuántas presentaron falla de comunicación en al menos un relé.</p>';
  h += tabla(["Móvil", "Relés", "Lecturas", "Con falla", "Disponibilidad"], datos.map(function (x) {
    return [esc(x.m.id), x.m.reles.length, x.s.com.n, x.s.com.mal, x.s.com.n ? fmt(100 * (x.s.com.n - x.s.com.mal) / x.s.com.n, 1) + " %" : "—"];
  }), {centrar: [1, 2, 3, 4]}) + '</div>';

  var ahoraG = new Date();
  h += '<div class="generado">Informe generado automáticamente por SIRO Móviles el ' + p2(ahoraG.getDate()) + '-' + p2(ahoraG.getMonth() + 1) + '-' + ahoraG.getFullYear() + ' a las ' + hhmm(ahoraG) + ' h.</div>';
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
function ed(t) { return '<span contenteditable="true" spellcheck="false">' + t + '</span>'; }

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
