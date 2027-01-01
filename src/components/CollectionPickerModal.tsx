import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAccent } from '../context/AccentContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { COLORS, RADIUS, SPACING } from '../theme';
import { Collection } from '../types';

interface CollectionPickerModalProps {
  visible: boolean;
  /** Single item or multiple items (e.g. saving/syncing all Ask Vault search results) */
  itemIds: string[];
  suggestedName?: string;
  collections: Collection[];
  onClose: () => void;
  onToggleItem: (collectionId: string, itemId: string) => Promise<void>;
  onBulkAddItems: (
    collectionId: string,
    itemIds: string[]
  ) => Promise<{ added: number; kept: number }>;
  onCreateCollection: (name: string, addItemIds?: string[]) => Promise<void>;
}

export function CollectionPickerModal({
  visible,
  itemIds,
  suggestedName,
  collections,
  onClose,
  onToggleItem,
  onBulkAddItems,
  onCreateCollection,
}: CollectionPickerModalProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const [newName, setNewName] = useState('');

  const uniqueTargetIds = useMemo(() => Array.from(new Set(itemIds)), [itemIds]);
  const isBulk = uniqueTargetIds.length > 1;

  useEffect(() => {
    if (visible) {
      setNewName(suggestedName?.trim() ?? '');
    }
  }, [visible, suggestedName]);

  // Rank folders that match the search name or already overlap with the results first
  const sortedCollections = useMemo(() => {
    const queryLower = (suggestedName ?? '').trim().toLowerCase();
    return [...collections]
      .map((col) => {
        const alreadyInCount = uniqueTargetIds.filter((id) =>
          col.itemIds.includes(id)
        ).length;
        const newCount = uniqueTargetIds.length - alreadyInCount;
        const nameMatches =
          Boolean(queryLower) &&
          (col.name.toLowerCase().includes(queryLower) ||
            queryLower.includes(col.name.toLowerCase()));
        const relevance = (nameMatches ? 1000 : 0) + alreadyInCount * 10;
        return { col, alreadyInCount, newCount, nameMatches, relevance };
      })
      .sort(
        (a, b) =>
          b.relevance - a.relevance || a.col.name.localeCompare(b.col.name)
      );
  }, [collections, uniqueTargetIds, suggestedName]);

  const handleCreate = async () => {
    const clean = newName.trim();
    if (!clean) return;
    // If a folder with the exact same name already exists in bulk mode, sync into it instead of duplicating!
    if (isBulk) {
      const exactMatch = collections.find(
        (c) => c.name.trim().toLowerCase() === clean.toLowerCase()
      );
      if (exactMatch) {
        await onBulkAddItems(exactMatch.id, uniqueTargetIds);
        onClose();
        return;
      }
    }
    await onCreateCollection(clean, uniqueTargetIds);
    setNewName('');
    if (isBulk) onClose();
  };

  const handleSelectExisting = async (col: Collection) => {
    if (uniqueTargetIds.length === 0) return;
    if (isBulk) {
      await onBulkAddItems(col.id, uniqueTargetIds);
      onClose();
    } else {
      await onToggleItem(col.id, uniqueTargetIds[0]);
    }
  };

  const matchingExistingForTypedName = isBulk
    ? collections.find(
        (c) => c.name.trim().toLowerCase() === newName.trim().toLowerCase()
      ) ?? null
    : null;
  const typedNewCount = matchingExistingForTypedName
    ? uniqueTargetIds.filter(
        (id) => !matchingExistingForTypedName.itemIds.includes(id)
      ).length
    : uniqueTargetIds.length;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          keyboardHeight > 0 && { paddingBottom: keyboardHeight },
        ]}
      >
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {isBulk
                  ? `Sync ${uniqueTargetIds.length} Results to Folder`
                  : 'Collections'}
              </Text>
              {isBulk && (
                <Text style={styles.subtitle}>
                  Existing items stay untouched — only missing links are added.
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.label}>
            {matchingExistingForTypedName
              ? `Matches existing folder "${matchingExistingForTypedName.name}"`
              : isBulk
                ? 'Create new folder & add all'
                : 'New collection'}
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={newName}
              onChangeText={setNewName}
              placeholder="e.g. Win 11 Customizations, Design Inspo..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => void handleCreate()}
            />
            <Pressable
              style={[
                styles.addBtn,
                { backgroundColor: accent.color },
                (!newName.trim() ||
                  (matchingExistingForTypedName && typedNewCount === 0)) && {
                  opacity: 0.45,
                },
              ]}
              onPress={() => void handleCreate()}
              disabled={
                !newName.trim() ||
                Boolean(matchingExistingForTypedName && typedNewCount === 0)
              }
            >
              <Text style={[styles.addBtnText, { color: accent.onAccent }]}>
                {matchingExistingForTypedName
                  ? typedNewCount > 0
                    ? `Sync +${typedNewCount}`
                    : 'Synced'
                  : isBulk
                    ? 'Save All'
                    : 'Create'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>
            {isBulk ? 'Compare & sync with existing folder' : 'Tap to add or remove'}
          </Text>
          <ScrollView
            style={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {sortedCollections.length === 0 ? (
              <Text style={styles.empty}>
                No collections yet—create your first folder above!
              </Text>
            ) : (
              sortedCollections.map(({ col, alreadyInCount, newCount, nameMatches }) => {
                const allIncluded =
                  uniqueTargetIds.length > 0 && newCount === 0;
                const isPartialSync = isBulk && alreadyInCount > 0 && newCount > 0;

                return (
                  <Pressable
                    key={col.id}
                    style={[
                      styles.row,
                      (allIncluded || isPartialSync || nameMatches) && {
                        borderColor: isPartialSync ? accent.color : accent.border,
                        backgroundColor: allIncluded
                          ? COLORS.successSoft
                          : isPartialSync
                            ? accent.soft
                            : COLORS.bg,
                      },
                    ]}
                    onPress={() => void handleSelectExisting(col)}
                  >
                    <Ionicons
                      name={isPartialSync ? 'sync-circle' : 'folder'}
                      size={21}
                      color={
                        allIncluded
                          ? COLORS.success
                          : isPartialSync
                            ? accent.color
                            : col.color || COLORS.textMuted
                      }
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.nameLine}>
                        <Text style={styles.colName} numberOfLines={1}>
                          {col.name}
                        </Text>
                        {isPartialSync && (
                          <View
                            style={[
                              styles.diffBadge,
                              { backgroundColor: accent.color },
                            ]}
                          >
                            <Text
                              style={[
                                styles.diffBadgeText,
                                { color: accent.onAccent },
                              ]}
                            >
                              +{newCount} new
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.colCount}>
                        {isBulk
                          ? allIncluded
                            ? `All ${uniqueTargetIds.length} already in folder (${col.itemIds.length} total)`
                            : isPartialSync
                              ? `${alreadyInCount} kept • adds ${newCount} missing (${col.itemIds.length} total)`
                              : `${col.itemIds.length} in folder • adds ${newCount} new`
                          : `${col.itemIds.length} ${col.itemIds.length === 1 ? 'item' : 'items'}`}
                      </Text>
                    </View>

                    {isBulk ? (
                      allIncluded ? (
                        <View style={styles.statusChip}>
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={COLORS.success}
                          />
                          <Text style={[styles.statusText, { color: COLORS.success }]}>
                            Synced
                          </Text>
                        </View>
                      ) : (
                        <View
                          style={[
                            styles.syncChip,
                            { borderColor: accent.border, backgroundColor: accent.soft },
                          ]}
                        >
                          <Text style={[styles.statusText, { color: accent.color }]}>
                            {isPartialSync ? `Add +${newCount}` : `Add ${newCount}`}
                          </Text>
                        </View>
                      )
                    ) : (
                      <Ionicons
                        name={allIncluded ? 'checkmark-circle' : 'add-circle-outline'}
                        size={22}
                        color={allIncluded ? accent.color : COLORS.textMuted}
                      />
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl,
    maxHeight: '80%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.borderStrong,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: SPACING.md,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  label: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
    marginTop: SPACING.xs,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.md,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addBtn: {
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  list: {
    maxHeight: 300,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 8,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  colName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  diffBadge: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  diffBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  colCount: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 2,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  syncChip: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  empty: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
});
