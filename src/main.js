import './styles.css';
import { zipSync } from 'fflate';
import {
  IMAGE_OUTPUT_FORMATS,
  VIDEO_OUTPUT_FORMATS,
  detectMediaType,
  formatBytes,
  formatDuration,
  getExtension,
  getFormatMeta,
} from './formats.js';
import { convertImageFile, convertVideoFile } from './converter.js';
import { initAuthGate } from './authGate.js';

const state = {
  items: [],
  defaultImageFormat: 'webp',
  defaultVideoFormat: 'mp4',
  isConverting: false,
  options: {
    imageQuality: 88,
    imageMaxDim: 0,
    imageRotation: 0,
    videoQuality: 'balanced',
    videoMaxHeight: 0,
    videoFps: 0,
    stripAudio: false,
  },
};

const els = {
  engineStatus: document.getElementById('engine-status'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('file-input'),
  workspace: document.getElementById('workspace'),
  defaultImageFormat: document.getElementById('default-image-format'),
  defaultVideoFormat: document.getElementById('default-video-format'),
  defaultImageFormatWrap: document.getElementById('default-image-format-wrap'),
  defaultVideoFormatWrap: document.getElementById('default-video-format-wrap'),
  toggleSettingsBtn: document.getElementById('toggle-settings-btn'),
  settingsPanel: document.getElementById('settings-panel'),
  addMoreBtn: document.getElementById('add-more-btn'),
  clearAllBtn: document.getElementById('clear-all-btn'),
  downloadZipBtn: document.getElementById('download-zip-btn'),
  convertAllBtn: document.getElementById('convert-all-btn'),
  queueSummary: document.getElementById('queue-summary'),
  savingsSummary: document.getElementById('savings-summary'),
  fileQueue: document.getElementById('file-queue'),
  imageQuality: document.getElementById('image-quality'),
  imageQualityValue: document.getElementById('image-quality-value'),
  imageMaxDim: document.getElementById('image-max-dim'),
  imageRotation: document.getElementById('image-rotation'),
  videoQuality: document.getElementById('video-quality'),
  videoMaxHeight: document.getElementById('video-max-height'),
  videoFps: document.getElementById('video-fps'),
  videoStripAudio: document.getElementById('video-strip-audio'),
  previewDialog: document.getElementById('preview-dialog'),
  previewTitle: document.getElementById('preview-title'),
  previewMeta: document.getElementById('preview-meta'),
  previewBody: document.getElementById('preview-body'),
  previewCloseBtn: document.getElementById('preview-close-btn'),
};

function populateSelect(selectEl, formats, selectedId) {
  selectEl.innerHTML = '';
  for (const fmt of formats) {
    const opt = document.createElement('option');
    opt.value = fmt.id;
    opt.textContent = fmt.label;
    if (fmt.id === selectedId) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function setEngineStatus(text, tone = '') {
  els.engineStatus.textContent = text;
  els.engineStatus.className = `engine-status ${tone}`.trim();
}

function extractImageMeta(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        thumbUrl: url,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ thumbUrl: null });
    };
    img.src = url;
  });
}

function extractVideoMeta(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const finish = (meta) => {
      URL.revokeObjectURL(url);
      resolve(meta);
    };

    video.onloadedmetadata = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      const duration = video.duration;
      const seekTime = Number.isFinite(duration) && duration > 0.4 ? Math.min(0.5, duration / 4) : 0;
      video.currentTime = seekTime;
      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 160 / Math.max(width || 160, height || 160));
          canvas.width = Math.max(1, Math.round((width || 160) * scale));
          canvas.height = Math.max(1, Math.round((height || 90) * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          finish({ thumbUrl: canvas.toDataURL('image/jpeg', 0.72), width, height, duration });
        } catch {
          finish({ thumbUrl: null, width, height, duration });
        }
      };
      setTimeout(() => finish({ thumbUrl: null, width, height, duration }), 1500);
    };
    video.onerror = () => finish({ thumbUrl: null });
    video.src = url;
  });
}

function addFiles(fileList) {
  const incoming = Array.from(fileList || []);
  let rejected = 0;

  for (const file of incoming) {
    const mediaType = detectMediaType(file);
    if (!mediaType) {
      rejected++;
      continue;
    }

    const srcExt = getExtension(file.name);
    let targetFormat = mediaType === 'image' ? state.defaultImageFormat : state.defaultVideoFormat;
    // Avoid defaulting to the exact same extension if a sensible alternative exists
    if (mediaType === 'image' && srcExt === targetFormat) {
      targetFormat = targetFormat === 'webp' ? 'jpg' : 'webp';
    }

    const item = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      file,
      mediaType,
      srcExt: srcExt || mediaType,
      targetFormat,
      status: 'pending', // pending | converting | done | error
      progress: 0,
      thumbUrl: null,
      width: null,
      height: null,
      duration: null,
      outputBlob: null,
      outputUrl: null,
      outputName: null,
      engineUsed: null,
      error: null,
    };

    state.items.push(item);

    const metaPromise = mediaType === 'image' ? extractImageMeta(file) : extractVideoMeta(file);
    metaPromise.then((meta) => {
      Object.assign(item, meta);
      render();
    });
  }

  if (rejected > 0) {
    setEngineStatus(`${rejected} file non supportati ignorati`, 'busy');
    setTimeout(() => {
      if (!state.isConverting) setEngineStatus('Pronto');
    }, 3500);
  }

  render();
}

function revokeItemUrls(item) {
  if (item.thumbUrl && item.thumbUrl.startsWith('blob:')) {
    URL.revokeObjectURL(item.thumbUrl);
  }
  if (item.outputUrl) {
    URL.revokeObjectURL(item.outputUrl);
  }
}

function removeItem(id) {
  const idx = state.items.findIndex((it) => it.id === id);
  if (idx === -1) return;
  revokeItemUrls(state.items[idx]);
  state.items.splice(idx, 1);
  render();
}

function clearAll() {
  if (state.isConverting) return;
  for (const item of state.items) revokeItemUrls(item);
  state.items = [];
  render();
}

function triggerDownload(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function downloadAllAsZip() {
  const doneItems = state.items.filter((it) => it.status === 'done' && it.outputBlob);
  if (doneItems.length === 0) return;

  els.downloadZipBtn.disabled = true;
  els.downloadZipBtn.textContent = 'Creazione ZIP…';

  try {
    const entries = {};
    const usedNames = new Set();

    for (const item of doneItems) {
      let name = item.outputName;
      let counter = 1;
      while (usedNames.has(name)) {
        const dot = item.outputName.lastIndexOf('.');
        name = dot === -1
          ? `${item.outputName}_${counter}`
          : `${item.outputName.slice(0, dot)}_${counter}${item.outputName.slice(dot)}`;
        counter++;
      }
      usedNames.add(name);
      entries[name] = new Uint8Array(await item.outputBlob.arrayBuffer());
    }

    const zipped = zipSync(entries, { level: 1 });
    const zipBlob = new Blob([zipped], { type: 'application/zip' });
    const url = URL.createObjectURL(zipBlob);
    triggerDownload(url, `convertiti_${new Date().toISOString().slice(0, 10)}.zip`);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } finally {
    els.downloadZipBtn.disabled = false;
    els.downloadZipBtn.textContent = 'Scarica tutto (.zip)';
  }
}

function openPreview(item) {
  if (!item.outputUrl) return;
  const fmt = getFormatMeta(item.mediaType, item.targetFormat);
  els.previewTitle.textContent = item.outputName;
  els.previewMeta.textContent = `${formatBytes(item.file.size)} → ${formatBytes(item.outputBlob.size)} · ${fmt.label}`;
  els.previewBody.innerHTML = '';

  const kind = item.mediaType === 'image' ? 'image' : fmt.kind;
  if (kind === 'image') {
    const img = document.createElement('img');
    img.src = item.outputUrl;
    img.alt = item.outputName;
    els.previewBody.appendChild(img);
  } else if (kind === 'video') {
    const video = document.createElement('video');
    video.src = item.outputUrl;
    video.controls = true;
    video.autoplay = true;
    els.previewBody.appendChild(video);
  } else if (kind === 'audio') {
    const audio = document.createElement('audio');
    audio.src = item.outputUrl;
    audio.controls = true;
    audio.autoplay = true;
    els.previewBody.appendChild(audio);
  }

  els.previewDialog.showModal();
}

function closePreview() {
  els.previewDialog.close();
  els.previewBody.innerHTML = '';
}

async function convertSingleItem(item) {
  if (item.outputUrl) {
    URL.revokeObjectURL(item.outputUrl);
    item.outputUrl = null;
  }
  item.status = 'converting';
  item.progress = 0.04;
  item.error = null;
  render();

  const onProgress = (p) => {
    item.progress = p;
    updateItemProgressDom(item);
  };

  const onEngineStatus = (msg) => {
    setEngineStatus(msg, 'busy');
  };

  try {
    const result = item.mediaType === 'image'
      ? await convertImageFile(item.file, item.targetFormat, state.options, onProgress, onEngineStatus)
      : await convertVideoFile(item.file, item.targetFormat, state.options, onProgress, onEngineStatus);

    item.outputBlob = result.blob;
    item.outputUrl = URL.createObjectURL(result.blob);
    item.outputName = result.outputName;
    item.engineUsed = result.engine;
    item.status = 'done';
    item.progress = 1;
  } catch (err) {
    item.status = 'error';
    item.error = err?.message || 'Errore imprevisto durante la conversione';
  }
  render();
}

async function convertAllPending() {
  if (state.isConverting) return;
  const targets = state.items.filter((it) => it.status === 'pending' || it.status === 'error');
  if (targets.length === 0) return;

  state.isConverting = true;
  setEngineStatus(`Conversione in corso (0/${targets.length})…`, 'busy');
  render();

  let doneCount = 0;
  for (const item of targets) {
    setEngineStatus(`Conversione ${doneCount + 1}/${targets.length}: ${item.file.name}`, 'busy');
    await convertSingleItem(item);
    doneCount++;
  }

  state.isConverting = false;
  setEngineStatus('Completato', 'ready');
  render();
}

function updateItemProgressDom(item) {
  const row = els.fileQueue.querySelector(`[data-item-id="${item.id}"]`);
  if (!row) return;
  const fill = row.querySelector('.progress-fill');
  const pill = row.querySelector('.status-pill');
  const pct = Math.round((item.progress || 0) * 100);
  if (fill) fill.style.width = `${pct}%`;
  if (pill && item.status === 'converting') pill.textContent = `${pct}%`;
}

function buildItemElement(item) {
  const li = document.createElement('li');
  li.className = `file-item ${item.status === 'done' ? 'is-done' : ''} ${item.status === 'error' ? 'is-error' : ''}`.trim();
  li.dataset.itemId = item.id;

  // Thumbnail
  const thumb = document.createElement('div');
  thumb.className = 'file-thumb';
  if (item.thumbUrl) {
    const img = document.createElement('img');
    img.src = item.thumbUrl;
    img.alt = '';
    thumb.appendChild(img);
  } else {
    thumb.textContent = item.mediaType === 'video' ? 'VID' : 'IMG';
  }
  const tag = document.createElement('span');
  tag.className = 'type-tag';
  tag.textContent = item.srcExt.slice(0, 4);
  thumb.appendChild(tag);

  // Info
  const info = document.createElement('div');
  info.className = 'file-info';

  const nameRow = document.createElement('div');
  nameRow.className = 'file-name-row';
  const nameEl = document.createElement('span');
  nameEl.className = 'file-name';
  nameEl.textContent = item.status === 'done' && item.outputName ? item.outputName : item.file.name;
  nameEl.title = item.file.name;
  nameRow.appendChild(nameEl);
  info.appendChild(nameRow);

  const meta = document.createElement('div');
  meta.className = 'file-meta mono';
  const parts = [formatBytes(item.file.size)];
  if (item.width && item.height) parts.push(`${item.width}×${item.height}`);
  if (item.duration) parts.push(formatDuration(item.duration));

  const metaText = document.createElement('span');
  if (item.status === 'done' && item.outputBlob) {
    metaText.textContent = `${parts.join(' · ')} → ${formatBytes(item.outputBlob.size)}`;
  } else {
    metaText.textContent = parts.join(' · ');
  }
  meta.appendChild(metaText);

  if (item.status === 'done' && item.outputBlob) {
    const diff = item.outputBlob.size - item.file.size;
    const pct = item.file.size > 0 ? Math.round((diff / item.file.size) * 100) : 0;
    const badge = document.createElement('span');
    badge.className = `delta-badge ${diff <= 0 ? 'saved' : 'larger'}`;
    badge.textContent = diff <= 0 ? `${pct}%` : `+${pct}%`;
    meta.appendChild(badge);
  }
  info.appendChild(meta);

  if (item.status === 'converting') {
    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${Math.round((item.progress || 0) * 100)}%`;
    track.appendChild(fill);
    info.appendChild(track);
  }

  if (item.status === 'error' && item.error) {
    const errEl = document.createElement('div');
    errEl.className = 'file-error';
    errEl.textContent = item.error;
    info.appendChild(errEl);
  }

  // Actions
  const actions = document.createElement('div');
  actions.className = 'file-actions';

  const formatSelect = document.createElement('select');
  formatSelect.className = 'select-input';
  formatSelect.disabled = state.isConverting;
  formatSelect.setAttribute('aria-label', `Formato di uscita per ${item.file.name}`);
  const formats = item.mediaType === 'image' ? IMAGE_OUTPUT_FORMATS : VIDEO_OUTPUT_FORMATS;
  populateSelect(formatSelect, formats, item.targetFormat);
  formatSelect.addEventListener('change', (e) => {
    item.targetFormat = e.target.value;
    if (item.status === 'done' || item.status === 'error') {
      item.status = 'pending';
      item.progress = 0;
      item.error = null;
    }
    render();
  });
  actions.appendChild(formatSelect);

  if (item.status === 'converting') {
    const pill = document.createElement('span');
    pill.className = 'status-pill converting mono';
    pill.textContent = `${Math.round((item.progress || 0) * 100)}%`;
    actions.appendChild(pill);
  } else if (item.status === 'done') {
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'btn btn-secondary btn-sm';
    previewBtn.textContent = 'Anteprima';
    previewBtn.addEventListener('click', () => openPreview(item));
    actions.appendChild(previewBtn);

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn-success btn-sm';
    dlBtn.textContent = 'Scarica';
    dlBtn.addEventListener('click', () => triggerDownload(item.outputUrl, item.outputName));
    actions.appendChild(dlBtn);
  } else {
    const runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'btn btn-secondary btn-sm';
    runBtn.textContent = item.status === 'error' ? 'Riprova' : 'Converti';
    runBtn.disabled = state.isConverting;
    runBtn.addEventListener('click', async () => {
      if (state.isConverting) return;
      state.isConverting = true;
      render();
      await convertSingleItem(item);
      state.isConverting = false;
      setEngineStatus(item.status === 'done' ? 'Completato' : 'Errore', item.status === 'done' ? 'ready' : '');
      render();
    });
    actions.appendChild(runBtn);
  }

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'icon-btn';
  removeBtn.title = 'Rimuovi dalla coda';
  removeBtn.setAttribute('aria-label', `Rimuovi ${item.file.name}`);
  removeBtn.textContent = '✕';
  removeBtn.disabled = state.isConverting;
  removeBtn.addEventListener('click', () => removeItem(item.id));
  actions.appendChild(removeBtn);

  li.append(thumb, info, actions);
  return li;
}

function render() {
  const hasItems = state.items.length > 0;
  els.workspace.classList.toggle('hidden', !hasItems);
  els.dropzone.classList.toggle('compact', hasItems);

  const hasImages = state.items.some((it) => it.mediaType === 'image');
  const hasVideos = state.items.some((it) => it.mediaType === 'video');
  els.defaultImageFormatWrap.classList.toggle('hidden', !hasImages);
  els.defaultVideoFormatWrap.classList.toggle('hidden', !hasVideos);

  const pendingCount = state.items.filter((it) => it.status === 'pending' || it.status === 'error').length;
  const doneItems = state.items.filter((it) => it.status === 'done' && it.outputBlob);

  els.convertAllBtn.disabled = state.isConverting || pendingCount === 0;
  els.convertAllBtn.textContent = state.isConverting
    ? 'Conversione…'
    : pendingCount > 0
      ? `Converti (${pendingCount})`
      : 'Tutto convertito';

  els.clearAllBtn.disabled = state.isConverting;
  els.addMoreBtn.disabled = state.isConverting;
  els.downloadZipBtn.classList.toggle('hidden', doneItems.length < 2);

  const imgCount = state.items.filter((it) => it.mediaType === 'image').length;
  const vidCount = state.items.filter((it) => it.mediaType === 'video').length;
  const summaryParts = [];
  if (imgCount) summaryParts.push(`${imgCount} ${imgCount === 1 ? 'foto' : 'foto'}`);
  if (vidCount) summaryParts.push(`${vidCount} ${vidCount === 1 ? 'video' : 'video'}`);
  els.queueSummary.textContent = `${state.items.length} file in coda (${summaryParts.join(', ')}) · ${doneItems.length} completati`;

  if (doneItems.length > 0) {
    const totalIn = doneItems.reduce((acc, it) => acc + it.file.size, 0);
    const totalOut = doneItems.reduce((acc, it) => acc + it.outputBlob.size, 0);
    const diff = totalOut - totalIn;
    const pct = totalIn > 0 ? Math.round((Math.abs(diff) / totalIn) * 100) : 0;
    els.savingsSummary.textContent = diff <= 0
      ? `Risparmiati ${formatBytes(Math.abs(diff))} (-${pct}%)`
      : `Totale uscita: ${formatBytes(totalOut)}`;
  } else {
    els.savingsSummary.textContent = '';
  }

  els.fileQueue.innerHTML = '';
  for (const item of state.items) {
    els.fileQueue.appendChild(buildItemElement(item));
  }
}

function init() {
  populateSelect(els.defaultImageFormat, IMAGE_OUTPUT_FORMATS, state.defaultImageFormat);
  populateSelect(els.defaultVideoFormat, VIDEO_OUTPUT_FORMATS, state.defaultVideoFormat);

  // Dropzone events
  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });

  els.fileInput.addEventListener('change', (e) => {
    addFiles(e.target.files);
    els.fileInput.value = '';
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove('drag-over');
    });
  });

  els.dropzone.addEventListener('drop', (e) => {
    addFiles(e.dataTransfer?.files);
  });

  // Global defaults
  els.defaultImageFormat.addEventListener('change', (e) => {
    state.defaultImageFormat = e.target.value;
    for (const item of state.items) {
      if (item.mediaType === 'image' && item.status !== 'converting') {
        item.targetFormat = state.defaultImageFormat;
        if (item.status === 'done') item.status = 'pending';
      }
    }
    render();
  });

  els.defaultVideoFormat.addEventListener('change', (e) => {
    state.defaultVideoFormat = e.target.value;
    for (const item of state.items) {
      if (item.mediaType === 'video' && item.status !== 'converting') {
        item.targetFormat = state.defaultVideoFormat;
        if (item.status === 'done') item.status = 'pending';
      }
    }
    render();
  });

  // Advanced settings
  els.toggleSettingsBtn.addEventListener('click', () => {
    const isHidden = els.settingsPanel.classList.toggle('hidden');
    els.toggleSettingsBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  els.imageQuality.addEventListener('input', (e) => {
    state.options.imageQuality = Number(e.target.value);
    els.imageQualityValue.textContent = `${state.options.imageQuality}%`;
  });
  els.imageMaxDim.addEventListener('change', (e) => {
    state.options.imageMaxDim = Number(e.target.value);
  });
  els.imageRotation.addEventListener('change', (e) => {
    state.options.imageRotation = Number(e.target.value);
  });
  els.videoQuality.addEventListener('change', (e) => {
    state.options.videoQuality = e.target.value;
  });
  els.videoMaxHeight.addEventListener('change', (e) => {
    state.options.videoMaxHeight = Number(e.target.value);
  });
  els.videoFps.addEventListener('change', (e) => {
    state.options.videoFps = Number(e.target.value);
  });
  els.videoStripAudio.addEventListener('change', (e) => {
    state.options.stripAudio = e.target.checked;
  });

  // Actions
  els.addMoreBtn.addEventListener('click', () => els.fileInput.click());
  els.clearAllBtn.addEventListener('click', clearAll);
  els.convertAllBtn.addEventListener('click', convertAllPending);
  els.downloadZipBtn.addEventListener('click', downloadAllAsZip);

  // Preview dialog
  els.previewCloseBtn.addEventListener('click', closePreview);
  els.previewDialog.addEventListener('click', (e) => {
    if (e.target === els.previewDialog) closePreview();
  });
}

initAuthGate(() => init());
