import { auth } from '../firebase';

export interface FigmaImportedFrame {
  nodeId: string;
  name: string;
  pageName: string;
  imageUrl: string;
}

export interface FigmaImportResponse {
  fileKey: string;
  fileName: string;
  thumbnailUrl?: string;
  normalizedUrl: string;
  frames: FigmaImportedFrame[];
}

export function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeFigmaUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'figma.com' || host === 'www.figma.com')
    );
  } catch {
    return false;
  }
}

export function buildFigmaEmbedUrl(raw?: string | null): string | null {
  if (!isSafeFigmaUrl(raw)) return null;
  return `https://www.figma.com/embed?embed_host=lyndaplus&url=${encodeURIComponent(raw!.trim())}`;
}

export async function importFigmaFrames(
  figmaUrl: string,
  figmaToken?: string
): Promise<FigmaImportResponse> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  const response = await fetch('/api/figma/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      ...(figmaToken?.trim() ? { 'X-Figma-Token': figmaToken.trim() } : {}),
    },
    body: JSON.stringify({ figmaUrl: figmaUrl.trim() }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<FigmaImportResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `Figma import failed (${response.status}).`);
  }

  return {
    fileKey: String(payload.fileKey || ''),
    fileName: String(payload.fileName || 'Figma Prototype'),
    thumbnailUrl: payload.thumbnailUrl,
    normalizedUrl: String(payload.normalizedUrl || figmaUrl.trim()),
    frames: Array.isArray(payload.frames) ? payload.frames : [],
  };
}
