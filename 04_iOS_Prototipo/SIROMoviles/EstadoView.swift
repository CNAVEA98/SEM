// SIRO Móviles · Prototipo iOS
// Pestaña «Subestaciones»: equivalente a la sección «Estado actual» de la web.
// Orden fijo de tarjetas (nunca se reordena por alarma).

import SwiftUI

enum FiltroTarjetas: String, CaseIterable {
    case todas = "Todas", energ = "Energizadas", alarma = "Con alarma", sinCom = "Sin comunicación"
}

struct EstadoView: View {
    @Environment(Store.self) private var store
    @State private var filtro: FiltroTarjetas = .todas
    @State private var verAlarmas = (UserDefaults.standard.string(forKey: "verAlarmas") ?? "") == "1"
    // Para capturas: `-movilInicial "SEM 4"` abre directo el detalle.
    @State private var ruta: [String] = UserDefaults.standard.string(forKey: "movilInicial").flatMap { $0.isEmpty ? nil : [$0] } ?? []

    private var visibles: [Movil] {
        store.moviles.filter { m in
            switch filtro {
            case .todas: return true
            case .energ: return m.estado == .energizada
            case .alarma: return store.alarmaActiva(m.id) || store.perdidaSinAck(m)
            case .sinCom: return m.estado == .sinCom
            }
        }
    }

    var body: some View {
        NavigationStack(path: $ruta) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    EncabezadoLectura()
                    AvisoOtraArea(destino: .stmg)
                    // Sin un aviso por alarma: varias aperturas en una maniobra llenarían el inicio.
                    // La tarjeta «Alarmas activas» abre la lista completa.
                    KPIs { verAlarmas = true }
                    HStack {
                        Text("Estado actual").font(.title3.weight(.semibold))
                        Spacer()
                        Menu {
                            Picker("Mostrar", selection: $filtro) {
                                ForEach(FiltroTarjetas.allCases, id: \.self) { Text($0.rawValue) }
                            }
                        } label: {
                            Label(filtro.rawValue, systemImage: "line.3.horizontal.decrease.circle")
                                .font(.subheadline)
                        }
                    }
                    Leyenda()
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                        ForEach(visibles) { m in
                            NavigationLink(value: m.id) { TarjetaMovil(movil: m) }
                                .buttonStyle(.plain)
                        }
                    }
                    PiePagina()
                }
                .padding(16)
            }
            .background(Tema.bg)
            .refreshable { await store.leer() }
            .navigationTitle("Loop Mina")
            .navigationDestination(for: String.self) { DetalleMovilView(id: $0) }
            .sheet(isPresented: $verAlarmas) {
                ListaAlarmasActivas { movil in
                    verAlarmas = false
                    ruta.append(movil)
                }
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    BotonAreas()
                }
                ToolbarItem(placement: .topBarTrailing) { BotonLeer() }
            }
        }
    }
}

struct BotonLeer: View {
    @Environment(Store.self) private var store
    var body: some View {
        Button {
            Task { await store.leer() }
        } label: {
            if store.leyendo { ProgressView() } else { Image(systemName: "arrow.clockwise") }
        }
        .disabled(store.leyendo)
        .accessibilityLabel("Actualizar lecturas")
    }
}

struct EncabezadoLectura: View {
    @Environment(Store.self) private var store
    @State private var verEscenarios = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let falta = max(0, Int(store.proximaLectura.timeIntervalSince(ctx.date)))
            HStack(spacing: 10) {
                // Toque para cambiar el escenario de prueba (datos simulados)
                Button { verEscenarios = true } label: {
                    HStack(spacing: 6) {
                        Circle().fill(Tema.texto3).frame(width: 6, height: 6)
                        Text(store.leyendo ? "Leyendo relés…" : "Demo · \(store.escenario.titulo)")
                            .lineLimit(1)
                        Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Tema.texto)
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Tema.layer2, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Escenario de prueba: \(store.escenario.titulo). Cambiar.")
                Spacer()
                VStack(alignment: .trailing, spacing: 1) {
                    Text("Última \(Fmt.horaSeg(store.ultimaLectura))")
                    Text("Próxima en \(falta / 60):\(String(format: "%02d", falta % 60))")
                }
                .font(.caption.monospacedDigit())
                .foregroundStyle(Tema.texto2)
            }
        }
        .sheet(isPresented: $verEscenarios) {
            SelectorEscenarios().presentationDetents([.large])
        }
    }
}

/// Lista de alarmas activas (hoja que se abre desde la tarjeta «Alarmas activas»).
/// Agrupa por móvil para que una maniobra con varias aperturas se lea de una vez.
/// El botón «Reconocer» está en el detalle de cada móvil (un solo botón por alarma, en su origen).
struct ListaAlarmasActivas: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var cerrar
    let abrirMovil: (String) -> Void

    var body: some View {
        let activas = store.activasLoop.sorted { $0.desde > $1.desde }
        let moviles = store.moviles.map(\.id).filter { id in activas.contains { $0.movil == id } }
        NavigationStack {
            List {
                if activas.isEmpty {
                    Text("Sin alarmas activas.").foregroundStyle(Tema.texto3)
                }
                ForEach(moviles, id: \.self) { id in
                    let lista = activas.filter { $0.movil == id }
                    Section {
                        ForEach(lista) { a in
                            Button { abrirMovil(a.movil) } label: {
                                HStack(alignment: .top, spacing: 10) {
                                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Tema.err)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("\(a.interruptor) · \(a.texto)").font(.subheadline.weight(.semibold))
                                        Text("Desde \(Fmt.hora(a.desde)) · \(Fmt.hace(a.desde))")
                                            .font(.caption.monospacedDigit()).foregroundStyle(Tema.texto2)
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(Tema.texto3)
                                }
                                .foregroundStyle(Tema.texto)
                            }
                        }
                    } header: {
                        Text(lista.count == 1 ? id : "\(id) · \(lista.count) alarmas")
                    }
                }
                let stmg = store.activasStmg.count
                if stmg > 0 {
                    Section {
                        Button {
                            cerrar()
                            withAnimation(.easeInOut(duration: 0.25)) { store.area = .stmg }
                        } label: {
                            Label("\(stmg == 1 ? "1 alarma" : "\(stmg) alarmas") del STMG · Ver STMG", systemImage: "arrow.right.circle")
                                .font(.subheadline.weight(.semibold))
                        }
                    } header: {
                        Text("Otra vista")
                    } footer: {
                        Text("Las alarmas del STMG no cuentan en el Loop Mina y se reconocen en su vista.")
                    }
                }
                Section {
                    Text("Toque una alarma para ir a su móvil y reconocerla ahí.")
                        .font(.caption).foregroundStyle(Tema.texto3)
                        .listRowBackground(Color.clear)
                }
            }
            .navigationTitle(activas.count == 1 ? "1 alarma activa" : "\(activas.count) alarmas activas")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

struct KPIs: View {
    @Environment(Store.self) private var store
    var abrirAlarmas: () -> Void = {}

    var body: some View {
        let sems = store.moviles.filter { !$0.esSala }
        let com = store.moviles.filter { $0.comunicacion }.count
        let e23 = sems.filter { $0.energ23 }.count
        let e69 = sems.filter { $0.energ69 }.count
        let al = store.activasLoop.count
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            kpi("Con comunicación", "\(com)", "/ \(store.moviles.count)", alerta: false)
            Button(action: abrirAlarmas) {
                kpi("Alarmas activas", "\(al)", al > 0 ? "Ver ›" : "", alerta: al > 0)
            }
            .buttonStyle(.plain)
            .disabled(al == 0)
            .accessibilityHint(al > 0 ? "Abre la lista de alarmas activas" : "")
            kpi("Energizadas 23 kV", "\(e23)", "/ \(sems.count)", alerta: false)
            kpi("Energizadas 6,9 kV", "\(e69)", "/ \(sems.count)", alerta: false)
        }
    }

    private func kpi(_ lbl: String, _ val: String, _ de: String, alerta: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(lbl).font(.caption).foregroundStyle(alerta ? Tema.err : Tema.texto2)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(val).font(.system(size: 30, weight: .semibold, design: .rounded)).monospacedDigit()
                    .foregroundStyle(alerta ? Tema.err : Tema.texto)
                Text(de).font(.subheadline).foregroundStyle(Tema.texto3)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(alerta ? Tema.errSoft : Tema.layer, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(alerta ? Tema.err : Tema.borde, lineWidth: alerta ? 1.5 : 1))
    }
}

struct TarjetaMovil: View {
    @Environment(Store.self) private var store
    let movil: Movil

    var body: some View {
        let alarma = store.alarmaActiva(movil.id) || store.perdidaSinAck(movil)
        let sinCom = movil.estado == .sinCom
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(movil.id).font(.headline)
                Spacer()
                Marca(estado: movil.estado.marca, tam: 16, circulo: true)
            }
            estadoTexto(alarma: alarma)
            VStack(spacing: 3) {
                if movil.esSala {
                    fila("Barra 23 kV", Fmt.num(movil.v23), "kV")
                    fila("Corriente", Fmt.num(movil.i, 0), "A")
                } else if movil.mideTension {
                    fila("23 kV", Fmt.num(movil.v23), "kV")
                    fila("6,9 kV", Fmt.num(movil.v69), "kV")
                } else {
                    fila("Corriente", Fmt.num(movil.i, 0), "A")
                    fila("Tensión", "no mide", "")
                }
            }
            Sparkline(valores: movil.historia.suffix(96).map { movil.esSala ? $0.v23 : ($0.v69 ?? $0.i) },
                      color: sinCom ? Tema.nc : Tema.on)
                .frame(height: 22)
            HStack(spacing: 4) {
                ForEach(movil.interruptores) { Marca(estado: $0.estado, tam: 9) }
            }
        }
        .foregroundStyle(Tema.texto)
        .padding(12)
        .background(alarma ? Tema.errSoft : Tema.layer, in: RoundedRectangle(cornerRadius: 16))
        .overlay {
            if alarma {
                RoundedRectangle(cornerRadius: 16).stroke(Tema.err, lineWidth: 2)
            } else if sinCom {
                RoundedRectangle(cornerRadius: 16).stroke(Tema.nc, style: StrokeStyle(lineWidth: 1.5, dash: [5, 3]))
            } else {
                RoundedRectangle(cornerRadius: 16).stroke(Tema.borde)
            }
        }
    }

    @ViewBuilder private func estadoTexto(alarma: Bool) -> some View {
        if movil.perdida != nil {
            Text("Pérdida de suministro").font(.caption.weight(.semibold))
                .foregroundStyle(alarma ? Tema.err : Tema.texto)
                .lineLimit(1).minimumScaleFactor(0.8)
        } else if alarma {
            Text("Alarma activa").font(.caption.weight(.semibold)).foregroundStyle(Tema.err)
        } else if let d = movil.sinComDesde {
            Text("Sin com. desde \(Fmt.hora(d))").font(.caption.weight(.semibold)).foregroundStyle(Tema.ncTx)
        } else {
            Text(movil.subtitulo).font(.caption).foregroundStyle(Tema.texto3).lineLimit(1)
        }
    }

    private func fila(_ l: String, _ v: String, _ u: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(l).font(.caption).foregroundStyle(Tema.texto2)
            Spacer()
            Text(v).font(.system(.callout, design: .monospaced).weight(.medium))
            if !u.isEmpty { Text(u).font(.caption2).foregroundStyle(Tema.texto3) }
        }
    }
}
