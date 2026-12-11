import { type CSSProperties, useSyncExternalStore } from 'react';
import { FileCheck, Laptop, Package } from 'lucide-react';
import loginEscenaContoso from '../assets/login-escena-contoso.webp';
import logoContoso from '../assets/logo-contoso.png';
import {
  ESCENA_ENTREGAS_VIEWBOX,
  LUCES_ENTREGAS,
  type LuzEscenaEntregas,
  type TipoLuzEntregas,
} from '../data/luces-entregas';

/**
 * Interruptor maestro para animar los nodos luminosos del fondo corporativo.
 */
const ANIMAR_LUCES = true;

const DESKTOP_PANEL_QUERY = '(min-width: 900px)';
const PRNG_SEED_ENTREGAS = 0x51a7e93d;

interface LuzAnimada extends LuzEscenaEntregas {
  id: string;
  claseAnimacion: string;
  gradientId: string;
  radioRender: number;
  style: CSSProperties;
}

/**
 * Generador pseudoaleatorio determinista (Mulberry32) con semilla fija propia de Entregas.
 */
function crearPrng(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gradientPorTipo(tipo: TipoLuzEntregas): string {
  switch (tipo) {
    case 'antena':
      return 'url(#eda-luz-antena-grad)';
    case 'farola':
      return 'url(#eda-luz-farola-grad)';
    case 'ciudad':
    default:
      return 'url(#eda-luz-ciudad-grad)';
  }
}

const LUCES_ANIMADAS: readonly LuzAnimada[] = (() => {
  const rand = crearPrng(PRNG_SEED_ENTREGAS);
  return LUCES_ENTREGAS.slice(0, 79).map((luz, idx) => {
    const esAntena = luz.tipo === 'antena';
    const esEscalonado = !esAntena && rand() < 0.15;

    const duracion = esAntena
      ? 2.1 + rand() * 0.9
      : esEscalonado
        ? 3.2 + rand() * 2.2
        : 3.0 + rand() * 6.0;

    const delay = -(rand() * duracion);

    const claseAnimacion = esAntena
      ? 'eda-auth-light eda-auth-light--antena'
      : esEscalonado
        ? 'eda-auth-light eda-auth-light--stagger'
        : 'eda-auth-light eda-auth-light--soft';

    const radioRender =
      luz.tipo === 'antena'
        ? Number((luz.r * 2.1).toFixed(1))
        : Number((luz.r * 1.55).toFixed(1));

    return {
      ...luz,
      id: `luz-${idx}-${luz.x}-${luz.y}`,
      claseAnimacion,
      gradientId: gradientPorTipo(luz.tipo),
      radioRender,
      style: {
        animationDuration: `${duracion.toFixed(2)}s`,
        animationDelay: `${delay.toFixed(2)}s`,
      },
    };
  });
})();

function suscribirPanelMarca(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {};
  }
  const media = window.matchMedia(DESKTOP_PANEL_QUERY);
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onStoreChange);
    return () => media.removeEventListener('change', onStoreChange);
  }
  media.addListener(onStoreChange);
  return () => media.removeListener(onStoreChange);
}

function obtenerPanelMarcaVisible(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia(DESKTOP_PANEL_QUERY).matches;
}

function suscribirVisibilidadPestana(onStoreChange: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  document.addEventListener('visibilitychange', onStoreChange);
  return () => document.removeEventListener('visibilitychange', onStoreChange);
}

function obtenerPestanaOculta(): boolean {
  if (typeof document === 'undefined') return false;
  return document.visibilityState === 'hidden';
}

export function AuthBrandPanel() {
  const panelVisible = useSyncExternalStore(
    suscribirPanelMarca,
    obtenerPanelMarcaVisible,
    () => true
  );
  const pestanaOculta = useSyncExternalStore(
    suscribirVisibilidadPestana,
    obtenerPestanaOculta,
    () => false
  );

  // En < 900px el panel se oculta y NO se monta el <svg>/<image> para no cargar la imagen.
  if (!panelVisible) {
    return null;
  }

  const animacionesPausadas = pestanaOculta || !panelVisible;

  return (
    <section
      className="eda-auth-brand-panel"
      aria-label="Gestión de Entregas Contoso TIC"
      data-anim-paused={animacionesPausadas ? 'true' : undefined}
    >
      {/* Escena única SVG: imagen abstracta + resplandor ambiental + nodos luminosos */}
      <svg
        className="eda-auth-brand-scene"
        viewBox={`0 0 ${ESCENA_ENTREGAS_VIEWBOX.width} ${ESCENA_ENTREGAS_VIEWBOX.height}`}
        preserveAspectRatio="xMaxYMax slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="eda-bolt-glow-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8BE255" stopOpacity="0.85" />
            <stop offset="48%" stopColor="#61B22E" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#61B22E" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="eda-luz-ciudad-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F5FBE6" stopOpacity="0.92" />
            <stop offset="45%" stopColor="#BCE0A6" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#94CC73" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="eda-luz-farola-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.94" />
            <stop offset="45%" stopColor="#D9F99D" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#76BF48" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="eda-luz-antena-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#DCFCE7" stopOpacity="0.96" />
            <stop offset="42%" stopColor="#61B22E" stopOpacity="0.60" />
            <stop offset="100%" stopColor="#61B22E" stopOpacity="0" />
          </radialGradient>
        </defs>

        <image
          href={loginEscenaContoso}
          x={0}
          y={0}
          width={ESCENA_ENTREGAS_VIEWBOX.width}
          height={ESCENA_ENTREGAS_VIEWBOX.height}
          preserveAspectRatio="none"
        />

        {ANIMAR_LUCES && (
          <g className="eda-auth-bolt-glow">
            <ellipse
              cx={1180}
              cy={260}
              rx={280}
              ry={90}
              fill="url(#eda-bolt-glow-grad)"
            />
            <ellipse
              cx={520}
              cy={620}
              rx={320}
              ry={100}
              fill="url(#eda-bolt-glow-grad)"
            />
          </g>
        )}

        {ANIMAR_LUCES && (
          <g className="eda-auth-lights">
            {LUCES_ANIMADAS.map((luz) => (
              <circle
                key={luz.id}
                cx={luz.x}
                cy={luz.y}
                r={luz.radioRender}
                fill={luz.gradientId}
                className={luz.claseAnimacion}
                style={luz.style}
              />
            ))}
          </g>
        )}
      </svg>

      {/* Capas encima en orden: 1) overlay oscuro verdoso, 2) malla ~5%, 3) degradado inferior */}
      <div className="eda-auth-brand-overlay-tint" aria-hidden="true" />
      <div className="eda-auth-brand-overlay-grid" aria-hidden="true" />
      <div className="eda-auth-brand-overlay-bottom" aria-hidden="true" />

      {/* Esquina superior izquierda: logo Contoso TIC */}
      <div className="eda-auth-brand-top">
        <img
          src={logoContoso}
          alt="Contoso TIC"
          width={400}
          height={152}
          decoding="async"
          className="eda-auth-brand-logo"
        />
      </div>

      {/* Tercio superior (cielo despejado): titular en dos líneas + frase corta */}
      <div className="eda-auth-brand-body">
        <h2 className="eda-auth-brand-title">
          <span className="eda-auth-brand-title__line">Contoso TIC,</span>
          <span className="eda-auth-brand-title__accent">siempre contigo.</span>
        </h2>
        <p className="eda-auth-brand-subtitle">
          Gestiona entregas, inventario y actas en un solo lugar.
        </p>
      </div>

      {/* Parte inferior: 3 tarjetas separadas y copyright */}
      <div className="eda-auth-brand-bottom">
        <div
          className="eda-auth-brand-highlights"
          aria-label="Características del servicio"
        >
          <div className="eda-auth-brand-highlight">
            <Package
              size={16}
              className="eda-auth-brand-highlight__icon"
              aria-hidden="true"
            />
            <span className="eda-auth-brand-highlight__text">
              Entrega de Equipos
              <br />
            </span>
          </div>

          <div className="eda-auth-brand-highlight">
            <Laptop
              size={16}
              className="eda-auth-brand-highlight__icon"
              aria-hidden="true"
            />
            <span className="eda-auth-brand-highlight__text">
              Inventario
              <br />
            </span>
          </div>

          <div className="eda-auth-brand-highlight">
            <FileCheck
              size={16}
              className="eda-auth-brand-highlight__icon"
              aria-hidden="true"
            />
            <span className="eda-auth-brand-highlight__text">
              Actas
              <br />
            </span>
          </div>
        </div>

        <p className="eda-auth-brand-signature">
          © 2026 Contoso TIC S.A. Todos los derechos reservados.
        </p>
      </div>
    </section>
  );
}
