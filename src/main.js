// src/main.js
import { initEditor } from './editor.js';
import { initGallery } from './gallery.js';
import { bindEditorIO, bindGalleryIO } from './io.js';

window.addEventListener('DOMContentLoaded', () => {
  const editor = initEditor({
    wrapper: 'wrapper',
    canvas: 'canvas',
    fileInput: 'fileInput',
    bgColorInput: 'bgColorInput',
    camadasList: 'camadasList',
    overlay: { id:'overlayReference', toggle:'overlayToggle', opacity:'overlayOpacity' },
    text: {
      addBtn: 'textAddBtn',
      input:  'textInput',
      font:   'textFont',
      size:   'textSize',
      color:  'textColor',
      weight: 'textWeight',
      // Novos:
      shadowColor:   'textShadowColor',
      shadowBlur:    'textShadowBlur',
      shadowOffsetX: 'textShadowOffsetX',
      shadowOffsetY: 'textShadowOffsetY',
    },
  });

  const gallery = initGallery({
    galleryInput: 'galleryInput',
    dropZone: 'dropZone',
    galleryGrid: 'galleryGrid',
    saveToGalleryBtn: 'saveToGalleryBtn',
    currentItemLabel: 'currentItemLabel',
  }, editor);

  bindEditorIO({
    exportJsonBtn: 'exportJsonBtn',
    importJsonBtn: 'importJsonBtn',
    importJsonInput: 'importJsonInput',
    exportBtn: 'exportBtn',
    previewExportBtn: 'previewExportBtn',
  }, editor);

  bindGalleryIO({
    galleryImportJsonBtn: 'galleryImportJsonBtn',
    galleryImportJsonInput: 'galleryImportJsonInput',
    galleryExportJsonBtn: 'galleryExportJsonBtn',
    galleryImportAllBtn: 'galleryImportAllBtn',
    galleryImportAllInput: 'galleryImportAllInput',
  }, gallery, editor);
});
