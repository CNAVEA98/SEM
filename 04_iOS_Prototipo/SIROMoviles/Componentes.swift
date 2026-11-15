// SIRO Móviles · Prototipo iOS
// Piezas visuales reutilizables: marcas de estado, logo, tarjetas, sparkline y confirmación de alarmas.

import SwiftUI

/// Marca de estado: lo distingue la forma, no solo el color.
/// Relleno teal = cerrado/energizada · anillo gris = abierto/sin tensión ·
/// ámbar discontinuo = sin comunicación · gris punteado = pendiente.
struct Marca: View {
    let estado: EstadoInt
    var tam: CGFloat = 14
    var circulo = false

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: circulo ? tam / 2 : tam * 0.22)
        Group {
            switch estado {
            case .cerrado:
                forma.fill(Tema.on)
            case .abierto:
                forma.strokeBorder(Tema.anillo, lineWidth: max(1.5, tam / 8))
            case .sinCom:
                forma.fill(Tema.ncSoft)
                    .overlay(forma.strokeBorder(Tema.nc, style: StrokeStyle(lineWidth: max(1.5, tam / 8), dash: [3, 2])))
            case .pendiente:
                forma.strokeBorder(Tema.pd, style: StrokeStyle(lineWidth: 1.5, lineCap: .round, dash: [0.5, 3]))
            }
        }
        .frame(width: tam, height: tam)
        .accessibilityLabel(estado.rawValue)
    }
}

/// Símbolo de Minera Los Pelambres (asset MarcaMLP, recoloreado desde la marca de agua de la plantilla MLP).
struct Logo: View {
    var tam: CGFloat = 26
    var body: some View {
        Image("MarcaMLP")
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(width: tam, height: tam)
            .accessibilityLabel("Minera Los Pelambres")
    }
}

struct Tarjeta<Contenido: View>: View {
    let titulo: String
    var ayuda: String? = nil
    @ViewBuilder var contenido: Contenido

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(titulo).font(.headline).foregroundStyle(Tema.texto)
                if let a = ayuda {
                    Text(a).font(.caption).foregroundStyle(Tema.texto3)
                }
            }
            contenido
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tema.layer, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Tema.borde))
    }
}

struct Leyenda: View {
    var body: some View {
        HStack(spacing: 14) {
            item(.cerrado, "Energizada")
            item(.abierto, "Sin tensión")
            item(.sinCom, "Sin com.")
            item(.pendiente, "Pendiente")
        }
        .font(.caption2)
        .foregroundStyle(Tema.texto2)
    }

    private func item(_ e: EstadoInt, _ t: String) -> some View {
        HStack(spacing: 5) { Marca(estado: e, tam: 10); Text(t) }
    }
}

/// Tensión de las últimas 24 h; los huecos sin comunicación cortan la línea.
struct Sparkline: View {
    let valores: [Double?]
    var color: Color = Tema.on

    var body: some View {
        GeometryReader { g in
            let vs = valores.compactMap { $0 }
            let lo = vs.min() ?? 0, hi = vs.max() ?? 1
            let rango = max(hi - lo, 0.0001)
            Path { p in
                var levantado = true
                for (k, v) in valores.enumerated() {
                    guard let v = v else { levantado = true; continue }
                    let x = g.size.width * CGFloat(k) / CGFloat(max(valores.count - 1, 1))
                    let y = g.size.height * (1 - CGFloat((v - lo) / rango))
                    if levantado { p.move(to: CGPoint(x: x, y: y)); levantado = false }
                    else { p.addLine(to: CGPoint(x: x, y: y)) }
                }
            }
            .stroke(color, style: StrokeStyle(lineWidth: 1.5, lineJoin: .round))
        }
    }
}

struct Pastilla: View {
    let texto: String
    let fondo: Color
    let tinta: Color
    var body: some View {
        Text(texto)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(fondo, in: Capsule())
            .foregroundStyle(tinta)
    }
}

/// Reconocer una alarma siempre pide confirmación (regla de la pantalla de sala).
struct ConfirmarReconocer: ViewModifier {
    @Binding var alarma: Alarma?
    let store: Store

    func body(content: Content) -> some View {
        content.alert("¿Reconocer la alarma?",
                      isPresented: Binding(get: { alarma != nil }, set: { if !$0 { alarma = nil } }),
                      presenting: alarma) { a in
            Button("Cancelar", role: .cancel) {}
            Button("Reconocer") { store.reconocer(a) }
        } message: { a in
            Text("\(a.movil) · \(a.interruptor): \(a.texto).\nQuedará registrado a nombre de «\(store.sesion?.firma ?? "Sala de control")».")
        }
    }
}

/// Pie de página, igual que el de la web (derechos, autores, versión y aviso legal desplegable).
struct PiePagina: View {
    @State private var verLegal = false
    static let version = "Prototipo iOS 0.3 · base web v9.9 · datos simulados"

    var body: some View {
        VStack(spacing: 6) {
            Divider().padding(.bottom, 6)
            Text("© 2026 SIRO Móviles. Todos los derechos reservados.")
            (Text("Diseño y desarrollo: ") + Text("Manuel Aguilar Jara").bold() + Text(" · ") + Text("Cristóbal Navea Valdes").bold())
                .multilineTextAlignment(.center)
            Text(PiePagina.version).foregroundStyle(Tema.texto3)
            Button(verLegal ? "Ocultar aviso legal" : "Aviso legal") {
                withAnimation(.easeInOut(duration: 0.2)) { verLegal.toggle() }
            }
            .font(.caption2.weight(.semibold))
            .padding(.top, 2)
            if verLegal {
                Text("Este software, su diseño, interfaz, código fuente y documentación son obra protegida por la Ley N.º 17.336 sobre Propiedad Intelectual (Chile) y los tratados internacionales aplicables. Queda prohibida su reproducción, distribución, modificación, ingeniería inversa o comunicación pública, total o parcial, sin autorización escrita de sus titulares. Uso restringido a personal autorizado de Bbosch S.A. y Minera Los Pelambres. GE, Multilin y EnerVista son marcas de sus respectivos propietarios y se mencionan solo para identificar equipos; no implican afiliación ni patrocinio. La información mostrada es referencial y de apoyo a la operación: no reemplaza al sistema SCADA ni a los procedimientos de operación vigentes, y se entrega «tal cual», sin garantía de disponibilidad ni exactitud; los titulares no responden por decisiones tomadas a partir de ella.")
                    .font(.system(size: 10))
                    .foregroundStyle(Tema.texto3)
                    .multilineTextAlignment(.leading)
                    .padding(.top, 4)
                    .transition(.opacity)
            }
        }
        .font(.caption2)
        .foregroundStyle(Tema.texto2)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.top, 20)
        .padding(.bottom, 8)
    }
}
