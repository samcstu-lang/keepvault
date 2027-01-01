import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../components/EmptyState';
import { SavedCard } from '../components/SavedCard';
import { SavedGridCard } from '../components/SavedGridCard';
import { useAccent } from '../context/AccentContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { ALL_ACCENTS, COLORS, RADIUS, SPACING } from '../theme';
import { Collection, SavedItem, ViewMode } from '../types';

interface CollectionsScreenProps {
  collections: Collection[];
  items: SavedItem[];
  viewMode: ViewMode;
  activeCollectionId: string | null;
  onSelectCollection: (id: string | null) => void;
  onCreateCollection: (name: string, color: string) => Promise<void>;
  onUpdateCollection: (id: string, name: string, color: string) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
  onOpenItem: (item: SavedItem) => void;
  onLongPressItem: (item: SavedItem) => void;
  onToggleFavorite: (item: SavedItem) => void;
  onRemoveFromCollection: (collectionId: string, itemId: string) => Promise<void>;
}

export function CollectionsScreen({
  collections,
  items,
  viewMode,
  activeCollectionId,
  onSelectCollection,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onOpenItem,
  onLongPressItem,
  onToggleFavorite,
  onRemoveFromCollection,
}: CollectionsScreenProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<Collection | null>(null);
  const [name, setName] = useState('');
  const [pickedColor, setPickedColor] = useState(ALL_ACCENTS[0].color);

  const openEditDialog = (col: Collection) => {
    setEditingCollection(col);
    setName(col.name);
    setPickedColor(col.color || accent.color);
    setCreateOpen(true);
  };

  const closeDialog = () => {
    setCreateOpen(false);
    setEditingCollection(null);
    setName('');
  };

  const itemsById = useMemo(() => {
    const m = new Map<string, SavedItem>();
    for (const item of items) m.set(item.id, item);
    return m;
  }, [items]);

  const activeCollection = activeCollectionId
    ? collections.find((c) => c.id === activeCollectionId) ?? null
    : null;

  const handleSaveDialog = async () => {
    const clean = name.trim();
    if (!clean) return;
    if (editingCollection) {
      await onUpdateCollection(editingCollection.id, clean, pickedColor);
    } else {
      await onCreateCollection(clean, pickedColor);
    }
    closeDialog();
  };

  const folderDialog = (
    <Modal visible={createOpen} transparent animationType="fade" onRequestClose={closeDialog}>
      <Pressable
        style={[
          styles.backdrop,
          keyboardHeight > 0 && { paddingBottom: keyboardHeight },
        ]}
        onPress={closeDialog}
      >
        <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.dialogTitle}>
            {editingCollection ? 'Edit Collection' : 'New Collection'}
          </Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Collection name..."
            placeholderTextColor={COLORS.textMuted}
            returnKeyType="done"
            onSubmitEditing={() => void handleSaveDialog()}
            autoFocus
          />
          <Text style={styles.colorLabel}>Folder Color</Text>
          <View style={styles.colorRow}>
            {ALL_ACCENTS.map((preset) => (
              <Pressable
                key={preset.id}
                style={[
                  styles.swatch,
                  { backgroundColor: preset.color },
                  pickedColor === preset.color && styles.swatchActive,
                ]}
                onPress={() => setPickedColor(preset.color)}
              />
            ))}
          </View>
          <View style={styles.dialogBtns}>
            <Pressable style={styles.cancelBtn} onPress={closeDialog}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[
                styles.confirmBtn,
                { backgroundColor: accent.color },
                !name.trim() && { opacity: 0.45 },
              ]}
              onPress={() => void handleSaveDialog()}
              disabled={!name.trim()}
            >
              <Text style={[styles.confirmText, { color: accent.onAccent }]}>
                {editingCollection ? 'Save' : 'Create'}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );

  if (activeCollection) {
    const colItems = activeCollection.itemIds
      .map((id) => itemsById.get(id))
      .filter((x): x is SavedItem => Boolean(x))
      .sort((a, b) => b.createdAt - a.createdAt);

    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            style={styles.backBtn}
            onPress={() => onSelectCollection(null)}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {activeCollection.name}
            </Text>
            <Text style={styles.subtitle}>
              {colItems.length} {colItems.length === 1 ? 'saved item' : 'saved items'}
            </Text>
          </View>
          <Pressable
            style={styles.deleteBtn}
            onPress={() => openEditDialog(activeCollection)}
            hitSlop={8}
          >
            <Ionicons name="pencil-outline" size={18} color={accent.color} />
          </Pressable>
          <Pressable
            style={styles.deleteBtn}
            onPress={() => {
              Alert.alert(
                'Delete collection?',
                `Delete "${activeCollection.name}"? Your saved posts will stay safe in Vault.`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      await onDeleteCollection(activeCollection.id);
                      onSelectCollection(null);
                    },
                  },
                ]
              );
            }}
          >
            <Ionicons name="trash-outline" size={19} color={COLORS.danger} />
          </Pressable>
        </View>

        <FlatList
          key={viewMode}
          data={colItems}
          numColumns={viewMode === 'grid' ? 2 : 1}
          columnWrapperStyle={viewMode === 'grid' ? styles.gridRow : undefined}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) =>
            viewMode === 'grid' ? (
              <SavedGridCard
                item={item}
                onPress={onOpenItem}
                onLongPress={onLongPressItem}
                onToggleFavorite={onToggleFavorite}
              />
            ) : (
              <SavedCard
                item={item}
                onPress={onOpenItem}
                onLongPress={onLongPressItem}
                onToggleFavorite={onToggleFavorite}
              />
            )
          }
          ListEmptyComponent={
            <EmptyState
              icon="folder-open-outline"
              title="Collection is empty"
              subtitle="Long-press any card in your Vault (or open its detail screen) and tap Add to Collection."
            />
          }
        />
        {folderDialog}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.screenTitle}>Collections</Text>
          <Text style={styles.subtitle}>
            Manual folders for projects, trips & learning lists
          </Text>
        </View>
        <Pressable
          style={[styles.newBtn, { backgroundColor: accent.color }]}
          onPress={() => {
            setEditingCollection(null);
            setName('');
            setPickedColor(accent.color);
            setCreateOpen(true);
          }}
        >
          <Ionicons name="add" size={20} color={accent.onAccent} />
          <Text style={[styles.newBtnText, { color: accent.onAccent }]}>New</Text>
        </Pressable>
      </View>

      <FlatList
        data={collections}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item: col }) => {
          const thumbs = col.itemIds
            .map((id) => itemsById.get(id)?.imageUris[0])
            .filter((u): u is string => Boolean(u))
            .slice(0, 4);
          return (
            <Pressable
              style={({ pressed }) => [
                styles.folderCard,
                pressed && { borderColor: col.color || accent.color },
              ]}
              onPress={() => onSelectCollection(col.id)}
              onLongPress={() => openEditDialog(col)}
              delayLongPress={280}
            >
              <View style={styles.mosaic}>
                {thumbs.length > 0 ? (
                  thumbs.map((uri, idx) => (
                    <Image
                      key={`${uri}_${idx}`}
                      source={{ uri }}
                      style={[
                        styles.mosaicImg,
                        thumbs.length === 1 && { width: '100%', height: '100%' },
                        thumbs.length === 2 && { width: '50%', height: '100%' },
                      ]}
                      resizeMode="cover"
                    />
                  ))
                ) : (
                  <View style={styles.mosaicEmpty}>
                    <Ionicons
                      name="folder"
                      size={36}
                      color={col.color || accent.color}
                    />
                  </View>
                )}
              </View>
              <View style={styles.folderBody}>
                <View style={styles.folderNameRow}>
                  <View
                    style={[
                      styles.folderDot,
                      { backgroundColor: col.color || accent.color },
                    ]}
                  />
                  <Text style={styles.folderName} numberOfLines={1}>
                    {col.name}
                  </Text>
                </View>
                <Text style={styles.folderCount}>
                  {col.itemIds.length} {col.itemIds.length === 1 ? 'item' : 'items'}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon="albums-outline"
            title="No collections yet"
            subtitle="Group your favorite repos, reels, and sites into custom folders like Weekend Builds, Travel, or Design Inspo."
            actionLabel="Create Collection"
            onAction={() => {
              setPickedColor(accent.color);
              setCreateOpen(true);
            }}
          />
        }
      />

      {folderDialog}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
  },
  screenTitle: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  title: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    marginTop: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  newBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: 96,
  },
  gridRow: {
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  folderCard: {
    flex: 1,
    maxWidth: '48.5%',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  mosaic: {
    width: '100%',
    aspectRatio: 1.2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: COLORS.bg,
  },
  mosaicImg: {
    width: '50%',
    height: '50%',
  },
  mosaicEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderBody: {
    padding: SPACING.md,
    gap: 3,
  },
  folderNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  folderDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  folderName: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  folderCount: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginLeft: 14,
  },
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  dialog: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
  },
  dialogTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: SPACING.md,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  colorLabel: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: SPACING.md,
    marginBottom: 8,
  },
  colorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  swatchActive: {
    borderWidth: 3,
    borderColor: COLORS.white,
  },
  dialogBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontWeight: '700',
  },
  confirmBtn: {
    flex: 1,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmText: {
    fontWeight: '800',
  },
});
