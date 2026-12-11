# Reglas de Negocio: Stock, Devoluciones y Actas

Todas las reglas documentadas a continuación fueron verificadas directamente en `src/data/stock.ts`, `src/data/entregasStock.ts`, `src/services/inventarioService.ts`, `src/data/prestamos.ts`, `src/data/firma.ts`, `src/data/actaDatos.ts`, `src/services/actasFirmadasService.ts`, `src/services/actaDevolucionService.ts` y `src/services/actaHabilitacionService.ts`.

---

## 1. Reglas de negocio de Inventario y Stock

### 1.1 Dos modalidades de control en `Inventario_Stock`
- **Control por serial (`ControPorSerial = true`)** — habitual en equipos de cómputo y red:
  - El serial es obligatorio y único (`validarSerialUnico`).
  - Se maneja como unidad individual: `Disponible` implica `Stock = 1`; al entregarse pasa a `Estado = Entregado`, `Stock = 0` y `EntregaAsignada = <ID entrega>`.
- **Control por cantidad (`ControPorSerial = false`)** — habitual en periféricos y combos:
  - Permite `Entrada` (suma entera > 0), `Ajustar` (fija entero ≥ 0), `Descontar` y `Devolver`.
  - Clasificación visual de stock calculada en el cliente: `agotado` (`stock === 0`), `bajo` (`stock <= stockMinimo`) y `disponible`.
  - Evita duplicados por combinación `TipoProducto + Marca + Modelo`.

### 1.2 Flujo de descuento al crear o editar una entrega
1. **Validación previa de series (`validarAsignaciones` y `verificarSeriesDisponibles`):**
   - Diadema, mouse, teclado y combos requieren número de serie (o el marcador explícito `sin serie`); la base para portátil no lleva serie.
   - Consulta en SharePoint que ninguna serie asignada esté actualmente entregada a otro colaborador en otra entrega activa.
2. **Relectura y validación en vivo (`validarDisponibilidad`):**
   - Antes de guardar en `Relacion-Entregas`, la app relee cada registro en `Inventario_Stock` para verificar que siga `Activo`, `Disponible` (si es serializado) o con `Stock >= cantidad` (si es por cantidad).
3. **Persistencia y descuento (`App.tsx` → `handleSaveEntrega`):**
   - Primero guarda la entrega en `Relacion-Entregas`.
   - Luego ejecuta el descuento en `Inventario_Stock` (sin duplicar descuentos si un ítem ya fue procesado en `ItemsInventario`).
   - En ediciones de entrega, `planificarCambiosEdicion` calcula el diferencial exacto entre periféricos/combos previos y nuevos (devolviendo los retirados y descontando los añadidos).
4. **Resiliencia ante fallos parciales (`AvisosStock.tsx`):**
   - Si falla la actualización de algún ítem en `Inventario_Stock` tras guardar la entrega, la entrega **no se vuelve a crear**; el fallo queda registrado en `OBSERVACIONES` y/o en la bandeja de operaciones pendientes para reintentar únicamente la operación de stock fallida.

### 1.3 Reglas de devolución y reintegro (`ModalDevolucion.tsx` + `inventarioService.ts`)
- **Protección contra doble reintegro (`validarReintegro`):**
  - Rechaza reintegrar un artículo si ya está marcado como `devuelto` en `ItemsInventario`, si en `Inventario_Stock` ya figura como `Disponible`, o si `EntregaAsignada` pertenece a otra entrega distinta.
- **Reintegro según condición física (`reintegrar`):**
  - **Artículo serializado:**
    - `Buen estado` → `Estado = Disponible`, `Stock = 1`, `EntregaAsignada = ""`.
    - `En reparación` → `Estado = En Reparación`, `Stock = 0`, `EntregaAsignada = ""`.
    - `Dañado / Baja` → `Estado = Baja`, `Stock = 0`, `EntregaAsignada = ""`.
  - **Artículo por cantidad:**
    - `Buen estado` → suma `cantidadADevolver` a `Stock`.
    - `En reparación` o `Dañado / Baja` → **no** suma unidades al stock disponible; queda trazado en `ObservacionesDevolucion`.
- **Estado de la entrega:**
  - Si se devuelven todos los ítems pendientes → `EstadoEntrega = Devuelta`.
  - Si quedan ítems pendientes → `EstadoEntrega = Devolución Parcial`.
  - En modo anulación → `EstadoEntrega = Anulada`.
- **Eliminación de entrega (`EliminarEntregaModal.tsx`):**
  - Permite elegir explícitamente si los periféricos/combos de la entrega eliminada deben devolverse a `Inventario_Stock` (`planificarDevolucionesEliminacion`).

### 1.4 Reglas de préstamos temporales (`prestamos.ts`)
- Asigna consecutivo secuencial `PRE-XXXX`.
- Si se selecciona un producto de `Inventario_Stock`, descuenta el stock al crear el préstamo y lo reintegra automáticamente al registrar la devolución (`Devuelto` o `Devuelto con novedad`).
- Un préstamo se calcula como **Vencido** en interfaz cuando `Estado === 'Prestado'` y `FechaDevolucion < hoy`.

### 1.5 Importación y exportación Excel (`inventarioExcelService.ts`)
- Genera una plantilla `.xlsx` con validaciones desplegables de `TipoProducto`, `Propietario` (`Contoso TIC | Arrendado`) y `Estado`, incluyendo una fila guía que el importador ignora automáticamente.
- Conserva ceros a la izquierda en placas/seriales (formato texto) y valida duplicados antes de crear registros en `Inventario_Stock`.

---

## 2. Reglas de negocio de Actas

### 2.1 Acta de Entrega (`ActaDialog.tsx`, `actaDatos.ts`, `actaPdf.ts`, `firma.ts`, `actasFirmadasService.ts`)
- **Confidencialidad:** `construirDatosActa` omite explícitamente cualquier contraseña o credencial provisional (`Contrase_x00f1_a` nunca aparece en el PDF).
- **Estados de firma (`EstadoFirma`):** `Borrador` → `Pendiente` / `Enviado` → `Firmado` (o `Rechazado`).
- **Envío para firma (`enviarActaParaFirma`):** sube el PDF generado a la biblioteca `Actas`, actualiza `RutaPDF`, `CorreoColaborador`, `GeneradoPor`, `FechaEnvioFirma` y marca `EstadoFirma = Pendiente`.
- **Bloqueo de inmutabilidad (`datosEntregaBloqueados`):** cuando el acta está en estado `Pendiente`, `Enviado` o `Firmado`, o existe `ActaFirmadaRuta` o adjuntos, se bloquea la edición de los datos de la entrega y el reemplazo del acta de entrega.
- **Acta firmada manual:** se almacena en la biblioteca `Actas_Firmadas` con nomenclatura `ACTA-<placa>-R1.pdf` (eliminando duplicados previos con el mismo nombre), actualiza metadatos en la biblioteca y mantiene caché local en IndexedDB/localStorage.

### 2.2 Acta de Devolución (`actaDevolucionPdf.ts`, `actaDevolucionService.ts`, `PanelActaDevolucion.tsx`)
- **Independencia del bloqueo de entrega (`operacionDevolucionPermitida`):** el bloqueo del acta de entrega firmada **nunca** impide registrar devoluciones ni generar/subir actas de devolución. Solo se deshabilita cuando la entrega ya está `Devuelta` o `Anulada`.
- **Numeración incremental:** soporta múltiples devoluciones parciales (`R1`, `R2`, ...) calculando el consecutivo de devolución por entrega.
- **Almacenamiento del acta de devolución firmada:** admite archivos `.pdf`, `.jpg`, `.jpeg` y `.png` de hasta **20 MB** en la biblioteca `Actas_Devolucion`, con confirmación previa antes de sobrescribir un archivo existente y botón de reintento para actualización de metadatos si fallara parcialmente.

### 2.3 Acta de Habilitación de Dispositivos USB / Bluetooth (`actaHabilitacionService.ts`, `actaHabilitacionPdf.ts`)
- **Consecutivo protegido contra colisiones:** genera `ACT-USB-000001` secuencialmente (guardado tanto en `Title` como en `Consecutivo`), con hasta 3 reintentos si dos operadores crean actas simultáneamente.
- **Zona horaria consistente:** normaliza fechas calendario (`FechaInicio`, `FechaFin`, emisión) en `America/Bogota` (UTC-5) para evitar desplazamientos de día al convertir desde UTC.
- **Firma externa y adjunto opcional:** genera el PDF en tamaño carta con las cláusulas de la política de seguridad y permite adjuntar el PDF firmado (máximo **30 MB**) como attachment del ítem en la lista `ActasHabilitacion`.
