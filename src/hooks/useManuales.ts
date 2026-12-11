import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  descargarManual,
  listarManuales,
  obtenerContenidoPdf,
  type ManualArchivo,
} from '../services/manualesService';

export type EstadoAccionFila =
  | 'inactivo'
  | 'cargando'
  | 'descargando'
  | 'exito'
  | 'error';

export interface EstadoFilaManual {
  estado: EstadoAccionFila;
  mensaje?: string;
}

export interface AccionEnCurso {
  id: string;
  tipo: 'ver' | 'descargar';
}

export function useManuales() {
  const [manuales, setManuales] = useState<ManualArchivo[]>([]);
  const [cargando, setCargando] = useState<boolean>(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState<string>('');

  // Control de peticiones activas para evitar dobles clics o peticiones concurrentes
  const [accionEnCurso, setAccionEnCurso] = useState<AccionEnCurso | null>(null);
  const [estadosFilas, setEstadosFilas] = useState<
    Record<string, EstadoFilaManual>
  >({});

  // Caché en memoria para reutilizar el Blob descargado entre "Ver" y "Descargar"
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());

  // Consulta inicial al montar el hook
  useEffect(() => {
    let cancelado = false;
    listarManuales()
      .then((datos) => {
        if (cancelado) return;
        setManuales(datos);
        setErrorCarga(null);
      })
      .catch((err: unknown) => {
        if (cancelado) return;
        setErrorCarga(
          err instanceof Error
            ? err.message
            : 'No se pudieron consultar los manuales en SharePoint.'
        );
      })
      .finally(() => {
        if (cancelado) return;
        setCargando(false);
      });

    return () => {
      cancelado = true;
    };
  }, []);

  const recargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const datos = await listarManuales();
      setManuales(datos);
    } catch (err) {
      setErrorCarga(
        err instanceof Error
          ? err.message
          : 'No se pudieron consultar los manuales en SharePoint.'
      );
    } finally {
      setCargando(false);
    }
  }, []);

  /**
   * Obtiene el Blob del archivo PDF (desde la caché si ya existe o descargándolo del conector)
   * para su apertura inmediata dentro del visor embebido.
   */
  const verManual = useCallback(
    async (manual: ManualArchivo): Promise<Blob> => {
      if (accionEnCurso) {
        throw new Error('Hay otra operación en curso. Por favor espere.');
      }

      setAccionEnCurso({ id: manual.id, tipo: 'ver' });
      setEstadosFilas((prev) => ({
        ...prev,
        [manual.id]: {
          estado: 'cargando',
          mensaje: 'Cargando visor…',
        },
      }));

      try {
        let blob = blobCacheRef.current.get(manual.id);
        if (!blob) {
          blob = await obtenerContenidoPdf(manual);
          blobCacheRef.current.set(manual.id, blob);
        }

        setEstadosFilas((prev) => ({
          ...prev,
          [manual.id]: {
            estado: 'exito',
            mensaje: 'Listo para visualización',
          },
        }));

        // Limpiar el estado de éxito después de 3 segundos
        window.setTimeout(() => {
          setEstadosFilas((prev) => {
            if (prev[manual.id]?.estado === 'exito') {
              const copia = { ...prev };
              delete copia[manual.id];
              return copia;
            }
            return prev;
          });
        }, 3000);

        return blob;
      } catch (err) {
        const mensajeError =
          err instanceof Error
            ? err.message
            : 'Error al obtener el contenido del manual.';
        setEstadosFilas((prev) => ({
          ...prev,
          [manual.id]: {
            estado: 'error',
            mensaje: mensajeError,
          },
        }));
        throw err;
      } finally {
        setAccionEnCurso(null);
      }
    },
    [accionEnCurso]
  );

  /**
   * Descarga el manual en el disco local reutilizando el Blob de memoria si ya fue cargado.
   */
  const descargar = useCallback(
    async (manual: ManualArchivo): Promise<void> => {
      if (accionEnCurso) return;

      setAccionEnCurso({ id: manual.id, tipo: 'descargar' });
      setEstadosFilas((prev) => ({
        ...prev,
        [manual.id]: {
          estado: 'descargando',
          mensaje: 'Descargando…',
        },
      }));

      try {
        const blobExistente = blobCacheRef.current.get(manual.id);
        const blobObtenido = await descargarManual(manual, blobExistente);

        // Si no estaba en caché, guardarlo
        if (!blobExistente) {
          blobCacheRef.current.set(manual.id, blobObtenido);
        }

        setEstadosFilas((prev) => ({
          ...prev,
          [manual.id]: {
            estado: 'exito',
            mensaje: 'Descargado',
          },
        }));

        window.setTimeout(() => {
          setEstadosFilas((prev) => {
            if (prev[manual.id]?.estado === 'exito') {
              const copia = { ...prev };
              delete copia[manual.id];
              return copia;
            }
            return prev;
          });
        }, 4000);
      } catch (err) {
        const mensajeError =
          err instanceof Error
            ? err.message
            : 'Error inesperado al intentar descargar el manual.';
        setEstadosFilas((prev) => ({
          ...prev,
          [manual.id]: {
            estado: 'error',
            mensaje: mensajeError,
          },
        }));
        throw err;
      } finally {
        setAccionEnCurso(null);
      }
    },
    [accionEnCurso]
  );

  /**
   * Filtrado en tiempo real por nombre de manual o texto de búsqueda.
   */
  const manualesFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    if (!termino) return manuales;
    return manuales.filter((manual) =>
      manual.nombre.toLowerCase().includes(termino)
    );
  }, [manuales, busqueda]);

  return {
    manuales,
    manualesFiltrados,
    cargando,
    errorCarga,
    busqueda,
    setBusqueda,
    accionEnCurso,
    estadosFilas,
    recargar,
    verManual,
    descargar,
  };
}
