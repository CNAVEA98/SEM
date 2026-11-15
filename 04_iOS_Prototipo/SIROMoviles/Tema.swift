// SIRO Móviles · Prototipo iOS
// Tokens de color copiados de 01_Programa/web/styles.css (tema claro y tema oscuro grafito).
// Colores de estado según ISA-101 / IEC 60073: un solo tono por significado.

import SwiftUI
import UIKit

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xff) / 255,
                  green: CGFloat((hex >> 8) & 0xff) / 255,
                  blue: CGFloat(hex & 0xff) / 255,
                  alpha: 1)
    }
}

extension Color {
    /// Color que cambia solo con el modo claro u oscuro del iPhone.
    init(_ claro: UInt32, _ oscuro: UInt32) {
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: oscuro) : UIColor(hex: claro) })
    }
}

enum Tema {
    // Superficies y texto
    static let bg      = Color(0xeef2f4, 0x0a0a0b)
    static let layer   = Color(0xffffff, 0x151516)
    static let layer2  = Color(0xf1f5f7, 0x1e1e20)
    static let borde   = Color(0xe1e8ec, 0x2a2a2d)
    static let bordeF  = Color(0x9aabb5, 0x5c5c61)
    static let texto   = Color(0x14303a, 0xf2f2f3)
    static let texto2  = Color(0x4a626d, 0xbcbcc0)
    static let texto3  = Color(0x586d78, 0x8d8d93)

    // Marca MLP
    static let brand   = Color(0x186170, 0x79bcb6)
    static let mint    = Color(0x79bcb6, 0x79bcb6)
    static let naranja = Color(0xff7500, 0xff7500)

    // Estados (no agregar tonos nuevos)
    static let on      = Color(0x0e8a83, 0x79bcb6)   // energizada / cerrado (relleno)
    static let onTx    = Color(0x0a5c59, 0xa5d8d3)
    static let onSoft  = Color(0xd5efee, 0x132b2a)
    static let anillo  = bordeF                       // sin tensión / abierto (anillo gris)
    static let nc      = Color(0xa87700, 0xe0b11a)   // sin comunicación (ámbar discontinuo)
    static let ncTx    = Color(0x6b5000, 0xf1c96a)
    static let ncSoft  = Color(0xfbf1cf, 0x2a2309)
    static let pd      = Color(0x8a9ba4, 0x6b6b71)   // pendiente de integrar (gris punteado)
    static let err     = Color(0xd3222a, 0xff5c61)   // alarma (exclusivo)
    static let errSoft = Color(0xfdeceb, 0x341416)

    // Series de gráficos (son datos, no estados)
    static let c1 = Color(0x186170, 0x79bcb6)
    static let c2 = Color(0xe8650a, 0xff8a2b)
    static let c3 = Color(0x7d4fd6, 0xb99bff)
}

enum Fmt {
    private static func f(_ patron: String) -> DateFormatter {
        let d = DateFormatter()
        d.locale = Locale(identifier: "es_CL")
        d.dateFormat = patron
        return d
    }
    static let hhmm = f("HH:mm")
    static let hhmmss = f("HH:mm:ss")
    static let diaHora = f("dd-MM HH:mm")

    static func hora(_ d: Date) -> String { hhmm.string(from: d) }
    static func horaSeg(_ d: Date) -> String { hhmmss.string(from: d) }
    static func diaHora(_ d: Date) -> String { diaHora.string(from: d) }

    /// Número con coma decimal, como en la web.
    static func num(_ v: Double?, _ dec: Int = 2) -> String {
        guard let v = v else { return "—" }
        return String(format: "%.\(dec)f", v).replacingOccurrences(of: ".", with: ",")
    }

    static func hace(_ d: Date, _ ahora: Date = Date()) -> String {
        let m = Int(ahora.timeIntervalSince(d) / 60)
        if m < 1 { return "recién" }
        if m < 60 { return "hace \(m) min" }
        let h = m / 60
        if h < 48 { return "hace \(h) h \(m % 60) min" }
        return "hace \(h / 24) d"
    }
}
