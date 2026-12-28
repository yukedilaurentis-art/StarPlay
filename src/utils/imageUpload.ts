export const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
];

export const ACCEPTED_IMAGE_INPUT = 'image/jpeg,image/jpg,image/png,image/webp,image/gif';

const MAX_GIF_BYTES = 620 * 1024; // Keeps base64 well within Firestore's 1MB doc limit
const MAX_STATIC_BYTES = 12 * 1024 * 1024;

export interface ProcessedImage {
  dataUrl: string;
  isGif: boolean;
}

export interface ProcessedImageResult {
  dataUrl: string;
  isAnimatedGif: boolean;
  sizeBytes: number;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler a imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
    img.src = src;
  });
}

function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name);
}

/**
 * Loads an image from the device gallery.
 * - Preserves animated GIFs untouched (no canvas rasterization).
 * - Resizes/compresses static images (JPG/JPEG/PNG/WEBP) for fast crisp storage.
 */
export async function processGalleryImage(
  file: File,
  kind: 'avatar' | 'banner'
): Promise<ProcessedImage> {
  const mime = file.type.toLowerCase();
  const extOk = /\.(jpe?g|png|webp|gif)$/i.test(file.name);

  if (!ACCEPTED_IMAGE_TYPES.includes(mime) && !extOk) {
    throw new Error('Formato não suportado');
  }

  if (isGifFile(file)) {
    if (file.size > MAX_GIF_BYTES) {
      throw new Error('GIF acima de 620 KB');
    }
    const dataUrl = await readAsDataUrl(file);
    return { dataUrl, isGif: true };
  }

  if (file.size > MAX_STATIC_BYTES) {
    throw new Error('Arquivo muito grande');
  }

  const rawUrl = await readAsDataUrl(file);
  const img = await loadImage(rawUrl);

  const maxW = kind === 'banner' ? 1200 : 420;
  const maxH = kind === 'banner' ? 520 : 420;

  let { width, height } = img;
  const ratio = Math.min(maxW / width, maxH / height, 1);
  width = Math.max(1, Math.round(width * ratio));
  height = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Falha ao processar imagem');
  }

  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', kind === 'banner' ? 0.78 : 0.84);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', kind === 'banner' ? 0.78 : 0.84);
  }

  return { dataUrl, isGif: false };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl) return 0;
  return dataUrl.length;
}

const ALLOWED_PROFILE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

/**
 * Processes profile/playlist cover images preserving valid animated GIFs (GIF87a/GIF89a)
 * and compressing JPG/PNG/WEBP via canvas to fit Firestore limits.
 */
export async function processProfileImage(
  file: File,
  kind: 'avatar' | 'banner'
): Promise<ProcessedImageResult> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_PROFILE_TYPES.has(mime)) {
    throw new Error('Formato inválido. Use JPG, PNG, WEBP ou GIF.');
  }

  const maxDataUrlLength = kind === 'avatar' ? 340000 : 440000;

  if (mime === 'image/gif') {
    if (file.size > Math.floor((maxDataUrlLength * 3) / 4)) {
      throw new Error(
        kind === 'avatar'
          ? 'GIF muito grande para capa (máx. ~245 KB).'
          : 'GIF muito grande para banner (máx. ~320 KB).'
      );
    }
    const headerBytes = new Uint8Array(await file.slice(0, 6).arrayBuffer());
    const signature = String.fromCharCode(...headerBytes);
    if (signature !== 'GIF87a' && signature !== 'GIF89a') {
      throw new Error('Arquivo GIF inválido.');
    }
    const rawDataUrl = await readAsDataUrl(file);
    if (!/^data:image\/gif;base64,R0lGOD/.test(rawDataUrl)) {
      throw new Error('Arquivo GIF inválido.');
    }
    if (rawDataUrl.length > maxDataUrlLength) {
      throw new Error('GIF excede o limite de armazenamento.');
    }
    return {
      dataUrl: rawDataUrl,
      isAnimatedGif: true,
      sizeBytes: estimateDataUrlBytes(rawDataUrl),
    };
  }

  const rawDataUrl = await readAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const targetMaxW = kind === 'avatar' ? 512 : 960;
  const targetMaxH = kind === 'avatar' ? 512 : 420;
  const qualitySteps = [0.84, 0.72, 0.6, 0.48, 0.36];
  const scaleSteps = [1, 0.85, 0.7, 0.55];

  const baseScale = Math.min(1, targetMaxW / img.width, targetMaxH / img.height);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Falha ao processar imagem.');
  }

  for (const s of scaleSteps) {
    const w = Math.max(64, Math.round(img.width * baseScale * s));
    const h = Math.max(64, Math.round(img.height * baseScale * s));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of qualitySteps) {
      let out = canvas.toDataURL('image/webp', q);
      if (!out.startsWith('data:image/webp')) {
        out = canvas.toDataURL('image/jpeg', q);
      }
      if (out.length <= maxDataUrlLength) {
        return {
          dataUrl: out,
          isAnimatedGif: false,
          sizeBytes: estimateDataUrlBytes(out),
        };
      }
    }
  }

  throw new Error('Não foi possível comprimir a imagem o suficiente.');
}
