# Solicitud a TI / Ciberseguridad: envío automático de datos de SIRO Móviles

**Solicitante:** Cristóbal Navea Valdes (Bbosch S.A.) · cuenta `bbocnaveav`
**Fecha:** 17-10-2026
**Asunto:** Autorizar un envío automático de datos desde la estación de trabajo (Lenovo) hacia un servicio web, o indicar el método que prefiera TI.

## 1. Qué es SIRO Móviles
Dashboard de supervisión de las subestaciones móviles SEM 1 a SEM 7 y de la Sala 12 (Minera Los Pelambres, operación Bbosch). Hoy corre solo en el PC de la sala de control
(red OT, sin Internet). Para que gerencia y operaciones lo consulten desde cualquier equipo se publica una copia de **solo lectura** en un servicio web.

## 2. Qué datos salen (solo salida, nunca entra nada a la red OT)
- Estado de interruptores, tensiones, corrientes, factor de potencia y maniobras de las móviles, tomados de la **API local del programa lector** (no se conecta a relés).
- **No salen direcciones IP** (se reemplazan por un código irreversible con una clave que no sale de la sala) ni configuración interna de equipos.
- Retención en el servicio: 7 días. Acceso al dashboard: solo usuarios invitados con rol específico.

## 3. Cómo viaja hoy (y por qué no basta)
Sistema virtual OT (exportador) → carpeta de OneDrive de la estación Lenovo (por la unidad compartida de Horizon) → sincronización de OneDrive → servicio web.
OneDrive introduce retrasos de varios minutos y bloqueos de sincronización («Buscando cambios»), y no es un canal adecuado para datos operativos.

## 4. Qué se solicita (alternativas, a elección de TI)
1. **Autorizar en la estación Lenovo (siempre encendida)** el script de envío descrito abajo, en Cylance Script Control, por ruta y huella.
2. **O indicar el método aprobado** para que ese envío automático de la sala hacia un servicio web externo se haga desde un equipo corporativo (servidor, tarea administrada, integración en DMZ, etc.).
3. Confirmar si el conector **HTTP de Power Automate** (cuenta con licencia Premium) está permitido por la política de datos (DLP) hacia un dominio externo.
4. Confirmar la salida HTTPS (puerto 443) hacia el dominio de destino.

## 5. Descripción técnica del script (para revisión de seguridad)
| Propiedad | Detalle |
|---|---|
| Tipo | PowerShell 5.1, texto plano, legible, sin ofuscación |
| Ejecución | Como usuario normal, **sin permisos de administrador** |
| Qué hace | Lee 2 archivos JSON de una carpeta local y los envía por HTTPS (POST) a la dirección de destino, con una clave en una cabecera. Reintenta si falla |
| Red | Solo conexión **saliente** a `https://jolly-forest-0f6c05f10.2.azurestaticapps.net/api/ingest` (puerto 443). No abre puertos ni escucha conexiones |
| Escritura local | Solo su registro, su estado y su clave en la carpeta del usuario `%USERPROFILE%\.siro\` |
| No hace | No descarga ni ejecuta código, no modifica el sistema, no instala servicios ni cambia el registro |
| Instalación | Una tarea programada del propio usuario (al iniciar sesión) |

### Archivos y huellas (SHA-256)
| Archivo | SHA-256 | Tamaño (bytes) |
|---|---|---|
| `Subir_Azure.ps1` | `828A6C08984603A8C38A67E09F2C236AABB07D38AD2D8A37ABCABFEA0D46EFCC` | 6720 |
| `Instalar_Subidor.ps1` | `B245C8FC2CCE7589866082F47A58606DD02B6C65DCBF606F26BD8553948D2F84` | 2150 |

(Si el contenido se modifica, la huella cambia y se informará la nueva.)

## 6. Aprobaciones previas
- Datos de MLP publicados en un servicio web: gestionado con personal de MLP. **Referencia: [completar con el correo o ticket de la autorización].**
- El servicio actual está en una cuenta de Azure personal con fines de maqueta; el traspaso a la suscripción corporativa de AMINERASL se hará cuando TI habilite la cuenta.

## 7. Contacto
Cristóbal Navea Valdes · [completar con el correo corporativo y el teléfono]
