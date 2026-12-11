/**
 * Servicio preparado (Fase 2 — NO activado) para consulta de solo lectura
 * de dispositivos gestionados en Microsoft Intune (/deviceManagement/managedDevices).
 *
 * Reglas:
 * - Solo lectura: nunca ejecuta acciones de escritura o gestión remota en Intune.
 * - Coincidencia por serial normalizado (trim y mayúsculas) contra Inventario_Stock.Serial.
 * - Por defecto opera en estado "no_configurado" sin invocar conectores inexistentes.
 */
import type { ProductoStock } from '../data/stock';
import type { EntregaEquipo } from '../data/types';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from './errorConector';

export const UMBRAL_SINCRONIZACION_INTUNE_DIAS = 30;
export const MENSAJE_INTUNE_NO_CONFIGURADO =
  'Datos de Intune no disponibles todavía';

export type EstadoConfiguracionIntune = 'no_configurado' | 'activo' | 'error';

export type EstadoCumplimientoIntune =
  | 'compliant'
  | 'noncompliant'
  | 'conflict'
  | 'error'
  | 'inGracePeriod'
  | 'configManager'
  | 'unknown'
  | (string & {});

export interface DispositivoIntune {
  deviceName: string;
  serialNumber: string;
  operatingSystem: string;
  osVersion: string;
  complianceState: EstadoCumplimientoIntune;
  lastSyncDateTime: string;
  /** Usuario principal registrado en Intune (UPN). */
  userPrincipalName: string;
  manufacturer: string;
  model: string;
}

export interface ResultadoBusquedaIntune {
  estado: EstadoConfiguracionIntune;
  dispositivo: DispositivoIntune | null;
  mensaje?: string;
  errorDetalle?: DetalleErrorConector;
}

export interface IntuneService {
  readonly estado: EstadoConfiguracionIntune;
  buscarDispositivoPorSerial(serial: string): Promise<ResultadoBusquedaIntune>;
}

export type TipoAlertaIntune =
  | 'usuario_no_coincide'
  | 'no_compatible'
  | 'sin_sincronizar_30_dias'
  | 'no_esta_en_inventario';

export interface AlertaIntune {
  tipo: TipoAlertaIntune;
  severidad: 'alta' | 'media';
  titulo: string;
  descripcion: string;
}

/**
 * Normaliza un serial para comparación entre Intune y SharePoint Inventario_Stock:
 * elimina espacios en extremos y convierte a mayúsculas.
 */
export function normalizarSerialIntune(
  serial: string | null | undefined
): string {
  return (serial ?? '').trim().toUpperCase();
}

/**
 * Compara el serial reportado por Intune contra Inventario_Stock.Serial.
 */
export function coincideSerialConInventario(
  serialIntune: string | null | undefined,
  serialInventario: string | null | undefined
): boolean {
  const sIntune = normalizarSerialIntune(serialIntune);
  const sInv = normalizarSerialIntune(serialInventario);
  return Boolean(sIntune) && Boolean(sInv) && sIntune === sInv;
}

/**
 * Busca el registro correspondiente en Inventario_Stock por serial normalizado.
 */
export function buscarEquipoEnInventarioPorSerialIntune(
  serialIntune: string | null | undefined,
  productos: ProductoStock[]
): ProductoStock | undefined {
  const normalizado = normalizarSerialIntune(serialIntune);
  if (!normalizado) return undefined;
  return productos.find((prod) =>
    coincideSerialConInventario(normalizado, prod.serial)
  );
}

/**
 * Traduce el estado complianceState de Intune a etiqueta legible en español.
 */
export function etiquetaCumplimientoIntune(
  complianceState: string | null | undefined
): string {
  const norm = (complianceState ?? '').trim().toLowerCase();
  if (norm === 'compliant' || norm === 'compatible') return 'Compatible';
  if (norm === 'noncompliant' || norm === 'no compatible') {
    return 'No compatible';
  }
  if (norm === 'ingraceperiod') return 'En periodo de gracia';
  if (norm === 'conflict') return 'En conflicto';
  if (norm === 'error') return 'Error de evaluación';
  if (norm === 'configmanager') return 'Gestionado por ConfigMgr';
  if (!norm || norm === 'unknown') return 'Desconocido';
  return complianceState ?? 'Desconocido';
}

export function esEstadoNoCompatibleIntune(
  complianceState: string | null | undefined
): boolean {
  const norm = (complianceState ?? '').trim().toLowerCase();
  return (
    norm === 'noncompliant' ||
    norm === 'no compatible' ||
    norm === 'non_compliant' ||
    norm === 'conflict' ||
    norm === 'error'
  );
}

export function diasDesdeUltimaSincronizacion(
  lastSyncDateTime: string | null | undefined,
  ahora: Date = new Date()
): number | null {
  const limpio = (lastSyncDateTime ?? '').trim();
  if (!limpio) return null;
  const ms = Date.parse(limpio);
  if (!Number.isFinite(ms)) return null;
  const diffMs = ahora.getTime() - ms;
  return Math.floor(diffMs / (24 * 60 * 60 * 1000));
}

export interface EvaluacionAlertasIntuneParams {
  dispositivo: DispositivoIntune | null;
  entregaActiva: Pick<
    EntregaEquipo,
    'responsable' | 'correo' | 'correoColaborador' | 'responsableUPN'
  > | null;
  equipoEnInventario: ProductoStock | null;
  ahora?: Date;
}

/**
 * Evalúa las cuatro alertas definidas para la fase 2 de Intune:
 * 1. El usuario principal de Intune no coincide con el responsable de la entrega activa.
 * 2. El equipo está en estado "no compatible".
 * 3. El equipo no sincroniza hace más de 30 días.
 * 4. El equipo aparece en Intune pero no existe en Inventario_Stock (por serial normalizado).
 */
export function evaluarAlertasIntune({
  dispositivo,
  entregaActiva,
  equipoEnInventario,
  ahora = new Date(),
}: EvaluacionAlertasIntuneParams): AlertaIntune[] {
  if (!dispositivo) return [];

  const alertas: AlertaIntune[] = [];

  // 1. Discrepancia entre usuario principal de Intune y responsable de entrega activa
  const upnIntune = dispositivo.userPrincipalName.trim().toLowerCase();
  if (entregaActiva && upnIntune) {
    const candidatosEntrega = [
      entregaActiva.responsableUPN,
      entregaActiva.correo,
      entregaActiva.correoColaborador,
    ]
      .map((v) => (v ?? '').trim().toLowerCase())
      .filter(Boolean);

    if (
      candidatosEntrega.length > 0 &&
      !candidatosEntrega.includes(upnIntune)
    ) {
      alertas.push({
        tipo: 'usuario_no_coincide',
        severidad: 'alta',
        titulo: 'Usuario principal de Intune no coincide con la entrega activa',
        descripcion: `En Intune figura "${dispositivo.userPrincipalName}", mientras que la entrega activa está asignada a ${entregaActiva.responsable} (${entregaActiva.responsableUPN || entregaActiva.correo}).`,
      });
    }
  }

  // 2. Estado de cumplimiento "no compatible"
  if (esEstadoNoCompatibleIntune(dispositivo.complianceState)) {
    alertas.push({
      tipo: 'no_compatible',
      severidad: 'alta',
      titulo: 'Equipo no compatible en Intune',
      descripcion: `El estado de cumplimiento reportado por Intune es "${etiquetaCumplimientoIntune(dispositivo.complianceState)}". Revise las políticas de seguridad del equipo.`,
    });
  }

  // 3. Sin sincronizar hace más de 30 días
  const diasSinSync = diasDesdeUltimaSincronizacion(
    dispositivo.lastSyncDateTime,
    ahora
  );
  if (
    diasSinSync !== null &&
    diasSinSync > UMBRAL_SINCRONIZACION_INTUNE_DIAS
  ) {
    alertas.push({
      tipo: 'sin_sincronizar_30_dias',
      severidad: 'media',
      titulo: `Sin sincronizar en Intune hace ${diasSinSync} días`,
      descripcion: `La última sincronización registrada supera el umbral de ${UMBRAL_SINCRONIZACION_INTUNE_DIAS} días. Verifique conectividad o estado del equipo.`,
    });
  }

  // 4. Equipo presente en Intune pero ausente en Inventario_Stock
  const coincideInventario =
    equipoEnInventario !== null &&
    coincideSerialConInventario(
      dispositivo.serialNumber,
      equipoEnInventario.serial
    );
  if (!coincideInventario) {
    alertas.push({
      tipo: 'no_esta_en_inventario',
      severidad: 'media',
      titulo: 'Equipo en Intune no registrado en Inventario_Stock',
      descripcion: `El serial "${normalizarSerialIntune(dispositivo.serialNumber)}" existe en Intune, pero no tiene un registro coincidente en Inventario_Stock.`,
    });
  }

  return alertas;
}

/**
 * Implementación por defecto (Fase 2 no activada): no realiza llamadas externas.
 */
export function crearIntuneServiceNoConfigurado(): IntuneService {
  return {
    estado: 'no_configurado',
    async buscarDispositivoPorSerial(
      serial: string
    ): Promise<ResultadoBusquedaIntune> {
      void normalizarSerialIntune(serial);
      return {
        estado: 'no_configurado',
        dispositivo: null,
        mensaje: MENSAJE_INTUNE_NO_CONFIGURADO,
      };
    },
  };
}

/**
 * Envoltorio de solo lectura para activar Fase 2 conectando un proveedor real
 * (conector personalizado con Entra ID o flujo de Power Automate) o un proveedor de pruebas.
 */
export function crearIntuneServiceDesdeProveedor(
  buscarPorSerialNormalizado: (
    serialNormalizado: string
  ) => Promise<DispositivoIntune | null>
): IntuneService {
  return {
    estado: 'activo',
    async buscarDispositivoPorSerial(
      serial: string
    ): Promise<ResultadoBusquedaIntune> {
      const serialNorm = normalizarSerialIntune(serial);
      if (!serialNorm) {
        return {
          estado: 'activo',
          dispositivo: null,
          mensaje: 'No se proporcionó un serial válido para consultar Intune.',
        };
      }

      try {
        const dispositivo = await buscarPorSerialNormalizado(serialNorm);
        if (!dispositivo) {
          return {
            estado: 'activo',
            dispositivo: null,
            mensaje: 'No se encontró este serial en Microsoft Intune.',
          };
        }
        return {
          estado: 'activo',
          dispositivo: {
            ...dispositivo,
            serialNumber: normalizarSerialIntune(dispositivo.serialNumber),
          },
        };
      } catch (error) {
        const errorDetalle = extraerDetalleErrorConector(
          error,
          'No fue posible consultar el estado del equipo en Microsoft Intune.',
          'Microsoft Intune'
        );
        return {
          estado: 'error',
          dispositivo: null,
          mensaje: errorDetalle.mensajeUsuario,
          errorDetalle,
        };
      }
    },
  };
}

/**
 * Instancia activa de la aplicación: permanece en estado "no_configurado"
 * hasta que el administrador apruebe el permiso y se configure el conector/flujo de fase 2.
 */
export const intuneService: IntuneService = crearIntuneServiceNoConfigurado();
