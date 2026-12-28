import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAccent } from '../context/AccentContext';
import { COLORS, PLATFORM_META, RADIUS, SPACING, getCategoryColor } from '../theme';
import { SavedItem } from '../types';
import { formatRelativeTime } from '../utils/url';
import { PlatformBadge } from './PlatformBadge';

interface SavedGridCardProps {
  item: SavedItem;
  onPress: (item: SavedItem) => void;
  onLongPress?: (item: SavedItem) => void;
  onToggleFavorite: (item: SavedItem) => void;
}

export function SavedGridCard({
  item,
  onPress,
  onLongPress,
  onToggleFavorite,
}: SavedGridCardProps) {
  const accent = useAccent();
  const hasImage = item.imageUris.length > 0;
  const categoryColor = getCategoryColor(item.category);
  const platformColor = PLATFORM_META[item.platform].color;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress?.(item)}
      delayLongPress={280}
    >
      <View style={styles.mediaWrap}>
        {hasImage ? (
          <Image
            source={{ uri: item.imageUris[0] }}
            style={styles.thumbnail}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.placeholderThumb, { backgroundColor: `${platformColor}12` }]}>
            <Ionicons
              name={PLATFORM_META[item.platform].icon}
              size={34}
              color={platformColor}
            />
          </View>
        )}

        <View style={styles.topOverlay}>
          <PlatformBadge platform={item.platform} compact />
          <Pressable
            style={styles.starOverlay}
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite(item);
            }}
          >
            <Ionicons
              name={item.isFavorite ? 'star' : 'star-outline'}
              size={14}
              color={item.isFavorite ? COLORS.favorite : COLORS.white}
            />
          </Pressable>
        </View>

        {item.imageUris.length > 1 && (
          <View style={styles.multiBadge}>
            <Ionicons name="images-outline" size={10} color={COLORS.white} />
            <Text style={styles.multiBadgeText}>{item.imageUris.length}</Text>
          </View>
        )}
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={styles.metaRow}>
          <View style={[styles.categoryChip, { backgroundColor: `${categoryColor}1A` }]}>
            <View style={[styles.catDot, { backgroundColor: categoryColor }]} />
            <Text style={[styles.categoryText, { color: categoryColor }]} numberOfLines={1}>
              {item.category}
            </Text>
          </View>
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.timeText}>{formatRelativeTime(item.createdAt)}</Text>

          {item.summaryStatus === 'queued' ? (
            <Ionicons name="time-outline" size={12} color={COLORS.textMuted} />
          ) : item.summaryStatus === 'fetching' || item.summaryStatus === 'summarizing' ? (
            <ActivityIndicator size={10} color={accent.color} />
          ) : item.summaryStatus === 'error' ? (
            <Ionicons name="alert-circle" size={12} color={COLORS.danger} />
          ) : item.summary.trim().length > 0 ? (
            <Ionicons name="sparkles" size={12} color={accent.color} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    maxWidth: '48.5%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  cardPressed: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderStrong,
  },
  mediaWrap: {
    width: '100%',
    aspectRatio: 1.05,
    backgroundColor: COLORS.bg,
    position: 'relative',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  placeholderThumb: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  starOverlay: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiBadge: {
    position: 'absolute',
    right: 7,
    bottom: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.78)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  multiBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '700',
  },
  body: {
    padding: SPACING.sm + 2,
    gap: 6,
    flex: 1,
    justifyContent: 'space-between',
  },
  title: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
    minHeight: 36,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    maxWidth: '100%',
  },
  catDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  categoryText: {
    fontSize: 10,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 1,
  },
  timeText: {
    color: COLORS.textMuted,
    fontSize: 10.5,
  },
});
