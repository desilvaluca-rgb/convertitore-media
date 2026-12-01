import { fetchFile } from '@ffmpeg/util';
import { getFfmpeg, setFfmpegProgressHandler } from './ffmpegService.js';
import {
  buildVideoFfmpegArgs,
  getBaseName,
  getExtension,
  getFormatMeta,
} from './formats.js';

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossibile decodificare l\'immagine nel browser'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Codifica ${mime} non supportata dal browser`));
      },
      mime,
      quality,
    );
  });
}

async function convertImageViaCanvas(file, formatMeta, options, onProgress) {
  onProgress?.(0.15);
  const img = await loadImageElement(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const rotation = Number(options.imageRotation || 0);
  const rotated = rotation === 90 || rotation === 270;
  let targetW = rotated ? srcH : srcW;
  let targetH = rotated ? srcW : srcH;

  const maxDim = Number(options.imageMaxDim || 0);
  if (maxDim > 0 && (targetW > maxDim || targetH > maxDim)) {
    const ratio = Math.min(maxDim / targetW, maxDim / targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  // Fill white background for opaque formats like JPEG
  if (formatMeta.id === 'jpg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  if (rotation) {
    ctx.rotate((rotation * Math.PI) / 180);
  }
  const drawW = rotated ? targetH : targetW;
  const drawH = rotated ? targetW : targetH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  onProgress?.(0.75);
  const quality = formatMeta.supportsQuality
    ? Math.max(0.1, Math.min(1, Number(options.imageQuality || 88) / 100))
    : undefined;

  const blob = await canvasToBlob(canvas, formatMeta.mime, quality);

  // Some browsers silently fall back to PNG if AVIF/WebP encoding is unsupported
  if (blob.type && formatMeta.mime && blob.type !== formatMeta.mime) {
    throw new Error(`Browser fallback detected (${blob.type} invece di ${formatMeta.mime})`);
  }

  onProgress?.(1);
  return {
    blob,
    outputName: `${getBaseName(file.name)}.${formatMeta.ext}`,
    width: targetW,
    height: targetH,
    engine: 'Canvas',
  };
}

async function convertImageViaFfmpeg(file, formatMeta, options, onProgress, onEngineStatus) {
  const ffmpeg = await getFfmpeg(onEngineStatus);
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inExt = getExtension(file.name) || 'img';
  const inputName = `in_${uid}.${inExt}`;
  const outputName = `out_${uid}.${formatMeta.ext}`;

  setFfmpegProgressHandler((p) => onProgress?.(Math.min(0.98, Math.max(0.05, p))));

  try {
    await ffmpeg.writeFile(inputName, await fetchFile(file));

    const filters = [];
    const rotation = Number(options.imageRotation || 0);
    if (rotation === 90) filters.push('transpose=1');
    else if (rotation === 180) filters.push('transpose=1,transpose=1');
    else if (rotation === 270) filters.push('transpose=2');

    const maxDim = formatMeta.id === 'ico' ? 256 : Number(options.imageMaxDim || 0);
    if (maxDim > 0) {
      filters.push(`scale='min(${maxDim},iw)':'min(${maxDim},ih)':force_original_aspect_ratio=decrease`);
    }

    const args = ['-i', inputName];
    if (filters.length > 0) {
      args.push('-vf', filters.join(','));
    }

    if (formatMeta.id === 'jpg') {
      const q = Math.round(31 - ((Number(options.imageQuality || 88) / 100) * 29));
      args.push('-q:v', String(Math.max(2, Math.min(31, q))));
    } else if (formatMeta.id === 'webp') {
      args.push('-quality', String(Number(options.imageQuality || 88)));
    }

    args.push(outputName);

    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg ha restituito codice ${exitCode}`);
    }

    const data = await ffmpeg.readFile(outputName);
    const blob = new Blob([data.buffer], { type: formatMeta.mime });
    onProgress?.(1);

    return {
      blob,
      outputName: `${getBaseName(file.name)}.${formatMeta.ext}`,
      engine: 'FFmpeg',
    };
  } finally {
    setFfmpegProgressHandler(null);
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}

export async function convertImageFile(file, formatId, options, onProgress, onEngineStatus) {
  const formatMeta = getFormatMeta('image', formatId);

  if (formatMeta.canvasNative) {
    try {
      return await convertImageViaCanvas(file, formatMeta, options, onProgress);
    } catch {
      // Fall back to FFmpeg.wasm if browser cannot decode input or encode target (e.g., TIFF input or AVIF output)
    }
  }

  return convertImageViaFfmpeg(file, formatMeta, options, onProgress, onEngineStatus);
}

export async function convertVideoFile(file, formatId, options, onProgress, onEngineStatus) {
  const formatMeta = getFormatMeta('video', formatId);
  const ffmpeg = await getFfmpeg(onEngineStatus);
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inExt = getExtension(file.name) || 'mp4';
  const inputName = `vin_${uid}.${inExt}`;
  const outputName = `vout_${uid}.${formatMeta.ext}`;

  onProgress?.(0.02);
  setFfmpegProgressHandler((p) => onProgress?.(Math.min(0.98, Math.max(0.03, p))));

  try {
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    const args = buildVideoFfmpegArgs(inputName, outputName, formatId, options);
    const exitCode = await ffmpeg.exec(args);

    if (exitCode !== 0) {
      throw new Error(`Errore conversione FFmpeg (codice ${exitCode})`);
    }

    const data = await ffmpeg.readFile(outputName);
    const blob = new Blob([data.buffer], { type: formatMeta.mime });
    onProgress?.(1);

    return {
      blob,
      outputName: `${getBaseName(file.name)}.${formatMeta.ext}`,
      engine: 'FFmpeg',
    };
  } finally {
    setFfmpegProgressHandler(null);
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}
