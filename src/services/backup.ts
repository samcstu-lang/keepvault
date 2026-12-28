import JSZip from 'jszip';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  BackupManifest,
  DriveBackupFile,
  RestoreResult,
  SavedItem,
} from '../types';
import {
  getAllCollections,
  getAllItems,
  getItemById,
  upsertCollection,
  upsertItem,
  updatePreferences,
} from './db';
import { getFreshGoogleAccessToken } from './googleAuth';
import {
  getFilenameFromUri,
  readImageBase64,
  writeMediaBase64,
} from './media';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const BACKUP_FOLDER_NAME = 'KeepVault Backups';

function formatBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
  return `keepvault-backup-${stamp}.zip`;
}

/** Creates a self-contained ZIP file (data.json + all media/) inside cacheDirectory. */
export async function buildBackupZip(): Promise<{
  uri: string;
  filename: string;
  itemCount: number;
  mediaCount: number;
}> {
  const [items, collections] = await Promise.all([
    getAllItems(),
    getAllCollections(),
  ]);
  const zip = new JSZip();
  const mediaFolder = zip.folder('media');

  let mediaCount = 0;
  const manifestItems: BackupManifest['items'] = [];

  for (const item of items) {
    const mediaFiles: string[] = [];
    for (const uri of item.imageUris) {
      const base64 = await readImageBase64(uri);
      if (base64 && mediaFolder) {
        const filename = getFilenameFromUri(uri);
        mediaFolder.file(filename, base64, { base64: true });
        mediaFiles.push(filename);
        mediaCount += 1;
      }
    }
    const { imageUris: _unused, ...rest } = item;
    manifestItems.push({ ...rest, mediaFiles });
  }

  const manifest: BackupManifest = {
    app: 'keepvault',
    version: 1,
    exportedAt: new Date().toISOString(),
    itemCount: manifestItems.length,
    mediaCount,
    items: manifestItems,
    collections,
  };

  zip.file('data.json', JSON.stringify(manifest, null, 2));

  const zipBase64 = await zip.generateAsync({
    type: 'base64',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  const filename = formatBackupFilename();
  const uri = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, zipBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return { uri, filename, itemCount: manifestItems.length, mediaCount };
}

/** Restores items and screenshots from a local backup ZIP URI (smart merge by ID & updatedAt). */
export async function restoreFromBackupZipUri(zipUri: string): Promise<RestoreResult> {
  const base64 = await FileSystem.readAsStringAsync(zipUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const zip = await JSZip.loadAsync(base64, { base64: true });
  const dataFile = zip.file('data.json');
  if (!dataFile) {
    throw new Error('Invalid backup file: missing data.json inside the archive.');
  }

  const rawManifest = await dataFile.async('string');
  const manifest = JSON.parse(rawManifest) as BackupManifest;
  if (manifest.app !== 'keepvault' || !Array.isArray(manifest.items)) {
    throw new Error('This archive does not look like a KeepVault backup.');
  }

  let added = 0;
  let updated = 0;
  let mediaRestored = 0;

  for (const entry of manifest.items) {
    const existing = await getItemById(entry.id);
    const localUris: string[] = [];

    for (const mediaName of entry.mediaFiles ?? []) {
      const zippedMedia = zip.file(`media/${mediaName}`);
      if (!zippedMedia) continue;
      const mediaBase64 = await zippedMedia.async('base64');
      const writtenUri = await writeMediaBase64(mediaName, mediaBase64);
      localUris.push(writtenUri);
      mediaRestored += 1;
    }

    const summaryText = entry.summary ?? '';
    const mergedItem: SavedItem = {
      id: entry.id,
      url: entry.url,
      platform: entry.platform,
      title: entry.title,
      author: entry.author ?? null,
      caption: entry.caption ?? '',
      comments: entry.comments ?? '',
      summary: summaryText,
      keyPoints: Array.isArray(entry.keyPoints) ? entry.keyPoints : [],
      commentInsights: entry.commentInsights ?? null,
      extractedLinks: Array.isArray(entry.extractedLinks) ? entry.extractedLinks : [],
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      category: entry.category ?? 'Other',
      notes: entry.notes ?? '',
      imageUris: localUris.length > 0 ? localUris : existing?.imageUris ?? [],
      isFavorite: Boolean(entry.isFavorite),
      fetchStatus: entry.fetchStatus ?? 'ok',
      fetchNote: entry.fetchNote ?? null,
      summaryStatus: entry.summaryStatus ?? (summaryText.trim() ? 'done' : 'idle'),
      summaryError: entry.summaryError ?? null,
      createdAt: entry.createdAt ?? Date.now(),
      updatedAt: entry.updatedAt ?? Date.now(),
      summarizedAt: entry.summarizedAt ?? null,
      summarizedModel: entry.summarizedModel ?? null,
    };

    if (!existing) {
      await upsertItem(mergedItem);
      added += 1;
    } else if ((entry.updatedAt ?? 0) >= (existing.updatedAt ?? 0) || existing.imageUris.length === 0) {
      await upsertItem(mergedItem);
      updated += 1;
    }
  }

  if (Array.isArray(manifest.collections)) {
    for (const col of manifest.collections) {
      if (col?.id && col?.name) {
        await upsertCollection(col);
      }
    }
  }

  return {
    added,
    updated,
    mediaRestored,
    totalInBackup: manifest.items.length,
  };
}

/** Exports a ZIP backup via the Android share sheet ("Save to Drive", Files, etc.). */
export async function exportLocalBackupZip(): Promise<{
  itemCount: number;
  mediaCount: number;
  filename: string;
}> {
  const { uri, filename, itemCount, mediaCount } = await buildBackupZip();
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/zip',
    dialogTitle: 'Save KeepVault Backup',
    UTI: 'public.zip-archive',
  });
  await updatePreferences({ lastLocalBackupAt: Date.now() });
  return { itemCount, mediaCount, filename };
}

/** Opens the Android file picker to restore a KeepVault backup .zip archive. */
export async function pickAndRestoreLocalBackup(): Promise<RestoreResult | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'application/x-zip-compressed', '*/*'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.[0]?.uri) return null;
  return restoreFromBackupZipUri(picked.assets[0].uri);
}

// ---------------------------------------------------------------------------
// Google Drive API v3 Backup & Restore (uses native Google Play Services auth)
// ---------------------------------------------------------------------------

async function getOrCreateBackupFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(
    `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) {
    throw new Error(`Could not query Google Drive folders (${searchRes.status}).`);
  }
  const searchJson = await searchRes.json();
  if (searchJson.files?.[0]?.id) {
    return searchJson.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Could not create "${BACKUP_FOLDER_NAME}" folder on Google Drive.`);
  }
  const created = await createRes.json();
  return created.id;
}

/** Uploads a full ZIP snapshot (database + screenshots) to Google Drive. */
export async function uploadBackupToGoogleDrive(): Promise<{
  file: DriveBackupFile;
  itemCount: number;
  mediaCount: number;
}> {
  const accessToken = await getFreshGoogleAccessToken();
  const folderId = await getOrCreateBackupFolder(accessToken);
  const { uri, filename, itemCount, mediaCount } = await buildBackupZip();

  const initRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,createdTime,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/zip',
      },
      body: JSON.stringify({
        name: filename,
        mimeType: 'application/zip',
        parents: [folderId],
        description: `KeepVault backup (${itemCount} saves, ${mediaCount} screenshots)`,
      }),
    }
  );
  if (!initRes.ok) {
    throw new Error(`Could not start Google Drive upload (${initRes.status}).`);
  }

  const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return an upload URL.');
  }

  const uploadResult = await FileSystem.uploadAsync(uploadUrl, uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      'Content-Type': 'application/zip',
    },
  });

  if (uploadResult.status < 200 || uploadResult.status >= 300) {
    throw new Error(`Google Drive upload failed (${uploadResult.status}).`);
  }

  const meta = JSON.parse(uploadResult.body || '{}');
  await updatePreferences({
    lastDriveBackupAt: Date.now(),
    driveFolderId: folderId,
  });

  await FileSystem.deleteAsync(uri, { idempotent: true });

  return {
    file: {
      id: meta.id,
      name: meta.name || filename,
      createdTime: meta.createdTime || new Date().toISOString(),
      size: Number(meta.size || 0),
    },
    itemCount,
    mediaCount,
  };
}

/** Lists existing KeepVault backups stored in Google Drive. */
export async function listGoogleDriveBackups(): Promise<DriveBackupFile[]> {
  const accessToken = await getFreshGoogleAccessToken();
  const folderId = await getOrCreateBackupFolder(accessToken);
  const query = encodeURIComponent(
    `'${folderId}' in parents and mimeType='application/zip' and trashed=false`
  );
  const res = await fetch(
    `${DRIVE_API_BASE}/files?q=${query}&orderBy=createdTime desc&pageSize=20&fields=files(id,name,createdTime,size)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(`Could not list Google Drive backups (${res.status}).`);
  }
  const json = await res.json();
  return (json.files ?? []).map(
    (f: { id: string; name: string; createdTime: string; size?: string }) => ({
      id: f.id,
      name: f.name,
      createdTime: f.createdTime,
      size: Number(f.size || 0),
    })
  );
}

/** Downloads a backup ZIP from Google Drive and merges it into the local vault. */
export async function restoreFromGoogleDriveBackup(
  fileId: string,
  filename = 'restore.zip'
): Promise<RestoreResult> {
  const accessToken = await getFreshGoogleAccessToken();
  const dest = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}drive_${Date.now()}_${filename}`;
  const downloadRes = await FileSystem.downloadAsync(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    dest,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (downloadRes.status < 200 || downloadRes.status >= 300) {
    await FileSystem.deleteAsync(dest, { idempotent: true });
    throw new Error(`Failed to download backup from Google Drive (${downloadRes.status}).`);
  }
  try {
    return await restoreFromBackupZipUri(downloadRes.uri);
  } finally {
    await FileSystem.deleteAsync(dest, { idempotent: true });
  }
}
