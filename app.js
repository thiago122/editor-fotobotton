(() => {
  // ===== Config exportação física
  const EXPORT_CM = 5;
  const EXPORT_DPI = 300;
  function cmToPx(cm, dpi=EXPORT_DPI){ return Math.round((cm/2.54)*dpi); }
  const EXPORT_PX = cmToPx(EXPORT_CM);

  // ===== DOM Editor
  const wrapper = document.getElementById('wrapper');
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');

  const fileInput = document.getElementById('fileInput');
  const exportBtn = document.getElementById('exportBtn');
  const previewExportBtn = document.getElementById('previewExportBtn');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const importJsonBtn = document.getElementById('importJsonBtn');
  const importJsonInput = document.getElementById('importJsonInput');

  const bgColorInput = document.getElementById('bgColorInput');
  const camadasList = document.getElementById('camadasList');

  const overlayEl = document.getElementById('overlayReference');
  const overlayToggle = document.getElementById('overlayToggle');
  const overlayOpacity = document.getElementById('overlayOpacity');

  const saveToGalleryBtn = document.getElementById('saveToGalleryBtn');
  const currentItemLabel = document.getElementById('currentItemLabel');

  // ===== DOM Galeria
  const galleryInput = document.getElementById('galleryInput');
  const dropZone = document.getElementById('dropZone');
  const galleryGrid = document.getElementById('galleryGrid');
  const galleryImportJsonBtn = document.getElementById('galleryImportJsonBtn');
  const galleryImportJsonInput = document.getElementById('galleryImportJsonInput');
  const galleryExportJsonBtn = document.getElementById('galleryExportJsonBtn');
  const galleryImportAllBtn = document.getElementById('galleryImportAllBtn');
  const galleryImportAllInput = document.getElementById('galleryImportAllInput');

  // ===== Estado do Editor
  let camadas = []; // { img, x,y,scale,rotation,blur, id }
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
  let touchZoomState = { pointers: new Map(), initialDist: null, initialScale: 1 };

  function shouldShowHandles(){ return window.innerWidth > 768; }
  let isResizing = false;
  let resizeCorner = null;
  const HANDLE_SIZE = 10;
  let resizeStartRadius = 0;
  let resizeStartScale  = 1;

  // ======= GALERIA (somente em memória) =======
  const galleryItems = []; // {id, name, originalDataURL, previewDataURL, json}
  function uid(){ return 'g_' + Math.random().toString(36).slice(2) + Date.now().toString(36); }

  // ===== Helpers gerais
  let lastCanvasW = -1, lastCanvasH = -1;
  function resizeCanvasToWrapper(){
    const r = wrapper.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (w !== lastCanvasW || h !== lastCanvasH) {
      lastCanvasW = w; lastCanvasH = h;
      canvas.width = w;
      canvas.height = 700 ;
    }
  }
  function getViewportScale(){
    // Base: 90% do menor lado do canvas, mas limitado a 500px (área de exportação máxima)
    const base = Math.min(canvas.width, canvas.height) * 0.9;
    const rectSize = Math.min(base, 500);
    return rectSize / EXPORT_PX;
  }
  function screenToCanvasCoords(px, py){
    const rect = canvas.getBoundingClientRect();
    const viewportScale = getViewportScale();
    const cx = px - rect.left - canvas.width/2 - panX;
    const cy = py - rect.top - canvas.height/2 - panY;
    return { x: cx / viewportScale, y: cy / viewportScale };
  }
  function screenToLayerLocal(layer, clientX, clientY){
    const p = screenToCanvasCoords(clientX, clientY);
    const cos = Math.cos(-(layer.rotation||0));
    const sin = Math.sin(-(layer.rotation||0));
    const dx = p.x - layer.x;
    const dy = p.y - layer.y;
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }
  function pointInLayer(layer, px, py){
    const cos = Math.cos(-(layer.rotation||0));
    const sin = Math.sin(-(layer.rotation||0));
    const dx = px - layer.x;
    const dy = py - layer.y;
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    const halfW = (layer.img.width * layer.scale)/2;
    const halfH = (layer.img.height * layer.scale)/2;
    return localX >= -halfW && localX <= halfW && localY >= -halfH && localY <= halfH;
  }
  function getHandleHit(layer, local, handleHalfSizeCanvas){
    const halfW = (layer.img.width * layer.scale)/2;
    const halfH = (layer.img.height * layer.scale)/2;
    const corners = [
      { x:-halfW, y:-halfH, sx:-1, sy:-1 },
      { x: halfW, y:-halfH, sx: 1, sy:-1 },
      { x: halfW, y: halfH, sx: 1, sy: 1 },
      { x:-halfW, y: halfH, sx:-1, sy: 1 },
    ];
    return corners.find(c =>
      Math.abs(local.x - c.x) <= handleHalfSizeCanvas &&
      Math.abs(local.y - c.y) <= handleHalfSizeCanvas
    ) || null;
  }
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

  // ===== UI da lista de camadas (ordem invertida + miniaturas)
  function renderCamadasList(){
    camadasList.innerHTML = '';
    const reversed = camadas.slice().reverse();
    reversed.forEach((layer, indexReversed)=>{
      const i = camadas.length - 1 - indexReversed;

      const div = document.createElement('div');
      div.className = 'camada-item' + (i===camadaAtiva ? ' active' : '');

      const imgEl = document.createElement('img');
      imgEl.className = 'thumb';
      imgEl.src = layer.img?.src || '';
      imgEl.alt = `Miniatura da camada ${i+1}`;
      imgEl.loading = 'lazy';

      const header = document.createElement('div');
      header.className = 'camada-header';
      header.innerHTML = `<span>Camada ${i+1}</span>`;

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
      controls.innerHTML = `
        <label class="inline" style="gap:8px;">
          Blur
          <input data-action="blur" data-i="${i}" type="range" min="0" max="20" step="0.1"
                 value="${layer.blur||0}" class="blur-control" aria-label="Blur da camada ${i+1}">
          <span class="blur-value" data-i="${i}">${(layer.blur||0).toFixed(1)}px</span>
        </label>
      `;

      div.appendChild(imgEl);
      div.appendChild(header);
      div.appendChild(actions);
      div.appendChild(controls);
      camadasList.appendChild(div);
    });
  }
  camadasList.addEventListener('click', e=>{
    const btn = e.target.closest('button'); if(!btn) return;
    const action = btn.dataset.action; const i = Number(btn.dataset.i);
    if(Number.isNaN(i)) return;

    if(action==='select'){ camadaAtiva = i; draw(); renderCamadasList(); return; }
    if(action==='up' && i < camadas.length-1){
      [camadas[i],camadas[i+1]]=[camadas[i+1],camadas[i]];
      if(camadaAtiva===i) camadaAtiva=i+1; else if(camadaAtiva===i+1) camadaAtiva=i;
      draw(); renderCamadasList(); return;
    }
    if(action==='down' && i>0){
      [camadas[i],camadas[i-1]]=[camadas[i-1],camadas[i]];
      if(camadaAtiva===i) camadaAtiva=i-1; else if(camadaAtiva===i-1) camadaAtiva=i;
      draw(); renderCamadasList(); return;
    }
    if(action==='dup'){
      const orig = camadas[i];
      const dupImg = new Image(); dupImg.src = orig.img.src;
      dupImg.onload = ()=>{
        camadas.splice(i+1,0,{ img: dupImg, x: orig.x+20, y: orig.y+20, scale: orig.scale, rotation: orig.rotation, blur: orig.blur, id: Date.now()+Math.random() });
        camadaAtiva = i+1; draw(); renderCamadasList();
      };
      return;
    }
    if(action==='del'){
      camadas.splice(i,1);
      if(camadaAtiva===i) camadaAtiva=null; else if(camadaAtiva>i) camadaAtiva--;
      draw(); renderCamadasList(); return;
    }
  });
  camadasList.addEventListener('input', e=>{
    const el = e.target;
    if(el.dataset.action==='blur'){
      const i = Number(el.dataset.i);
      camadas[i].blur = Number(el.value);
      const span = camadasList.querySelector(`.blur-value[data-i="\${i}"]`);
      if(span) span.textContent = `\${Number(el.value).toFixed(1)}px`;
      draw();
    }
  });

  // ===== Desenho do editor
  function draw(){
    // NÃO redimensionar o canvas aqui – evita loop de layout
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = bgColor; ctx.fillRect(0,0,canvas.width,canvas.height);

    const viewportScale = getViewportScale();

    // Centro fixo da área de exportação (SEM pan)
    const exportCenterX = canvas.width/2;
    const exportCenterY = canvas.height/2;

    // Centro da cena (COM pan) – usado para desenhar as camadas
    const sceneCenterX = exportCenterX + panX;
    const sceneCenterY = exportCenterY + panY;

    ctx.save();
    ctx.translate(sceneCenterX, sceneCenterY);

    camadas.forEach((layer,i)=>{
      ctx.save();
      ctx.translate(layer.x * viewportScale, layer.y * viewportScale);
      ctx.rotate(layer.rotation || 0);

      const w = layer.img.width * layer.scale * viewportScale;
      const h = layer.img.height * layer.scale * viewportScale;

      // IMAGEM com blur
      ctx.save();
      ctx.filter = `blur(\${layer.blur||0}px)`;
      ctx.drawImage(layer.img, -w/2, -h/2, w, h);
      ctx.restore();

      // UI (borda + alças) sempre nítidas
      if(i===camadaAtiva && shouldShowHandles()){
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,0,0,0.9)';
        ctx.setLineDash([10,10]);
        ctx.strokeRect(-w/2, -h/2, w, h);

        const handleHalf = (HANDLE_SIZE / 2) / viewportScale;
        const corners = [
          { x:-w/2, y:-h/2 }, { x:w/2, y:-h/2 },
          { x:w/2,  y:h/2  }, { x:-w/2,y:h/2  }
        ];
        ctx.setLineDash([]);
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#ff0000';
        corners.forEach(c=>{
          ctx.beginPath();
          ctx.rect(c.x - handleHalf, c.y - handleHalf, handleHalf*2, handleHalf*2);
          ctx.fill(); ctx.stroke();
        });
      }
      ctx.restore();
    });
    ctx.restore();

    // guia área de exportação sempre central e limitada a 500px
    const base = Math.min(canvas.width, canvas.height) * 0.9;
    const rectSize = Math.min(base, 500);
    ctx.save();
    ctx.lineWidth = 3; ctx.strokeStyle = 'red'; ctx.setLineDash([10,10]);
    ctx.beginPath(); ctx.rect(exportCenterX - rectSize/2, exportCenterY - rectSize/2, rectSize, rectSize); ctx.stroke();
    ctx.restore();

    updateOverlay(exportCenterX, exportCenterY, rectSize);
  }
  function updateOverlay(centerX, centerY, rectSize){
    if(!overlayToggle.checked){ overlayEl.style.display = 'none'; return; }
    overlayEl.style.display = 'block';
    overlayEl.style.opacity = overlayOpacity.value;
    overlayEl.style.left = Math.round(centerX - rectSize/2) + 'px';
    overlayEl.style.top  = Math.round(centerY - rectSize/2) + 'px';
    overlayEl.style.width  = Math.round(rectSize) + 'px';
    overlayEl.style.height = Math.round(rectSize) + 'px';
  }

  // ===== Eventos editor (pointer)
  canvas.addEventListener('pointerdown', e=>{
    e.preventDefault();
    if(dragPointerId !== null) return;
    dragPointerId = e.pointerId;

    if(shouldShowHandles() && camadaAtiva != null && !(e.button === 2 || e.shiftKey)){
      const layer = camadas[camadaAtiva];
      const local = screenToLayerLocal(layer, e.clientX, e.clientY);
      const handleHalfCanvas = (HANDLE_SIZE/2) / getViewportScale();
      const hit = getHandleHit(layer, local, handleHalfCanvas);
      if(hit){
        isResizing = true; resizeCorner = hit;
        resizeStartScale = layer.scale;
        resizeStartRadius = Math.hypot(local.x, local.y) || 1;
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
    const pos = screenToCanvasCoords(e.clientX, e.clientY);
    for(let i=camadas.length-1;i>=0;i--){
      if(pointInLayer(camadas[i], pos.x, pos.y)){
        camadaAtiva = i;
        isDraggingLayer = true;
        layerDragStart = { x: pos.x - camadas[i].x, y: pos.y - camadas[i].y };
        draw(); renderCamadasList();
        return;
      }
    }
    camadaAtiva = null; draw(); renderCamadasList();
  });
  canvas.addEventListener('pointermove', e=>{
    if(e.pointerId !== dragPointerId) return;
    if(shouldShowHandles() && isResizing && camadaAtiva != null){
      const layer = camadas[camadaAtiva];
      const local = screenToLayerLocal(layer, e.clientX, e.clientY);
      const r = Math.hypot(local.x, local.y) || 1;
      let newScale = resizeStartScale * (r / resizeStartRadius);
      newScale = Math.min(Math.max(newScale, 0.05), 20);
      layer.scale = newScale; draw(); return;
    }
    const pos = screenToCanvasCoords(e.clientX, e.clientY);
    if(isDraggingLayer && camadaAtiva != null){
      camadas[camadaAtiva].x = pos.x - layerDragStart.x;
      camadas[camadaAtiva].y = pos.y - layerDragStart.y;
      draw();
    } else if(isPanningView){
      panX = panOrig.x + (e.clientX - panStart.x);
      panY = panOrig.y + (e.clientY - panStart.y);
      draw();
    } else {
      if(shouldShowHandles() && camadaAtiva != null){
        const layer = camadas[camadaAtiva];
        const local = screenToLayerLocal(layer, e.clientX, e.clientY);
        const handleHalfCanvas = (HANDLE_SIZE/2) / getViewportScale();
        const hit = getHandleHit(layer, local, handleHalfCanvas);
        if(hit){
          const ang = Math.atan2(hit.sy, hit.sx) + (layer.rotation || 0);
          const a = Math.abs((ang % Math.PI + Math.PI) % Math.PI);
          const useNESW = (a > Math.PI/4 && a < (3*Math.PI)/4);
          canvas.style.cursor = useNESW ? 'nesw-resize' : 'nwse-resize';
        } else canvas.style.cursor = 'grab';
      } else canvas.style.cursor = 'grab';
    }
  });
  function endPointer(e){
    if(e.pointerId === dragPointerId){
      isDraggingLayer = false; isPanningView = false; isResizing = false; resizeCorner = null;
      dragPointerId = null; canvas.releasePointerCapture?.(e.pointerId); canvas.style.cursor = 'grab';
    }
    touchZoomState.pointers.delete(e.pointerId);
    if(touchZoomState.pointers.size < 2) touchZoomState.initialDist = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Wheel zoom
  canvas.addEventListener('wheel', e=>{
    if(!(e.ctrlKey || e.metaKey)) return;
    if(camadaAtiva == null) return;
    e.preventDefault();
    const pos = screenToCanvasCoords(e.clientX, e.clientY);
    if(!pointInLayer(camadas[camadaAtiva], pos.x, pos.y)) return;
    const delta = -e.deltaY;
    const zoomFactor = delta > 0 ? 1.08 : 0.92;
    camadas[camadaAtiva].scale = Math.min(Math.max(camadaAtiva != null ? camadas[camadaAtiva].scale * zoomFactor : 1, 0.05), 20);
    draw();
  }, { passive:false });

  // Pinch zoom
  canvas.addEventListener('pointerdown', e=>{
    if(e.pointerType !== 'touch') return;
    touchZoomState.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if(touchZoomState.pointers.size === 2){
      const pts = Array.from(touchZoomState.pointers.values());
      const dx = pts[0].x - pts[1].x; const dy = pts[0].y - pts[1].y;
      const dist = Math.hypot(dx, dy);
      touchZoomState.initialDist = dist;
      if(camadaAtiva != null) touchZoomState.initialScale = camadas[camadaAtiva].scale;
    }
  });
  canvas.addEventListener('pointermove', e=>{
    if(!touchZoomState.pointers.has(e.pointerId)) return;
    touchZoomState.pointers.set(e.pointerId, { x:e.clientX, y:e.clientY });
    if(touchZoomState.pointers.size === 2 && touchZoomState.initialDist && camadaAtiva != null){
      const pts = Array.from(touchZoomState.pointers.values());
      const dx = pts[0].x - pts[1].x; const dy = pts[0].y - pts[1].y;
      const dist = Math.hypot(dx, dy);
      const factor = dist / touchZoomState.initialDist;
      camadas[camadaAtiva].scale = Math.min(Math.max(touchZoomState.initialScale * factor, 0.05), 20);
      draw();
    }
  });

  // Keyboard delete
  window.addEventListener('keydown', e=>{
    if((e.key === 'Delete' || e.key === 'Backspace') && camadaAtiva != null){
      e.preventDefault();
      camadas.splice(camadaAtiva,1); camadaAtiva = null; draw(); renderCamadasList();
    }
  });

  // BG color
  bgColorInput.addEventListener('input', e=>{ bgColor = e.target.value; draw(); });

  // Overlay controls
  overlayToggle.addEventListener('change', ()=> draw());
  overlayOpacity.addEventListener('input', ()=> overlayEl.style.opacity = overlayOpacity.value);

  // -------- Import/Export JSON (editor)
  exportJsonBtn.addEventListener('click', ()=>{
    const data = getCurrentEditorJson();
    const jsonStr = JSON.stringify(data, null, 2);
    const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = 'edicao.json'; a.click();
    URL.revokeObjectURL(url);
  });
  importJsonBtn.addEventListener('click', ()=> importJsonInput.click());
  importJsonInput.addEventListener('change', async e=>{
    const file = e.target.files?.[0]; if(!file) return;
    try{
      const text = await file.text();
      const data = JSON.parse(text);
      await loadFromEditorJson(data);
      currentGalleryId = null;
      updateEditorBar();
    }catch(err){ console.error(err); alert('Erro ao importar JSON'); }
    importJsonInput.value = '';
  });

  // Export PNG / Preview (editor)
  exportBtn.addEventListener('click', ()=> exportCurrentPNG(true));
  previewExportBtn.addEventListener('click', ()=> exportCurrentPNG(false));
  function exportCurrentPNG(download){
    if(camadas.length===0){ alert('Adicione ao menos uma imagem antes de exportar.'); return; }
    const { exportCanvas } = renderToExportCanvas();
    if(download){
      exportCanvas.toBlob(blob=>{
        if(!blob){ alert('Erro na exportação'); return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `composicao_\${EXPORT_CM}cm.png`; a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    } else {
      const dataUrl = exportCanvas.toDataURL('image/png');
      const win = window.open('', '_blank', `width=\${EXPORT_PX},height=\${EXPORT_PX},resizable=yes`);
      if(!win){ alert('Bloqueador de pop-ups? libere para o preview.'); return; }
      win.document.title = 'Preview da exportação';
      win.document.body.style.margin = '0';
      win.document.body.style.background = bgColor;
      const img = win.document.createElement('img'); img.src = dataUrl; img.style.display='block'; img.style.maxWidth='100%'; img.style.height='auto';
      win.document.body.appendChild(img);
    }
  }
  function renderToExportCanvas(fromJson){
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = EXPORT_PX; exportCanvas.height = EXPORT_PX;
    const exportCtx = exportCanvas.getContext('2d');
    const bg = fromJson?.bgColor ?? bgColor;
    exportCtx.fillStyle = bg;
    exportCtx.fillRect(0,0,EXPORT_PX,EXPORT_PX);
    exportCtx.translate(EXPORT_PX/2, EXPORT_PX/2);
    const sourceCamadas = fromJson?.camadas || camadas;
    const list = sourceCamadas.map(l => ({
      x:l.x||0, y:l.y||0, scale:l.scale||1, rotation:l.rotation||0, blur:l.blur||0, src:l.src
    }));
    return { exportCanvas, exportCtx, list };
  }
  async function renderJsonToDataURL(json){
    const { exportCanvas, exportCtx, list } = renderToExportCanvas(json);
    for(const l of list){
      if(!l.src) continue;
      const img = await makeImageFromSrc(l.src);
      exportCtx.save();
      exportCtx.translate(l.x, l.y);
      exportCtx.rotate(l.rotation || 0);
      exportCtx.filter = `blur(\${l.blur||0}px)`;
      const w = img.width * l.scale;
      const h = img.height * l.scale;
      exportCtx.drawImage(img, -w/2, -h/2, w, h);
      exportCtx.restore();
    }
    return exportCanvas.toDataURL('image/png');
  }

  // ===== Upload para o Editor (camadas)
  fileInput.addEventListener('change', async e=>{
    const files = Array.from(e.target.files || []);
    for(const f of files){ await addFileAsEditorLayer(f); }
    fileInput.value = '';
    draw(); renderCamadasList();
  });
  async function addFileAsEditorLayer(file){
    try{
      const b = await imageFileToBase64(file);
      const img = await makeImageFromSrc(b);
      const scaleFit = Math.min(EXPORT_PX / img.width, EXPORT_PX / img.height) * 0.9;
      camadas.push({ img, x:0, y:0, scale: scaleFit, rotation:0, blur:0, id: Date.now()+Math.random() });
      camadaAtiva = camadas.length - 1;
    }catch(err){ console.error('erro carregando imagem', err); }
  }

  // ===== GALERIA =====
  function renderGallery(){
    galleryGrid.innerHTML = '';
    if(galleryItems.length===0){
      const p = document.createElement('p');
      p.className='muted'; p.textContent = 'Nenhum item na galeria ainda.';
      galleryGrid.appendChild(p);
      return;
    }
    galleryItems.forEach(item=>{
      const card = document.createElement('div'); card.className = 'g-item';
      const img = document.createElement('img');
      img.className = 'g-thumb';
      img.src = item.previewDataURL || item.originalDataURL || '';
      img.alt = item.name || 'Imagem';
      img.loading = 'lazy';

      const meta = document.createElement('div'); meta.className = 'g-meta';
      const title = document.createElement('div'); title.className='g-title'; title.textContent = item.name || '(sem nome)';

      const actions = document.createElement('div'); actions.className = 'g-actions';
      const openBtn = document.createElement('button'); openBtn.textContent = 'Abrir no editor';
      openBtn.addEventListener('click', ()=> openGalleryItemInEditor(item.id));

      const jsonBtn = document.createElement('button'); jsonBtn.textContent = 'Baixar JSON';
      jsonBtn.addEventListener('click', ()=>{
        const jsonStr = JSON.stringify(item.json, null, 2);
        const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
        const a = document.createElement('a'); a.href = url; a.download = `${item.name || 'item'}.json`; a.click();
        URL.revokeObjectURL(url);
      });

      const pngBtn  = document.createElement('button'); pngBtn.textContent = 'Baixar PNG';
      pngBtn.addEventListener('click', ()=>{
        const dataUrl = item.previewDataURL || item.originalDataURL;
        if(!dataUrl){ alert('Sem imagem para baixar'); return; }
        const a = document.createElement('a'); a.href = dataUrl; a.download = `${item.name || 'item'}.png`; a.click();
      });

      const delBtn = document.createElement('button'); delBtn.textContent = 'Excluir';
      delBtn.addEventListener('click', ()=>{
        const idx = galleryItems.findIndex(x=>x.id === item.id);
        if(idx !== -1) galleryItems.splice(idx,1);
        renderGallery();
        if(currentGalleryId === item.id){ currentGalleryId = null; updateEditorBar(); }
      });

      actions.append(openBtn, jsonBtn, pngBtn, delBtn);
      meta.append(title, actions);
      card.append(img, meta);
      galleryGrid.appendChild(card);
    });
  }

  // Adicionar imagens à galeria (input)
  galleryInput.addEventListener('change', async e=>{
    const files = Array.from(e.target.files || []);
    await addFilesToGallery(files);
    galleryInput.value = '';
  });

  // Drag & drop na galeria (apenas imagens)
  ;['dragenter','dragover'].forEach(ev=> dropZone.addEventListener(ev, e=>{ e.preventDefault(); dropZone.classList.add('dragover'); }));
  ;['dragleave','drop'].forEach(ev=> dropZone.addEventListener(ev, e=>{ e.preventDefault(); dropZone.classList.remove('dragover'); }));
  dropZone.addEventListener('drop', async e=>{
    const files = Array.from(e.dataTransfer?.files || []).filter(f=> f.type.startsWith('image/'));
    await addFilesToGallery(files);
  });

  // Ao adicionar na galeria: configurar como “salvo” (fit exato) e gerar preview via render do editor
  async function addFilesToGallery(files){
    if(!files.length) return;
    for(const file of files){
      try{
        const src = await imageFileToBase64(file);
        const img = await makeImageFromSrc(src);

        // Fit exato (maior possível, mantendo proporção)
        const scaleFit = Math.min(EXPORT_PX / img.width, EXPORT_PX / img.height);

        // JSON compatível com o editor
        const json = {
          camadas: [{ x:0, y:0, scale: scaleFit, rotation:0, blur:0, src }],
          panX: 0, panY: 0, bgColor: '#ffffff',
          overlay: { visible: true, opacity: 0.5 }
        };

        // Renderiza o preview como se fosse “salvo” pelo editor
        const previewDataURL = await renderJsonToDataURL(json);

        const item = {
          id: uid(),
          name: file.name.replace(/\.[^.]+$/,''),
          originalDataURL: src,
          previewDataURL,
          json
        };
        galleryItems.push(item);
      }catch(err){ console.error('Falha ao adicionar imagem à galeria', err); }
    }
    renderGallery();
  }

  // Importar JSONs de itens individuais
  galleryImportJsonBtn.addEventListener('click', ()=> galleryImportJsonInput.click());
  galleryImportJsonInput.addEventListener('change', async e=>{
    const files = Array.from(e.target.files || []);
    if(!files.length) return;
    await importJsonFilesToGallery(files);
    galleryImportJsonInput.value = '';
  });
  async function importJsonFilesToGallery(files){
    for(const file of files){
      try{
        const text = await file.text();
        const data = JSON.parse(text);
        if(!data || !Array.isArray(data.camadas)){ console.warn('JSON inválido', file.name); continue; }

        let previewDataURL = '';
        try{ previewDataURL = await renderJsonToDataURL(data); }
        catch(err){ console.warn('Falha ao renderizar preview do JSON.', err); previewDataURL = data.camadas[0]?.src || ''; }

        const item = {
          id: uid(),
          name: file.name.replace(/\.[^.]+$/,''),
          originalDataURL: data.camadas[0]?.src || '',
          previewDataURL,
          json: data
        };
        galleryItems.push(item);
      }catch(err){
        console.error('Falha ao importar JSON para a galeria:', file.name, err);
      }
    }
    renderGallery();
  }

  // Exportar galeria inteira (um único JSON)
  galleryExportJsonBtn.addEventListener('click', ()=>{
    if(galleryItems.length === 0){ alert('A galeria está vazia.'); return; }
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      items: galleryItems.map(it => ({
        id: it.id,
        name: it.name,
        originalDataURL: it.originalDataURL || null,
        previewDataURL: it.previewDataURL || null,
        json: it.json
      }))
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = 'galeria.json'; a.click();
    URL.revokeObjectURL(url);
  });

  // Importar galeria inteira (galeria.json)
  galleryImportAllBtn.addEventListener('click', ()=> galleryImportAllInput.click());
  galleryImportAllInput.addEventListener('change', async e=>{
    const file = e.target.files?.[0];
    if(!file) return;
    try{
      const text = await file.text();
      const data = JSON.parse(text);
      const items = Array.isArray(data?.items) ? data.items : null;
      if(!items){ alert('Arquivo de galeria inválido (sem items).'); galleryImportAllInput.value=''; return; }

      for(const raw of items){
        try{
          if(!raw?.json || !Array.isArray(raw.json.camadas)){ console.warn('Item ignorado: JSON inválido', raw); continue; }
          let newId = String(raw.id || ''); if(!newId || galleryItems.some(x=> x.id === newId)){ newId = uid(); }

          let previewDataURL = raw.previewDataURL;
          if(!previewDataURL){
            try{ previewDataURL = await renderJsonToDataURL(raw.json); }
            catch{ previewDataURL = raw.json.camadas[0]?.src || ''; }
          }

          const item = {
            id: newId,
            name: raw.name || '(sem nome)',
            originalDataURL: raw.originalDataURL || raw.json.camadas[0]?.src || '',
            previewDataURL,
            json: raw.json
          };
          galleryItems.push(item);
        }catch(err){ console.error('Falha ao importar item da galeria:', err); }
      }
      renderGallery();
    }catch(err){
      console.error('Falha ao ler galeria.json', err);
      alert('Não foi possível importar a galeria.');
    }
    galleryImportAllInput.value = '';
  });

  // Abrir item da galeria no editor (seleciona a primeira camada automaticamente)
  let currentGalleryId = null;
  async function openGalleryItemInEditor(id){
    const item = galleryItems.find(x=> x.id === id);
    if(!item){ alert('Item não encontrado.'); return; }
    await loadFromEditorJson(item.json);
    currentGalleryId = id;
    updateEditorBar(item);
  }
  function updateEditorBar(item){
    if(currentGalleryId){
      const it = item || galleryItems.find(x=> x.id === currentGalleryId);
      saveToGalleryBtn.disabled = false;
      currentItemLabel.textContent = `Editando: \${it?.name || currentGalleryId}`;
    }else{
      saveToGalleryBtn.disabled = true;
      currentItemLabel.textContent = 'Nenhum item da galeria aberto';
    }
  }
  // Salvar estado atual do editor de volta no item da galeria (memória)
  saveToGalleryBtn.addEventListener('click', async ()=>{
    if(!currentGalleryId){ return; }
    const idx = galleryItems.findIndex(x=> x.id === currentGalleryId);
    if(idx === -1){ alert('Item não encontrado.'); return; }

    const json = getCurrentEditorJson();
    const previewDataURL = await renderJsonToDataURL(json);
    galleryItems[idx].json = json;
    galleryItems[idx].previewDataURL = previewDataURL;

    renderGallery();
    currentItemLabel.textContent = `Salvo: \${galleryItems[idx].name}`;
    setTimeout(()=> updateEditorBar(galleryItems[idx]), 1200);
  });

  // ===== JSON do editor
  function getCurrentEditorJson(){
    return {
      camadas: camadas.map(l => ({ x:l.x, y:l.y, scale:l.scale, rotation:l.rotation, blur:l.blur, src: l.img.src })),
      panX, panY, bgColor,
      overlay: { visible: overlayToggle.checked, opacity: overlayOpacity.value }
    };
  }
  async function loadFromEditorJson(data){
    if(!Array.isArray(data.camadas)){ alert('JSON inválido'); return; }
    camadas = [];
    for(const ld of data.camadas){
      if(!ld.src) continue;
      const img = await makeImageFromSrc(ld.src);
      camadas.push({ img, x: ld.x||0, y: ld.y||0, scale: ld.scale||1, rotation: ld.rotation||0, blur: ld.blur||0, id: Date.now()+Math.random() });
    }
    camadaAtiva = camadas.length ? 0 : null;

    panX = data.panX || 0; panY = data.panY || 0; bgColor = data.bgColor || '#ffffff';
    bgColorInput.value = bgColor;

    if(data.overlay){
      overlayToggle.checked = !!data.overlay.visible;
      overlayOpacity.value = data.overlay.opacity ?? overlayOpacity.value;
    }
    renderCamadasList();
    draw();
  }

  // ===== Inicialização
  function initialDraw(){
    resizeCanvasToWrapper();
    draw();
    renderCamadasList();
  }
  window.addEventListener('resize', ()=>{
    resizeCanvasToWrapper();
    draw();
  });

  // overlay defaults
  // const DEFAULT_OVERLAY_SVG = '';
  // overlayEl.style.backgroundImage = `url("\${DEFAULT_OVERLAY_SVG}")`;
  overlayEl.style.opacity = overlayOpacity.value;
  overlayEl.style.display = overlayToggle.checked ? 'block' : 'none';

  // Expor fontes de imagem da galeria para o print.js
  window.getGalleryImageSources = function(){
    return galleryItems.map(it => it.previewDataURL || it.originalDataURL).filter(Boolean);
  };

  // start
  initialDraw();
  renderGallery();
})();
