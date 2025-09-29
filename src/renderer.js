// src/renderer.js
import { EXPORT_PX, EXPORT_MAX_PX, EXPORT_MARGIN_RATIO } from './constants.js';

/* ========= Detecção REAL: blur em drawImage funciona? ========= */
const CANVAS_FILTER_DRAWIMAGE_OK = (() => {
  try {
    const c = document.createElement('canvas'); c.width = 12; c.height = 12;
    const ctx = c.getContext('2d'); if (!ctx || typeof ctx.filter === 'undefined') return false;

    const src = document.createElement('canvas'); src.width = 12; src.height = 12;
    const sctx = src.getContext('2d');
    sctx.fillStyle = '#000'; sctx.fillRect(0, 0, 6, 12);
    sctx.fillStyle = '#fff'; sctx.fillRect(6, 0, 6, 12);

    ctx.clearRect(0,0,12,12);
    ctx.filter = 'none';
    ctx.drawImage(src, 0, 0);
    const a = ctx.getImageData(6, 6, 1, 1).data[0];

    ctx.clearRect(0,0,12,12);
    ctx.filter = 'blur(2px)';
    ctx.drawImage(src, 0, 0);
    const b = ctx.getImageData(6, 6, 1, 1).data[0];

    return Math.abs(a - b) > 5;
  } catch {
    return false;
  }
})();

/* ========= Fallback: box blur separável ========= */
function boxBlur(srcImageData, radius) {
  const { width: w, height: h } = srcImageData;
  const src = srcImageData.data;
  const dst = new Uint8ClampedArray(src.length);
  const tmp = new Uint8ClampedArray(src.length);

  const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);

  // Horizontal
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    const pr = new Uint32Array(w + 1);
    const pg = new Uint32Array(w + 1);
    const pb = new Uint32Array(w + 1);
    const pa = new Uint32Array(w + 1);
    for (let x = 0; x < w; x++) {
      const i = row + x * 4;
      pr[x + 1] = pr[x] + src[i];
      pg[x + 1] = pg[x] + src[i + 1];
      pb[x + 1] = pb[x] + src[i + 2];
      pa[x + 1] = pa[x] + src[i + 3];
    }
    for (let x = 0; x < w; x++) {
      const x0 = clamp(x - radius, 0, w);
      const x1 = clamp(x + radius + 1, 0, w);
      const idx = row + x * 4;
      const count = x1 - x0;
      tmp[idx]     = (pr[x1] - pr[x0]) / count;
      tmp[idx + 1] = (pg[x1] - pg[x0]) / count;
      tmp[idx + 2] = (pb[x1] - pb[x0]) / count;
      tmp[idx + 3] = (pa[x1] - pa[x0]) / count;
    }
  }

  // Vertical
  for (let x = 0; x < w; x++) {
    const pr = new Uint32Array(h + 1);
    const pg = new Uint32Array(h + 1);
    const pb = new Uint32Array(h + 1);
    const pa = new Uint32Array(h + 1);
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      pr[y + 1] = pr[y] + tmp[i];
      pg[y + 1] = pg[y] + tmp[i + 1];
      pb[y + 1] = pb[y] + tmp[i + 2];
      pa[y + 1] = pa[y] + tmp[i + 3];
    }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h, y + radius + 1);
      const count = y1 - y0;
      const idx = (y * w + x) * 4;
      dst[idx]     = (pr[y1] - pr[y0]) / count;
      dst[idx + 1] = (pg[y1] - pg[y0]) / count;
      dst[idx + 2] = (pb[y1] - pb[y0]) / count;
      dst[idx + 3] = (pa[y1] - pa[y0]) / count;
    }
  }

  return new ImageData(dst, w, h);
}

/* ========= API: desenhar imagem com blur (fallback iOS) ========= */
export function drawImageWithBlur(ctx, img, dx, dy, dw, dh, blurPx = 0) {
  const radius = Math.round(Math.max(0, blurPx));
  if (!radius) {
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }
  if (CANVAS_FILTER_DRAWIMAGE_OK) {
    ctx.save();
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return;
  }
  const ow = Math.max(1, Math.round(dw));
  const oh = Math.max(1, Math.round(dh));
  const off = document.createElement('canvas');
  off.width = ow; off.height = oh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  octx.drawImage(img, 0, 0, ow, oh);
  const imageData = octx.getImageData(0, 0, ow, oh);
  const blurred = boxBlur(imageData, radius);
  octx.putImageData(blurred, 0, 0);
  ctx.drawImage(off, dx, dy, dw, dh);
}

/* ========= Helpers de layout ========= */
export function resizeCanvasToParent(canvas, parentEl) {
  const r = parentEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width));
  const h = Math.max(1, Math.round(r.height));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

export function getViewportScale(canvas) {
  const base = Math.min(canvas.width, canvas.height) * EXPORT_MARGIN_RATIO;
  const rectSize = Math.min(base, EXPORT_MAX_PX);
  return rectSize / EXPORT_PX;
}

export function screenToCanvasCoords(canvas, panX, panY, px, py) {
  const rect = canvas.getBoundingClientRect();
  const viewportScale = getViewportScale(canvas);
  const cx = px - rect.left - canvas.width / 2 - panX;
  const cy = py - rect.top  - canvas.height / 2 - panY;
  return { x: cx / viewportScale, y: cy / viewportScale };
}

export function screenToLayerLocal(layer, canvas, panX, panY, clientX, clientY) {
  const p = screenToCanvasCoords(canvas, panX, panY, clientX, clientY);
  const cos = Math.cos(-(layer.rotation || 0));
  const sin = Math.sin(-(layer.rotation || 0));
  const dx = p.x - layer.x;
  const dy = p.y - layer.y;
  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

/** Mede o retângulo base (scale=1) de uma camada (imagem OU texto). */
export function getLayerBaseSize(layer, ctx) {
  if (layer.type === 'text') {
    const family = layer.fontFamily || 'system-ui, Arial, sans-serif';
    const weight = (layer.fontWeight ?? '400') + '';
    ctx.save();
    ctx.font = `${weight} ${layer.fontSize}px ${family}`;
    const m = ctx.measureText(layer.text || '');
    ctx.restore();
    const ascent = ('actualBoundingBoxAscent' in m) ? m.actualBoundingBoxAscent : 0.8 * layer.fontSize;
    const descent = ('actualBoundingBoxDescent' in m) ? m.actualBoundingBoxDescent : 0.2 * layer.fontSize;
    const h = Math.max(1, ascent + descent);
    const w = Math.max(1, m.width);
    return { w, h };
  }
  const img = layer.img;
  const w = Math.max(1, img?.width  || 1);
  const h = Math.max(1, img?.height || 1);
  return { w, h };
}

/** Hit test no retângulo local (usa baseSize*scale). */
export function pointInLayer(layer, px, py, ctx) {
  const cos = Math.cos(-(layer.rotation || 0));
  const sin = Math.sin(-(layer.rotation || 0));
  const dx = px - layer.x;
  const dy = py - layer.y;
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;

  const { w, h } = getLayerBaseSize(layer, ctx);
  const halfW = (w * (layer.scale || 1)) / 2;
  const halfH = (h * (layer.scale || 1)) / 2;
  return localX >= -halfW && localX <= halfW && localY >= -halfH && localY <= halfH;
}

/** Overlay DOM */
export function updateOverlayDom(overlayEl, centerX, centerY, rectSize, visible, opacity) {
  if (!visible) { overlayEl.style.display = 'none'; return; }
  overlayEl.style.display = 'block';
  overlayEl.style.opacity = String(opacity);
  overlayEl.style.left = Math.round(centerX - rectSize / 2) + 'px';
  overlayEl.style.top = Math.round(centerY - rectSize / 2) + 'px';
  overlayEl.style.width = Math.round(rectSize) + 'px';
  overlayEl.style.height = Math.round(rectSize) + 'px';
}

/* ======== Desenho ======== */
function drawImageLayer(ctx, layer, w, h) {
  ctx.save();
  const blur = layer.blur || 0;
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(layer.img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawTextLayer(ctx, layer, scaleCanvas) {
  const fontPx = Math.max(1, (layer.fontSize || 40) * scaleCanvas);
  const family = layer.fontFamily || 'system-ui, Arial, sans-serif';
  const weight = (layer.fontWeight ?? '400') + '';

  // Sombra escalada (offset/blur acompanham o scale)
  const shColor = layer.shadowColor || 'rgba(0,0,0,0)';
  const shBlur  = Math.max(0, (layer.shadowBlur  || 0) * scaleCanvas);
  const shOX    = (layer.shadowOffsetX || 0) * scaleCanvas;
  const shOY    = (layer.shadowOffsetY || 0) * scaleCanvas;

  ctx.save();
  ctx.fillStyle = layer.color || '#000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${weight} ${fontPx}px ${family}`;

  ctx.shadowColor   = shColor;
  ctx.shadowBlur    = shBlur;
  ctx.shadowOffsetX = shOX;
  ctx.shadowOffsetY = shOY;

  ctx.fillText(layer.text || '', 0, 0);
  ctx.restore();
}

/** Draw principal */
export function draw({ canvas, ctx, state, shouldShowHandles, handleSize }) {
  const { camadas, camadaAtiva, panX, panY, bgColor } = state;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const viewportScale = getViewportScale(canvas);

  const exportCenterX = canvas.width / 2;
  const exportCenterY = canvas.height / 2;
  const sceneCenterX = exportCenterX + panX;
  const sceneCenterY = exportCenterY + panY;

  ctx.save();
  ctx.translate(sceneCenterX, sceneCenterY);

  camadas.forEach((layer, i) => {
    const type = layer.type || 'image';
    const { w: baseW, h: baseH } = getLayerBaseSize(layer, ctx);
    const wCanvas = baseW * (layer.scale || 1) * viewportScale;
    const hCanvas = baseH * (layer.scale || 1) * viewportScale;

    ctx.save();
    ctx.translate(layer.x * viewportScale, layer.y * viewportScale);
    ctx.rotate(layer.rotation || 0);

    if (type === 'text') {
      drawTextLayer(ctx, layer, viewportScale * (layer.scale || 1));
    } else {
      drawImageLayer(ctx, layer, wCanvas, hCanvas);
    }

    if (i === camadaAtiva && shouldShowHandles()) {
      const handleHalf = (handleSize / 2) / viewportScale;
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(25, 0, 255, 0.9)';
      ctx.setLineDash([6, 6]);
      ctx.strokeRect(-wCanvas / 2, -hCanvas / 2, wCanvas, hCanvas);

      const corners = [
        { x: -wCanvas / 2, y: -hCanvas / 2 },
        { x:  wCanvas / 2, y: -hCanvas / 2 },
        { x:  wCanvas / 2, y:  hCanvas / 2 },
        { x: -wCanvas / 2, y:  hCanvas / 2 },
      ];
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      corners.forEach(c => {
        ctx.beginPath();
        ctx.rect(c.x - handleHalf, c.y - handleHalf, handleHalf * 2, handleHalf * 2);
        ctx.fill(); ctx.stroke();
      });
    }
    ctx.restore();
  });
  ctx.restore();

  const base = Math.min(canvas.width, canvas.height) * EXPORT_MARGIN_RATIO;
  const rectSize = Math.min(base, EXPORT_MAX_PX);

  return { exportCenterX, exportCenterY, rectSize, viewportScale };
}
