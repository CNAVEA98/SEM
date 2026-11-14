# SIRO Móviles en Azure · Guía de puesta en marcha

## Los tres equipos y qué hace cada uno

| Equipo | Usuario | Qué hace | Limitación |
|---|---|---|---|
| **Sistema virtual (red OT)** | `c.navea` | Corre el lector y `Exportar_Azure.ps1`. Escribe los archivos de estado. | Sin Internet |
| **Estación Lenovo (trabajo)** | `bbocnaveav` | Solo **recibe archivos**: Horizon los deja en una carpeta de OneDrive. No ejecuta nada. | Cylance bloquea PowerShell: no se instala nada aquí |
| **Notebook ASUS (personal)** | `Cristóbal N` | Corre `Subir_Azure.ps1` y envía a Azure por HTTPS. | Debe estar encendido, con sesión e Internet |

```
SISTEMA VIRTUAL (OT)                ESTACIÓN LENOVO                      NOTEBOOK ASUS                  AZURE
Exportar_Azure.ps1 ─escribe─> Z:\OneDrive...\Salida  (la unidad Z: de Horizon es el disco de la Lenovo)
                                  │  OneDrive corporativo sincroniza solo ───> carpeta Salida ─Subir_Azure─> Cosmos DB ──> dashboard
```

Carpeta del proyecto en OneDrive (misma en los dos PC):

- ASUS: `C:\Users\Cristóbal N\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion`
- Lenovo: `C:\Users\bbocnaveav\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion`
- Contiene `Salida\` (datos que van a Azure) y `Paquete_OT\` (los 2 archivos que se copian a la sala).

Lo que sale de la red OT: estados, tensiones, corrientes, maniobras y reconocimientos. **No salen direcciones IP** (se reemplazan por un código irreversible
con una clave que se queda en la sala) ni las columnas internas de la BD (descripciones, entradas de contacto).

## A. Portal de Azure (HECHO)

Cosmos DB `cosmos-siro-moviles` (Chile Central, nivel gratis), variables `COSMOS_CONNECTION` y `SIRO_INGEST_KEY` en la Static Web App
`siro-moviles-demo` e invitación `CNAVEA98` (GitHub) con rol `siro`. Para invitar a más personas: *Administración de roles* → *Invitar*, rol exacto `siro`
(GitHub o Azure Active Directory con su correo corporativo; el enlace dura hasta 168 h).

## B0. Envío definitivo sin PC: Power Automate

El notebook ASUS no queda encendido y la Lenovo no puede correr scripts (Cylance). El envío estable es un flujo de Power Automate
(cuenta `bbocnaveav`, Premium) que lleva los archivos de `Salida` a Azure desde la nube de Microsoft. Pasos completos en
[`Flujo_PowerAutomate.md`](Flujo_PowerAutomate.md). Lo que sigue (sección B) es el subidor del ASUS, que queda como respaldo y para pruebas.

## B. Notebook ASUS: clave y subidor (respaldo)

1. **Clave de ingesta nueva** (la anterior ya no está en este equipo). En PowerShell:
   ```powershell
   $d = "$env:USERPROFILE\.siro"; New-Item -ItemType Directory -Force $d | Out-Null
   $b = New-Object byte[] 32; (New-Object Security.Cryptography.RNGCryptoServiceProvider).GetBytes($b)
   $k = [Convert]::ToBase64String($b); Set-Content "$d\clave.txt" $k -Encoding ASCII -NoNewline; Set-Clipboard $k
   ```
   Pegarla en Azure: Static Web App → *Variables de entorno* → `SIRO_INGEST_KEY` → pegar → *Aplicar*. La clave **no** debe quedar dentro de OneDrive.
2. **Instalar el subidor** (tarea que arranca al iniciar sesión; apuntando a la carpeta sincronizada):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Cristóbal N\Documents\Code\SEM\05_Azure\ot\Instalar_Subidor.ps1" -Url https://jolly-forest-0f6c05f10.2.azurestaticapps.net/api/ingest -Carpeta "C:\Users\Cristóbal N\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion\Salida"
   ```
3. **Energía**: Suspender = *Nunca* (con corriente). En el Explorador: clic derecho en `Salida` → *Mantener siempre en este dispositivo*.

Registro, clave y configuración del subidor: `%USERPROFILE%\.siro\` (`subidor.log`, `clave.txt`, `url.txt`). No usar `AppData`: algunos equipos lo virtualizan y la tarea programada no vería los archivos.

**El ASUS no está encendido 24/7.** Mientras esté apagado, Azure conserva el último dato (la etiqueta pasa a roja) y el exportador sigue dejando archivos en OneDrive, que la Lenovo (encendida 24/7) sincroniza. Al encender el ASUS, el subidor sube lo que faltó, con hasta 24 h de lecturas. Para un envío realmente continuo la salida es pedir a TI la excepción de Cylance y correr el subidor en la Lenovo.

## C. Sistema virtual (red OT, una vez, ~5 min)

1. Comprobar el canal. En la sesión, el OneDrive de la Lenovo se ve como la unidad **Z:**. La carpeta de salida debe abrirse y se debe poder crear y borrar un archivo en ella:
   `Z:\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion\Salida`
2. Copiar desde `Z:\OneDrive - Grupo Minero Antofagasta Minerals\Proyectos CNV-MAJ\SEM\05_Automatizacion\Paquete_OT`:
   - `Exportar_Azure.ps1` → `C:\Users\c.navea\Desktop\Turno B\SEM\sistema\`
   - `Exportar_Azure.bat` → `C:\Users\c.navea\Desktop\Turno B\SEM\` (junto a `Iniciar_SIRO_Moviles.bat`)
3. Iniciar el lector como siempre y luego `Exportar_Azure.bat`. Dejar abiertas las dos ventanas.
   Si la unidad Z: tuviera otra letra en alguna sesión, editar la ruta que sigue a `-Destino` en `Exportar_Azure.bat`.

## D. Comprobar que funciona

- En la ventana del exportador debe verse `lento.json actualizado` de vez en cuando (solo se reescribe si hay cambios o cada 10 min).
- En `Salida` (ASUS y Lenovo) aparece `lento.json`, actualizado cada 5 minutos aproximadamente (el exportador ya no escribe `rapido.json`).
- En el dashboard de Azure, la etiqueta verde dice **EN LÍNEA · DATO DE HACE n** (la **edad real del dato**; con OneDrive suele ser de 2 a 6 min).
  Amarilla = más de 12 min. Roja = más de 25 min sin datos: revisar OneDrive y el flujo de Power Automate (o el ASUS).
- Prueba de corte: apagar el WiFi del ASUS 2 min; el subidor reintenta solo y la etiqueta vuelve a verde.

## E. Verificar en terreno

- ¿La unidad Z: es visible y escribible desde la sesión OT, y mantiene su letra al reconectar?
- ¿Cuánto tarda Horizon en cerrar la sesión por inactividad? Si cierra, el lector y el exportador se detienen.
- ¿OneDrive sincroniza bien un archivo que cambia cada 5 min? (cada 60 s no lo logra: por eso el exportador v1.3 escribe solo `lento.json` cada 5 min) Si muestra errores o retrasos grandes, la alternativa definitiva es la excepción de TI (Cylance) para correr el subidor en la Lenovo.
- Probar el acceso al link de Azure desde un PC corporativo (proxy y política de inicio de sesión con cuentas Microsoft).

## F. Límites a tener presentes

- **Demora de 2 a 6 min** por el uso de OneDrive (medida: ~4 min entre la Lenovo y el ASUS): sirve para supervisión y para la maqueta, no para tiempo real estricto.
- **Solo lectura en la nube**: no se pueden reconocer alarmas ni pedir lecturas desde Azure. Los reconocimientos hechos en la sala de control sí se ven.
- **Retención de 7 días** en Azure. Cada envío lleva las lecturas de las últimas 3 h: un corte mayor deja un hueco en los gráficos (con el subidor del ASUS, que envía por tandas, se puede ampliar con `-Horas 24`).
- El lector sigue usando únicamente la función Modbus 04; el exportador solo consulta la API local.
- Rotar la clave: generar otra, cambiarla en las variables de Azure y en `%USERPROFILE%\.siro\clave.txt` del ASUS.

## G. Paso a la cuenta corporativa de AMINERASL

El código no cambia. Solo cambia dónde corre y quién entra:

1. Static Web App nueva en la suscripción corporativa, **plan Standard** (necesario para el login con Entra ID del propio tenant).
2. Cosmos DB gratis en esa suscripción; mismas dos variables de entorno con claves nuevas.
3. Autenticación personalizada con Entra ID (registro de app a cargo de TI) y los grupos de seguridad como roles `siro`.
4. Pedir a TI la excepción de Cylance para el subidor y correrlo en un equipo corporativo, de modo que ya no dependa del notebook personal.
5. Cambiar `-Url` y la clave; borrar los recursos del Azure personal.
