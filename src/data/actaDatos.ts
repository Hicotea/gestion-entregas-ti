import { exigirPermiso } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import {
  construirFilasPerifericos,
  type ActaPdfData,
  type ItemCasilla,
} from './actaPdf';
import {
  CARGO_RESPONSABLE_TIC_DEFECTO,
  DECLARACION_ACTA,
  OTROS_ACCESORIOS_DEFECTO,
  SOFTWARE_CONFIGURACION_DEFECTO,
  type IdAccesorioActa,
  type IdSoftwareActa,
} from './plantillaActa';
import type { EntregaEquipo } from './types';

export type { ActaPdfData };
export type DatosImpresosActa = ActaPdfData;

export interface EstadoSoftwareDialogo {
  marcado: boolean;
  detalle: string;
}

export interface DatosMonitorDialogo {
  marca: string;
  numeroActivo: string;
  tamano: string;
  serie: string;
  placaTic: string;
}

export interface DatosDialogoActa {
  entregaResponsableTic: string;
  cargoResponsableTic: string;
  areaDependencia: string;
  tamanoPantallaEquipo: string;
  otrosAccesorios: Record<IdAccesorioActa, boolean>;
  monitor: DatosMonitorDialogo;
  software: Record<IdSoftwareActa, EstadoSoftwareDialogo>;
}

const PREFIJO_STORAGE_ACTA = 'contoso.acta.dialogo.';

function limpiarValor(valor: unknown): string {
  if (valor === undefined || valor === null) return '';
  const s = String(valor).trim();
  const lower = s.toLowerCase();
  if (lower === 'undefined' || lower === 'null') return '';
  return s;
}

/** Formatea una fecha a dd/MM/yyyy. Si está vacía devuelve ''. */
export function formatearFechaActa(valor: string | undefined | null): string {
  const limpio = limpiarValor(valor);
  if (!limpio) return '';

  const isoMatch = limpio.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  const slashMatch = limpio.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const dd = slashMatch[1].padStart(2, '0');
    const mm = slashMatch[2].padStart(2, '0');
    const yyyy = slashMatch[3];
    return `${dd}/${mm}/${yyyy}`;
  }

  const fecha = new Date(limpio);
  if (!Number.isNaN(fecha.getTime())) {
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = String(fecha.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }

  return limpio;
}

/** Formatea una fecha/hora de generación a dd/MM/yyyy HH:mm (hora local). */
export function formatearFechaHoraGeneracion(fecha: Date = new Date()): string {
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = String(fecha.getFullYear());
  const hh = String(fecha.getHours()).padStart(2, '0');
  const min = String(fecha.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

/** Crea los valores iniciales por defecto del diálogo "Datos del acta". */
export function crearDatosDialogoPorDefecto(
  nombreUsuarioSesion?: string
): DatosDialogoActa {
  const sesion = leerSesion();
  const entregaPorDefecto =
    limpiarValor(nombreUsuarioSesion) ||
    limpiarValor(sesion?.nombre) ||
    limpiarValor(sesion?.usuario);

  const otrosAccesorios = {} as Record<IdAccesorioActa, boolean>;
  for (const acc of OTROS_ACCESORIOS_DEFECTO) {
    otrosAccesorios[acc.id] = acc.marcadoPorDefecto;
  }

  const software = {} as Record<IdSoftwareActa, EstadoSoftwareDialogo>;
  for (const sw of SOFTWARE_CONFIGURACION_DEFECTO) {
    software[sw.id] = {
      marcado: sw.marcadoPorDefecto,
      detalle: sw.detallePorDefecto,
    };
  }

  return {
    entregaResponsableTic: entregaPorDefecto,
    cargoResponsableTic: CARGO_RESPONSABLE_TIC_DEFECTO,
    areaDependencia: '',
    tamanoPantallaEquipo: '',
    otrosAccesorios,
    monitor: {
      marca: '',
      numeroActivo: '',
      tamano: '',
      serie: '',
      placaTic: '',
    },
    software,
  };
}

/** Lee de sessionStorage los datos del diálogo recordados para una entrega específica. */
export function leerDatosDialogoGuardados(
  entregaId: string,
  nombreUsuarioSesion?: string
): DatosDialogoActa {
  const base = crearDatosDialogoPorDefecto(nombreUsuarioSesion);
  const idLimpio = limpiarValor(entregaId);
  if (!idLimpio) return base;

  try {
    const crudo = sessionStorage.getItem(`${PREFIJO_STORAGE_ACTA}${idLimpio}`);
    if (!crudo) return base;
    const parsed = JSON.parse(crudo) as Partial<DatosDialogoActa>;
    if (!parsed || typeof parsed !== 'object') return base;

    const otrosAccesorios = { ...base.otrosAccesorios };
    if (parsed.otrosAccesorios && typeof parsed.otrosAccesorios === 'object') {
      for (const acc of OTROS_ACCESORIOS_DEFECTO) {
        const val = parsed.otrosAccesorios[acc.id];
        if (typeof val === 'boolean') {
          otrosAccesorios[acc.id] = val;
        }
      }
    }

    const software = { ...base.software };
    if (parsed.software && typeof parsed.software === 'object') {
      for (const sw of SOFTWARE_CONFIGURACION_DEFECTO) {
        const item = parsed.software[sw.id];
        if (item && typeof item === 'object') {
          software[sw.id] = {
            marcado:
              typeof item.marcado === 'boolean'
                ? item.marcado
                : sw.marcadoPorDefecto,
            detalle:
              typeof item.detalle === 'string'
                ? item.detalle
                : sw.detallePorDefecto,
          };
        }
      }
    }

    const monitor: DatosMonitorDialogo = {
      marca: typeof parsed.monitor?.marca === 'string' ? parsed.monitor.marca : '',
      numeroActivo:
        typeof parsed.monitor?.numeroActivo === 'string'
          ? parsed.monitor.numeroActivo
          : '',
      tamano: typeof parsed.monitor?.tamano === 'string' ? parsed.monitor.tamano : '',
      serie: typeof parsed.monitor?.serie === 'string' ? parsed.monitor.serie : '',
      placaTic:
        typeof parsed.monitor?.placaTic === 'string'
          ? parsed.monitor.placaTic
          : '',
    };

    return {
      entregaResponsableTic:
        typeof parsed.entregaResponsableTic === 'string'
          ? parsed.entregaResponsableTic
          : base.entregaResponsableTic,
      cargoResponsableTic:
        typeof parsed.cargoResponsableTic === 'string'
          ? parsed.cargoResponsableTic
          : base.cargoResponsableTic,
      areaDependencia:
        typeof parsed.areaDependencia === 'string'
          ? parsed.areaDependencia
          : '',
      tamanoPantallaEquipo:
        typeof parsed.tamanoPantallaEquipo === 'string'
          ? parsed.tamanoPantallaEquipo
          : '',
      otrosAccesorios,
      monitor,
      software,
    };
  } catch {
    return base;
  }
}

/** Guarda en sessionStorage la última elección del usuario para esa misma entrega. */
export function guardarDatosDialogoEnSesion(
  entregaId: string,
  datos: DatosDialogoActa
): void {
  const idLimpio = limpiarValor(entregaId);
  if (!idLimpio) return;
  try {
    sessionStorage.setItem(
      `${PREFIJO_STORAGE_ACTA}${idLimpio}`,
      JSON.stringify(datos)
    );
  } catch {
    // Si sessionStorage no está disponible, continúa sin bloquear.
  }
}

/**
 * Construye el objeto `ActaPdfData` a partir de la entrega y los datos del diálogo.
 * NUNCA incluye contraseña ni clave.
 * Mapea los nombres internos de Relacion_EntregasModel.
 */
export function construirDatosActa(
  entrega: EntregaEquipo,
  dialogo: DatosDialogoActa,
  fechaGeneracion: Date = new Date()
): ActaPdfData {
  exigirPermiso('generarActa');
  const sesion = leerSesion();

  // Acceso con compatibilidad hacia propiedades tipadas de EntregaEquipo y campos de Relacion_EntregasModel
  const crudo = entrega as unknown as Record<string, unknown>;

  const responsable =
    limpiarValor(entrega.responsable) || limpiarValor(crudo.RESPONSABLE);
  const cedula = limpiarValor(entrega.cedula) || limpiarValor(crudo.CC);
  const cargo = limpiarValor(entrega.cargo) || limpiarValor(crudo.CARGO);
  const correo = limpiarValor(entrega.correo) || limpiarValor(crudo.CORREO);
  const telefono = limpiarValor(entrega.celular) || limpiarValor(crudo.CONTACTO);
  const centroOperativo =
    limpiarValor(entrega.centroOperativo) ||
    limpiarValor(crudo.CENTRO_OPERATIVO);
  const ubicacion =
    limpiarValor(entrega.ubicacion) || limpiarValor(crudo.UBICACION);
  const propietario =
    limpiarValor(entrega.propietario) || limpiarValor(crudo.PROPIETARIO);

  const placa =
    limpiarValor(entrega.placaActivo) || limpiarValor(crudo.PLACA);
  const nombreEquipo =
    limpiarValor(entrega.equipoNombre) ||
    limpiarValor(crudo.NOMBREEQUIPO) ||
    limpiarValor(crudo.NOMBRE_EQUIPO);
  const serie =
    limpiarValor(entrega.serialEquipo) || limpiarValor(crudo.SERIAL);
  const marca = limpiarValor(entrega.marca) || limpiarValor(crudo.MARCA);
  const referencia =
    limpiarValor(entrega.modelo) || limpiarValor(crudo.MODELO);
  const procesador =
    limpiarValor(entrega.procesador) || limpiarValor(crudo.PROCESADOR);
  const disco =
    limpiarValor(entrega.almacenamiento) || limpiarValor(crudo.ALMACENAMIENTO);
  const ram = limpiarValor(entrega.memoriaRam) || limpiarValor(crudo.RAM);
  const fechaEntrega = formatearFechaActa(
    entrega.fechaEntrega || (typeof crudo.FECHA_ENTREGA === 'string' ? crudo.FECHA_ENTREGA : '')
  );

  const area = limpiarValor(dialogo.areaDependencia);
  const tamanoPantalla = limpiarValor(dialogo.tamanoPantallaEquipo);

  // Periféricos
  const diademaItem = entrega.perifericos?.find((p) => p.categoria === 'diadema');
  const mouseItem = entrega.perifericos?.find((p) => p.categoria === 'mouse');
  const tecladoItem = entrega.perifericos?.find((p) => p.categoria === 'teclado');
  const baseItem = entrega.perifericos?.find((p) => p.categoria === 'dock');

  const diadema =
    (typeof crudo.DIADEMA === 'string' && crudo.DIADEMA)
      ? crudo.DIADEMA
      : (diademaItem?.nombre ?? '');
  const mouse =
    (typeof crudo.MOUSE === 'string' && crudo.MOUSE)
      ? crudo.MOUSE
      : (mouseItem?.nombre ?? '');
  const teclado =
    (typeof crudo.TECLADO === 'string' && crudo.TECLADO)
      ? crudo.TECLADO
      : (tecladoItem?.nombre ?? '');
  const base =
    (typeof crudo.BASE === 'string' && crudo.BASE)
      ? crudo.BASE
      : (baseItem?.nombre ?? '');
  const serieDiadema =
    (typeof crudo.SerieDiadema === 'string' && crudo.SerieDiadema)
      ? crudo.SerieDiadema
      : (diademaItem?.serial ?? '');
  const serieMouse =
    (typeof crudo.SerieMouse === 'string' && crudo.SerieMouse)
      ? crudo.SerieMouse
      : (entrega.serieMouse || mouseItem?.serial || '');
  const serieTeclado =
    (typeof crudo.SerieTeclado === 'string' && crudo.SerieTeclado)
      ? crudo.SerieTeclado
      : (entrega.serieTeclado || tecladoItem?.serial || '');
  const comboEntregado =
    (typeof crudo.ComboEntregado === 'string' && crudo.ComboEntregado)
      ? crudo.ComboEntregado
      : (entrega.comboEntregado ?? '');
  const serieCaja =
    (typeof crudo.SerieCaja === 'string' && crudo.SerieCaja)
      ? crudo.SerieCaja
      : (typeof crudo.SerieCaja_ === 'string' && crudo.SerieCaja_)
      ? crudo.SerieCaja_
      : (entrega.serieCaja ?? '');

  const perifericos = construirFilasPerifericos({
    diadema,
    mouse,
    teclado,
    base,
    serieDiadema,
    serieMouse,
    serieTeclado,
    comboEntregado,
    serieCaja,
  });

  // Accesorios
  const accesorios: ItemCasilla[] = OTROS_ACCESORIOS_DEFECTO.map((acc) => ({
    nombre: acc.etiqueta,
    marcado: Boolean(dialogo.otrosAccesorios?.[acc.id]),
    detalle: '',
  }));

  // Software
  const software: ItemCasilla[] = SOFTWARE_CONFIGURACION_DEFECTO.map((sw) => {
    const estado = dialogo.software?.[sw.id];
    return {
      nombre: sw.etiqueta,
      marcado: Boolean(estado?.marcado),
      detalle: limpiarValor(estado?.detalle),
    };
  });

  // Monitor
  const monitor = {
    marca: limpiarValor(dialogo.monitor?.marca),
    activo: limpiarValor(dialogo.monitor?.numeroActivo),
    tamano: limpiarValor(dialogo.monitor?.tamano),
    serie: limpiarValor(dialogo.monitor?.serie),
    placa: limpiarValor(dialogo.monitor?.placaTic),
  };

  const observaciones =
    limpiarValor(entrega.observaciones) ||
    limpiarValor(crudo.OBSERVACIONES);

  const declaracion = DECLARACION_ACTA;

  const responsableTic = {
    nombre: limpiarValor(dialogo.entregaResponsableTic),
    cargo:
      limpiarValor(dialogo.cargoResponsableTic) || CARGO_RESPONSABLE_TIC_DEFECTO,
  };

  const recibe = {
    nombre: responsable,
    cedula,
  };

  const revision = 1;
  const identificador = placa || limpiarValor(entrega.id) || 'SINCODIGO';
  const codigo = `ACTA-${identificador}-R${revision}`;
  const generadaPor =
    limpiarValor(sesion?.usuario) || limpiarValor(sesion?.nombre) || 'usuario';
  const generadaEn = formatearFechaHoraGeneracion(fechaGeneracion);

  return {
    codigo,
    revision,
    fechaEntrega,
    generadaPor,
    generadaEn,
    usuario: {
      nombres: responsable,
      cedula,
      cargo,
      area,
      centroOperativo,
      ubicacion,
      correo,
      telefono,
      propietario,
    },
    equipo: {
      placa,
      nombreEquipo,
      serie,
      marca,
      referencia,
      procesador,
      disco,
      ram,
      tamanoPantalla,
    },
    perifericos,
    accesorios,
    monitor,
    software,
    observaciones,
    declaracion,
    responsableTic,
    recibe,
  };
}
