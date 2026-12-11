# Modelo de Datos (SharePoint Online)

La aplicación persiste su información en listas y bibliotecas de un sitio de **SharePoint Online** (configurado en esta copia con la URL placeholder `https://contoso.sharepoint.example.com/sites/ContosoTIC`).

---

## 1. Listas principales registradas

*(Se listan únicamente las columnas de negocio verificadas en `src/generated/models/*.ts`; se omiten metadatos estándar de SharePoint como `Author`, `Editor`, `Created`, `Modified`, `{Link}` y `{Attachments}`.)*

### 1.1 `Relacion-Entregas` (`Relacion_EntregasService`)
Registro maestro de entregas de equipos, periféricos, estado de firma y devoluciones.

| Grupo | Columnas (nombre interno) | Tipo / Notas |
|---|---|---|
| Identificación y colaborador | `ID`, `Title`, `RESPONSABLE`, `CORREO`, `CARGO`, `CC`, `CONTACTO`, `CENTRO_OPERATIVO`, `UBICACION`, `Sede`, `Departamento` | Texto / Entero |
| Directorio y jefatura | `ResponsableEntraId`, `ResponsableUPN`, `JefeNombre`, `JefeCorreo`, `CorreoJefe` | Texto (completado desde Office 365 Users o manual) |
| Credencial provisional | `Contrase_x00f1_a` | Texto (campo de credencial inicial en entrega; **nunca** se incluye en actas PDF) |
| Equipo entregado | `NOMBREEQUIPO`, `MARCA`, `MODELO`, `PLACA`, `SERIAL`, `PROCESADOR`, `ALMACENAMIENTO`, `RAM`, `PROPIETARIO`, `FECHA_ENTREGA`, `OBSERVACIONES` | Texto |
| Periféricos y combo | `DIADEMA`, `MOUSE`, `TECLADO`, `BASE`, `SerieDiadema`, `SerieMouse`, `SerieTeclado`, `ComboEntregado`, `SerieCaja_`, `SerieCaja` | Texto |
| Trazabilidad de inventario | `ItemsInventario` | Texto multilínea (JSON con `idInventario`, `controlPorSerial`, `cantidad`, `serial`, `devuelto`, `condicionDevolucion`) |
| Flujo de firma y actas | `EstadoEnvio` (Choice), `EstadoFirma` (Choice: `Borrador`, `Pendiente`, `Enviado`, `Firmado`, `Rechazado`), `RutaPDF`, `ActaFirmadaRuta`, `CorreoColaborador`, `GeneradoPor`, `FechaEnvioFirma`, `FechaFirma`, `FirmadoPor`, `ComentarioFirma` | Choice / Texto / Fecha |
| Devolución | `EstadoEntrega` (Choice: `Activa`, `Devolución Parcial`, `Devuelta`, `Anulada`), `FechaDevolucion`, `DevueltoPor`, `ObservacionesDevolucion`, `ActaDevolucionEstado` (Choice) *(y soporte tolerante para columna opcional `ActaDevolucionUrl`)* | Choice / Texto / Fecha |

### 1.2 `Inventario_Stock` (`Inventario_StockService`)
Inventario unificado para artículos controlados por serial (equipos de cómputo, red) y por cantidad (periféricos, combos).

| Grupo | Columnas (nombre interno) | Tipo / Notas |
|---|---|---|
| Identificación y clasificación | `ID`, `Title`, `Categoria` (Choice: `Equipo de Cómputo`, `Periférico`, `Red`, `Otro`), `TipoProducto`, `Marca`, `Modelo`, `Activo` (boolean) | Texto / Choice / Booleano |
| Control de stock | `ControPorSerial` (boolean), `Stock` (number), `StockMinimo` (number), `Estado` (Choice: `Disponible`, `Entregado`, `En Reparación`, `Baja`), `EntregaAsignada` | Booleano / Número / Choice / Texto |
| Especificaciones técnicas | `Serial`, `Placa`, `Procesador`, `RAM`, `Almacenamiento` | Texto |
| Propiedad y ubicación | `Propietario`, `ResponsableActual`, `CorreoResponsable`, `TelefonoResponsable`, `Ciudad`, `CentroOperativo`, `ActaAsignacion`, `VigenciaInicio`, `VigenciaFin`, `FechaUltimaEntrega` | Texto / Fecha |

### 1.3 `Usuarios_App` (`Usuarios_AppService`)
Lista blanca de cuentas autorizadas para acceder a la aplicación.

| Columna (nombre interno) | Tipo | Propósito |
|---|---|---|
| `ID` | Entero | Identificador SharePoint |
| `Title` | Texto | UPN corporativo (`usuario@example.com`) o parte local heredada |
| `NombreCompleto` | Texto | Nombre visible del administrador |
| `Rol` | Choice | Valor único utilizado: `Administrador` |
| `Activo` | Booleano | Habilita o revoca el acceso en tiempo real |
| `Clave` | Texto | Columna heredada del esquema; no se lee ni se escribe desde el código actual |

### 1.4 `Prestamos_Temporales` (`Prestamos_TemporalesService`)
Control de préstamos temporales con seguimiento de vencimientos y devolución.

| Columna (nombre interno) | Tipo | Propósito |
|---|---|---|
| `ID`, `Title` | Entero / Texto | `Title` almacena el consecutivo `PRE-XXXX` |
| `Colaborador`, `Cedula`, `Cargo`, `CentroOperativo` | Texto | Datos del solicitante |
| `TipoElemento` | Choice | `Periférico`, `Portátil`, `Diadema`, `Otro` |
| `ProductoID` | Número | Referencia a `Inventario_Stock.ID` (nulo si es texto libre) |
| `Elemento`, `Serie`, `Cantidad`, `Motivo` | Texto | Descripción del ítem (en combos `Serie` almacena caja/teclado/mouse) |
| `FechaPrestamo`, `FechaDevolucion` | Texto / Fecha ISO | Fechas de inicio y devolución prevista (`YYYY-MM-DD`) |
| `Estado` | Choice | `Prestado`, `Devuelto`, `Devuelto con novedad`, `Perdido` |
| `ObservacionesDevolucion`, `PrestadoPor`, `RecibirPor` | Texto | Trazabilidad de entrega y recepción |

### 1.5 `ActasHabilitacion` (`ActasHabilitacionService`)
Registro de actas de habilitación de puertos USB y/o Bluetooth con adjuntos habilitados en el ítem.

| Columna (nombre interno) | Tipo | Propósito |
|---|---|---|
| `ID`, `Title`, `Consecutivo`, `EntregaId` | Entero / Texto / Número | `Title` y `Consecutivo` guardan `ACT-USB-XXXXXX` |
| `Colaborador`, `Cedula`, `CorreoColaborador`, `Cargo`, `Sede`, `Area` | Texto | Datos del colaborador |
| `Equipo`, `Serial` | Texto | Identificación del equipo autorizado |
| `Permisos` | MultiChoice (`FillIn` habilitado) | `USB – almacenamiento solo lectura`, `USB – almacenamiento lectura y escritura`, `Bluetooth`, `Otro` |
| `Justificacion` | Nota (multilínea) | Sustento operativo de la solicitud |
| `TipoVigencia` | Choice | `Temporal`, `Indefinida mientras ocupe el cargo` |
| `FechaInicio`, `FechaFin` | Fecha | Periodo de vigencia |
| `JefeNombre`, `JefeCorreo`, `ResponsableTIC` | Texto | Autorización y responsable TIC |
| `Estado` | Choice | `Borrador`, `Pendiente firma colaborador`, `Pendiente autorización jefe`, `Firmada`, `Habilitado por TIC`, `Revocada`, `Vencida` |
| `FechaFirmaColaborador`, `FechaAutorizacionJefe`, `FechaHabilitacion`, `FechaRevocacion`, `MotivoRevocacion` | Fecha / Nota | Hitos de seguimiento y revocación |

> El script sanitizado [scripts/crear-lista-actas-habilitacion.ps1](../scripts/crear-lista-actas-habilitacion.ps1) crea automáticamente esta lista con sus 24 columnas y adjuntos habilitados mediante `PnP.PowerShell`.

### 1.6 `Marcas` (`MarcasService`)
Catálogo maestro de marcas creable desde los formularios.

| Columna (nombre interno) | Tipo | Propósito |
|---|---|---|
| `ID` | Entero | Identificador SharePoint |
| `Title` | Texto | Nombre normalizado de la marca |

### 1.7 `Actas_Firmadas` (`Actas_FirmadasService` + biblioteca documental)
Biblioteca de documentos donde se suben las actas de entrega firmadas (`ACTA-<placa>-R1.pdf`).

| Columna (nombre interno) | Tipo | Propósito |
|---|---|---|
| `ID`, `Title` | Entero / Texto | Identificador y título del archivo |
| `Placa` | Texto | Placa o código de activo |
| `RelacionEntregaID` | Número | Vínculo con `Relacion-Entregas.ID` |
| `Usuario`, `CorreoUsuario` | Texto | Datos del colaborador firmante |
| `FechaFirma` | Texto / Fecha | Fecha de carga/firma |
| `Estado` | Choice | Estado documental (ej. `Firmado`) |

### 1.8 `Inventario_Perifericos` *(esquema heredado sin uso activo)*
Existe en `src/generated/` con columnas `ID`, `Title`, `Serial`, `Tipo_`, `Marca_Modelo`, `Estado`, `Responsable_Actual`, pero **no es importada ni consumida por ningún módulo** en `src/`; fue sustituida por `Inventario_Stock`.

---

## 2. Bibliotecas, carpetas y listas opcionales consumidas vía `SharePointService`

| Recurso en SharePoint | Ruta / Nombre | Uso verificado en el código |
|---|---|---|
| Biblioteca `Actas` | `/Actas` | Almacena el PDF generado cuando el operador pulsa "Enviar acta para firma" (`src/data/sharepoint.ts`). |
| Biblioteca `Actas_Devolucion` | `/Actas_Devolucion` | Almacena actas de devolución generadas y firmadas (PDF/JPG/PNG ≤ 20 MB) con metadatos opcionales `EntregaId`, `NumeroActa`, `TipoDocumento`, `Placa`, `Serial` (`src/services/actaDevolucionService.ts`). |
| Carpeta de Instaladores | `/Documentos compartidos/TIC/Instaladores` | Repositorio de paquetes `.exe`, `.msi` y `.zip` consultado por `instaladoresService.ts`. |
| Carpeta de Manuales | `/Documentos compartidos/TIC/MANUALES CONTOSO PDF` | Repositorio de manuales `.pdf` consultado por `manualesService.ts`. |
| Listas opcionales de catálogos | `Centros_Operativos`, `Ubicaciones_Fisicas`, `Modelos_Equipo`, `Procesadores_Equipo` (columna `Title`) | Descubiertas mediante `SharePointService.GetTables` en `catalogosFormulario.ts`; si no existen en el sitio, la app degrada a semillas locales + `localStorage`. |
