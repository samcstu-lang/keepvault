import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { COLORS, RADIUS, SPACING } from '../theme';
import { detectPlatform, extractUrlsFromText, normalizeUrl } from '../utils/url';
import { PlatformBadge } from './PlatformBadge';

interface AddItemModalProps {
  visible: boolean;
  initialUrl?: string;
  initialSharedText?: string;
  initialImageUris?: string[];
  onClose: () => void;
  onEnqueue: (payload: {
    rawUrls: string[];
    sharedText?: string;
    sharedImageUris: string[];
    captionOverride?: string;
    commentsOverride?: string;
    notes?: string;
  }) => Promise<void>;
}

export function AddItemModal({
  visible,
  initialUrl,
  initialSharedText,
  initialImageUris,
  onClose,
  onEnqueue,
}: AddItemModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [caption, setCaption] = useState('');
  const [comments, setComments] = useState('');
  const [notes, setNotes] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const keyboardHeight = useKeyboardHeight();

  useEffect(() => {
    if (visible) {
      const textUrls = initialSharedText ? extractUrlsFromText(initialSharedText) : [];
      const initial = initialUrl || textUrls.join('\n') || '';
      const leftoverText =
        textUrls.length === 1
          ? (initialSharedText ?? '').replace(textUrls[0], '').trim()
          : '';
      setUrlInput(initial);
      setCaption(leftoverText);
      setComments('');
      setNotes('');
      setImages(initialImageUris ?? []);
      setSaving(false);
    }
  }, [visible, initialUrl, initialSharedText, initialImageUris]);

  const detectedUrls = useMemo(() => {
    const multi = extractUrlsFromText(urlInput);
    if (multi.length > 0) return multi;
    const single = normalizeUrl(urlInput);
    return single ? [single] : [];
  }, [urlInput]);

  const isMulti = detectedUrls.length > 1;
  const singlePlatform =
    detectedUrls.length === 1 ? detectPlatform(detectedUrls[0]) : null;

  const handlePaste = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip.trim()) return;
    const urls = extractUrlsFromText(clip);
    if (urls.length > 1) {
      setUrlInput(urls.join('\n'));
    } else if (urls.length === 1) {
      setUrlInput((prev) => (prev.trim() ? `${prev.trim()}\n${urls[0]}` : urls[0]));
      const extra = clip.replace(urls[0], '').trim();
      if (extra && !caption) setCaption(extra);
    } else {
      setUrlInput(clip.trim());
    }
  };

  const handlePickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach screenshots.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 4 - images.length,
      quality: 0.85,
    });
    if (!res.canceled && res.assets.length > 0) {
      setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 4));
    }
  };

  const handleSubmit = async () => {
    if (detectedUrls.length === 0 && images.length === 0 && !caption.trim()) {
      Alert.alert(
        'Nothing to save',
        'Paste one or more links, attach a screenshot, or add a caption.'
      );
      return;
    }
    setSaving(true);
    try {
      await onEnqueue({
        rawUrls: detectedUrls,
        sharedImageUris: isMulti ? [] : images,
        captionOverride: caption.trim() || undefined,
        commentsOverride: comments.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          keyboardHeight > 0 && { paddingBottom: keyboardHeight },
        ]}
      >
        <View style={[styles.sheet, keyboardHeight > 0 && { maxHeight: '96%' }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Save to KeepVault</Text>
            <Pressable onPress={onClose} disabled={saving} hitSlop={10}>
              <Ionicons name="close" size={24} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.labelRow}>
              <Text style={styles.label}>Link(s) — paste one or many</Text>
              {isMulti ? (
                <View style={styles.multiBadge}>
                  <Text style={styles.multiBadgeText}>
                    {detectedUrls.length} links detected
                  </Text>
                </View>
              ) : singlePlatform ? (
                <PlatformBadge platform={singlePlatform} compact />
              ) : null}
            </View>
            <View style={styles.inputWithAction}>
              <TextInput
                style={[styles.input, { flex: 1, borderWidth: 0, minHeight: 54 }]}
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder="Paste 1 link or several links separated by spaces / new lines..."
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                textAlignVertical="top"
              />
              <Pressable style={styles.pasteBtn} onPress={handlePaste}>
                <Ionicons name="clipboard-outline" size={16} color={COLORS.accent} />
                <Text style={styles.pasteBtnText}>Paste</Text>
              </Pressable>
            </View>

            {isMulti && (
              <View style={styles.multiHint}>
                <Ionicons name="layers-outline" size={15} color={COLORS.accent} />
                <Text style={styles.multiHintText}>
                  All {detectedUrls.length} links will save instantly and summarize in the background — you can keep adding more right away!
                </Text>
              </View>
            )}

            {!isMulti && (
              <>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Screenshots (optional — up to 4)</Text>
                  <Pressable onPress={handlePickImage} style={styles.inlineLink}>
                    <Ionicons name="image-outline" size={15} color={COLORS.accent} />
                    <Text style={styles.inlineLinkText}>Attach</Text>
                  </Pressable>
                </View>

                {images.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbRow}>
                    {images.map((uri, idx) => (
                      <View key={`${uri}_${idx}`} style={styles.thumbWrap}>
                        <Image source={{ uri }} style={styles.thumb} />
                        <Pressable
                          style={styles.removeThumb}
                          onPress={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Ionicons name="close" size={13} color={COLORS.white} />
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <Pressable style={styles.dropZone} onPress={handlePickImage}>
                    <Ionicons name="cloud-upload-outline" size={20} color={COLORS.textMuted} />
                    <Text style={styles.dropZoneText}>
                      Great for login-walled IG / Threads / FB posts — Gemini reads screenshots too!
                    </Text>
                  </Pressable>
                )}

                <Text style={styles.label}>Caption / Description (optional)</Text>
                <TextInput
                  style={[styles.input, styles.multiline]}
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="Auto-fetched when public. Paste extra caption text here if needed..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  textAlignVertical="top"
                />

                <Text style={styles.label}>Top Comments (optional)</Text>
                <TextInput
                  style={[styles.input, styles.multiline]}
                  value={comments}
                  onChangeText={setComments}
                  placeholder="Paste useful comments, links, or tips from the comment section..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  textAlignVertical="top"
                />
              </>
            )}

            <Text style={styles.label}>Personal Note (optional)</Text>
            <TextInput
              style={styles.input}
              value={notes}
              onChangeText={setNotes}
              placeholder="Why are you saving this for later?"
              placeholderTextColor={COLORS.textMuted}
            />

            <View style={{ height: SPACING.xl }} />
          </ScrollView>

          <Pressable
            style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
            onPress={handleSubmit}
            disabled={saving}
          >
            {saving ? (
              <>
                <ActivityIndicator size="small" color={COLORS.white} />
                <Text style={styles.saveBtnText}>Queueing...</Text>
              </>
            ) : (
              <>
                <Ionicons name="bookmark" size={18} color={COLORS.white} />
                <Text style={styles.saveBtnText}>
                  {isMulti
                    ? `Queue All ${detectedUrls.length} Links`
                    : 'Save & Queue Summary'}
                </Text>
              </>
            )}
          </Pressable>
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
    paddingBottom: SPACING.xl,
    maxHeight: '90%',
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
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    marginBottom: 6,
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: SPACING.md,
    marginBottom: 6,
  },
  multiBadge: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  multiBadgeText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  multiHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.md,
    padding: 10,
    marginTop: 8,
  },
  multiHintText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 17,
  },
  inputWithAction: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingRight: 6,
    paddingTop: 2,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  multiline: {
    minHeight: 74,
  },
  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    marginTop: 6,
  },
  pasteBtnText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  inlineLinkText: {
    color: COLORS.accent,
    fontSize: 12.5,
    fontWeight: '700',
  },
  dropZone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  dropZoneText: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  thumbRow: {
    flexDirection: 'row',
    marginVertical: 4,
  },
  thumbWrap: {
    width: 82,
    height: 82,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    marginRight: 8,
    backgroundColor: COLORS.bg,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  removeThumb: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.72)',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    marginTop: SPACING.sm,
  },
  saveBtnDisabled: {
    opacity: 0.7,
  },
  saveBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
