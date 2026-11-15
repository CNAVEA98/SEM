// SIRO Móviles · Prototipo iOS
// Pestaña «Gráficos»: tensiones y corriente por móvil, 6 h / 24 h / 7 d.
// Mantener el dedo sobre el gráfico muestra el valor (equivale a pasar el cursor en la web).
// Una móvil sin comunicación sigue siendo seleccionable (sirve para ver la hora del corte).

import SwiftUI
import Charts

struct PuntoSerie: Identifiable {
    let id: Int
    let t: Date
    let v: Double
    let tramo: Int
}

struct Hueco: Identifiable {
    let id: Int
    let inicio: Date
    let fin: Date
}

enum Serie {
    static func puntos(_ m: [Muestra], _ kp: KeyPath<Muestra, Double?>) -> [PuntoSerie] {
        var out: [PuntoSerie] = []
        var tramo = 0, cortado = false
        for (k, s) in m.enumerated() {
            if let v = s[keyPath: kp] {
                if cortado { tramo += 1; cortado = false }
                out.append(PuntoSerie(id: k, t: s.t, v: v, tramo: tramo))
            } else {
                cortado = true
            }
        }
        return out
    }

    static func huecos(_ m: [Muestra]) -> [Hueco] {
        var out: [Hueco] = []
        var inicio: Date? = nil
        for (k, s) in m.enumerated() {
            if s.sinDato {
                if inicio == nil { inicio = s.t }
            } else if let i = inicio {
                out.append(Hueco(id: k, inicio: i, fin: s.t))
                inicio = nil
            }
        }
        if let i = inicio, let u = m.last { out.append(Hueco(id: m.count, inicio: i, fin: u.t)) }
        return out
    }
}

struct GraficoSerie: View {
    let titulo: String
    let unidad: String
    let decimales: Int
    let color: Color
    let muestras: [Muestra]
    let kp: KeyPath<Muestra, Double?>
    let maniobras: [Maniobra]
    @State private var sel: Date?

    private var pts: [PuntoSerie] { Serie.puntos(muestras, kp) }

    private var dominio: ClosedRange<Double> {
        let vs = pts.map(\.v)
        let lo = vs.min() ?? 0, hi = vs.max() ?? 1
        let pad = max((hi - lo) * 0.15, 0.02)
        return (lo - pad)...(hi + pad)
    }

    private var visibles: [Maniobra] {
        guard let a = muestras.first?.t else { return [] }
        return maniobras.filter { $0.fecha >= a }
    }

    private var elegido: PuntoSerie? {
        guard let s = sel else { return nil }
        return pts.min { abs($0.t.timeIntervalSince(s)) < abs($1.t.timeIntervalSince(s)) }
    }

    var body: some View {
        let dom = dominio
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(titulo).font(.subheadline.weight(.semibold))
                Spacer()
                if let p = elegido {
                    Text("\(Fmt.diaHora(p.t)) · \(Fmt.num(p.v, decimales)) \(unidad)")
                        .font(.caption.monospacedDigit()).foregroundStyle(Tema.texto)
                } else if let u = pts.last {
                    Text("\(Fmt.num(u.v, decimales)) \(unidad)")
                        .font(.caption.monospacedDigit()).foregroundStyle(Tema.texto2)
                }
            }
            Chart {
                ForEach(Serie.huecos(muestras)) { h in
                    RectangleMark(xStart: .value("Inicio", h.inicio), xEnd: .value("Fin", h.fin),
                                  yStart: .value("Mín", dom.lowerBound), yEnd: .value("Máx", dom.upperBound))
                        .foregroundStyle(Tema.ncSoft)
                }
                ForEach(visibles) { m in
                    RuleMark(x: .value("Maniobra", m.fecha))
                        .foregroundStyle(m.accion == .abierto ? Tema.err : Tema.texto3)
                        .lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
                }
                ForEach(pts) { p in
                    LineMark(x: .value("Hora", p.t), y: .value(unidad, p.v), series: .value("Tramo", p.tramo))
                        .foregroundStyle(color)
                        .lineStyle(StrokeStyle(lineWidth: 1.8))
                }
                if let p = elegido {
                    RuleMark(x: .value("Selección", p.t)).foregroundStyle(Tema.texto3.opacity(0.6))
                    PointMark(x: .value("Hora", p.t), y: .value(unidad, p.v)).foregroundStyle(color)
                }
            }
            .chartYScale(domain: dom)
            .chartXSelection(value: $sel)
            .frame(height: 160)
        }
    }
}

struct GraficosView: View {
    @Environment(Store.self) private var store
    @State private var movilSel = "SEM 2"
    @State private var horas = 24

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(store.moviles) { m in
                                Button { movilSel = m.id } label: {
                                    HStack(spacing: 6) {
                                        Marca(estado: m.estado.marca, tam: 9, circulo: true)
                                        Text(m.id)
                                    }
                                    .font(.subheadline.weight(movilSel == m.id ? .semibold : .regular))
                                    .padding(.horizontal, 12).padding(.vertical, 7)
                                    .background(movilSel == m.id ? Tema.layer2 : Tema.layer, in: Capsule())
                                    .overlay(Capsule().stroke(movilSel == m.id ? Tema.texto : Tema.borde, lineWidth: movilSel == m.id ? 1.5 : 1))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 1)
                    }
                    Picker("Período", selection: $horas) {
                        Text("6 h").tag(6); Text("24 h").tag(24); Text("7 d").tag(168)
                    }
                    .pickerStyle(.segmented)

                    if let m = store.movil(movilSel) {
                        let datos = Array(m.historia.suffix(horas * 4))
                        let man = store.maniobras.filter { $0.movil == m.id }
                        if let d = m.sinComDesde {
                            Label("Sin comunicación desde \(Fmt.diaHora(d))", systemImage: "wifi.exclamationmark")
                                .font(.caption.weight(.semibold)).foregroundStyle(Tema.ncTx)
                                .padding(10).frame(maxWidth: .infinity, alignment: .leading)
                                .background(Tema.ncSoft, in: RoundedRectangle(cornerRadius: 10))
                        }
                        Tarjeta(titulo: m.id, ayuda: "Mantenga el dedo sobre la curva para ver el valor. Líneas punteadas: maniobras (rojo = apertura).") {
                            if m.mideTension {
                                GraficoSerie(titulo: "Tensión lado 23 kV", unidad: "kV", decimales: 2, color: Tema.c1,
                                             muestras: datos, kp: \Muestra.v23, maniobras: man)
                                if !m.esSala {
                                    GraficoSerie(titulo: "Tensión lado 6,9 kV", unidad: "kV", decimales: 2, color: Tema.c3,
                                                 muestras: datos, kp: \Muestra.v69, maniobras: man)
                                }
                            }
                            GraficoSerie(titulo: "Corriente", unidad: "A", decimales: 0, color: Tema.c2,
                                         muestras: datos, kp: \Muestra.i, maniobras: man)
                        }
                        .id("\(m.id)-\(horas)")
                    }
                    PiePagina()
                }
                .padding(16)
            }
            .background(Tema.bg)
            .navigationTitle("Gráficos")
        }
    }
}
