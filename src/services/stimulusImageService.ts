import { isSafeHttpsUrl } from './figmaService';

export const MAX_STIMULUS_HTTPS_LENGTH = 2048;
export const MAX_STIMULUS_DATA_URL_LENGTH = 350_000;
const TARGET_COMPRESSED_DATA_URL_LENGTH = 320_000;
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024;

const ALLOWED_RASTER_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

// Strictly permits raster PNG/JPEG/WebP base64 data URLs only (explicitly blocks SVG/HTML/JS)
export const SAFE_RASTER_DATA_URL_REGEX =
  /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeRasterDataUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_STIMULUS_DATA_URL_LENGTH) {
    return false;
  }
  return SAFE_RASTER_DATA_URL_REGEX.test(trimmed);
}

export function isSafeStimulusImageUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (isSafeHttpsUrl(trimmed) && trimmed.length <= MAX_STIMULUS_HTTPS_LENGTH) {
    return true;
  }
  return isSafeRasterDataUrl(trimmed);
}

export function sanitizeStimulusImageUrlForCloud(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (isSafeHttpsUrl(trimmed) && trimmed.length <= MAX_STIMULUS_HTTPS_LENGTH) {
    return trimmed;
  }
  if (isSafeRasterDataUrl(trimmed)) {
    return trimmed;
  }
  return '';
}

export interface CompressedStimulusImage {
  dataUrl: string;
  width: number;
  height: number;
  approxKb: number;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this image file. Please try a PNG, JPG, or WebP screenshot.'));
    img.src = objectUrl;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const result = canvas.toDataURL(mimeType, quality);
  // Some browsers silently fall back to image/png if image/webp encoding is unsupported
  if (mimeType === 'image/webp' && !result.startsWith('data:image/webp;base64,')) {
    return canvas.toDataURL('image/jpeg', quality);
  }
  return result;
}

/**
 * Validates and compresses a locally uploaded PNG/JPG/WebP screenshot into a
 * compact raster Data URL (<= 320 KB base64) safe for Firestore persistence and
 * cross-device rendering in Study Insights, Study Preview, and Public Runner.
 */
export async function compressImageFileToStimulusDataUrl(
  file: File
): Promise<CompressedStimulusImage> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_RASTER_MIME_TYPES.has(mime)) {
    throw new Error('Please choose a PNG, JPG, or WebP screenshot image (SVG is not supported).');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('Image is larger than 20 MB. Please choose a smaller screenshot.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('Unable to determine image dimensions.');
    }

    const attempts: Array<{ maxSide: number; qualities: number[] }> = [
      { maxSide: 1280, qualities: [0.82, 0.72, 0.62, 0.5] },
      { maxSide: 960, qualities: [0.68, 0.56, 0.45] },
      { maxSide: 720, qualities: [0.55, 0.42] },
    ];

    let bestDataUrl = '';
    let bestWidth = naturalWidth;
    let bestHeight = naturalHeight;

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxSide / Math.max(naturalWidth, naturalHeight));
      const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
      const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Your browser could not prepare an image canvas for upload.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      for (const quality of attempt.qualities) {
        const candidate = encodeCanvas(canvas, 'image/webp', quality);
        bestDataUrl = candidate;
        bestWidth = targetWidth;
        bestHeight = targetHeight;
        if (
          candidate.length <= TARGET_COMPRESSED_DATA_URL_LENGTH &&
          isSafeRasterDataUrl(candidate)
        ) {
          return {
            dataUrl: candidate,
            width: targetWidth,
            height: targetHeight,
            approxKb: Math.max(1, Math.round((candidate.length * 3) / 4 / 1024)),
          };
        }
      }
    }

    if (isSafeRasterDataUrl(bestDataUrl)) {
      return {
        dataUrl: bestDataUrl,
        width: bestWidth,
        height: bestHeight,
        approxKb: Math.max(1, Math.round((bestDataUrl.length * 3) / 4 / 1024)),
      };
    }

    throw new Error(
      'This screenshot is still too large after compression. Please crop or resize it and try again.'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
