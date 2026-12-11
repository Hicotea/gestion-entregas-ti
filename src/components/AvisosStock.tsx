import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  etiquetaReintento,
  type PendienteOperacion,
} from '../data/entregasStock';
import { Button } from './ui/Button';

export interface AvisoStock {
  id: string;
  mensaje: string;
}

interface AvisosStockProps {
  pendientes: PendienteOperacion[];
  avisos: AvisoStock[];
  reintentandoId: string | null;
  onReintentar: (operacionId: string) => void;
  onDescartarAviso: (avisoId: string) => void;
}

/** Aviso visible y persistente: operaciones de stock fallidas (con reintento) y avisos de stock. */
export function AvisosStock({
  pendientes,
  avisos,
  reintentandoId,
  onReintentar,
  onDescartarAviso,
}: AvisosStockProps) {
  if (pendientes.length === 0 && avisos.length === 0) return null;

  return (
    <div role="alert" className="ui-stock-alert">
      <div className="ui-stock-alert__header">
        <AlertTriangle
          size={20}
          style={{ color: 'var(--status-warning-dot)', flexShrink: 0, marginTop: '2px' }}
          aria-hidden="true"
        />
        <h3 className="ui-stock-alert__title">
          La entrega se guardó, pero hay operaciones de stock por revisar
        </h3>
      </div>

      {pendientes.map(({ operacion, error }) => {
        const estaReintentando = reintentandoId === operacion.id;
        return (
          <div key={operacion.id} className="ui-stock-alert__item">
            <span style={{ flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' }}>
              {error}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={reintentandoId !== null}
              loading={estaReintentando}
              leftIcon={<RotateCcw size={15} />}
              onClick={() => onReintentar(operacion.id)}
            >
              {etiquetaReintento(operacion)}
            </Button>
          </div>
        );
      })}

      {avisos.map((aviso) => (
        <div key={aviso.id} className="ui-stock-alert__item">
          <span style={{ flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' }}>
            {aviso.mensaje}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onDescartarAviso(aviso.id)}
          >
            Ocultar aviso
          </Button>
        </div>
      ))}
    </div>
  );
}

