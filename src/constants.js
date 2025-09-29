// src/constants.js
export const EXPORT_CM = 5;
export const EXPORT_DPI = 300;

export function cmToPx(cm, dpi = EXPORT_DPI) {
  return Math.round((cm / 2.54) * dpi);
}

export const EXPORT_PX = cmToPx(EXPORT_CM);
export const HANDLE_SIZE = 10;

// Área de exportação (quadrado central visível)
export const EXPORT_MAX_PX = 500;       // limite visual do tracejado/overlay
export const EXPORT_MARGIN_RATIO = 0.9; // 90% do menor lado do canvas
