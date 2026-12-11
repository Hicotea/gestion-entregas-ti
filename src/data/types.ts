export type ScreenId =
  | 'relacion-de-entregas'
  | 'nueva-entrega'
  | 'ficha-tecnica'
  | 'inventario-de-perifericos'
  | 'prestamos'
  | 'actas-habilitacion'
  | 'instaladores-tic'
  | 'manuales-tic'
  | 'usuarios';

export interface FichaTecnicaTarget {
  modo: 'equipo' | 'persona';
  consulta: string;
  equipoId?: string;
}

export type CategoriaPeriferico = 'diadema' | 'mouse' | 'teclado' | 'dock';

export type EstadoPeriferico = 'disponible' | 'asignado' | 'mantenimiento';

/** Estado del flujo de firma del acta de entrega. */
export type EstadoFirma =
  | 'Borrador'
  | 'Pendiente'
  | 'Enviado'
  | 'Firmado'
  | 'Rechazado';

export type CategoriaInventario =
  | 'Equipo de Cómputo'
  | 'Equipo de cómputo'
  | 'Periférico'
  | 'Red'
  | 'Otro';

export type EstadoInventario =
  | 'Disponible'
  | 'Entregado'
  | 'En Reparación'
  | 'En reparación'
  | 'Baja';

export type CondicionDevolucion =
  | 'Buen estado'
  | 'En reparación'
  | 'Dañado / Baja';

export type EstadoEntrega =
  | 'Activa'
  | 'Devuelta parcial'
  | 'Devuelta'
  | 'Anulada';

export type EstadoActaDevolucion =
  | 'Pendiente'
  | 'Generada'
  | 'Firmada';

export interface RegistroDevolucionParcialItem {
  numeroDevolucion: number;
  cantidad: number;
  condicion: CondicionDevolucion;
  fechaDevolucion: string;
}

export interface ItemInventarioEntrega {
  idInventario: string;
  nombre: string;
  categoria: CategoriaInventario;
  tipoProducto?: string;
  serial: string;
  placa?: string;
  cantidad: number;
  controlPorSerial?: boolean;
  devuelto?: boolean;
  cantidadDevuelta?: number;
  condicion?: CondicionDevolucion;
  fechaDevolucion?: string;
  /** Consecutivo de la devolución en la que se devolvió el artículo (1, 2, ...). */
  numeroDevolucion?: number;
  /** Detalle aditivo por operación cuando un artículo por cantidad se devuelve en varias tandas. */
  devoluciones?: RegistroDevolucionParcialItem[];
}

export interface PerifericoAsignado {
  categoria: CategoriaPeriferico;
  icono: string;
  /** Solo "Marca Modelo" (sin serie). */
  nombre: string;
  /** Serie individual (SerieDiadema, SerieMouse o SerieTeclado). Vacía para la Base. */
  serial: string;
  /** Registro antiguo con "(S/N: ...)" dentro de la columna del periférico. */
  legado?: boolean;
}

export interface EntregaEquipo {
  id: string;
  iniciales: string;
  avatarBgClass: string;
  avatarTextClass: string;
  responsable: string;
  contrasena: string;
  cedula: string;
  cargo: string;
  correo: string;
  celular: string;
  centroOperativo: string;
  centroCodigo: string;
  centroIcono: string;
  ubicacion: string;
  ubicacionCodigo: string;
  ubicacionIcono: string;
  equipoNombre: string;
  equipoIcono: 'laptop_windows' | 'laptop';
  placaActivo: string;
  serialEquipo: string;
  marcaModeloDetalle: string;
  marca: string;
  modelo: string;
  propietario: string;
  adquisicionIcono: string;
  procesador: string;
  memoriaRam: string;
  almacenamiento: string;
  perifericos: PerifericoAsignado[];
  fechaEntrega: string;
  observaciones: string;
  /** Estado de envío en SharePoint (Choice: Borrador, Pendiente, Enviado). */
  estadoEnvio?: string;
  /** Estado del flujo de firma del acta. */
  estadoFirma: EstadoFirma;
  /** Correo del colaborador que recibe y firma el acta. */
  correoColaborador: string;
  /** Ruta del PDF enviado dentro de la biblioteca Actas. */
  rutaPdf: string;
  /** Usuario que generó y envió el acta. */
  generadoPor: string;
  /** Fecha ISO del envío para firma. */
  fechaEnvioFirma: string;
  /** Fecha ISO en que se firmó el acta. */
  fechaFirma: string;
  /** Persona que firmó el acta. */
  firmadoPor: string;
  /** Comentario del rechazo o de la firma. */
  comentarioFirma: string;
  /** Nombre del combo entregado ("Marca Modelo"). Vacío si se entregaron periféricos individuales. */
  comboEntregado?: string;
  /** Serie individual de la caja del combo. */
  serieCaja?: string;
  /** Serie individual del teclado (periférico individual o integrado en combo). */
  serieTeclado?: string;
  /** Serie individual del mouse (periférico individual o integrado en combo). */
  serieMouse?: string;
  /** Indica si la entrega tiene un acta firmada o archivo adjunto en SharePoint. */
  tieneActaFirmada?: boolean;
  /** Ruta server-relative del acta firmada subida manualmente en la biblioteca Actas_Firmadas. */
  actaFirmadaRuta?: string;
  /** Lista de archivos adjuntos asociados a la entrega en SharePoint. */
  adjuntos?: {
    id?: string;
    nombreArchivo: string;
    url?: string;
  }[];
  /** Artículos de Inventario_Stock asociados a esta entrega (JSON en columna ItemsInventario). */
  itemsInventario?: ItemInventarioEntrega[];
  /** Estado general de la entrega respecto a devoluciones/anulaciones. */
  estadoEntrega?: EstadoEntrega;
  /** Fecha y hora de la última devolución o anulación. */
  fechaDevolucion?: string;
  /** Observaciones acumuladas de devolución o anulación. */
  observacionesDevolucion?: string;
  /** Usuario de la app que registró la devolución o anulación. */
  devueltoPor?: string;
  /** Estado del acta de devolución (Pendiente, Generada, Firmada). */
  actaDevolucionEstado?: EstadoActaDevolucion;
  /** Ruta o URL del acta de devolución firmada en SharePoint. */
  actaDevolucionUrl?: string;
  /** ID del colaborador en Microsoft Entra ID (vacío si se ingresó manualmente). */
  responsableEntraId?: string;
  /** UserPrincipalName del colaborador en Entra ID. */
  responsableUPN?: string;
  /** Departamento o área organizacional del colaborador. */
  departamento?: string;
  /** Sede / oficina física del colaborador (officeLocation en Entra ID). */
  sede?: string;
  /** Nombre completo del jefe directo. */
  jefeNombre?: string;
  /** Correo del jefe directo (columna interna en SharePoint: CorreoJefe; nombre visible: JefeCorreo). */
  correoJefe?: string;
}

export interface AsignacionCombo {
  /** Id del producto Combo en Inventario_Stock */
  productoId: string;
  /** Nombre "Marca Modelo" del producto Combo */
  nombre: string;
  /** Serie individual de la caja del combo */
  serieCaja: string;
  /** Serie individual del teclado dentro de la caja */
  serieTeclado: string;
  /** Serie individual del mouse dentro de la caja */
  serieMouse: string;
}

export interface PerifericoStock {
  id: string;
  nombre: string;
  subtitulo: string;
  categoriaKey: CategoriaPeriferico;
  categoriaEtiqueta: string;
  icono: string;
  serial: string;
  estado: EstadoPeriferico;
  responsableNombre?: string;
  responsableIniciales?: string;
  responsableCargo?: string;
  responsableAvatarBg?: string;
  ubicacionDetalle: string;
  ticketSoporte?: string;
  fallaDetalle?: string;
}

export interface PlantillaEntrega {
  id: string;
  nombre: string;
  descripcion: string;
  cargoSugerido: string;
  equipoNombre: string;
  marca: string;
  modelo: string;
  procesador: string;
  memoriaRam: string;
  almacenamiento: string;
  tipoAdquisicion: string;
}

export interface ToastMessage {
  id: number;
  title: string;
  description: string;
  icon?: string;
  actionLabel?: string;
  onAction?: () => void;
}
