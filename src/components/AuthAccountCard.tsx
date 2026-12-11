import { Building2, Headphones } from 'lucide-react';
import { Avatar } from './ui/Navigation';

interface AuthAccountCardProps {
  correoDetectado: string;
  nombreDetectado: string;
}

export function AuthAccountCard({
  correoDetectado,
  nombreDetectado,
}: AuthAccountCardProps) {
  if (!correoDetectado) {
    return (
      <div className="eda-auth-portal-card">
        <Building2 size={17} aria-hidden="true" />
        <span>Portal corporativo de Power Apps</span>
      </div>
    );
  }

  const mostrarNombre =
    Boolean(nombreDetectado) && nombreDetectado !== correoDetectado;

  return (
    <div className="eda-auth-account-card">
      <Avatar
        name={nombreDetectado || correoDetectado}
        size="md"
        tone="brand"
      />
      <div className="eda-auth-account-card__info">
        {mostrarNombre && (
          <span className="eda-auth-account-card__name">
            {nombreDetectado}
          </span>
        )}
        <span className="eda-auth-account-card__email">
          {correoDetectado}
        </span>
      </div>
    </div>
  );
}

export function AuthHelpFooter() {
  return (
    <footer className="eda-auth-help-footer">
      <p className="eda-auth-help-footer__text">
        <Headphones
          size={14}
          className="eda-auth-help-footer__icon"
          aria-hidden="true"
        />
        <span>¿Problemas para ingresar? Contacta a TIC</span>
      </p>
    </footer>
  );
}
