const QR_MAX_BYTES = 2953;

const state = {
  mode: 'host', // 'host' | 'embed' | 'url' | 'link'
  file: null,
  sourceImage: null,
  uploadedViewPath: null,
  publicUrls: {},
  compressedDataUrl: '',
  lastPayload: ''
};

const els = {
  tabs: document.querySelectorAll('.tab'),
  uploadSection: document.getElementById('uploadSection'),
  dropZone: document.getElementById('dropZone'),
  fileInput: document.getElementById('fileInput'),
  dropPrompt: document.getElementById('dropPrompt'),
  previewBox: document.getElementById('previewBox'),
  sourcePreview: document.getElementById('sourcePreview'),
  fileNameLabel: document.getElementById('fileNameLabel'),
  changeFileBtn: document.getElementById('changeFileBtn'),

  hostSettings: document.getElementById('hostSettings'),
  shareScopeSelect: document.getElementById('shareScopeSelect'),
  lanUrlField: document.getElementById('lanUrlField'),
  publicHint: document.getElementById('publicHint'),
  embedSettings: document.getElementById('embedSettings'),
  urlSettings: document.getElementById('urlSettings'),
  linkSettings: document.getElementById('linkSettings'),

  baseUrlInput: document.getElementById('baseUrlInput'),
  lanSelect: document.getElementById('lanSelect'),

  maxDimRange: document.getElementById('maxDimRange'),
  maxDimVal: document.getElementById('maxDimVal'),
  qualityRange: document.getElementById('qualityRange'),
  qualityVal: document.getElementById('qualityVal'),
  compressedPreview: document.getElementById('compressedPreview'),
  byteCountLabel: document.getElementById('byteCountLabel'),
  byteProgress: document.getElementById('byteProgress'),
  embedHint: document.getElementById('embedHint'),

  imageUrlInput: document.getElementById('imageUrlInput'),
  linkInput: document.getElementById('linkInput'),

  darkColor: document.getElementById('darkColor'),
  lightColor: document.getElementById('lightColor'),
  eccSelect: document.getElementById('eccSelect'),
  logoOverlayCheck: document.getElementById('logoOverlayCheck'),

  generateBtn: document.getElementById('generateBtn'),
  errorBox: document.getElementById('errorBox'),

  qrPlaceholder: document.getElementById('qrPlaceholder'),
  qrCanvas: document.getElementById('qrCanvas'),
  resultActions: document.getElementById('resultActions'),
  encodedTextPreview: document.getElementById('encodedTextPreview'),
  copyPayloadBtn: document.getElementById('copyPayloadBtn'),
  downloadPngBtn: document.getElementById('downloadPngBtn'),
  downloadSvgBtn: document.getElementById('downloadSvgBtn')
};

function showError(msg) {
  if (!msg) {
    els.errorBox.classList.add('hidden');
    els.errorBox.textContent = '';
    return;
  }
  els.errorBox.textContent = msg;
  els.errorBox.classList.remove('hidden');
}

async function initServerInfo() {
  try {
    const res = await fetch('/api/info');
    const data = await res.json();
    if (data.isServerless) {
      els.shareScopeSelect.value = 'public-24h';
      els.lanUrlField.classList.add('hidden');
      els.publicHint.classList.remove('hidden');
    }
    const lans = data.lanAddresses || [];
    if (lans.length > 0) {
      els.baseUrlInput.value = `http://${lans[0].address}:${data.port}`;
      if (lans.length > 1) {
        els.lanSelect.innerHTML = lans
          .map((item) => `<option value="http://${item.address}:${data.port}">${item.name} (${item.address})</option>`)
          .join('');
        els.lanSelect.classList.remove('hidden');
        els.lanSelect.addEventListener('change', () => {
          els.baseUrlInput.value = els.lanSelect.value;
        });
      }
    } else {
      els.baseUrlInput.value = window.location.origin;
    }
  } catch {
    els.baseUrlInput.value = window.location.origin;
  }
}

function switchMode(mode) {
  state.mode = mode;
  showError('');

  els.tabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  });

  const isTextMode = mode === 'url' || mode === 'link';
  els.uploadSection.classList.toggle('hidden', isTextMode);
  els.hostSettings.classList.toggle('hidden', mode !== 'host');
  els.embedSettings.classList.toggle('hidden', mode !== 'embed');
  els.urlSettings.classList.toggle('hidden', mode !== 'url');
  els.linkSettings.classList.toggle('hidden', mode !== 'link');

  if (mode === 'embed' && state.sourceImage) {
    updateCompressedPreview();
  }
}

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showError('Vui lòng chọn file ảnh hợp lệ (PNG, JPG, WEBP, GIF).');
    return;
  }
  showError('');
  state.file = file;
  state.uploadedViewPath = null;
  state.publicUrls = {};

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      state.sourceImage = img;
      els.sourcePreview.src = e.target.result;
      els.fileNameLabel.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      els.dropPrompt.classList.add('hidden');
      els.previewBox.classList.remove('hidden');

      if (state.mode === 'embed') {
        updateCompressedPreview();
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function updateCompressedPreview() {
  if (!state.sourceImage) return;

  const maxDim = Number(els.maxDimRange.value);
  const quality = Number(els.qualityRange.value) / 100;
  els.maxDimVal.textContent = `${maxDim}px`;
  els.qualityVal.textContent = `${els.qualityRange.value}%`;

  const img = state.sourceImage;
  const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  state.compressedDataUrl = dataUrl;
  els.compressedPreview.src = dataUrl;

  const byteLen = new Blob([dataUrl]).size;
  const pct = Math.min(100, Math.round((byteLen / QR_MAX_BYTES) * 100));
  els.byteCountLabel.textContent = `${byteLen.toLocaleString()} / ${QR_MAX_BYTES.toLocaleString()} bytes`;
  els.byteProgress.style.width = `${pct}%`;

  if (byteLen > QR_MAX_BYTES) {
    els.byteProgress.style.background = 'var(--danger)';
    els.embedHint.textContent = 'Vượt quá giới hạn QR! Hãy giảm kích thước hoặc chất lượng nén.';
  } else if (byteLen > 2200) {
    els.byteProgress.style.background = 'var(--warning)';
    els.embedHint.textContent = `Kích thước ${w}×${h}px — vừa khít, nên dùng ECC mức L để dễ quét.`;
  } else {
    els.byteProgress.style.background = 'var(--success)';
    els.embedHint.textContent = `Kích thước ${w}×${h}px — sẵn sàng nhúng vào mã QR offline!`;
  }
}

async function resolvePayload() {
  if (state.mode === 'url') {
    const url = els.imageUrlInput.value.trim();
    if (!url) throw new Error('Vui lòng nhập URL của ảnh.');
    return url;
  }

  if (state.mode === 'link') {
    let link = els.linkInput.value.trim();
    if (!link) throw new Error('Vui lòng nhập đường dẫn (link) cần tạo mã QR.');
    if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(link) && /^[^\s]+\.[^\s]+$/.test(link)) {
      link = `https://${link}`;
      els.linkInput.value = link;
    }
    return link;
  }

  if (!state.file) {
    throw new Error('Vui lòng chọn hoặc kéo thả một bức ảnh trước.');
  }

  if (state.mode === 'embed') {
    updateCompressedPreview();
    const byteLen = new Blob([state.compressedDataUrl]).size;
    if (byteLen > QR_MAX_BYTES) {
      throw new Error('Ảnh nén vẫn vượt quá 2,953 bytes. Hãy giảm kích thước hoặc chất lượng nén.');
    }
    return state.compressedDataUrl;
  }

  // mode === 'host'
  const scope = els.shareScopeSelect.value;
  if (scope === 'public-24h' || scope === 'public-perm') {
    const ttl = scope === 'public-24h' ? '24h' : 'permanent';
    if (!state.publicUrls[ttl]) {
      const formData = new FormData();
      formData.append('image', state.file);
      formData.append('ttl', ttl);
      const res = await fetch('/api/upload-public', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải ảnh lên máy chủ công khai.');
      }
      state.publicUrls[ttl] = data.url;
    }
    return state.publicUrls[ttl];
  }

  if (!state.uploadedViewPath) {
    const formData = new FormData();
    formData.append('image', state.file);
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tải ảnh lên máy chủ.');
    }
    state.uploadedViewPath = data.viewPath;
  }

  const base = (els.baseUrlInput.value || window.location.origin).trim().replace(/\/+$/, '');
  return `${base}${state.uploadedViewPath}`;
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

async function renderQrToCanvas(qrDataUrl, withOverlay) {
  const qrImg = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrDataUrl;
  });

  const canvas = els.qrCanvas;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(qrImg, 0, 0, canvas.width, canvas.height);

  if (withOverlay && state.sourceImage) {
    const boxSize = Math.round(canvas.width * 0.22);
    const pad = 8;
    const x = Math.round((canvas.width - boxSize) / 2);
    const y = Math.round((canvas.height - boxSize) / 2);

    ctx.fillStyle = els.lightColor.value || '#ffffff';
    drawRoundedRect(ctx, x - pad, y - pad, boxSize + pad * 2, boxSize + pad * 2, 14);
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, x, y, boxSize, boxSize, 10);
    ctx.clip();
    ctx.drawImage(state.sourceImage, x, y, boxSize, boxSize);
    ctx.restore();
  }
}

async function generateQR() {
  showError('');
  els.generateBtn.disabled = true;
  els.generateBtn.textContent = 'Đang tạo mã QR...';

  try {
    const payload = await resolvePayload();
    const withOverlay = els.logoOverlayCheck.checked && state.mode !== 'url' && state.mode !== 'link' && !!state.sourceImage;
    let ecc = els.eccSelect.value;
    if (withOverlay && ecc !== 'H') {
      ecc = 'H';
    } else if (state.mode === 'embed' && new Blob([payload]).size > 2000 && ecc !== 'L') {
      ecc = 'L';
    }

    const res = await fetch('/api/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: payload,
        darkColor: els.darkColor.value,
        lightColor: els.lightColor.value,
        errorCorrectionLevel: ecc,
        width: 512,
        margin: 2,
        format: 'png'
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Lỗi tạo mã QR.');
    }

    await renderQrToCanvas(data.dataUrl, withOverlay);
    state.lastPayload = payload;
    els.encodedTextPreview.value = payload;
    els.qrPlaceholder.classList.add('hidden');
    els.qrCanvas.classList.remove('hidden');
    els.resultActions.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
  } finally {
    els.generateBtn.disabled = false;
    els.generateBtn.textContent = 'Tạo mã QR';
  }
}

function downloadPng() {
  const link = document.createElement('a');
  link.download = `qr-image-${Date.now()}.png`;
  link.href = els.qrCanvas.toDataURL('image/png');
  link.click();
}

async function downloadSvg() {
  if (!state.lastPayload) return;
  try {
    const res = await fetch('/api/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: state.lastPayload,
        darkColor: els.darkColor.value,
        lightColor: els.lightColor.value,
        errorCorrectionLevel: els.eccSelect.value,
        width: 512,
        margin: 2,
        format: 'svg'
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể xuất SVG.');

    const blob = new Blob([data.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `qr-image-${Date.now()}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    showError(err.message);
  }
}

// Event bindings
els.tabs.forEach((tab) => {
  tab.addEventListener('click', () => switchMode(tab.dataset.mode));
});

els.dropZone.addEventListener('click', (e) => {
  if (e.target !== els.changeFileBtn) {
    els.fileInput.click();
  }
});

els.changeFileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  els.fileInput.click();
});

els.fileInput.addEventListener('change', (e) => {
  if (e.target.files[0]) handleFile(e.target.files[0]);
});

els.dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropZone.classList.add('dragover');
});

els.dropZone.addEventListener('dragleave', () => {
  els.dropZone.classList.remove('dragover');
});

els.dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});

document.addEventListener('paste', (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;

  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const rawFile = item.getAsFile();
      if (!rawFile) continue;

      e.preventDefault();
      const extMap = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/webp': '.webp',
        'image/gif': '.gif'
      };
      const ext = extMap[rawFile.type] || '.png';
      const fileName = rawFile.name && rawFile.name.includes('.')
        ? rawFile.name
        : `pasted-image-${Date.now()}${ext}`;
      const normalizedFile = new File([rawFile], fileName, {
        type: rawFile.type || 'image/png'
      });

      if (state.mode === 'url' || state.mode === 'link') {
        switchMode('host');
      }
      handleFile(normalizedFile);
      return;
    }
  }
});

els.maxDimRange.addEventListener('input', updateCompressedPreview);
els.qualityRange.addEventListener('input', updateCompressedPreview);

els.shareScopeSelect.addEventListener('change', () => {
  const isLan = els.shareScopeSelect.value === 'lan';
  els.lanUrlField.classList.toggle('hidden', !isLan);
  els.publicHint.classList.toggle('hidden', isLan);
});

els.generateBtn.addEventListener('click', generateQR);
els.imageUrlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') generateQR();
});
els.linkInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') generateQR();
});
els.downloadPngBtn.addEventListener('click', downloadPng);
els.downloadSvgBtn.addEventListener('click', downloadSvg);

els.copyPayloadBtn.addEventListener('click', async () => {
  if (!state.lastPayload) return;
  try {
    await navigator.clipboard.writeText(state.lastPayload);
    const oldText = els.copyPayloadBtn.textContent;
    els.copyPayloadBtn.textContent = 'Đã chép!';
    setTimeout(() => {
      els.copyPayloadBtn.textContent = oldText;
    }, 1500);
  } catch {
    els.encodedTextPreview.select();
    document.execCommand('copy');
  }
});

initServerInfo();
