// SIRO Móviles · Prototipo iOS (SwiftUI)
// SUMELEC MLP · © 2026 SIRO Móviles. Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes.
// Prototipo visual del dashboard local (localhost:8080) adaptado a iPhone. Datos simulados.

import SwiftUI

@main
struct SIROMovilesApp: App {
    @State private var store = Store()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
                .tint(Tema.brand)
        }
    }
}

struct ContentView: View {
    @Environment(Store.self) private var store

    var body: some View {
        Group {
            if store.sesion == nil {
                LoginView()
            } else {
                switch store.area {
                case .none: MenuAreasView()
            case .some(.loop): LoopMinaView()
                case .some(.stmg): StmgView()
                }
            }
        }
        .transition(.opacity)
    }
}

/// Área Loop Mina: SEM 1 a SEM 7 y Sala 12, en cuatro pestañas.
struct LoopMinaView: View {
    @Environment(Store.self) private var store

    var body: some View {
        TabView {
            EstadoView()
                .tabItem { Label("Subestaciones", systemImage: "bolt.fill") }
            Linea24View()
                .tabItem { Label("24 h", systemImage: "clock") }
            RegistroView()
                .tabItem { Label("Registro", systemImage: "list.bullet.rectangle") }
                .badge(store.activasLoop.count)
            GraficosView()
                .tabItem { Label("Gráficos", systemImage: "chart.xyaxis.line") }
        }
    }
}

#Preview {
    ContentView().environment(Store())
}
