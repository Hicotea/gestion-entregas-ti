import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { UsuarioModal } from '../components/UsuarioModal';
import {
  cambiarEstado,
  crearUsuario,
  esErrorDePermisosLista,
  listarUsuarios,
  mensajeDeError,
  MENSAJE_SIN_PERMISO_LISTA,
} from '../data/usuarios';
import type { NuevoUsuario, UsuarioApp } from '../data/usuarios';

interface UsuariosPageProps {
  globalSearch: string;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
}

function iniciales(nombre: string): string {
  return (
    nombre
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte[0] ?? '')
      .join('')
      .toUpperCase() || '?'
  );
}

export function UsuariosPage({ globalSearch, onTriggerToast }: UsuariosPageProps) {
  const { sesion } = useAuth();
  const [usuarios, setUsuarios] = useState<UsuarioApp[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [avisoEscritura, setAvisoEscritura] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);

  useEffect(() => {
    let activo = true;
    listarUsuarios()
      .then((filas) => {
        if (!activo) return;
        setUsuarios(filas);
        setErrorCarga(null);
      })
      .catch((error: unknown) => {
        if (!activo) return;
        setUsuarios([]);
        setErrorCarga(
          esErrorDePermisosLista(error)
            ? 'Su cuenta no tiene permiso para consultar la lista Usuarios_App. Solicite acceso al propietario del sitio de SharePoint.'
            : mensajeDeError(error, 'No se pudo cargar la lista de usuarios. Intente de nuevo.')
        );
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, [version]);

  const recargar = () => {
    setCargando(true);
    setVersion((actual) => actual + 1);
  };

  const filtrados = useMemo(() => {
    const termino = globalSearch.trim().toLowerCase();
    if (!termino) return usuarios;
    return usuarios.filter((u) =>
      [u.nombre, u.usuario].join(' ').toLowerCase().includes(termino)
    );
  }, [usuarios, globalSearch]);

  const administradoresActivos = usuarios.filter((u) => u.activo).length;

  const esPropio = (u: UsuarioApp) =>
    !!sesion && u.usuario.toLowerCase() === sesion.usuario.toLowerCase();
  const esUltimoAdministrador = (u: UsuarioApp) =>
    u.activo && administradoresActivos <= 1;

  /** Ejecuta una escritura: informa el resultado y nunca rompe la pantalla. */
  const ejecutar = async (
    id: string | null,
    accion: () => Promise<void>,
    exito: { titulo: string; detalle: string; icono: string },
    falloPorDefecto: string
  ): Promise<string | null> => {
    if (id) setProcesandoId(id);
    try {
      await accion();
      setAvisoEscritura(null);
      onTriggerToast(exito.titulo, exito.detalle, exito.icono);
      recargar();
      return null;
    } catch (error) {
      const mensaje = mensajeDeError(error, falloPorDefecto);
      if (mensaje === MENSAJE_SIN_PERMISO_LISTA) setAvisoEscritura(mensaje);
      onTriggerToast('No se pudo completar la acción', mensaje, 'error');
      return mensaje;
    } finally {
      if (id) setProcesandoId(null);
    }
  };

  const handleCrear = (datos: NuevoUsuario) =>
    ejecutar(
      null,
      () => crearUsuario(datos),
      {
        titulo: 'Usuario creado',
        detalle: `${datos.nombre.trim()} ya puede acceder a la aplicación.`,
        icono: 'person_add',
      },
      'No se pudo crear el usuario.'
    );

  const handleCambiarEstado = (u: UsuarioApp) =>
    ejecutar(
      u.id,
      () => cambiarEstado(u.id, !u.activo),
      {
        titulo: u.activo ? 'Usuario desactivado' : 'Usuario activado',
        detalle: `${u.nombre} ${u.activo ? 'ya no puede' : 'ya puede'} acceder a la aplicación.`,
        icono: u.activo ? 'person_off' : 'how_to_reg',
      },
      'No se pudo cambiar el estado.'
    );

  return (
    <div className="flex flex-col w-full pb-margin-desktop">
      <section className="flex flex-col gap-space-lg mb-space-xl pt-space-md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-lg">
          <div className="flex flex-col min-w-0">
            <h1 className="font-display-lg text-display-lg text-brand-black tracking-tight font-bold">
              Usuarios
            </h1>
            <p className="font-body-base text-body-base text-on-surface-variant">
              Gestión de acceso mediante cuentas corporativas de Microsoft Entra ID
            </p>
          </div>
          <div className="flex items-center gap-space-md self-start xl:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setCreando(true)}
              className="inline-flex items-center gap-space-sm h-10 px-space-lg rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold transition-all duration-150 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">person_add</span>
              <span className="font-title-sm text-title-sm font-bold">Nuevo usuario</span>
            </button>
          </div>
        </div>
      </section>

      {avisoEscritura && (
        <div
          className="mb-space-lg p-4 bg-error-container text-on-error-container rounded-xl flex items-start gap-3"
          role="alert"
        >
          <span className="material-symbols-outlined text-[22px] shrink-0">lock</span>
          <div className="flex flex-col gap-0.5">
            <span className="font-title-sm text-title-sm font-semibold">Sin permiso de escritura</span>
            <span className="font-body-sm text-body-sm">{avisoEscritura}</span>
          </div>
        </div>
      )}

      <section className="bg-surface-container-lowest rounded-xl shadow-sm flex flex-col overflow-hidden border border-surface-container">
        <div className="p-space-md bg-surface-container-lowest flex items-center justify-between">
          <div className="flex items-center gap-space-md flex-wrap">
            <span className="font-title-md text-title-md text-on-surface tracking-tight">
              Usuarios autorizados
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label-caps text-label-caps text-on-surface-variant font-semibold">
              {filtrados.length === usuarios.length
                ? `${usuarios.length} ${usuarios.length === 1 ? 'usuario' : 'usuarios'}`
                : `${filtrados.length} de ${usuarios.length} usuarios`}
            </span>
          </div>
          <button
            type="button"
            onClick={recargar}
            className="p-1.5 rounded hover:bg-surface-container text-on-surface-variant transition-colors cursor-pointer"
            title="Actualizar lista"
            aria-label="Actualizar lista"
          >
            <span className="material-symbols-outlined text-[18px]">sync</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[750px]">
            <thead>
              <tr className="bg-surface-container-low text-brand-black font-bold font-label-caps text-label-caps uppercase tracking-wider border-b border-outline-variant/30">
                <th className="py-3.5 px-space-md">Nombre completo</th>
                <th className="py-3.5 px-space-md">Cuenta Microsoft (UPN)</th>
                <th className="py-3.5 px-space-md">Estado</th>
                <th className="py-3.5 px-space-md text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container">
              {cargando ? (
                <tr>
                  <td colSpan={4} className="py-12 px-space-md text-center text-on-surface-variant">
                    <div className="flex flex-col items-center gap-2">
                      <span className="material-symbols-outlined text-[32px] text-outline animate-spin">
                        progress_activity
                      </span>
                      <span className="font-title-sm text-title-sm">Cargando usuarios…</span>
                    </div>
                  </td>
                </tr>
              ) : errorCarga ? (
                <tr>
                  <td colSpan={4} className="py-12 px-space-md text-center text-on-surface-variant">
                    <div className="flex flex-col items-center gap-2">
                      <span className="material-symbols-outlined text-[32px] text-error">lock</span>
                      <span className="font-title-sm text-title-sm text-on-surface max-w-md">
                        {errorCarga}
                      </span>
                      <button
                        type="button"
                        onClick={recargar}
                        className="mt-1 px-3 py-1.5 rounded-lg bg-surface-container text-brand-black hover:bg-brand-green-50 hover:text-brand-green-dark border border-outline-variant/30 font-title-sm text-body-sm font-semibold transition-all cursor-pointer"
                      >
                        Reintentar
                      </button>
                    </div>
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 px-space-md text-center text-on-surface-variant">
                    <div className="flex flex-col items-center gap-2">
                      <span className="material-symbols-outlined text-[32px] text-outline">
                        search_off
                      </span>
                      <span className="font-title-sm text-title-sm text-brand-black font-semibold">
                        {usuarios.length === 0
                          ? 'Aún no hay usuarios autorizados'
                          : 'No se encontraron usuarios con la búsqueda actual'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filtrados.map((u) => {
                  const propio = esPropio(u);
                  const ultimoAdmin = esUltimoAdministrador(u);
                  const ocupado = procesandoId === u.id;
                  const bloqueaEstado = (propio && u.activo) || (ultimoAdmin && u.activo) || ocupado;
                  const motivoBloqueo = propio
                    ? 'No puede desactivar su propia cuenta'
                    : 'Debe quedar al menos un administrador activo';

                  return (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-surface-container-low/60"
                    >
                      <td className="py-space-md px-space-md">
                        <div className="flex items-center gap-space-md">
                          <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary font-title-sm text-[12px] font-semibold flex items-center justify-center shrink-0">
                            {iniciales(u.nombre)}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-title-sm text-title-sm text-on-surface font-semibold truncate">
                              {u.nombre}
                            </span>
                            {propio && (
                              <span className="font-body-sm text-body-sm text-outline">
                                Su cuenta en sesión
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-space-md px-space-md font-code-mono text-code-mono text-on-surface-variant">
                        {u.usuario}
                      </td>
                      <td className="py-space-md px-space-md">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label-caps text-label-caps font-semibold ${
                            u.activo
                              ? 'bg-brand-green-50 text-brand-green-dark border border-brand-green-dark/30'
                              : 'bg-surface-container text-on-surface-variant border border-outline-variant/30'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.activo ? 'bg-brand-green-dark' : 'bg-outline'
                            }`}
                          />
                          {u.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="py-space-md px-space-md">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleCambiarEstado(u)}
                            disabled={bloqueaEstado}
                            title={bloqueaEstado && !ocupado ? motivoBloqueo : u.activo ? 'Desactivar usuario' : 'Activar usuario'}
                            className={`h-8 px-3 rounded-lg font-title-sm text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              bloqueaEstado
                                ? 'bg-surface-container text-outline cursor-not-allowed'
                                : u.activo
                                  ? 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                                  : 'bg-brand-green text-brand-black hover:bg-brand-green-dark font-bold'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {u.activo ? 'person_off' : 'how_to_reg'}
                            </span>
                            <span>{u.activo ? 'Desactivar' : 'Activar'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {creando && (
        <UsuarioModal onClose={() => setCreando(false)} onSubmit={handleCrear} />
      )}
    </div>
  );
}
