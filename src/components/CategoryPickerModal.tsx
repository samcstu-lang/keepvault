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
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { COLORS, RADIUS, SPACING, getCategoryColor } from '../theme';
import { DEFAULT_CATEGORIES } from '../types';

interface CategoryPickerModalProps {
  visible: boolean;
  currentCategory: string;
  availableCategories: string[];
  onClose: () => void;
  onSelect: (category: string) => void;
}

export function CategoryPickerModal({
  visible,
  currentCategory,
  availableCategories,
  onClose,
  onSelect,
}: CategoryPickerModalProps) {
  const [custom, setCustom] = useState('');
  const keyboardHeight = useKeyboardHeight();

  useEffect(() => {
    if (visible) setCustom('');
  }, [visible]);

  const merged = Array.from(
    new Set(
      [currentCategory, ...availableCategories, ...DEFAULT_CATEGORIES]
        .map((c) => c.trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const handleCreateCustom = () => {
    const clean = custom.trim().replace(/\s+/g, ' ').slice(0, 28);
    if (!clean) return;
    onSelect(clean);
    onClose();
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
            <Text style={styles.title}>Change Category</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.label}>Create a new category</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={custom}
              onChangeText={setCustom}
              placeholder="e.g. AI Agents, Photo Editing, Finance..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleCreateCustom}
            />
            <Pressable
              style={[styles.addBtn, !custom.trim() && { opacity: 0.45 }]}
              onPress={handleCreateCustom}
              disabled={!custom.trim()}
            >
              <Text style={styles.addBtnText}>Use</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Existing categories</Text>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            <View style={styles.chipsWrap}>
              {merged.map((cat) => {
                const color = getCategoryColor(cat);
                const selected = cat.toLowerCase() === currentCategory.toLowerCase();
                return (
                  <Pressable
                    key={cat}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? color : COLORS.border,
                        backgroundColor: selected ? `${color}28` : COLORS.bg,
                      },
                    ]}
                    onPress={() => {
                      onSelect(cat);
                      onClose();
                    }}
                  >
                    <View style={[styles.dot, { backgroundColor: color }]} />
                    <Text
                      style={[
                        styles.chipText,
                        selected && { color: COLORS.text, fontWeight: '800' },
                      ]}
                    >
                      {cat}
                    </Text>
                    {selected && (
                      <Ionicons name="checkmark" size={14} color={color} />
                    )}
                  </Pressable>
                );
              })}
            </View>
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
    borderColor: COLORS.border,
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
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
    marginTop: SPACING.sm,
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
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  list: {
    maxHeight: 280,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: SPACING.lg,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
});
