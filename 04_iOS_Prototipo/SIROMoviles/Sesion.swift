// SUMELEC MLP · Prototipo iOS
// Perfil de ingreso. En el prototipo no hay servidor de usuarios: el PIN solo se valida en forma (4 dígitos).
// En una versión real se validaría contra el directorio de la faena; el PIN nunca se guarda en el teléfono.

import Foundation

enum Perfil: String, CaseIterable, Identifiable {
    case operador, supervisor, consulta
    var id: String { rawValue }

    var nombre: String {
        switch self {
        case .operador: return "Operador"
        case .supervisor: return "Supervisor"
        case .consulta: return "Consulta"
        }
    }

    var detalle: String {
        switch self {
        case .operador: return "Sala de control · supervisa y reconoce alarmas"
        case .supervisor: return "Jefatura de turno · supervisa y reconoce alarmas"
        case .consulta: return "Solo lectura · no reconoce alarmas"
        }
    }

    var icono: String {
        switch self {
        case .operador: return "person.badge.shield.checkmark"
        case .supervisor: return "person.2.badge.gearshape"
        case .consulta: return "eye"
        }
    }

    /// Reconocer alarmas requiere identificar a la persona.
    var puedeReconocer: Bool { self != .consulta }
    var pideCredenciales: Bool { self != .consulta }
}

struct Sesion {
    let nombre: String
    let perfil: Perfil
    let desde: Date

    /// Texto que queda en el registro de reconocimiento (antes era siempre «Sala de control»).
    var firma: String { perfil == .consulta ? "Consulta" : "\(nombre) · \(perfil.nombre)" }

    var iniciales: String {
        let p = nombre.split(separator: " ").prefix(2).compactMap { $0.first }
        return p.isEmpty ? "?" : String(p).uppercased()
    }
}
