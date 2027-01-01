import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform as RNPlatform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlatformBadge } from '../components/PlatformBadge';
import { useAccent } from '../context/AccentContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { askVaultWithGemini } from '../services/vaultChat';
import { COLORS, RADIUS, SPACING } from '../theme';
import { AskAiMessage, GeminiModelId, SavedItem } from '../types';
import { generateId } from '../utils/url';

const STARTER_PROMPTS = [
  'Which AI tools or websites did I save?',
  'Show me all GitHub repos I bookmarked',
  'What useful tutorials or tricks do I have?',
  'Any tools mentioned in comments?',
];

interface AskAiScreenProps {
  items: SavedItem[];
  messages: AskAiMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<AskAiMessage[]>>;
  input: string;
  onInputChange: (text: string) => void;
  geminiModel: GeminiModelId;
  hasGeminiKey: boolean;
  onOpenItem: (item: SavedItem, deck: SavedItem[]) => void;
  onSaveResultsToFolder: (itemIds: string[], suggestedName?: string) => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

export function AskAiScreen({
  items,
  messages,
  onMessagesChange,
  input,
  onInputChange,
  geminiModel,
  hasGeminiKey,
  onOpenItem,
  onSaveResultsToFolder,
  onOpenSettings,
  onNotify,
}: AskAiScreenProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const [thinking, setThinking] = useState(false);

  const itemsById = useMemo(() => {
    const m = new Map<string, SavedItem>();
    for (const item of items) m.set(item.id, item);
    return m;
  }, [items]);

  const toTitleCase = (raw: string): string => {
    const clean = raw
      .replace(/[?!.,]+$/g, '')
      .replace(/^(show me|find|give me|list|what are|which)\s+/i, '')
      .trim()
      .slice(0, 32);
    if (!clean) return '';
    return clean.replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const handleAsk = async (questionRaw?: string) => {
    const question = (questionRaw ?? input).trim();
    if (!question || thinking) return;

    const userMsg: AskAiMessage = {
      id: generateId(),
      role: 'user',
      text: question,
      createdAt: Date.now(),
    };
    onMessagesChange((prev) => [...prev, userMsg]);
    onInputChange('');
    setThinking(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    try {
      const { answer, sourceIds } = await askVaultWithGemini(
        question,
        items,
        geminiModel
      );
      onMessagesChange((prev) => [
        ...prev,
        {
          id: generateId(),
          role: 'assistant',
          text: answer,
          sourceIds,
          createdAt: Date.now(),
        },
      ]);
    } catch (err) {
      onMessagesChange((prev) => [
        ...prev,
        {
          id: generateId(),
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Could not query your vault right now.',
          createdAt: Date.now(),
        },
      ]);
    } finally {
      setThinking(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  return (
    <View
      style={[
        styles.container,
        keyboardHeight > 0 && { paddingBottom: keyboardHeight },
      ]}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.screenTitle}>Ask Vault</Text>
          <Text style={styles.subtitle}>
            Chat with Gemini across your {items.length} saved posts
          </Text>
        </View>
        {messages.length > 0 && (
          <Pressable
            style={styles.clearBtn}
            onPress={() => {
              onMessagesChange([]);
              onNotify('Search cleared');
            }}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={17} color={COLORS.textMuted} />
          </Pressable>
        )}
      </View>

      {!hasGeminiKey && (
        <Pressable
          style={[
            styles.banner,
            { backgroundColor: accent.soft, borderColor: accent.border },
          ]}
          onPress={onOpenSettings}
        >
          <Ionicons name="key-outline" size={16} color={accent.color} />
          <Text style={styles.bannerText}>
            Add your Gemini API key in Backup & AI to chat with your vault.
          </Text>
          <Ionicons name="chevron-forward" size={15} color={accent.color} />
        </Pressable>
      )}

      <ScrollView
        ref={scrollRef}
        style={styles.chatArea}
        contentContainerStyle={styles.chatContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View
              style={[
                styles.heroIcon,
                { backgroundColor: accent.soft, borderColor: accent.border },
              ]}
            >
              <Ionicons name="sparkles" size={30} color={accent.color} />
            </View>
            <Text style={styles.heroTitle}>Find anything you saved</Text>
            <Text style={styles.heroSub}>
              Ask in plain English — like "which background remover did I save?" or "show me Android trick reels".
            </Text>

            <View style={styles.promptsWrap}>
              {STARTER_PROMPTS.map((p) => (
                <Pressable
                  key={p}
                  style={styles.promptChip}
                  onPress={() => handleAsk(p)}
                >
                  <Ionicons name="chatbubble-outline" size={13} color={accent.color} />
                  <Text style={styles.promptText}>{p}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          messages.map((msg, msgIndex) => {
            const isUser = msg.role === 'user';
            const sources = (msg.sourceIds ?? [])
              .map((id) => itemsById.get(id))
              .filter((x): x is SavedItem => Boolean(x));
            // Use the preceding user question as a smart default folder name suggestion
            const prevQuery =
              !isUser && msgIndex > 0 && messages[msgIndex - 1]?.role === 'user'
                ? toTitleCase(messages[msgIndex - 1].text)
                : '';

            return (
              <View
                key={msg.id}
                style={[styles.msgWrap, isUser ? styles.msgUserWrap : styles.msgAiWrap]}
              >
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: accent.color }
                      : {
                          backgroundColor: COLORS.surface,
                          borderWidth: 1,
                          borderColor: COLORS.border,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      isUser && { color: accent.onAccent, fontWeight: '600' },
                    ]}
                  >
                    {msg.text}
                  </Text>
                </View>

                {sources.length > 0 && (
                  <View style={styles.sourcesWrap}>
                    <View style={styles.sourcesHeader}>
                      <Text style={styles.sourcesLabel}>
                        Matched Saves ({sources.length})
                      </Text>
                      <Pressable
                        style={[
                          styles.saveAllBtn,
                          {
                            backgroundColor: accent.soft,
                            borderColor: accent.border,
                          },
                        ]}
                        onPress={() =>
                          onSaveResultsToFolder(
                            sources.map((s) => s.id),
                            prevQuery || undefined
                          )
                        }
                      >
                        <Ionicons
                          name="folder-open-outline"
                          size={13}
                          color={accent.color}
                        />
                        <Text
                          style={[styles.saveAllText, { color: accent.color }]}
                        >
                          Save {sources.length > 1 ? 'all' : ''} to Folder
                        </Text>
                      </Pressable>
                    </View>
                    {sources.map((src) => (
                      <Pressable
                        key={src.id}
                        style={[styles.sourceCard, { borderColor: accent.border }]}
                        onPress={() => onOpenItem(src, sources)}
                      >
                        <PlatformBadge platform={src.platform} compact />
                        <Text style={styles.sourceTitle} numberOfLines={1}>
                          {src.title}
                        </Text>
                        <Ionicons
                          name="chevron-forward"
                          size={15}
                          color={accent.color}
                        />
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            );
          })
        )}

        {thinking && (
          <View style={styles.thinkingRow}>
            <ActivityIndicator size="small" color={accent.color} />
            <Text style={styles.thinkingText}>Searching your vault...</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={onInputChange}
          placeholder="Ask about any saved link, tool, or video..."
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="send"
          onFocus={() =>
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 180)
          }
          onSubmitEditing={() => handleAsk()}
        />
        <Pressable
          style={[
            styles.sendBtn,
            { backgroundColor: accent.color },
            (!input.trim() || thinking) && { opacity: 0.45 },
          ]}
          onPress={() => handleAsk()}
          disabled={!input.trim() || thinking}
        >
          <Ionicons name="arrow-up" size={20} color={accent.onAccent} />
        </Pressable>
      </View>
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
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  screenTitle: {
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
  clearBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bannerText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingTop: 36,
    paddingHorizontal: SPACING.md,
  },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  heroTitle: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 6,
  },
  heroSub: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  promptsWrap: {
    width: '100%',
    gap: 8,
  },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  promptText: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '600',
  },
  msgWrap: {
    marginBottom: SPACING.md,
  },
  msgUserWrap: {
    alignItems: 'flex-end',
  },
  msgAiWrap: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '88%',
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
  },
  sourcesWrap: {
    marginTop: 8,
    width: '100%',
    gap: 6,
  },
  sourcesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sourcesLabel: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  saveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  saveAllText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  sourceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  sourceTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  thinkingText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.pill,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
