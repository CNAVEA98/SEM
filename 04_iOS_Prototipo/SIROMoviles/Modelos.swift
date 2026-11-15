// SIRO Móviles · Prototipo iOS
// Modelos equivalentes a /api/bd, /api/estados, /api/historial, /api/eventos y /api/reconocimientos.

import Foundation

enum EstadoInt: String {
    case cerrado = "Cerrado"
    case abierto = "Abierto"
    case sinCom = "Sin comunicación"
    case pendiente = "Pendiente de integrar"
}

enum Nivel: String {
    case kv23 = "23 kV"
    case kv69 = "6,9 kV"
}

enum EstadoMovil {
    case energizada, sinTension, sinCom

    var texto: String {
        switch self {
        case .energizada: return "Energizada"
        case .sinTension: return "Sin tensión"
        case .sinCom: return "Sin comunicación"
        }
    }

    /// Misma forma que un interruptor: relleno, anillo o discontinuo.
    var marca: EstadoInt {
        switch self {
        case .energizada: return .cerrado
        case .sinTension: return .abierto
        case .sinCom: return .sinCom
        }
    }
}

struct Interruptor: Identifiable {
    var id: String { tag }
    let tag: String          // 52-00
    let etiqueta: String     // Int 23 kV
    let nivel: Nivel
    let modelo: String       // 845, T60, 760...
    var estado: EstadoInt
    let normal: EstadoInt

    /// Estado distinto del normal (solo cuando hay dato confiable).
    var anormal: Bool { (estado == .cerrado || estado == .abierto) && estado != normal }
}

struct Muestra: Identifiable {
    let t: Date
    let v23: Double?
    let v69: Double?
    let i: Double?
    var id: Date { t }
    var sinDato: Bool { v23 == nil && v69 == nil && i == nil }
}

struct Tramo: Identifiable {
    let id = UUID()
    let inicio: Date
    let fin: Date
    let estado: EstadoMovil
}

struct Movil: Identifiable {
    let id: String           // "SEM 1" ... "Sala 12"
    let subtitulo: String
    let esSala: Bool
    var interruptores: [Interruptor]
    var historia: [Muestra]  // 7 días cada 15 min
    var tramos: [Tramo]      // últimas 24 h
    var perdida: Perdida? = nil   // sin suministro desde la Sala 12 (o desde la Sala 1, por el STMG)

    var comunicacion: Bool { !(historia.last?.sinDato ?? true) }

    /// Inicio del corte de comunicación en curso.
    var sinComDesde: Date? {
        guard !comunicacion else { return nil }
        var desde = historia.last?.t
        for m in historia.reversed() {
            if !m.sinDato { break }
            desde = m.t
        }
        return desde
    }

    var ultimoDato: Muestra? { historia.last(where: { !$0.sinDato }) }
    var v23: Double? { comunicacion ? historia.last?.v23 : nil }
    var v69: Double? { comunicacion ? historia.last?.v69 : nil }
    var i: Double? { comunicacion ? historia.last?.i : nil }
    var mideTension: Bool { historia.contains { $0.v23 != nil || $0.v69 != nil } }

    var energ23: Bool {
        guard comunicacion, perdida == nil else { return false }
        if let v = v23 { return v > 1 }
        return interruptores.contains { $0.nivel == .kv23 && $0.estado == .cerrado }
    }

    var energ69: Bool {
        guard comunicacion, !esSala, perdida == nil else { return false }
        if let v = v69 { return v > 1 }
        return (i ?? 0) > 2
    }

    var estado: EstadoMovil {
        if !comunicacion { return .sinCom }
        return (energ23 || energ69) ? .energizada : .sinTension
    }
}

enum EstadoAlarma: String {
    case activa = "Activa"
    case reconocida = "Reconocida"
    case normalizada = "Normalizada"
}

struct Alarma: Identifiable {
    let id = UUID()
    let movil: String
    let interruptor: String
    let texto: String
    let desde: Date
    var estado: EstadoAlarma
    var reconocida: Date? = nil
    var operador: String? = nil
    var normalizada: Date? = nil

    /// Las alarmas del STMG (Sala 1, TP2, TP1, EM y el 52-01 de la Sala 12) van en su propia vista (web v9.4/9.6).
    var esStmg: Bool {
        ["Sala 1", "TP2", "TP1", "EM"].contains(movil) || (movil == "Sala 12" && interruptor == "52-01")
    }
}

/// Pérdida de suministro de una móvil: el alimentador de la Sala 12 que la alimenta quedó sin tensión
/// (perdTxt() de la web). `barra`: la barra de la Sala 12 quedó sin tensión; `stmg`: por falta de alimentación
/// desde la Sala 1 (con algún incoming cerrado), y entonces la alarma se reconoce en la vista STMG.
struct Perdida {
    let q: String
    let desde: Date?
    let barra: Bool
    let stmg: Bool

    var texto: String {
        let base: String
        if barra {
            base = stmg ? "Sin alimentación desde la Sala 1 (STMG): barra de 23 kV de la Sala 12 sin tensión"
                        : "Barra de 23 kV de la Sala 12 sin tensión (incoming abiertos)"
        } else {
            base = "Alimentador \(q) de la Sala 12 sin tensión"
        }
        return base + (desde.map { " · desde las \(Fmt.hora($0))" } ?? "")
    }
}

struct Maniobra: Identifiable {
    let id = UUID()
    let movil: String
    let interruptor: String
    let etiqueta: String
    let accion: EstadoInt    // .abierto o .cerrado
    let fecha: Date
}
