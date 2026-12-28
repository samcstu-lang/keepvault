import * as FileSystem from 'expo-file-system/legacy';

export const MEDIA_DIR = `${FileSystem.documentDirectory ?? ''}keepvault_media/`;

export async function ensureMediaDir(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const info = await FileSystem.getInfoAsync(MEDIA_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(MEDIA_DIR, { intermediates: true });
  }
}

function guessExtension(uriOrUrl: string): string {
  const cleaned = uriOrUrl.split('?')[0].toLowerCase();
  if (cleaned.endsWith('.png')) return 'png';
  if (cleaned.endsWith('.webp')) return 'webp';
  if (cleaned.endsWith('.gif')) return 'gif';
  return 'jpg';
}

export function getMimeTypeFromUri(uri: string): string {
  const ext = guessExtension(uri);
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

export function getFilenameFromUri(uri: string): string {
  const parts = uri.split('/');
  return parts[parts.length - 1] || `img_${Date.now()}.jpg`;
}

/** Downloads a remote image URL into permanent local storage. */
export async function downloadImageToVault(
  remoteUrl: string,
  itemId: string,
  index: number
): Promise<string | null> {
  try {
    await ensureMediaDir();
    const ext = guessExtension(remoteUrl);
    const filename = `${itemId}_${Date.now()}_${index}.${ext}`;
    const dest = `${MEDIA_DIR}${filename}`;
    const res = await FileSystem.downloadAsync(remoteUrl, dest, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      },
    });
    if (res.status >= 200 && res.status < 300) {
      const info = await FileSystem.getInfoAsync(res.uri);
      if (info.exists && (info as { size?: number }).size && (info as { size?: number }).size! > 512) {
        return res.uri;
      }
    }
    await FileSystem.deleteAsync(dest, { idempotent: true });
    return null;
  } catch {
    return null;
  }
}

/** Copies a local screenshot/shared image into permanent local storage. */
export async function copyLocalImageToVault(
  sourceUri: string,
  itemId: string,
  index: number
): Promise<string | null> {
  try {
    await ensureMediaDir();
    const ext = guessExtension(sourceUri);
    const filename = `${itemId}_${Date.now()}_${index}.${ext}`;
    const dest = `${MEDIA_DIR}${filename}`;
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    const info = await FileSystem.getInfoAsync(dest);
    return info.exists ? dest : null;
  } catch {
    return null;
  }
}

/** Writes base64 image data (e.g., from a restored backup) into the vault media dir. */
export async function writeMediaBase64(filename: string, base64: string): Promise<string> {
  await ensureMediaDir();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dest = `${MEDIA_DIR}${safeName}`;
  await FileSystem.writeAsStringAsync(dest, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return dest;
}

export async function readImageBase64(uri: string): Promise<string | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return null;
  }
}

export async function deleteLocalImages(uris: string[]): Promise<void> {
  for (const uri of uris) {
    try {
      if (uri.startsWith(MEDIA_DIR)) {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      }
    } catch {
      // Ignore individual cleanup errors
    }
  }
}

export async function getMediaStorageBytes(): Promise<number> {
  try {
    await ensureMediaDir();
    const names = await FileSystem.readDirectoryAsync(MEDIA_DIR);
    let total = 0;
    for (const name of names) {
      const info = await FileSystem.getInfoAsync(`${MEDIA_DIR}${name}`);
      if (info.exists && typeof (info as { size?: number }).size === 'number') {
        total += (info as { size?: number }).size!;
      }
    }
    return total;
  } catch {
    return 0;
  }
}
