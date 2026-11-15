// SUMELEC MLP · Prototipo iOS
// Pantalla de inicio: elegir el perfil de ingreso. Operador y Supervisor se identifican con nombre y PIN;
// Consulta entra directo en solo lectura. Se recuerda el último nombre y perfil (nunca el PIN).

import SwiftUI

struct LoginView: View {
    @Environment(Store.self) private var store
    @AppStorage("ultimoPerfil") private var ultimoPerfil = Perfil.operador.rawValue
    @AppStorage("ultimoNombre") private var ultimoNombre = ""
    @State private var perfil: Perfil = .operador
    @State private var nombre = ""
    @State private var pin = ""
    @State private var error: String?
    @FocusState private var foco: Campo?

    private enum Campo { case nombre, pin }

    private var valido: Bool {
        !perfil.pideCredenciales
            || (nombre.trimmingCharacters(in: .whitespaces).count >= 3 && pin.count == 4 && pin.allSatisfy(\.isNumber))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(spacing: 10) {
                    Logo(tam: 76)
                    Text("SUMELEC MLP").font(.largeTitle.weight(.bold))
                    Text("Suministro Eléctrico · Minera Los Pelambres")
                        .font(.subheadline).foregroundStyle(Tema.texto3)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 36)
                .padding(.bottom, 6)

                Text("Seleccione su perfil").font(.title3.weight(.semibold))

                VStack(spacing: 10) {
                    ForEach(Perfil.allCases) { p in
                        Button {
                            withAnimation(.easeInOut(duration: 0.2)) { perfil = p; error = nil }
                        } label: { tarjetaPerfil(p) }
                        .buttonStyle(.plain)
                    }
                }

                if perfil.pideCredenciales {
                    VStack(alignment: .leading, spacing: 10) {
                        campo("Nombre y apellido") {
                            TextField("Ej.: Juan Pérez", text: $nombre)
                                .textContentType(.name)
                                .textInputAutocapitalization(.words)
                                .autocorrectionDisabled()
                                .focused($foco, equals: .nombre)
                                .submitLabel(.next)
                                .onSubmit { foco = .pin }
                        }
                        campo("PIN de 4 dígitos") {
                            SecureField("••••", text: $pin)
                                .keyboardType(.numberPad)
                                .textContentType(.oneTimeCode)
                                .focused($foco, equals: .pin)
                                .onChange(of: pin) { _, v in
                                    let solo = String(v.filter(\.isNumber).prefix(4))
                                    if solo != v { pin = solo }
                                }
                        }
                    }
                    .transition(.opacity.combined(with: .move(edge: .top)))
                }

                if let e = error {
                    Label(e, systemImage: "exclamationmark.circle")
                        .font(.caption).foregroundStyle(Tema.err)
                }

                Button(action: ingresar) {
                    Text(perfil == .consulta ? "Ingresar en solo lectura" : "Ingresar")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .tint(Tema.brand)
                .disabled(!valido)

                Label("Prototipo: el PIN no se valida contra un servidor y no se guarda en el teléfono.",
                      systemImage: "info.circle")
                    .font(.caption2).foregroundStyle(Tema.texto3)

                PiePagina()
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Tema.bg)
        .onAppear {
            perfil = Perfil(rawValue: ultimoPerfil) ?? .operador
            nombre = ultimoNombre
        }
    }

    private func tarjetaPerfil(_ p: Perfil) -> some View {
        let sel = p == perfil
        return HStack(spacing: 12) {
            Image(systemName: p.icono)
                .font(.title3)
                .foregroundStyle(Tema.brand)
                .frame(width: 44, height: 44)
                .background(Tema.layer2, in: RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 2) {
                Text(p.nombre).font(.headline)
                Text(p.detalle).font(.caption).foregroundStyle(Tema.texto3)
            }
            Spacer()
            Image(systemName: sel ? "checkmark.circle.fill" : "circle")
                .font(.title3)
                .foregroundStyle(sel ? Tema.brand : Tema.bordeF)
        }
        .foregroundStyle(Tema.texto)
        .padding(14)
        .background(Tema.layer, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(sel ? Tema.texto : Tema.borde, lineWidth: sel ? 1.5 : 1))
        .contentShape(RoundedRectangle(cornerRadius: 16))
        .accessibilityAddTraits(sel ? .isSelected : [])
    }

    private func campo<C: View>(_ titulo: String, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(titulo).font(.caption.weight(.semibold)).foregroundStyle(Tema.texto2)
            c()
                .padding(12)
                .background(Tema.layer, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Tema.borde))
        }
    }

    private func ingresar() {
        guard valido else {
            error = "Ingrese su nombre y un PIN de 4 dígitos."
            return
        }
        let n = perfil.pideCredenciales ? nombre.trimmingCharacters(in: .whitespaces) : "Consulta"
        ultimoPerfil = perfil.rawValue
        if perfil.pideCredenciales { ultimoNombre = n }
        pin = ""
        foco = nil
        withAnimation(.easeInOut(duration: 0.25)) {
            store.sesion = Sesion(nombre: n, perfil: perfil, desde: Date())
        }
    }
}

/// Fila con la sesión activa y el botón para salir (va en el menú de áreas).
struct FilaSesion: View {
    @Environment(Store.self) private var store
    @State private var confirmarSalida = false

    var body: some View {
        if let s = store.sesion {
            HStack(spacing: 12) {
                Text(s.iniciales)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(Tema.brand)
                    .frame(width: 40, height: 40)
                    .background(Tema.layer2, in: Circle())
                VStack(alignment: .leading, spacing: 1) {
                    Text(s.perfil == .consulta ? "Modo consulta" : s.nombre).font(.subheadline.weight(.semibold))
                    Text("\(s.perfil.nombre) · desde las \(Fmt.hora(s.desde))").font(.caption).foregroundStyle(Tema.texto3)
                }
                Spacer()
                Button("Salir") { confirmarSalida = true }
                    .font(.subheadline.weight(.semibold))
            }
            .padding(12)
            .background(Tema.layer, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Tema.borde))
            .confirmationDialog("¿Cerrar la sesión?", isPresented: $confirmarSalida, titleVisibility: .visible) {
                Button("Cerrar sesión", role: .destructive) {
                    withAnimation(.easeInOut(duration: 0.25)) {
                        store.area = nil
                        store.sesion = nil
                    }
                }
                Button("Cancelar", role: .cancel) {}
            }
        }
    }
}
