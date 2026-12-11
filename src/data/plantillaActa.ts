/**
 * Listas, valores por defecto, declaración y constantes del Acta de Entrega.
 */

export const CARGO_RESPONSABLE_TIC_DEFECTO = 'Especialista de Soporte TIC';

export const EMPRESA_SUBTITULO_ACTA =
  'Contoso TIC · Servicios Corporativos de Tecnología';

export const PIE_DERECHA_ACTA = 'Contoso TIC: Plataforma de Gestión TIC';

export const DECLARACION_ACTA =
  'El colaborador declara recibir en perfecto estado de funcionamiento los elementos relacionados en esta acta. Así mismo, se compromete a destinarlos exclusivamente al cumplimiento de sus funciones conforme a las políticas de TIC de la empresa y a reportar de forma inmediata a la Mesa de Servicios cualquier daño, falla o pérdida.';

export type IdAccesorioActa =
  | 'hubUsb'
  | 'padMouse'
  | 'memoriaUsb'
  | 'parlantes'
  | 'unidadDvd'
  | 'estuche'
  | 'discoDuroExterno'
  | 'baseMonitor';

export interface DefinicionAccesorioActa {
  id: IdAccesorioActa;
  etiqueta: string;
  marcadoPorDefecto: boolean;
}

export const OTROS_ACCESORIOS_DEFECTO: readonly DefinicionAccesorioActa[] = [
  { id: 'hubUsb', etiqueta: 'Hub USB', marcadoPorDefecto: false },
  { id: 'padMouse', etiqueta: 'Pad mouse', marcadoPorDefecto: false },
  { id: 'memoriaUsb', etiqueta: 'Memoria USB', marcadoPorDefecto: false },
  { id: 'parlantes', etiqueta: 'Parlantes', marcadoPorDefecto: false },
  { id: 'unidadDvd', etiqueta: 'Unidad DVD', marcadoPorDefecto: false },
  { id: 'estuche', etiqueta: 'Estuche', marcadoPorDefecto: false },
  {
    id: 'discoDuroExterno',
    etiqueta: 'Disco duro externo',
    marcadoPorDefecto: false,
  },
  { id: 'baseMonitor', etiqueta: 'Base monitor', marcadoPorDefecto: false },
];

export type IdSoftwareActa =
  | 'adobeReader'
  | 'adobeFlashPlayer'
  | 'drivers'
  | 'antivirus'
  | 'skypeEmpresarial'
  | 'visorAutocad'
  | 'teams'
  | 'escritorioRemoto'
  | 'office'
  | 'onedrive'
  | 'dominio'
  | 'project'
  | 'visio'
  | 'licenciaO365'
  | 'papercut'
  | 'configCorreo'
  | 'descompresor'
  | 'firmaCorreo'
  | 'navegadores'
  | 'soActualizado'
  | 'impresora'
  | 'notepadPlusPlus'
  | 'teamViewer';

export interface DefinicionSoftwareActa {
  id: IdSoftwareActa;
  etiqueta: string;
  marcadoPorDefecto: boolean;
  detallePorDefecto: string;
}

export const SOFTWARE_CONFIGURACION_DEFECTO: readonly DefinicionSoftwareActa[] =
  [
    {
      id: 'adobeReader',
      etiqueta: 'Adobe Reader',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'adobeFlashPlayer',
      etiqueta: 'Adobe Flash Player',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'drivers',
      etiqueta: 'Drivers',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'antivirus',
      etiqueta: 'Antivirus',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Eset',
    },
    {
      id: 'skypeEmpresarial',
      etiqueta: 'Skype Empresarial',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'visorAutocad',
      etiqueta: 'Visor AutoCAD',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'teams',
      etiqueta: 'Teams',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'escritorioRemoto',
      etiqueta: 'Escritorio remoto (RDP)',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'office',
      etiqueta: 'Office',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Office 365',
    },
    {
      id: 'onedrive',
      etiqueta: 'OneDrive',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'dominio',
      etiqueta: 'Dominio',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'project',
      etiqueta: 'Project',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'visio',
      etiqueta: 'Visio',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'licenciaO365',
      etiqueta: 'Licencia O365',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'papercut',
      etiqueta: 'Papercut',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'configCorreo',
      etiqueta: 'Config. de correo',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'descompresor',
      etiqueta: 'Descompresor',
      marcadoPorDefecto: true,
      detallePorDefecto: '7Zip',
    },
    {
      id: 'firmaCorreo',
      etiqueta: 'Firma de correo',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'navegadores',
      etiqueta: 'Navegadores',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Chrome-Mozilla',
    },
    {
      id: 'soActualizado',
      etiqueta: 'S.O. actualizado',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Ok',
    },
    {
      id: 'impresora',
      etiqueta: 'Impresora',
      marcadoPorDefecto: true,
      detallePorDefecto: 'Kyocera',
    },
    {
      id: 'notepadPlusPlus',
      etiqueta: 'Notepad++',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
    {
      id: 'teamViewer',
      etiqueta: 'TeamViewer',
      marcadoPorDefecto: false,
      detallePorDefecto: '',
    },
  ];
