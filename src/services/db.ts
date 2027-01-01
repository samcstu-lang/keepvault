import * as SQLite from 'expo-sqlite';
import {
  ALL_PLATFORMS,
  AppPreferences,
  Collection,
  FetchStatus,
  Platform,
  SaveCategory,
  SavedItem,
  SummaryStatus,
  VaultStats,
} from '../types';

const DB_NAME = 'keepvault.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

interface RawSavedRow {
  id: string;
  url: string;
  platform: string;
  title: string;
  author: string | null;
  caption: string;
  comments: string;
  summary: string;
  key_points_json: string;
  comment_insights: string | null;
  extracted_links_json: string;
  tags_json: string;
  category: string;
  notes: string;
  image_uris_json: string;
  is_favorite: number;
  fetch_status: string;
  fetch_note: string | null;
  summary_status?: string | null;
  summary_error?: string | null;
  created_at: number;
  updated_at: number;
  summarized_at: number | null;
  summarized_model: string | null;
}

interface RawCollectionRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  created_at: number;
  updated_at: number;
}

function safeParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function rowToItem(row: RawSavedRow): SavedItem {
  const summaryText = row.summary ?? '';
  const fallbackStatus: SummaryStatus = summaryText.trim() ? 'done' : 'idle';
  return {
    id: row.id,
    url: row.url,
    platform: (ALL_PLATFORMS.includes(row.platform as Platform)
      ? row.platform
      : 'web') as Platform,
    title: row.title,
    author: row.author,
    caption: row.caption ?? '',
    comments: row.comments ?? '',
    summary: summaryText,
    keyPoints: safeParseArray(row.key_points_json),
    commentInsights: row.comment_insights,
    extractedLinks: safeParseArray(row.extracted_links_json),
    tags: safeParseArray(row.tags_json),
    category: (row.category || 'Other') as SaveCategory,
    notes: row.notes ?? '',
    imageUris: safeParseArray(row.image_uris_json),
    isFavorite: Boolean(row.is_favorite),
    fetchStatus: (row.fetch_status || 'ok') as FetchStatus,
    fetchNote: row.fetch_note,
    summaryStatus: (row.summary_status as SummaryStatus) || fallbackStatus,
    summaryError: row.summary_error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    summarizedAt: row.summarized_at,
    summarizedModel: row.summarized_model,
  };
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS saves (
          id TEXT PRIMARY KEY NOT NULL,
          url TEXT NOT NULL,
          platform TEXT NOT NULL,
          title TEXT NOT NULL,
          author TEXT,
          caption TEXT NOT NULL DEFAULT '',
          comments TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          key_points_json TEXT NOT NULL DEFAULT '[]',
          comment_insights TEXT,
          extracted_links_json TEXT NOT NULL DEFAULT '[]',
          tags_json TEXT NOT NULL DEFAULT '[]',
          category TEXT NOT NULL DEFAULT 'Other',
          notes TEXT NOT NULL DEFAULT '',
          image_uris_json TEXT NOT NULL DEFAULT '[]',
          is_favorite INTEGER NOT NULL DEFAULT 0,
          fetch_status TEXT NOT NULL DEFAULT 'ok',
          fetch_note TEXT,
          summary_status TEXT NOT NULL DEFAULT 'idle',
          summary_error TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          summarized_at INTEGER,
          summarized_model TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_saves_created_at ON saves(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_saves_platform ON saves(platform);
        CREATE INDEX IF NOT EXISTS idx_saves_url ON saves(url);

        CREATE TABLE IF NOT EXISTS collections (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          icon TEXT NOT NULL DEFAULT 'folder',
          color TEXT NOT NULL DEFAULT '#7390FF',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS collection_items (
          collection_id TEXT NOT NULL,
          item_id TEXT NOT NULL,
          PRIMARY KEY (collection_id, item_id)
        );

        CREATE TABLE IF NOT EXISTS prefs (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);

      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(saves)');
      const colNames = new Set(cols.map((c) => c.name));
      if (!colNames.has('summary_status')) {
        await db.execAsync(
          `ALTER TABLE saves ADD COLUMN summary_status TEXT NOT NULL DEFAULT 'idle';`
        );
      }
      if (!colNames.has('summary_error')) {
        await db.execAsync(`ALTER TABLE saves ADD COLUMN summary_error TEXT;`);
      }

      return db;
    })();
  }
  return dbPromise;
}

export async function getAllItems(): Promise<SavedItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<RawSavedRow>(
    'SELECT * FROM saves ORDER BY created_at DESC'
  );
  return rows.map(rowToItem);
}

export async function getItemById(id: string): Promise<SavedItem | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<RawSavedRow>(
    'SELECT * FROM saves WHERE id = ?',
    [id]
  );
  return row ? rowToItem(row) : null;
}

export async function findItemByUrl(url: string): Promise<SavedItem | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<RawSavedRow>(
    'SELECT * FROM saves WHERE url = ? LIMIT 1',
    [url]
  );
  return row ? rowToItem(row) : null;
}

export async function getExistingCategories(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ category: string }>(
    `SELECT DISTINCT category FROM saves WHERE category IS NOT NULL AND TRIM(category) != '' ORDER BY category ASC`
  );
  return rows.map((r) => r.category.trim()).filter(Boolean);
}

export async function upsertItem(item: SavedItem): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO saves (
      id, url, platform, title, author, caption, comments, summary,
      key_points_json, comment_insights, extracted_links_json, tags_json,
      category, notes, image_uris_json, is_favorite, fetch_status, fetch_note,
      summary_status, summary_error,
      created_at, updated_at, summarized_at, summarized_model
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      url = excluded.url,
      platform = excluded.platform,
      title = excluded.title,
      author = excluded.author,
      caption = excluded.caption,
      comments = excluded.comments,
      summary = excluded.summary,
      key_points_json = excluded.key_points_json,
      comment_insights = excluded.comment_insights,
      extracted_links_json = excluded.extracted_links_json,
      tags_json = excluded.tags_json,
      category = excluded.category,
      notes = excluded.notes,
      image_uris_json = excluded.image_uris_json,
      is_favorite = excluded.is_favorite,
      fetch_status = excluded.fetch_status,
      fetch_note = excluded.fetch_note,
      summary_status = excluded.summary_status,
      summary_error = excluded.summary_error,
      updated_at = excluded.updated_at,
      summarized_at = excluded.summarized_at,
      summarized_model = excluded.summarized_model`,
    [
      item.id,
      item.url,
      item.platform,
      item.title,
      item.author,
      item.caption,
      item.comments,
      item.summary,
      JSON.stringify(item.keyPoints),
      item.commentInsights,
      JSON.stringify(item.extractedLinks),
      JSON.stringify(item.tags),
      item.category,
      item.notes,
      JSON.stringify(item.imageUris),
      item.isFavorite ? 1 : 0,
      item.fetchStatus,
      item.fetchNote,
      item.summaryStatus ?? (item.summary.trim() ? 'done' : 'idle'),
      item.summaryError ?? null,
      item.createdAt,
      item.updatedAt,
      item.summarizedAt,
      item.summarizedModel,
    ]
  );
}

export async function deleteItemRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM collection_items WHERE item_id = ?', [id]);
  await db.runAsync('DELETE FROM saves WHERE id = ?', [id]);
}

export async function setFavorite(id: string, isFavorite: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE saves SET is_favorite = ?, updated_at = ? WHERE id = ?',
    [isFavorite ? 1 : 0, Date.now(), id]
  );
}

// ---------------------------------------------------------------------------
// Collections / Folders CRUD
// ---------------------------------------------------------------------------

export async function getAllCollections(): Promise<Collection[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<RawCollectionRow>(
    'SELECT * FROM collections ORDER BY name ASC'
  );
  const links = await db.getAllAsync<{ collection_id: string; item_id: string }>(
    'SELECT collection_id, item_id FROM collection_items'
  );
  const map = new Map<string, string[]>();
  for (const link of links) {
    const arr = map.get(link.collection_id) ?? [];
    arr.push(link.item_id);
    map.set(link.collection_id, arr);
  }
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    itemIds: map.get(row.id) ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function upsertCollection(col: Collection): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO collections (id, name, icon, color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       icon = excluded.icon,
       color = excluded.color,
       updated_at = excluded.updated_at`,
    [col.id, col.name.trim(), col.icon, col.color, col.createdAt, col.updatedAt]
  );
  await db.runAsync('DELETE FROM collection_items WHERE collection_id = ?', [col.id]);
  for (const itemId of Array.from(new Set(col.itemIds))) {
    await db.runAsync(
      'INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)',
      [col.id, itemId]
    );
  }
}

export async function deleteCollectionRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM collection_items WHERE collection_id = ?', [id]);
  await db.runAsync('DELETE FROM collections WHERE id = ?', [id]);
}

export async function toggleItemInCollection(
  collectionId: string,
  itemId: string
): Promise<boolean> {
  const db = await getDb();
  const exists = await db.getFirstAsync<{ item_id: string }>(
    'SELECT item_id FROM collection_items WHERE collection_id = ? AND item_id = ?',
    [collectionId, itemId]
  );
  if (exists) {
    await db.runAsync(
      'DELETE FROM collection_items WHERE collection_id = ? AND item_id = ?',
      [collectionId, itemId]
    );
    return false;
  }
  await db.runAsync(
    'INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)',
    [collectionId, itemId]
  );
  return true;
}

/** Bulk-adds multiple items to a collection without duplicating existing links. */
export async function addItemsToCollection(
  collectionId: string,
  itemIds: string[]
): Promise<number> {
  const db = await getDb();
  const uniqueIds = Array.from(new Set(itemIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const existingRows = await db.getAllAsync<{ item_id: string }>(
    'SELECT item_id FROM collection_items WHERE collection_id = ?',
    [collectionId]
  );
  const existingSet = new Set(existingRows.map((r) => r.item_id));
  let added = 0;

  for (const id of uniqueIds) {
    if (!existingSet.has(id)) {
      await db.runAsync(
        'INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)',
        [collectionId, id]
      );
      added += 1;
    }
  }
  await db.runAsync(
    'UPDATE collections SET updated_at = ? WHERE id = ?',
    [Date.now(), collectionId]
  );
  return added;
}

export async function getVaultStats(): Promise<VaultStats> {
  const items = await getAllItems();
  const byPlatform: Record<Platform, number> = {
    instagram: 0,
    threads: 0,
    facebook: 0,
    youtube: 0,
    github: 0,
    web: 0,
  };
  let favorites = 0;
  let summarized = 0;
  let totalImages = 0;

  for (const item of items) {
    byPlatform[item.platform] = (byPlatform[item.platform] ?? 0) + 1;
    if (item.isFavorite) favorites += 1;
    if (item.summary.trim().length > 0) summarized += 1;
    totalImages += item.imageUris.length;
  }

  return {
    totalItems: items.length,
    favorites,
    summarized,
    totalImages,
    byPlatform,
  };
}

export const DEFAULT_PREFS: AppPreferences = {
  autoSummarize: true,
  geminiModel: 'gemini-3.5-flash-lite',
  viewMode: 'list',
  accentId: 'indigo',
  remindersEnabled: false,
  reminderFrequency: 'weekly',
  lastLocalBackupAt: null,
};

export async function getPreferences(): Promise<AppPreferences> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM prefs'
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const raw = map.get('app_preferences');
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function updatePreferences(
  patch: Partial<AppPreferences>
): Promise<AppPreferences> {
  const current = await getPreferences();
  const next: AppPreferences = { ...current, ...patch };
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO prefs (key, value) VALUES ('app_preferences', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [JSON.stringify(next)]
  );
  return next;
}
