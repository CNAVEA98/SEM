# SIRO Móviles — App iOS (prototipo Expo + React Native)

> Documento de especificación para Claude Code. Léelo completo antes de escribir código.
> Idioma de la interfaz: español (Chile). Identificadores de código y nombres de archivo: inglés.

## 0. Prompt inicial (pegar en Claude Code)

```
Lee SPEC.md (este documento). Crea un proyecto Expo con TypeScript y Expo Router en la carpeta
actual e implementa el prototipo descrito: 3 pestañas (Móviles, Maniobras, Ajustes), pantalla de
detalle por móvil con gráficos, tema oscuro, y datos de ejemplo locales (mock). Sin backend.
Al terminar, deja instrucciones para correrlo en un iPhone con Expo Go y verifica con
`npx tsc --noEmit` y `npx expo-doctor`. Si falta una decisión, elige la opción más simple y
déjala anotada en DECISIONS.md.
```

## 1. Contexto

- **Proyecto:** SIRO Móviles. Monitoreo de 7 subestaciones móviles (SEM 1 a SEM 7) de Minera Los Pelambres (MLP), operadas por Bbosch S.A.
- **Hoy:** un programa en PowerShell corre en un PC de la sala de control (RED OT), lee los relés GE Multilin por Modbus TCP (**solo lectura**, función 04) y sirve un dashboard HTML en `localhost:8080`.
- **Objetivo del prototipo:** ver cómo se vería el dashboard como app iOS, con datos de ejemplo.
- **Futuro (fuera del alcance de este prototipo):** el PC enviará los datos a Azure (App Service de MLP, login Entra ID con correo MLP) y la app los leerá desde una API. El diseño debe dejar esa conexión lista (capa de datos intercambiable).
- **Referencia visual y de lógica:** `dashboard.html` del proyecto (tema oscuro, tarjetas por móvil, chips de estado, gráfico diario). Si está disponible, léelo como fuente de verdad de textos y reglas.

## 2. Alcance del prototipo

Incluye:
- App Expo (SDK vigente), TypeScript estricto, Expo Router.
- Datos mock locales con la misma forma que tendrá la API.
- Actualización simulada cada 5 s (valores que varían levemente) para ver el comportamiento "en vivo".
- iOS como plataforma objetivo (debe compilar también en Android/web sin romperse, pero se diseña para iPhone).

No incluye:
- Backend, login, notificaciones push, persistencia, ni lectura de relés.
- Ninguna escritura hacia relés ni comandos: **la app es solo informativa**.
- Claves, URLs reales ni datos reales de MLP en el repositorio.

## 3. Stack propuesto

| Necesidad | Librería |
|---|---|
| Navegación | `expo-router` (tabs + stack) |
| Estado servidor/mock | `@tanstack/react-query` |
| Gráficos | `react-native-svg` + `victory-native` (o `react-native-gifted-charts` si es más simple) |
| Iconos | `@expo/vector-icons` (SF-like) |
| Háptica | `expo-haptics` (al abrir detalle y al refrescar) |
| Fechas/números | `Intl` con locale `es-CL` (coma decimal) |
| Tema | Contexto propio con tokens de color (sección 8) |

Reglas de código: TypeScript `strict`, componentes funcionales, sin librerías de UI pesadas, accesibilidad (etiquetas VoiceOver, Dynamic Type), sin `localStorage`.

## 4. Dominio

### 4.1 Móviles y relés

| Móvil | PM (parrón) | Relés | Tap | Notas |
|---|---|---|---|---|
| SEM 1 | PM-1A SAL GIS | 745 + 4× 760 | 3 | Sin comunicación |
| SEM 2 | PM-6 | 845 + 4× 850 | 2 | 845 sin TP en 23 kV: 23 kV se **deduce** de 6,9 kV |
| SEM 3 | PM-1A SAL GIS | 845 + 4× 850 | 3 | 845 mide 23 kV; los 850 miden 6,9 kV |
| SEM 4 | EN MANTENIMIENTO | 845 + 4× 850 | 3 | Sin comunicación |
| SEM 5 | PM-8A | T60 + F35 | 3 | |
| SEM 6 | PM-10 | T60 + F35 | 3 | |
| SEM 7 | PATIO LASTRE | T60 + F35 | 3 | |

### 4.2 Interruptores y nombres

Cada móvil tiene 6 posiciones (claves internas `52-00` a `52-05`): interruptor de 23 kV, interruptor general de 6,9 kV y 4 alimentadores. **El nombre que se muestra es el que figura en el ajuste de cada relé** (puede diferir entre móviles; no normalizar):

| Posición | SEM 1 | SEM 2 | SEM 3 | SEM 4 | SEM 5, 6, 7 |
|---|---|---|---|---|---|
| `52-00` (23 kV) | Int 23kV | 52-23KV | 52-00 | 52-23KV | Q0 |
| `52-01` (general 6,9 kV) | 6.9 Kv | 52-6,9KV | 52-01 | 52-6,9KV | L01 |
| `52-02` | 52-2 | 52-1 | 52-2 | 52-1 | L02 |
| `52-03` | 52-3 | 52-2 | 52-3 | 52-2 | L03 |
| `52-04` | 52-4 | 52-3 | 52-4 | 52-3 | L04 |
| `52-05` | 52-5 | 52-4 | 52-5 | 52-4 | L05 |

La app lee el nombre del campo `label` del dato; no debe escribir nombres fijos en la interfaz.

### 4.3 Reglas de negocio (replicar exactamente)

1. **Estado del interruptor:** viene del backend como `CERRADO` o `ABIERTO` (la lógica 52a/52b la calcula el programa del PC). La app no la recalcula. Campo opcional `coherence`: `OK` | `DISCREPANCIA` (52a y 52b indican estados distintos).
2. **Corriente:** se muestra siempre, independiente del estado. Si el estado es `ABIERTO` y la corriente medida es **> 2 A**, mostrar advertencia: "`<nombre>`: x,x A con el 52 abierto en la última lectura. Revisar el contacto 52a/52b."
3. **Alarma:** si el estado de un interruptor es distinto de su `normal` (por defecto `CERRADO`), mostrar la tarjeta y esa fila con alerta roja ("`<nombre>` `<estado>` · normal: cerrado"), hasta que vuelva al estado normal.
4. **Tensión 6,9 kV:** promedio RMS de las tensiones medidas por los relés que ven la barra común (campo `bus69Kv` ya promediado en el mock; no calcular en la app).
5. **Tensión 23 kV:**
   - Si el relé principal mide 23 kV (`v23Kv` presente): mostrar la medida.
   - Si no (SEM 2) y Q0 está `CERRADO` y hay `bus69Kv` y `tapKv`: **deducida** = `bus69Kv × tapKv / 6,9`. Mostrar "23,18 kV · deducido". Con Q0 abierto no se deduce (mostrar "sin TP").
6. **Chip de energización** (23 kV y 6,9 kV): `ENERGIZADA` si la tensión ≥ 0,8 × nominal (23 kV o 6,9 kV); si no, `SIN TENSIÓN`; sin dato, `SIN DATOS`.
7. **Entrada Q0:** línea "`<corriente> A · <kVA> kVA · FP <x,xx>`" con la corriente, potencia aparente y factor de potencia del relé principal.
8. **Comunicación:** `comunicacion` = `OK` | `SIN_COMUNICACION` | `PENDIENTE`. Si hay datos más viejos que 2,5 × el período de lectura (15 min), mostrar "DATOS DESACTUALIZADOS" en la cabecera.
9. **Encabezado de tarjeta:** "`SEM n`", nombre del PM, y a la derecha `TAP <n>` en negrita seguido de los modelos de relé ("845 · 4× 850").
10. Valores numéricos en `es-CL` (coma decimal), tensiones con 2 decimales, corrientes con 1.

## 5. Modelo de datos (TypeScript)

```ts
export type Estado52 = 'CERRADO' | 'ABIERTO';
export type Comunicacion = 'OK' | 'SIN_COMUNICACION' | 'PENDIENTE';

export interface Interruptor {
  key: '52-00' | '52-01' | '52-02' | '52-03' | '52-04' | '52-05';
  label: string;            // nombre según el ajuste del relé
  estado?: Estado52;        // undefined = sin dato
  normal: Estado52;         // estado normal esperado
  corrienteA?: number;
  coherence?: 'OK' | 'DISCREPANCIA';
}

export interface Movil {
  id: string;               // 'SEM 1' ... 'SEM 7'
  parron: string;
  relesTxt: string;         // '845 · 4× 850'
  tapPos?: string;          // '2' | '3'
  tapKv?: number;           // kV primario del tap (23.58 para tap 2, 23.00 para tap 3)
  comunicacion: Comunicacion;
  estadoOperativo?: 'ACTIVA' | 'EN_MANTENIMIENTO' | 'PENDIENTE';
  ultimaLectura?: string;   // ISO
  v23Kv?: number;           // medida (si existe)
  bus69Kv?: number;         // promedio RMS de la barra
  q0: { corrienteA?: number; kva?: number; fp?: number };
  interruptores: Interruptor[]; // 6 elementos en orden 52-00..52-05
}

export interface Maniobra { fechaHora: string; movil: string; interruptorKey: string; label: string; de: Estado52; a: Estado52; }

export interface PuntoSerie { t: string; v23Kv?: number; v23DeducidoKv?: number; v69Kv?: number; i: Record<string, number>; }
```

### 5.1 Contrato de la futura API (para dejar la capa de datos lista)

```
GET /api/moviles                  -> Movil[]
GET /api/moviles/{id}/serie?horas=24 -> PuntoSerie[]    (lecturas cada 15 min)
GET /api/maniobras?limite=100     -> Maniobra[]         (más recientes primero)
GET /api/estado                   -> { ultima: string, cadaMin: number, cadaEstadosSeg: number }
```

Implementar `src/data/api.ts` con una interfaz `DataSource` y dos implementaciones: `mockSource` (ahora) y `httpSource` (vacía, con `baseUrl` desde `app.config.ts`/variable `EXPO_PUBLIC_API_URL`). Cambiar de una a otra no debe tocar las pantallas.

## 6. Pantallas

### 6.1 Pestaña "Móviles" (inicio)
- Título grande "Subestaciones móviles", indicador de estado ("EN LÍNEA" / "DATOS DESACTUALIZADOS") y hora de la última lectura.
- Tres KPIs: móviles con comunicación (n/7), energizadas en 23 kV, energizadas en 6,9 kV.
- Lista de 7 tarjetas (una columna en iPhone). Cada tarjeta:
  - Cabecera (regla 9).
  - Fila 23 kV: nombre del interruptor + estado, chip, valor (kV).
  - Fila 6,9 kV: nombre del general + estado, chip, valor.
  - Línea "Entrada <nombre Q0>" (regla 7).
  - Cuatro filas de alimentadores: punto de color, nombre, estado, corriente.
  - Notas/advertencias (reglas 2 y 3).
  - Móviles sin comunicación: tarjeta atenuada con el texto "Sin comunicación con los relés".
- Tocar una tarjeta abre el detalle. Pull-to-refresh.

### 6.2 Detalle de móvil (`/movil/[id]`)
- Cabecera igual a la tarjeta.
- Gráfico "Tensiones [kV]": 24 h; serie 23 kV (medida, o deducida con leyenda "Lado 23 kV (deducido de barra, tap 2)") en eje izquierdo y barra 6,9 kV en eje derecho. La serie deducida solo tiene puntos con Q0 cerrado.
- Gráfico "Corrientes [A]": una línea por interruptor, con la leyenda usando los nombres del ajuste.
- Lista de interruptores con estado, corriente y coherencia.
- Últimas 10 maniobras de ese móvil.

### 6.3 Pestaña "Maniobras"
- Lista cronológica (más reciente arriba): fecha y hora, móvil, interruptor (nombre del ajuste), cambio "CERRADO → ABIERTO" (colores: cerrado ámbar, abierto rojo).
- Filtro por móvil.

### 6.4 Pestaña "Ajustes"
- Origen de datos actual (Mock / API), período de lectura (15 min) y de estados (3 s).
- Texto "Solo lectura. Esta app no envía comandos a los relés."
- Versión de la app.

## 7. Datos de ejemplo (mock)

Valores de prueba, **no reales**. Generar el resto de campos y una serie de 24 h (cada 15 min) con variación suave alrededor de estos valores. En el modo "en vivo" simulado, variar tensiones ±0,05 kV y corrientes ±3 % cada 5 s, y cambiar el estado de un alimentador al azar cada ~2 min (para ver una maniobra nueva).

```json
[
  { "id": "SEM 1", "parron": "PM-1A SAL GIS", "relesTxt": "745 · 4× 760", "tapPos": "3", "tapKv": 23.00, "comunicacion": "SIN_COMUNICACION" },
  { "id": "SEM 2", "parron": "PM-6", "relesTxt": "845 · 4× 850", "tapPos": "2", "tapKv": 23.58, "comunicacion": "OK",
    "bus69Kv": 6.78, "q0": { "corrienteA": 0.0, "kva": 13, "fp": 0.99 },
    "interruptores": [
      {"key":"52-00","label":"52-23KV","estado":"CERRADO","normal":"CERRADO"},
      {"key":"52-01","label":"52-6,9KV","estado":"CERRADO","normal":"CERRADO"},
      {"key":"52-02","label":"52-1","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-03","label":"52-2","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-04","label":"52-3","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-05","label":"52-4","estado":"CERRADO","normal":"CERRADO","corrienteA":0.0}
    ] },
  { "id": "SEM 3", "parron": "PM-1A SAL GIS", "relesTxt": "845 · 4× 850", "tapPos": "3", "tapKv": 23.00, "comunicacion": "OK",
    "v23Kv": 24.06, "bus69Kv": 6.97, "q0": { "corrienteA": 31.9, "kva": 1309, "fp": 0.85 },
    "interruptores": [
      {"key":"52-00","label":"52-00","estado":"CERRADO","normal":"CERRADO"},
      {"key":"52-01","label":"52-01","normal":"CERRADO"},
      {"key":"52-02","label":"52-2","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-03","label":"52-3","estado":"CERRADO","normal":"CERRADO","corrienteA":11.2},
      {"key":"52-04","label":"52-4","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-05","label":"52-5","estado":"CERRADO","normal":"CERRADO","corrienteA":106.3}
    ] },
  { "id": "SEM 4", "parron": "EN MANTENIMIENTO", "relesTxt": "845 · 4× 850", "tapPos": "3", "tapKv": 23.00, "comunicacion": "SIN_COMUNICACION", "estadoOperativo": "EN_MANTENIMIENTO" },
  { "id": "SEM 5", "parron": "PM-8A", "relesTxt": "T60 · F35", "tapPos": "3", "tapKv": 23.00, "comunicacion": "OK",
    "v23Kv": 24.15, "bus69Kv": 7.03, "q0": { "corrienteA": 26.1, "kva": 1056, "fp": 0.87 },
    "interruptores": [
      {"key":"52-00","label":"Q0","estado":"CERRADO","normal":"CERRADO"},
      {"key":"52-01","label":"L01","estado":"CERRADO","normal":"CERRADO"},
      {"key":"52-02","label":"L02","estado":"CERRADO","normal":"CERRADO","corrienteA":68.0},
      {"key":"52-03","label":"L03","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0},
      {"key":"52-04","label":"L04","estado":"CERRADO","normal":"CERRADO","corrienteA":28.5},
      {"key":"52-05","label":"L05","estado":"ABIERTO","normal":"CERRADO","corrienteA":0.0}
    ] },
  { "id": "SEM 6", "parron": "PM-10", "relesTxt": "T60 · F35", "tapPos": "3", "tapKv": 23.00, "comunicacion": "OK",
    "v23Kv": 24.17, "bus69Kv": 7.07, "q0": { "corrienteA": 0.0, "kva": 78, "fp": 0.73 } },
  { "id": "SEM 7", "parron": "PATIO LASTRE", "relesTxt": "T60 · F35", "tapPos": "3", "tapKv": 23.00, "comunicacion": "OK",
    "v23Kv": 24.08, "bus69Kv": 7.03, "q0": { "corrienteA": 66.6, "kva": 2784, "fp": 0.94 } }
]
```

Completar SEM 6 y SEM 7 con interruptores con nombres `Q0, L01, L02, L03, L04, L05`; SEM 6 con L03 y L05 abiertos y 0,0 A en todos; SEM 7 con L02 cerrado a 22,4 A y L04 cerrado a 161,7 A (resto abierto).
Incluir al menos un caso de advertencia (por ejemplo, una corriente de 5 A con el 52 abierto en SEM 3) y un caso de alarma (un interruptor con estado distinto de `normal`) para probar esas reglas visualmente.

## 8. Diseño (iOS)

- **Tema oscuro por defecto** (sigue al sistema si se agrega claro). Fondo gris azulado muy oscuro (`#252A2E`), tarjetas más claras (`#2F3539`), texto principal `#E7ECEF`, secundario `#A3ABAF`.
- **Acento:** teal `#00778B` (cabecera y selección).
- **Colores de estado:** energizada/cerrado ámbar `#F5B82E`; abierto/sin tensión gris `#7C8489`; alarma/error rojo `#E5484D`; sin comunicación violeta apagado `#9B8AD6`; advertencia ámbar suave.
- Fuente del sistema (SF Pro), títulos grandes en la pestaña principal, valores numéricos con `fontVariant: ['tabular-nums']`.
- Respetar safe areas, hit targets ≥ 44 pt, esquinas redondeadas 14–16 pt, sombras sutiles; transiciones nativas del stack.
- Chips con punto de color + texto en mayúsculas, como en el dashboard web.
- Los textos de la interfaz deben ser cortos; nada de párrafos largos en tarjetas.

## 9. Estructura sugerida

```
app/
  _layout.tsx                 # providers (QueryClient, tema)
  (tabs)/_layout.tsx
  (tabs)/index.tsx            # Móviles
  (tabs)/maniobras.tsx
  (tabs)/ajustes.tsx
  movil/[id].tsx              # Detalle
src/
  data/{types.ts,api.ts,mockData.ts,mockSource.ts,httpSource.ts}
  logic/{energizada.ts,tension23.ts,advertencias.ts,format.ts}   # reglas de la sección 4.3, con pruebas
  components/{MovilCard.tsx,Chip.tsx,FeederRow.tsx,KpiRow.tsx,VoltageChart.tsx,CurrentChart.tsx,ManiobraRow.tsx}
  theme/{colors.ts,typography.ts}
SPEC.md
DECISIONS.md
```

## 10. Pruebas mínimas (Jest / `jest-expo`)

- `tension23`: SEM 2 con Q0 cerrado → 6,78 × 23,58 / 6,9 = 23,17 kV (tolerancia ±0,02); con Q0 abierto → sin valor.
- `energizada`: 23 kV con 18,3 kV → `SIN TENSIÓN`; con 18,5 kV → `ENERGIZADA`; 6,9 kV con 5,5 → `SIN TENSIÓN`.
- `advertencias`: corriente 5 A con interruptor abierto → advertencia; 1,5 A → sin advertencia.
- `format`: `es-CL` → `6,78`, `1.309`.

## 11. Cómo correrlo

1. Requisitos: Node LTS, iPhone con **Expo Go** (App Store), PC/Mac y celular en la misma red Wi-Fi.
2. `npx create-expo-app@latest siro-moviles --template default` (o la plantilla con TypeScript vigente), luego instalar las dependencias de la sección 3 con `npx expo install`.
3. `npx expo start` y escanear el QR con la cámara del iPhone.
4. Compilar un instalador propio (`.ipa`) con EAS Build requiere cuenta de Apple Developer y se deja para una fase posterior.

## 12. Criterios de aceptación

1. La app abre en iPhone con Expo Go y muestra las 7 tarjetas con los datos de ejemplo.
2. Los nombres de los interruptores salen del dato (`label`), distintos entre móviles según la tabla 4.2.
3. SEM 2 muestra "23,17 kV · deducido" (valor dentro de ±0,02) y SEM 3, 5, 6 y 7 muestran la tensión medida sin etiqueta de deducido.
4. Las reglas 2 y 3 (advertencia y alarma) se ven en los casos de prueba.
5. El detalle muestra los dos gráficos con la leyenda correcta y las últimas maniobras del móvil.
6. Las maniobras nuevas simuladas aparecen en la pestaña correspondiente.
7. `npx tsc --noEmit` sin errores y las pruebas de la sección 10 pasan.
8. No hay claves, URLs reales ni datos reales en el repositorio.

## 13. Fases posteriores (no implementar ahora)

- **P1:** `httpSource` contra la API en Azure (App Service de MLP).
- **P2:** Login con Entra ID (correo MLP) con `expo-auth-session` / MSAL; tokens en `expo-secure-store`.
- **P3:** Notificaciones push cuando un interruptor sale de su estado normal.
- **P4:** Distribución interna (TestFlight / gestión de dispositivos de MLP) con aprobación de ciberseguridad.
