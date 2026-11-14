/*
 * SIRO Móviles · Demostración de la Sala 12 (se carga después de demo_data.js).
 * Agrega a la API simulada: la Sala 12 (2 incoming L90, acoplador, alimentadores 52-06, 52-09 y 52-10),
 * la lectura manual (POST /api/leer) y el reconocimiento de alarmas (POST /api/reconocer), y un panel para
 * abrir y cerrar interruptores de la Sala 12 y ver cómo reaccionan la topología y la SEM 7, y la simulación de un
 * corte de energía en una móvil sin respaldo (sus relés se apagan y dejan de responder).
 * Valores de ejemplo: no hay lectura de relés ni IPs reales. (c) 2026 SIRO Móviles.
 */
(function () {
"use strict";
var D = window.SIRO_DEMO, base = D.get;
var Q = ["52-03", "52-05", "52-06", "52-09", "52-10"];
var MOD = {"52-03": "L90", "52-05": "L90", "52-06": "760", "52-09": "760", "52-10": "760"};
var AMP = {"52-03": 104, "52-05": 104, "52-06": 85, "52-09": 66.6, "52-10": 142};
var est = {}, desde = {}, eventos = [], acks = [], ultima = null, ahora0 = new Date().getTime();
Q.forEach(function (q) { est[q] = "CERRADO"; desde[q] = null; });
function p2(n) { return (n < 10 ? "0" : "") + n; }
function fs(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }
function fd(s) { var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):?(\d{2})?/.exec(s); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null; }
function qs(url, k) { var m = new RegExp("[?&]" + k + "=([^&]*)").exec(url); return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : ""; }

function filaBd(q) {
  var verif = "Demostracion: valores de ejemplo.";
  var alim = q === "52-06" ? "Fondo Mina + GIS M\u00f3vil (SEM 1 y SEM 3)" : (q === "52-09" ? "SEM 7" : (q === "52-10" ? "Loop mina (SEM 2, SEM 5 y SEM 6)" : ""));
  var l90 = MOD[q] === "L90";
  return ["Sala 12", "Topologia general", q, q, "23 kV", MOD[q], "192.0.2.1" + q.substr(3), l90 ? "3" : "5", "23", "activo", "CERRADO", l90 ? "UR8" : "S7", l90 ? "1" : "", "1", "On", "", "", "VI", verif, "", "", alim].join(";");
}
function bd(txt) {
  var l = txt.split("\n");
  l[0] = l[0].replace(/\r$/, "") + ";alimenta";
  for (var i = 1; i < l.length; i++) if (l[i].trim()) l[i] = l[i].replace(/\r$/, "") + ";";
  return l.concat(Q.map(filaBd)).join("\n");
}
function abiertoEn(q, t) { // la sala solo registra aperturas hechas durante la sesion de demostracion
  var ev = eventos.filter(function (e) { return e.q === q; }), i, ab = false;
  for (i = 0; i < ev.length; i++) { if (ev[i].t <= t) ab = (ev[i].a === "ABIERTO"); }
  return ab;
}
function histSala(d, h, mv) {
  if (mv && mv !== "Sala 12") return [];
  var out = [], t0 = d, t1 = h, paso = 900000, t = Math.ceil(t0 / paso) * paso;
  for (; t <= t1; t += paso) {
    Q.forEach(function (q, qi) {
      var ab = abiertoEn(q, t), muerta = ab || (q === "52-09" && abiertoEn("52-09", t));
      var vv = muerta && MOD[q] !== "L90" ? 0 : 23900 + 40 * Math.sin(t / 3.6e6 + qi);
      var i = ab ? AMP[q] * 1 : AMP[q] * (1 + 0.05 * Math.sin(t / 1.8e6 + qi));
      if (MOD[q] === "760" && muerta) i = AMP[q];
      var cs = ab ? "ABIERTO" : "CERRADO";
      out.push([fs(new Date(t)), "Sala 12", q, "23 kV", MOD[q], "192.0.2.1" + q.substr(3), "OK", cs, vv > 20000 ? "ENERGIZADA" : "SIN TENSION", (vv / 1000).toFixed(3), ab ? 0 : 1,
        i.toFixed(1), (i * 1.01).toFixed(1), (i * 0.99).toFixed(1), "0", "0", i.toFixed(1), vv.toFixed(0), (vv * 1.0004).toFixed(0), (vv * 0.9996).toFixed(0), vv.toFixed(0), "", "", "", "0.95"].join(";"));
    });
  }
  return out;
}
function estadosSala() {
  return Q.map(function (q) {
    var ab = est[q] === "ABIERTO";
    return ["Sala 12", q, est[q], desde[q] ? fs(new Date(desde[q])) : fs(new Date(ahora0 - 3 * 86400000)), ab ? "1" : "0", fs(new Date()), "1", ""].join(";");
  });
}
/* ---- corte de energia en una movil sin respaldo: sus reles dejan de responder desde t0 (hasta t1, si ya volvio) ---- */
var cortes = [];
function enCorte(mv, t) { return cortes.some(function (c) { return c.m === mv && t > c.t0 && (c.t1 == null || t < c.t1); }); }
function histCorte(t) {
  if (!cortes.length) return t;
  return t.split("\n").map(function (l, i) {
    if (!i || l.length < 20) return l;
    var c = l.split(";"), d = fd(c[0]);
    if (!d || !enCorte(c[1], d.getTime())) return l;
    return c.slice(0, 6).concat(["SIN COMUNICACION: sin respuesta (tiempo agotado)"]).concat(c.slice(7).map(function () { return ""; })).join(";");
  }).join("\n");
}
function estadosCorte(t) {
  var now = new Date().getTime();
  return t.split("\n").map(function (l, i) {
    if (!i) return l;
    var c = l.split(";"), k = cortes.filter(function (x) { return x.m === c[0] && x.t1 == null && now > x.t0; })[0];
    if (!k) return l;
    c[5] = fs(new Date(k.t0)); c[6] = "0";   // ultima consulta con respuesta = instante del corte
    return c.join(";");
  }).join("\n");
}
D.get = function (url, cb) {
  var p = url.split("?")[0];
  if (p === "/api/leer") { cb(null, "{}"); return; }
  base(url, function (e, t) {
    if (e) { cb(e, t); return; }
    if (p === "/api/bd") t = bd(t);
    else if (p === "/api/historial") {
      var d = qs(url, "desde"), h = qs(url, "hasta"), mv = qs(url, "movil"), dd, hh;
      if (d && h) { dd = fd(d + ":00").getTime(); hh = fd(h + ":59").getTime(); } else { hh = new Date().getTime(); dd = hh - 86400000; }
      t = histCorte(t) + "\n" + histSala(dd, hh, mv).join("\n");
    }
    else if (p === "/api/estados") t = estadosCorte(t) + "\n" + estadosSala().join("\n");
    else if (p === "/api/eventos") t = t + (eventos.length ? "\n" : "") + eventos.map(function (e) { return [fs(new Date(e.t)), "Sala 12", e.q, e.de, e.a].join(";"); }).join("\n");
    else if (p === "/api/reconocimientos") t = t + (acks.length ? "\n" : "") + acks.join("\n");
    else if (p === "/api/estado") {
      try { var o = JSON.parse(t); if (ultima) o.ultima = ultima; o.leyendo = false; o.version = "7.0"; t = JSON.stringify(o); } catch (x) {}
    }
    cb(null, t);
  });
};
D.post = function (url, cuerpo, cb) {
  if (url === "/api/leer") { setTimeout(function () { ultima = fs(new Date()); cb(200, '{"ok":true}'); }, 900); return; }
  var m = {}; cuerpo.split("&").forEach(function (kv) { var a = kv.split("="); m[a[0]] = decodeURIComponent(a[1] || ""); });
  if (m.movil === "Sala 12") acks.push([fs(new Date()), "Sala 12", m.interruptor, m.desde, m.operador].join(";"));
  setTimeout(function () { cb(200, '{"ok":true}'); }, 50);
};

/* ---- panel de pruebas (solo demostracion) ---- */
function panel() {
  if (!document.querySelector("main.page")) return;   // páginas sin dashboard (reporte)
  var box = document.createElement("section");
  box.className = "sec x sim noprint";
  box.innerHTML = '<div class="sechead"><div><h2>Simulador de pruebas</h2><span class="help">Solo en la demostración. Abre o cierra un interruptor de la Sala 12 para ver la topología, la alarma, el registro y la reacción de la SEM 7 (el acoplador no tiene relé y no se simula). Los botones de abajo simulan un corte de energía en una móvil sin respaldo: sus relés se apagan, la tarjeta queda «sin comunicación» y el gráfico muestra a qué hora se perdieron los datos.</span></div></div><div class="simbar" id="simbar"></div><div class="simbar" id="simcorte"></div>';
  var pg = document.querySelector("main.page"); pg.appendChild(box);
  function pintar() {
    document.getElementById("simbar").innerHTML = Q.map(function (q) {
      var ab = est[q] === "ABIERTO";
      return '<button type="button" class="btn sec sm' + (ab ? " abierto" : "") + '" data-sim="' + q + '">' + q + ': ' + (ab ? "abierto → cerrar" : "cerrado → abrir") + '</button>';
    }).join("") + '<button type="button" class="btn tert sm" data-sim="*">Restablecer todo</button>';
  }
  document.getElementById("simbar").addEventListener("click", function (e) {
    var b = e.target.closest("[data-sim]"); if (!b) return;
    var k = b.getAttribute("data-sim"), now = new Date().getTime();
    (k === "*" ? Q : [k]).forEach(function (q) {
      var nu = k === "*" ? "CERRADO" : (est[q] === "CERRADO" ? "ABIERTO" : "CERRADO");
      if (nu === est[q]) return;
      eventos.push({q: q, de: est[q], a: nu, t: now}); est[q] = nu; desde[q] = now;
    });
    pintar();
  });
  var CORTES = [
    {id: "a", txt: "SEM 7: corte de energía ahora", m: "SEM 7", d0: 0, d1: null},
    {id: "b", txt: "SEM 7: corte hace 2 h (continúa)", m: "SEM 7", d0: 2 * 3600000 + 4 * 60000 + 37000, d1: null},
    {id: "c", txt: "SEM 5: corte de 4 h a 1 h atrás (ya volvió)", m: "SEM 5", d0: 4 * 3600000 + 7 * 60000, d1: 3600000 + 5 * 60000}
  ];
  function pintarCorte() {
    document.getElementById("simcorte").innerHTML = CORTES.map(function (c) {
      var on = cortes.some(function (x) { return x.id === c.id; });
      return '<button type="button" class="btn sec sm' + (on ? " corte" : "") + '" data-corte="' + c.id + '">' + c.txt + (on ? " · quitar" : "") + '</button>';
    }).join("");
  }
  document.getElementById("simcorte").addEventListener("click", function (e) {
    var b = e.target.closest("[data-corte]"); if (!b) return;
    var id = b.getAttribute("data-corte"), c = CORTES.filter(function (x) { return x.id === id; })[0], now = new Date().getTime();
    if (cortes.some(function (x) { return x.id === id; })) cortes = cortes.filter(function (x) { return x.id !== id; });
    else { cortes = cortes.filter(function (x) { return x.m !== c.m; }); cortes.push({id: id, m: c.m, t0: now - c.d0, t1: c.d1 == null ? null : now - c.d1}); }
    pintarCorte();
  });
  pintarCorte();
  pintar();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", panel); else panel();
})();
