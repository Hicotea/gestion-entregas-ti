/**
 * Servicio de solo lectura para consultar colaboradores desde el conector
 * Office 365 Users (Microsoft Entra ID) en Power Apps Code Apps.
 *
 * Reglas de privacidad y seguridad:
 * - Solo lectura: nunca ejecuta operaciones de escritura en Entra ID.
 * - Principio de minimización: solicita únicamente los campos necesarios mediante $select
 *   y no persiste teléfonos personales, fotos ni datos no utilizados por el formulario.
 * - Si el conector aún no está registrado en dataSourcesInfo o no está disponible para
 *   el usuario actual, el servicio degrada limpiamente a modo manual.
 */
import { getClient } from '@microsoft/power-apps/data';
import { dataSourcesInfo } from '../generated/dataSourcesInfo';
import {
  ErrorConector,
  esErrorColumnaInexistente,
  extraerCodigoHttp,
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from './errorConector';

export const MIN_CARACTERES_BUSQUEDA = 3;
export const DEBOUNCE_BUSQUEDA_MS = 300;
export const MAX_RESULTADOS_BUSQUEDA = 10;

/**
 * Campos mínimos solicitados a UserProfile_V2 (sin teléfonos personales ni datos ajenos al formulario).
 */
export const CAMPOS_SELECT_PERFIL =
  'id,displayName,mail,userPrincipalName,jobTitle,department,officeLocation,city,employeeId';

/**
 * Respaldo en caso de que el inquilino o conector rechace employeeId en $select.
 */
export const CAMPOS_SELECT_PERFIL_RESPALDO =
  'id,displayName,mail,userPrincipalName,jobTitle,department,officeLocation,city';

/**
 * Campos mínimos solicitados a Manager_V2.
 */
export const CAMPOS_SELECT_JEFE = 'id,displayName,mail,userPrincipalName';

export type EstadoConectorDirectorio = 'disponible' | 'no_configurado';

export interface ResultadoBusquedaColaborador {
  id: string;
  displayName: string;
  mail: string;
  userPrincipalName: string;
  correoPrincipal: string;
  jobTitle: string;
  department: string;
  officeLocation: string;
  city: string;
  iniciales: string;
  /** Vista previa efímera solo en memoria para el desplegable; nunca se guarda. */
  fotoPreviewUrl?: string;
}

export interface JefeColaborador {
  id: string;
  nombre: string;
  correo: string;
}

export interface PerfilColaboradorDirectorio {
  id: string;
  displayName: string;
  mail: string;
  userPrincipalName: string;
  correoPrincipal: string;
  jobTitle: string;
  department: string;
  officeLocation: string;
  city: string;
  employeeId: string;
  jefe: JefeColaborador | null;
}

export interface DatosAutollenadoColaborador {
  responsable: string;
  correo: string;
  cargo: string;
  departamento: string;
  sede: string;
  ubicacion: string;
  jefeNombre: string;
  correoJefe: string;
  responsableEntraId: string;
  responsableUPN: string;
  cedulaSugerida: string;
}

export interface DirectorioTransport {
  estaDisponible(): boolean;
  buscarUsuarios(termino: string, top: number): Promise<unknown>;
  obtenerPerfil(idOUrn: string, selectFields: string): Promise<unknown>;
  obtenerJefe(idOUrn: string, selectFields: string): Promise<unknown>;
  obtenerFoto?(idOUrn: string): Promise<string | undefined>;
}

export interface DirectorioService {
  readonly estado: EstadoConectorDirectorio;
  estaDisponible(): boolean;
  buscarColaboradores(
    termino: string,
    limite?: number
  ): Promise<ResultadoBusquedaColaborador[]>;
  obtenerPerfilCompleto(
    identificador: string,
    respaldoBusqueda?: ResultadoBusquedaColaborador
  ): Promise<PerfilColaboradorDirectorio>;
  obtenerFotoEfimera(identificador: string): Promise<string | undefined>;
}

interface ParametroApiInfo {
  name?: string;
  in?: string;
}

interface OperacionApiInfo {
  parameters?: ParametroApiInfo[];
}

interface DataSourceEntryInfo {
  apis?: Record<string, OperacionApiInfo>;
}

function leerCampoTexto(
  obj: Record<string, unknown>,
  ...claves: string[]
): string {
  for (const clave of claves) {
    const val = obj[clave];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

export function calcularInicialesColaborador(nombre: string): string {
  const limpio = nombre.trim();
  if (!limpio) return 'CO';
  const partes = limpio.split(/\s+/).filter(Boolean);
  if (partes.length >= 2) {
    return `${partes[0][0] ?? ''}${partes[1][0] ?? ''}`.toUpperCase() || 'CO';
  }
  return limpio.slice(0, 2).toUpperCase() || 'CO';
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function extraerListaUsuarios(respuesta: unknown): Record<string, unknown>[] {
  if (Array.isArray(respuesta)) {
    return respuesta.filter(esRegistro);
  }
  if (esRegistro(respuesta)) {
    if (Array.isArray(respuesta.value)) {
      return respuesta.value.filter(esRegistro);
    }
    if (Array.isArray(respuesta.data)) {
      return respuesta.data.filter(esRegistro);
    }
    if (esRegistro(respuesta.data) && Array.isArray(respuesta.data.value)) {
      return respuesta.data.value.filter(esRegistro);
    }
  }
  return [];
}

function normalizarResultadoBusqueda(
  raw: Record<string, unknown>
): ResultadoBusquedaColaborador | null {
  const id = leerCampoTexto(raw, 'id', 'Id');
  const displayName = leerCampoTexto(raw, 'displayName', 'DisplayName');
  const mail = leerCampoTexto(raw, 'mail', 'Mail');
  const userPrincipalName = leerCampoTexto(
    raw,
    'userPrincipalName',
    'UserPrincipalName'
  );
  const correoPrincipal = mail || userPrincipalName;

  if (!id && !displayName && !correoPrincipal) {
    return null;
  }

  return {
    id,
    displayName: displayName || correoPrincipal,
    mail,
    userPrincipalName,
    correoPrincipal,
    jobTitle: leerCampoTexto(raw, 'jobTitle', 'JobTitle'),
    department: leerCampoTexto(raw, 'department', 'Department'),
    officeLocation: leerCampoTexto(raw, 'officeLocation', 'OfficeLocation'),
    city: leerCampoTexto(raw, 'city', 'City'),
    iniciales: calcularInicialesColaborador(displayName || correoPrincipal),
  };
}

function normalizarJefe(respuesta: unknown): JefeColaborador | null {
  if (!esRegistro(respuesta)) return null;
  const origen = esRegistro(respuesta.data) ? respuesta.data : respuesta;
  const nombre = leerCampoTexto(origen, 'displayName', 'DisplayName');
  const mail = leerCampoTexto(origen, 'mail', 'Mail');
  const upn = leerCampoTexto(origen, 'userPrincipalName', 'UserPrincipalName');
  const correo = mail || upn;
  const id = leerCampoTexto(origen, 'id', 'Id');

  if (!nombre && !correo) {
    return null;
  }
  return {
    id,
    nombre: nombre || correo,
    correo,
  };
}

function esErrorSinJefe(error: unknown): boolean {
  const codigo = extraerCodigoHttp(error);
  if (codigo === '404') return true;
  const texto =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error ?? '');
  const low = texto.toLowerCase();
  return (
    low.includes('no manager') ||
    low.includes('resourcenotfound') ||
    low.includes('not found') ||
    low.includes('does not exist') ||
    low.includes('manager not found')
  );
}

function convertirFotoADataUrl(respuesta: unknown): string | undefined {
  if (typeof respuesta === 'string') {
    const limpio = respuesta.trim();
    if (!limpio) return undefined;
    if (limpio.startsWith('data:image/')) return limpio;
    if (/^[A-Za-z0-9+/=\s]+$/.test(limpio) && limpio.length > 32) {
      return `data:image/jpeg;base64,${limpio.replace(/\s+/g, '')}`;
    }
    return undefined;
  }
  if (esRegistro(respuesta)) {
    const content = leerCampoTexto(respuesta, '$content', 'content', 'body');
    const contentType =
      leerCampoTexto(respuesta, '$content-type', 'contentType') || 'image/jpeg';
    if (content && contentType.startsWith('image/')) {
      return `data:${contentType};base64,${content.replace(/\s+/g, '')}`;
    }
  }
  return undefined;
}

function detectarDataSourceOffice365Users(): {
  nombre: string;
  info: DataSourceEntryInfo;
} | null {
  const mapa = dataSourcesInfo as unknown as Record<
    string,
    DataSourceEntryInfo | undefined
  >;

  for (const [clave, info] of Object.entries(mapa)) {
    if (!info || typeof info !== 'object') continue;
    const apis = info.apis;
    if (
      clave.toLowerCase().includes('office365users') ||
      (apis && 'SearchUserV2' in apis)
    ) {
      return { nombre: clave, info };
    }
  }
  return null;
}

function resolverNombreParametro(
  info: DataSourceEntryInfo,
  operacion: string,
  candidatos: readonly string[],
  porDefecto: string
): string {
  const params = info.apis?.[operacion]?.parameters ?? [];
  for (const cand of candidatos) {
    const encontrado = params.find(
      (p) => p.name?.toLowerCase() === cand.toLowerCase()
    );
    if (encontrado?.name) {
      return encontrado.name;
    }
  }
  return porDefecto;
}

/**
 * Transporte real contra el host de Power Apps usando el conector Office 365 Users
 * registrado en dataSourcesInfo tras ejecutar `pac code add-data-source`.
 */
export function crearTransportPowerAppsDirectorio(): DirectorioTransport {
  const detectado = detectarDataSourceOffice365Users();
  if (!detectado) {
    return {
      estaDisponible: () => false,
      buscarUsuarios: () =>
        Promise.reject(
          new ErrorConector({
            codigoHttp: 'N/D',
            tipoError: 'Conector Office 365 Users no configurado',
            hora: extraerDetalleErrorConector(null, '', 'Office 365 Users').hora,
            mensajeUsuario:
              'El directorio corporativo no está configurado en esta aplicación. Puede continuar en modo manual.',
          })
        ),
      obtenerPerfil: () =>
        Promise.reject(
          new ErrorConector({
            codigoHttp: 'N/D',
            tipoError: 'Conector Office 365 Users no configurado',
            hora: extraerDetalleErrorConector(null, '', 'Office 365 Users').hora,
            mensajeUsuario:
              'El directorio corporativo no está configurado en esta aplicación. Puede continuar en modo manual.',
          })
        ),
      obtenerJefe: () => Promise.resolve(null),
    };
  }

  const client = getClient(dataSourcesInfo);
  const { nombre: tableName, info } = detectado;

  const ejecutar = async <TParams extends Record<string, unknown>>(
    operationName: string,
    parameters: TParams
  ): Promise<unknown> => {
    const res = await client.executeAsync<TParams, unknown>({
      connectorOperation: {
        tableName,
        operationName,
        parameters,
      },
    });
    if (!res.success) {
      throw res.error;
    }
    return res.data;
  };

  return {
    estaDisponible: () => true,
    async buscarUsuarios(termino: string, top: number): Promise<unknown> {
      const topLimite = Math.max(1, Math.min(MAX_RESULTADOS_BUSQUEDA, top));
      const paramTerm = resolverNombreParametro(
        info,
        'SearchUserV2',
        ['searchTerm', 'searchterm'],
        'searchTerm'
      );
      const paramTop = resolverNombreParametro(
        info,
        'SearchUserV2',
        ['top'],
        'top'
      );
      const paramReq = resolverNombreParametro(
        info,
        'SearchUserV2',
        ['isSearchTermRequired'],
        'isSearchTermRequired'
      );

      return ejecutar('SearchUserV2', {
        [paramTerm]: termino,
        [paramTop]: topLimite,
        [paramReq]: true,
      });
    },
    async obtenerPerfil(
      idOUrn: string,
      selectFields: string
    ): Promise<unknown> {
      const paramId = resolverNombreParametro(
        info,
        'UserProfile_V2',
        ['id', 'userId'],
        'id'
      );
      const paramSelect = resolverNombreParametro(
        info,
        'UserProfile_V2',
        ['$select', 'select', '_select'],
        '$select'
      );
      return ejecutar('UserProfile_V2', {
        [paramId]: idOUrn,
        [paramSelect]: selectFields,
      });
    },
    async obtenerJefe(idOUrn: string, selectFields: string): Promise<unknown> {
      const paramId = resolverNombreParametro(
        info,
        'Manager_V2',
        ['id', 'userId'],
        'id'
      );
      const paramSelect = resolverNombreParametro(
        info,
        'Manager_V2',
        ['$select', 'select', '_select'],
        '$select'
      );
      return ejecutar('Manager_V2', {
        [paramId]: idOUrn,
        [paramSelect]: selectFields,
      });
    },
    async obtenerFoto(idOUrn: string): Promise<string | undefined> {
      if (!info.apis || !('UserPhoto_V2' in info.apis)) {
        return undefined;
      }
      try {
        const paramId = resolverNombreParametro(
          info,
          'UserPhoto_V2',
          ['id', 'userId'],
          'id'
        );
        const data = await ejecutar('UserPhoto_V2', { [paramId]: idOUrn });
        return convertirFotoADataUrl(data);
      } catch {
        return undefined;
      }
    },
  };
}

/**
 * Mapea el perfil obtenido del directorio a los campos editables de Nueva Entrega.
 * - CENTRO_OPERATIVO nunca se autollena (no proviene del directorio).
 * - CORREO usa mail o userPrincipalName si mail está vacío.
 * - CC solo se sugiere si employeeId tiene valor.
 * - UBICACION solo se autollena si city existe.
 */
export function mapearPerfilAFormulario(
  perfil: PerfilColaboradorDirectorio
): DatosAutollenadoColaborador {
  return {
    responsable: perfil.displayName.trim(),
    correo: (perfil.mail || perfil.userPrincipalName).trim(),
    cargo: perfil.jobTitle.trim(),
    departamento: perfil.department.trim(),
    sede: perfil.officeLocation.trim(),
    ubicacion: perfil.city.trim(),
    jefeNombre: perfil.jefe?.nombre.trim() ?? '',
    correoJefe: perfil.jefe?.correo.trim() ?? '',
    responsableEntraId: perfil.id.trim(),
    responsableUPN: perfil.userPrincipalName.trim(),
    cedulaSugerida: perfil.employeeId.trim(),
  };
}

/**
 * Construye una instancia del servicio de directorio (admite transporte inyectable para pruebas).
 */
export function crearDirectorioService(
  transport: DirectorioTransport
): DirectorioService {
  const disponible = transport.estaDisponible();

  return {
    estado: disponible ? 'disponible' : 'no_configurado',
    estaDisponible: () => transport.estaDisponible(),

    async buscarColaboradores(
      termino: string,
      limite = MAX_RESULTADOS_BUSQUEDA
    ): Promise<ResultadoBusquedaColaborador[]> {
      const limpio = termino.trim();
      if (limpio.length < MIN_CARACTERES_BUSQUEDA) {
        return [];
      }
      if (!transport.estaDisponible()) {
        throw new ErrorConector(
          extraerDetalleErrorConector(
            new Error('Conector de directorio no disponible'),
            'El conector de directorio corporativo no está disponible. Puedes continuar ingresando los datos manualmente.',
            'Office 365 Users'
          )
        );
      }

      const tope = Math.max(1, Math.min(MAX_RESULTADOS_BUSQUEDA, limite));
      try {
        const respuesta = await transport.buscarUsuarios(limpio, tope);
        const lista = extraerListaUsuarios(respuesta);
        const resultados: ResultadoBusquedaColaborador[] = [];
        for (const item of lista) {
          const normalizado = normalizarResultadoBusqueda(item);
          if (normalizado) {
            resultados.push(normalizado);
          }
          if (resultados.length >= tope) break;
        }
        return resultados;
      } catch (error) {
        const detalle: DetalleErrorConector = extraerDetalleErrorConector(
          error,
          'No fue posible buscar colaboradores en el directorio. Puedes continuar en modo manual.',
          'Office 365 Users'
        );
        throw new ErrorConector(detalle);
      }
    },

    async obtenerPerfilCompleto(
      identificador: string,
      respaldoBusqueda?: ResultadoBusquedaColaborador
    ): Promise<PerfilColaboradorDirectorio> {
      const idLimpio = identificador.trim();
      if (!idLimpio) {
        throw new ErrorConector(
          extraerDetalleErrorConector(
            new Error('Identificador de colaborador vacío'),
            'No se pudo identificar el colaborador seleccionado.',
            'Office 365 Users'
          )
        );
      }

      if (!transport.estaDisponible()) {
        throw new ErrorConector(
          extraerDetalleErrorConector(
            new Error('Conector de directorio no disponible'),
            'El conector de directorio corporativo no está disponible. Puedes continuar ingresando los datos manualmente.',
            'Office 365 Users'
          )
        );
      }

      let perfilRaw: Record<string, unknown> = {};
      try {
        let respuestaPerfil: unknown;
        try {
          respuestaPerfil = await transport.obtenerPerfil(
            idLimpio,
            CAMPOS_SELECT_PERFIL
          );
        } catch (errPerfil) {
          // Algunos tenants restringen employeeId en $select; reintentar sin employeeId.
          if (esErrorColumnaInexistente(errPerfil)) {
            respuestaPerfil = await transport.obtenerPerfil(
              idLimpio,
              CAMPOS_SELECT_PERFIL_RESPALDO
            );
          } else {
            throw errPerfil;
          }
        }
        if (esRegistro(respuestaPerfil)) {
          perfilRaw = esRegistro(respuestaPerfil.data)
            ? respuestaPerfil.data
            : respuestaPerfil;
        }
      } catch (error) {
        const detalle = extraerDetalleErrorConector(
          error,
          'No se pudo consultar el perfil del colaborador en el directorio. Puedes editar o ingresar los datos manualmente.',
          'Office 365 Users'
        );
        throw new ErrorConector(detalle);
      }

      let jefe: JefeColaborador | null = null;
      try {
        const respuestaJefe = await transport.obtenerJefe(
          idLimpio,
          CAMPOS_SELECT_JEFE
        );
        jefe = normalizarJefe(respuestaJefe);
      } catch (errJefe) {
        // Sin jefe asignado en Entra ID (404 / No manager found) o sin permiso de lectura de jefe:
        // nunca bloquea la selección del colaborador.
        if (esErrorSinJefe(errJefe)) {
          jefe = null;
        } else {
          jefe = null;
        }
      }

      const id =
        leerCampoTexto(perfilRaw, 'id', 'Id') || respaldoBusqueda?.id || '';
      const displayName =
        leerCampoTexto(perfilRaw, 'displayName', 'DisplayName') ||
        respaldoBusqueda?.displayName ||
        '';
      const mail =
        leerCampoTexto(perfilRaw, 'mail', 'Mail') ||
        respaldoBusqueda?.mail ||
        '';
      const userPrincipalName =
        leerCampoTexto(perfilRaw, 'userPrincipalName', 'UserPrincipalName') ||
        respaldoBusqueda?.userPrincipalName ||
        '';
      const correoPrincipal = mail || userPrincipalName;

      return {
        id,
        displayName: displayName || correoPrincipal,
        mail,
        userPrincipalName,
        correoPrincipal,
        jobTitle:
          leerCampoTexto(perfilRaw, 'jobTitle', 'JobTitle') ||
          respaldoBusqueda?.jobTitle ||
          '',
        department:
          leerCampoTexto(perfilRaw, 'department', 'Department') ||
          respaldoBusqueda?.department ||
          '',
        officeLocation:
          leerCampoTexto(perfilRaw, 'officeLocation', 'OfficeLocation') ||
          respaldoBusqueda?.officeLocation ||
          '',
        city:
          leerCampoTexto(perfilRaw, 'city', 'City') ||
          respaldoBusqueda?.city ||
          '',
        employeeId: leerCampoTexto(perfilRaw, 'employeeId', 'EmployeeId'),
        jefe,
      };
    },

    async obtenerFotoEfimera(
      identificador: string
    ): Promise<string | undefined> {
      if (!transport.estaDisponible() || !transport.obtenerFoto) {
        return undefined;
      }
      try {
        return await transport.obtenerFoto(identificador);
      } catch {
        return undefined;
      }
    },
  };
}

export const directorioService: DirectorioService = crearDirectorioService(
  crearTransportPowerAppsDirectorio()
);
