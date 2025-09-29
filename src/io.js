// src/io.js
// Import/Export: amarra botões de import/export do editor e da galeria.
// Listeners separados das funções executoras (handlers).

import { EXPORT_PX } from './constants.js';

/* =========================
 * Editor: JSON/PNG
 * ========================= */
export function bindEditorIO(ids, editorApi){
  const exportJsonBtn   = document.getElementById(ids.exportJsonBtn);
  const importJsonBtn   = document.getElementById(ids.importJsonBtn);
  const importJsonInput = document.getElementById(ids.importJsonInput);
  const exportBtn       = document.getElementById(ids.exportBtn);
  const previewExportBtn= document.getElementById(ids.previewExportBtn);

  // ===== Handlers
  function onExportJsonClick(){
    const data = editorApi.getJson();
    const jsonStr = JSON.stringify(data, null, 2);
    const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
    const a = document.createElement('a');
    a.href = url; a.download = 'edicao.json'; a.click();
    URL.revokeObjectURL(url);
  }

  function onImportJsonClick(){
    importJsonInput.click();
  }

  async function onImportJsonInputChange(e){
    const file = e.target.files?.[0];
    if(!file) return;
    try{
      const text = await file.text();
      const data = JSON.parse(text);
      await editorApi.loadJson(data);
    }catch(err){
      console.error(err);
      alert('Erro ao importar JSON');
    }
    importJsonInput.value = '';
  }

  function onExportBtnClick(){
    exportCurrentPNG(true);
  }

  function onPreviewExportBtnClick(){
    exportCurrentPNG(false);
  }

  // Lógica de export
  function exportCurrentPNG(download){
    const data = editorApi.getJson();
    editorApi.renderJsonToDataURL(data).then(dataUrl => {
      if(download){
        fetch(dataUrl).then(r=>r.blob()).then(blob=>{
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = `composicao_5cm.png`; a.click();
          URL.revokeObjectURL(url);
        });
      } else {
        const win = window.open('', '_blank', `width=${EXPORT_PX},height=${EXPORT_PX},resizable=yes`);
        if(!win){ alert('Bloqueador de pop-ups? libere para o preview.'); return; }
        win.document.title = 'Preview da exportação';
        win.document.body.style.margin = '0';
        const img = win.document.createElement('img');
        img.src = dataUrl;
        img.style.display='block';
        img.style.maxWidth='100%';
        img.style.height='auto';
        win.document.body.appendChild(img);
      }
    });
  }

  // ===== Ligação dos listeners
  function attachEditorListeners(){
    exportJsonBtn    .addEventListener('click', onExportJsonClick);
    importJsonBtn    .addEventListener('click', onImportJsonClick);
    importJsonInput  .addEventListener('change', onImportJsonInputChange);
    exportBtn        .addEventListener('click', onExportBtnClick);
    previewExportBtn .addEventListener('click', onPreviewExportBtnClick);
  }

  attachEditorListeners();
}

/* =========================
 * Galeria: galeria.json / itens JSON
 * ========================= */
export function bindGalleryIO(ids, galleryApi /*, editorApi */){
  const galleryImportJsonBtn   = document.getElementById(ids.galleryImportJsonBtn);
  const galleryImportJsonInput = document.getElementById(ids.galleryImportJsonInput);
  const galleryExportJsonBtn   = document.getElementById(ids.galleryExportJsonBtn);
  const galleryImportAllBtn    = document.getElementById(ids.galleryImportAllBtn);
  const galleryImportAllInput  = document.getElementById(ids.galleryImportAllInput);

  // ===== Handlers
  function onGalleryImportJsonBtnClick(){
    galleryImportJsonInput.click();
  }

  async function onGalleryImportJsonInputChange(e){
    const files = Array.from(e.target.files || []);
    if(!files.length) return;
    await galleryApi.importJsonFiles(files);
    galleryImportJsonInput.value = '';
  }

  function onGalleryExportJsonBtnClick(){
    const payload = galleryApi.getAllData();
    const jsonStr = JSON.stringify(payload, null, 2);
    const url = URL.createObjectURL(new Blob([jsonStr], {type:'application/json'}));
    const a = document.createElement('a');
    a.href = url; a.download = 'galeria.json'; a.click();
    URL.revokeObjectURL(url);
  }

  function onGalleryImportAllBtnClick(){
    galleryImportAllInput.click();
  }

  async function onGalleryImportAllInputChange(e){
    const file = e.target.files?.[0];
    if(!file) return;
    try{
      const text = await file.text();
      const data = JSON.parse(text);
      const items = Array.isArray(data?.items) ? data.items : null;
      if(!items){
        alert('Arquivo de galeria inválido (sem items).');
        galleryImportAllInput.value='';
        return;
      }
      galleryApi.setAllData(data);
    }catch(err){
      console.error('Falha ao ler galeria.json', err);
      alert('Não foi possível importar a galeria.');
    }
    galleryImportAllInput.value = '';
  }

  // Expor fontes (para outros scripts externos, ex.: print.js)
  function exposePreviewSources(){
    window.getGalleryImageSources = function(){
      return galleryApi.getPreviewSources();
    };
  }

  // ===== Ligação dos listeners
  function attachGalleryListeners(){
    galleryImportJsonBtn  .addEventListener('click',  onGalleryImportJsonBtnClick);
    galleryImportJsonInput.addEventListener('change', onGalleryImportJsonInputChange);
    galleryExportJsonBtn  .addEventListener('click',  onGalleryExportJsonBtnClick);
    galleryImportAllBtn   .addEventListener('click',  onGalleryImportAllBtnClick);
    galleryImportAllInput .addEventListener('change', onGalleryImportAllInputChange);
  }

  attachGalleryListeners();
  exposePreviewSources();
}
