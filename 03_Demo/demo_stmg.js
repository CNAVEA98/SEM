/*
 * SIRO Móviles · Demostración del STMG (se carga después de demo_sala12.js).
 * Agrega a la API simulada las estaciones de la vista STMG (Sala 1 52-02 y 52-18, TP2, TP1, EM y Sala 12 52-01)
 * con estados de ejemplo, para revisar el diagrama sin relés. Igual que en la BD real, J08 y J09 son un mismo 850
 * y J07 (seccionador) se lee desde ese mismo 850. Valores de ejemplo: no hay lectura de relés ni IPs reales. (c) 2026 SIRO Móviles.
 */
(function () {
"use strict";
var D = window.SIRO_DEMO, base = D.get, ahora0 = new Date().getTime();
function p2(n) { return (n < 10 ? "0" : "") + n; }
function fs(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }

/* [movil, interruptor, modelo, estado de ejemplo, posicion normal] */
var F = [["Sala 1", "52-02", "L90", "CERRADO"], ["Sala 1", "52-18", "L90", "CERRADO"], ["Sala 12", "52-01", "760", "CERRADO"]];
["TP2", "TP1", "EM"].forEach(function (st) {
  var em = st === "EM", n, q, est;
  for (n = 1; n <= 14; n++) {
    q = "J" + p2(n);
    est = "CERRADO";
    if (em && n >= 3 && n <= 6) est = "ABIERTO";                    // EM: celdas de reserva
    if (st === "TP2" && (n === 6 || n === 13)) est = "ABIERTO";     // TP2: reserva
    if (n === 14) est = "ABIERTO";                                  // puesta a tierra
    if (n === 8) est = "ABIERTO";                                   // J08 respaldo NA (abierto); J09 rama normal NC (cerrado)
    if (st === "TP1" && n === 8) est = "CERRADO";                   // como en terreno el 15-11-2026: TP1 opera con J08
    if (st === "TP1" && n === 9) est = "ABIERTO";
    if (st === "TP1" && n === 12) est = "ABIERTO";                  // ejemplo: un motor detenido
    // posicion normal igual que en la BD real: J08 (respaldo NA), J14 (tierra) y las reservas, abiertos
    var normal = (n === 8 || n === 14 || (em && n >= 3 && n <= 6) || (st === "TP2" && (n === 6 || n === 13))) ? "ABIERTO" : "CERRADO";
    F.push([st, q, (n >= 2 && n <= 6) ? "L90" : "850", est, normal]);
  }
});
function ip(i) { return "192.0.2." + (60 + i); }
function filaBd(f, i) {
  var ur = f[2] === "L90";
  return [f[0], f[0] === "Sala 12" ? "Topologia general" : "STMG", f[1], f[1], "23 kV", f[2], ip(i), ur ? "3" : "254", "23", "activo", f[4] || "CERRADO",
    ur ? (f[0] === "Sala 1" ? "UR8" : "UR79") : (f[2] === "760" ? "S7" : "S8"), ur ? "1" : "", "1", "On", "", "", "-", "Demostracion: valores de ejemplo.", "", "", ""].join(";");
}
/* Alarmas de ejemplo: traspaso de TP1 de J09 a J08 hace unos 40 min (los dos quedan fuera de su posicion normal y
   generan alarma, como lo haria el lector con un cambio observado en servicio: cambio = 1) */
var ALARMA = {"TP1|J09": 0.70, "TP1|J08": 0.66};
var SIM = {}, simEv = [];   // maniobras hechas con el simulador: "movil|interruptor" -> hora (ms); eventos {t, m, q, de, a}
function estados() {
  return F.map(function (f) {
    var k = f[0] + "|" + f[1], h = ALARMA[k], t = SIM[k];
    if (t) return [f[0], f[1], f[3], fs(new Date(t)), "1", fs(new Date()), "1", ""].join(";");
    return [f[0], f[1], f[3], fs(new Date(ahora0 - (h ? h * 3600000 : 2 * 86400000))), h ? "1" : "0", fs(new Date()), "1", ""].join(";");
  });
}
/* maniobras de ejemplo del STMG: [horas atras, movil, interruptor, de, a] (coherentes con los estados de arriba) */
var EV = [[7.2, "EM", "J11", "CERRADO", "ABIERTO"], [6.4, "EM", "J11", "ABIERTO", "CERRADO"], [3.1, "TP1", "J12", "CERRADO", "ABIERTO"],
  [1.6, "TP2", "J09", "CERRADO", "ABIERTO"], [1.6, "TP2", "J08", "ABIERTO", "CERRADO"], [1.2, "TP2", "J09", "ABIERTO", "CERRADO"], [1.2, "TP2", "J08", "CERRADO", "ABIERTO"],
  [0.70, "TP1", "J09", "CERRADO", "ABIERTO"], [0.66, "TP1", "J08", "ABIERTO", "CERRADO"]];
function eventos() {
  return EV.map(function (e) { return [fs(new Date(ahora0 - e[0] * 3600000)), e[1], e[2], e[3], e[4]].join(";"); })
    .concat(simEv.map(function (e) { return [fs(new Date(e.t)), e.m, e.q, e.de, e.a].join(";"); }));
}
D.get = function (url, cb) {
  var p = url.split("?")[0];
  base(url, function (e, t) {
    if (e) { cb(e, t); return; }
    if (p === "/api/bd") t = t.replace(/\n+$/, "") + "\n" + F.map(filaBd).join("\n");
    else if (p === "/api/estados") t = t.replace(/\n+$/, "") + "\n" + estados().join("\n");
    else if (p === "/api/eventos") t = t.replace(/\n+$/, "") + "\n" + eventos().join("\n");
    cb(null, t);
  });
};

/* ---- simulador de maniobras del STMG (solo demostracion): abre o cierra cada interruptor ---- */
function panelStmg() {
  var pg = document.querySelector("main.page"); if (!pg) return;
  var box = document.createElement("section");
  box.className = "sec x sim noprint";
  box.innerHTML = '<div class="sechead"><div><h2>Simulador de pruebas · STMG</h2><span class="help">Solo en la demostración. Abre o cierra cualquier interruptor del STMG: si sale de su posición normal queda con marco rojo, suena la alarma y aparece en la barra del modo pantalla, también mirando el Loop Mina. Se ve en la próxima consulta (5 s).</span></div></div><div id="simstmg"></div>';
  pg.appendChild(box);
  var ord = ["Sala 1", "TP2", "TP1", "Sala 12", "EM"];
  function pintar() {
    document.getElementById("simstmg").innerHTML = ord.map(function (st) {
      return '<div class="simbar"><b style="min-width:70px;align-self:center">' + st + '</b>' + F.map(function (f, i) {
        if (f[0] !== st) return "";
        var ab = f[3] === "ABIERTO", fuera = f[3] !== (f[4] || "CERRADO");
        return '<button type="button" class="btn sec sm' + (ab ? " abierto" : "") + '" data-simq="' + i + '"' + (fuera ? ' style="outline:2px solid #da1e28"' : '') + ' title="Normal: ' + (f[4] || "CERRADO").toLowerCase() + '">' + f[1] + ': ' + (ab ? "abierto → cerrar" : "cerrado → abrir") + '</button>';
      }).join("") + '</div>';
    }).join("") + '<div class="simbar"><button type="button" class="btn sec sm" data-simq="abrir">Abrir todos (prueba)</button><button type="button" class="btn tert sm" data-simq="*">Restablecer a la posición normal</button></div>';
  }
  function mover(i, nu, now) {
    var f = F[i]; if (f[3] === nu) return;
    simEv.push({t: now, m: f[0], q: f[1], de: f[3], a: nu}); f[3] = nu; SIM[f[0] + "|" + f[1]] = now;
  }
  document.getElementById("simstmg").addEventListener("click", function (e) {
    var b = e.target.closest("[data-simq]"); if (!b) return;
    var k = b.getAttribute("data-simq"), now = new Date().getTime();
    if (k === "*") F.forEach(function (f, i) { mover(i, f[4] || "CERRADO", now); });
    else if (k === "abrir") F.forEach(function (f, i) { mover(i, "ABIERTO", now); });
    else mover(+k, F[+k][3] === "CERRADO" ? "ABIERTO" : "CERRADO", now);
    pintar();
  });
  pintar();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", panelStmg); else panelStmg();
})();
