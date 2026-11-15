// SIRO Móviles · Prototipo iOS
// Pestaña «24 h»: estado de cada móvil en el tiempo. Triángulos rojos = aperturas.

import SwiftUI

struct Linea24View: View {
    @Environment(Store.self) private var store

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 14) {
                        HStack(spacing: 5) { Marca(estado: .cerrado, tam: 10); Text("Energizada") }
                        HStack(spacing: 5) { Marca(estado: .abierto, tam: 10); Text("Sin tensión") }
                        HStack(spacing: 5) { Marca(estado: .sinCom, tam: 10); Text("Sin comunicación") }
                    }
                    .font(.caption2).foregroundStyle(Tema.texto2)

                    VStack(spacing: 0) {
                        TimelineView(.everyMinute) { ctx in
                            let fin = ctx.date
                            let inicio = fin.addingTimeInterval(-24 * 3600)
                            VStack(spacing: 0) {
                                ForEach(store.moviles) { m in
                                    NavigationLink(value: m.id) {
                                        fila(m, inicio: inicio, fin: fin)
                                    }
                                    .buttonStyle(.plain)
                                    if m.id != store.moviles.last?.id { Divider().padding(.leading, 76) }
                                }
                                eje(fin: fin).padding(.top, 6)
                            }
                        }
                    }
                    .padding(12)
                    .background(Tema.layer, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(Tema.borde))

                    Text("Toque una fila para abrir el detalle de la móvil.")
                        .font(.caption).foregroundStyle(Tema.texto3)
                    PiePagina()
                }
                .padding(16)
            }
            .background(Tema.bg)
            .navigationTitle("Últimas 24 horas")
            .navigationDestination(for: String.self) { DetalleMovilView(id: $0) }
        }
    }

    private func fila(_ m: Movil, inicio: Date, fin: Date) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 1) {
                Text(m.id).font(.subheadline.weight(.semibold))
                Text(m.estado.texto).font(.system(size: 10))
                    .foregroundStyle(m.estado == .sinCom ? Tema.ncTx : Tema.texto3)
            }
            .frame(width: 66, alignment: .leading)
            BarraTramos(tramos: m.tramos, inicio: inicio, fin: fin,
                        aperturas: store.maniobras.filter { $0.movil == m.id && $0.accion == .abierto }.map(\.fecha))
        }
        .padding(.vertical, 8)
        .contentShape(Rectangle())
    }

    private func eje(fin: Date) -> some View {
        HStack(spacing: 0) {
            Color.clear.frame(width: 76)
            ForEach([24, 18, 12, 6, 0], id: \.self) { h in
                Text(h == 0 ? "Ahora" : Fmt.hora(fin.addingTimeInterval(-Double(h) * 3600)))
                    .font(.system(size: 10).monospacedDigit())
                    .foregroundStyle(Tema.texto3)
                    .frame(maxWidth: .infinity, alignment: h == 24 ? .leading : (h == 0 ? .trailing : .center))
            }
        }
    }
}

struct BarraTramos: View {
    let tramos: [Tramo]
    let inicio: Date
    let fin: Date
    let aperturas: [Date]

    var body: some View {
        Canvas { ctx, s in
            let total = fin.timeIntervalSince(inicio)
            func x(_ d: Date) -> CGFloat {
                CGFloat(min(max(d.timeIntervalSince(inicio) / total, 0), 1)) * s.width
            }
            let y0: CGFloat = 9, h = s.height - 12
            for t in tramos {
                let x0 = x(t.inicio), x1 = x(t.fin)
                guard x1 > x0 else { continue }
                let r = CGRect(x: x0, y: y0, width: x1 - x0, height: h)
                switch t.estado {
                case .energizada:
                    ctx.fill(Path(r), with: .color(Tema.on))
                case .sinTension:
                    ctx.stroke(Path(r.insetBy(dx: 0.75, dy: 0.75)), with: .color(Tema.anillo), lineWidth: 1.5)
                case .sinCom:
                    ctx.fill(Path(r), with: .color(Tema.ncSoft))
                    ctx.stroke(Path(r.insetBy(dx: 0.75, dy: 0.75)), with: .color(Tema.nc),
                               style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                }
            }
            for a in aperturas where a >= inicio {
                let cx = x(a)
                var p = Path()
                p.move(to: CGPoint(x: cx - 5, y: 0))
                p.addLine(to: CGPoint(x: cx + 5, y: 0))
                p.addLine(to: CGPoint(x: cx, y: 8))
                p.closeSubpath()
                ctx.fill(p, with: .color(Tema.err))
            }
        }
        .frame(height: 34)
    }
}
