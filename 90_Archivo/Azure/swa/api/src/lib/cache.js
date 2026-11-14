"use strict";
/* Cache corto en memoria para no gastar rendimiento de la base con cada consulta del dashboard (cada 5 s por visitante). */
function conCache(store, msDoc, msHist) {
  const docs = new Map();
  const hist = new Map();
  return {
    tipo: store.tipo + "+cache",
    async getDoc(id) {
      const c = docs.get(id);
      if (c && Date.now() - c.t < msDoc) return c.v;
      const v = await store.getDoc(id);
      docs.set(id, { t: Date.now(), v });
      return v;
    },
    async putDoc(id, texto, recibidoMs) {
      await store.putDoc(id, texto, recibidoMs);
      docs.set(id, { t: Date.now(), v: { texto, recibido: recibidoMs } });
    },
    async putHist(filas, ttl) { await store.putHist(filas, ttl); hist.clear(); },
    async queryHist(l0, l1, movil, limite) {
      const k = [l0, l1, movil, limite].join("|");
      const c = hist.get(k);
      if (c && Date.now() - c.t < msHist) return c.v;
      const v = await store.queryHist(l0, l1, movil, limite);
      if (hist.size > 50) hist.clear();
      hist.set(k, { t: Date.now(), v });
      return v;
    },
  };
}
module.exports = { conCache };
