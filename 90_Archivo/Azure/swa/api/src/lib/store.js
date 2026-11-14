"use strict";
/*
 * Almacenamiento de SIRO Moviles. Dos implementaciones con la misma interfaz:
 *  - Cosmos DB (si existe la variable de entorno COSMOS_CONNECTION): base "siro", contenedor "datos",
 *    clave de particion /tipo, TTL por documento (las lecturas viejas se borran solas).
 *  - Memoria (pruebas locales): no persiste.
 *
 * Interfaz:  getDoc(id) -> {texto, recibido} | null
 *            putDoc(id, texto, recibidoMs)
 *            putHist(filas, ttlSeg)   filas = [{id, f, m, linea}]
 *            queryHist(l0, l1, movil, limite) -> [linea]
 */

const DB = "siro";
const CONTENEDOR = "datos";

function crearMemoria() {
  const docs = new Map();
  const hist = new Map();
  return {
    tipo: "memoria",
    async getDoc(id) { return docs.get(id) || null; },
    async putDoc(id, texto, recibidoMs) { docs.set(id, { texto, recibido: recibidoMs }); },
    async putHist(filas) { for (const f of filas) hist.set(f.id, f); },
    async queryHist(l0, l1, movil, limite) {
      const out = [];
      for (const f of hist.values()) {
        if (f.f < l0 || f.f > l1) continue;
        if (movil && f.m !== movil) continue;
        out.push(f);
      }
      out.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
      return out.slice(0, limite).map((f) => f.linea);
    },
    _hist: hist,
  };
}

function crearCosmos(conexion) {
  const { CosmosClient } = require("@azure/cosmos");
  const client = new CosmosClient(conexion);
  let cont = null;
  async function contenedor() {
    if (cont) return cont;
    const { database } = await client.databases.createIfNotExists({ id: DB });
    const r = await database.containers.createIfNotExists({
      id: CONTENEDOR,
      partitionKey: { paths: ["/tipo"] },
      defaultTtl: -1, // habilita el TTL por documento
      throughput: 400, // fijo y bajo el nivel gratis (1000 RU/s por cuenta)
    });
    cont = r.container;
    return cont;
  }
  return {
    tipo: "cosmos",
    async getDoc(id) {
      const c = await contenedor();
      const { resource } = await c.item(id, "snap").read();
      return resource ? { texto: resource.texto, recibido: resource.recibido } : null;
    },
    async putDoc(id, texto, recibidoMs) {
      const c = await contenedor();
      await c.items.upsert({ id, tipo: "snap", texto, recibido: recibidoMs });
    },
    async putHist(filas, ttlSeg) {
      const c = await contenedor();
      // En lotes pequenos para no superar el rendimiento gratuito (1000 RU/s)
      for (let i = 0; i < filas.length; i += 25) {
        await Promise.all(
          filas.slice(i, i + 25).map((f) => c.items.upsert({ id: f.id, tipo: "hist", f: f.f, m: f.m, linea: f.linea, ttl: ttlSeg }))
        );
      }
    },
    async queryHist(l0, l1, movil, limite) {
      const c = await contenedor();
      let q = "SELECT TOP @lim c.linea FROM c WHERE c.tipo = 'hist' AND c.f >= @a AND c.f <= @b";
      const parameters = [{ name: "@lim", value: limite }, { name: "@a", value: l0 }, { name: "@b", value: l1 }];
      if (movil) { q += " AND c.m = @m"; parameters.push({ name: "@m", value: movil }); }
      q += " ORDER BY c.f";
      const { resources } = await c.items.query({ query: q, parameters }, { partitionKey: "hist" }).fetchAll();
      return resources.map((r) => r.linea);
    },
  };
}

let unico = null;
function obtenerStore() {
  if (unico) return unico;
  const conexion = process.env.COSMOS_CONNECTION;
  unico = conexion ? crearCosmos(conexion) : crearMemoria();
  return unico;
}

module.exports = { crearMemoria, crearCosmos, obtenerStore };
