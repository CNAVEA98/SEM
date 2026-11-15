// SUMELEC MLP · Prototipo iOS
// Selector de escenarios de prueba (datos simulados) y avisos que cruzan de un área a la otra.

import SwiftUI

/// Hoja para elegir el escenario de prueba. Al aplicarlo, las maniobras quedan con hora relativa a ahora.
struct SelectorEscenarios: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var cerrar

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(Escenario.allCases) { e in
                        Button {
                            store.aplicar(e)
                            cerrar()
                        } label: {
                            HStack(alignment: .top, spacing: 12) {
                                Image(systemName: e.icono)
                                    .font(.body)
                                    .foregroundStyle(Tema.brand)
                                    .frame(width: 34, height: 34)
                                    .background(Tema.layer2, in: RoundedRectangle(cornerRadius: 9))
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(e.titulo).font(.subheadline.weight(.semibold))
                                    Text(e.detalle).font(.caption).foregroundStyle(Tema.texto2)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                Spacer(minLength: 4)
                                if e == store.escenario {
                                    Image(systemName: "checkmark").font(.body.weight(.semibold)).foregroundStyle(Tema.brand)
                                }
                            }
                            .foregroundStyle(Tema.texto)
                            .padding(.vertical, 2)
                        }
                        .accessibilityAddTraits(e == store.escenario ? .isSelected : [])
                    }
                } footer: {
                    Text("Datos simulados para probar la app: sin relés, sin IP ni datos reales. Al cambiar de escenario se pierden los reconocimientos hechos en esta sesión.")
                }
            }
            .navigationTitle("Escenario de prueba")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Cerrar") { cerrar() } }
            }
        }
    }
}

/// Aviso de alarmas sin reconocer en la otra área (equivale a «Ver STMG · 2 alarmas» de la web, v9.6).
/// Así ninguna alarma pasa inadvertida aunque se esté mirando la otra vista.
struct AvisoOtraArea: View {
    @Environment(Store.self) private var store
    let destino: Area

    var body: some View {
        let n = destino == .stmg ? store.activasStmg.count : store.activasLoop.count
        if n > 0 {
            Button {
                withAnimation(.easeInOut(duration: 0.25)) { store.area = destino }
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(Tema.err)
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(destino == .stmg ? "STMG" : "Loop Mina") · \(n == 1 ? "1 alarma" : "\(n) alarmas") sin reconocer")
                            .font(.subheadline.weight(.semibold))
                        Text("Se reconocen en esa vista.").font(.caption).foregroundStyle(Tema.texto2)
                    }
                    Spacer()
                    Text(destino == .stmg ? "Ver STMG" : "Ver Loop Mina").font(.caption.weight(.semibold))
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(Tema.texto3)
                }
                .foregroundStyle(Tema.texto)
                .padding(12)
                .background(Tema.errSoft, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(Tema.err, lineWidth: 1.5))
            }
            .buttonStyle(.plain)
        }
    }
}

/// Nota de aviso con el estilo de la web (.note / .note.err): borde, fondo e ícono; botón opcional.
struct Nota<Accion: View>: View {
    let titulo: String
    let texto: String
    var error = false
    @ViewBuilder var accion: () -> Accion

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: error ? "exclamationmark.triangle.fill" : "info.circle")
                    .foregroundStyle(error ? Tema.err : Tema.texto2)
                VStack(alignment: .leading, spacing: 3) {
                    Text(titulo).font(.subheadline.weight(.semibold))
                    Text(texto).font(.caption).foregroundStyle(Tema.texto2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            accion()
        }
        .foregroundStyle(Tema.texto)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(error ? Tema.errSoft : Tema.layer, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(error ? Tema.err : Tema.borde, lineWidth: error ? 1.5 : 1))
    }
}

extension Nota where Accion == EmptyView {
    init(titulo: String, texto: String, error: Bool = false) {
        self.init(titulo: titulo, texto: texto, error: error) { EmptyView() }
    }
}

/// Botón «Reconocer» (siempre con confirmación) o el aviso de que el perfil no lo permite.
struct BotonReconocer: View {
    @Environment(Store.self) private var store
    let alarma: Alarma
    @Binding var porReconocer: Alarma?

    var body: some View {
        if store.sesion?.perfil.puedeReconocer == true {
            Button { porReconocer = alarma } label: {
                Text("Reconocer").font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Tema.err)
        } else {
            Label("Su perfil (Consulta) no permite reconocer alarmas.", systemImage: "lock")
                .font(.caption).foregroundStyle(Tema.texto2)
        }
    }
}
