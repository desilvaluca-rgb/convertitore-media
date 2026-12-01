export const IMAGE_OUTPUT_FORMATS = [
  { id: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp', supportsQuality: true, canvasNative: true, desc: 'Leggero e moderno per il web' },
  { id: 'jpg', label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', supportsQuality: true, canvasNative: true, desc: 'Compatibile ovunque, ideale per foto' },
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', supportsQuality: false, canvasNative: true, desc: 'Senza perdita, supporta trasparenza' },
  { id: 'avif', label: 'AVIF', ext: 'avif', mime: 'image/avif', supportsQuality: true, canvasNative: true, desc: 'Massima compressione moderna' },
  { id: 'bmp', label: 'BMP', ext: 'bmp', mime: 'image/bmp', supportsQuality: false, canvasNative: false, desc: 'Bitmap non compresso' },
  { id: 'tiff', label: 'TIFF', ext: 'tiff', mime: 'image/tiff', supportsQuality: false, canvasNative: false, desc: 'Alta fedeltà per stampa e archivio' },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', supportsQuality: false, canvasNative: false, desc: 'Grafica semplice a 256 colori' },
  { id: 'ico', label: 'ICO', ext: 'ico', mime: 'image/x-icon', supportsQuality: false, canvasNative: false, desc: 'Icona Windows / favicon (256px)' },
];

export const VIDEO_OUTPUT_FORMATS = [
  { id: 'mp4', label: 'MP4 (H.264)', ext: 'mp4', mime: 'video/mp4', kind: 'video', desc: 'Universale, massima compatibilità' },
  { id: 'webm', label: 'WebM (VP8)', ext: 'webm', mime: 'video/webm', kind: 'video', desc: 'Ottimizzato per browser e web' },
  { id: 'mov', label: 'MOV', ext: 'mov', mime: 'video/quicktime', kind: 'video', desc: 'Formato Apple QuickTime' },
  { id: 'mkv', label: 'MKV', ext: 'mkv', mime: 'video/x-matroska', kind: 'video', desc: 'Contenitore aperto Matroska' },
  { id: 'avi', label: 'AVI', ext: 'avi', mime: 'video/x-msvideo', kind: 'video', desc: 'Compatibilità legacy' },
  { id: 'gif', label: 'GIF Animata', ext: 'gif', mime: 'image/gif', kind: 'image', desc: 'Clip animata leggera senza audio' },
  { id: 'mp3', label: 'MP3 (Audio)', ext: 'mp3', mime: 'audio/mpeg', kind: 'audio', desc: 'Estrae solo la traccia audio MP3' },
  { id: 'wav', label: 'WAV (Audio)', ext: 'wav', mime: 'audio/wav', kind: 'audio', desc: 'Estrae audio non compresso' },
  { id: 'm4a', label: 'M4A / AAC', ext: 'm4a', mime: 'audio/mp4', kind: 'audio', desc: 'Estrae audio AAC alta efficienza' },
];

const IMAGE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'tif', 'avif', 'svg', 'ico', 'heic', 'heif', 'jfif',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'flv', 'ogv', '3gp', 'wmv', 'mpeg', 'mpg', 'ts',
]);

export function getExtension(filename) {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function getBaseName(filename) {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? filename : filename.slice(0, idx);
}

export function detectMediaType(file) {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  const ext = getExtension(file.name);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

export function getFormatMeta(mediaType, formatId) {
  const list = mediaType === 'image' ? IMAGE_OUTPUT_FORMATS : VIDEO_OUTPUT_FORMATS;
  return list.find((f) => f.id === formatId) || list[0];
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return `${val.toFixed(val >= 100 ? 0 : val >= 10 ? 1 : 2)} ${units[u]}`;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function buildVideoFfmpegArgs(inputName, outputName, formatId, options) {
  const { videoQuality = 'balanced', videoMaxHeight = 0, videoFps = 0, stripAudio = false } = options;

  // Audio-only extraction
  if (formatId === 'mp3') {
    const bitrate = videoQuality === 'high' ? '320k' : videoQuality === 'light' ? '128k' : '192k';
    return ['-i', inputName, '-vn', '-c:a', 'libmp3lame', '-b:a', bitrate, outputName];
  }
  if (formatId === 'wav') {
    return ['-i', inputName, '-vn', '-c:a', 'pcm_s16le', outputName];
  }
  if (formatId === 'm4a') {
    const bitrate = videoQuality === 'high' ? '256k' : videoQuality === 'light' ? '128k' : '192k';
    return ['-i', inputName, '-vn', '-c:a', 'aac', '-b:a', bitrate, outputName];
  }

  // Animated GIF with palettegen/paletteuse for crisp colors
  if (formatId === 'gif') {
    const fps = videoFps > 0 ? Math.min(videoFps, 24) : 12;
    const height = videoMaxHeight > 0 ? Math.min(videoMaxHeight, 720) : 480;
    const vf = `fps=${fps},scale=-2:'min(${height},ih)':flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer`;
    return ['-i', inputName, '-vf', vf, '-loop', '0', outputName];
  }

  const args = ['-i', inputName];
  const filters = [];

  if (videoMaxHeight > 0) {
    filters.push(`scale=-2:'min(${videoMaxHeight},ih)'`);
  }
  if (videoFps > 0) {
    filters.push(`fps=${videoFps}`);
  }
  if (filters.length > 0) {
    args.push('-vf', filters.join(','));
  }

  if (formatId === 'mp4' || formatId === 'mov' || formatId === 'mkv') {
    const crf = videoQuality === 'high' ? '19' : videoQuality === 'light' ? '30' : '24';
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p');
    if (stripAudio) {
      args.push('-an');
    } else {
      args.push('-c:a', 'aac', '-b:a', '128k');
    }
    if (formatId === 'mp4' || formatId === 'mov') {
      args.push('-movflags', '+faststart');
    }
  } else if (formatId === 'webm') {
    const crf = videoQuality === 'high' ? '18' : videoQuality === 'light' ? '34' : '26';
    args.push('-c:v', 'libvpx', '-crf', crf, '-b:v', '1M', '-deadline', 'realtime', '-cpu-used', '5');
    if (stripAudio) {
      args.push('-an');
    } else {
      args.push('-c:a', 'libvorbis', '-b:a', '128k');
    }
  } else if (formatId === 'avi') {
    const qscale = videoQuality === 'high' ? '3' : videoQuality === 'light' ? '10' : '6';
    args.push('-c:v', 'mpeg4', '-q:v', qscale);
    if (stripAudio) {
      args.push('-an');
    } else {
      args.push('-c:a', 'libmp3lame', '-b:a', '128k');
    }
  }

  args.push(outputName);
  return args;
}
