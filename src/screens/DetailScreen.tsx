import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { CategoryPickerModal } from '../components/CategoryPickerModal';
import { PlatformBadge } from '../components/PlatformBadge';
import { WebViewSnapshotModal } from '../components/WebViewSnapshotModal';
import { useAccent } from '../context/AccentContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { fetchPostMetadata } from '../services/fetcher';
import { summarizeItemWithGemini } from '../services/gemini';
import { copyLocalImageToVault, deleteLocalImages, downloadImageToVault } from '../services/media';
import { getRelatedItems } from '../services/related';
import { COLORS, RADIUS, SPACING, getCategoryColor } from '../theme';
import { Collection, GeminiModelId, SavedItem } from '../types';
import { formatRelativeTime, normalizeUrl } from '../utils/url';

interface DetailScreenProps {
  item: SavedItem;
  allItems: SavedItem[];
  collections: Collection[];
  availableCategories: string[];
  geminiModel: GeminiModelId;
  /** Index of current card in the browsable deck (-1 if standalone) */
  deckIndex: number;
  deckLength: number;
  onNavigatePrev: () => void;
  onNavigateNext: () => void;
  onBack: () => void;
  onOpenRelated: (item: SavedItem) => void;
  onOpenCollectionPicker: (item: SavedItem) => void;
  onUpdate: (next: SavedItem) => Promise<void>;
  onDelete: (item: SavedItem) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function DetailScreen({
  item,
  allItems,
  collections,
  availableCategories,
  geminiModel,
  deckIndex,
  deckLength,
  onNavigatePrev,
  onNavigateNext,
  onBack,
  onOpenRelated,
  onOpenCollectionPicker,
  onUpdate,
  onDelete,
  onNotify,
}: DetailScreenProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const [title, setTitle] = useState(item.title);
  const [caption, setCaption] = useState(item.caption);
  const [comments, setComments] = useState(item.comments);
  const [notes, setNotes] = useState(item.notes);
  const [tagsInput, setTagsInput] = useState(item.tags.join(', '));
  const [editing, setEditing] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [refetching, setRefetching] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [edgeMessage, setEdgeMessage] = useState<string | null>(null);
  const edgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeX = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const hasPrev = deckIndex > 0;
  const hasNext = deckIndex >= 0 && deckIndex < deckLength - 1;

  // Keep latest handlers in refs so PanResponder always sees fresh state
  const navRef = useRef({
    hasPrev,
    hasNext,
    editing,
    onNavigatePrev,
    onNavigateNext,
  });
  navRef.current = { hasPrev, hasNext, editing, onNavigatePrev, onNavigateNext };

  const showEdgeMessage = (msg: string) => {
    setEdgeMessage(msg);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    if (edgeTimer.current) clearTimeout(edgeTimer.current);
    edgeTimer.current = setTimeout(() => setEdgeMessage(null), 2200);
  };

  useEffect(() => {
    swipeX.setValue(0);
    setEdgeMessage(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    return () => {
      if (edgeTimer.current) clearTimeout(edgeTimer.current);
    };
  }, [item.id, swipeX]);

  const tryGoPrev = () => {
    if (navRef.current.hasPrev) {
      void Haptics.selectionAsync();
      navRef.current.onNavigatePrev();
    } else {
      showEdgeMessage('Start of cards — no previous save this way');
    }
  };

  const tryGoNext = () => {
    if (navRef.current.hasNext) {
      void Haptics.selectionAsync();
      navRef.current.onNavigateNext();
    } else {
      showEdgeMessage('End of cards — no more saves this way');
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => {
          if (navRef.current.editing) return false;
          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);
          return absX > 26 && absX > absY * 1.9;
        },
        onPanResponderMove: (_, gesture) => {
          // Gentle resistance when pulling past either edge
          const limited =
            (gesture.dx > 0 && !navRef.current.hasPrev) ||
            (gesture.dx < 0 && !navRef.current.hasNext)
              ? gesture.dx * 0.28
              : Math.max(-140, Math.min(140, gesture.dx));
          swipeX.setValue(limited);
        },
        onPanResponderRelease: (_, gesture) => {
          const triggeredLeft = gesture.dx < -70 || gesture.vx < -0.5;
          const triggeredRight = gesture.dx > 70 || gesture.vx > 0.5;

          Animated.spring(swipeX, {
            toValue: 0,
            useNativeDriver: true,
            friction: 7,
            tension: 80,
          }).start();

          if (triggeredLeft) {
            tryGoNext();
          } else if (triggeredRight) {
            tryGoPrev();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(swipeX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [swipeX]
  );

  useEffect(() => {
    setTitle(item.title);
    setCaption(item.caption);
    setComments(item.comments);
    setNotes(item.notes);
    setTagsInput(item.tags.join(', '));
  }, [item]);

  const isRealUrl = item.url.startsWith('http://') || item.url.startsWith('https://');
  const categoryColor = getCategoryColor(item.category);
  const itemCollections = collections.filter((c) => c.itemIds.includes(item.id));
  const relatedItems = getRelatedItems(item, allItems, 4);
  const isBackgroundBusy =
    item.summaryStatus === 'queued' ||
    item.summaryStatus === 'fetching' ||
    item.summaryStatus === 'summarizing';

  const handleSaveEdits = async () => {
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
      .filter(Boolean);
    await onUpdate({
      ...item,
      title: title.trim() || item.title,
      caption: caption.trim(),
      comments: comments.trim(),
      notes: notes.trim(),
      tags: Array.from(new Set(tags)),
      updatedAt: Date.now(),
    });
    setEditing(false);
    onNotify?.('Changes saved');
  };

  const handleChangeCategory = async (category: string) => {
    await onUpdate({
      ...item,
      category,
      updatedAt: Date.now(),
    });
    onNotify?.(`Moved to ${category}`);
  };

  const handleSummarize = async () => {
    setSummarizing(true);
    try {
      const currentDraft: SavedItem = {
        ...item,
        title: title.trim() || item.title,
        caption: caption.trim(),
        comments: comments.trim(),
        notes: notes.trim(),
      };
      const { result, model } = await summarizeItemWithGemini(currentDraft, geminiModel, {
        existingCategories: availableCategories,
        maxImages: 3,
      });
      const updated: SavedItem = {
        ...currentDraft,
        title: result.title || currentDraft.title,
        summary: result.summary,
        keyPoints: result.keyPoints,
        commentInsights: result.commentInsights,
        extractedLinks: Array.from(
          new Set([...currentDraft.extractedLinks, ...result.extractedLinks])
        ),
        tags: Array.from(new Set([...result.tags, ...currentDraft.tags])).slice(0, 8),
        category: result.category || currentDraft.category,
        summaryStatus: 'done',
        summaryError: null,
        summarizedAt: Date.now(),
        summarizedModel: model,
        updatedAt: Date.now(),
      };
      await onUpdate(updated);
      onNotify?.('AI summary updated');
    } catch (err) {
      Alert.alert(
        'Summary failed',
        err instanceof Error ? err.message : 'Check your Gemini API key in Backup & AI.'
      );
    } finally {
      setSummarizing(false);
    }
  };

  const handleRefetch = async () => {
    if (!isRealUrl) return;
    setRefetching(true);
    try {
      const fetched = await fetchPostMetadata(item.url);
      const newImages = [...item.imageUris];
      if (newImages.length === 0 && fetched.remoteImageUrls.length > 0) {
        const downloaded = await downloadImageToVault(fetched.remoteImageUrls[0], item.id, 0);
        if (downloaded) newImages.push(downloaded);
      }
      await onUpdate({
        ...item,
        title: fetched.title || item.title,
        author: fetched.author ?? item.author,
        caption: fetched.caption || item.caption,
        comments: fetched.comments || item.comments,
        imageUris: newImages,
        fetchStatus: fetched.fetchStatus,
        fetchNote: fetched.fetchNote,
        updatedAt: Date.now(),
      });
      Alert.alert('Refreshed', fetched.fetchNote || 'Updated metadata from link.');
    } catch {
      Alert.alert('Refresh failed', 'Could not reach the link right now.');
    } finally {
      setRefetching(false);
    }
  };

  const handleAddScreenshotFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach screenshots.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 5,
      quality: 0.85,
    });
    if (res.canceled || !res.assets.length) return;
    const saved: string[] = [];
    for (let i = 0; i < res.assets.length; i += 1) {
      const uri = await copyLocalImageToVault(res.assets[i].uri, item.id, item.imageUris.length + i);
      if (uri) saved.push(uri);
    }
    if (saved.length > 0) {
      await onUpdate({
        ...item,
        imageUris: [...item.imageUris, ...saved],
        fetchStatus: 'ok',
        updatedAt: Date.now(),
      });
      onNotify?.(`Added ${saved.length} screenshot${saved.length === 1 ? '' : 's'}`);
    }
  };

  const handleCapturedBrowserScreenshot = async (localUri: string) => {
    const savedUri = await copyLocalImageToVault(localUri, item.id, item.imageUris.length);
    if (savedUri) {
      await onUpdate({
        ...item,
        imageUris: [...item.imageUris, savedUri],
        fetchStatus: 'ok',
        updatedAt: Date.now(),
      });
      onNotify?.('Snapshot saved');
    }
  };

  const handleCapturedBrowserText = async (text: string) => {
    const merged = item.caption ? `${item.caption}\n\n--- Captured Page Text ---\n${text}` : text;
    await onUpdate({
      ...item,
      caption: merged.slice(0, 10000),
      fetchStatus: 'ok',
      updatedAt: Date.now(),
    });
  };

  const handleRemoveImage = (uri: string) => {
    Alert.alert('Remove screenshot?', 'This will delete the local copy from KeepVault.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteLocalImages([uri]);
          await onUpdate({
            ...item,
            imageUris: item.imageUris.filter((u) => u !== uri),
            updatedAt: Date.now(),
          });
        },
      },
    ]);
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete saved post?',
      'This removes the post and its stored screenshots from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await onDelete(item);
            onBack();
          },
        },
      ]
    );
  };

  const handleOpenLink = async (raw: string) => {
    const url = normalizeUrl(raw);
    if (url) {
      await Linking.openURL(url);
    } else {
      await Clipboard.setStringAsync(raw);
      Alert.alert('Copied', `"${raw}" copied to clipboard.`);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={onBack} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </Pressable>

        {deckLength > 1 && deckIndex >= 0 && (
          <View style={styles.deckPager}>
            <Pressable
              onPress={tryGoPrev}
              hitSlop={8}
              style={[styles.pagerBtn, !hasPrev && { opacity: 0.35 }]}
            >
              <Ionicons name="chevron-back" size={16} color={COLORS.textSecondary} />
            </Pressable>
            <Text style={styles.pagerText}>
              {deckIndex + 1} / {deckLength}
            </Text>
            <Pressable
              onPress={tryGoNext}
              hitSlop={8}
              style={[styles.pagerBtn, !hasNext && { opacity: 0.35 }]}
            >
              <Ionicons name="chevron-forward" size={16} color={COLORS.textSecondary} />
            </Pressable>
          </View>
        )}

        <View style={styles.topBarActions}>
          <Pressable
            onPress={() =>
              onUpdate({ ...item, isFavorite: !item.isFavorite, updatedAt: Date.now() })
            }
            style={styles.iconBtn}
            hitSlop={8}
          >
            <Ionicons
              name={item.isFavorite ? 'star' : 'star-outline'}
              size={21}
              color={item.isFavorite ? COLORS.favorite : COLORS.textSecondary}
            />
          </Pressable>
          <Pressable
            onPress={() =>
              Share.share({
                message: [
                  item.title,
                  item.summary ? `\n${item.summary}` : '',
                  isRealUrl ? `\n${item.url}` : '',
                ]
                  .filter(Boolean)
                  .join(''),
              })
            }
            style={styles.iconBtn}
            hitSlop={8}
          >
            <Ionicons name="share-social-outline" size={20} color={COLORS.textSecondary} />
          </Pressable>
          <Pressable onPress={handleDelete} style={styles.iconBtn} hitSlop={8}>
            <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
          </Pressable>
        </View>
      </View>

      <Animated.View
        style={[{ flex: 1 }, { transform: [{ translateX: swipeX }] }]}
        {...panResponder.panHandlers}
      >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.badgeRow}>
          <PlatformBadge platform={item.platform} />
          <Pressable
            style={[
              styles.catBadge,
              {
                backgroundColor: `${categoryColor}22`,
                borderColor: `${categoryColor}55`,
              },
            ]}
            onPress={() => setCategoryPickerOpen(true)}
          >
            <View style={[styles.catDot, { backgroundColor: categoryColor }]} />
            <Text style={[styles.catBadgeText, { color: categoryColor }]}>
              {item.category}
            </Text>
            <Ionicons name="pencil" size={11} color={categoryColor} />
          </Pressable>
          <Text style={styles.timeMeta}>{formatRelativeTime(item.createdAt)}</Text>
        </View>

        {editing ? (
          <TextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            multiline
          />
        ) : (
          <Text style={styles.title}>{item.title}</Text>
        )}

        {item.author && <Text style={styles.author}>by {item.author}</Text>}

        {isRealUrl && (
          <Pressable style={styles.urlCard} onPress={() => handleOpenLink(item.url)}>
            <Ionicons name="link-outline" size={16} color={COLORS.accent} />
            <Text style={styles.urlCardText} numberOfLines={1}>
              {item.url}
            </Text>
            <Ionicons name="open-outline" size={15} color={COLORS.textMuted} />
          </Pressable>
        )}

        {/* Saved Screenshots Gallery */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Saved Snapshots ({item.imageUris.length})
          </Text>
          <View style={styles.snapshotActions}>
            {isRealUrl && (
              <Pressable
                style={styles.smallBtn}
                onPress={() => setBrowserOpen(true)}
              >
                <Ionicons name="globe-outline" size={14} color={COLORS.accent} />
                <Text style={styles.smallBtnText}>Snap Browser</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.smallBtn}
              onPress={handleAddScreenshotFromGallery}
            >
              <Ionicons name="image-outline" size={14} color={COLORS.accent} />
              <Text style={styles.smallBtnText}>Gallery</Text>
            </Pressable>
          </View>
        </View>

        {item.imageUris.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.gallery}>
            {item.imageUris.map((uri) => (
              <View key={uri} style={styles.galleryCard}>
                <Pressable onPress={() => setViewerUri(uri)}>
                  <Image source={{ uri }} style={styles.galleryImg} resizeMode="cover" />
                </Pressable>
                <Pressable
                  style={styles.galleryDelete}
                  onPress={() => handleRemoveImage(uri)}
                >
                  <Ionicons name="close" size={13} color={COLORS.white} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : (
          <View style={styles.emptySnap}>
            <Ionicons name="camera-outline" size={22} color={COLORS.textMuted} />
            <Text style={styles.emptySnapText}>
              {item.fetchNote ||
                'No screenshot saved yet. Open "Snap Browser" to capture login-walled posts or attach from Gallery.'}
            </Text>
          </View>
        )}

        {/* AI Summary Card */}
        <View
          style={[
            styles.aiCard,
            { backgroundColor: accent.tintBg, borderColor: accent.border },
          ]}
        >
          <View style={styles.aiHeader}>
            <View style={styles.aiTitleWrap}>
              <Ionicons name="sparkles" size={17} color={accent.color} />
              <Text style={styles.aiTitle}>AI Summary</Text>
            </View>
            <Pressable
              style={[
                styles.aiBtn,
                { backgroundColor: accent.color },
                (summarizing || isBackgroundBusy) && { opacity: 0.7 },
              ]}
              onPress={handleSummarize}
              disabled={summarizing}
            >
              {summarizing || isBackgroundBusy ? (
                <ActivityIndicator size="small" color={accent.onAccent} />
              ) : (
                <Ionicons name="refresh" size={13} color={accent.onAccent} />
              )}
              <Text style={[styles.aiBtnText, { color: accent.onAccent }]}>
                {summarizing
                  ? 'Thinking...'
                  : item.summaryStatus === 'queued'
                    ? 'Queued...'
                    : item.summaryStatus === 'fetching'
                      ? 'Fetching...'
                      : item.summaryStatus === 'summarizing'
                        ? 'Working...'
                        : item.summary
                          ? 'Re-summarize'
                          : 'Summarize'}
              </Text>
            </Pressable>
          </View>

          {item.summaryStatus === 'error' && item.summaryError && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={15} color={COLORS.danger} />
              <Text style={styles.errorBannerText}>{item.summaryError}</Text>
            </View>
          )}

          {item.summary ? (
            <>
              <Text style={styles.aiSummaryText}>{item.summary}</Text>

              {item.keyPoints.length > 0 && (
                <View style={styles.bulletList}>
                  <Text style={styles.subLabel}>Key Takeaways</Text>
                  {item.keyPoints.map((pt, idx) => (
                    <View key={idx} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.bulletText}>{pt}</Text>
                    </View>
                  ))}
                </View>
              )}

              {item.commentInsights && (
                <View style={styles.commentInsightBox}>
                  <View style={styles.subLabelRow}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={13}
                      color={COLORS.success}
                    />
                    <Text style={[styles.subLabel, { color: COLORS.success, marginBottom: 0 }]}>
                      From the Comments
                    </Text>
                  </View>
                  <Text style={styles.commentInsightText}>{item.commentInsights}</Text>
                </View>
              )}

              {item.extractedLinks.length > 0 && (
                <View style={styles.linksBox}>
                  <Text style={styles.subLabel}>Mentioned Links / Tools / Repos</Text>
                  {item.extractedLinks.map((lnk, idx) => (
                    <Pressable
                      key={`${lnk}_${idx}`}
                      style={styles.extractedLinkChip}
                      onPress={() => handleOpenLink(lnk)}
                    >
                      <Ionicons name="arrow-redo-outline" size={13} color={COLORS.accent} />
                      <Text style={styles.extractedLinkText} numberOfLines={1}>
                        {lnk}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {item.summarizedModel && (
                <Text style={styles.modelFootnote}>
                  Model: {item.summarizedModel}
                </Text>
              )}
            </>
          ) : (
            <Text style={styles.aiEmptyText}>
              {isBackgroundBusy
                ? 'Summarizing this post in the background—you can keep browsing or share more links!'
                : 'Tap Summarize to have Gemini read the caption, comments, and saved screenshots and auto-categorize it.'}
            </Text>
          )}
        </View>

        {/* Action Strip */}
        {isRealUrl && (
          <View style={styles.utilityRow}>
            <Pressable
              style={styles.utilityBtn}
              onPress={handleRefetch}
              disabled={refetching}
            >
              {refetching ? (
                <ActivityIndicator size="small" color={COLORS.text} />
              ) : (
                <Ionicons name="cloud-download-outline" size={16} color={COLORS.text} />
              )}
              <Text style={styles.utilityBtnText}>Re-fetch Info</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              onPress={() => setCategoryPickerOpen(true)}
            >
              <Ionicons name="folder-outline" size={16} color={COLORS.text} />
              <Text style={styles.utilityBtnText}>Category</Text>
            </Pressable>
            <Pressable
              style={styles.utilityBtn}
              onPress={() => setEditing((v) => !v)}
            >
              <Ionicons name="create-outline" size={16} color={COLORS.text} />
              <Text style={styles.utilityBtnText}>{editing ? 'Cancel' : 'Edit'}</Text>
            </Pressable>
          </View>
        )}

        {/* Collections Membership Row */}
        <View style={styles.textCard}>
          <View style={styles.textCardHeader}>
            <Text style={styles.sectionTitle}>Collections</Text>
            <Pressable onPress={() => onOpenCollectionPicker(item)}>
              <Text style={[styles.editLink, { color: accent.color }]}>
                {itemCollections.length > 0 ? 'Manage' : '+ Add'}
              </Text>
            </Pressable>
          </View>
          {itemCollections.length > 0 ? (
            <View style={styles.tagsWrap}>
              {itemCollections.map((col) => (
                <View
                  key={col.id}
                  style={[
                    styles.tagChip,
                    { flexDirection: 'row', alignItems: 'center', gap: 5 },
                  ]}
                >
                  <Ionicons name="folder" size={12} color={col.color || accent.color} />
                  <Text style={styles.tagText}>{col.name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.placeholderText}>Not in any collection yet.</Text>
          )}
        </View>

        {/* Related Saves (Offline Similarity) */}
        {relatedItems.length > 0 && (
          <View style={styles.relatedSection}>
            <Text style={styles.sectionTitle}>Related Saves</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 8 }}
            >
              {relatedItems.map((rel) => (
                <Pressable
                  key={rel.id}
                  style={[styles.relatedCard, { borderColor: COLORS.border }]}
                  onPress={() => onOpenRelated(rel)}
                >
                  <PlatformBadge platform={rel.platform} compact />
                  <Text style={styles.relatedTitle} numberOfLines={2}>
                    {rel.title}
                  </Text>
                  <Text style={styles.relatedCat} numberOfLines={1}>
                    {rel.category}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Caption, Comments, Notes, Tags */}
        <View style={styles.textCard}>
          <View style={styles.textCardHeader}>
            <Text style={styles.sectionTitle}>Caption / Description</Text>
            {!editing && (
              <Pressable onPress={() => setEditing(true)}>
                <Text style={styles.editLink}>Edit</Text>
              </Pressable>
            )}
          </View>
          {editing ? (
            <TextInput
              style={styles.textArea}
              value={caption}
              onChangeText={setCaption}
              placeholder="Paste the post caption or video description..."
              placeholderTextColor={COLORS.textMuted}
              multiline
              textAlignVertical="top"
            />
          ) : (
            <Text style={item.caption ? styles.bodyText : styles.placeholderText}>
              {item.caption || 'No caption saved yet.'}
            </Text>
          )}
        </View>

        <View style={styles.textCard}>
          <Text style={styles.sectionTitle}>Top Comments</Text>
          {editing ? (
            <TextInput
              style={styles.textArea}
              value={comments}
              onChangeText={setComments}
              placeholder="Paste useful comments, links, warnings, or tips..."
              placeholderTextColor={COLORS.textMuted}
              multiline
              textAlignVertical="top"
            />
          ) : (
            <Text style={item.comments ? styles.bodyText : styles.placeholderText}>
              {item.comments || 'No comments saved. Edit or use "Snap Browser" to capture comments.'}
            </Text>
          )}
        </View>

        <View style={styles.textCard}>
          <Text style={styles.sectionTitle}>Personal Notes</Text>
          {editing ? (
            <TextInput
              style={styles.textArea}
              value={notes}
              onChangeText={setNotes}
              placeholder="Why did you save this?"
              placeholderTextColor={COLORS.textMuted}
              multiline
              textAlignVertical="top"
            />
          ) : (
            <Text style={item.notes ? styles.bodyText : styles.placeholderText}>
              {item.notes || 'No personal notes yet.'}
            </Text>
          )}
        </View>

        <View style={styles.textCard}>
          <Text style={styles.sectionTitle}>Tags</Text>
          {editing ? (
            <TextInput
              style={styles.singleInput}
              value={tagsInput}
              onChangeText={setTagsInput}
              placeholder="ai, github, android, free-tool"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
          ) : item.tags.length > 0 ? (
            <View style={styles.tagsWrap}>
              {item.tags.map((tag) => (
                <View key={tag} style={styles.tagChip}>
                  <Text style={styles.tagText}>#{tag}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.placeholderText}>No tags yet.</Text>
          )}
        </View>

        {editing && (
          <Pressable style={styles.saveEditsBtn} onPress={handleSaveEdits}>
            <Ionicons name="checkmark" size={18} color={COLORS.white} />
            <Text style={styles.saveEditsText}>Save Changes</Text>
          </Pressable>
        )}

        <View style={{ height: keyboardHeight > 0 ? keyboardHeight + 48 : 64 }} />
      </ScrollView>
      </Animated.View>

      {edgeMessage && (
        <View
          style={[
            styles.edgeToast,
            { borderColor: accent.border, backgroundColor: accent.tintBg },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={16} color={accent.color} />
          <Text style={styles.edgeToastText}>{edgeMessage}</Text>
        </View>
      )}

      {/* Fullscreen Image Viewer */}
      <Modal
        visible={Boolean(viewerUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerUri(null)}
      >
        <Pressable style={styles.viewerBackdrop} onPress={() => setViewerUri(null)}>
          {viewerUri && (
            <Image
              source={{ uri: viewerUri }}
              style={styles.viewerImage}
              resizeMode="contain"
            />
          )}
          <Pressable style={styles.viewerClose} onPress={() => setViewerUri(null)}>
            <Ionicons name="close" size={26} color={COLORS.white} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Category Picker Modal */}
      <CategoryPickerModal
        visible={categoryPickerOpen}
        currentCategory={item.category}
        availableCategories={availableCategories}
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={handleChangeCategory}
      />

      {/* In-App Browser Snapshot Modal */}
      {isRealUrl && (
        <WebViewSnapshotModal
          visible={browserOpen}
          url={item.url}
          onClose={() => setBrowserOpen(false)}
          onCapturedScreenshot={handleCapturedBrowserScreenshot}
          onCapturedText={handleCapturedBrowserText}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deckPager: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  pagerBtn: {
    padding: 3,
  },
  pagerText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    minWidth: 34,
    textAlign: 'center',
  },
  edgeToast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingVertical: 11,
    paddingHorizontal: 16,
    elevation: 6,
  },
  edgeToastText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: SPACING.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  catBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  timeMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginLeft: 'auto',
  },
  title: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 29,
  },
  titleInput: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    padding: 10,
  },
  author: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 4,
  },
  urlCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  urlCardText: {
    flex: 1,
    color: COLORS.accent,
    fontSize: 13,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xl,
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  snapshotActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  smallBtnText: {
    color: COLORS.accent,
    fontSize: 11.5,
    fontWeight: '700',
  },
  gallery: {
    marginBottom: SPACING.xs,
  },
  galleryCard: {
    width: 190,
    height: 220,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginRight: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  galleryImg: {
    width: '100%',
    height: '100%',
  },
  galleryDelete: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(11,14,20,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySnap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  emptySnapText: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  aiCard: {
    marginTop: SPACING.xl,
    backgroundColor: '#070C17',
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  aiTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiTitle: {
    color: COLORS.text,
    fontSize: 15.5,
    fontWeight: '800',
  },
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  aiBtnText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.sm,
    padding: 8,
    marginBottom: 10,
  },
  errorBannerText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12,
  },
  aiSummaryText: {
    color: COLORS.text,
    fontSize: 14.5,
    lineHeight: 22,
  },
  aiEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
  },
  bulletList: {
    marginTop: SPACING.md,
  },
  subLabel: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  subLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 5,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 5,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accent,
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13.5,
    lineHeight: 19,
  },
  commentInsightBox: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.successSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  commentInsightText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
  },
  linksBox: {
    marginTop: SPACING.md,
    gap: 6,
  },
  extractedLinkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  extractedLinkText: {
    flex: 1,
    color: COLORS.accent,
    fontSize: 12.5,
  },
  modelFootnote: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    marginTop: SPACING.md,
    textAlign: 'right',
  },
  utilityRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.md,
  },
  utilityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 10,
  },
  utilityBtnText: {
    color: COLORS.text,
    fontSize: 12.5,
    fontWeight: '600',
  },
  textCard: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  textCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  editLink: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  bodyText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 4,
  },
  placeholderText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 4,
  },
  textArea: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    fontSize: 13.5,
    lineHeight: 19,
    minHeight: 88,
    padding: 10,
    marginTop: 6,
  },
  singleInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    fontSize: 13.5,
    padding: 10,
    marginTop: 6,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  tagChip: {
    backgroundColor: COLORS.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  tagText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  saveEditsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.success,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    marginTop: SPACING.md,
  },
  saveEditsText: {
    color: '#06281C',
    fontSize: 15,
    fontWeight: '800',
  },
  relatedSection: {
    marginTop: SPACING.md,
  },
  relatedCard: {
    width: 175,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginRight: 10,
    gap: 6,
  },
  relatedTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
  },
  relatedCat: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImage: {
    width: '100%',
    height: '90%',
  },
  viewerClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
