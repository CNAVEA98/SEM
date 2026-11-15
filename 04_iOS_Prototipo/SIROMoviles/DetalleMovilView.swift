// SIRO Móviles · Prototipo iOS
// Detalle de una móvil (equivale al panel lateral de la web): estado, lecturas, unifilar,
// tendencia de 24 h, alarmas (con el único botón «Reconocer», en su origen) y maniobras.

import SwiftUI

struct DetalleMovilView: View {
    @Environment(Store.self) private var store
    let id: String
    @State private var porReconocer: Alarma?

    var body: some View {
        if let m = store.movil(id) {
            ScrollView {
                VStack(spacing: 16) {
                    cabecera(m)
                    avisos(m)
                    lecturas(m)
                    Tarjeta(titulo: "Unifilar", ayuda: "Solo estados de interruptores, en solo lectura.") {
                        UnifilarView(movil: m)
                    }
                    Tarjeta(titulo: "Últimas 24 h", ayuda: "La franja ámbar marca los períodos sin comunicación.") {
                        if m.esSala || m.mideTension {
                            GraficoSerie(titulo: m.esSala ? "Tensión barra 23 kV" : "Tensión 6,9 kV", unidad: "kV", decimales: 2,
                                         color: Tema.c1, muestras: Array(m.historia.suffix(96)),
                                         kp: m.esSala ? \Muestra.v23 : \Muestra.v69,
                                         maniobras: store.maniobras.filter { $0.movil == m.id })
                        }
                        GraficoSerie(titulo: "Corriente", unidad: "A", decimales: 0, color: Tema.c2,
                                     muestras: Array(m.historia.suffix(96)), kp: \Muestra.i,
                                     maniobras: store.maniobras.filter { $0.movil == m.id })
                    }
                    alarmas(m)
                    maniobras(m)
                    PiePagina()
                }
                .padding(16)
            }
            .background(Tema.bg)
            .navigationTitle(m.id)
            .navigationBarTitleDisplayMode(.inline)
            .modifier(ConfirmarReconocer(alarma: $porReconocer, store: store))
        } else {
            ContentUnavailableView("Móvil no encontrada", systemImage: "questionmark.circle")
        }
    }

    private func cabecera(_ m: Movil) -> some View {
        HStack(spacing: 14) {
            Marca(estado: m.estado.marca, tam: 34, circulo: true)
            VStack(alignment: .leading, spacing: 2) {
                Text(m.estado.texto).font(.title2.weight(.semibold))
                    .foregroundStyle(m.estado == .sinCom ? Tema.ncTx : Tema.texto)
                if m.perdida != nil && m.comunicacion {
                    Text("Sin suministro desde la Sala 12").font(.caption).foregroundStyle(Tema.texto2)
                } else if let d = m.sinComDesde {
                    Text("Sin respuesta de los relés desde \(Fmt.hora(d)) (\(Fmt.hace(d)))")
                        .font(.caption).foregroundStyle(Tema.ncTx)
                } else {
                    Text(m.subtitulo).font(.caption).foregroundStyle(Tema.texto3)
                }
            }
            Spacer()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Pérdida de suministro (SEM) o barra sin tensión (Sala 12), como las notas de la web v9.7.
    @ViewBuilder private func avisos(_ m: Movil) -> some View {
        if let p = m.perdida {
            let sinAck = store.perdidaSinAck(m)
            Nota(titulo: "Pérdida de suministro 23 kV",
                 texto: p.texto + ". La móvil no tiene tensión en 23 kV ni en 6,9 kV."
                    + (sinAck ? (p.stmg ? " La alarma se reconoce en la vista STMG." : " La alarma se reconoce en la Sala 12.") : ""),
                 error: sinAck) {
                if sinAck {
                    if p.stmg {
                        Button("Ver STMG") { withAnimation(.easeInOut(duration: 0.25)) { store.area = .stmg } }
                            .buttonStyle(.bordered)
                    } else {
                        NavigationLink("Ver Sala 12", value: "Sala 12").buttonStyle(.bordered)
                    }
                }
            }
        }
        if m.esSala, let s12 = store.stmg.first(where: { $0.id == "Sala 12" }), !s12.energizada {
            let inc = ["52-03", "52-05"].compactMap { s12.celda($0) }
            let porStmg = inc.contains { $0.cerrado }
            Nota(titulo: "Barra de 23 kV sin tensión",
                 texto: porStmg ? "Sin alimentación desde la Sala 1 (STMG): revisar la vista STMG." : "Ambos incoming abiertos.",
                 error: true) {
                if porStmg {
                    Button("Ver STMG") { withAnimation(.easeInOut(duration: 0.25)) { store.area = .stmg } }
                        .buttonStyle(.bordered)
                }
            }
        }
    }

    private func lecturas(_ m: Movil) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            celda("Tensión 23 kV", m.v23 == nil && !m.mideTension ? "no mide" : Fmt.num(m.v23), "kV")
            if !m.esSala {
                celda("Tensión 6,9 kV", m.v69 == nil && !m.mideTension ? "no mide" : Fmt.num(m.v69), "kV")
            }
            celda("Corriente", Fmt.num(m.i, 0), "A")
            celda("Último dato", m.ultimoDato.map { Fmt.hora($0.t) } ?? "—", "")
        }
    }

    private func celda(_ l: String, _ v: String, _ u: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(l).font(.caption).foregroundStyle(Tema.texto2)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(v).font(.system(.title3, design: .monospaced).weight(.semibold))
                Text(u).font(.caption).foregroundStyle(Tema.texto3)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tema.layer, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Tema.borde))
    }

    @ViewBuilder private func alarmas(_ m: Movil) -> some View {
        let lista = store.alarmasLoop.filter { $0.movil == m.id }
        Tarjeta(titulo: "Alarmas") {
            if lista.isEmpty {
                Text("Sin alarmas en los últimos 7 días.").font(.subheadline).foregroundStyle(Tema.texto3)
            }
            ForEach(lista) { a in
                VStack(alignment: .leading, spacing: 8) {
                    FilaAlarma(alarma: a)
                    if a.estado == .activa {
                        BotonReconocer(alarma: a, porReconocer: $porReconocer)
                    }
                }
                if a.id != lista.last?.id { Divider() }
            }
        }
    }

    private func maniobras(_ m: Movil) -> some View {
        let lista = store.maniobras.filter { $0.movil == m.id }
        return Tarjeta(titulo: "Maniobras", ayuda: "Últimos 7 días.") {
            if lista.isEmpty {
                Text("Sin maniobras registradas.").font(.subheadline).foregroundStyle(Tema.texto3)
            }
            ForEach(lista) { FilaManiobra(maniobra: $0, conMovil: false) }
        }
    }
}

// MARK: - Unifilar

private enum Conductor {
    case energizado, sinTension, sinCom, pendiente

    var color: Color {
        switch self {
        case .energizado: return Tema.on
        case .sinTension: return Tema.anillo
        case .sinCom: return Tema.nc
        case .pendiente: return Tema.pd
        }
    }

    var estilo: StrokeStyle {
        switch self {
        case .energizado: return StrokeStyle(lineWidth: 3.5, lineCap: .round)
        case .sinTension: return StrokeStyle(lineWidth: 2, lineCap: .round)
        case .sinCom: return StrokeStyle(lineWidth: 2.5, dash: [5, 4])
        case .pendiente: return StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.5, 4])
        }
    }

    /// Lo que sale aguas abajo de un interruptor.
    func tras(_ i: Interruptor) -> Conductor {
        switch i.estado {
        case .sinCom: return .sinCom
        case .pendiente: return .pendiente
        case .abierto: return .sinTension
        case .cerrado: return self == .energizado ? .energizado : self
        }
    }
}

private struct LineaV: View {
    let c: Conductor
    var alto: CGFloat = 20
    var body: some View {
        Canvas { ctx, s in
            var p = Path()
            p.move(to: CGPoint(x: s.width / 2, y: 0))
            p.addLine(to: CGPoint(x: s.width / 2, y: s.height))
            ctx.stroke(p, with: .color(c.color), style: c.estilo)
        }
        .frame(width: 14, height: alto)
    }
}

private struct Barra: View {
    let c: Conductor
    let nombre: String
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(nombre).font(.caption2.weight(.semibold)).foregroundStyle(Tema.texto3)
            Canvas { ctx, s in
                var p = Path()
                p.move(to: CGPoint(x: 0, y: s.height / 2))
                p.addLine(to: CGPoint(x: s.width, y: s.height / 2))
                ctx.stroke(p, with: .color(c.color), style: StrokeStyle(lineWidth: c == .energizado ? 5 : 3, lineCap: .round, dash: c.estilo.dash))
            }
            .frame(height: 8)
        }
    }
}

/// Interruptor vertical con su conductor de entrada y de salida.
private struct Bajada: View {
    let i: Interruptor
    let entrada: Conductor
    var mostrarEtiqueta = true
    var body: some View {
        VStack(spacing: 2) {
            LineaV(c: entrada, alto: 14)
            Marca(estado: i.estado, tam: 20)
            LineaV(c: entrada.tras(i), alto: 14)
            Text(i.tag).font(.caption2.monospaced().weight(.semibold))
            if mostrarEtiqueta {
                Text(i.modelo == "—" ? "pendiente" : i.modelo).font(.system(size: 9)).foregroundStyle(Tema.texto3)
            }
        }
        .frame(maxWidth: .infinity)
    }
}

/// Barra horizontal sin título (el título va aparte con la tensión).
private struct BarraH: View {
    let c: Conductor
    var body: some View {
        Canvas { ctx, s in
            var p = Path()
            p.move(to: CGPoint(x: 0, y: s.height / 2))
            p.addLine(to: CGPoint(x: s.width, y: s.height / 2))
            ctx.stroke(p, with: .color(c.color), style: StrokeStyle(lineWidth: c == .energizado ? 5 : 3, lineCap: .round, dash: c.estilo.dash))
        }
        .frame(height: 8)
    }
}

/// Alimentador de 6,9 kV: bajada desde la barra, interruptor, salida con flecha, etiqueta, estado y corriente.
private struct Alimentador: View {
    let i: Interruptor
    let bus: Conductor
    let corriente: Double?
    var body: some View {
        VStack(spacing: 0) {
            LineaV(c: bus, alto: 14)
            Marca(estado: i.estado, tam: 20)
            LineaV(c: bus.tras(i), alto: 22)
            Flecha().fill(bus.tras(i) == .energizado ? Tema.on : Tema.anillo).frame(width: 11, height: 8)
            Text(i.etiqueta).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 4)
            Text(i.estado == .pendiente ? "pendiente" : i.estado.rawValue.lowercased())
                .font(.system(size: 10))
                .foregroundStyle(i.anormal ? Tema.err : (i.estado == .sinCom ? Tema.ncTx : Tema.texto3))
                .lineLimit(1).minimumScaleFactor(0.7)
            Text(corriente.map { "\(Fmt.num($0, 1)) A" } ?? "—")
                .font(.system(size: 10).monospacedDigit()).foregroundStyle(Tema.texto3)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct Flecha: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

private struct Transformador: View {
    let alta: Conductor
    let baja: Conductor
    var body: some View {
        ZStack {
            Circle().stroke(alta.color, lineWidth: 2.5).frame(width: 30, height: 30).offset(y: -9)
            Circle().stroke(baja.color, lineWidth: 2.5).frame(width: 30, height: 30).offset(y: 9)
        }
        .frame(width: 34, height: 50)
    }
}

struct UnifilarView: View {
    @Environment(Store.self) private var store
    let movil: Movil

    private var fuente: Conductor {
        guard movil.comunicacion else { return .sinCom }
        if movil.perdida != nil { return .sinTension }
        if let v = movil.v23 { return v > 1 ? .energizado : .sinTension }
        return .energizado
    }

    var body: some View {
        if movil.esSala { sala } else { sem }
    }

    /// Mismo esquema que unifilarSvg() de la web: red 23 kV → 52-00 → transformador → 52-01 →
    /// barra 6,9 kV → cuatro alimentadores (52-02 a 52-05) con su estado y corriente.
    private var sem: some View {
        let ints = movil.interruptores
        let i23 = ints.first { $0.nivel == .kv23 }
        let i69 = ints.first { $0.nivel == .kv69 }
        let alim = Array(ints.filter { $0.nivel == .kv69 && $0.id != i69?.id }.prefix(4))
        let trasAlta = i23.map { fuente.tras($0) } ?? fuente
        let trasBaja = i69.map { trasAlta.tras($0) } ?? trasAlta
        return VStack(spacing: 0) {
            Text(tituloRed).font(.caption.weight(.semibold)).foregroundStyle(Tema.texto3)
                .padding(.bottom, 2)
            if let a = i23 { principal(a, entrada: fuente) }
            fila {
                Transformador(alta: trasAlta, baja: trasAlta)
            } texto: {
                Text("Transformador").font(.caption).foregroundStyle(Tema.texto2)
                Text("23 / 6,9 kV").font(.caption).foregroundStyle(Tema.texto3)
            }
            if let b = i69 { principal(b, entrada: trasAlta) }
            HStack {
                Text("Barra 6,9 kV")
                Spacer()
                Text(movil.comunicacion ? "\(Fmt.num(movil.v69)) kV" : "—").monospacedDigit()
            }
            .font(.caption.weight(.semibold)).foregroundStyle(Tema.texto3)
            .padding(.top, 2)
            BarraH(c: trasBaja)
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(alim.enumerated()), id: \.element.id) { k, f in
                    Alimentador(i: f, bus: trasBaja, corriente: corrienteAlim(f, k))
                }
            }
        }
    }

    private var tituloRed: String {
        if !movil.comunicacion { return "Red 23 kV · sin comunicación" }
        if movil.perdida != nil { return "Red 23 kV · sin suministro" }
        if let v = movil.v23 { return "Red 23 kV · \(Fmt.num(v)) kV" }
        return "Red 23 kV"
    }

    /// Reparto de ejemplo de la corriente de 6,9 kV entre los alimentadores cerrados.
    private func corrienteAlim(_ f: Interruptor, _ k: Int) -> Double? {
        guard movil.comunicacion, f.estado == .cerrado || f.estado == .abierto else { return nil }
        guard f.estado == .cerrado, movil.energ69, let i = movil.i else { return 0 }
        let reparto = [0.31, 0.27, 0.24, 0.18]
        return i * reparto[k % reparto.count]
    }

    /// Columna central con el símbolo y el texto a la derecha (el símbolo queda centrado).
    private func fila<S: View, T: View>(@ViewBuilder _ simbolo: () -> S, @ViewBuilder texto: () -> T) -> some View {
        HStack(spacing: 10) {
            Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
            simbolo().frame(width: 40)
            VStack(alignment: .leading, spacing: 1) { texto() }
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func principal(_ i: Interruptor, entrada: Conductor) -> some View {
        fila {
            VStack(spacing: 0) {
                LineaV(c: entrada, alto: 16)
                Marca(estado: i.estado, tam: 20)
                LineaV(c: entrada.tras(i), alto: 16)
            }
        } texto: {
            Text(i.etiqueta).font(.subheadline.weight(.semibold))
            Text(i.estado.rawValue.lowercased())
                .font(.caption)
                .foregroundStyle(i.anormal ? Tema.err : (i.estado == .sinCom ? Tema.ncTx : Tema.texto2))
            Text("\(i.tag) · relé \(i.modelo)").font(.caption2).foregroundStyle(Tema.texto3)
        }
    }

    /// La Sala 12 usa el mismo unilineal que en el área STMG (barra 1 → acoplador 52-04 → barra 2).
    @ViewBuilder private var sala: some View {
        if let e = store.stmg.first(where: { $0.id == "Sala 12" }) {
            UnifilarEstacion(e: e, alarmas: Set(store.activasLoop.filter { $0.movil == "Sala 12" }.map(\.interruptor)))
        }
    }
}
