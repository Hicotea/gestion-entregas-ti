import { AlertCircle, Lock, RefreshCw } from 'lucide-react';
import logoContoso from '../assets/logo-contoso.png';
import { useAuth } from '../auth/useAuth';
import { AuthAccountCard, AuthHelpFooter } from '../components/AuthAccountCard';
import { AuthBrandPanel } from '../components/AuthBrandPanel';
import { Button } from '../components/ui/Button';

export interface AccesoBloqueadoPageProps {
  mensajeBloqueo?: string;
  onReintentar?: () => void;
  onVolver?: () => void;
  onCambiarCuenta?: () => void;
}

export function AccesoBloqueadoPage({
  mensajeBloqueo,
  onReintentar,
  onVolver,
  onCambiarCuenta,
}: AccesoBloqueadoPageProps) {
  const {
    usuarioEntraDetectado,
    nombreEntraDetectado,
    autenticando,
    motivoCierre,
    errorAutenticacion,
    iniciarSesion,
    cerrarSesion,
  } = useAuth();

  const correoDetectado = usuarioEntraDetectado || '';
  const nombreDetectado = nombreEntraDetectado || correoDetectado;

  const mensajePrincipal =
    mensajeBloqueo ||
    errorAutenticacion ||
    'No tienes acceso a esta aplicación. Solicita acceso a TIC';

  const handleReintentar = () => {
    if (onReintentar) {
      onReintentar();
      return;
    }
    if (!autenticando) {
      void iniciarSesion();
    }
  };

  const handleVolver = () => {
    if (onVolver) {
      onVolver();
      return;
    }
    cerrarSesion('');
  };

  const handleCambiarCuenta = () => {
    if (onCambiarCuenta) {
      onCambiarCuenta();
      return;
    }
    cerrarSesion(
      'Para cambiar de cuenta, cambia la sesión activa en Microsoft 365 / Power Apps y luego pulsa «Ingresar».'
    );
  };

  return (
    <main className="eda-auth-layout">
      {/* Panel izquierdo: marca corporativa Contoso TIC */}
      <AuthBrandPanel />

      {/* Panel derecho: estado de acceso bloqueado */}
      <section
        className="eda-auth-form-panel"
        aria-label="Acceso restringido en Gestión de Entregas"
      >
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
            <h1 className="eda-auth-title">Acceso restringido</h1>
            <span className="eda-auth-title-accent" aria-hidden="true" />
            <p className="eda-auth-subtitle">
              Tu cuenta requiere autorización activa para continuar.
            </p>
          </header>

          <div className="eda-auth-form">
            <AuthAccountCard
              correoDetectado={correoDetectado}
              nombreDetectado={nombreDetectado}
            />

            <div
              className="eda-auth-alert eda-auth-alert--error"
              role="alert"
              aria-live="assertive"
            >
              <Lock
                size={18}
                className="eda-auth-alert__icon"
                aria-hidden="true"
              />
              <div className="eda-auth-alert__content">
                <strong className="eda-auth-alert__title">
                  {mensajePrincipal}
                </strong>
                <span className="eda-auth-alert__desc">
                  Solo pueden ingresar usuarios registrados y activos en la lista Usuarios_App de Gestión de Entregas.
                </span>
              </div>
            </div>

            {motivoCierre && (
              <div className="eda-auth-alert eda-auth-alert--info" role="status">
                <AlertCircle
                  size={16}
                  className="eda-auth-alert__icon"
                  aria-hidden="true"
                />
                <span>{motivoCierre}</span>
              </div>
            )}

            <div className="eda-auth-blocked-actions">
              <Button
                type="button"
                variant="secondary"
                size="md"
                fullWidth
                disabled={autenticando}
                loading={autenticando}
                loadingText="Verificando acceso..."
                onClick={handleReintentar}
                leftIcon={<RefreshCw size={15} aria-hidden="true" />}
              >
                Reintentar
              </Button>

              <div className="eda-auth-secondary-row">
                <button
                  type="button"
                  className="eda-auth-link-btn"
                  onClick={handleVolver}
                  disabled={autenticando}
                >
                  Volver al inicio de sesión
                </button>

                <button
                  type="button"
                  className="eda-auth-link-btn"
                  onClick={handleCambiarCuenta}
                  disabled={autenticando}
                >
                  Cambiar de cuenta
                </button>
              </div>
            </div>
          </div>

          <AuthHelpFooter />
        </div>
      </section>
    </main>
  );
}

export default AccesoBloqueadoPage;
