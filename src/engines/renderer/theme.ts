import type { ViewportThemeName } from './types';

/** 视口配色，与界面设计 token 保持一致。 */
export interface ViewportPalette {
  background: number;
  gridCenter: number;
  gridLine: number;
  model: number;
}

export const VIEWPORT_PALETTES: Record<ViewportThemeName, ViewportPalette> = {
  dark: {
    background: 0x101319,
    gridCenter: 0x4a5470,
    gridLine: 0x2a2f3d,
    model: 0x9fb6d6,
  },
  light: {
    background: 0xe9ecf3,
    gridCenter: 0x9aa3b5,
    gridLine: 0xcbd1dd,
    model: 0x8fa1c4,
  },
};
