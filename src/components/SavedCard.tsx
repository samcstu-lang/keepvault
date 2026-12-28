import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAccent } from '../context/AccentContext';
import { COLORS, PLATFORM_META, RADIUS, SPACING, getCategoryColor } from '../theme';
import { SavedItem } from '../types';
import { formatRelativeTime, getHostname } from '../utils/url';
import { PlatformBadge } from './PlatformBadge';

interface SavedCardProps {
  item: SavedItem;
  onPress: (item: SavedItem) => void;
  onLongPress?: (item: SavedItem) => void;
  onToggleFavorite: (item: SavedItem) => void;
}

export function SavedCard({ item, onPress, onLongPress, onToggleFavorite }: SavedCardProps) {
  const accent = useAccent();
  const hasImage = item.imageUris.length > 0;
  const previewText =
    item.summary.trim() ||
    item.caption.trim() ||
    item.notes.trim() ||
    (item.summaryStatus === 'fetching'
      ? 'Fetching preview & caption in background...'
      : item.summaryStatus === 'summarizing'
        ? 'Generating AI summary...'
        : item.summaryStatus === 'queued'
          ? 'Queued for background summary...'
          : getHostname(item.url));
  const categoryColor = getCategoryColor(item.category);
  const platformColor = PLATFORM_META[item.platform].color;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress?.(item)}
      delayLongPress={280}
    >
      {hasImage ? (
        <View style={styles.imageWrap}>
          <Image
            source={{ uri: item.imageUris[0] }}
            style={styles.thumbnail}
            resizeMode="cover"
          />
          {item.imageUris.length > 1 && (
            <View style={styles.multiBadge}>
              <Ionicons name="images-outline" size={11} color={COLORS.white} />
              <Text style={styles.multiBadgeText}>{item.imageUris.length}</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.placeholderThumb, { borderColor: `${platformColor}33` }]}>
          <Ionicons
            name={PLATFORM_META[item.platform].icon}
            size={28}
            color={platformColor}
          />
        </View>
      )}

      <View style={styles.body}>
        <View style={styles.topRow}>
          <PlatformBadge platform={item.platform} compact />
          <View style={styles.metaRight}>
            <Text style={styles.timeText}>{formatRelativeTime(item.createdAt)}</Text>
            <Pressable
              hitSlop={10}
              onPress={(e) => {
                e.stopPropagation();
                onToggleFavorite(item);
              }}
            >
              <Ionicons
                name={item.isFavorite ? 'star' : 'star-outline'}
                size={16}
                color={item.isFavorite ? COLORS.favorite : COLORS.textMuted}
              />
            </Pressable>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>

        <Text style={styles.preview} numberOfLines={2}>
          {previewText}
        </Text>

        <View style={styles.footerRow}>
          <View style={[styles.categoryChip, { backgroundColor: `${categoryColor}1A` }]}>
            <Text style={[styles.categoryText, { color: categoryColor }]} numberOfLines={1}>
              {item.category}
            </Text>
          </View>

          {item.summaryStatus === 'queued' ? (
            <View style={styles.queuePill}>
              <Ionicons name="time-outline" size={10} color={COLORS.textSecondary} />
              <Text style={styles.queuePillText}>Queued</Text>
            </View>
          ) : item.summaryStatus === 'fetching' || item.summaryStatus === 'summarizing' ? (
            <View style={[styles.aiPill, { backgroundColor: accent.soft }]}>
              <ActivityIndicator size={9} color={accent.color} />
              <Text style={[styles.aiPillText, { color: accent.color }]}>
                {item.summaryStatus === 'fetching' ? 'Fetching' : 'AI...'}
              </Text>
            </View>
          ) : item.summaryStatus === 'error' ? (
            <View style={styles.errorPill}>
              <Ionicons name="alert-circle-outline" size={10} color={COLORS.danger} />
              <Text style={styles.errorPillText}>Retry AI</Text>
            </View>
          ) : item.summary.trim().length > 0 ? (
            <View style={[styles.aiPill, { backgroundColor: accent.soft }]}>
              <Ionicons name="sparkles" size={10} color={accent.color} />
              <Text style={[styles.aiPillText, { color: accent.color }]}>AI</Text>
            </View>
          ) : item.fetchStatus === 'needs_manual' ? (
            <View style={styles.manualPill}>
              <Ionicons name="camera-outline" size={10} color={COLORS.warning} />
              <Text style={styles.manualPillText}>Add snap</Text>
            </View>
          ) : null}

          {item.comments.trim().length > 0 && (
            <Ionicons name="chatbubble-ellipses-outline" size={12} color={COLORS.textMuted} />
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardPressed: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderStrong,
  },
  imageWrap: {
    width: 96,
    height: 112,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceElevated,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  multiBadge: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(11,14,20,0.8)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  multiBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '700',
  },
  placeholderThumb: {
    width: 96,
    height: 112,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  title: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  preview: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 17,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  categoryChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    maxWidth: 135,
  },
  categoryText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  aiPillText: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '700',
  },
  queuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  queuePillText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  errorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  errorPillText: {
    color: COLORS.danger,
    fontSize: 10,
    fontWeight: '700',
  },
  manualPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.warningSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  manualPillText: {
    color: COLORS.warning,
    fontSize: 10,
    fontWeight: '600',
  },
});
