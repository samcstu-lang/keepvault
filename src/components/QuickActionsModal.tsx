import React from 'react';
import {
  Linking,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAccent } from '../context/AccentContext';
import { COLORS, RADIUS, SPACING } from '../theme';
import { SavedItem } from '../types';
import { normalizeUrl } from '../utils/url';
import { PlatformBadge } from './PlatformBadge';

interface QuickActionsModalProps {
  item: SavedItem | null;
  onClose: () => void;
  onToggleFavorite: (item: SavedItem) => void;
  onResummarize: (item: SavedItem) => void;
  onOpenCategoryPicker: (item: SavedItem) => void;
  onOpenCollectionPicker: (item: SavedItem) => void;
  onDelete: (item: SavedItem) => void;
}

export function QuickActionsModal({
  item,
  onClose,
  onToggleFavorite,
  onResummarize,
  onOpenCategoryPicker,
  onOpenCollectionPicker,
  onDelete,
}: QuickActionsModalProps) {
  const accent = useAccent();
  if (!item) return null;

  const isRealUrl = item.url.startsWith('http://') || item.url.startsWith('https://');

  const actions: Array<{
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    color?: string;
    onPress: () => void;
  }> = [
    ...(isRealUrl
      ? [
          {
            label: 'Open Original Link',
            icon: 'open-outline' as const,
            color: accent.color,
            onPress: () => {
              onClose();
              const url = normalizeUrl(item.url);
              if (url) void Linking.openURL(url);
            },
          },
        ]
      : []),
    {
      label: item.isFavorite ? 'Remove Star' : 'Star Post',
      icon: item.isFavorite ? 'star' : 'star-outline',
      color: COLORS.favorite,
      onPress: () => {
        onClose();
        onToggleFavorite(item);
      },
    },
    {
      label: item.summary.trim() ? 'Re-summarize with AI' : 'Summarize with AI',
      icon: 'sparkles-outline',
      color: accent.color,
      onPress: () => {
        onClose();
        onResummarize(item);
      },
    },
    {
      label: 'Move Category',
      icon: 'pricetag-outline',
      onPress: () => {
        onClose();
        onOpenCategoryPicker(item);
      },
    },
    {
      label: 'Add to Collection',
      icon: 'folder-outline',
      onPress: () => {
        onClose();
        onOpenCollectionPicker(item);
      },
    },
    {
      label: 'Share Post',
      icon: 'share-social-outline',
      onPress: () => {
        onClose();
        void Share.share({
          message: [
            item.title,
            item.summary ? `\n${item.summary}` : '',
            isRealUrl ? `\n${item.url}` : '',
          ]
            .filter(Boolean)
            .join(''),
        });
      },
    },
    {
      label: 'Delete Save',
      icon: 'trash-outline',
      color: COLORS.danger,
      onPress: () => {
        onClose();
        onDelete(item);
      },
    },
  ];

  return (
    <Modal visible={Boolean(item)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <PlatformBadge platform={item.platform} compact />
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
          </View>

          <View style={styles.list}>
            {actions.map((act) => (
              <Pressable
                key={act.label}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={act.onPress}
              >
                <View style={styles.iconBox}>
                  <Ionicons
                    name={act.icon}
                    size={19}
                    color={act.color ?? COLORS.textSecondary}
                  />
                </View>
                <Text
                  style={[
                    styles.rowLabel,
                    act.color === COLORS.danger && { color: COLORS.danger },
                  ]}
                >
                  {act.label}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
              </Pressable>
            ))}
          </View>

          <Pressable style={styles.cancelBtn} onPress={onClose}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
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
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.borderStrong,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 12,
  },
  header: {
    gap: 6,
    marginBottom: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  title: {
    color: COLORS.text,
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 20,
  },
  list: {
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
  },
  rowPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  iconBox: {
    width: 28,
    alignItems: 'center',
  },
  rowLabel: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14.5,
    fontWeight: '600',
  },
  cancelBtn: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
});
