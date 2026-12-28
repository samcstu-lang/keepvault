import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform as RNPlatform,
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
  itemId: string | null;
  collections: Collection[];
  onClose: () => void;
  onToggleItem: (collectionId: string, itemId: string) => Promise<void>;
  onCreateCollection: (name: string, addItemId?: string) => Promise<void>;
}

export function CollectionPickerModal({
  visible,
  itemId,
  collections,
  onClose,
  onToggleItem,
  onCreateCollection,
}: CollectionPickerModalProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (visible) setNewName('');
  }, [visible]);

  const handleCreate = async () => {
    const clean = newName.trim();
    if (!clean) return;
    await onCreateCollection(clean, itemId ?? undefined);
    setNewName('');
  };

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
            <Text style={styles.title}>Collections</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.label}>New collection</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={newName}
              onChangeText={setNewName}
              placeholder="e.g. Weekend Projects, Design Inspo..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleCreate}
            />
            <Pressable
              style={[
                styles.addBtn,
                { backgroundColor: accent.color },
                !newName.trim() && { opacity: 0.45 },
              ]}
              onPress={handleCreate}
              disabled={!newName.trim()}
            >
              <Text style={[styles.addBtnText, { color: accent.onAccent }]}>Create</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Tap to add or remove</Text>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {collections.length === 0 ? (
              <Text style={styles.empty}>
                No collections yet—create your first folder above!
              </Text>
            ) : (
              collections.map((col) => {
                const included = itemId ? col.itemIds.includes(itemId) : false;
                return (
                  <Pressable
                    key={col.id}
                    style={[
                      styles.row,
                      included && {
                        borderColor: accent.border,
                        backgroundColor: accent.soft,
                      },
                    ]}
                    onPress={() => itemId && onToggleItem(col.id, itemId)}
                  >
                    <Ionicons
                      name="folder"
                      size={19}
                      color={included ? accent.color : col.color || COLORS.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.colName}>{col.name}</Text>
                      <Text style={styles.colCount}>
                        {col.itemIds.length} {col.itemIds.length === 1 ? 'item' : 'items'}
                      </Text>
                    </View>
                    <Ionicons
                      name={included ? 'checkmark-circle' : 'add-circle-outline'}
                      size={22}
                      color={included ? accent.color : COLORS.textMuted}
                    />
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
    maxHeight: '78%',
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
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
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
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  list: {
    maxHeight: 280,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 8,
  },
  colName: {
    color: COLORS.text,
    fontSize: 14.5,
    fontWeight: '700',
  },
  colCount: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  empty: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
});
