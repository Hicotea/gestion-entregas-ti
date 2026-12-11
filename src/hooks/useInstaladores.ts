import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';
import {
  descargarInstalador,
  listarInstaladores,
  type ExtensionFiltro,
  type InstaladorArchivo,
  type ResultadoDescargaInstalador,
} from '../services/instaladoresService';

export interface EstadoDescargaFila {
  estado: 'inactivo' | 'descargando' | 'abriendo' | 'exito' | 'error';
  mensaje?: string;
  detalleError?: DetalleErrorConector;
}

export const DURACION_ESTADO_ARCHIVO_GRANDE_MS = 3000;

export function useInstaladores(busquedaGlobal = '') {
  const [archivos, setArchivos] = useState<InstaladorArchivo[]>([]);
  const [cargando, setCargando] = useState<boolean>(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [detalleErrorCarga, setDetalleErrorCarga] =
    useState<DetalleErrorConector | null>(null);

  const [busqueda, setBusqueda] = useState<string>('');
  const [filtroExtension, setFiltroExtension] =
    useState<ExtensionFiltro>('todos');

  // Control de descarga activa para evitar doble clic o descargas simultáneas
  const [descargandoId, setDescargandoId] = useState<string | null>(null);
  const [estadosDescarga, setEstadosDescarga] = useState<
    Record<string, EstadoDescargaFila>
  >({});

  // Bloqueo síncrono contra doble clic en el mismo ciclo de renderizado
  const bloqueoClicRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const timersActuales = timersRef.current;
    return () => {
      for (const timerId of Object.values(timersActuales)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const limpiarTimerFila = useCallback((id: string) => {
    const timerExistente = timersRef.current[id];
    if (timerExistente !== undefined) {
      window.clearTimeout(timerExistente);
      delete timersRef.current[id];
    }
  }, []);

  useEffect(() => {
    let cancelado = false;
    listarInstaladores()
      .then((datos) => {
        if (cancelado) return;
        setArchivos(datos);
        setErrorCarga(null);
        setDetalleErrorCarga(null);
      })
      .catch((err: unknown) => {
        if (cancelado) return;
        const detalle = extraerDetalleErrorConector(
          err,
          'No se pudieron consultar los instaladores en SharePoint.'
        );
        setErrorCarga(detalle.mensajeUsuario);
        setDetalleErrorCarga(detalle);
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
    setDetalleErrorCarga(null);
    try {
      const datos = await listarInstaladores();
      setArchivos(datos);
    } catch (err) {
      const detalle = extraerDetalleErrorConector(
        err,
        'No se pudieron consultar los instaladores en SharePoint.'
      );
      setErrorCarga(detalle.mensajeUsuario);
      setDetalleErrorCarga(detalle);
      throw err;
    } finally {
      setCargando(false);
    }
  }, []);

  /**
   * Activa el estado "Abriendo descarga…" durante 3 segundos para archivos grandes
   * y bloquea el doble clic durante ese lapso, volviendo luego al estado normal.
   */
  const registrarAperturaArchivoGrande = useCallback(
    (archivo: InstaladorArchivo): boolean => {
      if (
        bloqueoClicRef.current.has(archivo.id) ||
        estadosDescarga[archivo.id]?.estado === 'abriendo'
      ) {
        return false;
      }

      bloqueoClicRef.current.add(archivo.id);
      limpiarTimerFila(archivo.id);

      setEstadosDescarga((prev) => ({
        ...prev,
        [archivo.id]: {
          estado: 'abriendo',
          mensaje: 'Abriendo descarga…',
        },
      }));

      timersRef.current[archivo.id] = window.setTimeout(() => {
        bloqueoClicRef.current.delete(archivo.id);
        delete timersRef.current[archivo.id];
        setEstadosDescarga((prev) => {
          if (prev[archivo.id]?.estado === 'abriendo') {
            const copia = { ...prev };
            delete copia[archivo.id];
            return copia;
          }
          return prev;
        });
      }, DURACION_ESTADO_ARCHIVO_GRANDE_MS);

      return true;
    },
    [estadosDescarga, limpiarTimerFila]
  );

  /**
   * Descarga un archivo pequeño por el conector.
   * Si el conector lo rechaza por tamaño, lo reclasifica automáticamente como archivo grande.
   */
  const descargar = useCallback(
    async (
      archivo: InstaladorArchivo
    ): Promise<ResultadoDescargaInstalador | null> => {
      if (
        descargandoId ||
        bloqueoClicRef.current.has(archivo.id) ||
        estadosDescarga[archivo.id]?.estado === 'descargando' ||
        estadosDescarga[archivo.id]?.estado === 'abriendo'
      ) {
        return null;
      }

      bloqueoClicRef.current.add(archivo.id);
      limpiarTimerFila(archivo.id);
      setDescargandoId(archivo.id);

      setEstadosDescarga((prev) => ({
        ...prev,
        [archivo.id]: {
          estado: 'descargando',
          mensaje: 'Descargando…',
        },
      }));

      try {
        const resultado = await descargarInstalador(archivo);

        if (
          resultado.modo === 'reclasificado_grande' ||
          resultado.modo === 'grande'
        ) {
          // Reclasificar automáticamente como archivo grande en el estado de la lista
          setArchivos((prev) =>
            prev.map((item) =>
              item.id === archivo.id
                ? {
                    ...item,
                    esGrande: true,
                    urlDescargaDirecta: resultado.urlDescargaDirecta,
                  }
                : item
            )
          );

          setEstadosDescarga((prev) => ({
            ...prev,
            [archivo.id]: {
              estado: 'abriendo',
              mensaje: 'Abriendo descarga…',
            },
          }));

          timersRef.current[archivo.id] = window.setTimeout(() => {
            bloqueoClicRef.current.delete(archivo.id);
            delete timersRef.current[archivo.id];
            setEstadosDescarga((prev) => {
              if (prev[archivo.id]?.estado === 'abriendo') {
                const copia = { ...prev };
                delete copia[archivo.id];
                return copia;
              }
              return prev;
            });
          }, DURACION_ESTADO_ARCHIVO_GRANDE_MS);

          return resultado;
        }

        bloqueoClicRef.current.delete(archivo.id);
        setEstadosDescarga((prev) => ({
          ...prev,
          [archivo.id]: {
            estado: 'exito',
            mensaje: 'Listo',
          },
        }));

        return resultado;
      } catch (err) {
        bloqueoClicRef.current.delete(archivo.id);
        const detalle = extraerDetalleErrorConector(err, 'No se pudo descargar');

        setEstadosDescarga((prev) => ({
          ...prev,
          [archivo.id]: {
            estado: 'error',
            mensaje: 'No se pudo descargar',
            detalleError: detalle,
          },
        }));
        throw err;
      } finally {
        setDescargandoId(null);
      }
    },
    [descargandoId, estadosDescarga, limpiarTimerFila]
  );

  const conteoPorExtension = useMemo(() => {
    const conteo = {
      todos: archivos.length,
      exe: 0,
      msi: 0,
      zip: 0,
    };
    for (const a of archivos) {
      if (a.extension === '.exe') conteo.exe++;
      else if (a.extension === '.msi') conteo.msi++;
      else if (a.extension === '.zip') conteo.zip++;
    }
    return conteo;
  }, [archivos]);

  const archivosFiltrados = useMemo(() => {
    const termino = (busqueda || busquedaGlobal).trim().toLowerCase();
    return archivos.filter((archivo) => {
      if (filtroExtension !== 'todos' && archivo.extension !== filtroExtension) {
        return false;
      }
      if (termino && !archivo.nombre.toLowerCase().includes(termino)) {
        return false;
      }
      return true;
    });
  }, [archivos, busqueda, busquedaGlobal, filtroExtension]);

  return {
    archivos,
    archivosFiltrados,
    cargando,
    errorCarga,
    detalleErrorCarga,
    busqueda,
    setBusqueda,
    filtroExtension,
    setFiltroExtension,
    descargandoId,
    estadosDescarga,
    conteoPorExtension,
    recargar,
    descargar,
    registrarAperturaArchivoGrande,
  };
}
