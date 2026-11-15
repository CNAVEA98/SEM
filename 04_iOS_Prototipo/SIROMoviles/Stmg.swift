// SUMELEC MLP · Prototipo iOS
// Área STMG: unilineal interconectado, solo estados de interruptores (misma estructura que stmgDiagrama() de la web).
//   Circuito A: Sala 1 52-02 → TP2 J02/J04 → TP1 J02/J04 → Sala 12 52-03
//   Circuito B: Sala 1 52-18 → TP2 J03/J05 → TP1 J03/J05 → Sala 12 52-05
//   Sala 12 52-01 → EM J02 (Estación Motriz)
// TP2, TP1 y EM: sección 1 (J01 a J06) → J07 seccionador → J08 (respaldo NA) y J09 (normal NC) en paralelo →
// sección 2 (motores J10 a J13 y puesta a tierra J14). Sala 12: barra 1 (52-01, 52-03) → acoplador 52-04 → barra 2.
// Datos simulados tomados de 03_Demo/demo_stmg.js (sin IP ni datos reales). Los escenarios están en Escenario.swift.
// La energía entra por la Sala 1 y baja hasta la Sala 12, EM y el Loop Mina (alimentacion() de la web, v9.7).

import Foundation

enum Area: String {
    case loop, stmg
}

/// Tipo de celda, igual que la columna `t` de celdasSTMG() en la web. Define el símbolo de la carga.
enum TipoCelda {
    case aux        // SS/AA: transformador de servicios auxiliares
    case llegada    // entra desde la estación anterior
    case salida     // sale hacia otra estación o alimenta una carga
    case libre      // reserva: sin carga conectada
    case seccionador, acople
    case motor
    case tierra
}

struct Celda: Identifiable {
    var id: String { q }
    let q: String            // J01 ... J14, 52-xx
    let funcion: String
    let tipo: TipoCelda
    let modelo: String
    var estado: EstadoInt
    let normal: EstadoInt
    var nota: String = ""    // «desde Sala 1 · A», «a TP1 · A», etc.
    var fueraDeNormal: Bool { (estado == .cerrado || estado == .abierto) && estado != normal }
    var cerrado: Bool { estado == .cerrado }
}

struct BarraStmg: Identifiable {
    var id: String { nombre }
    let nombre: String
    var llegadas: [Celda] = []    // entran por arriba
    var celdas: [Celda] = []      // cuelgan abajo
    var energizada = false
    var entradas: [String: Bool] = [:]   // q de la llegada → el cable que llega viene energizado
}

enum TipoEnlace { case acoplador, seccionador }

/// Unión entre dos barras consecutivas: el acoplador 52-04 o el J07 con J08/J09 en paralelo.
struct EnlaceStmg {
    let tipo: TipoEnlace
    var celdas: [Celda]           // acoplador: [52-04] · seccionador: [J07, J08, J09]
    var nodo = false              // aguas abajo del J07 (antes de J08/J09)
}

struct Enlace: Identifiable {
    var id: String { nombre }
    let nombre: String
    let energizado: Bool
}

struct StmgEstacion: Identifiable {
    let id: String
    let rol: String
    var origen: String? = nil     // texto de la fuente si la estación es el origen (Sala 1)
    var barras: [BarraStmg]
    var enlaces: [EnlaceStmg] = []
    // Ruta: qué interruptores llevan los circuitos A y B (columna izquierda y derecha del diagrama)
    var entraA: String? = nil, entraB: String? = nil
    var saleA: String? = nil, saleB: String? = nil
    var cableEntraA = false, cableEntraB = false
    var cableSaleA = false, cableSaleB = false
    var destinoA = "", destinoB = ""

    /// Cambia el estado de una celda (simulación). Devuelve la celda antes del cambio.
    @discardableResult
    mutating func fijar(_ q: String, _ est: EstadoInt) -> Celda? {
        for b in barras.indices {
            if let k = barras[b].llegadas.firstIndex(where: { $0.q == q }) {
                let c = barras[b].llegadas[k]; barras[b].llegadas[k].estado = est; return c
            }
            if let k = barras[b].celdas.firstIndex(where: { $0.q == q }) {
                let c = barras[b].celdas[k]; barras[b].celdas[k].estado = est; return c
            }
        }
        for l in enlaces.indices {
            if let k = enlaces[l].celdas.firstIndex(where: { $0.q == q }) {
                let c = enlaces[l].celdas[k]; enlaces[l].celdas[k].estado = est; return c
            }
        }
        return nil
    }

    var todas: [Celda] { barras.flatMap { $0.llegadas + $0.celdas } + enlaces.flatMap { $0.celdas } }
    func celda(_ q: String?) -> Celda? { q.flatMap { q in todas.first { $0.q == q } } }
    var cerrados: Int { todas.filter { $0.estado == .cerrado }.count }
    var abiertos: Int { todas.filter { $0.estado == .abierto }.count }
    var pendientes: Int { todas.filter { $0.estado == .pendiente }.count }
    var energizada: Bool { barras.contains { $0.energizada } }
    var salidas: [Enlace] {
        var r: [Enlace] = []
        if saleA != nil { r.append(Enlace(nombre: "A", energizado: cableSaleA)) }
        if saleB != nil { r.append(Enlace(nombre: "B", energizado: cableSaleB)) }
        return r
    }

    // Resumen por estación (como resumen() de la web)
    var motores: [Celda] { todas.filter { $0.tipo == .motor } }
    var motoresEnServicio: Int { motores.filter { $0.cerrado }.count }
    var alimentadores: [Celda] { todas.filter { $0.tipo == .salida && $0.q.hasPrefix("52-") && $0.q != "52-01" } }
}

enum DemoStmg {
    static let ids: Set<String> = ["Sala 1", "TP2", "TP1", "Sala 12", "EM"]

    /// Interruptores del STMG que generan alarma al salir de su posición normal (STMG_ALARMA de la web, v9.6):
    /// la ruta de alimentación (llegadas y salidas) y los acopladores J08/J09. Motores, SS/AA, Hotel Mina, reservas,
    /// J07 y J14 solo van al registro. En la Sala 12 solo el 52-01 es del STMG (sus incoming alarman en el Loop Mina).
    static let alarmables: [String: Set<String>] = [
        "Sala 1": ["52-02", "52-18"],
        "TP2": ["J02", "J03", "J04", "J05", "J08", "J09"],
        "TP1": ["J02", "J03", "J04", "J05", "J08", "J09"],
        "EM": ["J02", "J08", "J09"],
        "Sala 12": ["52-01"],
    ]
    /// Ruta aguas arriba de la Sala 12 (RUTA_ARRIBA de la web): sus alarmas explican una pérdida desde la Sala 1.
    static let rutaArriba: [String: Set<String>] = [
        "Sala 1": ["52-02", "52-18"],
        "TP2": ["J02", "J03", "J04", "J05"],
        "TP1": ["J02", "J03", "J04", "J05"],
    ]

    private static func c(_ q: String, _ f: String, _ t: TipoCelda, _ mod: String,
                          _ est: EstadoInt = .cerrado, normal: EstadoInt? = nil, nota: String = "") -> Celda {
        Celda(q: q, funcion: f, tipo: t, modelo: mod, estado: est, normal: normal ?? est, nota: nota)
    }

    /// Celdas J01 a J14 de TP2, TP1 y EM (como celdasSTMG() de la web).
    /// v9.5: J07 se lee desde el 850 de J08/J09 (CI11 «89B-J7»). v9.8: TP2 J06, EM J05 y EM J06 vuelven a pendiente.
    private static func estacion(_ id: String, _ rol: String, desde: String, hacia: String) -> StmgEstacion {
        let em = id == "EM", tp1 = id == "TP1", tp2 = id == "TP2"
        let llegadas = em
            ? [c("J02", "Llegada desde Sala 12", .llegada, "L90", nota: "desde Sala 12 · 52-01")]
            : [c("J02", "Llegada 52-02", .llegada, "L90", nota: "desde \(desde) · A"),
               c("J03", "Llegada 52-18", .llegada, "L90", nota: "desde \(desde) · B")]
        var s1 = [c("J01", "SS/AA", .aux, "850")]
        if em {
            s1 += [c("J03", "Reserva", .libre, "L90", .abierto), c("J04", "Reserva", .libre, "L90", .abierto),
                   c("J05", "Reserva", .libre, "L90", .pendiente, normal: .abierto),
                   c("J06", "Reserva", .libre, "L90", .pendiente, normal: .abierto)]
        } else {
            s1 += [c("J04", "Salida 52-02", .salida, "L90", nota: "a \(hacia) · A"),
                   c("J05", "Salida 52-18", .salida, "L90", nota: "a \(hacia) · B"),
                   tp1 ? c("J06", "Hotel Mina AUX", .salida, "L90")
                       : c("J06", "Reserva", .libre, "L90", .pendiente, normal: .abierto)]
        }
        let s2 = [
            c("J10", "Motor 1", .motor, "850"),
            c("J11", "Motor 2", .motor, "850"),
            tp1 ? c("J12", "Motor 3", .motor, "850", .abierto, normal: .cerrado) : c("J12", "Motor 3", .motor, "850"),
            tp2 ? c("J13", "Reserva", .libre, "850", .abierto) : c("J13", "Motor 4", .motor, "850"),
            c("J14", "Puesta a tierra", .tierra, "850", .abierto),
        ]
        let enlace = EnlaceStmg(tipo: .seccionador, celdas: [
            c("J07", "Seccionador", .seccionador, "850"),
            c("J08", "Respaldo · NA", .acople, "850", .abierto),
            c("J09", "Normal · NC", .acople, "850"),
        ])
        return StmgEstacion(id: id, rol: rol,
                            barras: [BarraStmg(nombre: "Sección 1", llegadas: llegadas, celdas: s1),
                                     BarraStmg(nombre: "Sección 2 · motores", celdas: s2)],
                            enlaces: [enlace],
                            entraA: "J02", entraB: em ? nil : "J03",
                            saleA: em ? nil : "J04", saleB: em ? nil : "J05",
                            destinoA: hacia, destinoB: hacia)
    }

    /// Estado base (todo en su posición normal, salvo el motor 3 de TP1 detenido) y la historia común.
    static func base(ahora: Date) -> (estaciones: [StmgEstacion], maniobras: [Maniobra], alarmas: [Alarma]) {
        let e = [
            StmgEstacion(id: "Sala 1", rol: "Origen · línea 23 kV", origen: "Línea 23 kV",
                         barras: [BarraStmg(nombre: "Barra 23 kV", celdas: [
                            c("52-02", "Circuito A", .salida, "L90", nota: "a TP2 · A"),
                            c("52-18", "Circuito B", .salida, "L90", nota: "a TP2 · B")])],
                         saleA: "52-02", saleB: "52-18", destinoA: "TP2", destinoB: "TP2"),
            estacion("TP2", "Estación de paso · correa CV 007", desde: "Sala 1", hacia: "TP1"),
            estacion("TP1", "Estación de paso · correa CV 006", desde: "TP2", hacia: "Sala 12"),
            StmgEstacion(id: "Sala 12", rol: "Barra 23 kV · acoplador 52-04",
                         barras: [
                            BarraStmg(nombre: "Barra 1",
                                      llegadas: [c("52-03", "Llegada 1", .llegada, "L90", nota: "desde TP1 J04 · A")],
                                      celdas: [c("52-01", "EM · Chancador 2", .salida, "760", nota: "a EM")]),
                            BarraStmg(nombre: "Barra 2",
                                      llegadas: [c("52-05", "Llegada 2", .llegada, "L90", nota: "desde TP1 J05 · B")],
                                      celdas: [c("52-06", "Fondo Mina · SEM 1 y 3", .salida, "760"),
                                               c("52-07", "Por definir", .salida, "760", .pendiente, normal: .cerrado),
                                               c("52-08", "Por definir", .salida, "760", .pendiente, normal: .cerrado),
                                               c("52-09", "SEM 7", .salida, "760"),
                                               c("52-10", "Loop SEM 2, 5 y 6", .salida, "760")]),
                         ],
                         enlaces: [EnlaceStmg(tipo: .acoplador, celdas: [c("52-04", "Acoplador · sin relé", .acople, "—")])],
                         entraA: "52-03", entraB: "52-05", saleA: "52-01", destinoA: "EM"),
            estacion("EM", "Estación Motriz · correa CV 005", desde: "Sala 12", hacia: ""),
        ]

        func h(_ horas: Double) -> Date { ahora.addingTimeInterval(-horas * 3600) }
        let man = [
            Maniobra(movil: "TP2", interruptor: "J08", etiqueta: "Respaldo · NA", accion: .abierto, fecha: h(1.2)),
            Maniobra(movil: "TP2", interruptor: "J09", etiqueta: "Normal · NC", accion: .cerrado, fecha: h(1.2)),
            Maniobra(movil: "TP2", interruptor: "J08", etiqueta: "Respaldo · NA", accion: .cerrado, fecha: h(1.6)),
            Maniobra(movil: "TP2", interruptor: "J09", etiqueta: "Normal · NC", accion: .abierto, fecha: h(1.6)),
            Maniobra(movil: "TP1", interruptor: "J12", etiqueta: "Motor 3", accion: .abierto, fecha: h(3.1)),
            Maniobra(movil: "EM", interruptor: "J11", etiqueta: "Motor 2", accion: .cerrado, fecha: h(6.4)),
            Maniobra(movil: "EM", interruptor: "J11", etiqueta: "Motor 2", accion: .abierto, fecha: h(7.2)),
        ]
        // El traspaso de TP2 (J09 → J08 y vuelta) generó dos alarmas: reconocidas y ya normalizadas.
        let al = [
            Alarma(movil: "TP2", interruptor: "J09", texto: "Apertura · Normal · NC", desde: h(1.6), estado: .normalizada,
                   reconocida: h(1.55), operador: "Sala de control", normalizada: h(1.2)),
            Alarma(movil: "TP2", interruptor: "J08", texto: "Cierre · Respaldo · NA (normal abierto)", desde: h(1.6), estado: .normalizada,
                   reconocida: h(1.55), operador: "Sala de control", normalizada: h(1.2)),
        ]
        return (e, man, al)
    }

    /// Propaga la energía por la ruta (como stmgBarras() y los cables de stmgDiagrama() en la web).
    static func energizar(_ e: inout [StmgEstacion]) {
        func cer(_ st: StmgEstacion, _ q: String?) -> Bool { st.celda(q)?.cerrado ?? false }

        var a = false, b = false   // cables que salen de la estación anterior
        for k in e.indices {
            var st = e[k]
            st.cableEntraA = st.entraA != nil && a
            st.cableEntraB = st.entraB != nil && b
            if st.origen != nil {
                st.barras[0].energizada = true
            } else if st.enlaces.first?.tipo == .acoplador {
                // Sala 12: cada llegada alimenta su barra y el acoplador las une
                let b1 = st.cableEntraA && cer(st, st.entraA)
                let b2 = st.cableEntraB && cer(st, st.entraB)
                let acop = st.enlaces[0].celdas.first?.cerrado ?? false
                st.barras[0].energizada = b1 || (b2 && acop)
                st.barras[1].energizada = b2 || (b1 && acop)
                st.enlaces[0].nodo = st.barras[0].energizada
            } else {
                // TP2, TP1 y EM: sección 1 → J07 → J08 / J09 en paralelo → sección 2
                let s1 = (st.cableEntraA && cer(st, st.entraA)) || (st.cableEntraB && cer(st, st.entraB))
                let j07 = st.celda("J07")?.estado != .abierto
                let nodo = s1 && j07
                st.barras[0].energizada = s1
                st.enlaces[0].nodo = nodo
                st.barras[1].energizada = nodo && (cer(st, "J08") || cer(st, "J09"))
            }
            if let q = st.entraA { st.barras[0].entradas[q] = st.cableEntraA }
            if let q = st.entraB {
                let i = st.barras.firstIndex { $0.llegadas.contains { $0.q == q } } ?? 0
                st.barras[i].entradas[q] = st.cableEntraB
            }
            st.cableSaleA = st.saleA != nil && st.barras[0].energizada && cer(st, st.saleA)
            st.cableSaleB = st.saleB != nil && st.barras[0].energizada && cer(st, st.saleB)
            a = st.cableSaleA
            b = st.cableSaleB
            e[k] = st
        }
    }
}
