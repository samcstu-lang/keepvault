export type Platform =
  | 'instagram'
  | 'threads'
  | 'facebook'
  | 'youtube'
  | 'github'
  | 'web';

/** Dynamic category label — AI picks from existing categories or creates a new crisp one. */
export type SaveCategory = string;

export const DEFAULT_CATEGORIES: string[] = [
  'Tool / Website',
  'GitHub Repo',
  'Tutorial / Trick',
  'Resource / List',
  'Idea / Inspiration',
  'Video / Talk',
  'Other',
];

export const ALL_PLATFORMS: Platform[] = [
  'instagram',
  'threads',
  'facebook',
  'youtube',
  'github',
  'web',
];

export type FetchStatus = 'ok' | 'partial' | 'needs_manual' | 'error';

export type SummaryStatus =
  | 'idle'
  | 'queued'
  | 'fetching'
  | 'summarizing'
  | 'done'
  | 'error';

export type GeminiModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite'
  | 'gemini-helium';

export type AccentId =
  | 'indigo'
  | 'emerald'
  | 'rose'
  | 'cyan'
  | 'amber'
  | 'violet';

export type ReminderFrequency = 'daily' | 'every3days' | 'weekly';

export interface SavedItem {
  id: string;
  url: string;
  platform: Platform;
  title: string;
  author: string | null;
  caption: string;
  comments: string;
  summary: string;
  keyPoints: string[];
  commentInsights: string | null;
  extractedLinks: string[];
  tags: string[];
  category: SaveCategory;
  notes: string;
  /** Local file URIs stored permanently inside documentDirectory/keepvault_media */
  imageUris: string[];
  isFavorite: boolean;
  fetchStatus: FetchStatus;
  fetchNote: string | null;
  summaryStatus: SummaryStatus;
  summaryError: string | null;
  createdAt: number;
  updatedAt: number;
  summarizedAt: number | null;
  summarizedModel: string | null;
}

export interface Collection {
  id: string;
  name: string;
  icon: string;
  color: string;
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface AskAiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sourceIds?: string[];
  createdAt: number;
}

export interface SaveInput {
  url: string;
  sharedText?: string;
  sharedImageUris?: string[];
  captionOverride?: string;
  commentsOverride?: string;
  notes?: string;
  titleOverride?: string;
}

export interface FetchedPostData {
  url: string;
  platform: Platform;
  title: string;
  author: string | null;
  caption: string;
  comments: string;
  remoteImageUrls: string[];
  fetchStatus: FetchStatus;
  fetchNote: string | null;
  suggestedTags: string[];
  suggestedCategory: SaveCategory;
}

export interface AiSummaryResult {
  title: string;
  summary: string;
  keyPoints: string[];
  commentInsights: string | null;
  extractedLinks: string[];
  tags: string[];
  category: SaveCategory;
}

export interface VaultStats {
  totalItems: number;
  favorites: number;
  summarized: number;
  totalImages: number;
  byPlatform: Record<Platform, number>;
}

export type ViewMode = 'list' | 'grid';

export interface AppPreferences {
  autoSummarize: boolean;
  geminiModel: GeminiModelId;
  viewMode: ViewMode;
  accentId: AccentId;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  lastDriveBackupAt: number | null;
  lastLocalBackupAt: number | null;
  driveFolderId: string | null;
  driveAccountEmail: string | null;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size: number;
}

export interface BackupManifest {
  app: 'keepvault';
  version: 1;
  exportedAt: string;
  itemCount: number;
  mediaCount: number;
  items: Array<
    Omit<SavedItem, 'imageUris'> & {
      mediaFiles: string[];
    }
  >;
  collections?: Collection[];
}

export interface RestoreResult {
  added: number;
  updated: number;
  mediaRestored: number;
  totalInBackup: number;
}

export interface QueueSnapshot {
  pendingCount: number;
  activeCount: number;
  activeItemTitle: string | null;
  activeStage: 'fetching' | 'summarizing' | 'retrying' | null;
  totalInBatch: number;
  completedInBatch: number;
  retryingCount: number;
}
