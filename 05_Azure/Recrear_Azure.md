# SIRO Móviles · Recrear Azure en otra cuenta o suscripción

> Qué se pierde si se pierde la cuenta de Azure: solo la Static Web App y Cosmos DB. El código está en GitHub (repo `CNAVEA98/SIRO_SEMS`, cuenta personal)
> y el flujo de Power Automate está en la cuenta de MLP; ninguno de los dos depende de Azure.
> Los datos de Cosmos **no hay que migrarlos**: se conservan 7 días y el exportador reenvía las últimas 3 h en cada envío.
> Los comandos son un borrador con Azure CLI (`az`): comprobar nombres y banderas contra el workflow que ya está en el repo antes de usarlos.
> Nunca pegar claves en el chat ni en estos documentos.

## 1. Recursos a crear
| Recurso | Nombre actual | Notas |
|---|---|---|
| Grupo de recursos | `rg-siro-moviles-demo` | Un solo grupo para los dos recursos |
| Cosmos DB (API NoSQL) | `cosmos-siro-moviles` | Nivel gratis (solo uno por suscripción). Región Chile Central. La base `siro` y el contenedor `datos` los crea el código solo |
| Static Web App | `siro-moviles-demo` | Free sirve para la maqueta. Para el login con Entra ID de AMINERASL se necesita **Standard**. No existe en Chile: Central US u otra región cercana |

Los nombres de Cosmos son únicos a nivel mundial: si el antiguo ya fue borrado se puede reutilizar; si no, agregar un sufijo.

## 2. Pasos
1. **Grupo y Cosmos**
   ```bash
   az group create -n rg-siro-moviles -l centralus
   az cosmosdb create -n cosmos-siro-moviles -g rg-siro-moviles --enable-free-tier true --locations regionName=chilecentral
   ```
2. **Static Web App** enlazada al mismo repositorio. Valores del workflow actual (`azure-static-web-apps-jolly-forest-0f6c05f10.yml`, commit `e7cabbf`): `app_location: "/"`, `api_location: "api"`, `output_location: "."`; el contenido de `swa\` está en la raíz del repo:
   ```bash
   az staticwebapp create -n siro-moviles -g rg-siro-moviles -l centralus -s https://github.com/CNAVEA98/SIRO_SEMS -b main --app-location "/" --api-location "api" --output-location "." --login-with-github
   ```
   Azure agrega un workflow nuevo al repo y un secreto `AZURE_STATIC_WEB_APPS_API_TOKEN_...`. **Borrar el workflow y el secreto antiguos** para que no compitan.
3. **Variables de entorno** de la Static Web App (Variables de entorno en el portal): `COSMOS_CONNECTION` (cadena de conexión de la cuenta Cosmos nueva) y
   `SIRO_INGEST_KEY` (clave nueva; ver generador en `GUIA_Puesta_en_Marcha.md`, sección B). Pegarlas en el portal, no por chat.
4. **Invitar usuarios** con el rol exacto `siro` (Administración de roles, o `az staticwebapp users invite`).
5. **Cambiar la URL y la clave donde se usan** (la URL de la Static Web App cambia):
   - Flujo de Power Automate `SIRO_Salida_a_Azure`: URL del POST y cabecera `X-SIRO-Key`.
   - Subidor del ASUS: `%USERPROFILE%\.siro\url.txt` y `clave.txt`.
   - `Solicitud_TI.md` (dirección de destino) y `Paquete_OT\LEEME_OT.txt` si la nombra.
6. **Probar:** abrir el dashboard, reemplazar `lento.json` en `Salida` y ver que el flujo termina en 200 y la etiqueta pasa a verde.
7. Cuando todo funcione, borrar el grupo de recursos antiguo.

## 3. Si el destino es AMINERASL
Además: plan Standard, autenticación personalizada con Entra ID (registro de app a cargo de TI), grupos de seguridad como roles, y excepción de Cylance. Ver `GUIA_Puesta_en_Marcha.md`, sección G.
