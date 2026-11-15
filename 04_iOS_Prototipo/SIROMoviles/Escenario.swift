// SUMELEC MLP · Prototipo iOS
// Escenarios de prueba con datos simulados. Cada escenario aplica maniobras sobre el estado base del Loop Mina y
// del STMG y deja que la app calcule lo mismo que la web 9.9:
//  - propagación de la energía desde la Sala 1 (Sala 1 → TP2 → TP1 → Sala 12 → EM y alimentadores del Loop Mina);
//  - alarmas: Loop Mina = interruptor que pasa de cerrado a abierto; STMG = solo la ruta y los acopladores
//    (DemoStmg.alarmables) al salir de su posición normal;
//  - pérdida de suministro de las SEM que cuelgan de un alimentador de la Sala 12 sin tensión.
// Solo simulación: la app no escribe en los relés (la versión real solo lee, función 04).

import Foundation

/// Una maniobra simulada: estación o móvil, interruptor, estado nuevo y hace cuántos minutos ocurrió.
struct EventoDemo {
    let est: String
    let q: String
    let a: EstadoInt
    let min: Double
}

enum Escenario: String, CaseIterable, Identifiable {
    case demo, normal, fallaCable, alimentador, sinSala1, sinCom
    var id: String { rawValue }

    var titulo: String {
        switch self {
        case .demo: return "Demostración completa"
        case .normal: return "Operación normal"
        case .fallaCable: return "Falla en el cable del 52-18"
        case .alimentador: return "Apertura del alimentador 52-10"
        case .sinSala1: return "Pérdida total desde la Sala 1"
        case .sinCom: return "Sin comunicación"
        }
    }

    var detalle: String {
        switch self {
        case .demo:
            return "SEM 1 sin comunicación, SEM 4 abre el 52-01 y TP1 pasa de J09 a J08. Igual a la demo de la web."
        case .normal:
            return "Todo en su posición normal, sin alarmas. SEM 6 en reserva y SEM 3 con el 52-05 de reserva."
        case .fallaCable:
            return "Como en la prueba del 15-11-2026: abren Sala 1 52-18 y TP2 J03. El circuito A mantiene todo energizado."
        case .alimentador:
            return "Abre el 52-10 de la Sala 12: SEM 2, SEM 5 y SEM 6 quedan sin suministro. Se reconoce en la Sala 12."
        case .sinSala1:
            return "Abren Sala 1 52-02 y 52-18: el STMG, la Sala 12 y todas las SEM quedan sin tensión. Se reconoce en el STMG."
        case .sinCom:
            return "SEM 1 sin comunicación hace 2 h y SEM 5 hace 12 min: valores en ámbar y gráficos con la hora del corte."
        }
    }

    var icono: String {
        switch self {
        case .demo: return "sparkles"
        case .normal: return "checkmark.seal"
        case .fallaCable: return "bolt.trianglebadge.exclamationmark"
        case .alimentador: return "arrow.down.right.circle"
        case .sinSala1: return "bolt.slash"
        case .sinCom: return "wifi.exclamationmark"
        }
    }

    var eventos: [EventoDemo] {
        switch self {
        case .demo:
            return [EventoDemo(est: "TP1", q: "J09", a: .abierto, min: 42),
                    EventoDemo(est: "TP1", q: "J08", a: .cerrado, min: 40),
                    EventoDemo(est: "SEM 4", q: "52-01", a: .abierto, min: 38)]
        case .normal, .sinCom:
            return []
        case .fallaCable:
            return [EventoDemo(est: "Sala 1", q: "52-18", a: .abierto, min: 6),
                    EventoDemo(est: "TP2", q: "J03", a: .abierto, min: 5.5)]
        case .alimentador:
            return [EventoDemo(est: "Sala 12", q: "52-10", a: .abierto, min: 4)]
        case .sinSala1:
            return [EventoDemo(est: "Sala 1", q: "52-02", a: .abierto, min: 3),
                    EventoDemo(est: "Sala 1", q: "52-18", a: .abierto, min: 2.8)]
        }
    }

    /// Móviles sin comunicación: id → minutos desde el corte.
    var sinComunicacion: [String: Double] {
        switch self {
        case .demo: return ["SEM 1": 125]
        case .sinCom: return ["SEM 1": 125, "SEM 5": 12]
        default: return [:]
        }
    }
}

/// Todo lo que muestra la app para un escenario.
struct DatosDemo {
    var moviles: [Movil]
    var alarmas: [Alarma]
    var maniobras: [Maniobra]
    var stmg: [StmgEstacion]
    var maniobrasStmg: [Maniobra]
}

enum Simulacion {
    /// Alimentadores de la Sala 12 y las móviles que cuelgan de cada uno (columna `alimenta` de la BD).
    static let alimenta: [String: [String]] = [
        "52-06": ["SEM 1", "SEM 3"],
        "52-09": ["SEM 7"],
        "52-10": ["SEM 2", "SEM 5", "SEM 6"],
    ]

    /// Cantidad de muestras (cada 15 min, la 0 es la actual) que caen después de un evento de hace `min` minutos.
    static func muestrasDesde(_ min: Double) -> Range<Int> { 0..<max(1, Int((min / 15).rounded(.up))) }

    static func generar(ahora: Date, escenario: Escenario) -> DatosDemo {
        let lm = Demo.base(ahora: ahora)
        let sb = DemoStmg.base(ahora: ahora)
        var defs = lm.defs
        var stmg = sb.estaciones
        var maniobras = lm.maniobras, maniobrasStmg = sb.maniobras
        var alarmas = lm.alarmas + sb.alarmas
        func t(_ min: Double) -> Date { ahora.addingTimeInterval(-min * 60) }

        // 1. Maniobras del escenario, de la más antigua a la más reciente
        for ev in escenario.eventos.sorted(by: { $0.min > $1.min }) {
            let fecha = t(ev.min)
            if DemoStmg.ids.contains(ev.est), let k = stmg.firstIndex(where: { $0.id == ev.est }) {
                guard let antes = stmg[k].fijar(ev.q, ev.a), antes.estado != ev.a else { continue }
                let deStmg = ev.est != "Sala 12" || ev.q == "52-01"
                if deStmg {
                    maniobrasStmg.append(Maniobra(movil: ev.est, interruptor: ev.q, etiqueta: antes.funcion, accion: ev.a, fecha: fecha))
                    if DemoStmg.alarmables[ev.est]?.contains(ev.q) == true, ev.a != antes.normal {
                        let txt = ev.a == .abierto ? "Apertura · \(antes.funcion)"
                                                   : "Cierre · \(antes.funcion) (normal abierto)"
                        alarmas.append(Alarma(movil: ev.est, interruptor: ev.q, texto: txt, desde: fecha, estado: .activa))
                    }
                } else {
                    // Incoming y alimentadores de la Sala 12: van al Loop Mina
                    let etq = ev.q == "52-03" || ev.q == "52-05" ? "Incoming \(ev.q == "52-03" ? 1 : 2)" : "Alim. \(ev.q)"
                    maniobras.append(Maniobra(movil: "Sala 12", interruptor: ev.q, etiqueta: etq, accion: ev.a, fecha: fecha))
                    if ev.a == .abierto, antes.normal == .cerrado {
                        let txt = etq.hasPrefix("Incoming") ? "Apertura del \(etq.lowercased())" : "Apertura del alimentador \(ev.q)"
                        alarmas.append(Alarma(movil: "Sala 12", interruptor: ev.q, texto: txt, desde: fecha, estado: .activa))
                    }
                }
            } else if let k = defs.firstIndex(where: { $0.id == ev.est }),
                      let j = defs[k].ints.firstIndex(where: { $0.tag == ev.q }) {
                let antes = defs[k].ints[j]
                guard antes.estado != ev.a else { continue }
                defs[k].ints[j].estado = ev.a
                maniobras.append(Maniobra(movil: ev.est, interruptor: ev.q, etiqueta: antes.etiqueta, accion: ev.a, fecha: fecha))
                if ev.a == .abierto {
                    if ev.q == "52-00" { defs[k].perfil.sinTension23.append(muestrasDesde(ev.min)) }
                    if ev.q == "52-01" { defs[k].perfil.sinTension69.append(muestrasDesde(ev.min)) }
                    if antes.normal == .cerrado {
                        let txt: String
                        switch ev.q {
                        case "52-00": txt = "Apertura del interruptor 23 kV"
                        case "52-01": txt = "Apertura del interruptor 6,9 kV"
                        default: txt = "Apertura del alimentador \(antes.etiqueta)"
                        }
                        alarmas.append(Alarma(movil: ev.est, interruptor: ev.q, texto: txt, desde: fecha, estado: .activa))
                    }
                }
            }
        }

        // 2. Energía desde la Sala 1
        DemoStmg.energizar(&stmg)

        // 3. La Sala 12 del Loop Mina toma sus estados del STMG (una sola fuente)
        var perdidas: [String: Perdida] = [:]
        var corteSala: Date? = nil
        if let s12 = stmg.first(where: { $0.id == "Sala 12" }), let ks = defs.firstIndex(where: { $0.sala }) {
            for j in defs[ks].ints.indices {
                if let c = s12.celda(defs[ks].ints[j].tag) { defs[ks].ints[j].estado = c.estado }
            }
            // Los alimentadores cuelgan de la barra 2 (barra única con el acoplador cerrado)
            let bus = s12.barras.count > 1 ? s12.barras[1].energizada : s12.energizada
            let inc = ["52-03", "52-05"].compactMap { s12.celda($0) }
            let incCerrado = inc.contains { $0.estado == .cerrado }
            // Hora del corte: la maniobra más reciente que explica la barra sin tensión
            let causasBarra = escenario.eventos.filter { ["Sala 1", "TP2", "TP1"].contains($0.est) || ($0.est == "Sala 12" && ($0.q == "52-03" || $0.q == "52-05")) }
            if !bus, let ev = causasBarra.min(by: { $0.min < $1.min }) {
                corteSala = t(ev.min)
                defs[ks].perfil.sinTension23.append(muestrasDesde(ev.min))
            }
            for (q, ids) in alimenta {
                guard let c = s12.celda(q), c.estado == .cerrado || c.estado == .abierto else { continue }
                let en = bus && c.estado == .cerrado
                if en { continue }
                var desde: Date? = nil
                if c.estado == .abierto, let ev = escenario.eventos.first(where: { $0.est == "Sala 12" && $0.q == q }) { desde = t(ev.min) }
                if !bus, let d = corteSala, desde == nil || d > desde! { desde = d }
                for id in ids {
                    perdidas[id] = Perdida(q: q, desde: desde, barra: !bus, stmg: !bus && incCerrado)
                }
            }
        }

        // 4. Móviles sin comunicación y sin suministro: la historia refleja el corte
        for k in defs.indices {
            let id = defs[k].id
            if let min = escenario.sinComunicacion[id] {
                defs[k].perfil.sinCom.append(muestrasDesde(min))
                for j in defs[k].ints.indices where defs[k].ints[j].estado != .pendiente {
                    defs[k].ints[j].estado = .sinCom
                }
            }
            if let p = perdidas[id] {
                let min = p.desde.map { ahora.timeIntervalSince($0) / 60 } ?? 1
                defs[k].perfil.sinTension23.append(muestrasDesde(min))
            }
        }

        let moviles = defs.map { d -> Movil in
            let h = Demo.muestras(d.perfil, ahora: ahora)
            return Movil(id: d.id, subtitulo: d.sub, esSala: d.sala, interruptores: d.ints, historia: h,
                         tramos: Demo.tramos(h, ahora: ahora), perdida: perdidas[d.id])
        }

        return DatosDemo(moviles: moviles,
                         alarmas: alarmas.sorted { $0.desde > $1.desde },
                         maniobras: maniobras.sorted { $0.fecha > $1.fecha },
                         stmg: stmg,
                         maniobrasStmg: maniobrasStmg.sorted { $0.fecha > $1.fecha })
    }
}
