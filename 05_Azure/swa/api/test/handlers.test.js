"use strict";
process.env.SIRO_TZ = "UTC"; // en las pruebas la hora local de la sala es UTC, para que las fechas sean faciles de leer
const test = require("node:test");
const assert = require("node:assert");
const H = require("../src/lib/handlers");
const { crearMemoria } = require("../src/lib/store");

const CLAVE = "clave-de-prueba-larga-0123456789";
const LINEA = (f, m, q, extra) => `${f};${m};${q};23 kV;845;ip-abc12345;OK;CERRADO;ENERGIZADA;23.9;3721;0;0;0;0;0;0;23900;23900;23900;23900;1;1;1;0.9${extra || ""}`;
const cuerpo = (o) => JSON.stringify(Object.assign({ v: 1, secciones: {}, historial: [] }, o));
const ESTADO = JSON.stringify({ ultima: "2026-10-16 21:00:00", proxima: "2026-10-16 21:15:00", cada: 15, cada_estados: 10, ahora: "2026-10-16 21:00:10", version: "7.0", leyendo: false });

test("ingest: sin clave configurada responde 503", async () => {
  const r = await H.ingest(crearMemoria(), CLAVE, "", cuerpo({}), 1);
  assert.strictEqual(r.status, 503);
});

test("ingest: clave incorrecta o ausente responde 401 y no guarda nada", async () => {
  const s = crearMemoria();
  for (const k of [undefined, "", "otra", CLAVE + "x"]) {
    const r = await H.ingest(s, k, CLAVE, cuerpo({ secciones: { estado: ESTADO } }), 1);
    assert.strictEqual(r.status, 401);
  }
  assert.strictEqual(await s.getDoc("estado"), null);
});

test("ingest: guarda secciones e historial, y es idempotente", async () => {
  const s = crearMemoria();
  const b = cuerpo({ secciones: { estado: ESTADO, estados: "movil;interruptor\nSEM 2;52-00" }, historial: [LINEA("2026-10-16 21:00:00", "SEM 2", "52-00")] });
  for (let i = 0; i < 2; i++) {
    const r = await H.ingest(s, CLAVE, CLAVE, b, 1000);
    assert.strictEqual(r.status, 200);
  }
  assert.strictEqual(s._hist.size, 1);
  assert.strictEqual((await s.getDoc("estados")).texto.split("\n").length, 2);
});

test("ingest: borra cualquier direccion IPv4 que llegue", async () => {
  const s = crearMemoria();
  const r = await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { bd: "movil;ip\nSEM 2;10.1.18.20" }, historial: [LINEA("2026-10-16 21:00:00", "SEM 2", "52-00", ";192.168.10.131")] }), 1);
  assert.strictEqual(r.status, 200);
  assert.ok(!/\d+\.\d+\.\d+\.\d+/.test((await s.getDoc("bd")).texto));
  assert.ok(![...s._hist.values()].some((f) => /(\d+\.){3}\d+/.test(f.linea.replace("23.9", ""))));
});

test("ingest: rechaza secciones desconocidas, estado no JSON y lineas mal formadas", async () => {
  const s = crearMemoria();
  assert.strictEqual((await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { x: "a" } }), 1)).status, 400);
  assert.strictEqual((await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: "no es json" } }), 1)).status, 400);
  assert.strictEqual((await H.ingest(s, CLAVE, CLAVE, cuerpo({ historial: ["basura"] }), 1)).status, 400);
  assert.strictEqual((await H.ingest(s, CLAVE, CLAVE, "{no json", 1)).status, 400);
  assert.strictEqual((await H.ingest(s, CLAVE, CLAVE, JSON.stringify({ v: 2 }), 1)).status, 400);
});

test("estado: sin datos 503; edad real del dato y margen de gracia", async () => {
  const s = crearMemoria();
  assert.strictEqual((await H.estado(s, 5000)).status, 503);
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: ESTADO } }), 1000);
  // el dato se genero a las 21:00:10 (hora de la sala) y se consulta 2 min despues: la hora no se mueve (margen de gracia)
  let o = JSON.parse((await H.estado(s, Date.UTC(2026, 9, 16, 21, 2, 10))).cuerpo);
  assert.strictEqual(o.edad_dato_s, 120);
  assert.strictEqual(o.ahora, "2026-10-16 21:00:10");
  assert.strictEqual(o.solo_lectura, true);
  // 20 min despues sigue dentro del margen de 30 min
  o = JSON.parse((await H.estado(s, Date.UTC(2026, 9, 16, 21, 20, 10))).cuerpo);
  assert.strictEqual(o.edad_dato_s, 1200);
  assert.strictEqual(o.ahora, "2026-10-16 21:00:10");
  // 40 min despues, pasado el margen: la hora de la sala vuelve a correr y los estados envejecen
  o = JSON.parse((await H.estado(s, Date.UTC(2026, 9, 16, 21, 40, 10))).cuerpo);
  assert.strictEqual(o.edad_dato_s, 2400);
  assert.strictEqual(o.ahora, "2026-10-16 21:40:10");
});

test("ingest: un estado mas viejo no pisa a uno mas nuevo (archivos desordenados)", async () => {
  const s = crearMemoria();
  const nuevo = JSON.stringify({ ahora: "2026-10-16 21:00:10", version: "7.0" });
  const viejo = JSON.stringify({ ahora: "2026-10-16 20:50:00", version: "7.0" });
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: nuevo, estados: "NUEVO" } }), 1000);
  const r = await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: viejo, estados: "VIEJO", eventos: "e" } }), 2000);
  const o = JSON.parse(r.cuerpo);
  assert.strictEqual(o.estado_omitido, true);
  assert.strictEqual(JSON.parse((await s.getDoc("estado")).texto).ahora, "2026-10-16 21:00:10");
  assert.strictEqual((await s.getDoc("estados")).texto, "NUEVO");
  assert.strictEqual((await s.getDoc("eventos")).texto, "e"); // lo demas de ese archivo si se guarda
  // un estado igual o mas nuevo si se guarda, y la carga manual se acepta siempre
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: JSON.stringify({ ahora: "2026-10-16 21:05:00" }) } }), 3000);
  assert.strictEqual(JSON.parse((await s.getDoc("estado")).texto).ahora, "2026-10-16 21:05:00");
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: JSON.stringify({ ahora: "2026-10-15 10:00:00", carga_manual: true }) } }), 4000);
  assert.strictEqual(JSON.parse((await s.getDoc("estado")).texto).ahora, "2026-10-15 10:00:00");
});

test("ingest: acepta el cuerpo con BOM, en envoltura base64 de Power Automate o como texto JSON", async () => {
  const json = cuerpo({ secciones: { eventos: "e" } });
  const formas = {
    bom: "﻿" + json,
    base64: JSON.stringify({ "$content-type": "application/json", "$content": Buffer.from(json, "utf8").toString("base64") }),
    base64ConBom: JSON.stringify({ "$content-type": "application/json", "$content": Buffer.from("﻿" + json, "utf8").toString("base64") }),
    texto: JSON.stringify(json),
  };
  for (const [nombre, c] of Object.entries(formas)) {
    const s = crearMemoria();
    const r = await H.ingest(s, CLAVE, CLAVE, c, 1000);
    assert.strictEqual(r.status, 200, nombre);
    assert.strictEqual((await s.getDoc("eventos")).texto, "e", nombre);
  }
});

test("ingest: un cuerpo ilegible responde 400 con el largo y el inicio (solo con clave valida)", async () => {
  const s = crearMemoria();
  let r = await H.ingest(s, CLAVE, CLAVE, "", 1000);
  assert.strictEqual(r.status, 400);
  let o = JSON.parse(r.cuerpo);
  assert.strictEqual(o.error, "json invalido");
  assert.strictEqual(o.bytes, 0);
  r = await H.ingest(s, CLAVE, CLAVE, "\u0001\u0002 no es json " + "x".repeat(100), 1000);
  o = JSON.parse(r.cuerpo);
  assert.ok(o.inicio.length <= 40 && !/[\u0001\u0002]/.test(o.inicio));
  r = await H.ingest(s, "otra-clave", CLAVE, "no es json", 1000); // sin clave valida no se dice nada del cuerpo
  assert.strictEqual(r.status, 401);
  assert.ok(!/inicio|bytes/.test(r.cuerpo));
});

test("localMs: hora de Chile con horario de verano", () => {
  const ms = Date.UTC(2026, 9, 17, 0, 0, 0); // 17-oct 00:00 UTC = 16-oct 21:00 en Chile (UTC-3 en verano)
  assert.strictEqual(H.deMs(H.localMs(ms, "America/Santiago")), "2026-10-16 21:00:00");
  const inv = Date.UTC(2026, 6, 17, 0, 0, 0); // julio: UTC-4
  assert.strictEqual(H.deMs(H.localMs(inv, "America/Santiago")), "2026-07-16 20:00:00");
});

test("carga manual: la hora de la sala queda congelada y el historial se ancla al corte", async () => {
  const s = crearMemoria();
  const MANUAL = JSON.stringify({ ultima: "2026-10-16 22:14:52", cada: 15, cada_estados: 10, ahora: "2026-10-16 22:15:02", carga_manual: true });
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: MANUAL }, historial: [
    LINEA("2026-10-16 21:00:00", "SEM 2", "52-00"), LINEA("2026-10-15 20:00:00", "SEM 2", "52-00"),
  ] }), 1000);
  const r = await H.estado(s, 1000 + 3 * 86400000); // tres dias despues
  const o = JSON.parse(r.cuerpo);
  assert.strictEqual(o.ahora, "2026-10-16 22:15:02");
  assert.strictEqual(o.carga_manual, true);
  const h = await H.historial(s, {}, 1000 + 3 * 86400000); // ultimas 24 h antes del corte, no antes de hoy
  assert.strictEqual(h.cuerpo.split("\n").length, 2);
});

test("historial: rango, filtro por movil, orden y encabezado", async () => {
  const s = crearMemoria();
  await H.ingest(s, CLAVE, CLAVE, cuerpo({ secciones: { estado: ESTADO }, historial: [
    LINEA("2026-10-16 20:45:00", "SEM 2", "52-00"), LINEA("2026-10-16 21:00:00", "SEM 5", "52-00"), LINEA("2026-10-16 20:30:00", "SEM 2", "52-00"),
  ] }), 1000);
  let r = await H.historial(s, { desde: "2026-10-16 20:00", hasta: "2026-10-16 21:00" }, 1000);
  let l = r.cuerpo.split("\n");
  assert.strictEqual(l[0], H.COLUMNAS);
  assert.strictEqual(l.length, 4);
  assert.ok(l[1].startsWith("2026-10-16 20:30:00"));
  r = await H.historial(s, { desde: "2026-10-16 20:00", hasta: "2026-10-16 21:00", movil: "SEM 5" }, 1000);
  assert.strictEqual(r.cuerpo.split("\n").length, 2);
  r = await H.historial(s, { desde: "mal", hasta: "2026-10-16 21:00" }, 1000);
  assert.strictEqual(r.status, 400);
  r = await H.historial(s, {}, Date.UTC(2026, 9, 16, 21, 0, 10)); // ultimas 24 h segun la hora de la sala
  assert.strictEqual(r.cuerpo.split("\n").length, 4);
});

test("textoDe: eventos sin datos devuelve solo el encabezado; bd sin datos 503", async () => {
  const s = crearMemoria();
  assert.strictEqual((await H.textoDe(s, "eventos", H.CABECERA.eventos)).cuerpo, H.CABECERA.eventos);
  assert.strictEqual((await H.textoDe(s, "bd", null)).status, 503);
});

test("claveValida", () => {
  assert.ok(H.claveValida("abc", "abc"));
  assert.ok(!H.claveValida("abd", "abc"));
  assert.ok(!H.claveValida("", ""));
  assert.ok(!H.claveValida(null, "abc"));
});
