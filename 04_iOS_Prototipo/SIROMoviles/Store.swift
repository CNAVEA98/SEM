// SIRO Móviles · Prototipo iOS
// Estado de la app. En el prototipo usa datos simulados (Demo.swift); en una versión real
// consumiría la API local del lector (GET /api/estados, /api/historial, etc.). Solo lectura.

import Foundation
import Observation

@MainActor
@Observable
final class Store {
    var moviles: [Movil]
    var alarmas: [Alarma]
    var maniobras: [Maniobra]
    var ultimaLectura: Date
    var proximaLectura: Date
    var leyendo = false
    var sesion: Sesion?             // nil = pantalla de ingreso
    var area: Area?                 // nil = menú de áreas
    var stmg: [StmgEstacion]
    var maniobrasStmg: [Maniobra]
    var escenario: Escenario        // datos simulados (Escenario.swift)

    init() {
        // `-escenario sinSala1` (para capturas) o el último elegido en la app
        let esc = UserDefaults.standard.string(forKey: "escenario").flatMap { Escenario(rawValue: $0) } ?? .demo
        let d = Simulacion.generar(ahora: Date(), escenario: esc)
        escenario = esc
        moviles = d.moviles
        alarmas = d.alarmas
        maniobras = d.maniobras
        stmg = d.stmg
        maniobrasStmg = d.maniobrasStmg
        // Para capturas: `-areaInicial loop` o `-areaInicial stmg` entra directo al área.
        area = UserDefaults.standard.string(forKey: "areaInicial").flatMap { Area(rawValue: $0) }
        // Para capturas: `-perfilInicial operador|supervisor|consulta` entra sin pasar por el ingreso.
        if let p = UserDefaults.standard.string(forKey: "perfilInicial").flatMap({ Perfil(rawValue: $0) }) {
            sesion = Sesion(nombre: p == .consulta ? "Consulta" : "Usuario demo", perfil: p, desde: Date())
        }
        let ultima = Date().addingTimeInterval(-2 * 60)
        ultimaLectura = ultima
        proximaLectura = ultima.addingTimeInterval(15 * 60)
    }

    /// Carga otro escenario de prueba. Las maniobras quedan con hora relativa a ahora y se pierden los reconocimientos.
    func aplicar(_ e: Escenario) {
        let d = Simulacion.generar(ahora: Date(), escenario: e)
        escenario = e
        UserDefaults.standard.set(e.rawValue, forKey: "escenario")
        moviles = d.moviles
        alarmas = d.alarmas
        maniobras = d.maniobras
        stmg = d.stmg
        maniobrasStmg = d.maniobrasStmg
        ultimaLectura = Date()
        proximaLectura = ultimaLectura.addingTimeInterval(15 * 60)
    }

    // MARK: Alarmas por vista (web v9.4/9.6: el Loop Mina no cuenta las del STMG y viceversa)

    var alarmasLoop: [Alarma] { alarmas.filter { !$0.esStmg } }
    var alarmasStmg: [Alarma] { alarmas.filter { $0.esStmg } }
    var activasLoop: [Alarma] { alarmasLoop.filter { $0.estado == .activa } }
    var activasStmg: [Alarma] { alarmasStmg.filter { $0.estado == .activa } }

    func movil(_ id: String) -> Movil? { moviles.first { $0.id == id } }

    func alarmaActiva(_ movil: String) -> Bool {
        activasLoop.contains { $0.movil == movil }
    }

    /// Interruptores con alarma sin reconocer en una estación del STMG (borde rojo en el unilineal).
    func alarmasStmg(_ estacion: String) -> Set<String> {
        Set(activasStmg.filter { $0.movil == estacion }.map(\.interruptor))
    }

    /// Alarma generada por una maniobra (columna «Alarma» del registro del STMG).
    func alarma(de m: Maniobra) -> Alarma? {
        alarmas.first { $0.movil == m.movil && $0.interruptor == m.interruptor && abs($0.desde.timeIntervalSince(m.fecha)) < 1 }
    }

    /// La pérdida de suministro cuenta como sin reconocer mientras quede sin reconocer alguna alarma que la causa:
    /// el alimentador, los incoming (barra sin tensión) y, si viene del STMG, la ruta aguas arriba (web v9.7).
    func perdidaSinAck(_ m: Movil) -> Bool {
        guard let p = m.perdida else { return false }
        return alarmas.contains { a in
            guard a.estado == .activa else { return false }
            if a.movil == "Sala 12" {
                return a.interruptor == p.q || (p.barra && (a.interruptor == "52-03" || a.interruptor == "52-05"))
            }
            return p.stmg && DemoStmg.rutaArriba[a.movil]?.contains(a.interruptor) == true
        }
    }

    /// Equivalente a POST /api/leer: adelanta la lectura completa (Modbus función 04, solo lectura).
    func leer() async {
        guard !leyendo else { return }
        leyendo = true
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        ultimaLectura = Date()
        proximaLectura = ultimaLectura.addingTimeInterval(15 * 60)
        leyendo = false
    }

    /// Equivalente a POST /api/reconocer. Siempre se llama después de una confirmación.
    func reconocer(_ a: Alarma) {
        guard sesion?.perfil.puedeReconocer == true,
              let k = alarmas.firstIndex(where: { $0.id == a.id }) else { return }
        alarmas[k].estado = .reconocida
        alarmas[k].reconocida = Date()
        alarmas[k].operador = sesion?.firma ?? "Sala de control"
    }
}
