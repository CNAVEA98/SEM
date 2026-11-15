// SIRO Móviles · Prototipo iOS
// Datos simulados del Loop Mina (sin relés, sin IP ni datos reales). Estado base, común a todos los escenarios:
//  - SEM 3 tuvo un corte de comunicación de ~1 h hace 5 h; SEM 2 una apertura del 52-01 hace ~18 h (normalizada).
//  - SEM 6 en reserva (abierta como estado normal, sin alarma).
//  - SEM 3 con el alimentador 52-05 de reserva (abierto como estado normal).
//  - Interruptores, etiquetas y modelos de relé como en BD_Moviles.csv (52-00, 52-01 y 4 alimentadores).
//  - Sala 12 con 52-07 y 52-08 pendientes.
// Lo que cambia por escenario (aperturas, cortes de comunicación, pérdidas de suministro) está en Escenario.swift.

import Foundation

enum Demo {
    static let paso: TimeInterval = 15 * 60
    static let n = 7 * 96

    struct Perfil {
        var v23: Double?
        var v69: Double?
        var i: Double
        var semilla: Double
        var sinCom: [Range<Int>] = []        // índices hacia atrás (0 = ahora)
        var sinTension23: [Range<Int>] = []
        var sinTension69: [Range<Int>] = []
    }

    static func muestras(_ p: Perfil, ahora: Date) -> [Muestra] {
        (0..<n).map { k -> Muestra in
            let atras = n - 1 - k
            let t = ahora.addingTimeInterval(-Double(atras) * paso)
            if p.sinCom.contains(where: { $0.contains(atras) }) {
                return Muestra(t: t, v23: nil, v69: nil, i: nil)
            }
            let h = Double(k) / 96.0 * 2 * Double.pi
            let ruido = sin(Double(k) * 0.37 + p.semilla) * 0.5 + sin(Double(k) * 1.31 + p.semilla * 2) * 0.3
            let carga = 0.8 + 0.2 * sin(h - 1.2) + 0.05 * ruido
            let off23 = p.sinTension23.contains { $0.contains(atras) }
            let off69 = off23 || p.sinTension69.contains { $0.contains(atras) }
            var v23: Double? = nil
            if let nom = p.v23 {
                v23 = off23 ? 0 : nom * (1 + 0.004 * sin(h + p.semilla) + 0.002 * ruido - 0.004 * (carga - 0.8))
            }
            var v69: Double? = nil
            if let nom = p.v69 {
                v69 = off69 ? 0 : nom * (1 + 0.005 * sin(h + p.semilla + 0.4) + 0.002 * ruido - 0.006 * (carga - 0.8))
            }
            return Muestra(t: t, v23: v23, v69: v69, i: off69 ? 0 : p.i * carga)
        }
    }

    static func tramos(_ m: [Muestra], ahora: Date) -> [Tramo] {
        let ult = Array(m.suffix(97))
        var out: [Tramo] = []
        for (k, s) in ult.enumerated() {
            let fin = k + 1 < ult.count ? ult[k + 1].t : ahora
            let e: EstadoMovil
            if s.sinDato { e = .sinCom }
            else if (s.v23 ?? 0) > 1 || (s.v69 ?? 0) > 1 || (s.i ?? 0) > 2 { e = .energizada }
            else { e = .sinTension }
            if let u = out.last, u.estado == e {
                out[out.count - 1] = Tramo(inicio: u.inicio, fin: fin, estado: e)
            } else {
                out.append(Tramo(inicio: s.t, fin: fin, estado: e))
            }
        }
        return out
    }

    static func i(_ tag: String, _ etq: String, _ nivel: Nivel, _ modelo: String,
                  _ estado: EstadoInt, normal: EstadoInt = .cerrado) -> Interruptor {
        Interruptor(tag: tag, etiqueta: etq, nivel: nivel, modelo: modelo, estado: estado, normal: normal)
    }

    /// Cuatro alimentadores de 6,9 kV (52-02 a 52-05), como en BD_Moviles.csv.
    /// Los de `abiertos` quedan abiertos como estado normal (reserva).
    static func alim(_ etq: [String], _ modelo: String, abiertos: [String] = []) -> [Interruptor] {
        etq.enumerated().map { k, e in
            let tag = "52-0\(k + 2)"
            let ab = abiertos.contains(tag)
            return i(tag, e, .kv69, modelo, ab ? .abierto : .cerrado, normal: ab ? .abierto : .cerrado)
        }
    }

    /// Definición de una móvil antes de generar su historia (el escenario ajusta estados y perfiles).
    struct Def {
        let id: String
        let sub: String
        var sala = false
        var ints: [Interruptor]
        var perfil: Perfil
    }

    static func base(ahora: Date) -> (defs: [Def], maniobras: [Maniobra], alarmas: [Alarma]) {
        func atras(_ min: Double) -> Date { ahora.addingTimeInterval(-min * 60) }

        let defs = [
            Def(id: "SEM 1", sub: "745 · 760 por activar", ints: [
                i("52-00", "Int 23 kV", .kv23, "745", .cerrado),
                i("52-01", "Int 6,9 kV", .kv69, "745", .cerrado),
                i("52-02", "52-2", .kv69, "760", .pendiente),
                i("52-03", "52-3", .kv69, "760", .pendiente),
                i("52-04", "52-4", .kv69, "760", .pendiente),
                i("52-05", "52-5", .kv69, "760", .pendiente),
            ], perfil: Perfil(v23: nil, v69: nil, i: 182, semilla: 0.4, sinCom: [300..<306])),
            Def(id: "SEM 2", sub: "845 + 850 · mapa S8", ints: [
                i("52-00", "52-23KV", .kv23, "845", .cerrado),
                i("52-01", "52-6,9KV", .kv69, "845", .cerrado),
            ] + alim(["52-1", "52-2", "52-3", "52-4"], "850"),
            perfil: Perfil(v23: 23.1, v69: 6.93, i: 214, semilla: 1.1, sinTension69: [70..<75])),
            Def(id: "SEM 3", sub: "845 + 850 · mapa S8", ints: [
                i("52-00", "52-00", .kv23, "845", .cerrado),
                i("52-01", "52-01", .kv69, "845", .cerrado),
            ] + alim(["52-2", "52-3", "52-4", "52-5"], "850", abiertos: ["52-05"]),
            perfil: Perfil(v23: 23.05, v69: 6.95, i: 168, semilla: 2.3, sinCom: [18..<23])),
            Def(id: "SEM 4", sub: "845 + 850 · mapa S8", ints: [
                i("52-00", "52-23KV", .kv23, "845", .cerrado),
                i("52-01", "52-6,9KV", .kv69, "845", .cerrado),
            ] + alim(["52-1", "52-2", "52-3", "52-4"], "850"),
            perfil: Perfil(v23: 23.12, v69: 6.91, i: 196, semilla: 3.7)),
            Def(id: "SEM 5", sub: "T60 + F35 · mapas UR6/UR8", ints: [
                i("52-00", "Q0", .kv23, "T60", .cerrado),
                i("52-01", "L01", .kv69, "T60", .cerrado),
            ] + alim(["L02", "L03", "L04", "L05"], "F35"),
            perfil: Perfil(v23: 23.0, v69: 6.92, i: 241, semilla: 4.2)),
            Def(id: "SEM 6", sub: "T60 + F35 · en reserva", ints: [
                i("52-00", "Q0", .kv23, "T60", .abierto, normal: .abierto),
                i("52-01", "L01", .kv69, "T60", .abierto, normal: .abierto),
            ] + alim(["L02", "L03", "L04", "L05"], "F35"),
            perfil: Perfil(v23: 23.08, v69: 6.94, i: 120, semilla: 5.5, sinTension23: [0..<200])),
            Def(id: "SEM 7", sub: "T60 + F35 · desde Sala 12", ints: [
                i("52-00", "Q0", .kv23, "T60", .cerrado),
                i("52-01", "L01", .kv69, "T60", .cerrado),
            ] + alim(["L02", "L03", "L04", "L05"], "F35"),
            perfil: Perfil(v23: 23.02, v69: 6.9, i: 150, semilla: 6.1)),
            // Los estados de la Sala 12 se copian del área STMG (una sola fuente para los dos unilineales).
            Def(id: "Sala 12", sub: "L90 · 760 · barra 23 kV", sala: true, ints: [
                i("52-03", "Incoming 1", .kv23, "L90", .cerrado),
                i("52-05", "Incoming 2", .kv23, "L90", .cerrado),
                i("52-06", "Alim. 52-06", .kv23, "760", .cerrado),
                i("52-07", "Alim. 52-07", .kv23, "—", .pendiente),
                i("52-08", "Alim. 52-08", .kv23, "—", .pendiente),
                i("52-09", "Alim. 52-09", .kv23, "760", .cerrado),
                i("52-10", "Alim. 52-10", .kv23, "760", .cerrado),
            ], perfil: Perfil(v23: 23.04, v69: nil, i: 294, semilla: 7.3)),
        ]

        let maniobras = [
            Maniobra(movil: "SEM 2", interruptor: "52-01", etiqueta: "52-6,9KV", accion: .cerrado, fecha: atras(17 * 60 + 25)),
            Maniobra(movil: "SEM 2", interruptor: "52-01", etiqueta: "52-6,9KV", accion: .abierto, fecha: atras(18 * 60 + 40)),
            Maniobra(movil: "SEM 6", interruptor: "52-01", etiqueta: "L01", accion: .abierto, fecha: atras(49 * 60 + 58)),
            Maniobra(movil: "SEM 6", interruptor: "52-00", etiqueta: "Q0", accion: .abierto, fecha: atras(49 * 60 + 55)),
            Maniobra(movil: "Sala 12", interruptor: "52-09", etiqueta: "Alim. 52-09", accion: .cerrado, fecha: atras(75 * 60 + 30)),
            Maniobra(movil: "Sala 12", interruptor: "52-09", etiqueta: "Alim. 52-09", accion: .abierto, fecha: atras(76 * 60)),
        ]

        let alarmas = [
            Alarma(movil: "SEM 2", interruptor: "52-01", texto: "Apertura del interruptor 6,9 kV", desde: atras(18 * 60 + 40),
                   estado: .normalizada, reconocida: atras(18 * 60 + 31), operador: "Sala de control", normalizada: atras(17 * 60 + 25)),
            Alarma(movil: "Sala 12", interruptor: "52-09", texto: "Apertura del alimentador 52-09", desde: atras(76 * 60),
                   estado: .normalizada, reconocida: atras(75 * 60 + 52), operador: "Sala de control", normalizada: atras(75 * 60 + 30)),
        ]

        return (defs, maniobras, alarmas)
    }
}
