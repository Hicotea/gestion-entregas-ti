import { type FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import logoContoso from '../assets/logo-contoso.png';
import { useAuth } from '../auth/useAuth';
import { AuthAccountCard, AuthHelpFooter } from '../components/AuthAccountCard';
import { AuthBrandPanel } from '../components/AuthBrandPanel';
import { Button } from '../components/ui/Button';
import { AccesoBloqueadoPage } from './AccesoBloqueadoPage';

function esMensajeCuentaBloqueada(error: string | null): boolean {
  if (!error) return false;
  return error.includes('no está autorizada para usar esta aplicación');
}

export function LoginPage() {
  const {
    iniciarSesion,
    cerrarSesion,
    motivoCierre,
    usuarioEntraDetectado,
    nombreEntraDetectado,
    errorAutenticacion,
    autenticando,
  } = useAuth();

  const [bloqueoOculto, setBloqueoOculto] = useState(false);

  const correoDetectado = usuarioEntraDetectado || '';
  const nombreDetectado = nombreEntraDetectado || correoDetectado;

  const esCuentaBloqueada =
    !autenticando &&
    !bloqueoOculto &&
    esMensajeCuentaBloqueada(errorAutenticacion);

  const handleIngresar = () => {
    if (autenticando) return;
    setBloqueoOculto(false);
    void iniciarSesion();
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    handleIngresar();
  };

  const handleCambiarCuenta = () => {
    setBloqueoOculto(true);
    cerrarSesion(
      'Para cambiar de cuenta, cambia la sesión activa en Microsoft 365 / Power Apps y luego pulsa «Ingresar».'
    );
  };

  const handleVolverDeBloqueo = () => {
    setBloqueoOculto(true);
    cerrarSesion('');
  };

  if (esCuentaBloqueada && errorAutenticacion) {
    return (
      <AccesoBloqueadoPage
        mensajeBloqueo={errorAutenticacion}
        onReintentar={handleIngresar}
        onVolver={handleVolverDeBloqueo}
        onCambiarCuenta={handleCambiarCuenta}
      />
    );
  }

  return (
    <main className="eda-auth-layout">
      {/* Panel izquierdo: marca corporativa Contoso TIC */}
      <AuthBrandPanel />

      {/* Panel derecho (~45%): formulario de inicio de sesión */}
      <section
        className="eda-auth-form-panel"
        aria-label="Inicio de sesión en Gestión de Entregas"
      >
        {/* Detalle sutil de formas redondeadas verde muy pálido en esquina inferior derecha */}
        <div className="eda-auth-form-decor" aria-hidden="true">
          <span className="eda-auth-form-decor__circle eda-auth-form-decor__circle--lg" />
          <span className="eda-auth-form-decor__circle eda-auth-form-decor__circle--sm" />
        </div>

        <div className="eda-auth-form-inner">
          <header className="eda-auth-header">
            <img
              src={logoContoso}
              alt="Contoso TIC"
              width={400}
              height={152}
              decoding="async"
              className="eda-auth-logo"
            />
            <span className="eda-auth-eyebrow-pill">CONTOSO TIC: GESTIÓN DE ENTREGAS</span>
            <h1 className="eda-auth-title">Bienvenido</h1>
            <span className="eda-auth-title-accent" aria-hidden="true" />
            <p className="eda-auth-subtitle">
              Ingresa con tu cuenta corporativa.
            </p>
          </header>

          <form onSubmit={handleSubmit} className="eda-auth-form" noValidate>
            <AuthAccountCard
              correoDetectado={correoDetectado}
              nombreDetectado={nombreDetectado}
            />

            {/* Botón principal "Ingresar" (verde corporativo, ícono Microsoft izquierda, flecha derecha) */}
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              className="eda-auth-submit-btn"
              disabled={autenticando}
              loading={autenticando}
              loadingText="Verificando acceso..."
              leftIcon={
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 21 21"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                  style={{ flexShrink: 0 }}
                >
                  <rect width="10" height="10" fill="#F25022" />
                  <rect x="11" width="10" height="10" fill="#7FBA00" />
                  <rect y="11" width="10" height="10" fill="#00A4EF" />
                  <rect x="11" y="11" width="10" height="10" fill="#FFB900" />
                </svg>
              }
              rightIcon={
                <ArrowRight
                  size={16}
                  className="eda-auth-submit-btn__arrow"
                  aria-hidden="true"
                />
              }
            >
              Ingresar
            </Button>

            {/* Región accesible aria-live para estado de verificación */}
            <div className="eda-auth-sr-only" role="status" aria-live="polite">
              {autenticando ? 'Verificando acceso...' : ''}
            </div>

            {/* Error de verificación: solo muestra "Reintentar" dentro del mensaje de error */}
            {errorAutenticacion && (
              <div
                className="eda-auth-alert eda-auth-alert--error eda-auth-alert--with-action"
                role="alert"
                aria-live="assertive"
              >
                <div className="eda-auth-alert__row">
                  <AlertCircle
                    size={16}
                    className="eda-auth-alert__icon"
                    aria-hidden="true"
                  />
                  <span>{errorAutenticacion}</span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  disabled={autenticando}
                  onClick={handleIngresar}
                  leftIcon={<RefreshCw size={14} aria-hidden="true" />}
                >
                  Reintentar
                </Button>
              </div>
            )}

            {/* Aviso de sesión cerrada o cambio de cuenta */}
            {motivoCierre && !errorAutenticacion && (
              <div className="eda-auth-alert eda-auth-alert--info" role="status">
                <Clock
                  size={16}
                  className="eda-auth-alert__icon"
                  aria-hidden="true"
                />
                <span>{motivoCierre}</span>
              </div>
            )}

            <div className="eda-auth-secondary-row">
              <button
                type="button"
                className="eda-auth-link-btn"
                onClick={handleCambiarCuenta}
                disabled={autenticando}
              >
                Cambiar de cuenta
              </button>
            </div>
          </form>

          <AuthHelpFooter />
        </div>
      </section>
    </main>
  );
}

export default LoginPage;
