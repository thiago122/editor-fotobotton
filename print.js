// print.js
// PDF A4 com quadrados de 6,5 cm (65 mm), borda arredondada, padding interno,
// recorte via CANVAS offscreen (sem clip do jsPDF) e correção de "halo" (preenchimento branco + overdraw).
// Coleta imagens automaticamente (getGalleryImageSources() ou window.galleryItems / window.galeriaItems).
// Requer jsPDF 2.x (jspdf.umd.min.js).

(function () {
  const { jsPDF } = (window.jspdf || {});

  const DEFAULTS = {
    squareSizeMm: 64,   // tamanho do quadrado (mm)
    pageMarginMm: 3,    // margem externa (mm)
    gutterMm: 3,        // espaçamento entre quadrados (mm)
    borderWidthMm: 0.3, // espessura da borda (mm)
    cornerRadiusMm: 12,  // raio da borda arredondada (mm)
    paddingMm: 4,       // padding interno entre imagem e borda (mm)
    rasterDpi: 150,     // DPI do canvas offscreen
    filename: "galeria_a4.pdf",
  };

  // --- Utilidades ---
  function mmToPx(mm, dpi) {
    return Math.max(1, Math.round((mm / 25.4) * dpi));
  }

  function collectGallerySources() {
    if (typeof window.getGalleryImageSources === "function") {
      const arr = (window.getGalleryImageSources() || []).filter(Boolean);
      if (arr.length) return arr;
    }
    const gi = Array.isArray(window.galleryItems) ? window.galleryItems : null;
    if (gi && gi.length) {
      const arr = gi.map(it => it.previewDataURL || it.originalDataURL || it.imageData).filter(Boolean);
      if (arr.length) return arr;
    }
    const gi2 = Array.isArray(window.galeriaItems) ? window.galeriaItems : null;
    if (gi2 && gi2.length) {
      const arr = gi2.map(it => it.previewDataURL || it.originalDataURL || it.imageData).filter(Boolean);
      if (arr.length) return arr;
    }
    return [];
  }

  function computeGrid({ pageW, pageH, margin, gutter, box }) {
    const innerW = pageW - margin * 2;
    const innerH = pageH - margin * 2;
    const cols = Math.max(1, Math.floor((innerW + gutter) / (box + gutter)));
    const rows = Math.max(1, Math.floor((innerH + gutter) / (box + gutter)));
    const gridW = cols * box + (cols - 1) * gutter;
    const gridH = rows * box + (rows - 1) * gutter;
    const startX = margin + (innerW - gridW) / 2;
    const startY = margin + (innerH - gridH) / 2;
    return { cols, rows, startX, startY };
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      try { img.crossOrigin = "anonymous"; } catch {}
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Renderiza a imagem em um canvas quadrado com cantos arredondados e padding.
  // Corrige halo: preenche branco sob o recorte + "overdraw" de ~2px.
  async function renderRoundedImageDataURL(imgSrc, totalBoxPx, cornerRadiusPx, paddingPx) {
    const img = await loadImage(imgSrc);
    if (!img) return null;

    const canvas = document.createElement("canvas");
    canvas.width = totalBoxPx;
    canvas.height = totalBoxPx;
    const g = canvas.getContext("2d");

    g.clearRect(0, 0, canvas.width, canvas.height);

    // Caminho arredondado
    if (typeof g.roundRect === "function") {
      g.beginPath();
      g.roundRect(0, 0, totalBoxPx, totalBoxPx, cornerRadiusPx);
    } else {
      const r = Math.min(cornerRadiusPx, totalBoxPx / 2);
      g.beginPath();
      g.moveTo(r, 0);
      g.lineTo(totalBoxPx - r, 0);
      g.quadraticCurveTo(totalBoxPx, 0, totalBoxPx, r);
      g.lineTo(totalBoxPx, totalBoxPx - r);
      g.quadraticCurveTo(totalBoxPx, totalBoxPx, totalBoxPx - r, totalBoxPx);
      g.lineTo(r, totalBoxPx);
      g.quadraticCurveTo(0, totalBoxPx, 0, totalBoxPx - r);
      g.lineTo(0, r);
      g.quadraticCurveTo(0, 0, r, 0);
    }
    g.clip();

    // 1) Preenche de branco DENTRO do recorte (elimina franja semitransparente)
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, totalBoxPx, totalBoxPx);

    // 2) Desenha a imagem "contain" dentro da área disponível (com overdraw)
    const avail = totalBoxPx - paddingPx * 2;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const ratio = iw / ih;

    // margem extra ~2px para cobrir possíveis bordas (escalonada pela resolução)
    const overdraw = Math.max(1, Math.round(totalBoxPx / 300)); // ~2 px em 150–300 dpi
    let dw = avail + overdraw * 2;
    let dh = avail + overdraw * 2;
    if (ratio > 1) {
      dh = (avail + overdraw * 2) / ratio;
    } else {
      dw = (avail + overdraw * 2) * ratio;
    }

    const dx = (totalBoxPx - dw) / 2;
    const dy = (totalBoxPx - dh) / 2;

    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, dx, dy, dw, dh);

    return canvas.toDataURL("image/png");
  }

  async function generateA4PdfFromGallery(options = {}) {
    if (!jsPDF) {
      alert("jsPDF não encontrado. Inclua o script UMD antes deste arquivo.");
      return;
    }

    const opts = { ...DEFAULTS, ...options };
    const sources = collectGallerySources();
    if (!sources.length) {
      alert("A galeria está vazia ou não foi possível obter as imagens.");
      return;
    }

    // A4 (mm)
    const A4_W = 210, A4_H = 297;
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

    // Grid
    const grid = computeGrid({
      pageW: A4_W,
      pageH: A4_H,
      margin: opts.pageMarginMm,
      gutter: opts.gutterMm,
      box: opts.squareSizeMm,
    });

    function applyStrokeStyle() {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(opts.borderWidthMm);
    }
    applyStrokeStyle();

    // Pré-renderiza as imagens com arredondamento/padding no canvas (cache)
    const boxPx = mmToPx(opts.squareSizeMm, opts.rasterDpi);
    const cornerPx = Math.max(0, Math.round((opts.cornerRadiusMm / opts.squareSizeMm) * boxPx));
    const padPx = mmToPx(opts.paddingMm, opts.rasterDpi);

    const processed = [];
    for (let i = 0; i < sources.length; i++) {
      // eslint-disable-next-line no-await-in-loop
      const dataUrl = await renderRoundedImageDataURL(sources[i], boxPx, cornerPx, padPx);
      processed.push(dataUrl); // pode ser null se a imagem falhar
    }

    const perPage = grid.cols * grid.rows;

    for (let i = 0; i < processed.length; i++) {
      const indexInPage = i % perPage;

      if (i > 0 && indexInPage === 0) {
        doc.addPage("a4", "portrait");
        applyStrokeStyle();
      }

      const col = indexInPage % grid.cols;
      const row = Math.floor(indexInPage / grid.cols);

      const x = grid.startX + col * (opts.squareSizeMm + opts.gutterMm);
      const y = grid.startY + row * (opts.squareSizeMm + opts.gutterMm);

      // Insere a imagem já recortada (se existir)
      const imgData = processed[i];
      if (imgData) {
        try {
          doc.addImage(imgData, "PNG", x, y, opts.squareSizeMm, opts.squareSizeMm);
        } catch {
          // ignora erro de imagem específica
        }
      }

      // Borda arredondada por cima (sempre visível)
      doc.roundedRect(
        x, y,
        opts.squareSizeMm, opts.squareSizeMm,
        opts.cornerRadiusMm, opts.cornerRadiusMm,
        "S"
      );
    }

    doc.save(opts.filename);
  }

  // expõe globalmente
  window.generateA4PdfFromGallery = generateA4PdfFromGallery;

  // bind automático no botão (se existir)
  window.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("generatePdfBtn");
    if (btn) btn.addEventListener("click", () => generateA4PdfFromGallery());
  });
})();
