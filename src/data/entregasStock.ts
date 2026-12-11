import { exigirPermiso, type Permiso } from '../auth/permisos';
import { claveComparacionTexto } from './marcas';
import {
  buscarProductoComboPorNombre,
  comprobarSerieDisponible,
  Descontar,
  Devolver,
  esSinSerie,
  normalizarSerie,
  type ProductoStock,
  type TipoProducto,
} from './stock';
import type { AsignacionCombo, CategoriaPeriferico, EntregaEquipo } from './types';

export type { AsignacionCombo } from './types';

export const NO_INCLUYE = 'No incluye';

export const CATEGORIAS: readonly CategoriaPeriferico[] = [
  'diadema',
  'mouse',
  'teclado',
  'dock',
];

/** La base NO lleva serie. */
export const CATEGORIAS_CON_SERIE: readonly CategoriaPeriferico[] = [
  'diadema',
  'mouse',
  'teclado',
];

export const TIPO_POR_CATEGORIA: Record<CategoriaPeriferico, TipoProducto> = {
  diadema: 'Diadema',
  mouse: 'Mouse',
  teclado: 'Teclado',
  dock: 'Base',
};

export const ETIQUETA_CATEGORIA: Record<CategoriaPeriferico | 'combo', string> = {
  diadema: 'Diadema',
  mouse: 'Mouse',
  teclado: 'Teclado',
  dock: 'Base',
  combo: 'Combo',
};

export const ETIQUETA_SERIE: Record<CategoriaPeriferico, string> = {
  diadema: 'Serie de la diadema',
  mouse: 'Serie del mouse',
  teclado: 'Serie del teclado',
  dock: '',
};

export interface AsignacionPeriferico {
  categoria: CategoriaPeriferico;
  /** Id del producto en Inventario_Stock; vacío si el producto actual ya no está en el catálogo. */
  productoId: string;
  /** Solo "Marca Modelo". */
  nombre: string;
  /** Serie normalizada, "sin serie" o vacía (Base). */
  serie: string;
}

export type AsignacionesEntrega = Partial<
  Record<CategoriaPeriferico, AsignacionPeriferico>
>;

export type TipoOperacionStock = 'descontar' | 'devolver' | 'actualizarSerie';

export interface OperacionStock {
  id: string;
  tipo: TipoOperacionStock;
  categoria: CategoriaPeriferico | 'combo';
  productoId: string;
  nombre: string;
  serie: string;
  /** Series adicionales para combos */
  serieTeclado?: string;
  serieMouse?: string;
  /** Solo para actualizarSerie. */
  serieAnterior?: string;
  serieTecladoAnterior?: string;
  serieMouseAnterior?: string;
  responsable: string;
  /** Referencia = PLACA. */
  referencia: string;
  nota?: string;
  /** Permiso que se vuelve a validar al ejecutar (también en los reintentos). */
  permiso: Permiso;
}

export interface PendienteOperacion {
  operacion: OperacionStock;
  error: string;
}

export interface ResultadoEjecucion {
  pendientes: PendienteOperacion[];
  avisos: string[];
}

let contadorOperaciones = 0;

function nuevaOperacion(
  datos: Omit<OperacionStock, 'id'>
): OperacionStock {
  contadorOperaciones += 1;
  return { ...datos, id: `op-${Date.now()}-${contadorOperaciones}` };
}

function claveNombre(nombre: string): string {
  return claveComparacionTexto(nombre);
}

export function buscarProductoPorNombre(
  productos: ProductoStock[],
  categoria: CategoriaPeriferico,
  nombre: string
): ProductoStock | undefined {
  const clave = claveNombre(nombre);
  if (!clave) return undefined;
  const tipo = TIPO_POR_CATEGORIA[categoria];
  return productos.find(
    (p) => p.tipoProducto === tipo && claveNombre(p.nombreProducto) === clave
  );
}

/** Valor para las columnas DIADEMA, MOUSE, TECLADO y BASE. */
export function valorColumnaPeriferico(
  asignacion: AsignacionPeriferico | undefined
): string {
  return asignacion ? asignacion.nombre : NO_INCLUYE;
}

/** Valor para SerieDiadema, SerieMouse y SerieTeclado (vacío si no aplica). */
export function valorColumnaSerie(
  asignacion: AsignacionPeriferico | undefined
): string {
  if (!asignacion || asignacion.categoria === 'dock') return '';
  return asignacion.serie;
}

/** Validación síncrona: series obligatorias (o "sin serie") y sin series repetidas en el mismo formulario. */
export function validarAsignaciones(
  asignaciones: AsignacionesEntrega,
  combo?: AsignacionCombo | null
): string[] {
  const errores: string[] = [];
  const vistas = new Map<string, string>();

  if (combo && (combo.nombre?.trim() || combo.productoId)) {
    const sCaja = normalizarSerie(combo.serieCaja || '');
    const sTeclado = normalizarSerie(combo.serieTeclado || '');
    const sMouse = normalizarSerie(combo.serieMouse || '');

    if (!sCaja) {
      errores.push('Ingrese la serie de la caja del combo o marque «Sin serie visible».');
    }
    if (!sTeclado) {
      errores.push('Ingrese la serie del teclado del combo o marque «Sin serie visible».');
    }
    if (!sMouse) {
      errores.push('Ingrese la serie del mouse del combo o marque «Sin serie visible».');
    }

    const seriesCombo = [
      { serie: sCaja, etiqueta: 'caja del combo' },
      { serie: sTeclado, etiqueta: 'teclado del combo' },
      { serie: sMouse, etiqueta: 'mouse del combo' },
    ];

    for (const item of seriesCombo) {
      if (!item.serie || esSinSerie(item.serie)) continue;
      const previa = vistas.get(item.serie);
      if (previa) {
        errores.push(
          `La serie ${item.serie} está repetida en ${previa} y ${item.etiqueta}.`
        );
      } else {
        vistas.set(item.serie, item.etiqueta);
      }
    }

    // Periféricos adicionales independientes del combo (diadema)
    const asigDiadema = asignaciones.diadema;
    if (asigDiadema) {
      const sDiadema = normalizarSerie(asigDiadema.serie);
      if (!sDiadema) {
        errores.push(
          `Ingrese la ${ETIQUETA_SERIE.diadema.toLowerCase()} o marque «Sin serie visible».`
        );
      } else if (!esSinSerie(sDiadema)) {
        const previa = vistas.get(sDiadema);
        if (previa) {
          errores.push(
            `La serie ${sDiadema} está repetida en ${previa} y diadema.`
          );
        } else {
          vistas.set(sDiadema, 'diadema');
        }
      }
    }
    return errores;
  }

  // Modo periféricos individuales
  for (const cat of CATEGORIAS_CON_SERIE) {
    const asig = asignaciones[cat];
    if (!asig) continue;
    const serie = normalizarSerie(asig.serie);
    if (!serie) {
      errores.push(
        `Ingrese la ${ETIQUETA_SERIE[cat].toLowerCase()} o marque «Sin serie visible».`
      );
      continue;
    }
    if (esSinSerie(serie)) continue;
    const otra = vistas.get(serie);
    if (otra) {
      errores.push(
        `La serie ${serie} está repetida en ${otra} y ${ETIQUETA_CATEGORIA[cat].toLowerCase()}.`
      );
    } else {
      vistas.set(serie, ETIQUETA_CATEGORIA[cat].toLowerCase());
    }
  }
  return errores;
}

function periferico(
  entrega: EntregaEquipo | undefined,
  categoria: CategoriaPeriferico
) {
  return entrega?.perifericos.find((p) => p.categoria === categoria);
}

/**
 * Antes de guardar: la serie no debe estar entregada a otra persona.
 * Consulta las entregas registradas en Relacion-Entregas.
 * Si la serie ya está asignada a otra persona, bloquea indicando a quién y cuándo.
 * No aplica a "sin serie" ni a series que no cambiaron respecto a la entrega que se edita.
 */
export async function verificarSeriesDisponibles(
  asignaciones: AsignacionesEntrega,
  entregaPrevia?: EntregaEquipo,
  combo?: AsignacionCombo | null
): Promise<void> {
  const bloqueos: string[] = [];

  const seriesPrevia = new Set<string>();
  if (entregaPrevia) {
    if (entregaPrevia.serieCaja) {
      seriesPrevia.add(normalizarSerie(entregaPrevia.serieCaja));
    }
    if (entregaPrevia.serieTeclado) {
      seriesPrevia.add(normalizarSerie(entregaPrevia.serieTeclado));
    }
    if (entregaPrevia.serieMouse) {
      seriesPrevia.add(normalizarSerie(entregaPrevia.serieMouse));
    }
    for (const p of entregaPrevia.perifericos) {
      if (p.serial) {
        seriesPrevia.add(normalizarSerie(p.serial));
      }
    }
  }

  const validarSerie = async (serie: string, etiqueta: string) => {
    const norm = normalizarSerie(serie);
    if (!norm || esSinSerie(norm)) return;
    if (seriesPrevia.has(norm)) return;

    try {
      await comprobarSerieDisponible(norm, etiqueta);
    } catch (err) {
      if (err instanceof Error) {
        bloqueos.push(err.message);
      }
    }
  };

  if (combo && (combo.nombre?.trim() || combo.productoId)) {
    await validarSerie(combo.serieCaja, 'caja del combo');
    await validarSerie(combo.serieTeclado, 'teclado del combo');
    await validarSerie(combo.serieMouse, 'mouse del combo');
    if (asignaciones.diadema?.serie) {
      await validarSerie(asignaciones.diadema.serie, 'diadema');
    }
  } else {
    for (const cat of CATEGORIAS_CON_SERIE) {
      const asig = asignaciones[cat];
      if (!asig?.serie) continue;
      await validarSerie(asig.serie, ETIQUETA_CATEGORIA[cat]);
    }
  }

  if (bloqueos.length > 0) {
    throw new Error(bloqueos.join(' '));
  }
}

export interface ContextoPlan {
  responsable: string;
  placa: string;
  permiso: Permiso;
}

export interface PlanOperaciones {
  operaciones: OperacionStock[];
  avisos: string[];
}

/**
 * Compara lo anterior con lo nuevo y planifica solo lo que cambió:
 * - si pasa de Combo a Individuales o al revés: devuelve lo anterior y descuenta lo nuevo;
 * - si solo cambia una serie: actualiza la entrega sin tocar stock;
 * - si cambia el producto Combo: devuelve 1 del anterior y descuenta 1 del nuevo;
 * - periféricos individuales: producto nuevo o cambiado descuenta, quitado devuelve, solo serie actualiza.
 */
export function planificarCambiosEdicion(
  previa: EntregaEquipo | undefined,
  nuevas: AsignacionesEntrega,
  productos: ProductoStock[],
  ctx: ContextoPlan,
  comboNuevo?: AsignacionCombo | null
): PlanOperaciones {
  const operaciones: OperacionStock[] = [];
  const avisos: string[] = [];
  const devoluciones: OperacionStock[] = [];
  const descuentos: OperacionStock[] = [];

  const previaEraCombo = Boolean(
    previa?.comboEntregado && previa.comboEntregado.trim()
  );
  const ahoraEsCombo = Boolean(
    comboNuevo && (comboNuevo.nombre?.trim() || comboNuevo.productoId)
  );

  // 1. Manejo de Combos vs Teclado/Mouse
  if (previaEraCombo && ahoraEsCombo && comboNuevo) {
    // Caso: Combo -> Combo
    const nombreAntes = previa!.comboEntregado!.trim();
    const nombreAhora = comboNuevo.nombre.trim();
    const mismoProducto = claveNombre(nombreAntes) === claveNombre(nombreAhora);

    const prevSerieCaja = normalizarSerie(previa!.serieCaja || '');
    const prevSerieTeclado = normalizarSerie(previa!.serieTeclado || '');
    const prevSerieMouse = normalizarSerie(previa!.serieMouse || '');

    const newSerieCaja = normalizarSerie(comboNuevo.serieCaja || '');
    const newSerieTeclado = normalizarSerie(comboNuevo.serieTeclado || '');
    const newSerieMouse = normalizarSerie(comboNuevo.serieMouse || '');

    if (mismoProducto) {
      const cambioSerie =
        prevSerieCaja !== newSerieCaja ||
        prevSerieTeclado !== newSerieTeclado ||
        prevSerieMouse !== newSerieMouse;

      if (cambioSerie) {
        operaciones.push(
          nuevaOperacion({
            tipo: 'actualizarSerie',
            categoria: 'combo',
            productoId: comboNuevo.productoId,
            nombre: comboNuevo.nombre,
            serie: newSerieCaja,
            serieTeclado: newSerieTeclado,
            serieMouse: newSerieMouse,
            serieAnterior: prevSerieCaja,
            serieTecladoAnterior: prevSerieTeclado,
            serieMouseAnterior: prevSerieMouse,
            responsable: previa?.responsable ?? ctx.responsable,
            referencia: previa?.placaActivo ?? ctx.placa,
            permiso: ctx.permiso,
          })
        );
      }
    } else {
      // Cambió el producto Combo: devuelve 1 del anterior y descuenta 1 del nuevo
      const comboAnt = buscarProductoComboPorNombre(productos, nombreAntes);
      if (comboAnt) {
        devoluciones.push(
          nuevaOperacion({
            tipo: 'devolver',
            categoria: 'combo',
            productoId: comboAnt.id,
            nombre: comboAnt.nombreProducto,
            serie: prevSerieCaja,
            serieTeclado: prevSerieTeclado,
            serieMouse: prevSerieMouse,
            responsable: previa?.responsable ?? ctx.responsable,
            referencia: previa?.placaActivo ?? ctx.placa,
            nota: 'Devolución al stock por cambio de combo en la entrega',
            permiso: ctx.permiso,
          })
        );
      } else {
        avisos.push(
          `Combo: no se encontró «${nombreAntes}» en el stock; no se devolvió 1 caja. Regístrela manualmente.`
        );
      }

      if (comboNuevo.productoId) {
        descuentos.push(
          nuevaOperacion({
            tipo: 'descontar',
            categoria: 'combo',
            productoId: comboNuevo.productoId,
            nombre: comboNuevo.nombre,
            serie: newSerieCaja,
            serieTeclado: newSerieTeclado,
            serieMouse: newSerieMouse,
            responsable: ctx.responsable,
            referencia: ctx.placa,
            permiso: ctx.permiso,
          })
        );
      }
    }
  } else if (!previaEraCombo && ahoraEsCombo && comboNuevo) {
    // Caso: Individual -> Combo (devuelve teclado y mouse anteriores, descuenta combo nuevo)
    for (const cat of ['teclado', 'mouse'] as const) {
      const antes = periferico(previa, cat);
      if (antes && !antes.legado) {
        const prodAnt = buscarProductoPorNombre(productos, cat, antes.nombre);
        if (prodAnt) {
          devoluciones.push(
            nuevaOperacion({
              tipo: 'devolver',
              categoria: cat,
              productoId: prodAnt.id,
              nombre: prodAnt.nombreProducto,
              serie: normalizarSerie(antes.serial),
              responsable: previa?.responsable ?? ctx.responsable,
              referencia: previa?.placaActivo ?? ctx.placa,
              nota: 'Devolución al stock al cambiar periféricos por combo',
              permiso: ctx.permiso,
            })
          );
        } else {
          avisos.push(
            `${ETIQUETA_CATEGORIA[cat]}: no se encontró «${antes.nombre}» en el stock; no se devolvió 1 unidad.`
          );
        }
      }
    }

    if (comboNuevo.productoId) {
      descuentos.push(
        nuevaOperacion({
          tipo: 'descontar',
          categoria: 'combo',
          productoId: comboNuevo.productoId,
          nombre: comboNuevo.nombre,
          serie: normalizarSerie(comboNuevo.serieCaja || ''),
          serieTeclado: normalizarSerie(comboNuevo.serieTeclado || ''),
          serieMouse: normalizarSerie(comboNuevo.serieMouse || ''),
          responsable: ctx.responsable,
          referencia: ctx.placa,
          permiso: ctx.permiso,
        })
      );
    }
  } else if (previaEraCombo && !ahoraEsCombo) {
    // Caso: Combo -> Individual (devuelve combo anterior, descuenta periféricos nuevos)
    const nombreAntes = previa!.comboEntregado!.trim();
    const comboAnt = buscarProductoComboPorNombre(productos, nombreAntes);
    if (comboAnt) {
      devoluciones.push(
        nuevaOperacion({
          tipo: 'devolver',
          categoria: 'combo',
          productoId: comboAnt.id,
          nombre: comboAnt.nombreProducto,
          serie: normalizarSerie(previa!.serieCaja || ''),
          serieTeclado: normalizarSerie(previa!.serieTeclado || ''),
          serieMouse: normalizarSerie(previa!.serieMouse || ''),
          responsable: previa?.responsable ?? ctx.responsable,
          referencia: previa?.placaActivo ?? ctx.placa,
          nota: 'Devolución al stock de combo al pasar a periféricos individuales',
          permiso: ctx.permiso,
        })
      );
    } else {
      avisos.push(
        `Combo: no se encontró «${nombreAntes}» en el stock; no se devolvió 1 caja. Regístrela manualmente.`
      );
    }

    for (const cat of ['teclado', 'mouse'] as const) {
      const ahora = nuevas[cat];
      if (ahora && ahora.productoId) {
        descuentos.push(
          nuevaOperacion({
            tipo: 'descontar',
            categoria: cat,
            productoId: ahora.productoId,
            nombre: ahora.nombre,
            serie: normalizarSerie(ahora.serie),
            responsable: ctx.responsable,
            referencia: ctx.placa,
            permiso: ctx.permiso,
          })
        );
      }
    }
  } else if (!previaEraCombo && !ahoraEsCombo) {
    // Caso: Individual -> Individual para teclado y mouse
    for (const cat of ['teclado', 'mouse'] as const) {
      const antes = periferico(previa, cat);
      const ahora = nuevas[cat];
      const etiqueta = ETIQUETA_CATEGORIA[cat];

      const serieAntes = antes ? normalizarSerie(antes.serial) : '';
      const serieAhora = ahora ? normalizarSerie(ahora.serie) : '';
      const mismoProducto =
        antes && ahora && claveNombre(antes.nombre) === claveNombre(ahora.nombre);

      if (mismoProducto) {
        const cambioSerie = serieAntes !== serieAhora && !antes.legado;
        if (cambioSerie && ahora) {
          operaciones.push(
            nuevaOperacion({
              tipo: 'actualizarSerie',
              categoria: cat,
              productoId: ahora.productoId,
              nombre: ahora.nombre,
              serie: serieAhora,
              serieAnterior: serieAntes,
              responsable: previa?.responsable ?? ctx.responsable,
              referencia: previa?.placaActivo ?? ctx.placa,
              permiso: ctx.permiso,
            })
          );
        }
        continue;
      }

      if (antes && !antes.legado) {
        const productoAnterior = buscarProductoPorNombre(productos, cat, antes.nombre);
        if (productoAnterior) {
          devoluciones.push(
            nuevaOperacion({
              tipo: 'devolver',
              categoria: cat,
              productoId: productoAnterior.id,
              nombre: productoAnterior.nombreProducto,
              serie: serieAntes,
              responsable: previa?.responsable ?? ctx.responsable,
              referencia: previa?.placaActivo ?? ctx.placa,
              nota: 'Devolución al stock por cambio en la entrega',
              permiso: ctx.permiso,
            })
          );
        } else {
          avisos.push(
            `${etiqueta}: no se encontró «${antes.nombre}» en el stock; no se devolvió 1 unidad. Regístrela manualmente.`
          );
        }
      }

      if (ahora && ahora.productoId) {
        descuentos.push(
          nuevaOperacion({
            tipo: 'descontar',
            categoria: cat,
            productoId: ahora.productoId,
            nombre: ahora.nombre,
            serie: serieAhora,
            responsable: ctx.responsable,
            referencia: ctx.placa,
            permiso: ctx.permiso,
          })
        );
      }
    }
  }

  // 2. Manejo de diadema y base (siempre individuales en todos los casos)
  for (const cat of ['diadema', 'dock'] as const) {
    const antes = periferico(previa, cat);
    const ahora = nuevas[cat];
    const etiqueta = ETIQUETA_CATEGORIA[cat];

    const serieAntes = antes ? normalizarSerie(antes.serial) : '';
    const serieAhora = ahora ? normalizarSerie(ahora.serie) : '';
    const mismoProducto =
      antes && ahora && claveNombre(antes.nombre) === claveNombre(ahora.nombre);

    if (mismoProducto) {
      const cambioSerie =
        cat !== 'dock' && serieAntes !== serieAhora && !antes.legado;
      if (cambioSerie && ahora) {
        operaciones.push(
          nuevaOperacion({
            tipo: 'actualizarSerie',
            categoria: cat,
            productoId: ahora.productoId,
            nombre: ahora.nombre,
            serie: serieAhora,
            serieAnterior: serieAntes,
            responsable: previa?.responsable ?? ctx.responsable,
            referencia: previa?.placaActivo ?? ctx.placa,
            permiso: ctx.permiso,
          })
        );
      }
      continue;
    }

    if (antes && !antes.legado) {
      const productoAnterior = buscarProductoPorNombre(productos, cat, antes.nombre);
      if (productoAnterior) {
        devoluciones.push(
          nuevaOperacion({
            tipo: 'devolver',
            categoria: cat,
            productoId: productoAnterior.id,
            nombre: productoAnterior.nombreProducto,
            serie: cat === 'dock' ? '' : serieAntes,
            responsable: previa?.responsable ?? ctx.responsable,
            referencia: previa?.placaActivo ?? ctx.placa,
            nota: 'Devolución al stock por cambio en la entrega',
            permiso: ctx.permiso,
          })
        );
      } else {
        avisos.push(
          `${etiqueta}: no se encontró «${antes.nombre}» en el stock; no se devolvió 1 unidad. Regístrela manualmente.`
        );
      }
    }

    if (ahora && ahora.productoId) {
      descuentos.push(
        nuevaOperacion({
          tipo: 'descontar',
          categoria: cat,
          productoId: ahora.productoId,
          nombre: ahora.nombre,
          serie: cat === 'dock' ? '' : serieAhora,
          responsable: ctx.responsable,
          referencia: ctx.placa,
          permiso: ctx.permiso,
        })
      );
    }
  }

  return { operaciones: [...devoluciones, ...descuentos, ...operaciones], avisos };
}

/** Devoluciones al eliminar una entrega (con la misma serie). Suma 1 caja si es combo con las 3 series. */
export function planificarDevolucionesEliminacion(
  entrega: EntregaEquipo,
  productos: ProductoStock[],
  permiso: Permiso
): PlanOperaciones {
  const operaciones: OperacionStock[] = [];
  const avisos: string[] = [];

  const esCombo = Boolean(
    entrega.comboEntregado && entrega.comboEntregado.trim()
  );

  if (esCombo) {
    const nombreCombo = entrega.comboEntregado!.trim();
    const productoCombo = buscarProductoComboPorNombre(productos, nombreCombo);
    if (productoCombo) {
      operaciones.push(
        nuevaOperacion({
          tipo: 'devolver',
          categoria: 'combo',
          productoId: productoCombo.id,
          nombre: productoCombo.nombreProducto,
          serie: normalizarSerie(entrega.serieCaja || ''),
          serieTeclado: normalizarSerie(entrega.serieTeclado || ''),
          serieMouse: normalizarSerie(entrega.serieMouse || ''),
          responsable: entrega.responsable,
          referencia: entrega.placaActivo,
          nota: 'Devolución al stock por eliminación de la entrega (combo)',
          permiso,
        })
      );
    } else {
      avisos.push(
        `Combo «${nombreCombo}»: no se encontró en el stock; no se devolvió 1 caja. Regístrela manualmente.`
      );
    }
  }

  for (const p of entrega.perifericos) {
    // Si era combo, teclado y mouse eran parte de la caja ya devuelta
    if (esCombo && (p.categoria === 'teclado' || p.categoria === 'mouse')) {
      continue;
    }
    if (p.legado) {
      avisos.push(
        `${ETIQUETA_CATEGORIA[p.categoria]} «${p.nombre}»: es un registro antiguo que nunca se descontó del stock; no se devolvió.`
      );
      continue;
    }
    const producto = buscarProductoPorNombre(productos, p.categoria, p.nombre);
    if (!producto) {
      avisos.push(
        `${ETIQUETA_CATEGORIA[p.categoria]} «${p.nombre}»: no se encontró en el stock; no se devolvió 1 unidad. Regístrela manualmente.`
      );
      continue;
    }
    operaciones.push(
      nuevaOperacion({
        tipo: 'devolver',
        categoria: p.categoria,
        productoId: producto.id,
        nombre: producto.nombreProducto,
        serie: p.categoria === 'dock' ? '' : normalizarSerie(p.serial),
        responsable: entrega.responsable,
        referencia: entrega.placaActivo,
        nota: 'Devolución al stock por eliminación de la entrega',
        permiso,
      })
    );
  }
  return { operaciones, avisos };
}

export function describirOperacion(op: OperacionStock): string {
  if (op.categoria === 'combo') {
    const seriesTexto = [
      op.serie ? `caja: ${op.serie}` : '',
      op.serieTeclado ? `teclado: ${op.serieTeclado}` : '',
      op.serieMouse ? `mouse: ${op.serieMouse}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const detalle = seriesTexto ? ` (${seriesTexto})` : '';
    switch (op.tipo) {
      case 'descontar':
        return `Descuento de 1 combo «${op.nombre}»${detalle}`;
      case 'devolver':
        return `Devolución de 1 combo «${op.nombre}»${detalle}`;
      default:
        return `Actualización de series del combo «${op.nombre}»${detalle}`;
    }
  }

  const etiqueta = ETIQUETA_CATEGORIA[op.categoria];
  const serie = op.serie ? ` (serie ${op.serie})` : '';
  switch (op.tipo) {
    case 'descontar':
      return `Descuento de 1 ${etiqueta.toLowerCase()} «${op.nombre}»${serie}`;
    case 'devolver':
      return `Devolución de 1 ${etiqueta.toLowerCase()} «${op.nombre}»${serie}`;
    default:
      return `Actualización de la serie de ${etiqueta.toLowerCase()} «${op.nombre}» a ${op.serie}`;
  }
}

export function etiquetaReintento(op: OperacionStock): string {
  if (op.tipo === 'descontar') return 'Reintentar descuento';
  if (op.tipo === 'devolver') return 'Reintentar devolución';
  return 'Reintentar actualización de serie';
}

async function ejecutarOperacion(op: OperacionStock): Promise<void> {
  exigirPermiso(op.permiso);

  if (op.tipo === 'descontar') {
    await Descontar(op.productoId, 1);
    return;
  }
  if (op.tipo === 'devolver') {
    await Devolver(op.productoId, 1);
    return;
  }

  // actualizarSerie: las series se guardan directamente en Relacion_Entregas; no requiere acción sobre stock
}

function mensajeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Error desconocido.';
}

/**
 * Ejecuta las operaciones de una en una. Las que fallan quedan como pendientes (se pueden
 * reintentar individualmente, sin repetir las que ya se hicieron).
 */
export async function ejecutarOperaciones(
  operaciones: OperacionStock[]
): Promise<ResultadoEjecucion> {
  const pendientes: PendienteOperacion[] = [];
  const avisos: string[] = [];
  for (const op of operaciones) {
    try {
      await ejecutarOperacion(op);
    } catch (error) {
      pendientes.push({
        operacion: op,
        error: `${describirOperacion(op)} falló: ${mensajeError(error)}`,
      });
    }
  }
  return { pendientes, avisos };
}

/** Resultado de guardar una entrega: cuántas operaciones de stock quedaron por revisar. */
export interface ResultadoGuardado {
  entrega: EntregaEquipo;
  pendientes: number;
  avisos: number;
}
