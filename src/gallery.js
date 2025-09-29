// src/gallery.js
// Galeria: itens em memória, UI e integração com o editor.
// Listeners separados das funções executoras (handlers) + event delegation no grid.

import { EXPORT_PX } from './constants.js';

/** Inicializa a galeria; requer a API do editor para gerar previews/abrir itens. */
export function initGallery(ids, editorApi){
  // ===== DOM
  const galleryInput = document.getElementById(ids.galleryInput);
  const dropZone = document.getElementById(ids.dropZone);
  const galleryGrid = document.getElementById(ids.galleryGrid);
  const saveToGalleryBtn = document.getElementById(ids.saveToGalleryBtn);
  const currentItemLabel = document.getElementById(ids.currentItemLabel);
  const modalEditor = document.getElementById('modal-editor')
  const cancelEditBtn = document.getElementById('cancelEditBtn')
  const toggleCamadasBtn = document.getElementById('toggleCamadasBtn')
  const addImages = document.getElementById('add-images')
  // ===== Estado
  const items = []; // {id, name, originalDataURL, previewDataURL, json}
  let currentGalleryId = null;

  // ===== Utils
  function uid(){ return 'g_' + Math.random().toString(36).slice(2) + Date.now().toString(36); }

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

  // ===== Render
  function render(){
    galleryGrid.innerHTML = '';
    if(items.length===0){
      const p = document.createElement('p');
      p.className='muted'; p.textContent = 'Nenhum item na galeria ainda.';
      galleryGrid.appendChild(p);
      return;
    }
    items.forEach(item=>{
      const card = document.createElement('div'); 
      card.className = 'g-item';
      card.setAttribute('data-id', item.id)

      const img = document.createElement('img');
      img.className = 'g-thumb';
      img.src = item.previewDataURL || item.originalDataURL || '';
      img.alt = item.name || 'Imagem';
      img.loading = 'lazy';

      const meta = document.createElement('div'); meta.className = 'g-meta';
      const title = document.createElement('div'); title.className='g-title'; title.textContent = item.name || '(sem nome)';

      const actions = document.createElement('div'); actions.className = 'g-actions';
      // actions.innerHTML = `
      //   <button data-action="open" data-id="${item.id}">Abrir no editor</button>
      //   <button data-action="json" data-id="${item.id}">Baixar JSON</button>
      //   <button data-action="png"  data-id="${item.id}">Baixar PNG</button>
      //   <button data-action="del"  data-id="${item.id}">Excluir</button>
      // `;

      actions.innerHTML = `
        <button data-action="duplicate"  data-id="${item.id}">Duplicar</button>
        <button data-action="del"  data-id="${item.id}">Excluir</button>
      `;


      meta.append(actions);
      card.append(img, meta);
      galleryGrid.appendChild(card);
    });
  }

  // ===== Handlers (execução)

  // Abrir item no editor
  async function openInEditor(id){
    const item = items.find(x=> x.id === id);
    if(!item){ alert('Item não encontrado.'); return; }
    await editorApi.loadJson(item.json);
    currentGalleryId = id;
    updateEditorBar(item);
    showEditor()
  }

  function showEditor(){
    modalEditor.classList.remove('opacity-0')
    modalEditor.classList.remove('z-[-1]')
  }

  function hideEditor(){
    modalEditor.classList.add('opacity-0')
    modalEditor.classList.add('z-[-1]')
  }

  function toggleCamadas() {
    document.getElementById('camadasList').classList.toggle('!hidden');
}

  // Salvar estado do editor de volta no item atual
  async function saveFromEditor(){
    if(!currentGalleryId) return;
    const idx = items.findIndex(x=> x.id === currentGalleryId);
    if(idx === -1){ alert('Item não encontrado.'); return; }
    const json = editorApi.getJson();
    const previewDataURL = await editorApi.renderJsonToDataURL(json);
    items[idx].json = json;
    items[idx].previewDataURL = previewDataURL;
    render();
    currentItemLabel.textContent = `Salvo: ${items[idx].name}`;
    setTimeout(()=> updateEditorBar(items[idx]), 1200);
    hideEditor()
  }

  // Atualiza barra do editor (rótulo + botão salvar)
  function updateEditorBar(item){
    if(currentGalleryId){
      const it = item || items.find(x=> x.id === currentGalleryId);
      saveToGalleryBtn.disabled = false;
      currentItemLabel.textContent = `Editando: ${it?.name || currentGalleryId}`;
    }else{
      saveToGalleryBtn.disabled = true;
      currentItemLabel.textContent = 'Nenhum item da galeria aberto';
    }
  }

  // Adiciona imagens (arquivos) à galeria
  async function addFiles(files){
    if(!files.length) return;
    for(const file of files){
      try{
        const src = await imageFileToBase64(file);
        const img = await makeImageFromSrc(src);
        const scaleFit = Math.min(EXPORT_PX / img.width, EXPORT_PX / img.height);
        const json = {
          camadas: [{ x:0, y:0, scale: scaleFit, rotation:0, blur:0, src }],
          panX: 0, panY: 0, bgColor: '#ffffff',
          overlay: { visible: true, opacity: 0.5 }
        };
        const previewDataURL = await editorApi.renderJsonToDataURL(json);
        items.push({
          id: uid(),
          name: file.name.replace(/\.[^.]+$/,''),
          originalDataURL: src,
          previewDataURL,
          json
        });
      }catch(err){ console.error('Falha ao adicionar imagem à galeria', err); }
    }
    render();
  }

  // Importa JSONs individuais como itens
  async function importJsonFiles(files){
    for(const file of files){
      try{
        const text = await file.text();
        const data = JSON.parse(text);
        if(!data || !Array.isArray(data.camadas)){ console.warn('JSON inválido', file.name); continue; }
        let previewDataURL = '';
        try{ previewDataURL = await editorApi.renderJsonToDataURL(data); }
        catch(err){ console.warn('Falha ao renderizar preview do JSON.', err); previewDataURL = data.camadas[0]?.src || ''; }
        items.push({
          id: uid(),
          name: file.name.replace(/\.[^.]+$/,''),
          originalDataURL: data.camadas[0]?.src || '',
          previewDataURL,
          json: data
        });
      }catch(err){ console.error('Falha ao importar JSON para a galeria:', file.name, err); }
    }
    render();
  }

  // Helpers de download
  function downloadJson(item){
    const jsonStr = JSON.stringify(item.json, null, 2);
    const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = `${item.name || 'item'}.json`; a.click();
    URL.revokeObjectURL(url);
  }
  function downloadPng(item){
    const dataUrl = item.previewDataURL || item.originalDataURL;
    if(!dataUrl){ alert('Sem imagem para baixar'); return; }
    const a = document.createElement('a'); a.href = dataUrl; a.download = `${item.name || 'item'}.png`; a.click();
  }

  // ===== Handlers (UI/listeners)

  // <input type="file" multiple> (imagens)
  async function onGalleryInputChange(e){
    const files = Array.from(e.target.files || []);
    await addFiles(files);
    galleryInput.value = '';
  }

  // Event delegation no grid para botões dos cards
  function onGalleryGridClick(e){
    const btn = e.target.closest('button[data-action]');
    if(!btn){
      const gItem = e.target.closest('.g-item');

      if(gItem){
        openInEditor(gItem.dataset.id)
      }
      return
    };
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const item = items.find(x=> x.id === id);

    if(action === 'open'){ openInEditor(id); return; }
    if(action === 'json'){ if(item) downloadJson(item); return; }
    if(action === 'png'){  if(item) downloadPng(item);  return; }
    if(action === 'duplicate'){  if(item) duplicateGalleryItem(id);  return; }
    if(action === 'del'){
      const idx = items.findIndex(x=> x.id === id);
      if(idx !== -1) items.splice(idx,1);
      render();
      if(currentGalleryId === id){ currentGalleryId = null; updateEditorBar(); }
      return;
    }
  }
  
  async function duplicateGalleryItem(id){
    const item = items.find(x=> x.id === id);
    if(!item){ 
      alert('Item não encontrado.'); 
      return; 
    }
 

    items.push({
      id: uid(),
      json:item.json,
      name:item.name,
      originalDataURL:item.originalDataURL,
      previewDataURL:item.previewDataURL,
    });

    render();
  }




  // Drag & Drop
  function onDropZoneDragEnter(e){ e.preventDefault(); dropZone.classList.add('dragover'); }
  function onDropZoneDragOver(e){ e.preventDefault(); dropZone.classList.add('dragover'); }
  function onDropZoneDragLeave(e){ e.preventDefault(); dropZone.classList.remove('dragover'); }
  async function onDropZoneDrop(e){
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const files = Array.from(e.dataTransfer?.files || []).filter(f=> f.type.startsWith('image/'));
    await addFiles(files);
  }

  // Botão “Salvar no item da galeria”
  function onSaveToGalleryClick(){ saveFromEditor(); }

  // ===== API pública (para IO e outros módulos)
  function getAllData(){
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      items: items.map(it => ({
        id: it.id,
        name: it.name,
        originalDataURL: it.originalDataURL || null,
        previewDataURL: it.previewDataURL || null,
        json: it.json
      }))
    };
  }
  function setAllData(payload){
    items.splice(0, items.length);
    for(const raw of (payload.items || [])){
      items.push({
        id: String(raw.id || uid()),
        name: raw.name || '(sem nome)',
        originalDataURL: raw.originalDataURL || raw.json?.camadas?.[0]?.src || '',
        previewDataURL: raw.previewDataURL || '',
        json: raw.json
      });
    }
    render();
  }
  function getPreviewSources(){
    return items.map(it => it.previewDataURL || it.originalDataURL).filter(Boolean);
  }

  // ===== Ligação dos listeners (somente aqui ficam os addEventListener)
  function attachEventListeners(){
    // Input de imagens
    galleryInput.addEventListener('change', onGalleryInputChange);

    // Grid (delegation para botões dos cards)
    galleryGrid.addEventListener('click', onGalleryGridClick);

    // Drag & drop
    ['dragenter','dragover'].forEach(ev => dropZone.addEventListener(ev, onDropZoneDragEnter));
    dropZone.addEventListener('dragleave', onDropZoneDragLeave);
    dropZone.addEventListener('drop', onDropZoneDrop);

    // Salvar do editor → galeria
    saveToGalleryBtn.addEventListener('click', onSaveToGalleryClick);

    dropZone.addEventListener('click', () => {
      galleryInput.click();
    });

    addImages.addEventListener('click', () => {
      document.getElementById('fileInput').click();
    });

    cancelEditBtn.addEventListener('click', hideEditor)
    toggleCamadasBtn.addEventListener('click', toggleCamadas)

    



  }

  // ===== Boot
  attachEventListeners();
  render();

  // ===== Retorno
  return {
    render,
    addFiles,
    importJsonFiles,
    openInEditor,
    saveFromEditor,
    updateEditorBar,
    getAllData,
    setAllData,
    getPreviewSources,
  };
}
