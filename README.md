# Gestión de Entregas de Equipos TIC — Contoso TIC

Aplicación web corporativa construida como **Power Apps Code App** (React 19 + TypeScript + Vite) para gestionar el ciclo de vida completo de entregas, inventario, préstamos, actas PDF y recursos de soporte de equipos de cómputo y periféricos sobre **SharePoint Online** y **Microsoft Entra ID**.

> **Nota de portafolio:** Esta es una versión sanitizada de un sistema real de gestión TIC. Todos los nombres corporativos, dominios, URLs de SharePoint, identificadores de entorno/listas, firmas y logotipos fueron reemplazados por valores ficticios (`Contoso TIC`, `example.com`) y se excluyeron `.power/`, `power.config.json` y archivos con datos reales.

---

## Problema y solución

### El problema
En áreas de soporte TIC que administran hardware corporativo con hojas de cálculo aisladas y documentos manuales suelen presentarse cinco brechas operativas:
1. **Desfase de inventario:** se entregan equipos o periféricos sin validar existencias reales ni evitar la doble asignación de un mismo número de serie.
2. **Trazabilidad fragmentada:** reconstruir quién tuvo un equipo, qué periféricos se entregaron y cuáles fueron devueltos exige cruzar múltiples archivos.
3. **Generación manual de actas:** redactar actas de entrega, devolución o habilitación de puertos consume tiempo y produce formatos inconsistentes.
4. **Barreras de ejecución en Power Apps:** las políticas estrictas de seguridad de contenido (**CSP**) del host de Power Apps bloquean fuentes externas, Web Workers remotos, `<iframe src="blob:">` y descargas que dependen de cookies de SharePoint.
5. **Dependencia de formularios manuales:** digitar manualmente datos del colaborador y su jefe inmediato introduce errores de correo, cargo o área.

### La solución
Una **Single Page Application** empaquetada como **Power Apps Code App** que centraliza la operación TIC en una sola interfaz:
- Consulta y persiste datos directamente sobre listas y bibliotecas de **SharePoint Online** mediante el SDK oficial `@microsoft/power-apps/data`.
- Autentica al operador con **Microsoft Entra ID** (`@microsoft/power-apps/app`) validando su autorización activa contra una lista blanca (`Usuarios_App`).
- Autocompleta colaboradores y jefes inmediatos en solo lectura mediante **Office 365 Users**.
- Genera actas y fichas técnicas en **PDF 100 % en el cliente** con `pdf-lib` y visualiza documentos PDF en un visor embebido con `pdfjs-dist` sobre `<canvas>` compatible con CSP.
- Mantiene la integridad de `Inventario_Stock` con relectura previa a escritura, bloqueo de series duplicadas, protección contra doble reintegro y cola de reintentos ante fallos parciales.

---

## Arquitectura

```mermaid
flowchart TB
  subgraph Host["Host Microsoft Power Apps (iframe con CSP estricta)"]
    App["SPA React 19 + TypeScript + Vite"]
    Auth["AuthProvider<br/>Entra ID getContext() + sessionStorage (30 min)"]
    PDFGen["Generación PDF client-side<br/>pdf-lib (Actas y Fichas)"]
    PDFView["VisorPdfModal<br/>pdfjs-dist en hilo principal + canvas"]
    Excel["Importación / Exportación Excel<br/>SheetJS (xlsx)"]
    App --> Auth
    App --> PDFGen
    App --> PDFView
    App --> Excel
  end

  subgraph Services["Capa de Servicios y Reglas (src/data y src/services)"]
    EntregasSvc["sharepoint.ts / entregasStock.ts"]
    InvSvc["stock.ts / inventarioService.ts"]
    ActasSvc["actasFirmadasService.ts<br/>actaDevolucionService.ts<br/>actaHabilitacionService.ts"]
    DirSvc["directorioService.ts (solo lectura)"]
    ResSvc["instaladoresService.ts / manualesService.ts"]
    IntuneSvc["intuneService.ts (Fase 2: no conectado)"]
  end

  subgraph Connectors["Conectores Power Platform (@microsoft/power-apps)"]
    SPConn["SharePoint Online<br/>(shared_sharepointonline)"]
    O365Conn["Office 365 Users<br/>(shared_office365users)"]
    HostSDK["Host SDK<br/>(@microsoft/power-apps/app)"]
  end

  subgraph M365["Servicios Microsoft 365"]
    SPLists["Listas SharePoint<br/>Relacion-Entregas · Inventario_Stock<br/>Marcas · Usuarios_App<br/>Prestamos_Temporales · ActasHabilitacion"]
    SPLibs["Bibliotecas SharePoint<br/>Actas · Actas_Firmadas · Actas_Devolucion<br/>Documentos compartidos/TIC"]
    Entra["Microsoft Entra ID"]
  end

  App --> Services
  Auth --> HostSDK
  HostSDK --> Entra
  EntregasSvc --> SPConn
  InvSvc --> SPConn
  ActasSvc --> SPConn
  ActasSvc --> O365Conn
  ResSvc --> SPConn
  DirSvc --> O365Conn
  SPConn --> SPLists
  SPConn --> SPLibs
  O365Conn --> Entra
```

---

## Stack tecnológico

| Capa | Tecnología | Uso verificado en el código |
|---|---|---|
| UI y estado | React 19, TypeScript 5.9, Vite 7 | SPA modular en `src/pages`, `src/components`, `src/hooks` |
| Integración Power Platform | `@microsoft/power-apps`, `@microsoft/power-apps-vite`, `@microsoft/power-apps-cli` | Contexto Entra ID (`getContext`) y cliente tipado de conectores (`getClient`) |
| Estilos e iconografía | CSS Design Tokens (`src/styles/tokens.css`, `ui-components.css`), `lucide-react`, `material-symbols`, `@fontsource/*` | Tipografía WOFF2 local sin CDNs; modo claro único |
| Documentos PDF | `pdf-lib` 1.17.1 y `pdfjs-dist` 4.10 | Generación de actas/fichas y visor embebido en `<canvas>` |
| Hojas de cálculo | `xlsx` 0.18.5 | Plantilla, importación masiva con validación y exportación de inventario |

---

## Conectores utilizados (sin IDs)

| Conector / SDK | Identificador lógico | Tipo de acceso | Uso en la aplicación |
|---|---|---|---|
| **SharePoint Online** | `shared_sharepointonline` (`SharePointService` y servicios de lista) | Lectura y escritura | CRUD sobre listas de negocio, carga/descarga de archivos PDF/binarios en bibliotecas y gestión de adjuntos en ítems |
| **Office 365 Users** | `shared_office365users` (`Office365UsersService`, `directorioService.ts`) | **Solo lectura** | Búsqueda de colaboradores (`SearchUserV2`), perfil mínimo con `$select` (`UserProfile_V2`), jefe inmediato (`Manager_V2`) y foto efímera en memoria |
| **Host SDK Power Apps** | `@microsoft/power-apps/app` (`getContext`) | **Solo lectura** | Lectura del `userPrincipalName` y `fullName` de Microsoft Entra ID desde el contenedor de Power Apps |
| **Microsoft Intune** *(Fase 2)* | `src/services/intuneService.ts` | **No conectado** | Contrato de solo lectura preparado en estado `no_configurado`; no invoca ningún conector activo |

---

## Implementado

Cada módulo siguiente corresponde a funcionalidad verificada directamente en el código fuente:

1. **Autenticación Entra ID, control de acceso e inactividad** (`src/auth/`, `LoginPage.tsx`, `AccesoBloqueadoPage.tsx`):
   - Lee la identidad de Microsoft Entra ID vía `getContext()` y autoriza únicamente a usuarios activos en `Usuarios_App` (rol único `Administrador`).
   - Muestra una pantalla dedicada de acceso restringido cuando la cuenta no está autorizada.
   - Guarda la sesión mínima (sin claves ni tokens) en `sessionStorage` y la cierra automáticamente tras 30 minutos de inactividad.
   - En desarrollo local (`import.meta.env.DEV`) admite fallback opcional mediante `VITE_DEV_UPN` y `VITE_DEV_NOMBRE`.
2. **Relación de Entregas, Seguimiento de Actas y Devoluciones** (`DirectorioEntregasPage.tsx`, `EntregaDetailModal.tsx`, `EliminarEntregaModal.tsx`, `ModalDevolucion.tsx`, `PanelActaDevolucion.tsx`):
   - Pestaña **Entregas** con KPIs, búsqueda global, filtros, paginación, detalle completo, edición, eliminación con reintegro opcional a stock y gestión de devoluciones totales, parciales o anulaciones.
   - Pestaña **Seguimiento de actas** agrupando borradores, pendientes de firma y actas enviadas en el mes.
   - Generación del **Acta de Devolución** en PDF y carga/descarga del acta de devolución firmada (PDF/JPG/PNG hasta 20 MB en `Actas_Devolucion`).
3. **Nueva Entrega y Edición** (`FormularioEntregaPage.tsx`, `SelectorColaboradorDirectorio.tsx`, `SelectorInventario.tsx`, `ComboboxCreatable.tsx`):
   - Autocompletado de colaborador y jefe inmediato vía Office 365 Users (con degradación a captura manual) y aviso si el colaborador ya tiene entregas activas.
   - Plantillas rápidas de hardware, catálogos creables (marcas, modelos, procesadores, centros operativos, ubicaciones) y selección desde `Inventario_Stock` (equipos serializados, periféricos y combos con series de caja/teclado/mouse).
   - Validación en vivo de stock y series disponibles antes de guardar, descuento automático en inventario y cola de reintentos/avisos (`AvisosStock.tsx`) si alguna actualización parcial falla.
4. **Actas de Entrega PDF y Actas Firmadas** (`ActaDialog.tsx`, `ActaFirmadaPanel.tsx`, `ActaUploader.tsx`, `actaPdf.ts`, `actasFirmadasService.ts`):
   - Generación client-side de PDF con `pdf-lib` (accesorios, monitor, checklist de software, firma TIC; nunca incluye contraseñas).
   - Envío del PDF a la biblioteca `Actas` marcando `EstadoFirma = Pendiente`, bloqueo de edición de datos tras envío/firma y gestión del acta firmada en `Actas_Firmadas` con respaldo local en IndexedDB/localStorage.
5. **Ficha Técnica por Equipo o Persona** (`FichaTecnicaPage.tsx`, `fichaTecnicaService.ts`, `fichaTecnicaPdf.ts`):
   - Consulta consolidada por placa/serial o por colaborador con trazabilidad cronológica de entregas, devoluciones y acceso directo a actas.
   - Exportación de la ficha a PDF con `pdf-lib`.
   - Bloque preparado para cumplimiento de Intune (actualmente en estado informativo `no_configurado`).
6. **Inventario Unificado e Importación/Exportación Excel** (`InventarioPerifericosPage.tsx`, `PeripheralModal.tsx`, `ImportarEquipos.tsx`, `inventarioService.ts`, `inventarioExcelService.ts`):
   - Gestión de activos controlados por serial y artículos por cantidad (`Entrada`, `Ajuste`, stock mínimo, activación/inactivación).
   - Trazabilidad de movimientos por número de serie, migración de registros legacy sin categoría/estado, descarga de plantilla `.xlsx`, importación masiva validada y exportación de inventario a Excel.
7. **Préstamos Temporales** (`PrestamosPage.tsx`, `PrestamosModals.tsx`, `prestamos.ts`):
   - Registro con consecutivo `PRE-XXXX` vinculado a `Inventario_Stock` (con descuento y reintegro automático) o texto libre, soporte de combos, detección automática de préstamos vencidos y cierre como `Devuelto` o `Devuelto con novedad`.
8. **Actas de Habilitación de Dispositivos (USB / Bluetooth)** (`ActasHabilitacionPage.tsx`, `ModalActaHabilitacion.tsx`, `TablaActasHabilitacion.tsx`, `VistaPreviaActaHabilitacion.tsx`, `actaHabilitacionPdf.ts`, `actaHabilitacionService.ts`):
   - Registro en `ActasHabilitacion` con consecutivo secuencial `ACT-USB-XXXXXX` protegido contra colisiones, autocompletado de colaborador y jefe, vista previa imprimible, descarga de PDF y adjunto opcional del PDF firmado (hasta 30 MB) en el ítem de SharePoint.
9. **Instaladores TIC** (`InstaladoresTIC.tsx`, `instaladoresService.ts`, `useInstaladores.ts`):
   - Lectura en tiempo real de `/Documentos compartidos/TIC/Instaladores` (`.exe`, `.msi`, `.zip`), descarga vía conector en `Blob` (≤ 50 MB) y enlace directo controlado (`_layouts/15/download.aspx`) para archivos > 50 MB.
10. **Manuales TIC y Visor PDF Embebido** (`ManualesTIC.tsx`, `manualesService.ts`, `useManuales.ts`, `VisorPdfModal.tsx`):
    - Exploración de manuales PDF en SharePoint y lectura en modal con zoom, ajuste a ancho/página y pantalla completa mediante `pdfjs-dist` sobre `<canvas>` sin Web Workers externos.
11. **Administración de Usuarios** (`UsuariosPage.tsx`, `UsuarioModal.tsx`, `usuarios.ts`):
    - Alta y activación/desactivación de administradores en `Usuarios_App`, impidiendo autodesactivarse o dejar el sistema sin al menos un administrador activo.
12. **UI Kit Demo (solo desarrollo)** (`UiKitDemoPage.tsx`):
    - Catálogo visual interno de componentes y tokens accesible únicamente en desarrollo (`import.meta.env.DEV`, mediante `?ui-kit=1`, `#ui-kit` o `/ui-kit`).

---

## Documentación técnica en `/docs`

- [Arquitectura, Autenticación y Resolución de CSP](docs/arquitectura-y-csp.md)
- [Modelo de Datos (Listas, Bibliotecas y Columnas)](docs/modelo-de-datos.md)
- [Reglas de Negocio: Stock, Devoluciones y Actas](docs/reglas-de-negocio.md)
- [Cómo regenerar `.power/` y `src/generated/` con `pac code`](docs/regeneracion-power-apps.md)

---

## Compilación local

```bash
npm install
npm run build
```

> Esta copia incluye un stub tipado sin IDs en `src/generated/dataSourcesInfo.ts` para que TypeScript y Vite compilen sin credenciales ni metadatos del tenant original. Para conectarla a un entorno real de Power Platform y SharePoint Online, sigue la guía en [docs/regeneracion-power-apps.md](docs/regeneracion-power-apps.md).
