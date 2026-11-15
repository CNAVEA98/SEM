// SIRO Móviles · Prototipo iOS
// Pestaña «Registro»: maniobras y alarmas de los últimos 7 días.
// Las alarmas se reconocen en su origen (detalle de la móvil); aquí solo se consultan.

import SwiftUI

struct RegistroView: View {
    @Environment(Store.self) private var store
    @State private var tipo = 0
    @State private var movil = "Todas"
    @State private var filtroAl: EstadoAlarma? = nil

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("Registro", selection: $tipo) {
                        Text("Maniobras").tag(0)
                        Text("Alarmas (\(store.activasLoop.count))").tag(1)
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
                if tipo == 0 {
                    let lista = store.maniobras.filter { movil == "Todas" || $0.movil == movil }
                    Section("\(lista.count) maniobras") {
                        ForEach(lista) { m in
                            NavigationLink(value: m.movil) { FilaManiobra(maniobra: m, conMovil: true) }
                        }
                    }
                } else {
                    let lista = store.alarmasLoop.filter { (movil == "Todas" || $0.movil == movil) && (filtroAl == nil || $0.estado == filtroAl) }
                    Section("\(lista.count) alarmas") {
                        ForEach(lista) { a in
                            NavigationLink(value: a.movil) { FilaAlarma(alarma: a) }
                        }
                    }
                }
                Section { PiePagina().listRowBackground(Color.clear) }
            }
            .scrollContentBackground(.hidden)
            .background(Tema.bg)
            .navigationTitle("Registro")
            .navigationDestination(for: String.self) { DetalleMovilView(id: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Picker("Móvil", selection: $movil) {
                            Text("Todas").tag("Todas")
                            ForEach(store.moviles) { Text($0.id).tag($0.id) }
                        }
                        if tipo == 1 {
                            Picker("Estado", selection: $filtroAl) {
                                Text("Todos los estados").tag(EstadoAlarma?.none)
                                Text("Activas").tag(EstadoAlarma?.some(.activa))
                                Text("Reconocidas").tag(EstadoAlarma?.some(.reconocida))
                                Text("Normalizadas").tag(EstadoAlarma?.some(.normalizada))
                            }
                        }
                    } label: {
                        Image(systemName: "line.3.horizontal.decrease.circle")
                    }
                }
            }
        }
    }
}

struct FilaManiobra: View {
    @Environment(Store.self) private var store
    let maniobra: Maniobra
    let conMovil: Bool
    var conAlarma = false   // registro del STMG: columna «Alarma» (web v9.6)
    var body: some View {
        HStack(spacing: 12) {
            Marca(estado: maniobra.accion, tam: 14)
            VStack(alignment: .leading, spacing: 2) {
                Text(conMovil ? "\(maniobra.movil) · \(maniobra.interruptor)" : "\(maniobra.interruptor) · \(maniobra.etiqueta)")
                    .font(.subheadline.weight(.semibold))
                // Maniobras en neutro, con símbolo: el rojo queda solo para las alarmas (web v9.0)
                Text((maniobra.accion == .abierto ? "Apertura" : "Cierre") + (conMovil ? " · \(maniobra.etiqueta)" : ""))
                    .font(.caption)
                    .foregroundStyle(Tema.texto2)
                if conAlarma, let a = store.alarma(de: maniobra) {
                    textoAlarma(a)
                }
            }
            Spacer()
            Text(Fmt.diaHora(maniobra.fecha)).font(.caption.monospacedDigit()).foregroundStyle(Tema.texto2)
        }
        .foregroundStyle(Tema.texto)
    }

    @ViewBuilder private func textoAlarma(_ a: Alarma) -> some View {
        if let r = a.reconocida {
            Text("Alarma reconocida \(Fmt.hora(r)) · \(a.operador ?? "—")").font(.caption2).foregroundStyle(Tema.texto3)
        } else if a.estado == .activa {
            Text("Alarma sin reconocer").font(.caption2.weight(.semibold)).foregroundStyle(Tema.err)
        } else {
            Text("Alarma no reconocida").font(.caption2).foregroundStyle(Tema.texto3)
        }
    }
}

struct FilaAlarma: View {
    let alarma: Alarma
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: alarma.estado == .activa ? "exclamationmark.triangle.fill" : "checkmark.circle")
                .foregroundStyle(alarma.estado == .activa ? Tema.err : Tema.texto3)
                .frame(width: 18)
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text("\(alarma.movil) · \(alarma.interruptor)").font(.subheadline.weight(.semibold))
                    Spacer()
                    switch alarma.estado {
                    case .activa: Pastilla(texto: "Activa", fondo: Tema.err, tinta: .white)
                    case .reconocida: Pastilla(texto: "Reconocida", fondo: Tema.layer2, tinta: Tema.texto2)
                    case .normalizada: Pastilla(texto: "Normalizada", fondo: Tema.layer2, tinta: Tema.texto3)
                    }
                }
                Text(alarma.texto).font(.caption).foregroundStyle(Tema.texto2)
                Text("Desde \(Fmt.diaHora(alarma.desde))" + (alarma.reconocida.map { " · reconocida \(Fmt.hora($0)) por \(alarma.operador ?? "—")" } ?? ""))
                    .font(.caption2.monospacedDigit()).foregroundStyle(Tema.texto3)
            }
        }
        .foregroundStyle(Tema.texto)
    }
}
