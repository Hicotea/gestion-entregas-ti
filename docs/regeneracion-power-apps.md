# Cómo regenerar `.power/` y `src/generated/` con Power Apps CLI (`pac code`)

Por seguridad, esta copia de portafolio **excluye** la carpeta `.power/` y el archivo `power.config.json` (ya que contienen el `environmentId`, `appId`, referencias de conexión, GUIDs de listas y URLs reales del tenant), y los sustituye temporalmente por un stub tipado sin IDs en `src/generated/dataSourcesInfo.ts`.

Para conectar el proyecto a tu propio entorno de **Microsoft Power Platform** y **SharePoint Online**, sigue estos pasos:

---

## 1. Prerrequisitos

1. Node.js 20+ y npm instalados.
2. **Power Platform CLI (`pac`)** instalado y autenticado contra tu tenant/entorno:
   ```bash
   pac auth create
   pac env select --environment <TU_ENVIRONMENT_ID>
   ```
3. Un sitio de SharePoint Online con:
   - Listas creadas: `Relacion-Entregas`, `Inventario_Stock`, `Marcas`, `Usuarios_App`, `Prestamos_Temporales`, `ActasHabilitacion` (puedes crear esta última con `scripts/crear-lista-actas-habilitacion.ps1`).
   - Bibliotecas creadas: `Actas`, `Actas_Firmadas`, `Actas_Devolucion`, y las carpetas `/Documentos compartidos/TIC/Instaladores` y `/Documentos compartidos/TIC/MANUALES CONTOSO PDF`.
   - Conexiones existentes en Power Platform para **SharePoint Online** y **Office 365 Users**.

---

## 2. Inicializar la Code App

Desde la raíz del proyecto:

```bash
pac code init --displayName "Gestion Entregas TIC"
```

Este comando genera `power.config.json` y la estructura base de `.power/` vinculada a tu entorno.

---

## 3. Registrar fuentes de datos y regenerar `src/generated/`

Usa `pac code add-data-source` (o `pa` si utilizas el CLI empaquetado de `@microsoft/power-apps-cli`) para agregar el conector de SharePoint, cada lista/biblioteca y Office 365 Users:

```bash
# Ejemplo de registro de conector SharePoint y listas (reemplaza <CONNECTION_ID> y <SITE_URL>)
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Relacion-Entregas
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Inventario_Stock
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Marcas
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Usuarios_App
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Prestamos_Temporales
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t Actas_Firmadas
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID> -d <SITE_URL> -t ActasHabilitacion

# Conector de operaciones de archivo/carpeta SharePoint y Office 365 Users
pac code add-data-source -a shared_sharepointonline -c <SHAREPOINT_CONNECTION_ID>
pac code add-data-source -a shared_office365users -c <O365_USERS_CONNECTION_ID>
```

Al regenerar `src/generated/`:
- Los servicios en `src/generated/services/*.ts` volverán a importar `dataSourcesInfo` desde `.power/schemas/appschemas/dataSourcesInfo`.
- Actualiza el import en `src/services/directorioService.ts` para apuntar también a `../../.power/schemas/appschemas/dataSourcesInfo` (y elimina `src/generated/dataSourcesInfo.ts` si ya no se utiliza).
- **Verificación importante para carga de binarios:** tras regenerar los esquemas de SharePoint, confirma que el parámetro `body` de las operaciones `CreateFile`, `UpdateFile` y `CreateAttachment` en `.power/schemas/appschemas/dataSourcesInfo.ts` conserve `"format": "binary"` para evitar corrupción de archivos PDF/imágenes al subirlos.

---

## 4. Configurar la URL del sitio y pruebas locales

1. Reemplaza la constante placeholder `https://contoso.sharepoint.example.com/sites/ContosoTIC` (y `/sites/ContosoTIC`) por la URL de tu sitio de SharePoint en:
   - `src/data/sharepoint.ts`
   - `src/services/actaDevolucionService.ts`
   - `src/services/actaHabilitacionService.ts`
   - `src/services/actasFirmadasService.ts`
   - `src/services/instaladoresService.ts`
   - `src/services/manualesService.ts`
2. *(Opcional solo en desarrollo local)* Crea un archivo `.env.local` (ignorado por Git) para simular el usuario Entra ID cuando ejecutas `npm run dev` fuera del portal de Power Apps:
   ```env
   VITE_DEV_UPN=usuario@example.com
   VITE_DEV_NOMBRE=Usuario Demo
   ```
3. Compila y publica la Code App en tu entorno:
   ```bash
   npm run build
   pac code push
   ```
