# Studio Convertitore — Video e Foto nel Browser

Applicazione web per convertire **foto e video in vari formati** direttamente nel browser, senza caricare alcun file su server esterni.

## Funzionalità

- **100% locale e privato**: le immagini vengono elaborate con la **Canvas API** nativa del browser (conversione istantanea) e i video/formati speciali con **FFmpeg WebAssembly** (`@ffmpeg/ffmpeg`) eseguito interamente sul tuo dispositivo.
- **Formati Foto in uscita**: `WebP`, `JPEG`, `PNG`, `AVIF`, `BMP`, `TIFF`, `GIF`, `ICO` (256px).
- **Formati Video in uscita**: `MP4 (H.264)`, `WebM (VP8)`, `MOV`, `MKV`, `AVI`, `GIF Animata`, oltre all'estrazione audio in `MP3`, `WAV` e `M4A / AAC`.
- **Conversione in blocco (batch)**: trascina più foto e video insieme, scegli un formato globale o personalizzato per singolo file e scarica tutto in un unico archivio `.zip`.
- **Opzioni avanzate**:
  - Foto: qualità di compressione (15–100%), ridimensionamento lato lungo (2K, Full HD, Web, Anteprima), rotazione (90°/180°/270°).
  - Video: preset di qualità (Alta, Bilanciata, Leggera), risoluzione massima (1080p, 720p, 480p), FPS personalizzati, rimozione traccia audio.
- **Anteprima immediata** dei file convertiti e confronto diretto del peso prima/dopo.

## Avvio in locale

Requisiti: Node.js 18+

```bash
npm install
npm run dev
```

Apri l'indirizzo mostrato nel terminale (es. `http://localhost:5173`).

## Build di produzione

```bash
npm run build
```

I file statici pronti per il deploy (es. GitHub Pages, Netlify, Vercel) vengono generati nella cartella `dist/`.
