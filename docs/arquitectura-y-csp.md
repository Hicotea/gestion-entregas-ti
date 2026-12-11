# Arquitectura, Autenticación y Restricciones de CSP

## 1. Arquitectura general

La aplicación se ejecuta como una **Power Apps Code App** dentro de un `<iframe>` administrado por el portal de Microsoft Power Apps. Toda la lógica de presentación, validación, generación de PDF y procesamiento de Excel corre en el navegador (React 19 + TypeScript + Vite), mientras que la persistencia y consulta corporativa se realizan exclusivamente a través de los conectores de Power Platform.

```mermaid
flowchart LR
  subgraph Client["Navegador / iframe de Power Apps"]
    UI["Páginas y Modales<br/>(src/pages, src/components)"]
    Auth["AuthProvider + Permisos<br/>(src/auth)"]
    Domain["Reglas de Dominio<br/>(src/data, src/services)"]
    ClientTools["Motor PDF (pdf-lib)<br/>Visor PDF (pdfjs-dist)<br/>Motor Excel (xlsx)"]
    Gen["Servicios Generados<br/>(src/generated)"]
  end

  subgraph Platform["Power Apps Runtime"]
    SDK["@microsoft/power-apps/app<br/>getContext()"]
    DataClient["@microsoft/power-apps/data<br/>getClient(dataSourcesInfo)"]
  end

  subgraph Cloud["Microsoft 365"]
    SP["SharePoint Online<br/>Listas + Bibliotecas"]
    O365["Office 365 Users<br/>Microsoft Entra ID (RO)"]
  end

  UI --> Auth
  UI --> Domain
  UI --> ClientTools
  Auth --> SDK
  Domain --> Gen
  Gen --> DataClient
  DataClient --> SP
  DataClient --> O365
```

---

## 2. Autenticación, roles y sesión

Basado en `src/auth/AuthProvider.tsx`, `src/auth/permisos.ts`, `src/auth/sesion.ts`, `src/auth/types.ts` y `src/data/usuarios.ts`:

- **Proveedor de identidad:** Microsoft Entra ID a través de `getContext()` (`@microsoft/power-apps/app`), que expone `userPrincipalName` y `fullName`.
- **Autorización por lista blanca:** al iniciar sesión, `obtenerUsuarioAutorizado(upn)` consulta la lista `Usuarios_App` en SharePoint y exige que el registro exista y tenga `Activo === true`. Compara primero el UPN completo (sin distinguir mayúsculas) y, como respaldo de migración, la parte local previa a `@`.
- **Rol único:** el sistema define un único rol operativo (`Administrador`) en `src/auth/types.ts` con acceso a los permisos `crearEntrega`, `editarEntrega`, `eliminarEntrega`, `generarActa`, `entradaStock`, `ajustarStock`, `gestionarProductos`, `gestionarMarcas`, `gestionarInventario` y `gestionarUsuarios`. Las funciones de escritura validan la sesión vigente mediante `exigirPermiso(...)`.
- **Acceso restringido:** si la cuenta de Entra ID no figura activa en `Usuarios_App`, `LoginPage.tsx` renderiza `AccesoBloqueadoPage.tsx` con opciones para reintentar o cambiar de cuenta en Microsoft 365.
- **Sesión e inactividad:** `sesion.ts` almacena únicamente `{ usuario, nombre, rol, expiracion }` en `sessionStorage` (bajo la clave `contoso.sesion`, nunca claves ni tokens). Un temporizador en `AuthProvider.tsx` supervisa eventos de actividad del usuario (`mousemove`, `mousedown`, `keydown`, `scroll`, `touchstart`) y cierra automáticamente la sesión tras **30 minutos** (`INACTIVIDAD_MS`) de inactividad.
- **Modo desarrollo local:** únicamente cuando `import.meta.env.DEV` es verdadero y no responde el host de Power Apps, se permite configurar `VITE_DEV_UPN` y `VITE_DEV_NOMBRE` en `.env.local`. En producción no existe ningún fallback.
- **Protecciones de administración (`UsuariosPage.tsx` y `usuarios.ts`):** un administrador no puede desactivarse a sí mismo y siempre debe permanecer al menos un administrador activo.

---

## 3. Restricciones de CSP en Power Apps Code Apps y cómo se resolvieron

El contenedor de Power Apps aplica políticas estrictas de **Content Security Policy (CSP)** y aislamiento en `<iframe>`. En el código fuente se implementaron las siguientes soluciones verificables:

| Restricción de CSP / iframe | Problema que provocaba | Solución implementada en el código |
|---|---|---|
| **`font-src 'self'` y bloqueo de `data:` en CSS** | Fuentes desde Google Fonts CDN o fuentes `.woff2` convertidas a `data:` por el bundler eran bloqueadas por CSP. | 1) `vite.config.ts` fija `build: { assetsInlineLimit: 0 }` para emitir todos los recursos como archivos locales.<br>2) `src/styles/tokens.css` declara `@font-face` solo con archivos `.woff2` locales de `@fontsource/plus-jakarta-sans`, `@fontsource/inter` y `@fontsource/jetbrains-mono`.<br>3) Los iconos se empaquetan localmente (`lucide-react` como SVG inline y `material-symbols/outlined.css` importado en `src/main.tsx`). |
| **`worker-src` y `frame-src` bloqueando visores PDF** | Cargar el worker de PDF.js desde CDN o abrir un `<iframe src="blob:...">` fallaba bajo CSP del host. | `src/components/VisorPdfModal.tsx` importa `pdfjs-dist/build/pdf.worker.mjs` dentro del propio bundle y lo asigna a `globalThis.pdfjsWorker`, ejecutando el parseo sin Web Workers externos y renderizando cada página en elementos `<canvas>` (con límite de memoria `MAX_CANVAS_DIM = 4096` y `MAX_CANVAS_PIXELS = 12_500_000`). |
| **Generación de PDF sin recursos remotos** | Dependencia de fuentes externas o `fetch()` a rutas de SharePoint al generar actas. | `pdf-lib` (`actaPdf.ts`, `actaDevolucionPdf.ts`, `actaHabilitacionPdf.ts`, `fichaTecnicaPdf.ts`) usa fuentes estándar integradas (`StandardFonts.Helvetica` / `HelveticaBold`) e imágenes PNG locales/embebidas (`?inline` o data URI en `doc.embedPng()`). La descarga se ejecuta con `<a download>` sobre `URL.createObjectURL(blob)` y limpieza con `URL.revokeObjectURL`. |
| **Descarga de archivos SharePoint sin sesión/cookies en el iframe** | Navegar o hacer `fetch()` directo a URLs de SharePoint desde el iframe fallaba por aislamiento de cookies/CORS. | `manualesService.ts`, `actasFirmadasService.ts`, `actaDevolucionService.ts`, `actaHabilitacionService.ts` e `instaladoresService.ts` descargan binarios a través del conector `SharePointService` (`GetFileContent`, `GetFileContentByPath`, `GetAttachmentContent`), decodifican la respuesta Base64/binaria a `Blob` y la muestran en `VisorPdfModal` o descargan localmente. |
| **Límite de payload del conector en instaladores grandes** | Los instaladores de software mayores a 50 MB exceden el límite del conector. | Excepción explícita documentada en `instaladoresService.ts`: hasta `MAX_BLOB_BYTES` (50 MB) se descarga como `Blob` vía conector; por encima de 50 MB se presenta un enlace real `<a href=".../_layouts/15/download.aspx?SourceUrl=..." target="_blank" rel="noopener noreferrer">` accionado por clic del usuario, sin navegar dentro del iframe. |
| **Restricciones de `localStorage` / `sessionStorage` y viewport en iframe** | En ciertos contextos de iframe embebido, el acceso a almacenamiento web puede lanzar excepciones y `100vh` rígido produce doble barra de scroll. | Todos los accesos a `sessionStorage`/`localStorage` (`sesion.ts`, `theme.ts`, `catalogosFormulario.ts`, `actaDevolucionService.ts`) están envueltos en `try/catch` con degradación a memoria. `tokens.css` y `ui-components.css` aplican contenedores adaptables al viewport del iframe y modo claro único (`color-scheme: light`). |

---

## 4. Integración futura preparada: Microsoft Intune (Fase 2)

El archivo `src/services/intuneService.ts` define el contrato de solo lectura para consultar dispositivos gestionados por número de serie normalizado contra `Inventario_Stock.Serial` y generar alertas de discrepancia (usuario distinto, dispositivo no compatible, más de 30 días sin sincronizar).

En la versión actual, el servicio exportado por defecto opera en estado **`no_configurado`** y devuelve `"Datos de Intune no disponibles todavía"` sin invocar ningún conector ni endpoint externo. `FichaTecnicaPage.tsx` muestra este bloque informativo preparado para activación futura.
