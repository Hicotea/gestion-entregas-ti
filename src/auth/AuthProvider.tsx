import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { getContext } from '@microsoft/power-apps/app';
import { obtenerUsuarioAutorizado } from '../data/usuarios';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './AuthContext';
import {
  borrarSesion,
  guardarSesion,
  INACTIVIDAD_MS,
  leerSesion,
} from './sesion';
import type { SesionUsuario } from './types';

const EVENTOS_ACTIVIDAD = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'] as const;
const REVISION_MS = 15 * 1000;
const MENSAJE_INACTIVIDAD =
  'Su sesión se cerró automáticamente por 30 minutos de inactividad.';
const MENSAJE_SESION_CERRADA =
  'Has cerrado tu sesión en Gestión de Entregas. Pulsa «Ingresar» cuando desees volver a entrar.';

interface EntraInfo {
  upn: string;
  nombre?: string;
  esDevFallback: boolean;
}

/**
 * Obtiene la identidad de Microsoft Entra ID suministrada por el host de Power Apps.
 * En modo desarrollo local (npm run dev sin host), permite utilizar las variables
 * VITE_DEV_UPN y VITE_DEV_NOMBRE de .env.local si están configuradas.
 * En producción NUNCA se utiliza ningún fallback.
 */
async function obtenerIdentidadEntra(): Promise<EntraInfo | null> {
  try {
    const ctx = await Promise.race([
      getContext(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    const upn = ctx?.user?.userPrincipalName?.trim();
    if (upn) {
      return {
        upn,
        nombre: ctx?.user?.fullName?.trim() || undefined,
        esDevFallback: false,
      };
    }
  } catch {
    // getContext() falla fuera del contenedor de Power Apps (p. ej. en localhost)
  }

  // Fallback de desarrollo local condicionado estrictamente a import.meta.env.DEV
  if (import.meta.env.DEV) {
    const devUpn = (import.meta.env.VITE_DEV_UPN as string | undefined)?.trim();
    const devNombre = (import.meta.env.VITE_DEV_NOMBRE as string | undefined)?.trim();
    if (devUpn) {
      return {
        upn: devUpn,
        nombre: devNombre || devUpn,
        esDevFallback: true,
      };
    }
  }

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<SesionUsuario | null>(null);
  const [cargandoInicial, setCargandoInicial] = useState<boolean>(true);
  const [usuarioEntraDetectado, setUsuarioEntraDetectado] = useState<string | null>(null);
  const [nombreEntraDetectado, setNombreEntraDetectado] = useState<string | null>(null);
  const [esDevFallback, setEsDevFallback] = useState<boolean>(false);
  const [errorAutenticacion, setErrorAutenticacion] = useState<string | null>(null);
  const [autenticando, setAutenticando] = useState<boolean>(false);
  const [motivoCierre, setMotivoCierre] = useState<string | null>(null);
  const ultimaActividad = useRef<number>(0);

  const cerrarSesion = useCallback((motivo?: string) => {
    borrarSesion();
    setSesion(null);
    setErrorAutenticacion(null);
    setMotivoCierre(motivo ?? MENSAJE_SESION_CERRADA);
  }, []);

  // 1. Al montar AuthProvider: validar la sesión previa contra la identidad actual de Entra ID
  useEffect(() => {
    let activo = true;

    async function validarSesionInicial() {
      setCargandoInicial(true);
      const entra = await obtenerIdentidadEntra();

      if (!activo) return;

      if (entra) {
        setUsuarioEntraDetectado(entra.upn);
        setNombreEntraDetectado(entra.nombre ?? null);
        setEsDevFallback(entra.esDevFallback);
      } else {
        setUsuarioEntraDetectado(null);
        setNombreEntraDetectado(null);
        setEsDevFallback(false);
      }

      const sesionGuardada = leerSesion();

      if (
        sesionGuardada &&
        entra &&
        sesionGuardada.usuario.toLowerCase() === entra.upn.toLowerCase()
      ) {
        // La cuenta de Entra coincide con la sesión guardada y no ha expirado
        ultimaActividad.current = Date.now();
        setSesion(sesionGuardada);
      } else {
        // La cuenta cambió, expiró o no existe: limpiar sesión previa
        borrarSesion();
        setSesion(null);
      }

      setCargandoInicial(false);
    }

    void validarSesionInicial();

    return () => {
      activo = false;
    };
  }, []);

  // 2. Iniciar sesión: invocado explícitamente al pulsar el botón en LoginPage
  const iniciarSesion = useCallback(async () => {
    setAutenticando(true);
    setErrorAutenticacion(null);

    try {
      const entra = await obtenerIdentidadEntra();
      if (!entra || !entra.upn) {
        setErrorAutenticacion(
          'No se pudo obtener la identidad de Microsoft Entra ID desde el host de Power Apps. Asegúrese de abrir la aplicación desde el portal de Power Apps o configurar VITE_DEV_UPN en .env.local para pruebas locales.'
        );
        return;
      }

      setUsuarioEntraDetectado(entra.upn);
      setNombreEntraDetectado(entra.nombre ?? null);
      setEsDevFallback(entra.esDevFallback);

      // Consultar autorización en SharePoint (Usuarios_App)
      let usuarioAutorizado = null;
      try {
        usuarioAutorizado = await obtenerUsuarioAutorizado(entra.upn);
      } catch {
        setErrorAutenticacion(
          'Error técnico al verificar los permisos de acceso en SharePoint. Revise su conexión e intente nuevamente.'
        );
        return;
      }

      if (!usuarioAutorizado) {
        setErrorAutenticacion(
          `La cuenta ${entra.upn} no está autorizada para usar esta aplicación. Solicite acceso al administrador.`
        );
        return;
      }

      // Crear y almacenar sesión autorizada
      const nuevaSesion: SesionUsuario = {
        usuario: entra.upn,
        nombre: usuarioAutorizado.nombre || entra.nombre || entra.upn,
        rol: 'Administrador',
        expiracion: Date.now() + INACTIVIDAD_MS,
      };

      guardarSesion(nuevaSesion);
      ultimaActividad.current = Date.now();
      setMotivoCierre(null);
      setErrorAutenticacion(null);
      setSesion(nuevaSesion);
    } finally {
      setAutenticando(false);
    }
  }, []);

  // 3. Cierre automático por inactividad de 30 minutos
  const hayUsuario = sesion !== null;
  useEffect(() => {
    if (!hayUsuario) return;

    const registrarActividad = () => {
      ultimaActividad.current = Date.now();
    };

    for (const evento of EVENTOS_ACTIVIDAD) {
      window.addEventListener(evento, registrarActividad, { passive: true });
    }
    registrarActividad();

    const intervalo = window.setInterval(() => {
      if (Date.now() - ultimaActividad.current >= INACTIVIDAD_MS) {
        cerrarSesion(MENSAJE_INACTIVIDAD);
        return;
      }
      const guardada = leerSesion();
      if (!guardada) {
        cerrarSesion('Su sesión ya no es válida. Inicie sesión de nuevo.');
        return;
      }
      guardarSesion({
        ...guardada,
        expiracion: ultimaActividad.current + INACTIVIDAD_MS,
      });
    }, REVISION_MS);

    return () => {
      window.clearInterval(intervalo);
      for (const evento of EVENTOS_ACTIVIDAD) {
        window.removeEventListener(evento, registrarActividad);
      }
    };
  }, [hayUsuario, cerrarSesion]);

  const valor = useMemo<AuthContextValue>(
    () => ({
      sesion,
      motivoCierre,
      cargandoInicial,
      usuarioEntraDetectado,
      nombreEntraDetectado,
      esDevFallback,
      errorAutenticacion,
      autenticando,
      iniciarSesion,
      cerrarSesion,
    }),
    [
      sesion,
      motivoCierre,
      cargandoInicial,
      usuarioEntraDetectado,
      nombreEntraDetectado,
      esDevFallback,
      errorAutenticacion,
      autenticando,
      iniciarSesion,
      cerrarSesion,
    ]
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}
