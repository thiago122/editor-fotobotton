// src/editor.js
import { EXPORT_PX, HANDLE_SIZE } from './constants.js';
import {
  resizeCanvasToParent,
  getViewportScale,
  screenToCanvasCoords,
  screenToLayerLocal,
  pointInLayer,
  draw,
  updateOverlayDom,
  getLayerBaseSize,
  drawImageWithBlur,
} from './renderer.js';

export function initEditor(ids){
  // DOM
  const wrapper = document.getElementById(ids.wrapper);
  const canvas = document.getElementById(ids.canvas);
  const ctx = canvas.getContext('2d');

  const fileInput = document.getElementById(ids.fileInput);
  const bgColorInput = document.getElementById(ids.bgColorInput);
  const camadasList = document.getElementById(ids.camadasList);
  const overlayEl = document.getElementById(ids.overlay.id);
  const overlayToggle = document.getElementById(ids.overlay.toggle);
  const overlayOpacity = document.getElementById(ids.overlay.opacity);

  // Controles de texto
  const textAddBtn   = document.getElementById(ids.text?.addBtn);
  const textString   = document.getElementById(ids.text?.input);
  const textFont     = document.getElementById(ids.text?.font);
  const textSize     = document.getElementById(ids.text?.size);
  const textColor    = document.getElementById(ids.text?.color);
  const textWeight   = document.getElementById(ids.text?.weight);

  // NOVOS: sombra
  const textShadowColor   = document.getElementById(ids.text?.shadowColor);
  const textShadowBlur    = document.getElementById(ids.text?.shadowBlur);
  const textShadowOffsetX = document.getElementById(ids.text?.shadowOffsetX);
  const textShadowOffsetY = document.getElementById(ids.text?.shadowOffsetY);

  // Estado
  let camadas = [];
  let camadaAtiva = null;
  let panX = 0, panY = 0;
  let bgColor = bgColorInput.value;

  // Drag/pan/resize
  let dragPointerId = null;
  let isDraggingLayer = false;
  let layerDragStart = {x:0,y:0};
  let isPanningView = false;
  let panStart = {x:0,y:0};
  let panOrig = {x:0,y:0};

  const touchZoomState = { pointers: new Map(), initialDist: null, initialScale: 1 };

  // Resize com âncora no canto oposto (mantido)
  let isResizing = false;
  let resizeCorner = null;
  let resizeStartScale  = 1;
  let resizeDirU = { x: 0, y: 0 };
  let resizeProjStart = 1e-6;
  let resizeOppWorld = { x: 0, y: 0 };
  let resizeCos = 1, resizeSin = 0;

  function shouldShowHandles(){ return window.innerWidth > 768; }

  // Helpers IO
  function imageFileToBase64(file){
    return new Promise((resolve,reject)=>{
      const r = new FileReader();
      r.onload = ()=> resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }
  function makeImageFromSrc(src){
    return new Promise((resolve,reject)=>{
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = ()=> resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // Lista
  function renderCamadasList(){
    camadasList.innerHTML = '';
    const reversed = camadas.slice().reverse();
    reversed.forEach((layer, indexReversed)=>{
      const i = camadas.length - 1 - indexReversed;
      const div = document.createElement('div');
      div.className = 'camada-item' + (i===camadaAtiva ? ' active' : '');

      let thumbEl;
      if (layer.type === 'text') {
        thumbEl = document.createElement('div');
        thumbEl.className = 'thumb flex items-center justify-center';
        thumbEl.textContent = 'Aa';
        thumbEl.style.font = 'bold 16px system-ui';
      } else {
        thumbEl = document.createElement('img');
        thumbEl.className = 'thumb';
        thumbEl.src = layer.img?.src || layer.src || '';
        thumbEl.alt = `Miniatura da camada ${i+1}`;
        thumbEl.loading = 'lazy';
      }

      const header = document.createElement('div');
      header.className = 'camada-header';
      header.innerHTML = `<span>${layer.type === 'text' ? 'Texto' : 'Imagem'} ${i+1}</span>`;

      const actions = document.createElement('div');
      actions.className = 'camada-actions';
      actions.innerHTML = `
        <button data-action="select" data-i="${i}">Selecionar</button>
        <button data-action="up" data-i="${i}">▲</button>
        <button data-action="down" data-i="${i}">▼</button>
        <button data-action="dup" data-i="${i}">⎘</button>
        <button data-action="del" data-i="${i}" style="color:red;">✖</button>
      `;

      const controls = document.createElement('div');
      controls.className = 'camada-controls';
      controls.innerHTML = (layer.type === 'image') ? `
        <label class="inline" style="gap:8px;">
          Blur
          <input data-action="blur" data-i="${i}" type="range" min="0" max="20" step="0.1"
                 value="${layer.blur||0}" class="blur-control" aria-label="Blur da camada ${i+1}">
          <span class="blur-value" data-i="${i}">${(layer.blur||0).toFixed(1)}px</span>
        </label>
      ` : '';

      div.appendChild(thumbEl);
      div.appendChild(header);
      div.appendChild(actions);
      div.appendChild(controls);
      camadasList.appendChild(div);
    });

    updateTextControlsFromActiveLayer();
  }

  // DRAW / OVERLAY
  function redraw(){
    resizeCanvasToParent(canvas, wrapper);
    const state = { camadas, camadaAtiva, panX, panY, bgColor };
    const { exportCenterX, exportCenterY, rectSize } = draw({
      canvas, ctx, state, shouldShowHandles, handleSize: HANDLE_SIZE
    });
    updateOverlayDom(
      overlayEl,
      exportCenterX, exportCenterY, rectSize,
      overlayToggle.checked,
      overlayOpacity.value
    );
  }

  // CamadasList handlers
  function onCamadasListClick(e){
    const btn = e.target.closest('button'); if(!btn) return;
    const action = btn.dataset.action; const i = Number(btn.dataset.i);
    if(Number.isNaN(i)) return;

    if(action==='select'){ camadaAtiva = i; redraw(); renderCamadasList(); return; }
    if(action==='up' && i < camadas.length-1){
      [camadas[i],camadas[i+1]]=[camadas[i+1],camadas[i]];
      if(camadaAtiva===i) camadaAtiva=i+1; else if(camadaAtiva===i+1) camadaAtiva=i;
      redraw(); renderCamadasList(); return;
    }
    if(action==='down' && i>0){
      [camadas[i],camadas[i-1]]=[camadas[i-1],camadas[i]];
      if(camadaAtiva===i) camadaAtiva=i-1; else if(camadaAtiva===i-1) camadaAtiva=i;
      redraw(); renderCamadasList(); return;
    }
    if(action==='dup'){
      const orig = camadas[i];
      if (orig.type === 'text') {
        const dup = { ...orig, id: Date.now()+Math.random(), x:(orig.x||0)+20, y:(orig.y||0)+20 };
        camadas.splice(i+1,0, dup);
        camadaAtiva = i+1; redraw(); renderCamadasList();
      } else {
        const dupImg = new Image(); dupImg.src = orig.img?.src || orig.src;
        dupImg.onload = ()=>{
          camadas.splice(i+1,0,{ type:'image', img: dupImg, src: dupImg.src, x: orig.x+20, y: orig.y+20, scale: orig.scale, rotation: orig.rotation, blur: orig.blur, id: Date.now()+Math.random() });
          camadaAtiva = i+1; redraw(); renderCamadasList();
        };
      }
      return;
    }
    if(action==='del'){
      camadas.splice(i,1);
      if(camadaAtiva===i) camadaAtiva=null; else if(camadaAtiva>i) camadaAtiva--;
      redraw(); renderCamadasList(); return;
    }
  }
  function onCamadasListInput(e){
    const el = e.target;
    if(el.dataset.action==='blur'){
      const i = Number(el.dataset.i);
      camadas[i].blur = Number(el.value);
      const span = camadasList.querySelector(`.blur-value[data-i="${i}"]`);
      if(span) span.textContent = `${Number(el.value).toFixed(1)}px`;
      redraw();
    }
  }

  // BG / Overlay
  function onBgColorChange(e){ bgColor = e.target.value; redraw(); }
  function onOverlayToggleChange(){ redraw(); }
  function onOverlayOpacityInput(){ overlayEl.style.opacity = overlayOpacity.value; }

  // Canvas pointer down
  function onCanvasPointerDown(e){
    e.preventDefault();
    if(dragPointerId !== null) return;
    dragPointerId = e.pointerId;

    if(shouldShowHandles() && camadaAtiva != null && !(e.button === 2 || e.shiftKey)){
      const layer = camadas[camadaAtiva];
      const local = screenToLayerLocal(layer, canvas, panX, panY, e.clientX, e.clientY);
      const handleHalfCanvas = (HANDLE_SIZE/2) / getViewportScale(canvas);
      const hit = getHandleHitGeneric(layer, local, handleHalfCanvas);
      if(hit){
        isResizing = true;
        resizeCorner = hit;
        resizeStartScale = layer.scale || 1;

        const base = getLayerBaseSize(layer, ctx);
        const vx = hit.sx * base.w;
        const vy = hit.sy * base.h;
        const vLen = Math.hypot(vx, vy) || 1;
        resizeDirU = { x: vx / vLen, y: vy / vLen };
        resizeProjStart = (resizeDirU.x * local.x + resizeDirU.y * local.y) || 1e-6;

        resizeCos = Math.cos(layer.rotation || 0);
        resizeSin = Math.sin(layer.rotation || 0);

        const halfW0 = (base.w * (layer.scale||1)) / 2;
        const halfH0 = (base.h * (layer.scale||1)) / 2;
        const oppLocalX = -hit.sx * halfW0;
        const oppLocalY = -hit.sy * halfH0;
        const oppWorldOffsetX = oppLocalX * resizeCos - oppLocalY * resizeSin;
        const oppWorldOffsetY = oppLocalX * resizeSin + oppLocalY * resizeCos;

        resizeOppWorld = { x: layer.x + oppWorldOffsetX, y: layer.y + oppWorldOffsetY };

        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    if(e.button === 2 || e.shiftKey){
      isPanningView = true;
      panStart = { x: e.clientX, y: e.clientY };
      panOrig = { x: panX, y: panY };
      return;
    }
    const pos = screenToCanvasCoords(canvas, panX, panY, e.clientX, e.clientY);
    for(let i=camadas.length-1;i>=0;i--){
      if(pointInLayer(camadas[i], pos.x, pos.y, ctx)){
        camadaAtiva = i;
        isDraggingLayer = true;
        layerDragStart = { x: pos.x - (camadas[i].x||0), y: pos.y - (camadas[i].y||0) };
        redraw(); renderCamadasList();
        return;
      }
    }
    camadaAtiva = null; redraw(); renderCamadasList();
  }

  function onCanvasPointerMove(e){
    if(e.pointerId !== dragPointerId) return;

    if(shouldShowHandles() && isResizing && camadaAtiva != null){
      const layer = camadas[camadaAtiva];
      const local = screenToLayerLocal(layer, canvas, panX, panY, e.clientX, e.clientY);
      const proj = (resizeDirU.x * local.x + resizeDirU.y * local.y);
      const factor = proj / resizeProjStart;
      let newScale = Math.abs(resizeStartScale * factor);
      newScale = Math.min(Math.max(newScale, 0.05), 20);

      const base = getLayerBaseSize(layer, ctx);
      const halfW = (base.w * newScale) / 2;
      const halfH = (base.h * newScale) / 2;

      const oppLocalX = -resizeCorner.sx * halfW;
      const oppLocalY = -resizeCorner.sy * halfH;
      const oppWorldOffsetX = oppLocalX * resizeCos - oppLocalY * resizeSin;
      const oppWorldOffsetY = oppLocalX * resizeSin + oppLocalY * resizeCos;

      layer.x = resizeOppWorld.x - oppWorldOffsetX;
      layer.y = resizeOppWorld.y - oppWorldOffsetY;

      layer.scale = newScale;
      redraw();
      return;
    }

    const pos = screenToCanvasCoords(canvas, panX, panY, e.clientX, e.clientY);
    if(isDraggingLayer && camadaAtiva != null){
      camadas[camadaAtiva].x = pos.x - layerDragStart.x;
      camadas[camadaAtiva].y = pos.y - layerDragStart.y;
      redraw();
    } else if(isPanningView){
      panX = panOrig.x + (e.clientX - panStart.x);
      panY = panOrig.y + (e.clientY - panStart.y);
      redraw();
    } else {
      if(shouldShowHandles() && camadaAtiva != null){
        const layer = camadas[camadaAtiva];
        const local = screenToLayerLocal(layer, canvas, panX, panY, e.clientX, e.clientY);
        const handleHalfCanvas = (HANDLE_SIZE/2) / getViewportScale(canvas);
        const hit = getHandleHitGeneric(layer, local, handleHalfCanvas);
        if(hit){
          const ang = Math.atan2(hit.sy, hit.sx) + (layer.rotation || 0);
          const a = Math.abs((ang % Math.PI + Math.PI) % Math.PI);
          const useNESW = (a > Math.PI/4 && a < (3*Math.PI)/4);
          canvas.style.cursor = useNESW ? 'nesw-resize' : 'nwse-resize';
        } else canvas.style.cursor = 'grab';
      } else canvas.style.cursor = 'grab';
    }
  }

  function onCanvasPointerEnd(e){
    if(e.pointerId === dragPointerId){
      isDraggingLayer = false; isPanningView = false; isResizing = false; resizeCorner = null;
      dragPointerId = null; canvas.releasePointerCapture?.(e.pointerId); canvas.style.cursor = 'grab';
    }
    touchZoomState.pointers.delete(e.pointerId);
    if(touchZoomState.pointers.size < 2) touchZoomState.initialDist = null;
  }

  function onCanvasContextMenu(e){ e.preventDefault(); }

  function onCanvasWheel(e){
    if(!(e.ctrlKey || e.metaKey)) return;
    if(camadaAtiva == null) return;
    e.preventDefault();
    const pos = screenToCanvasCoords(canvas, panX, panY, e.clientX, e.clientY);
    if(!pointInLayer(camadas[camadaAtiva], pos.x, pos.y, ctx)) return;
    const delta = -e.deltaY;
    const zoomFactor = delta > 0 ? 1.08 : 0.92;
    camadas[camadaAtiva].scale = Math.min(Math.max((camadas[camadaAtiva].scale||1) * zoomFactor, 0.05), 20);
    redraw();
  }

  // Touch pinch
  function onCanvasPointerDownTouch(e){
    if(e.pointerType !== 'touch') return;
    touchZoomState.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if(touchZoomState.pointers.size === 2){
      const pts = Array.from(touchZoomState.pointers.values());
      const dx = pts[0].x - pts[1].x; const dy = pts[0].y - pts[1].y;
      const dist = Math.hypot(dx, dy);
      touchZoomState.initialDist = dist;
      if(camadaAtiva != null) touchZoomState.initialScale = camadas[camadaAtiva].scale || 1;
    }
  }
  function onCanvasPointerMoveTouch(e){
    if(!touchZoomState.pointers.has(e.pointerId)) return;
    touchZoomState.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if(touchZoomState.pointers.size === 2 && touchZoomState.initialDist && camadaAtiva != null){
      const pts = Array.from(touchZoomState.pointers.values());
      const dx = pts[0].x - pts[1].x; const dy = pts[0].y - pts[1].y;
      const dist = Math.hypot(dx, dy);
      const factor = dist / touchZoomState.initialDist;
      camadas[camadaAtiva].scale = Math.min(Math.max((touchZoomState.initialScale || 1) * factor, 0.05), 20);
      redraw();
    }
  }

  // Upload imagem
  async function addFileAsLayer(file){
    try{
      const b = await imageFileToBase64(file);
      const img = await makeImageFromSrc(b);
      const scaleFit = Math.min(EXPORT_PX / img.width, EXPORT_PX / img.height) * 0.9;
      camadas.push({ type:'image', img, src:b, x:0, y:0, scale: scaleFit, rotation:0, blur:0, id: Date.now()+Math.random() });
      camadaAtiva = camadas.length - 1;
    }catch(err){ console.error('erro carregando imagem', err); }
  }
  async function onFileInputChange(e){
    const files = Array.from(e.target.files || []);
    for(const f of files){ await addFileAsLayer(f); }
    fileInput.value = '';
    redraw(); renderCamadasList();
  }

  // Texto
  function addTextLayerFromControls() {
    const text = (textString?.value ?? 'Seu texto').slice(0, 500);
    const fontFamily = textFont?.value || 'system-ui, Arial, sans-serif';
    const fontSize = Number(textSize?.value || 64);
    const color = textColor?.value || '#000000';
    const fontWeight = (textWeight?.value ?? '400') + '';

    // sombra (defaults)
    const shadowColor   = textShadowColor?.value ?? 'rgba(0,0,0,0)';
    const shadowBlur    = Number(textShadowBlur?.value ?? 0);
    const shadowOffsetX = Number(textShadowOffsetX?.value ?? 0);
    const shadowOffsetY = Number(textShadowOffsetY?.value ?? 0);

    const base = { type:'text', text, fontFamily, fontSize, color, fontWeight, shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, x:0, y:0, scale:1, rotation:0 };
    const { w: baseW } = getLayerBaseSize(base, ctx);
    let scale = 1;
    if (baseW > EXPORT_PX * 0.9) scale = (EXPORT_PX * 0.9) / baseW;

    camadas.push({ ...base, scale, id: Date.now()+Math.random() });
    camadaAtiva = camadas.length - 1;

    redraw(); renderCamadasList();
  }

  function updateTextControlsFromActiveLayer(){
    if (camadaAtiva == null) return;
    const layer = camadas[camadaAtiva];
    if (layer?.type !== 'text') return;
    if (textString)        textString.value        = layer.text ?? '';
    if (textFont)          textFont.value          = layer.fontFamily ?? 'system-ui, Arial, sans-serif';
    if (textSize)          textSize.value          = String(layer.fontSize ?? 64);
    if (textColor)         textColor.value         = layer.color ?? '#000000';
    if (textWeight)        textWeight.value        = (layer.fontWeight ?? '400') + '';
    if (textShadowColor)   textShadowColor.value   = layer.shadowColor   ?? 'rgba(0,0,0,0)';
    if (textShadowBlur)    textShadowBlur.value    = String(layer.shadowBlur    ?? 0);
    if (textShadowOffsetX) textShadowOffsetX.value = String(layer.shadowOffsetX ?? 0);
    if (textShadowOffsetY) textShadowOffsetY.value = String(layer.shadowOffsetY ?? 0);
  }

  function onTextStringInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.text = textString.value.slice(0, 500);
    redraw(); renderCamadasList();
  }
  function onTextFontChange(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.fontFamily = textFont.value;
    redraw(); renderCamadasList();
  }
  function onTextSizeInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    const v = Number(textSize.value || 64);
    l.fontSize = Math.max(4, Math.min(512, v));
    redraw(); renderCamadasList();
  }
  function onTextColorInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.color = textColor.value;
    redraw(); renderCamadasList();
  }
  function onTextWeightChange(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.fontWeight = (textWeight.value || '400') + '';
    redraw(); renderCamadasList();
  }

  // NOVOS handlers: sombra
  function onTextShadowColorInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.shadowColor = textShadowColor.value;
    redraw(); renderCamadasList();
  }
  function onTextShadowBlurInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.shadowBlur = Math.max(0, Number(textShadowBlur.value || 0));
    redraw(); renderCamadasList();
  }
  function onTextShadowOffsetXInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.shadowOffsetX = Number(textShadowOffsetX.value || 0);
    redraw(); renderCamadasList();
  }
  function onTextShadowOffsetYInput(){
    if (camadaAtiva == null) return;
    const l = camadas[camadaAtiva]; if (l?.type !== 'text') return;
    l.shadowOffsetY = Number(textShadowOffsetY.value || 0);
    redraw(); renderCamadasList();
  }

  // Window
  function onWindowResize(){ resizeCanvasToParent(canvas, wrapper); redraw(); }

  // JSON
  function getJson(){
    return {
      camadas: camadas.map(l => {
        if (l.type === 'text') {
          const { text, fontFamily, fontSize, fontWeight, color, shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, x, y, scale, rotation } = l;
          return { type:'text', text, fontFamily, fontSize, fontWeight, color, shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, x, y, scale, rotation };
        }
        return { type:'image', x:l.x, y:l.y, scale:l.scale, rotation:l.rotation, blur:l.blur, src:(l.img?.src || l.src) };
      }),
      panX, panY, bgColor,
      overlay: { visible: overlayToggle.checked, opacity: overlayOpacity.value }
    };
  }

  async function loadJson(data){
    if(!Array.isArray(data.camadas)){ alert('JSON inválido'); return; }
    camadas = [];
    for(const ld of data.camadas){
      if(ld.type === 'text'){
        camadas.push({
          type:'text',
          text: ld.text || '',
          fontFamily: ld.fontFamily || 'system-ui, Arial, sans-serif',
          fontSize: ld.fontSize || 64,
          fontWeight: (ld.fontWeight ?? '400') + '',
          color: ld.color || '#000000',
          shadowColor:   ld.shadowColor   ?? 'rgba(0,0,0,0)',
          shadowBlur:    Number(ld.shadowBlur    ?? 0),
          shadowOffsetX: Number(ld.shadowOffsetX ?? 0),
          shadowOffsetY: Number(ld.shadowOffsetY ?? 0),
          x: ld.x||0, y: ld.y||0, scale: ld.scale||1, rotation: ld.rotation||0,
          id: Date.now()+Math.random()
        });
        continue;
      }
      const src = ld.src; if(!src) continue;
      const img = await makeImageFromSrc(src);
      camadas.push({ type:'image', img, src, x: ld.x||0, y: ld.y||0, scale: ld.scale||1, rotation: ld.rotation||0, blur: ld.blur||0, id: Date.now()+Math.random() });
    }
    camadaAtiva = camadas.length ? 0 : null;

    panX = data.panX || 0; panY = data.panY || 0; bgColor = data.bgColor || '#ffffff';
    bgColorInput.value = bgColor;

    if(data.overlay){
      overlayToggle.checked = !!data.overlay.visible;
      overlayOpacity.value = data.overlay.opacity ?? overlayOpacity.value;
    }
    renderCamadasList();
    redraw();
  }

  // Export helpers
  function renderToExportCanvas(fromJson){
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = EXPORT_PX; exportCanvas.height = EXPORT_PX;
    const exportCtx = exportCanvas.getContext('2d');
    const bg = fromJson?.bgColor ?? bgColor;
    exportCtx.fillStyle = bg;
    exportCtx.fillRect(0,0,EXPORT_PX,EXPORT_PX);
    exportCtx.translate(EXPORT_PX/2, EXPORT_PX/2);
    const sourceCamadas = fromJson?.camadas || camadas;
    const list = sourceCamadas.map(l => ({ ...l }));
    return { exportCanvas, exportCtx, list };
  }
  async function renderJsonToDataURL(json){
    const { exportCanvas, exportCtx, list } = renderToExportCanvas(json);
    for(const l of list){
      exportCtx.save();
      exportCtx.translate(l.x || 0, l.y || 0);
      exportCtx.rotate(l.rotation || 0);

      if (l.type === 'text') {
        const fontPx = Math.max(1, (l.fontSize || 64) * (l.scale || 1));
        const family = l.fontFamily || 'system-ui, Arial, sans-serif';
        const weight = (l.fontWeight ?? '400') + '';
        exportCtx.fillStyle = l.color || '#000';
        exportCtx.textAlign = 'center';
        exportCtx.textBaseline = 'middle';
        exportCtx.font = `${weight} ${fontPx}px ${family}`;

        // Sombra também na exportação (escala acompanha l.scale)
        exportCtx.shadowColor   = l.shadowColor   ?? 'rgba(0,0,0,0)';
        exportCtx.shadowBlur    = Math.max(0, (l.shadowBlur    || 0) * (l.scale || 1));
        exportCtx.shadowOffsetX = (l.shadowOffsetX || 0) * (l.scale || 1);
        exportCtx.shadowOffsetY = (l.shadowOffsetY || 0) * (l.scale || 1);

        exportCtx.fillText(l.text || '', 0, 0);
      } else {
        if(!l.src){ exportCtx.restore(); continue; }
        const img = await new Promise((resolve,reject)=>{
          const im = new Image(); im.crossOrigin = 'anonymous';
          im.onload = ()=> resolve(im); im.onerror = reject; im.src = l.src;
        });
        const w = img.width * (l.scale || 1);
        const h = img.height * (l.scale || 1);
        if (l.blur > 0) exportCtx.filter = `blur(${l.blur}px)`;
        exportCtx.drawImage(img, -w/2, -h/2, w, h);
      }
      exportCtx.restore();
    }
    return exportCanvas.toDataURL('image/png');
  }

  // Listeners
  function attachEventListeners(){
    camadasList.addEventListener('click', onCamadasListClick);
    camadasList.addEventListener('input', onCamadasListInput);

    bgColorInput.addEventListener('input', onBgColorChange);
    overlayToggle.addEventListener('change', onOverlayToggleChange);
    overlayOpacity.addEventListener('input', onOverlayOpacityInput);

    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointermove',  onCanvasPointerMove);
    canvas.addEventListener('pointerup',    onCanvasPointerEnd);
    canvas.addEventListener('pointercancel',onCanvasPointerEnd);
    canvas.addEventListener('contextmenu',  onCanvasContextMenu);
    canvas.addEventListener('wheel',        onCanvasWheel, { passive:false });

    canvas.addEventListener('pointerdown', onCanvasPointerDownTouch);
    canvas.addEventListener('pointermove', onCanvasPointerMoveTouch);

    fileInput.addEventListener('change', onFileInputChange);

    window.addEventListener('resize', onWindowResize);

    if (textAddBtn)  textAddBtn.addEventListener('click', addTextLayerFromControls);
    if (textString)  textString.addEventListener('input', onTextStringInput);
    if (textFont)    textFont.addEventListener('change', onTextFontChange);
    if (textSize)    textSize.addEventListener('input', onTextSizeInput);
    if (textColor)   textColor.addEventListener('input', onTextColorInput);
    if (textWeight)  textWeight.addEventListener('change', onTextWeightChange);

    // Sombra
    if (textShadowColor)   textShadowColor.addEventListener('input', onTextShadowColorInput);
    if (textShadowBlur)    textShadowBlur.addEventListener('input', onTextShadowBlurInput);
    if (textShadowOffsetX) textShadowOffsetX.addEventListener('input', onTextShadowOffsetXInput);
    if (textShadowOffsetY) textShadowOffsetY.addEventListener('input', onTextShadowOffsetYInput);
  }

  // Init
  function initialDraw(){ resizeCanvasToParent(canvas, wrapper); redraw(); renderCamadasList(); }
  overlayEl.style.opacity = overlayOpacity.value;
  overlayEl.style.display = overlayToggle.checked ? 'block' : 'none';
  overlayEl.style.backgroundImage = `url("")`;

  attachEventListeners();
  initialDraw();

  return {
    nodes: { wrapper, canvas, ctx, overlayEl, overlayToggle, overlayOpacity, camadasList },
    redraw,
    getJson,
    loadJson,
    addFileAsLayer,
    renderJsonToDataURL,
  };
}

// Handles para image|text (usa base size do renderer)
function getHandleHitGeneric(layer, local, handleHalfSizeCanvas){
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const { w, h } = getLayerBaseSize(layer, ctx);
  const halfW = (w * (layer.scale || 1)) / 2;
  const halfH = (h * (layer.scale || 1)) / 2;
  const corners = [
    { x:-halfW, y:-halfH, sx:-1, sy:-1 },
    { x: halfW, y:-halfH, sx: 1, sy:-1 },
    { x: halfW, y:  halfH, sx: 1, sy: 1 },
    { x:-halfW, y:  halfH, sx:-1, sy: 1 },
  ];
  return corners.find(c =>
    Math.abs(local.x - c.x) <= handleHalfSizeCanvas &&
    Math.abs(local.y - c.y) <= handleHalfSizeCanvas
  ) || null;
}
