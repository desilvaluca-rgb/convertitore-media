import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

let ffmpegInstance = null;
let loadPromise = null;
let progressHandler = null;

export function isFfmpegLoaded() {
  return Boolean(ffmpegInstance && ffmpegInstance.loaded);
}

export function setFfmpegProgressHandler(fn) {
  progressHandler = fn;
}

export async function getFfmpeg(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    ffmpeg.on('progress', ({ progress }) => {
      if (typeof progressHandler === 'function') {
        const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
        progressHandler(clamped);
      }
    });

    onStatus?.('Caricamento motore FFmpeg WebAssembly (~31 MB, solo la prima volta)…');

    const base = new URL('./ffmpeg/', window.location.href).href;
    const coreURL = await toBlobURL(`${base}ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${base}ffmpeg-core.wasm`, 'application/wasm');

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    onStatus?.('Motore FFmpeg pronto');
    return ffmpeg;
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    ffmpegInstance = null;
    throw err;
  }
}
