import { Usuarios_AppService } from '../generated/services/Usuarios_AppService';
import type { Usuarios_AppRead } from '../generated/models/Usuarios_AppModel';
import { exigirPermiso, PermisoDenegadoError } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import type { DatosSesion, SesionUsuario } from '../auth/types';
import { operationError } from './sharepoint';

const LONGITUD_MAXIMA = 255;

/** Vista de un usuario para la pantalla de administración. Nunca incluye claves ni roles secundarios. */
export interface UsuarioApp {
  id: string;
  usuario: string;
  nombre: string;
  activo: boolean;
}

/** Error con un mensaje seguro para mostrar al usuario. */
export class ErrorDeValidacion extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErrorDeValidacion';
  }
}

export const MENSAJE_SIN_PERMISO_LISTA =
  'Su cuenta no tiene permiso de escritura en la lista Usuarios_App. ' +
  'Puede consultar la información, pero no modificarla. ' +
  'Solicite acceso al propietario del sitio de SharePoint.';

/** Detecta respuestas de SharePoint por falta de permisos sobre la lista. */
export function esErrorDePermisosLista(error: unknown): boolean {
  if (error instanceof PermisoDenegadoError || error instanceof ErrorDeValidacion) return false;
  const texto = error instanceof Error ? error.message : String(error ?? '');
  return /\b(401|403)\b|forbidden|unauthorized|access denied|acceso denegado|not authorized|no autorizado|permission|permiso/i.test(
    texto
  );
}

/**
 * Devuelve un mensaje seguro en español. Nunca reenvía texto crudo del conector,
 * que podría incluir datos enviados en la petición.
 */
export function mensajeDeError(error: unknown, porDefecto: string): string {
  if (error instanceof PermisoDenegadoError || error instanceof ErrorDeValidacion) {
    return error.message;
  }
  if (esErrorDePermisosLista(error)) return MENSAJE_SIN_PERMISO_LISTA;
  return porDefecto;
}

function escaparOData(valor: string): string {
  return valor.replace(/'/g, "''");
}

function aMinusculas(valor: string): string {
  return valor.trim().toLowerCase();
}

function mapUsuario(registro: Usuarios_AppRead): UsuarioApp {
  const usuario = (registro.Title ?? '').trim();
  return {
    id: String(registro.ID ?? ''),
    usuario,
    nombre: (registro.NombreCompleto ?? '').trim() || usuario,
    activo: registro.Activo === true,
  };
}

function exito<T>(resultado: { success: boolean; data: T; error?: unknown }, porDefecto: string): T {
  if (!resultado.success) throw operationError(resultado.error, porDefecto);
  return resultado.data;
}

/**
 * Consulta la lista Usuarios_App sin exigir sesión previa para autorizar el inicio de sesión con Entra ID.
 * Compara primero contra el UPN completo sin distinguir mayúsculas, y si no coincide,
 * compara contra la parte local antes de '@' para permitir la migración de registros existentes.
 */
export async function obtenerUsuarioAutorizado(upn: string): Promise<DatosSesion | null> {
  const buscado = upn.trim();
  if (!buscado || buscado.length > LONGITUD_MAXIMA) {
    return null;
  }
  const upnLower = aMinusculas(buscado);
  const parteLocal = upnLower.includes('@') ? upnLower.split('@')[0] : upnLower;

  let filas: Usuarios_AppRead[] = [];

  // 1. Intentar buscar por el UPN corporativo completo
  try {
    const resCompleto = await Usuarios_AppService.getAll({
      filter: `Title eq '${escaparOData(buscado)}'`,
      top: 5,
    });
    if (resCompleto.success && Array.isArray(resCompleto.data)) {
      filas = resCompleto.data;
    }
  } catch {
    // Si falla el filtro específico continuaremos con el fallback
  }

  // 2. Si no hubo coincidencia, intentar buscar por la parte local previa a '@'
  if (filas.length === 0 && parteLocal && parteLocal !== upnLower) {
    try {
      const resLocal = await Usuarios_AppService.getAll({
        filter: `Title eq '${escaparOData(parteLocal)}'`,
        top: 5,
      });
      if (resLocal.success && Array.isArray(resLocal.data)) {
        filas = resLocal.data;
      }
    } catch {
      // Continuar con fallback
    }
  }

  // 3. Fallback adicional consultando registros activos de la lista si los filtros OData no arrojaron resultado
  if (filas.length === 0) {
    try {
      const resTodos = await Usuarios_AppService.getAll({
        top: 200,
      });
      if (resTodos.success && Array.isArray(resTodos.data)) {
        filas = resTodos.data;
      }
    } catch {
      // Ignorar fallback
    }
  }

  // Evaluar coincidencia: primero UPN completo
  let encontrado = filas.find(
    (registro) =>
      registro.Activo === true &&
      aMinusculas(registro.Title ?? '') === upnLower
  );

  // Segundo intento: parte local previa a '@'
  if (!encontrado && parteLocal) {
    encontrado = filas.find(
      (registro) =>
        registro.Activo === true &&
        aMinusculas(registro.Title ?? '') === parteLocal
    );
  }

  if (!encontrado) return null;

  const nombre = (encontrado.NombreCompleto ?? '').trim() || buscado;
  return {
    usuario: buscado,
    nombre,
    rol: 'Administrador',
  };
}

export async function listarUsuarios(): Promise<UsuarioApp[]> {
  exigirPermiso('gestionarUsuarios');
  const usuarios: UsuarioApp[] = [];
  let skipToken: string | undefined;
  do {
    const resultado = await Usuarios_AppService.getAll({
      maxPageSize: 500,
      ...(skipToken ? { skipToken } : {}),
    });
    const filas = exito(resultado, 'No se pudo cargar la lista de usuarios.');
    usuarios.push(...filas.map(mapUsuario));
    skipToken = resultado.skipToken;
  } while (skipToken);
  return usuarios.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function esUsuarioActual(usuario: UsuarioApp, sesion: SesionUsuario): boolean {
  return aMinusculas(usuario.usuario) === aMinusculas(sesion.usuario);
}

function contarAdministradoresActivos(usuarios: UsuarioApp[]): number {
  return usuarios.filter((u) => u.activo).length;
}

async function prepararCambio(id: string) {
  exigirPermiso('gestionarUsuarios');
  const sesion = leerSesion();
  if (!sesion) throw new PermisoDenegadoError('Su sesión no es válida. Inicie sesión de nuevo.');
  const usuarios = await listarUsuarios();
  const objetivo = usuarios.find((u) => u.id === id);
  if (!objetivo) {
    throw new ErrorDeValidacion('El usuario ya no existe. Actualice la lista.');
  }
  return { sesion, usuarios, objetivo, esPropio: esUsuarioActual(objetivo, sesion) };
}

export interface NuevoUsuario {
  usuario: string;
  nombre: string;
}

export async function crearUsuario(datos: NuevoUsuario): Promise<void> {
  exigirPermiso('gestionarUsuarios');
  const usuario = datos.usuario.trim();
  const nombre = datos.nombre.trim();
  if (!nombre) throw new ErrorDeValidacion('Escriba el nombre completo.');
  if (!usuario) throw new ErrorDeValidacion('Escriba la cuenta de correo corporativo (UPN).');
  if (/\s/.test(usuario)) {
    throw new ErrorDeValidacion('La cuenta de usuario no puede contener espacios.');
  }
  if (usuario.length > LONGITUD_MAXIMA || nombre.length > LONGITUD_MAXIMA) {
    throw new ErrorDeValidacion(`Los textos no pueden superar ${LONGITUD_MAXIMA} caracteres.`);
  }

  const existentes = exito(
    await Usuarios_AppService.getAll({
      filter: `Title eq '${escaparOData(usuario)}'`,
      top: 5,
    }),
    'No se pudo validar el nombre de usuario.'
  );
  if (existentes.some((registro) => aMinusculas(registro.Title ?? '') === aMinusculas(usuario))) {
    throw new ErrorDeValidacion('Ya existe un usuario con esa cuenta de Microsoft.');
  }

  exito(
    await Usuarios_AppService.create({
      Title: usuario,
      NombreCompleto: nombre,
      Rol: 'Administrador',
      Activo: true,
    }),
    'No se pudo crear el usuario.'
  );
}

export async function cambiarEstado(id: string, activo: boolean): Promise<void> {
  const { usuarios, esPropio } = await prepararCambio(id);
  if (esPropio && !activo) {
    throw new ErrorDeValidacion('No puede desactivarse a sí mismo.');
  }
  const restantes = contarAdministradoresActivos(
    usuarios.map((u) => (u.id === id ? { ...u, activo } : u))
  );
  if (restantes < 1) {
    throw new ErrorDeValidacion('Debe quedar al menos un administrador activo.');
  }
  exito(await Usuarios_AppService.update(id, { Activo: activo }), 'No se pudo cambiar el estado.');
}
