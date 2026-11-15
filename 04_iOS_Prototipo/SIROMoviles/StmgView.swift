// SUMELEC MLP · Prototipo iOS
// Área STMG en dos niveles (misma estructura que stmgDiagrama() de la web, adaptada al teléfono):
//  1. Ruta: unilineal vertical continuo. Los circuitos A y B bajan de una estación a la siguiente sin cortarse;
//     cada estación muestra sus llegadas (arriba), su barra, sus salidas (abajo) y un resumen.
//  2. Estación: unilineal interno con la barra en vertical y cada celda como una fila (interruptor, símbolo de la
//     carga y texto). Entre las secciones, el J07 (cuchilla) y J08/J09 en paralelo, o el acoplador 52-04.
// Solo lectura.

import SwiftUI

struct StmgView: View {
    @Environment(Store.self) private var store
    // Para capturas: `-movilInicial TP2` abre directo esa estación.
    @State private var ruta: [String] = UserDefaults.standard.string(forKey: "movilInicial").flatMap { $0.isEmpty ? nil : [$0] } ?? []

    var body: some View {
        NavigationStack(path: $ruta) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    EncabezadoLectura().padding(.bottom, 12)
                    AvisoOtraArea(destino: .loop).padding(.bottom, 12)
                    AlarmasStmg().padding(.bottom, 12)
                    Leyenda().padding(.bottom, 6)
                    Text("Toque una estación para ver su unilineal completo.")
                        .font(.caption).foregroundStyle(Tema.texto3)
                        .padding(.bottom, 10)
                    // Bloques pegados (sin espacio) para que los cables A y B sean continuos
                    VStack(spacing: 0) {
                        ForEach(store.stmg) { e in
                            NavigationLink(value: e.id) { BloqueRuta(e: e, alarmas: store.alarmasStmg(e.id)) }
                                .buttonStyle(.plain)
                        }
                    }
                    Tarjeta(titulo: "Registro de maniobras · STMG", ayuda: "Últimas 24 horas. Bajo cada maniobra, su alarma (si la generó).") {
                        ForEach(store.maniobrasStmg) { FilaManiobra(maniobra: $0, conMovil: true, conAlarma: true) }
                    }
                    .padding(.top, 18)
                    PiePagina()
                }
                .padding(16)
            }
            .background(Tema.bg)
            .refreshable { await store.leer() }
            .navigationTitle("STMG")
            .navigationDestination(for: String.self) { DetalleEstacionView(id: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { BotonAreas() }
                ToolbarItem(placement: .topBarTrailing) { BotonLeer() }
            }
        }
    }
}

// MARK: - Dibujo común

enum Dibujo {
    /// Interruptor con la misma forma de estado que `Marca` (relleno, anillo, ámbar discontinuo, gris punteado).
    static func interruptor(_ ctx: GraphicsContext, _ c: CGPoint, _ est: EstadoInt, tam t: CGFloat = 18, circulo: Bool = false) {
        let r = CGRect(x: c.x - t / 2, y: c.y - t / 2, width: t, height: t)
        let radio = circulo ? t / 2 : t * 0.22
        let p = Path(roundedRect: r, cornerRadius: radio)
        let borde = Path(roundedRect: r.insetBy(dx: 1, dy: 1), cornerRadius: max(0, radio - 1))
        switch est {
        case .cerrado:
            ctx.fill(p, with: .color(Tema.on))
        case .abierto:
            ctx.fill(p, with: .color(Tema.layer))
            ctx.stroke(borde, with: .color(Tema.anillo), lineWidth: 2)
        case .sinCom:
            ctx.fill(p, with: .color(Tema.ncSoft))
            ctx.stroke(borde, with: .color(Tema.nc), style: StrokeStyle(lineWidth: 2, dash: [3, 2]))
        case .pendiente:
            ctx.fill(p, with: .color(Tema.layer))
            ctx.stroke(borde, with: .color(Tema.pd), style: StrokeStyle(lineWidth: 1.5, lineCap: .round, dash: [0.5, 3]))
        }
    }

    /// Borde rojo de alarma alrededor de un interruptor (web v9.6: interruptor con borde y estado en rojo).
    static func alarma(_ ctx: GraphicsContext, _ c: CGPoint, tam t: CGFloat = 18) {
        let r = CGRect(x: c.x - t / 2 - 4, y: c.y - t / 2 - 4, width: t + 8, height: t + 8)
        ctx.stroke(Path(roundedRect: r, cornerRadius: t * 0.32), with: .color(Tema.err), lineWidth: 2)
    }

    /// Conductor: teal grueso si está energizado, gris delgado si no, gris punteado si falta el dato.
    static func linea(_ ctx: GraphicsContext, _ a: CGPoint, _ b: CGPoint, on: Bool, pendiente: Bool = false, barra: Bool = false) {
        var p = Path()
        p.move(to: a)
        p.addLine(to: b)
        if pendiente {
            ctx.stroke(p, with: .color(Tema.pd), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.5, 4]))
        } else {
            ctx.stroke(p, with: .color(on ? Tema.on : Tema.anillo),
                       style: StrokeStyle(lineWidth: on ? (barra ? 5 : 3.5) : (barra ? 3 : 2), lineCap: .round))
        }
    }

    static func texto(_ ctx: GraphicsContext, _ t: String, _ p: CGPoint, _ anc: UnitPoint, fuente: Font = .caption2, color: Color = Tema.texto3) {
        ctx.draw(Text(t).font(fuente).foregroundStyle(color), at: p, anchor: anc)
    }
}

// MARK: - Nivel 1: ruta

/// Una estación en la ruta. Columna izquierda = circuito A, derecha = circuito B. Los cables entran por el borde
/// superior y salen por el inferior, así que al apilar los bloques la línea queda continua.
struct BloqueRuta: View {
    let e: StmgEstacion
    var alarmas: Set<String> = []   // interruptores con alarma sin reconocer

    private var conLlegadas: Bool { e.entraA != nil || e.entraB != nil }
    private var conSalidas: Bool { e.saleA != nil || e.saleB != nil }
    private let yLl: CGFloat = 82
    private var yBarra: CGFloat { conLlegadas ? 116 : 84 }
    private var ySal: CGFloat { yBarra + 40 }
    private var alto: CGFloat { yBarra + (conSalidas ? 92 : 76) }

    var body: some View {
        Canvas { ctx, size in dibujar(ctx, size) }
            .frame(height: alto)
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(e.id), \(e.energizada ? "energizada" : "sin tensión")\(alarmas.isEmpty ? "" : ", \(alarmas.count) alarmas"). Abrir unilineal.")
    }

    private func barraDe(_ q: String?) -> Bool {
        guard let q = q else { return false }
        return e.barras.first { b in (b.llegadas + b.celdas).contains { $0.q == q } }?.energizada ?? false
    }

    private func etiqueta(_ ctx: GraphicsContext, _ c: Celda, x: CGFloat, y: CGFloat, izquierda: Bool) {
        let dx: CGFloat = izquierda ? -15 : 15
        let anc: UnitPoint = izquierda ? .trailing : .leading
        Dibujo.texto(ctx, c.q, CGPoint(x: x + dx, y: y - 7), anc, fuente: .caption.monospaced().weight(.semibold), color: Tema.texto)
        let est = c.estado == .pendiente ? "pendiente" : c.estado.rawValue.lowercased()
        let al = alarmas.contains(c.q)
        Dibujo.texto(ctx, est, CGPoint(x: x + dx, y: y + 8), anc,
                     fuente: al ? .caption2.weight(.semibold) : .caption2, color: al ? Tema.err : Tema.texto3)
    }

    private var resumen: [String] {
        switch e.id {
        case "Sala 1": return ["Origen de los", "circuitos A y B"]
        case "Sala 12":
            let ll = e.barras.flatMap { $0.llegadas }
            let al = e.alimentadores
            var r = ["Llegadas \(ll.filter { $0.cerrado }.count) de \(ll.count)",
                     "Alim. \(al.filter { $0.cerrado }.count) de \(al.count)"]
            if e.pendientes > 0 { r.append("\(e.pendientes) pendientes") }
            return r
        default:
            if !e.barras[0].energizada { return ["Sección 1 sin tensión", "Sin alimentación", "desde la Sala 1"] }
            let s2 = e.barras.count > 1 ? e.barras[1].energizada : true
            let j08 = e.celda("J08")?.estado.rawValue.lowercased() ?? "—"
            let j09 = e.celda("J09")?.estado.rawValue.lowercased() ?? "—"
            return [s2 ? "Motores \(e.motoresEnServicio) de \(e.motores.count)" : "Sección 2 sin tensión",
                    "J08 \(j08)", "J09 \(j09)"]
        }
    }

    private func dibujar(_ ctx: GraphicsContext, _ s: CGSize) {
        let W = s.width, H = s.height
        let xA = (W * 0.46).rounded(), xB = (W * 0.80).rounded(), xm = ((xA + xB) / 2).rounded()

        // Tarjeta de la estación (los cables pasan por encima de su borde)
        let card = Path(roundedRect: CGRect(x: 0.5, y: 6, width: W - 1, height: H - 12), cornerRadius: 16)
        ctx.fill(card, with: .color(alarmas.isEmpty ? Tema.layer : Tema.errSoft))
        ctx.stroke(card, with: .color(alarmas.isEmpty ? Tema.borde : Tema.err), lineWidth: alarmas.isEmpty ? 1 : 2)

        // Título, rol y estado
        Dibujo.texto(ctx, e.id, CGPoint(x: 16, y: 30), .leading, fuente: .headline, color: Tema.texto)
        ctx.draw(Text(e.rol).font(.caption2).foregroundStyle(Tema.texto3), in: CGRect(x: 16, y: 42, width: xA - 34, height: 30))
        Dibujo.interruptor(ctx, CGPoint(x: W - 22, y: 30), e.energizada ? .cerrado : .abierto, tam: 14, circulo: true)
        Dibujo.texto(ctx, "›", CGPoint(x: W - 40, y: 29), .center, fuente: .title3, color: Tema.texto3)

        // Origen (Sala 1)
        if let o = e.origen {
            Dibujo.texto(ctx, o, CGPoint(x: xm, y: 42), .center)
            Dibujo.linea(ctx, CGPoint(x: xm, y: 52), CGPoint(x: xm, y: yBarra), on: true)
        }

        // Llegadas: el cable viene desde el borde superior
        let llegadas: [(String?, CGFloat, Bool, Bool)] = [(e.entraA, xA, e.cableEntraA, true), (e.entraB, xB, e.cableEntraB, false)]
        for (q, x, cable, izq) in llegadas {
            guard let c = e.celda(q) else { continue }
            Dibujo.linea(ctx, CGPoint(x: x, y: 0), CGPoint(x: x, y: yLl - 10), on: cable)
            Dibujo.linea(ctx, CGPoint(x: x, y: yLl + 10), CGPoint(x: x, y: yBarra),
                         on: (c.cerrado && cable) || barraDe(q), pendiente: c.estado == .pendiente)
            Dibujo.interruptor(ctx, CGPoint(x: x, y: yLl), c.estado)
            if alarmas.contains(c.q) { Dibujo.alarma(ctx, CGPoint(x: x, y: yLl)) }
            etiqueta(ctx, c, x: x, y: yLl, izquierda: izq)
        }

        // Barra (la Sala 12 tiene dos barras unidas por el acoplador 52-04)
        if e.enlaces.first?.tipo == .acoplador, e.barras.count > 1 {
            Dibujo.linea(ctx, CGPoint(x: 16, y: yBarra), CGPoint(x: xm - 12, y: yBarra), on: e.barras[0].energizada, barra: true)
            Dibujo.linea(ctx, CGPoint(x: xm + 12, y: yBarra), CGPoint(x: W - 16, y: yBarra), on: e.barras[1].energizada, barra: true)
            if let ac = e.enlaces[0].celdas.first { Dibujo.interruptor(ctx, CGPoint(x: xm, y: yBarra), ac.estado, tam: 16) }
            Dibujo.texto(ctx, e.barras[0].nombre, CGPoint(x: 16, y: yBarra - 11), .leading)
            Dibujo.texto(ctx, e.barras[1].nombre, CGPoint(x: W - 16, y: yBarra - 11), .trailing)
            Dibujo.texto(ctx, "52-04", CGPoint(x: xm, y: yBarra - 15), .center)
        } else {
            Dibujo.linea(ctx, CGPoint(x: 16, y: yBarra), CGPoint(x: W - 16, y: yBarra), on: e.barras[0].energizada, barra: true)
            Dibujo.texto(ctx, e.barras[0].nombre, CGPoint(x: 16, y: yBarra - 11), .leading)
        }

        // Salidas: el cable sigue hasta el borde inferior (estación siguiente)
        let salidas: [(String?, CGFloat, Bool, Bool)] = [(e.saleA, xA, e.cableSaleA, true), (e.saleB, xB, e.cableSaleB, false)]
        for (q, x, cable, izq) in salidas {
            guard let c = e.celda(q) else { continue }
            Dibujo.linea(ctx, CGPoint(x: x, y: yBarra), CGPoint(x: x, y: ySal - 10), on: barraDe(q))
            Dibujo.linea(ctx, CGPoint(x: x, y: ySal + 10), CGPoint(x: x, y: H), on: cable)
            Dibujo.interruptor(ctx, CGPoint(x: x, y: ySal), c.estado)
            if alarmas.contains(c.q) { Dibujo.alarma(ctx, CGPoint(x: x, y: ySal)) }
            etiqueta(ctx, c, x: x, y: ySal, izquierda: izq)
        }

        // Resumen entre los dos circuitos (o bajo la barra si no hay salidas)
        let x0 = conSalidas ? xm : xA
        for (k, t) in resumen.enumerated() {
            let al = alarmas.contains { t.hasPrefix($0 + " ") }
            Dibujo.texto(ctx, t, CGPoint(x: x0, y: yBarra + 24 + CGFloat(k) * 15), .center,
                         fuente: al ? .caption2.weight(.semibold) : .caption2,
                         color: al ? Tema.err : (k == 0 ? Tema.texto2 : Tema.texto3))
        }
    }
}

// MARK: - Nivel 2: estación

struct DetalleEstacionView: View {
    @Environment(Store.self) private var store
    let id: String
    @State private var porReconocer: Alarma?

    var body: some View {
        if let e = store.stmg.first(where: { $0.id == id }) {
            ScrollViewReader { lector in
            ScrollView {
                VStack(spacing: 16) {
                    HStack(spacing: 14) {
                        Marca(estado: e.energizada ? .cerrado : .abierto, tam: 34, circulo: true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(e.energizada ? "Energizada" : "Sin tensión").font(.title2.weight(.semibold))
                            Text(e.rol).font(.caption).foregroundStyle(Tema.texto3)
                        }
                        Spacer()
                    }
                    // Alarmas de la estación, sobre el unilineal: aquí está su único botón «Reconocer»
                    ForEach(store.activasStmg.filter { $0.movil == e.id }) { a in
                        Nota(titulo: "\(a.interruptor) · \(a.texto)",
                             texto: "Fuera de su posición normal desde las \(Fmt.hora(a.desde)) (\(Fmt.hace(a.desde))).",
                             error: true) {
                            BotonReconocer(alarma: a, porReconocer: $porReconocer)
                        }
                    }
                    if !e.energizada {
                        Nota(titulo: "Estación sin tensión",
                             texto: "No llega energía desde la Sala 1: revise los interruptores aguas arriba en la ruta.")
                    }
                    ResumenEstacion(e: e)
                    Tarjeta(titulo: "Unilineal", ayuda: "La barra baja por la izquierda; cada celda sale hacia la derecha. Solo estados, en solo lectura.") {
                        UnifilarEstacion(e: e, alarmas: store.alarmasStmg(e.id))
                    }
                    .id("unilineal")
                    let man = store.maniobrasStmg.filter { $0.movil == e.id }
                    Tarjeta(titulo: "Maniobras", ayuda: "Últimas 24 horas.") {
                        if man.isEmpty {
                            Text("Sin maniobras registradas.").font(.subheadline).foregroundStyle(Tema.texto3)
                        }
                        ForEach(man) { FilaManiobra(maniobra: $0, conMovil: false, conAlarma: true) }
                    }
                    PiePagina()
                }
                .padding(16)
            }
            .onAppear {
                // Para capturas: `-irUnilineal 1` (inicio) o `-irUnilineal 2` (final) desplaza hasta el unilineal.
                let ir = UserDefaults.standard.integer(forKey: "irUnilineal")
                if ir > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { lector.scrollTo("unilineal", anchor: ir == 1 ? .top : .bottom) } }
            }
            }
            .background(Tema.bg)
            .navigationTitle(e.id)
            .navigationBarTitleDisplayMode(.inline)
            .modifier(ConfirmarReconocer(alarma: $porReconocer, store: store))
        } else {
            ContentUnavailableView("Estación no encontrada", systemImage: "questionmark.circle")
        }
    }
}

/// Resumen como el de la web: barra, motores (o llegadas y alimentadores) y J08/J09.
struct ResumenEstacion: View {
    let e: StmgEstacion

    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(datos, id: \.0) { f in
                VStack(alignment: .leading, spacing: 3) {
                    Text(f.0).font(.caption).foregroundStyle(Tema.texto2)
                    Text(f.1).font(.subheadline.weight(.semibold)).foregroundStyle(f.2 ? Tema.onTx : Tema.texto)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Tema.layer, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Tema.borde))
            }
        }
    }

    private var datos: [(String, String, Bool)] {
        var r: [(String, String, Bool)] = []
        for b in e.barras {
            r.append((b.nombre, b.energizada ? "Energizada" : "Sin tensión", b.energizada))
        }
        if e.id == "Sala 12" {
            let ll = e.barras.flatMap { $0.llegadas }
            r.append(("Llegadas", "\(ll.filter { $0.cerrado }.count) de \(ll.count) cerradas", false))
            r.append(("Alimentadores", "\(e.alimentadores.filter { $0.cerrado }.count) de \(e.alimentadores.count) cerrados", false))
        } else if !e.motores.isEmpty {
            let s2 = e.barras.count > 1 ? e.barras[1].energizada : true
            r.append(("Motores", s2 ? "\(e.motoresEnServicio) de \(e.motores.count) en servicio" : "Sección 2 sin tensión", false))
            let qs: [String] = ["J08", "J09"]
            let j = qs.compactMap { (q: String) -> String? in
                guard let c = e.celda(q) else { return nil }
                return "\(q) \(c.estado.rawValue.lowercased())"
            }
            r.append(("J08 / J09", j.joined(separator: " · "), false))
            if let j07 = e.celda("J07") {
                r.append(("J07 seccionador", j07.estado == .abierto ? "Abierto · sección 2 sin tensión" : j07.estado.rawValue, false))
            }
        }
        return r
    }
}

/// Unilineal interno de una estación con la barra en vertical.
struct UnifilarEstacion: View {
    let e: StmgEstacion
    var alarmas: Set<String> = []

    var body: some View {
        VStack(spacing: 0) {
            if let o = e.origen { FilaOrigen(texto: o) }
            ForEach(Array(e.barras.enumerated()), id: \.element.id) { k, b in
                let ultima = k == e.barras.count - 1
                // Celdas en el orden físico del tablero (J01, J02, J03…; 52-01, 52-03…), llegadas incluidas
                let filas = (b.llegadas + b.celdas).sorted { $0.q < $1.q }
                FilaTituloBarra(barra: b, inicio: k == 0 && e.origen == nil)
                ForEach(filas) { c in
                    let esLlegada = b.llegadas.contains { $0.q == c.q }
                    FilaCelda(c: c, bus: b.energizada, entrada: esLlegada ? (b.entradas[c.q] ?? false) : nil,
                              fin: ultima && c.id == filas.last?.id, alarma: alarmas.contains(c.q))
                }
                if k < e.enlaces.count {
                    FilaEnlace(enlace: e.enlaces[k], arriba: b.energizada, abajo: e.barras[k + 1].energizada, alarmas: alarmas)
                }
            }
        }
    }
}

/// Posición de la barra vertical en todas las filas.
private let xBarra: CGFloat = 30
private let anchoEje: CGFloat = 52

/// Tramo de la barra vertical, con derivación horizontal opcional hacia la fila.
private struct EjeBarra: View {
    let on: Bool
    var derivacion: Bool? = nil   // nil = sin derivación; true/false = color del tramo hacia el interruptor
    var inicio = false            // la barra empieza a media altura
    var fin = false               // la barra termina a media altura

    var body: some View {
        Canvas { ctx, s in
            let m = s.height / 2
            Dibujo.linea(ctx, CGPoint(x: xBarra, y: inicio ? m : 0), CGPoint(x: xBarra, y: fin ? m : s.height), on: on, barra: true)
            if let d = derivacion {
                Dibujo.linea(ctx, CGPoint(x: xBarra, y: m), CGPoint(x: s.width, y: m), on: d)
            }
        }
        .frame(width: anchoEje)
    }
}

private struct FilaOrigen: View {
    let texto: String
    var body: some View {
        HStack(spacing: 0) {
            EjeBarra(on: true, inicio: true)
            Image(systemName: "bolt.fill").font(.caption).foregroundStyle(Tema.on).frame(width: 20)
            Text("\(texto) · origen de los circuitos A y B").font(.caption).foregroundStyle(Tema.texto2)
                .padding(.vertical, 10)
            Spacer(minLength: 0)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct FilaTituloBarra: View {
    let barra: BarraStmg
    let inicio: Bool
    var body: some View {
        HStack(spacing: 0) {
            EjeBarra(on: barra.energizada, inicio: inicio)
            Text(barra.nombre).font(.subheadline.weight(.semibold))
                .padding(.vertical, 9)
            Spacer()
            Text(barra.energizada ? "energizada" : "sin tensión")
                .font(.caption.weight(.semibold))
                .foregroundStyle(barra.energizada ? Tema.onTx : Tema.texto3)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// Símbolo de la carga, como en la web: flecha (salida/llegada), M (motor), tierra, SS/AA (transformador), nada (reserva).
private struct SimboloCarga: View {
    let tipo: TipoCelda
    let on: Bool
    var body: some View {
        let col = on ? Tema.on : Tema.anillo
        Group {
            switch tipo {
            case .salida:
                Triangulo(punta: .derecha).fill(col).frame(width: 9, height: 11)
            case .llegada:
                Triangulo(punta: .izquierda).fill(col).frame(width: 9, height: 11)
            case .motor:
                ZStack {
                    Circle().stroke(col, lineWidth: 1.6)
                    Text("M").font(.system(size: 9, weight: .bold)).foregroundStyle(col)
                }
                .frame(width: 20, height: 20)
            case .tierra:
                Canvas { ctx, s in
                    for (k, f) in [1.0, 0.65, 0.3].enumerated() {
                        let x = CGFloat(k) * 4 + 1, h = s.height * CGFloat(f)
                        var p = Path()
                        p.move(to: CGPoint(x: x, y: (s.height - h) / 2))
                        p.addLine(to: CGPoint(x: x, y: (s.height + h) / 2))
                        ctx.stroke(p, with: .color(Tema.anillo), lineWidth: 1.6)
                    }
                }
                .frame(width: 12, height: 16)
            case .aux:
                HStack(spacing: -4) {
                    Circle().stroke(col, lineWidth: 1.5).frame(width: 11, height: 11)
                    Circle().stroke(col, lineWidth: 1.5).frame(width: 11, height: 11)
                }
            default:
                EmptyView()
            }
        }
        .frame(width: 22)
    }
}

private struct Triangulo: Shape {
    enum Punta { case derecha, izquierda }
    let punta: Punta
    func path(in r: CGRect) -> Path {
        var p = Path()
        if punta == .derecha {
            p.move(to: CGPoint(x: r.minX, y: r.minY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
            p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        } else {
            p.move(to: CGPoint(x: r.maxX, y: r.minY))
            p.addLine(to: CGPoint(x: r.minX, y: r.midY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        }
        p.closeSubpath()
        return p
    }
}

/// Una celda: derivación desde la barra, interruptor, tramo exterior, símbolo y textos.
private struct FilaCelda: View {
    let c: Celda
    let bus: Bool
    let entrada: Bool?    // solo llegadas: el cable que llega viene energizado
    let fin: Bool
    var alarma = false

    var body: some View {
        let pend = c.estado == .pendiente
        // Tramo barra → interruptor y tramo exterior (interruptor → carga o cable)
        let interior: Bool = entrada.map { (c.cerrado && $0) || bus } ?? bus
        let exterior: Bool = entrada ?? (bus && c.cerrado)
        HStack(spacing: 0) {
            EjeBarra(on: bus, derivacion: interior, fin: fin)
            Marca(estado: c.estado, tam: 20)
                .padding(3)
                .overlay { if alarma { RoundedRectangle(cornerRadius: 7).stroke(Tema.err, lineWidth: 2) } }
                .padding(-3)
            if c.tipo != .libre {
                Rectangle()
                    .fill(pend ? Tema.pd : (exterior ? Tema.on : Tema.anillo))
                    .frame(width: 12, height: exterior ? 3 : 2)
                SimboloCarga(tipo: c.tipo, on: exterior && !pend)
            } else {
                Color.clear.frame(width: 34, height: 1)
            }
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) {
                    Text(c.q).font(.caption.monospaced().weight(.bold))
                    Text(c.funcion).font(.caption.weight(.medium)).lineLimit(1)
                }
                if !c.nota.isEmpty {
                    Text(c.nota).font(.caption2).foregroundStyle(Tema.texto3)
                }
                Text(pend ? "pendiente de integrar" : "\(c.modelo) · \(c.estado.rawValue.lowercased())" + (c.fueraDeNormal ? " · normal \(c.normal.rawValue.lowercased())" : "") + (alarma ? " · alarma" : ""))
                    .font(alarma ? .caption2.weight(.semibold) : .caption2)
                    .foregroundStyle(alarma ? Tema.err : (pend ? Tema.pd : (c.fueraDeNormal ? Tema.texto : Tema.texto2)))
            }
            .padding(.leading, 8)
            .padding(.vertical, 7)
            Spacer(minLength: 0)
        }
        .foregroundStyle(Tema.texto)
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// Unión entre dos barras: acoplador 52-04 o J07 (cuchilla) con J08 / J09 en paralelo.
private struct FilaEnlace: View {
    let enlace: EnlaceStmg
    let arriba: Bool
    let abajo: Bool
    var alarmas: Set<String> = []

    var body: some View {
        switch enlace.tipo {
        case .acoplador: acoplador
        case .seccionador: seccionador
        }
    }

    private var acoplador: some View {
        let c = enlace.celdas[0]
        return HStack(spacing: 0) {
            Canvas { ctx, s in
                let m = s.height / 2
                Dibujo.linea(ctx, CGPoint(x: xBarra, y: 0), CGPoint(x: xBarra, y: m - 11), on: arriba, barra: true)
                Dibujo.linea(ctx, CGPoint(x: xBarra, y: m + 11), CGPoint(x: xBarra, y: s.height), on: abajo, barra: true)
                Dibujo.interruptor(ctx, CGPoint(x: xBarra, y: m), c.estado, tam: 20)
            }
            .frame(width: anchoEje, height: 64)
            VStack(alignment: .leading, spacing: 1) {
                Text("\(c.q) · \(c.funcion)").font(.caption.weight(.semibold))
                Text("Une la barra 1 con la barra 2 · \(c.estado.rawValue.lowercased())").font(.caption2).foregroundStyle(Tema.texto2)
            }
            Spacer(minLength: 0)
        }
    }

    private var seccionador: some View {
        let j07 = enlace.celdas.first { $0.q == "J07" }
        let j08 = enlace.celdas.first { $0.q == "J08" }
        let j09 = enlace.celdas.first { $0.q == "J09" }
        let nodo = enlace.nodo
        return Canvas { ctx, s in
            let x = xBarra, xL = xBarra - 16, xR = xBarra + 16
            // Barra superior → J07
            Dibujo.linea(ctx, CGPoint(x: x, y: 0), CGPoint(x: x, y: 26), on: arriba, barra: true)
            // J07: dos bornes y la cuchilla (cerrada vertical, abierta levantada)
            let t1 = CGPoint(x: x, y: 29), t2 = CGPoint(x: x, y: 55)
            if j07?.estado == .abierto {
                Dibujo.linea(ctx, t2, CGPoint(x: x - 15, y: 33), on: false)
            } else {
                Dibujo.linea(ctx, t1, t2, on: nodo)
            }
            for (t, on) in [(t1, arriba), (t2, nodo)] {
                let r = CGRect(x: t.x - 3.5, y: t.y - 3.5, width: 7, height: 7)
                ctx.fill(Path(ellipseIn: r), with: .color(Tema.layer))
                ctx.stroke(Path(ellipseIn: r), with: .color(on ? Tema.on : Tema.anillo), lineWidth: 1.8)
            }
            // Nodo → J08 / J09 en paralelo → barra inferior
            Dibujo.linea(ctx, CGPoint(x: x, y: 59), CGPoint(x: x, y: 72), on: nodo)
            Dibujo.linea(ctx, CGPoint(x: xL, y: 72), CGPoint(x: xR, y: 72), on: nodo)
            for (c, xx) in [(j08, xL), (j09, xR)] {
                guard let c = c else { continue }
                Dibujo.linea(ctx, CGPoint(x: xx, y: 72), CGPoint(x: xx, y: 86), on: nodo)
                Dibujo.linea(ctx, CGPoint(x: xx, y: 104), CGPoint(x: xx, y: 118), on: nodo && c.cerrado)
                Dibujo.interruptor(ctx, CGPoint(x: xx, y: 95), c.estado, tam: 17)
                if alarmas.contains(c.q) { Dibujo.alarma(ctx, CGPoint(x: xx, y: 95), tam: 17) }
            }
            Dibujo.linea(ctx, CGPoint(x: xL, y: 118), CGPoint(x: xR, y: 118), on: abajo)
            Dibujo.linea(ctx, CGPoint(x: x, y: 118), CGPoint(x: x, y: s.height), on: abajo, barra: true)

            // Textos a la derecha
            let tx = anchoEje + 18
            if let c = j07 {
                Dibujo.texto(ctx, "J07 · Seccionador", CGPoint(x: tx, y: 36), .leading, fuente: .caption.weight(.semibold), color: Tema.texto)
                Dibujo.texto(ctx, "850 de J08/J09 · \(c.estado.rawValue.lowercased())" + (c.estado == .abierto ? " · sección 2 sin tensión" : ""),
                             CGPoint(x: tx, y: 51), .leading, color: Tema.texto2)
            }
            Dibujo.texto(ctx, "Acoplamiento en paralelo", CGPoint(x: tx, y: 80), .leading, fuente: .caption.weight(.semibold), color: Tema.texto)
            for (c, t, y) in [(j08, "J08 · respaldo NA", CGFloat(95)), (j09, "J09 · normal NC", CGFloat(110))] {
                guard let c = c else { continue }
                let al = alarmas.contains(c.q)
                Dibujo.texto(ctx, "\(t) · \(c.estado.rawValue.lowercased())" + (al ? " · alarma" : ""), CGPoint(x: tx, y: y), .leading,
                             fuente: al ? .caption2.weight(.semibold) : .caption2, color: al ? Tema.err : Tema.texto2)
            }
            Dibujo.texto(ctx, "Un mismo 850 con selector (lee también el J07)", CGPoint(x: tx, y: 126), .leading)
        }
        .frame(height: 140)
    }
}

/// Alarmas del STMG sin reconocer (sobre el unilineal de la ruta). Cada fila lleva a su estación, donde está el botón
/// «Reconocer» (un solo botón por alarma, en su origen).
struct AlarmasStmg: View {
    @Environment(Store.self) private var store

    var body: some View {
        let activas = store.activasStmg.sorted { $0.desde > $1.desde }
        if !activas.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Tema.err)
                    Text(activas.count == 1 ? "1 alarma sin reconocer" : "\(activas.count) alarmas sin reconocer")
                        .font(.subheadline.weight(.semibold))
                    Spacer()
                }
                .padding(.bottom, 8)
                ForEach(activas) { a in
                    NavigationLink(value: a.movil) {
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(a.movil) · \(a.interruptor)").font(.subheadline.weight(.semibold))
                                Text("\(a.texto) · \(Fmt.hora(a.desde))").font(.caption).foregroundStyle(Tema.texto2)
                            }
                            Spacer()
                            Text("Reconocer").font(.caption.weight(.semibold)).foregroundStyle(Tema.err)
                            Image(systemName: "chevron.right").font(.caption).foregroundStyle(Tema.texto3)
                        }
                        .foregroundStyle(Tema.texto)
                        .padding(.vertical, 8)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if a.id != activas.last?.id { Divider() }
                }
            }
            .padding(12)
            .background(Tema.errSoft, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Tema.err, lineWidth: 1.5))
        }
    }
}
