/**
 * Vista previa imprimible (hoja Carta, diseño formato oficial Contoso TIC)
 * del Acta de Habilitación de Puertos USB y/o Bluetooth y Aceptación de Responsabilidades.
 *
 * - Usa exclusivamente el logo nuevo del acta (logoActaHabilitacion.ts).
 * - Encabezado oficial: Logo, Título, Consecutivo, Fecha (dd/mm/aaaa) y Página.
 * - Bloque de firmas en blanco con líneas para firmar y diligenciar fecha a mano fuera de la app.
 */
import { LOGO_ACTA_HABILITACION_DATA_URI } from '../data/logoActaHabilitacion';
import {
  CLAUSULAS_RESPONSABILIDAD_HABILITACION,
  FORMATO_ACTA_HABILITACION,
  PERMISOS_HABILITACION_OPCIONES,
  PERMISO_OTRO,
  RESPONSABLE_TIC_ACTA_HABILITACION,
  obtenerCargoResponsableTic,
  type ActaHabilitacion,
} from '../data/actaHabilitacionConstantes';
import { formatearFechaCreacionActa } from '../services/actaHabilitacionService';

interface VistaPreviaActaHabilitacionProps {
  acta: ActaHabilitacion;
}

function formatearFechaVigencia(iso: string): string {
  if (!iso?.trim()) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

export function VistaPreviaActaHabilitacion({
  acta,
}: VistaPreviaActaHabilitacionProps) {
  const nombreTic =
    acta.responsableTIC.trim() || RESPONSABLE_TIC_ACTA_HABILITACION.nombre;
  const cargoTic = obtenerCargoResponsableTic(nombreTic);
  const fechaEncabezado = formatearFechaCreacionActa(acta.fechaEmision);
  const consecutivoMostrar = acta.consecutivo.trim() || 'ACT-USB-000001';

  return (
    <article
      className="acta-habilitacion-print bg-white text-on-surface border border-outline-variant rounded-xl shadow-sm overflow-hidden"
      style={{
        maxWidth: '816px',
        backgroundColor: '#ffffff',
        marginLeft: 'auto',
        marginRight: 'auto',
      }}
    >
      {/* Franja superior verde institucional */}
      <div
        style={{
          height: '6px',
          backgroundColor: 'var(--brand-green, #61B22E)',
        }}
      />

      <div
        className="p-6 flex flex-col gap-4 text-[12px]"
        style={{ lineHeight: 1.375 }}
      >
        {/* Encabezado oficial Contoso TIC: Logo, Título, Consecutivo, Fecha y Página */}
        <table className="w-full border-collapse border border-outline-variant text-[11px]">
          <tbody>
            <tr>
              <td
                rowSpan={3}
                className="border border-outline-variant text-center"
                style={{ width: '20%', padding: '8px', verticalAlign: 'middle' }}
              >
                <img
                  src={LOGO_ACTA_HABILITACION_DATA_URI}
                  alt="Contoso TIC"
                  style={{
                    display: 'block',
                    marginLeft: 'auto',
                    marginRight: 'auto',
                    maxHeight: '64px',
                    width: 'auto',
                    height: 'auto',
                    objectFit: 'contain',
                  }}
                />
              </td>
              <td
                rowSpan={3}
                className="border border-outline-variant px-3 py-2 text-center"
                style={{ width: '50%', verticalAlign: 'middle' }}
              >
                <div
                  className="uppercase tracking-wide text-on-surface-variant font-semibold"
                  style={{ fontSize: '10px' }}
                >
                  {FORMATO_ACTA_HABILITACION.proceso}
                </div>
                <h1 className="mt-1 font-headline-sm text-[13px] font-bold text-on-surface leading-tight">
                  {FORMATO_ACTA_HABILITACION.titulo}
                </h1>
                <div
                  className="mt-1 font-semibold text-brand-green-action"
                  style={{ fontSize: '10px' }}
                >
                  {FORMATO_ACTA_HABILITACION.referenciaPolitica}
                </div>
              </td>
              <td
                className="border border-outline-variant bg-surface-container-low px-2 py-1.5 font-bold text-on-surface-variant"
                style={{ width: '13%' }}
              >
                Consecutivo
              </td>
              <td
                className="border border-outline-variant px-2 py-1.5 font-code-mono font-bold text-on-surface"
                style={{ width: '17%' }}
              >
                {consecutivoMostrar}
              </td>
            </tr>
            <tr>
              <td className="border border-outline-variant bg-surface-container-low px-2 py-1.5 font-bold text-on-surface-variant">
                Fecha
              </td>
              <td className="border border-outline-variant px-2 py-1.5 font-code-mono font-semibold text-on-surface">
                {fechaEncabezado}
              </td>
            </tr>
            <tr>
              <td className="border border-outline-variant bg-surface-container-low px-2 py-1.5 font-bold text-on-surface-variant">
                Página
              </td>
              <td className="border border-outline-variant px-2 py-1.5 font-code-mono font-semibold text-on-surface">
                1 de 1
              </td>
            </tr>
          </tbody>
        </table>

        {/* Banda de Consecutivo */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-green-dark/30 bg-brand-green-50 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="font-label-caps text-[11px] font-bold uppercase text-brand-green-action">
              Consecutivo:
            </span>
            <span className="font-code-mono text-[13px] font-bold text-on-surface">
              {consecutivoMostrar}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            Contoso TIC S.A. · Formato para firma externa
          </span>
        </div>

        {/* 1. Datos del colaborador */}
        <section className="flex flex-col gap-1.5">
          <h2
            className="text-[11px] font-bold uppercase tracking-wide text-on-surface border-b border-outline-variant flex items-center gap-1.5"
            style={{ paddingBottom: '4px' }}
          >
            <span
              className="inline-block w-1.5 rounded"
              style={{ height: '14px', backgroundColor: 'var(--brand-green, #61B22E)' }}
            />
            <span>1. Datos del Colaborador</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 border border-outline-variant rounded-lg overflow-hidden text-[11px]">
            {[
              { k: 'Nombre completo', v: acta.colaborador },
              { k: 'Cédula / CC', v: acta.cedula },
              { k: 'Correo corporativo', v: acta.correoColaborador },
              { k: 'Cargo', v: acta.cargo },
              { k: 'Área / Departamento', v: acta.area },
              { k: 'Sede', v: acta.sede },
            ].map((campo) => (
              <div
                key={campo.k}
                className="border-b border-r border-outline-variant/60 bg-surface-container-low/40"
                style={{ padding: '8px' }}
              >
                <div
                  className="uppercase text-on-surface-variant font-semibold"
                  style={{ fontSize: '10px' }}
                >
                  {campo.k}
                </div>
                <div className="font-semibold text-on-surface break-words mt-0.5">
                  {campo.v || '—'}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Datos del equipo (opcional) */}
        <section className="flex flex-col gap-1.5">
          <h2
            className="text-[11px] font-bold uppercase tracking-wide text-on-surface border-b border-outline-variant flex items-center gap-1.5"
            style={{ paddingBottom: '4px' }}
          >
            <span
              className="inline-block w-1.5 rounded"
              style={{ height: '14px', backgroundColor: 'var(--brand-green, #61B22E)' }}
            />
            <span>2. Datos del Equipo</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 border border-outline-variant rounded-lg overflow-hidden text-[11px]">
            {[
              { k: 'Nombre del equipo', v: acta.equipo },
              { k: 'Serial / Placa', v: acta.serial },
            ].map((campo) => (
              <div
                key={campo.k}
                className="border-b border-r border-outline-variant/60 bg-surface-container-low/40"
                style={{ padding: '8px' }}
              >
                <div
                  className="uppercase text-on-surface-variant font-semibold"
                  style={{ fontSize: '10px' }}
                >
                  {campo.k}
                </div>
                <div className="font-semibold text-on-surface break-words mt-0.5">
                  {campo.v || '—'}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Permisos, Vigencia y Justificación */}
        <section className="flex flex-col gap-2">
          <h2
            className="text-[11px] font-bold uppercase tracking-wide text-on-surface border-b border-outline-variant flex items-center gap-1.5"
            style={{ paddingBottom: '4px' }}
          >
            <span
              className="inline-block w-1.5 rounded"
              style={{ height: '14px', backgroundColor: 'var(--brand-green, #61B22E)' }}
            />
            <span>3. Permisos Solicitados, Vigencia y Justificación</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-outline-variant p-3">
            {PERMISOS_HABILITACION_OPCIONES.map((op) => {
              const marcado = acta.permisos.includes(op);
              const texto =
                op === PERMISO_OTRO && marcado && acta.otroPermiso.trim()
                  ? `Otro: ${acta.otroPermiso.trim()}`
                  : op;
              return (
                <div
                  key={op}
                  className="flex items-center gap-2 text-[11px]"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center justify-center w-4 h-4 rounded border font-bold shrink-0 ${
                      marcado
                        ? 'bg-brand-green-50 border-brand-green-dark text-brand-green-action'
                        : 'bg-white border-outline-variant text-transparent'
                    }`}
                    style={{ fontSize: '10px' }}
                  >
                    ✓
                  </span>
                  <span
                    className={
                      marcado
                        ? 'font-semibold text-on-surface'
                        : 'text-on-surface-variant'
                    }
                  >
                    {texto}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-outline-variant p-3 bg-surface-container-low/40">
              <div
                className="uppercase text-on-surface-variant font-semibold"
                style={{ fontSize: '10px' }}
              >
                Vigencia del permiso
              </div>
              <div className="font-semibold text-on-surface mt-0.5">
                {acta.tipoVigencia === 'Temporal'
                  ? `Temporal: del ${formatearFechaVigencia(acta.fechaInicio)} al ${formatearFechaVigencia(acta.fechaFin)}`
                  : 'Indefinida mientras ocupe el cargo'}
              </div>
            </div>
            <div className="rounded-lg border border-outline-variant p-3 bg-surface-container-low/40">
              <div
                className="uppercase text-on-surface-variant font-semibold"
                style={{ fontSize: '10px' }}
              >
                Jefe inmediato que autoriza
              </div>
              <div className="font-semibold text-on-surface mt-0.5">
                {acta.jefeNombre || '—'}
                {acta.jefeCorreo ? ` (${acta.jefeCorreo})` : ''}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-outline-variant p-3 bg-white">
            <div
              className="uppercase text-on-surface-variant font-semibold"
              style={{ fontSize: '10px' }}
            >
              Justificación
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[11px] text-on-surface">
              {acta.justificacion || '—'}
            </p>
          </div>
        </section>

        {/* 4. Cláusulas de responsabilidad */}
        <section className="flex flex-col gap-1.5">
          <h2
            className="text-[11px] font-bold uppercase tracking-wide text-on-surface border-b border-outline-variant flex items-center gap-1.5"
            style={{ paddingBottom: '4px' }}
          >
            <span
              className="inline-block w-1.5 rounded"
              style={{ height: '14px', backgroundColor: 'var(--brand-green, #61B22E)' }}
            />
            <span>4. Cláusulas de Responsabilidad (Política SEG-TIC-01)</span>
          </h2>
          <p className="text-[11px] font-semibold text-on-surface">
            Al firmar este documento, el colaborador acepta las siguientes
            responsabilidades:
          </p>
          <ol
            className="flex flex-col gap-1 text-[11px] text-on-surface"
            style={{ paddingLeft: 0, listStyle: 'none' }}
          >
            {CLAUSULAS_RESPONSABILIDAD_HABILITACION.map((cl) => (
              <li key={cl.literal} className="flex items-start gap-1.5">
                <span className="font-bold text-brand-green-action shrink-0">
                  {cl.literal}
                </span>
                <span>{cl.texto}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* 5. Bloque de firmas (espacios en blanco con línea para firma y fecha manuscrita) */}
        <section className="flex flex-col gap-1.5">
          <h2
            className="text-[11px] font-bold uppercase tracking-wide text-on-surface border-b border-outline-variant flex items-center gap-1.5"
            style={{ paddingBottom: '4px' }}
          >
            <span
              className="inline-block w-1.5 rounded"
              style={{ height: '14px', backgroundColor: 'var(--brand-green, #61B22E)' }}
            />
            <span>5. Firmas</span>
          </h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '12px',
            }}
          >
            {/* Colaborador */}
            <div className="rounded-lg border border-outline-variant overflow-hidden flex flex-col">
              <div
                className="bg-brand-green-50 px-2.5 py-1.5 font-bold uppercase text-brand-green-action border-b border-outline-variant/60"
                style={{ fontSize: '10px' }}
              >
                Colaborador
              </div>
              <div
                className="bg-white flex flex-col justify-end"
                style={{ height: '76px', padding: '0 12px 8px' }}
              >
                <div
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    width: '100%',
                  }}
                />
                <span
                  className="text-on-surface-variant text-center mt-0.5"
                  style={{ fontSize: '9px' }}
                >
                  Firma
                </span>
              </div>
              <div
                className="border-t border-outline-variant px-2.5 py-2 bg-surface-container-low/40 flex flex-col gap-1"
                style={{ fontSize: '10px' }}
              >
                <div className="font-bold text-on-surface truncate">
                  {acta.colaborador || '—'}
                </div>
                <div className="text-on-surface-variant">
                  C.C.: {acta.cedula || '—'}
                </div>
                <div className="text-on-surface-variant flex items-end gap-1 pt-0.5">
                  <span className="shrink-0">Fecha:</span>
                  <span
                    className="flex-1"
                    style={{
                      borderBottom: '1px solid var(--border)',
                      height: '11px',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Jefe inmediato que autoriza */}
            <div className="rounded-lg border border-outline-variant overflow-hidden flex flex-col">
              <div
                className="bg-brand-green-50 px-2.5 py-1.5 font-bold uppercase text-brand-green-action border-b border-outline-variant/60"
                style={{ fontSize: '10px' }}
              >
                Jefe inmediato que autoriza
              </div>
              <div
                className="bg-white flex flex-col justify-end"
                style={{ height: '76px', padding: '0 12px 8px' }}
              >
                <div
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    width: '100%',
                  }}
                />
                <span
                  className="text-on-surface-variant text-center mt-0.5"
                  style={{ fontSize: '9px' }}
                >
                  Firma
                </span>
              </div>
              <div
                className="border-t border-outline-variant px-2.5 py-2 bg-surface-container-low/40 flex-1 flex flex-col gap-1"
                style={{ fontSize: '10px' }}
              >
                <div className="font-bold text-on-surface truncate">
                  {acta.jefeNombre || '—'}
                </div>
                {acta.jefeCargo.trim() ? (
                  <div className="text-on-surface-variant truncate">
                    Cargo: {acta.jefeCargo.trim()}
                  </div>
                ) : null}
                <div className="text-on-surface-variant flex items-end gap-1 pt-0.5">
                  <span className="shrink-0">Fecha:</span>
                  <span
                    className="flex-1"
                    style={{
                      borderBottom: '1px solid var(--border)',
                      height: '11px',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Dirección TIC que habilita */}
            <div className="rounded-lg border border-outline-variant overflow-hidden flex flex-col">
              <div
                className="bg-brand-green-50 px-2.5 py-1.5 font-bold uppercase text-brand-green-action border-b border-outline-variant/60"
                style={{ fontSize: '10px' }}
              >
                Dirección TIC que habilita
              </div>
              <div
                className="bg-white flex flex-col justify-end"
                style={{ height: '76px', padding: '0 12px 8px' }}
              >
                <div
                  style={{
                    borderBottom: '1px solid var(--border-strong)',
                    width: '100%',
                  }}
                />
                <span
                  className="text-on-surface-variant text-center mt-0.5"
                  style={{ fontSize: '9px' }}
                >
                  Firma
                </span>
              </div>
              <div
                className="border-t border-outline-variant px-2.5 py-2 bg-surface-container-low/40 flex flex-col gap-1"
                style={{ fontSize: '10px' }}
              >
                <div className="font-bold text-on-surface truncate">
                  {nombreTic}
                </div>
                <div className="text-on-surface-variant truncate">
                  Cargo: {cargoTic}
                </div>
                <div className="text-on-surface-variant flex items-end gap-1 pt-0.5">
                  <span className="shrink-0">Fecha:</span>
                  <span
                    className="flex-1"
                    style={{
                      borderBottom: '1px solid var(--border)',
                      height: '11px',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </article>
  );
}
