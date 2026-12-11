import { useCallback, useEffect, useState } from 'react';
import { exigirPermiso, PermisoDenegadoError } from '../auth/permisos';
import { usePermisos } from '../auth/usePermisos';
import type { MarcasRead } from '../generated/models/MarcasModel';
import { MarcasService } from '../generated/services/MarcasService';

/** Normaliza con trim y colapsa espacios dobles o múltiples. */
export function normalizarEspacios(valor: string): string {
  return valor.trim().replace(/\s+/g, ' ');
}

/** Clave de comparación sin distinguir mayúsculas ni tildes/diacríticos. */
export function claveComparacionTexto(valor: string): string {
  return normalizarEspacios(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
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

function ordenarMarcasAlfabeticamente(lista: string[]): string[] {
  return [...lista].sort((a, b) =>
    a.localeCompare(b, 'es', { sensitivity: 'base' })
  );
}

function deduplicarMarcas(candidatas: (string | undefined | null)[]): string[] {
  const mapa = new Map<string, string>();
  for (const item of candidatas) {
    if (!item) continue;
    const limpia = normalizarEspacios(item);
    if (!limpia) continue;
    const clave = claveComparacionTexto(limpia);
    if (!mapa.has(clave)) {
      mapa.set(clave, limpia);
    }
  }
  return ordenarMarcasAlfabeticamente(Array.from(mapa.values()));
}

let marcasSharePoint: string[] = [];
let marcasRegistros: string[] = [];
let catalogoMemoria: string[] = [];
let cargaInicialHecha = false;
let promesaCargaEnCurso: Promise<string[]> | null = null;
let advertenciaParcialMarcas: string | undefined;

const suscriptores = new Set<() => void>();

function recomputarYNotificar(): void {
  catalogoMemoria = deduplicarMarcas([...marcasSharePoint, ...marcasRegistros]);
  for (const listener of suscriptores) {
    listener();
  }
}

/**
 * Lee todas las marcas de la lista `Marcas` de SharePoint (columna `Title`),
 * paginando todas las páginas y ordenándolas alfabéticamente.
 */
export async function cargarMarcasDesdeSharePoint(): Promise<string[]> {
  if (promesaCargaEnCurso) {
    return promesaCargaEnCurso;
  }

  promesaCargaEnCurso = (async () => {
    const filas: MarcasRead[] = [];
    let skipToken: string | undefined;
    let paginas = 0;
    const MAX_PAGINAS = 30;

    try {
      do {
        const res = await MarcasService.getAll({
          maxPageSize: 500,
          ...(skipToken ? { skipToken } : {}),
        });
        if (!res.success) {
          if (filas.length > 0) {
            advertenciaParcialMarcas =
              'Resultado parcial al cargar la lista Marcas.';
            break;
          }
          throw new Error(
            res.error instanceof Error
              ? res.error.message
              : 'No se pudo consultar la lista Marcas en SharePoint.'
          );
        }
        filas.push(...(res.data ?? []));
        skipToken = res.skipToken;
        paginas += 1;
      } while (skipToken && paginas < MAX_PAGINAS);

      if (skipToken) {
        advertenciaParcialMarcas =
          'Resultado parcial: existen más marcas en SharePoint de las mostradas.';
      } else {
        advertenciaParcialMarcas = undefined;
      }

      marcasSharePoint = deduplicarMarcas(
        filas.map((r) => leerTextoCampo(r.Title))
      );
      cargaInicialHecha = true;
      recomputarYNotificar();
      return catalogoMemoria;
    } finally {
      promesaCargaEnCurso = null;
    }
  })();

  return promesaCargaEnCurso;
}

export function listarMarcas(): string[] {
  return catalogoMemoria;
}

/**
 * Incorpora marcas presentes en los registros cargados de SharePoint
 * manteniendo la deduplicación sin distinguir mayúsculas ni tildes.
 */
export function sincronizarMarcasConRegistros(
  marcas: (string | undefined | null)[]
): void {
  const nuevas = deduplicarMarcas([...marcasRegistros, ...marcas]);
  if (nuevas.length !== marcasRegistros.length) {
    marcasRegistros = nuevas;
    recomputarYNotificar();
  }
}

/**
 * Busca si una marca ya existe sin distinguir mayúsculas ni tildes ("hp" y "HP" son la misma).
 */
export function buscarMarcaExistente(entrada: string): string | null {
  const clave = claveComparacionTexto(entrada);
  if (!clave) return null;
  const enSP = marcasSharePoint.find(
    (item) => claveComparacionTexto(item) === clave
  );
  if (enSP) return enSP;
  const enCatalogo = catalogoMemoria.find(
    (item) => claveComparacionTexto(item) === clave
  );
  return enCatalogo ?? null;
}

/**
 * Agrega una marca nueva en la lista `Marcas` de SharePoint (`Title`)
 * o devuelve la existente si coincide sin distinguir mayúsculas ni tildes.
 */
export async function agregarMarca(
  entrada: string
): Promise<{ marca: string; yaExistia: boolean }> {
  const limpia = normalizarEspacios(entrada);
  if (!limpia) {
    throw new Error('Escriba el nombre de la marca.');
  }

  const clave = claveComparacionTexto(limpia);

  // Si ya existe en la lista Marcas de SharePoint, seleccionarla sin duplicar
  const existenteEnSP = marcasSharePoint.find(
    (item) => claveComparacionTexto(item) === clave
  );
  if (existenteEnSP) {
    return { marca: existenteEnSP, yaExistia: true };
  }

  try {
    exigirPermiso('gestionarMarcas');
  } catch (err) {
    throw new PermisoDenegadoError(
      err instanceof Error
        ? err.message
        : 'Su rol actual no tiene permiso para agregar marcas en la lista Marcas.'
    );
  }

  // Re-consultar la lista Marcas antes de insertar para evitar duplicados concurrentes
  try {
    await cargarMarcasDesdeSharePoint();
  } catch {
    // Si falla la recarga previa, intentaremos crear igualmente e informar si falla la escritura
  }

  const existenteTrasRecarga = marcasSharePoint.find(
    (item) => claveComparacionTexto(item) === clave
  );
  if (existenteTrasRecarga) {
    return { marca: existenteTrasRecarga, yaExistia: true };
  }

  let res;
  try {
    res = await MarcasService.create({ Title: limpia });
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `No se pudo escribir en la lista Marcas: ${err.message}`
        : 'No fue posible guardar la nueva marca en la lista Marcas de SharePoint.'
    );
  }

  if (!res.success || !res.data) {
    const detalle =
      res.error instanceof Error
        ? res.error.message
        : 'Verifique sus permisos de escritura en la lista Marcas.';
    throw new Error(`No se pudo agregar la marca "${limpia}": ${detalle}`);
  }

  const creada = leerTextoCampo(res.data.Title) || limpia;
  marcasSharePoint = deduplicarMarcas([...marcasSharePoint, creada]);
  recomputarYNotificar();

  return { marca: creada, yaExistia: false };
}

/**
 * Hook reutilizable para consultar marcas ordenadas alfabéticamente y dar de alta nuevas.
 */
export function useMarcas() {
  const permisos = usePermisos();
  const [marcas, setMarcas] = useState<string[]>(() => listarMarcas());
  const [cargandoMarcas, setCargandoMarcas] = useState<boolean>(
    !cargaInicialHecha
  );

  useEffect(() => {
    const actualizar = () => setMarcas(listarMarcas());
    suscriptores.add(actualizar);

    if (!cargaInicialHecha) {
      cargarMarcasDesdeSharePoint()
        .catch(() => {
          // Si el usuario no puede leer Marcas, mantiene el catálogo disponible sin romper el formulario
        })
        .finally(() => {
          setCargandoMarcas(false);
        });
    }

    return () => {
      suscriptores.delete(actualizar);
    };
  }, []);

  const crearOSeleccionarMarca = useCallback(async (texto: string) => {
    return agregarMarca(texto);
  }, []);

  return {
    marcas,
    cargandoMarcas,
    advertenciaParcialMarcas,
    agregarMarca: crearOSeleccionarMarca,
    crearMarca: crearOSeleccionarMarca,
    puedeCrearMarca: permisos.gestionarMarcas,
  };
}
