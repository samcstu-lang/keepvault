import JSZip from 'jszip';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { BackupManifest, RestoreResult, SavedItem } from '../types';
import {
  getAllCollections,
  getAllItems,
  getItemById,
  upsertCollection,
  upsertItem,
  updatePreferences,
} from './db';
import {
  getFilenameFromUri,
  readImageBase64,
  writeMediaBase64,
} from './media';

function formatBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
  return `keepvault-backup-${stamp}.zip`;
}

/** Creates a self-contained ZIP file (data.json + collections + all media/) inside cacheDirectory. */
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

/** Restores items, collections, and screenshots from a local backup ZIP URI (smart merge by ID & updatedAt). */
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
    } else if (
      (entry.updatedAt ?? 0) >= (existing.updatedAt ?? 0) ||
      existing.imageUris.length === 0
    ) {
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
