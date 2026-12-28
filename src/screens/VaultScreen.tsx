import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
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
import { enqueueAllFailed } from '../services/saveQueue';
import { COLORS, PLATFORM_META, RADIUS, SPACING, getCategoryColor } from '../theme';
import { ALL_PLATFORMS, Platform, QueueSnapshot, SavedItem, ViewMode } from '../types';

interface VaultScreenProps {
  items: SavedItem[];
  queueSnapshot: QueueSnapshot;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  refreshing: boolean;
  hasGeminiKey: boolean;
  onRefresh: () => void;
  onOpenItem: (item: SavedItem) => void;
  onLongPressItem: (item: SavedItem) => void;
  onToggleFavorite: (item: SavedItem) => void;
  onOpenAdd: () => void;
  onOpenSettings: () => void;
}

type PlatformFilter = Platform | 'all' | 'favorites';
type StatusFilter = 'all' | 'summarized' | 'needs_summary' | 'with_snaps';
type SortMode = 'newest' | 'oldest' | 'title';

export function VaultScreen({
  items,
  queueSnapshot,
  viewMode,
  onChangeViewMode,
  refreshing,
  hasGeminiKey,
  onRefresh,
  onOpenItem,
  onLongPressItem,
  onToggleFavorite,
  onOpenAdd,
  onOpenSettings,
}: VaultScreenProps) {
  const accent = useAccent();
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);

  const platformCounts = useMemo(() => {
    const map: Record<string, number> = { all: items.length, favorites: 0 };
    for (const p of ALL_PLATFORMS) map[p] = 0;
    for (const item of items) {
      map[item.platform] = (map[item.platform] ?? 0) + 1;
      if (item.isFavorite) map.favorites += 1;
    }
    return map;
  }, [items]);

  // Dynamic Categories section built straight from the user's vault (AI + custom)
  const categoryStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const cat = (item.category || 'Other').trim();
      map.set(cat, (map.get(cat) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [items]);

  const activeFilterCount =
    (platformFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (sortMode !== 'newest' ? 1 : 0);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (platformFilter === 'favorites' && !item.isFavorite) return false;
      if (
        platformFilter !== 'all' &&
        platformFilter !== 'favorites' &&
        item.platform !== platformFilter
      ) {
        return false;
      }
      if (categoryFilter !== 'all' && (item.category || 'Other') !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'summarized' && !item.summary.trim()) return false;
      if (statusFilter === 'needs_summary' && item.summary.trim().length > 0) return false;
      if (statusFilter === 'with_snaps' && item.imageUris.length === 0) return false;

      if (!q) return true;
      const haystack = [
        item.title,
        item.summary,
        item.caption,
        item.comments,
        item.commentInsights ?? '',
        item.notes,
        item.url,
        item.author ?? '',
        item.category,
        item.tags.join(' '),
        item.keyPoints.join(' '),
        item.extractedLinks.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    if (sortMode === 'oldest') {
      return [...list].sort((a, b) => a.createdAt - b.createdAt);
    }
    if (sortMode === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [items, platformFilter, categoryFilter, statusFilter, sortMode, query]);

  const clearAllFilters = () => {
    setPlatformFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setSortMode('newest');
    setQuery('');
  };

  const isQueueBusy = queueSnapshot.activeCount > 0 || queueSnapshot.pendingCount > 0;
  const failedCount = useMemo(
    () => items.filter((i) => i.summaryStatus === 'error').length,
    [items]
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>KeepVault</Text>
          <Text style={styles.subtitle}>
            {filteredItems.length === items.length
              ? `${items.length} ${items.length === 1 ? 'saved post' : 'saved posts'} stored forever`
              : `Showing ${filteredItems.length} of ${items.length} saves`}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.filterToggleBtn}
            onPress={() => onChangeViewMode(viewMode === 'list' ? 'grid' : 'list')}
            hitSlop={6}
          >
            <Ionicons
              name={viewMode === 'list' ? 'grid-outline' : 'list-outline'}
              size={18}
              color={COLORS.textSecondary}
            />
          </Pressable>
          <Pressable
            style={[
              styles.filterToggleBtn,
              (showFiltersPanel || activeFilterCount > 0) && {
                backgroundColor: accent.color,
                borderColor: accent.color,
              },
            ]}
            onPress={() => setShowFiltersPanel((v) => !v)}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={
                showFiltersPanel || activeFilterCount > 0
                  ? accent.onAccent
                  : COLORS.textSecondary
              }
            />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            style={[styles.headerAction, { backgroundColor: accent.color }]}
            onPress={onOpenAdd}
          >
            <Ionicons name="add" size={22} color={accent.onAccent} />
          </Pressable>
        </View>
      </View>

      {/* Live Background Queue Banner */}
      {isQueueBusy && (
        <View
          style={[
            styles.queueBanner,
            { backgroundColor: accent.tintBg, borderColor: accent.border },
          ]}
        >
          <ActivityIndicator size="small" color={accent.color} />
          <View style={{ flex: 1 }}>
            <Text style={styles.queueBannerTitle} numberOfLines={1}>
              {queueSnapshot.activeStage === 'fetching'
                ? 'Fetching preview'
                : queueSnapshot.activeStage === 'retrying'
                  ? 'Retrying'
                  : 'Summarizing in background'}
              {queueSnapshot.activeItemTitle ? `: ${queueSnapshot.activeItemTitle}` : '...'}
            </Text>
            <Text style={styles.queueBannerSub}>
              {queueSnapshot.pendingCount > 0
                ? `${queueSnapshot.pendingCount} more in queue${queueSnapshot.retryingCount > 0 ? ` (${queueSnapshot.retryingCount} auto-retry)` : ''} — feel free to share more!`
                : 'Auto-retries failed links automatically after the batch finishes.'}
            </Text>
          </View>
        </View>
      )}

      {!isQueueBusy && failedCount > 0 && (
        <Pressable
          style={styles.retryBanner}
          onPress={() => {
            void enqueueAllFailed();
          }}
        >
          <Ionicons name="refresh-circle" size={18} color={COLORS.warning} />
          <Text style={styles.retryBannerText}>
            {failedCount} {failedCount === 1 ? 'link needs' : 'links need'} retry — tap to re-fetch & summarize all
          </Text>
          <Ionicons name="chevron-forward" size={15} color={COLORS.warning} />
        </Pressable>
      )}

      {!hasGeminiKey && (
        <Pressable style={styles.aiBanner} onPress={onOpenSettings}>
          <Ionicons name="sparkles" size={16} color={COLORS.accent} />
          <Text style={styles.aiBannerText}>
            Add your free Gemini API key in Backup & AI to auto-summarize posts & screenshots.
          </Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.accent} />
        </Pressable>
      )}

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search summaries, categories, captions, comments..."
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="search"
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          </Pressable>
        )}
      </View>

      {/* Expanded Filters List Panel */}
      {showFiltersPanel && (
        <View style={styles.filtersPanel}>
          <View style={styles.filtersPanelHeader}>
            <Text style={styles.panelTitle}>Filters & Sort</Text>
            {activeFilterCount > 0 && (
              <Pressable onPress={clearAllFilters}>
                <Text style={styles.clearText}>Reset all</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.panelLabel}>Status</Text>
          <View style={styles.panelChips}>
            <SmallChip
              label="All"
              active={statusFilter === 'all'}
              onPress={() => setStatusFilter('all')}
            />
            <SmallChip
              label="AI Summarized"
              active={statusFilter === 'summarized'}
              onPress={() => setStatusFilter('summarized')}
            />
            <SmallChip
              label="Needs Summary"
              active={statusFilter === 'needs_summary'}
              onPress={() => setStatusFilter('needs_summary')}
            />
            <SmallChip
              label="Has Screenshots"
              active={statusFilter === 'with_snaps'}
              onPress={() => setStatusFilter('with_snaps')}
            />
          </View>

          <Text style={styles.panelLabel}>View</Text>
          <View style={styles.panelChips}>
            <SmallChip
              label="List View"
              active={viewMode === 'list'}
              onPress={() => onChangeViewMode('list')}
            />
            <SmallChip
              label="Grid View"
              active={viewMode === 'grid'}
              onPress={() => onChangeViewMode('grid')}
            />
          </View>

          <Text style={styles.panelLabel}>Sort by</Text>
          <View style={styles.panelChips}>
            <SmallChip
              label="Newest"
              active={sortMode === 'newest'}
              onPress={() => setSortMode('newest')}
            />
            <SmallChip
              label="Oldest"
              active={sortMode === 'oldest'}
              onPress={() => setSortMode('oldest')}
            />
            <SmallChip
              label="Title A–Z"
              active={sortMode === 'title'}
              onPress={() => setSortMode('title')}
            />
          </View>
        </View>
      )}

      {/* Platform Filter Row */}
      <View style={styles.pillsContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          <FilterPill
            label="All"
            count={platformCounts.all}
            active={platformFilter === 'all'}
            onPress={() => setPlatformFilter('all')}
          />
          <FilterPill
            label="Starred"
            icon="star"
            accentColor={COLORS.favorite}
            count={platformCounts.favorites}
            active={platformFilter === 'favorites'}
            onPress={() => setPlatformFilter('favorites')}
          />
          {ALL_PLATFORMS.map((p) => {
            const meta = PLATFORM_META[p];
            return (
              <FilterPill
                key={p}
                label={meta.label}
                icon={meta.icon}
                accentColor={meta.color}
                count={platformCounts[p]}
                active={platformFilter === p}
                onPress={() => setPlatformFilter(p)}
              />
            );
          })}
        </ScrollView>
      </View>

      {/* Dynamic AI Categories Section */}
      {categoryStats.length > 0 && (
        <View style={styles.categorySection}>
          <View style={styles.categoryHeader}>
            <Text style={styles.categorySectionTitle}>Categories</Text>
            {categoryFilter !== 'all' && (
              <Pressable onPress={() => setCategoryFilter('all')}>
                <Text style={styles.clearText}>Show all</Text>
              </Pressable>
            )}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryRow}
          >
            <Pressable
              style={[
                styles.catChip,
                categoryFilter === 'all' && styles.catChipAllActive,
              ]}
              onPress={() => setCategoryFilter('all')}
            >
              <Text
                style={[
                  styles.catChipText,
                  categoryFilter === 'all' && { color: COLORS.white },
                ]}
              >
                All ({items.length})
              </Text>
            </Pressable>
            {categoryStats.map((cat) => {
              const color = getCategoryColor(cat.name);
              const active = categoryFilter === cat.name;
              return (
                <Pressable
                  key={cat.name}
                  style={[
                    styles.catChip,
                    {
                      borderColor: active ? color : `${color}44`,
                      backgroundColor: active ? `${color}30` : `${color}12`,
                    },
                  ]}
                  onPress={() => setCategoryFilter(active ? 'all' : cat.name)}
                >
                  <View style={[styles.catDot, { backgroundColor: color }]} />
                  <Text
                    style={[
                      styles.catChipText,
                      { color: active ? COLORS.text : color },
                    ]}
                  >
                    {cat.name}
                  </Text>
                  <Text style={styles.catCount}>{cat.count}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      <FlatList
        key={viewMode}
        data={filteredItems}
        numColumns={viewMode === 'grid' ? 2 : 1}
        columnWrapperStyle={viewMode === 'grid' ? styles.gridRow : undefined}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.accent}
            colors={[COLORS.accent]}
          />
        }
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
          items.length === 0 ? (
            <EmptyState
              icon="bookmarks-outline"
              title="Your vault is empty"
              subtitle="Share any post from Instagram, Threads, Facebook, YouTube, or a website straight to KeepVault—or tap + to paste one or more links."
              actionLabel="Save your first link"
              onAction={onOpenAdd}
            />
          ) : (
            <EmptyState
              icon="search-outline"
              title="No matching saves"
              subtitle="Try a different keyword or clear your active filters."
              actionLabel="Reset filters"
              onAction={clearAllFilters}
            />
          )
        }
      />
    </View>
  );
}

function FilterPill({
  label,
  count,
  active,
  icon,
  accentColor,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  accentColor?: string;
  onPress: () => void;
}) {
  const accent = useAccent();
  const iconColor = active ? accent.onAccent : accentColor ?? COLORS.textSecondary;
  return (
    <Pressable
      style={[
        styles.pill,
        active && { backgroundColor: accent.color, borderColor: accent.color },
      ]}
      onPress={onPress}
    >
      {icon && <Ionicons name={icon} size={13} color={iconColor} />}
      <Text style={[styles.pillText, active && { color: accent.onAccent }]}>
        {label}
      </Text>
      {count > 0 && (
        <View
          style={[
            styles.pillCount,
            active && { backgroundColor: 'rgba(0,0,0,0.2)' },
          ]}
        >
          <Text
            style={[
              styles.pillCountText,
              active && { color: accent.onAccent },
            ]}
          >
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function SmallChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.smallChip, active && styles.smallChipActive]}
      onPress={onPress}
    >
      <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
        {label}
      </Text>
    </Pressable>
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
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  brand: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterToggleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterToggleBtnActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  filterBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.warning,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    color: '#0B0E14',
    fontSize: 10,
    fontWeight: '800',
  },
  headerAction: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: '#070D1A',
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  queueBannerTitle: {
    color: COLORS.text,
    fontSize: 12.5,
    fontWeight: '700',
  },
  queueBannerSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 1,
  },
  retryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  retryBannerText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  aiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  aiBannerText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 16,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginTop: 2,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    padding: 0,
  },
  filtersPanel: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  filtersPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  panelTitle: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '800',
  },
  clearText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  panelLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
    marginBottom: 6,
  },
  panelChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  smallChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  smallChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  smallChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  smallChipTextActive: {
    color: COLORS.accent,
    fontWeight: '700',
  },
  pillsContainer: {
    height: 40,
    marginBottom: 4,
  },
  pillsRow: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  pillActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  pillText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  pillTextActive: {
    color: COLORS.white,
  },
  pillCount: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADIUS.pill,
  },
  pillCountActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  pillCountText: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  pillCountTextActive: {
    color: COLORS.white,
  },
  categorySection: {
    marginTop: 4,
    marginBottom: 6,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    marginBottom: 6,
  },
  categorySectionTitle: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  categoryRow: {
    paddingHorizontal: SPACING.lg,
    gap: 7,
    alignItems: 'center',
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  catChipAllActive: {
    backgroundColor: COLORS.surfaceHighlight,
    borderColor: COLORS.borderStrong,
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  catChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  catCount: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs,
    paddingBottom: 96,
  },
  gridRow: {
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
});
