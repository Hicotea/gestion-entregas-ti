/**
 * Modal integral para crear, editar, previsualizar, descargar en PDF y guardar
 * el "Acta de Habilitación de Puertos USB y/o Bluetooth y Aceptación de Responsabilidades",
 * con opción de adjuntar posteriormente el PDF firmado externamente (máx. 30 MB).
 */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CalendarClock,
  Download,
  FileCheck2,
  FileText,
  Laptop,
  Loader2,
  Lock,
  Printer,
  Save,
  ShieldCheck,
  Upload,
  User,
  X,
} from 'lucide-react';
import { VerDetallesError } from './ErrorBoundary';
import {
  SelectorColaboradorDirectorio,
  type ModoCapturaColaborador,
} from './SelectorColaboradorDirectorio';
import { VistaPreviaActaHabilitacion } from './VistaPreviaActaHabilitacion';
import {
  FORMATO_ACTA_HABILITACION,
  PERMISOS_HABILITACION_OPCIONES,
  PERMISO_OTRO,
  RESPONSABLE_TIC_ACTA_HABILITACION,
  TIPOS_VIGENCIA_HABILITACION,
  obtenerCargoResponsableTic,
  type ActaHabilitacion,
  type BorradorActaHabilitacion,
  type TipoVigenciaHabilitacion,
} from '../data/actaHabilitacionConstantes';
import { descargarPdf } from '../data/actaPdf';
import { descargarActaHabilitacionPdf } from '../data/actaHabilitacionPdf';
import {
  adjuntarPdfFirmadoActa,
  calcularSiguienteConsecutivo,
  cargarAdjuntosActa,
  consultarCargoJefeEnDirectorio,
  guardarActaHabilitacion,
  hoyIsoColombia,
  obtenerPdfAdjuntoActa,
  tienePdfFirmadoAdjunto,
  validarArchivoPdfFirmado,
} from '../services/actaHabilitacionService';
import {
  directorioService,
  mapearPerfilAFormulario,
  type PerfilColaboradorDirectorio,
} from '../services/directorioService';
import {
  ErrorConector,
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

type PestanaModalActa = 'datos' | 'vista-previa';

interface ModalActaHabilitacionProps {
  open: boolean;
  onClose: () => void;
  actaInicial?: ActaHabilitacion | null;
  actasExistentes?: ActaHabilitacion[];
  onGuardada?: (acta: ActaHabilitacion) => void;
  onTriggerToast?: (title: string, desc: string, icon?: string) => void;
}

interface TarjetaSeccionProps {
  icono: ReactNode;
  titulo: string;
  subtitulo?: string;
  badge?: ReactNode;
  children: ReactNode;
}

function TarjetaSeccion({
  icono,
  titulo,
  subtitulo,
  badge,
  children,
}: TarjetaSeccionProps) {
  return (
    <section
      className="flex flex-col gap-3 rounded-xl p-4"
      style={{
        backgroundColor: 'var(--surface)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 pb-4"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--brand-tint-bg)',
              color: 'var(--text-brand)',
            }}
          >
            {icono}
          </div>
          <div className="flex flex-col min-w-0">
            <h3 className="font-headline-sm text-[14px] font-bold text-on-surface leading-tight">
              {titulo}
            </h3>
            {subtitulo && (
              <span
                className="text-[11px] text-on-surface-variant"
                style={{ lineHeight: 1.35 }}
              >
                {subtitulo}
              </span>
            )}
          </div>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

function construirBorradorInicial(
  actaInicial: ActaHabilitacion | null | undefined
): BorradorActaHabilitacion {
  const hoyIso = hoyIsoColombia();
  if (actaInicial) {
    return {
      id: actaInicial.id,
      consecutivo: actaInicial.consecutivo,
      fechaEmision: actaInicial.fechaEmision || hoyIso,
      colaborador: actaInicial.colaborador,
      cedula: actaInicial.cedula,
      correoColaborador: actaInicial.correoColaborador,
      cargo: actaInicial.cargo,
      area: actaInicial.area,
      sede: actaInicial.sede,
      equipo: actaInicial.equipo,
      serial: actaInicial.serial,
      permisos: [...actaInicial.permisos],
      otroPermiso: actaInicial.otroPermiso,
      justificacion: actaInicial.justificacion,
      tipoVigencia: actaInicial.tipoVigencia,
      fechaInicio: actaInicial.fechaInicio || hoyIso,
      fechaFin: actaInicial.fechaFin,
      jefeNombre: actaInicial.jefeNombre,
      jefeCargo: actaInicial.jefeCargo,
      jefeCorreo: actaInicial.jefeCorreo,
      responsableTIC:
        actaInicial.responsableTIC.trim() ||
        RESPONSABLE_TIC_ACTA_HABILITACION.nombre,
    };
  }

  return {
    fechaEmision: hoyIso,
    colaborador: '',
    cedula: '',
    correoColaborador: '',
    cargo: '',
    area: '',
    sede: '',
    equipo: '',
    serial: '',
    permisos: [],
    otroPermiso: '',
    justificacion: '',
    tipoVigencia: 'Temporal',
    fechaInicio: hoyIso,
    fechaFin: '',
    jefeNombre: '',
    jefeCargo: '',
    jefeCorreo: '',
    responsableTIC: RESPONSABLE_TIC_ACTA_HABILITACION.nombre,
  };
}

export function ModalActaHabilitacion({
  open,
  onClose,
  actaInicial,
  actasExistentes = [],
  onGuardada,
  onTriggerToast,
}: ModalActaHabilitacionProps) {
  const [pestana, setPestana] = useState<PestanaModalActa>('datos');
  const [form, setForm] = useState<BorradorActaHabilitacion>(() =>
    construirBorradorInicial(actaInicial)
  );
  const [modoColaborador, setModoColaborador] =
    useState<ModoCapturaColaborador>(() =>
      actaInicial
        ? 'manual'
        : directorioService.estaDisponible()
          ? 'directorio'
          : 'manual'
    );
  const [colaboradorDirectorio, setColaboradorDirectorio] = useState<{
    nombre: string;
    upn: string;
  } | null>(null);
  const [fechaFinTocada, setFechaFinTocada] = useState(false);
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [adjuntos, setAdjuntos] = useState(actaInicial?.adjuntos ?? []);
  const [cargandoAdjuntos, setCargandoAdjuntos] = useState(false);
  const [subiendoPdf, setSubiendoPdf] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [erroresValidacion, setErroresValidacion] = useState<string[]>([]);
  const [errorDetalle, setErrorDetalle] = useState<DetalleErrorConector | null>(
    null
  );
  const [cargandoJefeCargo, setCargandoJefeCargo] = useState(false);
  const inputPdfRef = useRef<HTMLInputElement | null>(null);
  const secuenciaJefeCargoRef = useRef(0);
  const jefeCargoEditadoManualRef = useRef(false);

  // Cerrar con tecla Escape (sin interferir con el desplegable del directorio)
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (
        ev.key !== 'Escape' ||
        ev.defaultPrevented ||
        guardando ||
        subiendoPdf
      ) {
        return;
      }
      if (document.querySelector('[role="listbox"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, guardando, subiendoPdf, onClose]);

  // Cargar adjuntos (PDF firmado opcional) desde SharePoint al abrir un acta existente
  useEffect(() => {
    if (!open || !actaInicial?.id) return;
    let vivo = true;
    const cargar = async () => {
      setCargandoAdjuntos(true);
      const lista = await cargarAdjuntosActa(actaInicial.id);
      if (!vivo) return;
      setAdjuntos(lista);
      setCargandoAdjuntos(false);
    };
    void cargar();
    return () => {
      vivo = false;
    };
  }, [open, actaInicial]);

  const consecutivoMostrado = useMemo(() => {
    if (form.consecutivo?.trim()) return form.consecutivo.trim();
    return calcularSiguienteConsecutivo(actasExistentes);
  }, [form.consecutivo, actasExistentes]);

  const actaParaVistaPrevia: ActaHabilitacion = useMemo(
    () => ({
      id: form.id ?? '',
      consecutivo: consecutivoMostrado,
      fechaEmision:
        form.fechaEmision || actaInicial?.fechaEmision || hoyIsoColombia(),
      colaborador: form.colaborador,
      cedula: form.cedula,
      correoColaborador: form.correoColaborador,
      cargo: form.cargo,
      area: form.area,
      sede: form.sede,
      equipo: form.equipo,
      serial: form.serial,
      permisos: form.permisos,
      otroPermiso: form.otroPermiso,
      justificacion: form.justificacion,
      tipoVigencia: form.tipoVigencia,
      fechaInicio: form.fechaInicio,
      fechaFin: form.fechaFin,
      jefeNombre: form.jefeNombre,
      jefeCargo: form.jefeCargo.trim(),
      jefeCorreo: form.jefeCorreo,
      responsableTIC:
        form.responsableTIC.trim() || RESPONSABLE_TIC_ACTA_HABILITACION.nombre,
      tieneAdjuntos:
        adjuntos.length > 0 || Boolean(actaInicial?.tieneAdjuntos),
      adjuntos,
    }),
    [
      form,
      consecutivoMostrado,
      actaInicial?.fechaEmision,
      actaInicial?.tieneAdjuntos,
      adjuntos,
    ]
  );

  const pdfFirmadoAdjunto = useMemo(
    () =>
      adjuntos.find((a) => a.nombre.toLowerCase().endsWith('.pdf')) ?? null,
    [adjuntos]
  );

  const errorFechaFinCampo = useMemo(() => {
    if (form.tipoVigencia !== 'Temporal') return null;
    if (
      form.fechaFin.trim() &&
      form.fechaInicio.trim() &&
      form.fechaFin < form.fechaInicio
    ) {
      return 'La fecha de fin no puede ser anterior a la fecha de inicio.';
    }
    if (!form.fechaFin.trim() && (fechaFinTocada || intentoGuardar)) {
      return 'La fecha de fin es obligatoria para vigencia temporal.';
    }
    return null;
  }, [
    form.tipoVigencia,
    form.fechaInicio,
    form.fechaFin,
    fechaFinTocada,
    intentoGuardar,
  ]);

  if (!open || typeof document === 'undefined') return null;

  const nombreResponsableTic =
    form.responsableTIC.trim() || RESPONSABLE_TIC_ACTA_HABILITACION.nombre;
  const esResponsableTicVigente =
    nombreResponsableTic.toLowerCase() ===
    RESPONSABLE_TIC_ACTA_HABILITACION.nombre.toLowerCase();
  const cargoResponsableTic = obtenerCargoResponsableTic(nombreResponsableTic);
  const tienePdfFirmado = tienePdfFirmadoAdjunto(
    adjuntos,
    actaInicial?.tieneAdjuntos
  );
  const ocupado = guardando || subiendoPdf;

  const togglePermiso = (permiso: string) => {
    setForm((prev) => {
      const existe = prev.permisos.includes(permiso);
      const siguientes = existe
        ? prev.permisos.filter((p) => p !== permiso)
        : [...prev.permisos, permiso];
      return {
        ...prev,
        permisos: siguientes,
        otroPermiso:
          permiso === PERMISO_OTRO && existe ? '' : prev.otroPermiso,
      };
    });
  };

  const validarFormulario = (): string[] => {
    const errores: string[] = [];
    if (!form.colaborador.trim()) {
      errores.push('El nombre del colaborador es obligatorio.');
    }
    if (!form.cedula.trim()) {
      errores.push('La cédula del colaborador es obligatoria.');
    }
    if (form.permisos.length === 0) {
      errores.push(
        'Selecciona al menos un permiso solicitado (USB, Bluetooth u Otro).'
      );
    }
    if (form.permisos.includes(PERMISO_OTRO) && !form.otroPermiso.trim()) {
      errores.push('Especifica el detalle del permiso en el campo "Otro".');
    }
    if (!form.justificacion.trim()) {
      errores.push('La justificación es obligatoria.');
    }
    if (form.tipoVigencia === 'Temporal') {
      if (!form.fechaInicio.trim() || !form.fechaFin.trim()) {
        errores.push(
          'Para vigencia temporal debes indicar fecha de inicio y fecha de fin.'
        );
      } else if (form.fechaFin < form.fechaInicio) {
        errores.push(
          'La fecha de fin no puede ser anterior a la fecha de inicio.'
        );
      }
    }
    if (!form.jefeNombre.trim()) {
      errores.push('Indica el nombre del jefe inmediato que autoriza.');
    }
    return errores;
  };

  const handleGuardarActa = async () => {
    setIntentoGuardar(true);
    const errores = validarFormulario();
    if (errores.length > 0) {
      setErroresValidacion(errores);
      return;
    }

    setErroresValidacion([]);
    setErrorDetalle(null);
    setGuardando(true);

    try {
      const guardada = await guardarActaHabilitacion(form, {
        actasExistentes,
      });

      setForm((prev) => ({
        ...prev,
        id: guardada.id,
        consecutivo: guardada.consecutivo,
        fechaEmision: guardada.fechaEmision || prev.fechaEmision,
      }));
      if (guardada.adjuntos) {
        setAdjuntos(guardada.adjuntos);
      }
      onGuardada?.(guardada);
      onTriggerToast?.(
        `Acta ${guardada.consecutivo} guardada`,
        'Los datos del acta se guardaron en SharePoint.',
        'verified_user'
      );
    } catch (err) {
      setErrorDetalle(
        err instanceof ErrorConector
          ? err.detalle
          : extraerDetalleErrorConector(
              err,
              'No se pudo guardar el acta de habilitación en SharePoint.',
              'SharePoint'
            )
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleSeleccionarPdfFirmado = async (
    ev: ChangeEvent<HTMLInputElement>
  ) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = '';
    if (!archivo) return;

    const errorArchivo = validarArchivoPdfFirmado(archivo);
    if (errorArchivo) {
      setErroresValidacion([errorArchivo]);
      return;
    }

    setErroresValidacion([]);
    setErrorDetalle(null);
    setSubiendoPdf(true);

    try {
      let idActual = form.id;
      let consecutivoActual = form.consecutivo?.trim() || consecutivoMostrado;
      let fechaEmisionActual = form.fechaEmision || hoyIsoColombia();

      // Si el acta aún no existe en SharePoint, validarla y guardarla primero para obtener su ID
      if (!idActual || !/^\d+$/.test(idActual)) {
        setIntentoGuardar(true);
        const errores = validarFormulario();
        if (errores.length > 0) {
          setErroresValidacion(errores);
          setSubiendoPdf(false);
          return;
        }
        const creada = await guardarActaHabilitacion(form, { actasExistentes });
        idActual = creada.id;
        consecutivoActual = creada.consecutivo;
        fechaEmisionActual = creada.fechaEmision || fechaEmisionActual;
        setForm((prev) => ({
          ...prev,
          id: creada.id,
          consecutivo: creada.consecutivo,
          fechaEmision: fechaEmisionActual,
        }));
      }

      const nuevosAdjuntos = await adjuntarPdfFirmadoActa(
        idActual,
        consecutivoActual,
        archivo
      );
      setAdjuntos(nuevosAdjuntos);

      onGuardada?.({
        ...actaParaVistaPrevia,
        id: idActual,
        consecutivo: consecutivoActual,
        fechaEmision: fechaEmisionActual,
        tieneAdjuntos: nuevosAdjuntos.length > 0,
        adjuntos: nuevosAdjuntos,
      });
      onTriggerToast?.(
        'PDF firmado adjunto',
        `Se adjuntó el PDF firmado al acta ${consecutivoActual}.`,
        'picture_as_pdf'
      );
    } catch (err) {
      setErrorDetalle(
        err instanceof ErrorConector
          ? err.detalle
          : extraerDetalleErrorConector(
              err,
              'No se pudo adjuntar el PDF del acta firmada en SharePoint.',
              'SharePoint'
            )
      );
    } finally {
      setSubiendoPdf(false);
    }
  };

  const handleDescargarPdf = async () => {
    setExportandoPdf(true);
    setErrorDetalle(null);
    try {
      await descargarActaHabilitacionPdf(actaParaVistaPrevia);
      onTriggerToast?.(
        'PDF generado',
        `Se descargó ${consecutivoMostrado}.pdf listo para firma fuera de la app.`,
        'picture_as_pdf'
      );
    } catch (err) {
      setErrorDetalle(
        err instanceof ErrorConector
          ? err.detalle
          : extraerDetalleErrorConector(
              err,
              'No se pudo generar el PDF del acta de habilitación.',
              'PDF'
            )
      );
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleDescargarPdfFirmado = async () => {
    if (!form.id) return;
    setExportandoPdf(true);
    setErrorDetalle(null);
    try {
      const pdfAdjunto = await obtenerPdfAdjuntoActa(actaParaVistaPrevia);
      if (!pdfAdjunto) {
        onTriggerToast?.(
          'Sin PDF firmado',
          'Esta acta no tiene un PDF firmado adjunto en SharePoint.',
          'info'
        );
        return;
      }
      descargarPdf(pdfAdjunto.bytes, pdfAdjunto.nombre);
      onTriggerToast?.(
        'PDF firmado descargado',
        `Se recuperó ${pdfAdjunto.nombre} desde SharePoint.`,
        'picture_as_pdf'
      );
    } catch (err) {
      setErrorDetalle(
        err instanceof ErrorConector
          ? err.detalle
          : extraerDetalleErrorConector(
              err,
              'No se pudo recuperar el PDF firmado desde SharePoint.',
              'SharePoint'
            )
      );
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleSeleccionarColaboradorDirectorio = (
    perfil: PerfilColaboradorDirectorio
  ) => {
    const mapeo = mapearPerfilAFormulario(perfil);
    const solicitudId = ++secuenciaJefeCargoRef.current;
    jefeCargoEditadoManualRef.current = false;

    setColaboradorDirectorio({
      nombre: mapeo.responsable,
      upn: mapeo.responsableUPN || mapeo.correo,
    });
    setForm((prev) => ({
      ...prev,
      colaborador: mapeo.responsable,
      cedula: mapeo.cedulaSugerida || '',
      correoColaborador: mapeo.correo,
      cargo: mapeo.cargo,
      area: mapeo.departamento,
      sede: mapeo.sede || mapeo.ubicacion,
      jefeNombre: mapeo.jefeNombre,
      jefeCargo: '',
      jefeCorreo: mapeo.correoJefe,
    }));

    const colaboradorIdOUrn =
      perfil.userPrincipalName || perfil.id || perfil.correoPrincipal;
    const jefeIdOUrn =
      perfil.jefe?.id || perfil.jefe?.correo || mapeo.correoJefe;
    const tieneJefe = Boolean(
      perfil.jefe || mapeo.jefeNombre || mapeo.correoJefe
    );

    if (!tieneJefe || (!colaboradorIdOUrn && !jefeIdOUrn)) {
      setCargandoJefeCargo(false);
      return;
    }

    setCargandoJefeCargo(true);
    void consultarCargoJefeEnDirectorio({
      colaboradorIdOUrn,
      jefeIdOUrn,
    })
      .then((cargoJefe) => {
        if (secuenciaJefeCargoRef.current !== solicitudId) return;
        setCargandoJefeCargo(false);
        if (jefeCargoEditadoManualRef.current) return;
        setForm((prev) => ({
          ...prev,
          jefeCargo: cargoJefe,
        }));
      })
      .catch(() => {
        if (secuenciaJefeCargoRef.current !== solicitudId) return;
        setCargandoJefeCargo(false);
      });
  };

  const handleCambiarModoColaborador = (nuevoModo: ModoCapturaColaborador) => {
    setModoColaborador(nuevoModo);
    if (nuevoModo === 'manual') {
      secuenciaJefeCargoRef.current += 1;
      setCargandoJefeCargo(false);
      setColaboradorDirectorio(null);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acta de habilitación de dispositivos"
      className="ui-overlay"
      style={{
        zIndex: 9990,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        padding: '16px',
        backgroundColor: 'rgba(20, 26, 23, 0.58)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        className="ui-modal"
        style={{
          maxWidth: '1100px',
          width: '100%',
          maxHeight: 'calc(100dvh - 32px)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          backgroundColor: 'var(--bg)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--shadow-xl)',
        }}
      >
        <input
          ref={inputPdfRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(ev) => void handleSeleccionarPdfFirmado(ev)}
        />

        {/* Cabecera fija del modal (no se imprime) */}
        <header
          className="acta-habilitacion-no-print px-5 py-3 flex items-start justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--surface)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="min-w-0 flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-code-mono text-[12px] font-bold px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-action border border-brand-green-dark/30">
                {consecutivoMostrado}
              </span>
            </div>
            <h2 className="font-headline-sm text-[17px] font-bold text-on-surface truncate">
              Acta de habilitación de dispositivos (USB / Bluetooth)
            </h2>
            <p className="text-[12px] text-on-surface-variant">
              {FORMATO_ACTA_HABILITACION.referenciaPolitica}
            </p>
          </div>

          <button
            type="button"
            disabled={ocupado}
            onClick={onClose}
            aria-label="Cerrar modal de acta de habilitación"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </header>

        {/* Barra fija de pestañas (no se imprime) */}
        <div
          role="tablist"
          aria-label="Secciones del acta de habilitación"
          className="acta-habilitacion-no-print px-5 pt-2 flex flex-wrap gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--surface)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          {[
            { id: 'datos' as const, label: '1. Datos y solicitud', icon: FileText },
            {
              id: 'vista-previa' as const,
              label: '2. Vista previa y PDF',
              icon: Printer,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const activa = pestana === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => setPestana(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-bold transition-colors cursor-pointer ${
                  activa
                    ? 'text-brand-green-action bg-brand-green-50 rounded-t-lg'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                style={{
                  borderBottom: activa
                    ? '2px solid var(--brand-green-dark)'
                    : '2px solid transparent',
                }}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Cuerpo con scroll exclusivo */}
        <div
          className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--bg)' }}
        >
          {erroresValidacion.length > 0 && (
            <div
              role="alert"
              className="acta-habilitacion-no-print rounded-xl border border-error/30 bg-error-container px-4 py-3 text-[12px] text-on-error-container flex items-start gap-2"
            >
              <AlertCircle size={16} className="text-error shrink-0 mt-0.5" />
              <ul className="flex flex-col gap-0.5">
                {erroresValidacion.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {errorDetalle && (
            <div
              role="alert"
              className="acta-habilitacion-no-print rounded-xl border border-error/30 bg-error-container px-4 py-3 text-[12px] text-on-error-container flex flex-col gap-1"
            >
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="text-error shrink-0 mt-0.5" />
                <span>{errorDetalle.mensajeUsuario}</span>
              </div>
              <VerDetallesError detalle={errorDetalle} />
            </div>
          )}

          {/* PESTAÑA 1: DATOS Y SOLICITUD (2 columnas en pantallas anchas) */}
          {pestana === 'datos' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* COLUMNA IZQUIERDA: 1. Colaborador + 2. Equipo (opcional) */}
              <div className="flex flex-col gap-4">
                <TarjetaSeccion
                  icono={<User size={18} />}
                  titulo="1. Colaborador"
                  subtitulo="Busca en Entra ID o ingresa los datos manualmente"
                  badge={
                    colaboradorDirectorio ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-brand-green-50 border border-brand-green-dark/30 text-brand-green-action text-[11px] font-semibold shrink-0">
                        Desde el directorio
                      </span>
                    ) : undefined
                  }
                >
                  <SelectorColaboradorDirectorio
                    modo={modoColaborador}
                    onCambiarModo={handleCambiarModoColaborador}
                    onSeleccionarColaborador={handleSeleccionarColaboradorDirectorio}
                    colaboradorSeleccionadoNombre={colaboradorDirectorio?.nombre}
                    colaboradorSeleccionadoUPN={colaboradorDirectorio?.upn}
                    disabled={ocupado}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { k: 'colaborador' as const, label: 'Nombre completo *', placeholder: 'Nombre del colaborador' },
                      { k: 'cedula' as const, label: 'Cédula / CC *', placeholder: 'Ingresar manualmente si no aparece' },
                      { k: 'correoColaborador' as const, label: 'Correo corporativo', placeholder: 'usuario@example.com' },
                      { k: 'cargo' as const, label: 'Cargo', placeholder: 'Cargo actual' },
                      { k: 'area' as const, label: 'Área / Departamento', placeholder: 'Área o dirección' },
                      { k: 'sede' as const, label: 'Sede', placeholder: 'Sede operativa' },
                    ].map((f) => (
                      <label key={f.k} className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                          {f.label}
                        </span>
                        <input
                          type="text"
                          value={form[f.k]}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, [f.k]: e.target.value }))
                          }
                          placeholder={f.placeholder}
                          className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>

                  {/* Jefe inmediato */}
                  <div
                    className="pt-3 flex flex-col gap-2"
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                  >
                    <span className="text-[11px] font-bold uppercase text-on-surface-variant">
                      Jefe inmediato que autoriza
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                          Jefe inmediato *
                        </span>
                        <input
                          type="text"
                          value={form.jefeNombre}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              jefeNombre: e.target.value,
                            }))
                          }
                          placeholder="Nombre del jefe directo"
                          className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-on-surface-variant flex items-center justify-between gap-2">
                          <span>Cargo del jefe</span>
                          {cargandoJefeCargo && (
                            <span className="inline-flex items-center gap-1 font-normal normal-case text-brand-green-action">
                              <Loader2 size={11} className="animate-spin" />
                              Consultando…
                            </span>
                          )}
                        </span>
                        <input
                          type="text"
                          value={form.jefeCargo}
                          onChange={(e) => {
                            jefeCargoEditadoManualRef.current = true;
                            setForm((prev) => ({
                              ...prev,
                              jefeCargo: e.target.value,
                            }));
                          }}
                          placeholder="Ej. Director de Tecnología (opcional)"
                          className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                        />
                      </label>
                    </div>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                        Correo del jefe
                      </span>
                      <input
                        type="email"
                        value={form.jefeCorreo}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            jefeCorreo: e.target.value,
                          }))
                        }
                        placeholder="jefe@example.com"
                        className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Responsable TIC fijo (solo lectura) */}
                  <div
                    className="rounded-lg p-3 flex items-start gap-2"
                    style={{
                      backgroundColor: 'var(--bg)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Lock
                      size={15}
                      className="text-on-surface-variant shrink-0 mt-0.5"
                    />
                    <div className="min-w-0 flex flex-col gap-0.5 text-[12px]">
                      <span
                        className="font-bold uppercase text-on-surface-variant"
                        style={{ fontSize: '10px' }}
                      >
                        Responsable TIC que habilita (solo lectura)
                      </span>
                      <span className="font-bold text-on-surface">
                        {nombreResponsableTic}
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        {cargoResponsableTic}
                        {esResponsableTicVigente
                          ? ` · ${RESPONSABLE_TIC_ACTA_HABILITACION.correo}`
                          : ''}
                      </span>
                    </div>
                  </div>
                </TarjetaSeccion>

                <TarjetaSeccion
                  icono={<Laptop size={18} />}
                  titulo="2. Equipo (opcional)"
                  subtitulo="Identificación básica del equipo donde se habilita el permiso"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                        Nombre del equipo
                      </span>
                      <input
                        type="text"
                        value={form.equipo}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            equipo: e.target.value,
                          }))
                        }
                        placeholder="Ej. Portátil Dell / AF1001_USUARIO"
                        className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                        Serial / Placa
                      </span>
                      <input
                        type="text"
                        value={form.serial}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            serial: e.target.value,
                          }))
                        }
                        placeholder="Ej. SN-12345 / AF1001"
                        className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] font-code-mono text-on-surface focus:border-brand-green-dark focus:outline-none"
                      />
                    </label>
                  </div>
                </TarjetaSeccion>
              </div>

              {/* COLUMNA DERECHA: 3. Permisos + 4. Vigencia + 5. Justificación + 6. PDF firmado (opcional) */}
              <div className="flex flex-col gap-4">
                <TarjetaSeccion
                  icono={<ShieldCheck size={18} />}
                  titulo="3. Permisos solicitados *"
                  subtitulo="Selecciona uno o varios puertos / dispositivos requeridos"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PERMISOS_HABILITACION_OPCIONES.map((permiso) => {
                      const checked = form.permisos.includes(permiso);
                      return (
                        <label
                          key={permiso}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-brand-green-50 border-brand-green-dark/40 text-on-surface font-semibold'
                              : 'bg-white border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermiso(permiso)}
                            className="w-4 h-4 shrink-0"
                            style={{ accentColor: 'var(--brand-action-bg)' }}
                          />
                          <span
                            className="text-[12px]"
                            style={{ lineHeight: 1.35 }}
                          >
                            {permiso}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {form.permisos.includes(PERMISO_OTRO) && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                        Especificar otro permiso *
                      </span>
                      <input
                        type="text"
                        value={form.otroPermiso}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            otroPermiso: e.target.value,
                          }))
                        }
                        placeholder="Describe el dispositivo o permiso requerido..."
                        className="h-9 px-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                      />
                    </label>
                  )}
                </TarjetaSeccion>

                <TarjetaSeccion
                  icono={<CalendarClock size={18} />}
                  titulo="4. Vigencia *"
                  subtitulo="Define si el permiso es temporal o indefinido en el cargo"
                >
                  <div className="flex flex-col gap-2">
                    {TIPOS_VIGENCIA_HABILITACION.map((tipo) => (
                      <label
                        key={tipo}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer text-[13px] transition-colors ${
                          form.tipoVigencia === tipo
                            ? 'bg-brand-green-50 border-brand-green-dark/40 font-semibold text-on-surface'
                            : 'bg-white border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                        }`}
                      >
                        <input
                          type="radio"
                          name="tipoVigenciaHabilitacion"
                          checked={form.tipoVigencia === tipo}
                          onChange={() => {
                            setForm((prev) => ({
                              ...prev,
                              tipoVigencia: tipo as TipoVigenciaHabilitacion,
                            }));
                            if (tipo !== 'Temporal') {
                              setFechaFinTocada(false);
                            }
                          }}
                          style={{ accentColor: 'var(--brand-action-bg)' }}
                        />
                        <span>{tipo}</span>
                      </label>
                    ))}
                  </div>

                  {form.tipoVigencia === 'Temporal' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                          Fecha inicio *
                        </span>
                        <input
                          type="date"
                          value={form.fechaInicio}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              fechaInicio: e.target.value,
                            }))
                          }
                          className="h-9 px-2 rounded-lg border border-outline-variant bg-white text-[12px] text-on-surface focus:border-brand-green-dark focus:outline-none"
                        />
                      </label>
                      <div className="flex flex-col gap-1">
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] font-semibold uppercase text-on-surface-variant">
                            Fecha fin *
                          </span>
                          <input
                            type="date"
                            value={form.fechaFin}
                            min={form.fechaInicio || undefined}
                            aria-invalid={Boolean(errorFechaFinCampo)}
                            onBlur={() => setFechaFinTocada(true)}
                            onChange={(e) => {
                              setFechaFinTocada(true);
                              setForm((prev) => ({
                                ...prev,
                                fechaFin: e.target.value,
                              }));
                            }}
                            className="h-9 px-2 rounded-lg border bg-white text-[12px] text-on-surface focus:outline-none"
                            style={{
                              borderColor: errorFechaFinCampo
                                ? 'var(--status-error-border)'
                                : 'var(--border)',
                            }}
                          />
                        </label>
                        {errorFechaFinCampo ? (
                          <span
                            role="alert"
                            className="text-[11px] font-semibold flex items-start gap-1"
                            style={{ color: 'var(--status-error-text)' }}
                          >
                            <AlertCircle size={13} className="shrink-0 mt-0.5" />
                            <span>{errorFechaFinCampo}</span>
                          </span>
                        ) : !form.fechaFin.trim() ? (
                          <span className="text-[11px] text-on-surface-variant">
                            Obligatoria para vigencia temporal.
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )}
                </TarjetaSeccion>

                <TarjetaSeccion
                  icono={<FileText size={18} />}
                  titulo="5. Justificación laboral *"
                  subtitulo="Motivo operativo por el cual se requiere habilitar el acceso"
                >
                  <textarea
                    rows={4}
                    value={form.justificacion}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        justificacion: e.target.value,
                      }))
                    }
                    placeholder="Indica el motivo operativo que requiere habilitar el puerto USB o Bluetooth..."
                    className="w-full p-3 rounded-lg border border-outline-variant bg-white text-[13px] text-on-surface focus:border-brand-green-dark focus:outline-none resize-none"
                  />
                </TarjetaSeccion>

                <TarjetaSeccion
                  icono={<FileCheck2 size={18} />}
                  titulo="6. Acta firmada en PDF (opcional)"
                  subtitulo="Si ya cuentas con el documento firmado fuera de la app, adjúntalo aquí (solo .pdf, máx. 30 MB)"
                  badge={
                    tienePdfFirmado ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-brand-green-50 border border-brand-green-dark/30 text-brand-green-action text-[11px] font-semibold shrink-0">
                        PDF firmado adjunto
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant border border-outline-variant/60 text-[11px] font-medium shrink-0">
                        Sin PDF firmado
                      </span>
                    )
                  }
                >
                  {cargandoAdjuntos ? (
                    <div className="flex items-center gap-2 text-[12px] text-primary font-medium">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Consultando adjuntos en SharePoint…</span>
                    </div>
                  ) : pdfFirmadoAdjunto || tienePdfFirmado ? (
                    <div
                      className="rounded-lg p-3 flex flex-wrap items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--brand-tint-bg)',
                        border: '1px solid var(--brand-tint-border)',
                      }}
                    >
                      <span className="font-code-mono text-[12px] font-bold text-on-surface truncate">
                        {pdfFirmadoAdjunto?.nombre ||
                          `${consecutivoMostrado}_firmada.pdf`}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={exportandoPdf || ocupado}
                          onClick={() => void handleDescargarPdfFirmado()}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-brand-green-dark/30 bg-white hover:bg-surface-container text-[12px] font-bold text-brand-green-action cursor-pointer disabled:opacity-50"
                        >
                          {exportandoPdf ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Download size={13} />
                          )}
                          <span>Descargar PDF firmado</span>
                        </button>
                        <button
                          type="button"
                          disabled={ocupado}
                          onClick={() => inputPdfRef.current?.click()}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer disabled:opacity-50"
                        >
                          {subiendoPdf ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Upload size={13} />
                          )}
                          <span>Reemplazar PDF</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] text-on-surface-variant">
                        Acción opcional para resguardar el acta firmada en SharePoint.
                      </span>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => inputPdfRef.current?.click()}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {subiendoPdf ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Upload size={14} />
                        )}
                        <span>
                          {subiendoPdf ? 'Adjuntando…' : 'Adjuntar acta firmada'}
                        </span>
                      </button>
                    </div>
                  )}
                </TarjetaSeccion>
              </div>
            </div>
          )}

          {/* PESTAÑA 2: VISTA PREVIA IMPRIMIBLE */}
          {pestana === 'vista-previa' && (
            <div className="flex flex-col gap-3">
              <div
                className="acta-habilitacion-no-print flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2"
                style={{
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--shadow-xs)',
                }}
              >
                <span className="text-[12px] text-on-surface-variant">
                  Vista previa oficial (hoja Carta · lista para imprimir o enviar por correo para firma externa).
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>Imprimir vista previa</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportandoPdf}
                    onClick={() => void handleDescargarPdf()}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-brand-green hover:bg-brand-green-dark text-brand-black border border-brand-green-dark/30 text-[12px] font-bold shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {exportandoPdf ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    <span>Descargar PDF</span>
                  </button>
                </div>
              </div>

              <VistaPreviaActaHabilitacion acta={actaParaVistaPrevia} />
            </div>
          )}
        </div>

        {/* Pie fijo del modal (no se imprime) */}
        <footer
          className="acta-habilitacion-no-print px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--surface)',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportandoPdf}
              onClick={() => void handleDescargarPdf()}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer disabled:opacity-50"
            >
              {exportandoPdf ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => inputPdfRef.current?.click()}
              title="Acción opcional: adjuntar el PDF firmado (máx. 30 MB)"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer disabled:opacity-50"
            >
              {subiendoPdf ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Upload size={14} />
              )}
              <span>
                {subiendoPdf
                  ? 'Adjuntando…'
                  : tienePdfFirmado
                    ? 'Reemplazar PDF firmado'
                    : 'Adjuntar acta firmada'}
              </span>
            </button>
            {tienePdfFirmado && (
              <button
                type="button"
                disabled={exportandoPdf}
                onClick={() => void handleDescargarPdfFirmado()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-brand-green-dark/30 bg-brand-green-50 text-[12px] font-bold text-brand-green-action cursor-pointer disabled:opacity-50"
              >
                <FileCheck2 size={14} />
                <span>PDF firmado</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ocupado}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface-variant cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void handleGuardarActa()}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-brand-green hover:bg-brand-green-dark text-brand-black border border-brand-green-dark/30 text-[12px] font-bold shadow-sm cursor-pointer disabled:opacity-60"
            >
              {guardando ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              <span>
                {guardando
                  ? 'Guardando…'
                  : form.id
                    ? 'Guardar cambios en SharePoint'
                    : 'Guardar acta en SharePoint'}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
