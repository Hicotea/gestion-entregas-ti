/**
 * Módulo independiente "Actas de habilitación" (puertos USB y/o Bluetooth).
 * Regido por el Política SEG-TIC-01 de Contoso TIC: genera el acta, descarga el PDF para firma externa,
 * guarda el registro en SharePoint y permite adjuntar opcionalmente el PDF firmado.
 */
import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Usb } from 'lucide-react';
import { ModalActaHabilitacion } from '../components/ModalActaHabilitacion';
import { TablaActasHabilitacion } from '../components/TablaActasHabilitacion';
import {
  FORMATO_ACTA_HABILITACION,
  type ActaHabilitacion,
} from '../data/actaHabilitacionConstantes';
import {
  listarActasHabilitacion,
  suscribirCambiosActasHabilitacion,
} from '../services/actaHabilitacionService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

interface ActasHabilitacionPageProps {
  globalSearch?: string;
  onTriggerToast?: (title: string, desc: string, icon?: string) => void;
}

export function ActasHabilitacionPage({
  globalSearch = '',
  onTriggerToast,
}: ActasHabilitacionPageProps) {
  const [actas, setActas] = useState<ActaHabilitacion[]>([]);
  const [cargando, setCargando] = useState(false);
  const [errorDetalle, setErrorDetalle] = useState<DetalleErrorConector | null>(
    null
  );
  const [modalActa, setModalActa] = useState<{
    key: number;
    acta: ActaHabilitacion | null;
  } | null>(null);

  const cargarActas = useCallback(async () => {
    setCargando(true);
    setErrorDetalle(null);
    try {
      const lista = await listarActasHabilitacion();
      setActas(lista);
    } catch (err) {
      setErrorDetalle(
        extraerDetalleErrorConector(
          err,
          'No se pudo cargar la lista ActasHabilitacion desde SharePoint.',
          'SharePoint'
        )
      );
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    let activo = true;
    const consultar = async () => {
      try {
        const lista = await listarActasHabilitacion();
        if (!activo) return;
        setActas(lista);
        setErrorDetalle(null);
      } catch (err) {
        if (!activo) return;
        setErrorDetalle(
          extraerDetalleErrorConector(
            err,
            'No se pudo cargar la lista ActasHabilitacion desde SharePoint.',
            'SharePoint'
          )
        );
      }
    };
    void consultar();
    const desuscribir = suscribirCambiosActasHabilitacion(() => {
      void consultar();
    });
    return () => {
      activo = false;
      desuscribir();
    };
  }, []);

  const abrirNuevaActa = () => {
    setModalActa((prev) => ({
      key: (prev?.key ?? 0) + 1,
      acta: null,
    }));
  };

  const abrirActaExistente = (acta: ActaHabilitacion) => {
    setModalActa((prev) => ({
      key: (prev?.key ?? 0) + 1,
      acta,
    }));
  };

  return (
    <div className="flex flex-col w-full max-w-full min-w-0 pb-margin-desktop gap-5">
      {/* Cabecera de la página */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-surface-container">
        <div className="flex flex-col gap-1 min-w-0">
          <div
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-green-50 border border-brand-green-dark/30 text-brand-green-action text-[11px] font-bold"
            style={{ width: 'fit-content' }}
          >
            <Usb size={13} />
            <span>{FORMATO_ACTA_HABILITACION.referenciaPolitica}</span>
          </div>
          <h1 className="font-display-lg text-display-lg font-bold text-on-surface tracking-tight">
            Actas de habilitación de dispositivos
          </h1>
          <p className="text-[13px] text-on-surface-variant max-w-3xl">
            Genera el acta de habilitación de puertos USB y/o Bluetooth,
            descarga el PDF para firma externa, guarda el registro y, si lo
            deseas, adjunta el PDF firmado y consulta vigencias próximas a
            vencer.
          </p>
        </div>

        <button
          type="button"
          onClick={abrirNuevaActa}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-brand-green hover:bg-brand-green-dark text-brand-black border border-brand-green-dark/30 text-[13px] font-bold shadow-sm transition-colors cursor-pointer shrink-0"
        >
          <ShieldCheck size={16} />
          <span>Nueva acta de habilitación</span>
        </button>
      </header>

      {/* Tabla principal con búsqueda, filtro por tipo de vigencia y vigencias próximas a vencer (7 días) */}
      <TablaActasHabilitacion
        actas={actas}
        cargando={cargando}
        errorDetalle={errorDetalle}
        globalSearch={globalSearch}
        mostrarBotonNueva={false}
        onRefresh={() => void cargarActas()}
        onNuevaActa={abrirNuevaActa}
        onAbrirActa={abrirActaExistente}
        onTriggerToast={onTriggerToast}
      />

      {/* Modal independiente de creación, vista previa, PDF y adjunto opcional */}
      <ModalActaHabilitacion
        key={modalActa?.key ?? 'acta-hab-page-cerrado'}
        open={Boolean(modalActa)}
        onClose={() => setModalActa(null)}
        actaInicial={modalActa?.acta ?? null}
        actasExistentes={actas}
        onGuardada={(guardada) => {
          setActas((prev) => {
            const existe = prev.some((a) => a.id === guardada.id);
            return existe
              ? prev.map((a) => (a.id === guardada.id ? guardada : a))
              : [guardada, ...prev];
          });
        }}
        onTriggerToast={onTriggerToast}
      />
    </div>
  );
}
