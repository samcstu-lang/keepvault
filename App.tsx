import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { AddItemModal } from './src/components/AddItemModal';
import { CategoryPickerModal } from './src/components/CategoryPickerModal';
import { CollectionPickerModal } from './src/components/CollectionPickerModal';
import { QuickActionsModal } from './src/components/QuickActionsModal';
import { AccentProvider, useAccent } from './src/context/AccentContext';
import { useKeyboardHeight } from './src/hooks/useKeyboardHeight';
import { AskAiScreen } from './src/screens/AskAiScreen';
import { CollectionsScreen } from './src/screens/CollectionsScreen';
import { DetailScreen } from './src/screens/DetailScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import {
  DEFAULT_PREFS,
  addItemsToCollection,
  deleteCollectionRecord,
  deleteItemRecord,
  getAllCollections,
  getAllItems,
  getPreferences,
  getVaultStats,
  setFavorite,
  toggleItemInCollection,
  updatePreferences,
  upsertCollection,
  upsertItem,
} from './src/services/db';
import { deleteLocalImages, ensureMediaDir, getMediaStorageBytes } from './src/services/media';
import {
  enqueueResummarize,
  enqueueSaves,
  subscribeSaveQueue,
} from './src/services/saveQueue';
import { getGeminiApiKey } from './src/services/settings';
import { COLORS, RADIUS, SPACING } from './src/theme';
import {
  AppPreferences,
  AskAiMessage,
  Collection,
  QueueSnapshot,
  SavedItem,
  VaultStats,
  ViewMode,
} from './src/types';
import { generateId } from './src/utils/url';

type TabKey = 'vault' | 'collections' | 'ask' | 'settings';

const EMPTY_STATS: VaultStats = {
  totalItems: 0,
  favorites: 0,
  summarized: 0,
  totalImages: 0,
  byPlatform: {
    instagram: 0,
    threads: 0,
    facebook: 0,
    youtube: 0,
    github: 0,
    web: 0,
  },
};

const EMPTY_QUEUE: QueueSnapshot = {
  pendingCount: 0,
  activeCount: 0,
  activeItemTitle: null,
  activeStage: null,
  totalInBatch: 0,
  completedInBatch: 0,
  retryingCount: 0,
};

function KeepVaultShell({
  prefs,
  setPrefs,
}: {
  prefs: AppPreferences;
  setPrefs: React.Dispatch<React.SetStateAction<AppPreferences>>;
}) {
  const accent = useAccent();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  const [tab, setTab] = useState<TabKey>('vault');
  const [items, setItems] = useState<SavedItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [stats, setStats] = useState<VaultStats>(EMPTY_STATS);
  const [storageBytes, setStorageBytes] = useState(0);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);

  // Real navigation back-stack for Detail screens + active browsable deck for left/right swipe
  const [detailStack, setDetailStack] = useState<string[]>([]);
  const [detailDeckIds, setDetailDeckIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [queueSnapshot, setQueueSnapshot] = useState<QueueSnapshot>(EMPTY_QUEUE);

  // Persisted Ask Vault conversation so opening a match & pressing Back keeps all results!
  const [askMessages, setAskMessages] = useState<AskAiMessage[]>([]);
  const [askInput, setAskInput] = useState('');

  // Modals
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [draftUrl, setDraftUrl] = useState<string | undefined>(undefined);
  const [draftText, setDraftText] = useState<string | undefined>(undefined);
  const [draftImages, setDraftImages] = useState<string[] | undefined>(undefined);
  const [quickActionItem, setQuickActionItem] = useState<SavedItem | null>(null);
  const [categoryTarget, setCategoryTarget] = useState<SavedItem | null>(null);
  const [collectionTargetIds, setCollectionTargetIds] = useState<string[]>([]);
  const [collectionSuggestedName, setCollectionSuggestedName] = useState<string | undefined>(undefined);

  const [toast, setToast] = useState<string | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (message: string) => {
      setToast(message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastAnim.stopAnimation();
      Animated.timing(toastAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastAnim, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setToast(null);
        });
      }, 2400);
    },
    [toastAnim]
  );

  const reloadAll = useCallback(async () => {
    await ensureMediaDir();
    const [allItems, allCols, nextStats, nextBytes, nextPrefs, key] =
      await Promise.all([
        getAllItems(),
        getAllCollections(),
        getVaultStats(),
        getMediaStorageBytes(),
        getPreferences(),
        getGeminiApiKey(),
      ]);
    setItems(allItems);
    setCollections(allCols);
    setStats(nextStats);
    setStorageBytes(nextBytes);
    setPrefs(nextPrefs);
    setHasGeminiKey(Boolean(key));
  }, [setPrefs]);

  useEffect(() => {
    (async () => {
      try {
        await reloadAll();
      } finally {
        setLoading(false);
      }
    })();
  }, [reloadAll]);

  // Open saved item when user taps a Digest Reminder notification
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const itemId = response.notification.request.content.data?.itemId;
      if (typeof itemId === 'string' && itemId) {
        setDetailStack([itemId]);
      }
    });
    return () => sub.remove();
  }, []);

  // Subscribe to background save & summarize queue
  useEffect(() => {
    const unsubscribe = subscribeSaveQueue((snap, changedItem) => {
      setQueueSnapshot(snap);
      if (changedItem) {
        setItems((prev) => {
          const exists = prev.some((i) => i.id === changedItem.id);
          if (!exists) return [changedItem, ...prev];
          return prev.map((i) => (i.id === changedItem.id ? changedItem : i));
        });
        void getVaultStats().then(setStats);
        void getMediaStorageBytes().then(setStorageBytes);
      }
    });
    return () => {
      unsubscribe();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // Android Hardware Back Button: step back inside the app instead of closing immediately!
  useEffect(() => {
    const onBackPress = () => {
      if (quickActionItem) {
        setQuickActionItem(null);
        return true;
      }
      if (categoryTarget) {
        setCategoryTarget(null);
        return true;
      }
      if (collectionTargetIds.length > 0) {
        setCollectionTargetIds([]);
        setCollectionSuggestedName(undefined);
        return true;
      }
      if (addModalVisible) {
        setAddModalVisible(false);
        return true;
      }
      if (detailStack.length > 0) {
        setDetailStack((prev) => prev.slice(0, -1));
        return true;
      }
      if (tab === 'collections' && activeCollectionId) {
        setActiveCollectionId(null);
        return true;
      }
      if (tab !== 'vault') {
        setTab('vault');
        return true;
      }
      // On root Vault screen with no modals open -> let Android exit to home screen
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [
    quickActionItem,
    categoryTarget,
    collectionTargetIds,
    addModalVisible,
    detailStack,
    tab,
    activeCollectionId,
  ]);

  // Share Sheet intake (non-blocking multi-link queue!)
  useEffect(() => {
    if (!hasShareIntent || !shareIntent) return;

    const incomingUrl = shareIntent.webUrl || undefined;
    const incomingText = shareIntent.text || undefined;
    const incomingImages = (shareIntent.files ?? [])
      .filter((f) => f.mimeType?.startsWith('image/') && f.path)
      .map((f) => f.path);

    if (!incomingUrl && !incomingText && incomingImages.length === 0) {
      resetShareIntent();
      return;
    }

    resetShareIntent();

    if (incomingUrl || (incomingText && /https?:\/\//i.test(incomingText))) {
      (async () => {
        try {
          const { queuedItems, duplicates } = await enqueueSaves({
            rawUrls: incomingUrl ? [incomingUrl] : [],
            sharedText: incomingText,
            sharedImageUris: incomingImages,
          });
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          if (queuedItems.length > 0) {
            showToast(
              queuedItems.length === 1
                ? 'Saved & queued for AI summary!'
                : `Queued ${queuedItems.length} links in background!`
            );
          } else if (duplicates.length > 0) {
            showToast('Already saved — opened existing post');
            setDetailStack([duplicates[0].id]);
          }
        } catch (err) {
          Alert.alert(
            'Could not save shared link',
            err instanceof Error ? err.message : 'Please try pasting manually.'
          );
        }
      })();
    } else {
      setDraftUrl(undefined);
      setDraftText(incomingText);
      setDraftImages(incomingImages);
      setAddModalVisible(true);
    }
  }, [hasShareIntent, shareIntent, resetShareIntent, showToast]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.category?.trim()) set.add(item.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await reloadAll();
    } finally {
      setRefreshing(false);
    }
  };

  const handleChangeViewMode = async (mode: ViewMode) => {
    await Haptics.selectionAsync();
    setPrefs((prev) => ({ ...prev, viewMode: mode }));
    const next = await updatePreferences({ viewMode: mode });
    setPrefs(next);
  };

  const handleToggleFavorite = async (item: SavedItem) => {
    await Haptics.selectionAsync();
    const nextFav = !item.isFavorite;
    setItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, isFavorite: nextFav } : x))
    );
    await setFavorite(item.id, nextFav);
    setStats(await getVaultStats());
    showToast(nextFav ? 'Added to Starred' : 'Removed from Starred');
  };

  const handleUpdateItem = async (next: SavedItem) => {
    await upsertItem(next);
    await reloadAll();
  };

  const handleDeleteItem = async (item: SavedItem) => {
    await deleteLocalImages(item.imageUris);
    await deleteItemRecord(item.id);
    setDetailStack((prev) => prev.filter((id) => id !== item.id));
    await reloadAll();
    showToast('Post deleted');
  };

  const confirmDeleteItem = (item: SavedItem) => {
    Alert.alert('Delete saved post?', 'Removes this post and its screenshots locally.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void handleDeleteItem(item),
      },
    ]);
  };

  const handleCreateCollection = async (
    name: string,
    colorOrItemIds?: string | string[],
    maybeItemIds?: string[]
  ) => {
    const color =
      typeof colorOrItemIds === 'string' && colorOrItemIds.startsWith('#')
        ? colorOrItemIds
        : accent.color;
    const itemIdsToAdd = Array.isArray(colorOrItemIds)
      ? colorOrItemIds
      : maybeItemIds ?? [];
    const now = Date.now();
    const col: Collection = {
      id: generateId(),
      name,
      icon: 'folder',
      color,
      itemIds: Array.from(new Set(itemIdsToAdd)),
      createdAt: now,
      updatedAt: now,
    };
    await upsertCollection(col);
    setCollections(await getAllCollections());
    showToast(
      col.itemIds.length > 0
        ? `Created "${name}" with ${col.itemIds.length} ${col.itemIds.length === 1 ? 'item' : 'items'}`
        : `Created folder "${name}"`
    );
  };

  const handleUpdateCollection = async (id: string, name: string, color: string) => {
    const existing = collections.find((c) => c.id === id);
    if (!existing) return;
    await upsertCollection({
      ...existing,
      name,
      color,
      updatedAt: Date.now(),
    });
    setCollections(await getAllCollections());
    showToast(`Renamed to "${name}"`);
  };

  const handleToggleItemCollection = async (collectionId: string, itemId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    const added = await toggleItemInCollection(collectionId, itemId);
    setCollections(await getAllCollections());
    const colLabel = col ? `"${col.name}"` : 'collection';
    showToast(added ? `Added to ${colLabel}` : `Removed from ${colLabel}`);
  };

  const handleBulkAddToCollection = async (
    collectionId: string,
    itemIds: string[]
  ): Promise<{ added: number; kept: number }> => {
    const col = collections.find((c) => c.id === collectionId);
    const uniqueIds = Array.from(new Set(itemIds));
    const added = await addItemsToCollection(collectionId, uniqueIds);
    const kept = Math.max(0, uniqueIds.length - added);
    setCollections(await getAllCollections());
    const colLabel = col ? `"${col.name}"` : 'folder';
    if (added > 0 && kept > 0) {
      showToast(`Synced ${colLabel}: +${added} new (${kept} already kept)`);
    } else if (added > 0) {
      showToast(`Added ${added} ${added === 1 ? 'item' : 'items'} to ${colLabel}`);
    } else {
      showToast(`${colLabel} is already up to date (${kept} kept)`);
    }
    return { added, kept };
  };

  const handleDeleteCollection = async (id: string) => {
    const col = collections.find((c) => c.id === id);
    await deleteCollectionRecord(id);
    setCollections(await getAllCollections());
    showToast(col ? `Deleted folder "${col.name}"` : 'Folder deleted');
  };

  const handleEnqueueFromModal = async (payload: {
    rawUrls: string[];
    sharedText?: string;
    sharedImageUris: string[];
    captionOverride?: string;
    commentsOverride?: string;
    notes?: string;
  }) => {
    const { queuedItems, duplicates } = await enqueueSaves(payload);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (queuedItems.length > 0) {
      showToast(
        queuedItems.length === 1
          ? 'Saved & queued for AI summary!'
          : `Queued ${queuedItems.length} links — summarizing in background!`
      );
    } else if (duplicates.length > 0) {
      showToast('Already saved — opened existing post');
      setDetailStack([duplicates[0].id]);
    }
  };

  const openManualAdd = () => {
    setDraftUrl(undefined);
    setDraftText(undefined);
    setDraftImages(undefined);
    setAddModalVisible(true);
  };

  const currentDetailId = detailStack[detailStack.length - 1] ?? null;
  const selectedItem = currentDetailId
    ? items.find((i) => i.id === currentDetailId) ?? null
    : null;

  const activeDeckIds = useMemo(() => {
    const valid = detailDeckIds.filter((id) => items.some((i) => i.id === id));
    if (valid.length > 0 && currentDetailId && valid.includes(currentDetailId)) {
      return valid;
    }
    return items.map((i) => i.id);
  }, [detailDeckIds, items, currentDetailId]);

  const deckIndex = currentDetailId ? activeDeckIds.indexOf(currentDetailId) : -1;

  const openItemWithDeck = useCallback(
    (item: SavedItem, deck?: SavedItem[]) => {
      const ids = deck ? deck.map((d) => d.id) : items.map((i) => i.id);
      setDetailDeckIds(ids);
      setDetailStack([item.id]);
    },
    [items]
  );

  const navigateDeckByOffset = useCallback(
    (offset: -1 | 1) => {
      if (deckIndex < 0) return;
      const targetId = activeDeckIds[deckIndex + offset];
      if (!targetId) return;
      // Replace current top of stack so pressing Back still returns to Vault/Folder cleanly
      setDetailStack((prev) =>
        prev.length > 0 ? [...prev.slice(0, -1), targetId] : [targetId]
      );
    },
    [activeDeckIds, deckIndex]
  );

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={accent.color} />
        <Text style={styles.loaderText}>Opening KeepVault...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {selectedItem ? (
        <DetailScreen
          item={selectedItem}
          allItems={items}
          collections={collections}
          availableCategories={availableCategories}
          geminiModel={prefs.geminiModel}
          deckIndex={deckIndex}
          deckLength={activeDeckIds.length}
          onNavigatePrev={() => navigateDeckByOffset(-1)}
          onNavigateNext={() => navigateDeckByOffset(1)}
          onBack={() => setDetailStack((prev) => prev.slice(0, -1))}
          onOpenRelated={(rel) => setDetailStack((prev) => [...prev, rel.id])}
          onOpenCollectionPicker={(it) => {
            setCollectionSuggestedName(undefined);
            setCollectionTargetIds([it.id]);
          }}
          onUpdate={handleUpdateItem}
          onDelete={handleDeleteItem}
          onNotify={showToast}
        />
      ) : (
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <View style={styles.content}>
            {tab === 'vault' ? (
              <VaultScreen
                items={items}
                queueSnapshot={queueSnapshot}
                viewMode={prefs.viewMode ?? 'list'}
                onChangeViewMode={handleChangeViewMode}
                refreshing={refreshing}
                hasGeminiKey={hasGeminiKey}
                onRefresh={handleRefresh}
                onOpenItem={(item) => openItemWithDeck(item)}
                onLongPressItem={(item) => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setQuickActionItem(item);
                }}
                onToggleFavorite={handleToggleFavorite}
                onOpenAdd={openManualAdd}
                onOpenSettings={() => setTab('settings')}
              />
            ) : tab === 'collections' ? (
              <CollectionsScreen
                collections={collections}
                items={items}
                viewMode={prefs.viewMode ?? 'list'}
                activeCollectionId={activeCollectionId}
                onSelectCollection={setActiveCollectionId}
                onCreateCollection={(name, color) => handleCreateCollection(name, color)}
                onUpdateCollection={handleUpdateCollection}
                onDeleteCollection={handleDeleteCollection}
                onOpenItem={(item) => {
                  const col = activeCollectionId
                    ? collections.find((c) => c.id === activeCollectionId)
                    : null;
                  const deck = col
                    ? col.itemIds
                        .map((id) => items.find((i) => i.id === id))
                        .filter((x): x is SavedItem => Boolean(x))
                        .sort((a, b) => b.createdAt - a.createdAt)
                    : items;
                  openItemWithDeck(item, deck);
                }}
                onLongPressItem={(item) => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setQuickActionItem(item);
                }}
                onToggleFavorite={handleToggleFavorite}
                onRemoveFromCollection={handleToggleItemCollection}
              />
            ) : tab === 'ask' ? (
              <AskAiScreen
                items={items}
                messages={askMessages}
                onMessagesChange={setAskMessages}
                input={askInput}
                onInputChange={setAskInput}
                geminiModel={prefs.geminiModel}
                hasGeminiKey={hasGeminiKey}
                onOpenItem={(item, deck) => openItemWithDeck(item, deck)}
                onSaveResultsToFolder={(ids, suggestedName) => {
                  setCollectionSuggestedName(suggestedName);
                  setCollectionTargetIds(ids);
                }}
                onOpenSettings={() => setTab('settings')}
                onNotify={showToast}
              />
            ) : (
              <SettingsScreen
                stats={stats}
                storageBytes={storageBytes}
                prefs={prefs}
                onPrefsChange={setPrefs}
                onKeysChanged={async () => {
                  setHasGeminiKey(Boolean(await getGeminiApiKey()));
                }}
                onDataRestored={reloadAll}
              />
            )}
          </View>

          {/* 4-Tab AMOLED Bottom Bar (hidden while keyboard is open for extra typing room) */}
          {keyboardHeight === 0 && (
          <View style={styles.tabBar}>
            <TabButton
              label="Vault"
              icon={tab === 'vault' ? 'bookmarks' : 'bookmarks-outline'}
              active={tab === 'vault'}
              color={accent.color}
              onPress={() => setTab('vault')}
            />
            <TabButton
              label="Folders"
              icon={tab === 'collections' ? 'albums' : 'albums-outline'}
              active={tab === 'collections'}
              color={accent.color}
              onPress={() => setTab('collections')}
            />
            <TabButton
              label="Ask AI"
              icon={tab === 'ask' ? 'sparkles' : 'sparkles-outline'}
              active={tab === 'ask'}
              color={accent.color}
              onPress={() => setTab('ask')}
            />
            <TabButton
              label="Backup"
              icon={tab === 'settings' ? 'settings' : 'settings-outline'}
              active={tab === 'settings'}
              color={accent.color}
              onPress={() => setTab('settings')}
            />
          </View>
          )}
        </SafeAreaView>
      )}

      {/* Shared Modals */}
      <AddItemModal
        visible={addModalVisible}
        initialUrl={draftUrl}
        initialSharedText={draftText}
        initialImageUris={draftImages}
        onClose={() => setAddModalVisible(false)}
        onEnqueue={handleEnqueueFromModal}
      />

      <QuickActionsModal
        item={quickActionItem}
        onClose={() => setQuickActionItem(null)}
        onToggleFavorite={(it) => void handleToggleFavorite(it)}
        onResummarize={(it) => {
          void enqueueResummarize(it.id);
          showToast('Re-queued for AI summary');
        }}
        onOpenCategoryPicker={(it) => setCategoryTarget(it)}
        onOpenCollectionPicker={(it) => {
          setCollectionSuggestedName(undefined);
          setCollectionTargetIds([it.id]);
        }}
        onDelete={confirmDeleteItem}
      />

      <CategoryPickerModal
        visible={Boolean(categoryTarget)}
        currentCategory={categoryTarget?.category ?? 'Other'}
        availableCategories={availableCategories}
        onClose={() => setCategoryTarget(null)}
        onSelect={async (cat) => {
          if (!categoryTarget) return;
          await handleUpdateItem({
            ...categoryTarget,
            category: cat,
            updatedAt: Date.now(),
          });
          showToast(`Moved to ${cat}`);
        }}
      />

      <CollectionPickerModal
        visible={collectionTargetIds.length > 0}
        itemIds={collectionTargetIds}
        suggestedName={collectionSuggestedName}
        collections={collections}
        onClose={() => {
          setCollectionTargetIds([]);
          setCollectionSuggestedName(undefined);
        }}
        onToggleItem={handleToggleItemCollection}
        onBulkAddItems={handleBulkAddToCollection}
        onCreateCollection={(name, addItemIds) =>
          handleCreateCollection(name, accent.color, addItemIds)
        }
      />

      {/* Global Floating Top In-App Toast (always above keyboard & visible on every screen!) */}
      {toast && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.floatingToastWrap,
            {
              top: Math.max(insets.top, 12) + 8,
              opacity: toastAnim,
              transform: [
                {
                  translateY: toastAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-20, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.floatingToast,
              {
                backgroundColor: accent.tintBg,
                borderColor: accent.border,
              },
            ]}
          >
            <Ionicons name="checkmark-circle" size={17} color={accent.color} />
            <Text style={styles.statusToastText} numberOfLines={2}>
              {toast}
            </Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function TabButton({
  label,
  icon,
  active,
  color,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.tabBtn} onPress={onPress}>
      <Ionicons name={icon} size={21} color={active ? color : COLORS.textMuted} />
      <Text style={[styles.tabLabel, active && { color, fontWeight: '700' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function App() {
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);

  return (
    <SafeAreaProvider>
      <AccentProvider accentId={prefs.accentId ?? 'indigo'}>
        <ShareIntentProvider options={{ resetOnBackground: true }}>
          <StatusBar style="light" />
          <KeepVaultShell prefs={prefs} setPrefs={setPrefs} />
        </ShareIntentProvider>
      </AccentProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    flex: 1,
  },
  loader: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loaderText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  floatingToastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 999,
  },
  floatingToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingVertical: 11,
    paddingHorizontal: 18,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  statusToastText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 8,
    paddingHorizontal: SPACING.sm,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
});
