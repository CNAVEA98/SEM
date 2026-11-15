// SUMELEC MLP · Prototipo iOS
// Pantalla de entrada: elegir el área a supervisar (Loop Mina o STMG). Se pueden agregar más áreas aquí.

import SwiftUI

struct MenuAreasView: View {
    @Environment(Store.self) private var store
    @State private var verEscenarios = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 14) {
                    Logo(tam: 52)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("SUMELEC MLP").font(.title.weight(.bold))
                        Text("Suministro Eléctrico · supervisión en solo lectura")
                            .font(.subheadline).foregroundStyle(Tema.texto3)
                    }
                }
                .padding(.top, 24)

                FilaSesion()

                Text("Seleccione el área").font(.title3.weight(.semibold)).padding(.top, 4)

                Button { abrir(.loop) } label: { tarjetaLoop }.buttonStyle(.plain)
                Button { abrir(.stmg) } label: { tarjetaStmg }.buttonStyle(.plain)

                Text("Prueba").font(.title3.weight(.semibold)).padding(.top, 4)
                Button { verEscenarios = true } label: { tarjetaEscenario }.buttonStyle(.plain)

                PiePagina()
            }
            .padding(20)
        }
        .background(Tema.bg)
        .sheet(isPresented: $verEscenarios) { SelectorEscenarios() }
    }

    private var tarjetaEscenario: some View {
        HStack(spacing: 12) {
            Image(systemName: store.escenario.icono)
                .font(.title3)
                .foregroundStyle(Tema.brand)
                .frame(width: 42, height: 42)
                .background(Tema.layer2, in: RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 2) {
                Text("Escenario: \(store.escenario.titulo)").font(.subheadline.weight(.semibold))
                Text("Datos simulados. Toque para cambiar el escenario.").font(.caption).foregroundStyle(Tema.texto3)
            }
            Spacer()
            Image(systemName: "chevron.right").foregroundStyle(Tema.texto3)
        }
        .foregroundStyle(Tema.texto)
        .padding(16)
        .background(Tema.layer, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Tema.borde, style: StrokeStyle(lineWidth: 1, dash: [5, 3])))
        .contentShape(RoundedRectangle(cornerRadius: 18))
    }

    private func abrir(_ a: Area) {
        withAnimation(.easeInOut(duration: 0.25)) { store.area = a }
    }

    private var tarjetaLoop: some View {
        let com = store.moviles.filter { $0.comunicacion }.count
        let al = store.activasLoop.count
        let perd = store.moviles.filter { $0.perdida != nil }.count
        let perdAck = store.moviles.contains { store.perdidaSinAck($0) }
        return tarjeta(titulo: "Loop Mina", detalle: "SEM 1 a SEM 7 y Sala 12", icono: "bolt.fill", alerta: al > 0 || perdAck) {
            HStack(spacing: 6) {
                ForEach(store.moviles) { m in
                    VStack(spacing: 4) {
                        Marca(estado: m.estado.marca, tam: 14, circulo: true)
                        Text(m.esSala ? "S12" : m.id.replacingOccurrences(of: "SEM ", with: ""))
                            .font(.system(size: 10).monospacedDigit()).foregroundStyle(Tema.texto3)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            HStack(spacing: 12) {
                Text(perd > 0 ? "\(perd) sin suministro" : "\(com) de \(store.moviles.count) con comunicación")
                    .foregroundStyle(perd > 0 ? Tema.texto : Tema.texto2)
                Spacer()
                if al > 0 {
                    Pastilla(texto: al == 1 ? "1 alarma activa" : "\(al) alarmas activas", fondo: Tema.err, tinta: .white)
                }
            }
            .font(.caption)
        }
    }

    private var tarjetaStmg: some View {
        let est = store.stmg
        let cer = est.reduce(0) { $0 + $1.cerrados }
        let tot = est.reduce(0) { $0 + $1.todas.count }
        let pend = est.reduce(0) { $0 + $1.pendientes }
        let al = store.activasStmg.count
        return tarjeta(titulo: "STMG", detalle: "Sala 1 · TP2 · TP1 · Sala 12 · EM", icono: "point.3.connected.trianglepath.dotted", alerta: al > 0) {
            HStack(spacing: 0) {
                ForEach(Array(est.enumerated()), id: \.element.id) { k, e in
                    VStack(spacing: 4) {
                        Marca(estado: e.energizada ? .cerrado : .abierto, tam: 14, circulo: true)
                        Text(e.id).font(.system(size: 10)).foregroundStyle(Tema.texto3).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity)
                    if k < est.count - 1 {
                        Rectangle().fill(e.salidas.contains { $0.energizado } ? Tema.on : Tema.anillo)
                            .frame(width: 14, height: 2).offset(y: -7)
                    }
                }
            }
            HStack {
                Text("\(cer) de \(tot) interruptores cerrados").foregroundStyle(Tema.texto2)
                Spacer()
                if al > 0 {
                    Pastilla(texto: al == 1 ? "1 alarma activa" : "\(al) alarmas activas", fondo: Tema.err, tinta: .white)
                } else if pend > 0 { Text("\(pend) pendientes").foregroundStyle(Tema.texto3) }
            }
            .font(.caption.monospacedDigit())
        }
    }

    private func tarjeta<C: View>(titulo: String, detalle: String, icono: String, alerta: Bool,
                                  @ViewBuilder contenido: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                Image(systemName: icono)
                    .font(.title3)
                    .foregroundStyle(Tema.brand)
                    .frame(width: 42, height: 42)
                    .background(Tema.layer2, in: RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(.title3.weight(.semibold))
                    Text(detalle).font(.caption).foregroundStyle(Tema.texto3)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(Tema.texto3)
            }
            contenido()
        }
        .foregroundStyle(Tema.texto)
        .padding(16)
        .background(Tema.layer, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(alerta ? Tema.err : Tema.borde, lineWidth: alerta ? 2 : 1))
        .contentShape(RoundedRectangle(cornerRadius: 18))
    }
}

/// Vuelve al menú de áreas (va en la barra superior de cada área).
struct BotonAreas: View {
    @Environment(Store.self) private var store
    var body: some View {
        Button {
            withAnimation(.easeInOut(duration: 0.25)) { store.area = nil }
        } label: {
            Image(systemName: "square.grid.2x2")
        }
        .accessibilityLabel("Cambiar de área")
    }
}
