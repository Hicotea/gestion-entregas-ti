import { useCallback, useEffect, useState } from 'react';
import { SharePointService } from '../generated/services/SharePointService';
import { SHAREPOINT_SITE_URL } from '../services/instaladoresService';
import {
  CENTROS_OPERATIVOS,
  UBICACIONES_FISICAS,
  MODELOS_EQUIPO,
  PROCESADORES_EQUIPO,
} from './formOptions';
import { claveComparacionTexto, normalizarEspacios } from './marcas';

interface EstadoCatalogoPersistido {
  agregados: string[];
  eliminados: string[];
}

interface ItemSharePointCatalogo {
  id?: number;
  titulo: string;
}

interface ConfiguracionCatalogo {
  nombreEtiqueta: string;
  storageKey: string;
  semillas: string[];
  nombresListaSharePoint: string[];
  /** Si la lista existe en SharePoint, exige que las escrituras/borrados se confirmen en SharePoint. */
  requerirEscrituraSharePointSiExiste?: boolean;
}

function leerIdItemSharePoint(rawId: unknown): number | undefined {
  if (typeof rawId === 'number' && Number.isFinite(rawId)) return rawId;
  if (typeof rawId === 'string' && /^\d+$/.test(rawId)) return Number(rawId);
  return undefined;
}

function ordenarAlfabeticamente(lista: string[]): string[] {
  return [...lista].sort((a, b) =>
    a.localeCompare(b, 'es', { sensitivity: 'base' })
  );
}

function leerTextoCampo(campo: unknown): string {
  if (typeof campo === 'string') return normalizarEspacios(campo);
  if (typeof campo === 'number' && Number.isFinite(campo)) return String(campo);
  if (typeof campo === 'object' && campo !== null && 'Value' in campo) {
    const val = (campo as { Value?: unknown }).Value;
    if (typeof val === 'string') return normalizarEspacios(val);
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return '';
}

function leerEstadoLocal(storageKey: string): EstadoCatalogoPersistido {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { agregados: [], eliminados: [] };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { agregados: [], eliminados: [] };
    const parsed = JSON.parse(raw) as Partial<EstadoCatalogoPersistido>;
    const agregados = Array.isArray(parsed.agregados)
      ? parsed.agregados
          .filter((x): x is string => typeof x === 'string')
          .map(normalizarEspacios)
          .filter(Boolean)
      : [];
    const eliminados = Array.isArray(parsed.eliminados)
      ? parsed.eliminados
          .filter((x): x is string => typeof x === 'string')
          .map(claveComparacionTexto)
          .filter(Boolean)
      : [];
    return { agregados, eliminados };
  } catch {
    return { agregados: [], eliminados: [] };
  }
}

function guardarEstadoLocal(
  storageKey: string,
  estado: EstadoCatalogoPersistido
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(estado));
  } catch {
    // Ignorar errores de cuota de almacenamiento local
  }
}

let promesaTablasSitio: Promise<
  Array<{ Name?: string; DisplayName?: string }>
> | null = null;

async function obtenerTablasSitioSharePoint(): Promise<
  Array<{ Name?: string; DisplayName?: string }>
> {
  if (!promesaTablasSitio) {
    promesaTablasSitio = SharePointService.GetTables(SHAREPOINT_SITE_URL)
      .then((res) => {
        if (
          res.success &&
          Array.isArray(res.data?.value) &&
          res.data.value.length > 0
        ) {
          return res.data.value;
        }
        promesaTablasSitio = null;
        return [];
      })
      .catch(() => {
        promesaTablasSitio = null;
        return [];
      });
  }
  return promesaTablasSitio;
}

function crearGestorCatalogo(config: ConfiguracionCatalogo) {
  const estadoInicial = leerEstadoLocal(config.storageKey);
  let agregadosLocales: string[] = estadoInicial.agregados;
  const clavesEliminadas = new Set<string>(estadoInicial.eliminados);
  let itemsSharePoint = new Map<string, ItemSharePointCatalogo>();
  let itemsRegistros: string[] = [];
  let catalogoMemoria: string[] = [];
  let tablaSharePointResuelta: string | null | undefined = undefined;
  let cargaInicialHecha = false;
  let promesaCarga: Promise<string[]> | null = null;

  const suscriptores = new Set<() => void>();

  function persistirLocal(): void {
    guardarEstadoLocal(config.storageKey, {
      agregados: agregadosLocales,
      eliminados: Array.from(clavesEliminadas),
    });
  }

  function recomputar(): void {
    const mapa = new Map<string, string>();
    const candidatos = [
      ...Array.from(itemsSharePoint.values()).map((i) => i.titulo),
      ...agregadosLocales,
      ...config.semillas,
      ...itemsRegistros,
    ];
    for (const item of candidatos) {
      if (!item) continue;
      const limpia = normalizarEspacios(item);
      if (!limpia) continue;
      const clave = claveComparacionTexto(limpia);
      if (!clave || clavesEliminadas.has(clave)) continue;
      if (!mapa.has(clave)) {
        mapa.set(clave, limpia);
      }
    }
    catalogoMemoria = ordenarAlfabeticamente(Array.from(mapa.values()));
  }

  function recomputarYNotificar(): void {
    recomputar();
    for (const listener of suscriptores) {
      listener();
    }
  }

  recomputar();

  async function resolverTablaSharePoint(): Promise<string | null> {
    if (tablaSharePointResuelta !== undefined) {
      return tablaSharePointResuelta;
    }
    const tablas = await obtenerTablasSitioSharePoint();
    if (tablas.length === 0) {
      return null;
    }
    const clavesCandidatas = new Set(
      config.nombresListaSharePoint.map(claveComparacionTexto)
    );
    const encontrada = tablas.find((t) => {
      const claveName = t.Name ? claveComparacionTexto(t.Name) : '';
      const claveDisplay = t.DisplayName
        ? claveComparacionTexto(t.DisplayName)
        : '';
      return (
        clavesCandidatas.has(claveName) || clavesCandidatas.has(claveDisplay)
      );
    });
    tablaSharePointResuelta =
      encontrada?.Name || encontrada?.DisplayName || null;
    return tablaSharePointResuelta;
  }

  async function cargarDesdeSharePoint(): Promise<string[]> {
    if (promesaCarga) return promesaCarga;

    promesaCarga = (async () => {
      try {
        const tabla = await resolverTablaSharePoint();
        if (!tabla) {
          cargaInicialHecha = true;
          return catalogoMemoria;
        }
        const res = await SharePointService.GetItems(
          SHAREPOINT_SITE_URL,
          tabla,
          undefined,
          undefined,
          500
        );
        if (res.success && Array.isArray(res.data?.value)) {
          const nuevoMapa = new Map<string, ItemSharePointCatalogo>();
          for (const rawItem of res.data.value) {
            const record = rawItem as unknown as Record<string, unknown>;
            const props =
              (record.dynamicProperties as Record<string, unknown> | undefined) ??
              record;
            const titulo =
              leerTextoCampo(props.Title) ||
              leerTextoCampo(props.Nombre) ||
              leerTextoCampo(record.Title);
            if (!titulo) continue;
            const clave = claveComparacionTexto(titulo);
            const id = leerIdItemSharePoint(
              props.ID ?? record.ID ?? props.Id ?? record.Id
            );
            if (!nuevoMapa.has(clave)) {
              nuevoMapa.set(clave, { id, titulo });
            }
          }
          itemsSharePoint = nuevoMapa;
          recomputarYNotificar();
        }
        cargaInicialHecha = true;
        return catalogoMemoria;
      } catch {
        cargaInicialHecha = true;
        return catalogoMemoria;
      } finally {
        promesaCarga = null;
      }
    })();

    return promesaCarga;
  }

  function listar(): string[] {
    return catalogoMemoria;
  }

  function sincronizarConRegistros(
    valores: (string | undefined | null)[]
  ): void {
    const mapa = new Map<string, string>();
    for (const v of [...itemsRegistros, ...valores]) {
      if (!v) continue;
      const limpia = normalizarEspacios(v);
      if (!limpia) continue;
      const clave = claveComparacionTexto(limpia);
      if (!mapa.has(clave)) {
        mapa.set(clave, limpia);
      }
    }
    const nuevas = Array.from(mapa.values());
    if (nuevas.length !== itemsRegistros.length) {
      itemsRegistros = nuevas;
      recomputarYNotificar();
    }
  }

  function buscarExistente(entrada: string): string | null {
    const clave = claveComparacionTexto(entrada);
    if (!clave) return null;
    const encontrado = catalogoMemoria.find(
      (item) => claveComparacionTexto(item) === clave
    );
    return encontrado ?? null;
  }

  async function agregar(
    entrada: string
  ): Promise<{ marca: string; yaExistia: boolean }> {
    const limpia = normalizarEspacios(entrada);
    if (!limpia) {
      throw new Error(`Escriba el nombre de ${config.nombreEtiqueta}.`);
    }

    const clave = claveComparacionTexto(limpia);
    const existente = buscarExistente(limpia);
    if (existente) {
      return { marca: existente, yaExistia: true };
    }

    const tabla = await resolverTablaSharePoint();

    // Si la lista existe en SharePoint, refrescar primero para evitar duplicados concurrentes
    if (tabla) {
      await cargarDesdeSharePoint();
      const existenteTrasRecarga = buscarExistente(limpia);
      if (existenteTrasRecarga) {
        return { marca: existenteTrasRecarga, yaExistia: true };
      }
      const existenteEnSP = itemsSharePoint.get(clave);
      if (existenteEnSP) {
        clavesEliminadas.delete(clave);
        persistirLocal();
        recomputarYNotificar();
        return { marca: existenteEnSP.titulo, yaExistia: true };
      }

      try {
        const res = await SharePointService.PostItem(
          SHAREPOINT_SITE_URL,
          tabla,
          { Title: limpia }
        );
        if (res.success) {
          const recordData = (res.data ?? {}) as Record<string, unknown>;
          const props =
            (recordData.dynamicProperties as
              | Record<string, unknown>
              | undefined) ?? recordData;
          const creado =
            leerTextoCampo(props.Title) ||
            leerTextoCampo(recordData.Title) ||
            limpia;
          const id = leerIdItemSharePoint(
            props.ID ?? recordData.ID ?? props.Id ?? recordData.Id
          );
          const claveCreado = claveComparacionTexto(creado);
          clavesEliminadas.delete(clave);
          clavesEliminadas.delete(claveCreado);
          agregadosLocales = agregadosLocales.filter(
            (item) => claveComparacionTexto(item) !== claveCreado
          );
          itemsSharePoint.set(claveCreado, { id, titulo: creado });
          persistirLocal();
          recomputarYNotificar();
          if (id === undefined) {
            void cargarDesdeSharePoint();
          }
          return { marca: creado, yaExistia: false };
        }
        if (config.requerirEscrituraSharePointSiExiste) {
          const detalle =
            res.error instanceof Error && res.error.message
              ? ` ${res.error.message}`
              : '';
          throw new Error(
            `No se pudo guardar ${config.nombreEtiqueta} en SharePoint.${detalle}`
          );
        }
      } catch (err) {
        if (config.requerirEscrituraSharePointSiExiste) {
          throw err instanceof Error
            ? err
            : new Error(
                `No se pudo guardar ${config.nombreEtiqueta} en SharePoint.`
              );
        }
      }
    }

    // Fallback local si no existe tabla SharePoint o en modo sin conexión
    clavesEliminadas.delete(clave);
    if (
      !agregadosLocales.some((item) => claveComparacionTexto(item) === clave)
    ) {
      agregadosLocales = [...agregadosLocales, limpia];
    }
    persistirLocal();
    recomputarYNotificar();
    return { marca: limpia, yaExistia: false };
  }

  async function eliminar(opcion: string): Promise<void> {
    const limpia = normalizarEspacios(opcion);
    const clave = claveComparacionTexto(limpia);
    if (!clave) return;

    const esSemilla = config.semillas.some(
      (s) => claveComparacionTexto(s) === clave
    );

    const tabla = await resolverTablaSharePoint();
    let itemSP = itemsSharePoint.get(clave);
    if (tabla && itemSP?.id === undefined) {
      await cargarDesdeSharePoint();
      itemSP = itemsSharePoint.get(clave);
    }

    let eliminadoDeSharePoint = false;
    if (tabla && itemSP?.id !== undefined) {
      try {
        const resDel = await SharePointService.DeleteItem(
          SHAREPOINT_SITE_URL,
          tabla,
          itemSP.id
        );
        if (resDel.success) {
          eliminadoDeSharePoint = true;
        } else if (config.requerirEscrituraSharePointSiExiste) {
          throw new Error(
            `No se pudo eliminar ${config.nombreEtiqueta} de SharePoint.`
          );
        }
      } catch (err) {
        if (config.requerirEscrituraSharePointSiExiste) {
          throw err instanceof Error
            ? err
            : new Error(
                `No se pudo eliminar ${config.nombreEtiqueta} de SharePoint.`
              );
        }
      }
    }

    // Eliminar únicamente del catálogo de opciones (no modifica Relacion_Entregas ni registros históricos)
    if (esSemilla || !eliminadoDeSharePoint) {
      clavesEliminadas.add(clave);
    } else {
      clavesEliminadas.delete(clave);
    }
    agregadosLocales = agregadosLocales.filter(
      (item) => claveComparacionTexto(item) !== clave
    );
    itemsSharePoint.delete(clave);
    persistirLocal();
    recomputarYNotificar();
  }

  function suscribir(listener: () => void): () => void {
    suscriptores.add(listener);
    if (!cargaInicialHecha) {
      void cargarDesdeSharePoint();
    }
    return () => {
      suscriptores.delete(listener);
    };
  }

  return {
    listar,
    sincronizarConRegistros,
    buscarExistente,
    agregar,
    eliminar,
    suscribir,
  };
}

const gestorCentrosOperativos = crearGestorCatalogo({
  nombreEtiqueta: 'el centro operativo',
  storageKey: 'contoso_catalogo_centros_operativos_v1',
  semillas: CENTROS_OPERATIVOS.map((c) => c.label),
  nombresListaSharePoint: [
    'Centros_Operativos',
    'Centros Operativos',
    'CentrosOperativos',
  ],
});

const gestorUbicacionesFisicas = crearGestorCatalogo({
  nombreEtiqueta: 'la ubicación física',
  storageKey: 'contoso_catalogo_ubicaciones_fisicas_v1',
  semillas: UBICACIONES_FISICAS.map((u) => u.label),
  nombresListaSharePoint: [
    'Ubicaciones_Fisicas',
    'Ubicaciones Físicas',
    'UbicacionesFisicas',
    'Ubicaciones',
  ],
});

const gestorModelosEquipo = crearGestorCatalogo({
  nombreEtiqueta: 'el modelo de equipo',
  storageKey: 'contoso_catalogo_modelos_equipo_v1',
  semillas: MODELOS_EQUIPO,
  nombresListaSharePoint: [
    'Modelos_Equipo',
    'Modelos_Equipos',
    'ModelosEquipo',
    'Modelos',
  ],
});

const gestorProcesadoresEquipo = crearGestorCatalogo({
  nombreEtiqueta: 'el procesador',
  storageKey: 'contoso_catalogo_procesadores_equipo_v1',
  semillas: PROCESADORES_EQUIPO,
  nombresListaSharePoint: [
    'Procesadores_Equipo',
    'Procesadores Equipo',
    'Procesadores-Equipo',
    'Procesadores_Equipos',
    'ProcesadoresEquipo',
    'Procesadores',
  ],
  requerirEscrituraSharePointSiExiste: true,
});

export const listarCentrosOperativos = gestorCentrosOperativos.listar;
export const sincronizarCentrosOperativosConRegistros =
  gestorCentrosOperativos.sincronizarConRegistros;
export const buscarCentroOperativoExistente =
  gestorCentrosOperativos.buscarExistente;
export const agregarCentroOperativo = gestorCentrosOperativos.agregar;
export const eliminarCentroOperativo = gestorCentrosOperativos.eliminar;

export const listarUbicacionesFisicas = gestorUbicacionesFisicas.listar;
export const sincronizarUbicacionesFisicasConRegistros =
  gestorUbicacionesFisicas.sincronizarConRegistros;
export const buscarUbicacionFisicaExistente =
  gestorUbicacionesFisicas.buscarExistente;
export const agregarUbicacionFisica = gestorUbicacionesFisicas.agregar;
export const eliminarUbicacionFisica = gestorUbicacionesFisicas.eliminar;

export const listarModelosEquipo = gestorModelosEquipo.listar;
export const sincronizarModelosEquipoConRegistros =
  gestorModelosEquipo.sincronizarConRegistros;
export const buscarModeloEquipoExistente =
  gestorModelosEquipo.buscarExistente;
export const agregarModeloEquipo = gestorModelosEquipo.agregar;
export const eliminarModeloEquipo = gestorModelosEquipo.eliminar;

export const listarProcesadoresEquipo = gestorProcesadoresEquipo.listar;
export const sincronizarProcesadoresEquipoConRegistros =
  gestorProcesadoresEquipo.sincronizarConRegistros;
export const buscarProcesadorEquipoExistente =
  gestorProcesadoresEquipo.buscarExistente;
export const agregarProcesadorEquipo = gestorProcesadoresEquipo.agregar;
export const eliminarProcesadorEquipo = gestorProcesadoresEquipo.eliminar;

/**
 * Filtra procesadores sin distinguir mayúsculas ni tildes.
 * Soporta búsqueda por subcadena ("1365" -> "Intel Core I7 - 1365U")
 * y por múltiples palabras ("i5 12" -> todos los Core i5 de 12.ª generación).
 */
export function coincideBusquedaProcesador(
  opcion: string,
  consulta: string
): boolean {
  const claveConsulta = claveComparacionTexto(consulta);
  if (!claveConsulta) return true;
  const claveOpcion = claveComparacionTexto(opcion);
  if (claveOpcion.includes(claveConsulta)) return true;

  const tokens = claveConsulta.split(/[\s-]+/).filter(Boolean);
  if (tokens.length <= 1) return false;

  const palabras = claveOpcion.split(/[\s-]+/).filter(Boolean);
  const usados = new Set<number>();

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prevToken = i > 0 ? tokens[i - 1] : '';
    const esUnDigitoTrasPalabra =
      /^\d$/.test(token) && prevToken !== '' && !/\d/.test(prevToken);
    const esGeneracionCorta = /^\d{1,2}$/.test(token);

    const idxEncontrado = palabras.findIndex((palabra, idx) => {
      if (usados.has(idx)) return false;
      if (esUnDigitoTrasPalabra) return palabra === token;
      if (esGeneracionCorta) return palabra.startsWith(token);
      return palabra.includes(token);
    });

    if (idxEncontrado === -1) return false;
    usados.add(idxEncontrado);
  }

  return true;
}

/**
 * Hook reactivo para consultar, crear y eliminar Centros Operativos del catálogo.
 */
export function useCentrosOperativos(sugeridos?: string[]) {
  const [centros, setCentros] = useState<string[]>(() =>
    listarCentrosOperativos()
  );

  useEffect(() => {
    return gestorCentrosOperativos.suscribir(() => {
      setCentros(listarCentrosOperativos());
    });
  }, []);

  useEffect(() => {
    if (sugeridos && sugeridos.length > 0) {
      sincronizarCentrosOperativosConRegistros(sugeridos);
    }
  }, [sugeridos]);

  const crearCentro = useCallback(async (texto: string) => {
    return agregarCentroOperativo(texto);
  }, []);

  const borrarCentro = useCallback(async (opcion: string) => {
    return eliminarCentroOperativo(opcion);
  }, []);

  return {
    centros,
    crearCentro,
    eliminarCentro: borrarCentro,
    buscarCentroExistente: buscarCentroOperativoExistente,
  };
}

/**
 * Hook reactivo para consultar, crear y eliminar Ubicaciones Físicas del catálogo.
 */
export function useUbicacionesFisicas(sugeridas?: string[]) {
  const [ubicaciones, setUbicaciones] = useState<string[]>(() =>
    listarUbicacionesFisicas()
  );

  useEffect(() => {
    return gestorUbicacionesFisicas.suscribir(() => {
      setUbicaciones(listarUbicacionesFisicas());
    });
  }, []);

  useEffect(() => {
    if (sugeridas && sugeridas.length > 0) {
      sincronizarUbicacionesFisicasConRegistros(sugeridas);
    }
  }, [sugeridas]);

  const crearUbicacion = useCallback(async (texto: string) => {
    return agregarUbicacionFisica(texto);
  }, []);

  const borrarUbicacion = useCallback(async (opcion: string) => {
    return eliminarUbicacionFisica(opcion);
  }, []);

  return {
    ubicaciones,
    crearUbicacion,
    eliminarUbicacion: borrarUbicacion,
    buscarUbicacionExistente: buscarUbicacionFisicaExistente,
  };
}

/**
 * Hook reactivo para consultar, crear y eliminar Modelos de Equipo del catálogo.
 */
export function useModelosEquipo(sugeridos?: string[]) {
  const [modelos, setModelos] = useState<string[]>(() =>
    listarModelosEquipo()
  );

  useEffect(() => {
    return gestorModelosEquipo.suscribir(() => {
      setModelos(listarModelosEquipo());
    });
  }, []);

  useEffect(() => {
    if (sugeridos && sugeridos.length > 0) {
      sincronizarModelosEquipoConRegistros(sugeridos);
    }
  }, [sugeridos]);

  const crearModelo = useCallback(async (texto: string) => {
    return agregarModeloEquipo(texto);
  }, []);

  const borrarModelo = useCallback(async (opcion: string) => {
    return eliminarModeloEquipo(opcion);
  }, []);

  return {
    modelos,
    crearModelo,
    eliminarModelo: borrarModelo,
    buscarModeloExistente: buscarModeloEquipoExistente,
  };
}

/**
 * Hook reactivo para consultar, crear y eliminar Procesadores del catálogo.
 */
export function useProcesadoresEquipo(sugeridos?: string[]) {
  const [procesadores, setProcesadores] = useState<string[]>(() =>
    listarProcesadoresEquipo()
  );

  useEffect(() => {
    return gestorProcesadoresEquipo.suscribir(() => {
      setProcesadores(listarProcesadoresEquipo());
    });
  }, []);

  useEffect(() => {
    if (sugeridos && sugeridos.length > 0) {
      sincronizarProcesadoresEquipoConRegistros(sugeridos);
    }
  }, [sugeridos]);

  const crearProcesador = useCallback(async (texto: string) => {
    return agregarProcesadorEquipo(texto);
  }, []);

  const borrarProcesador = useCallback(async (opcion: string) => {
    return eliminarProcesadorEquipo(opcion);
  }, []);

  return {
    procesadores,
    crearProcesador,
    eliminarProcesador: borrarProcesador,
    buscarProcesadorExistente: buscarProcesadorEquipoExistente,
  };
}
