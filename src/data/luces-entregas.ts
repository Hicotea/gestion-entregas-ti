// Coordenadas de nodos luminosos para el fondo abstracto de Contoso TIC (1600x900).
export type TipoLuzEntregas = 'ciudad' | 'farola' | 'antena';

export interface LuzEscenaEntregas {
  x: number;
  y: number;
  r: number;
  tipo: TipoLuzEntregas;
}

export const ESCENA_ENTREGAS_VIEWBOX = { width: 1600, height: 900 } as const;

export const LUCES_ENTREGAS: readonly LuzEscenaEntregas[] = [
  { x: 220, y: 560, r: 4.0, tipo: 'ciudad' },
  { x: 360, y: 510, r: 3.6, tipo: 'ciudad' },
  { x: 510, y: 540, r: 4.4, tipo: 'farola' },
  { x: 680, y: 470, r: 4.6, tipo: 'antena' },
  { x: 840, y: 515, r: 3.8, tipo: 'ciudad' },
  { x: 980, y: 445, r: 4.8, tipo: 'antena' },
  { x: 1140, y: 490, r: 4.2, tipo: 'farola' },
  { x: 1290, y: 430, r: 4.6, tipo: 'antena' },
  { x: 1420, y: 480, r: 3.8, tipo: 'ciudad' },
  { x: 310, y: 640, r: 3.4, tipo: 'ciudad' },
  { x: 480, y: 665, r: 4.0, tipo: 'farola' },
  { x: 640, y: 610, r: 3.5, tipo: 'ciudad' },
  { x: 810, y: 645, r: 4.2, tipo: 'farola' },
  { x: 970, y: 590, r: 3.6, tipo: 'ciudad' },
  { x: 1130, y: 625, r: 4.4, tipo: 'farola' },
  { x: 1310, y: 585, r: 3.8, tipo: 'ciudad' },
  { x: 1460, y: 630, r: 4.0, tipo: 'farola' },
  { x: 410, y: 340, r: 2.8, tipo: 'ciudad' },
  { x: 740, y: 290, r: 2.8, tipo: 'ciudad' },
  { x: 1060, y: 260, r: 2.8, tipo: 'ciudad' },
  { x: 1340, y: 295, r: 2.8, tipo: 'ciudad' },
  { x: 560, y: 745, r: 3.5, tipo: 'ciudad' },
  { x: 900, y: 735, r: 3.6, tipo: 'ciudad' },
  { x: 1220, y: 725, r: 3.8, tipo: 'farola' },
];
