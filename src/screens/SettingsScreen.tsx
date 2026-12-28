import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAccent } from '../context/AccentContext';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import {
  exportLocalBackupZip,
  pickAndRestoreLocalBackup,
} from '../services/backup';
import { updatePreferences } from '../services/db';
import { testGeminiConnection } from '../services/gemini';
import {
  sendTestDigestNotification,
  syncDigestReminder,
} from '../services/reminders';
import {
  getGeminiApiKey,
  getYouTubeApiKey,
  setGeminiApiKey,
  setYouTubeApiKey,
} from '../services/settings';
import { ALL_ACCENTS, COLORS, RADIUS, SPACING } from '../theme';
import {
  AccentId,
  AppPreferences,
  GeminiModelId,
  ReminderFrequency,
  VaultStats,
} from '../types';
import { formatBytes, formatRelativeTime } from '../utils/url';

const MODEL_OPTIONS: Array<{ id: GeminiModelId; label: string; desc: string }> = [
  { id: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite', desc: 'Fast default' },
  { id: 'gemini-3.1-flash-lite', label: '3.1 Flash-Lite', desc: 'Ultra fast' },
  { id: 'gemini-helium', label: 'Gemini Helium', desc: 'Deepest' },
];

interface SettingsScreenProps {
  stats: VaultStats;
  storageBytes: number;
  prefs: AppPreferences;
  onPrefsChange: (next: AppPreferences) => void;
  onKeysChanged: () => void;
  onDataRestored: () => Promise<void>;
}

export function SettingsScreen({
  stats,
  storageBytes,
  prefs,
  onPrefsChange,
  onKeysChanged,
  onDataRestored,
}: SettingsScreenProps) {
  const accent = useAccent();
  const keyboardHeight = useKeyboardHeight();
  const [geminiKey, setGeminiKeyInput] = useState('');
  const [ytKey, setYtKeyInput] = useState('');
  const [testingAi, setTestingAi] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setGeminiKeyInput((await getGeminiApiKey()) ?? '');
      setYtKeyInput((await getYouTubeApiKey()) ?? '');
    })();
  }, []);

  const handleSaveGeminiKey = async () => {
    await setGeminiApiKey(geminiKey);
    onKeysChanged();
    Alert.alert(
      'Saved',
      geminiKey.trim()
        ? 'Gemini API key saved securely on device.'
        : 'Gemini API key cleared.'
    );
  };

  const handleTestGemini = async () => {
    await setGeminiApiKey(geminiKey);
    onKeysChanged();
    setTestingAi(true);
    try {
      const reply = await testGeminiConnection(prefs.geminiModel);
      Alert.alert('Gemini Connected!', `Model responded: ${reply}`);
    } catch (err) {
      Alert.alert(
        'Connection failed',
        err instanceof Error ? err.message : 'Check your API key.'
      );
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveYouTubeKey = async () => {
    await setYouTubeApiKey(ytKey);
    Alert.alert(
      'Saved',
      ytKey.trim()
        ? 'YouTube API key saved! New YouTube links will auto-fetch top comments.'
        : 'YouTube API key cleared.'
    );
  };

  const handleToggleAutoSummarize = async (value: boolean) => {
    const next = await updatePreferences({ autoSummarize: value });
    onPrefsChange(next);
  };

  const handleSelectModel = async (model: GeminiModelId) => {
    const next = await updatePreferences({ geminiModel: model });
    onPrefsChange(next);
  };

  const handleSelectAccent = async (accentId: AccentId) => {
    const next = await updatePreferences({ accentId });
    onPrefsChange(next);
  };

  const handleToggleReminders = async (enabled: boolean) => {
    const res = await syncDigestReminder(enabled, prefs.reminderFrequency ?? 'weekly');
    if (enabled && !res.granted) {
      Alert.alert(
        'Notifications blocked',
        'Enable notifications for KeepVault in Android Settings to receive digest reminders.'
      );
      return;
    }
    const next = await updatePreferences({ remindersEnabled: enabled });
    onPrefsChange(next);
  };

  const handleSelectFrequency = async (frequency: ReminderFrequency) => {
    const next = await updatePreferences({ reminderFrequency: frequency });
    onPrefsChange(next);
    if (prefs.remindersEnabled) {
      await syncDigestReminder(true, frequency);
    }
  };

  const handleTestNotification = async () => {
    const ok = await sendTestDigestNotification();
    if (!ok) {
      Alert.alert('Permission needed', 'Allow notification permission first.');
    } else {
      Alert.alert('Test scheduled', 'A sample digest reminder will arrive in ~2 seconds!');
    }
  };

  const handleLocalExport = async () => {
    setBusyAction('Building backup ZIP...');
    try {
      const res = await exportLocalBackupZip();
      const updated = await updatePreferences({ lastLocalBackupAt: Date.now() });
      onPrefsChange(updated);
      Alert.alert(
        'Backup Ready',
        `Packaged ${res.itemCount} posts and ${res.mediaCount} screenshots into ${res.filename}. Save it to Files, Google Drive, or anywhere you like!`
      );
    } catch (err) {
      Alert.alert(
        'Export failed',
        err instanceof Error ? err.message : 'Could not create backup.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLocalRestore = async () => {
    setBusyAction('Restoring from ZIP...');
    try {
      const res = await pickAndRestoreLocalBackup();
      if (!res) return;
      await onDataRestored();
      Alert.alert(
        'Restore Complete!',
        `Added ${res.added} new posts, updated ${res.updated}, and restored ${res.mediaRestored} screenshots.`
      );
    } catch (err) {
      Alert.alert(
        'Restore failed',
        err instanceof Error ? err.message : 'Invalid backup archive.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.screenTitle}>Backup & AI</Text>
      <Text style={styles.screenSubtitle}>
        100% local & private — your own API key, zero account login
      </Text>

      {/* Vault Stats */}
      <View style={styles.statsGrid}>
        <StatBox label="Saved" value={String(stats.totalItems)} icon="bookmark" color={accent.color} />
        <StatBox label="AI Summaries" value={String(stats.summarized)} icon="sparkles" color={COLORS.success} />
        <StatBox label="Snapshots" value={String(stats.totalImages)} icon="images" color="#F472B6" />
        <StatBox label="Disk Used" value={formatBytes(storageBytes)} icon="folder" color={COLORS.warning} />
      </View>

      {busyAction && (
        <View
          style={[
            styles.busyBanner,
            { backgroundColor: accent.soft, borderColor: accent.border },
          ]}
        >
          <ActivityIndicator size="small" color={accent.color} />
          <Text style={styles.busyText}>{busyAction}</Text>
        </View>
      )}

      {/* Backup & Restore (ZIP) */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="archive" size={18} color={COLORS.success} />
          <Text style={styles.cardTitle}>Backup & Restore (ZIP)</Text>
        </View>
        <Text style={styles.helper}>
          No login required. Export a portable ZIP containing all posts, AI summaries, categories, collections & screenshots—save it to Files, Google Drive, or anywhere safe, and restore anytime on a new phone.
        </Text>

        <View style={styles.btnRow}>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent.color }]}
            onPress={handleLocalExport}
            disabled={Boolean(busyAction)}
          >
            <Ionicons name="archive-outline" size={16} color={accent.onAccent} />
            <Text style={[styles.primaryBtnText, { color: accent.onAccent }]}>
              Export ZIP
            </Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={handleLocalRestore}
            disabled={Boolean(busyAction)}
          >
            <Ionicons name="download-outline" size={16} color={COLORS.text} />
            <Text style={styles.secondaryBtnText}>Restore ZIP</Text>
          </Pressable>
        </View>

        {prefs.lastLocalBackupAt && (
          <Text style={styles.footnote}>
            Last ZIP backup: {formatRelativeTime(prefs.lastLocalBackupAt)}
          </Text>
        )}
      </View>

      {/* AMOLED Appearance & Accent Color Picker */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="color-palette" size={18} color={accent.color} />
          <Text style={styles.cardTitle}>AMOLED Appearance</Text>
        </View>
        <Text style={styles.helper}>
          Pure #000000 AMOLED black background with your custom accent color everywhere.
        </Text>
        <View style={styles.accentRow}>
          {ALL_ACCENTS.map((preset) => {
            const active = prefs.accentId === preset.id;
            return (
              <Pressable
                key={preset.id}
                style={[
                  styles.accentSwatchWrap,
                  active && { borderColor: preset.color },
                ]}
                onPress={() => handleSelectAccent(preset.id)}
              >
                <View
                  style={[styles.accentSwatch, { backgroundColor: preset.color }]}
                >
                  {active && (
                    <Ionicons
                      name="checkmark"
                      size={16}
                      color={preset.onAccent}
                    />
                  )}
                </View>
                <Text
                  style={[
                    styles.accentLabel,
                    active && { color: preset.color, fontWeight: '800' },
                  ]}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Default Dashboard View</Text>
            <Text style={styles.switchSub}>Switch between detailed List cards or compact 2-column Grid</Text>
          </View>
          <View style={styles.viewTogglePill}>
            <Pressable
              style={[
                styles.viewToggleOpt,
                prefs.viewMode === 'list' && { backgroundColor: accent.color },
              ]}
              onPress={async () => {
                onPrefsChange(await updatePreferences({ viewMode: 'list' }));
              }}
            >
              <Ionicons
                name="list"
                size={15}
                color={prefs.viewMode === 'list' ? accent.onAccent : COLORS.textMuted}
              />
            </Pressable>
            <Pressable
              style={[
                styles.viewToggleOpt,
                prefs.viewMode === 'grid' && { backgroundColor: accent.color },
              ]}
              onPress={async () => {
                onPrefsChange(await updatePreferences({ viewMode: 'grid' }));
              }}
            >
              <Ionicons
                name="grid"
                size={14}
                color={prefs.viewMode === 'grid' ? accent.onAccent : COLORS.textMuted}
              />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Revisiting Reminders / Digest */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="notifications" size={18} color={accent.color} />
          <Text style={styles.cardTitle}>Revisiting Reminders</Text>
        </View>
        <Text style={styles.helper}>
          Periodic local notifications that resurface older forgotten saves so you actually use them.
        </Text>
        <View style={[styles.switchRow, { marginTop: 0, paddingTop: 0, borderTopWidth: 0 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Enable Digest Notifications</Text>
            <Text style={styles.switchSub}>Runs locally on device — zero server needed</Text>
          </View>
          <Switch
            value={Boolean(prefs.remindersEnabled)}
            onValueChange={handleToggleReminders}
            trackColor={{ false: COLORS.borderStrong, true: accent.color }}
            thumbColor={COLORS.white}
          />
        </View>
        <Text style={styles.subHeading}>Frequency</Text>
        <View style={styles.modelRow}>
          {(
            [
              { id: 'daily', label: 'Daily' },
              { id: 'every3days', label: 'Every 3 days' },
              { id: 'weekly', label: 'Weekly' },
            ] as Array<{ id: ReminderFrequency; label: string }>
          ).map((opt) => {
            const active = (prefs.reminderFrequency ?? 'weekly') === opt.id;
            return (
              <Pressable
                key={opt.id}
                style={[
                  styles.modelChip,
                  active && {
                    backgroundColor: accent.color,
                    borderColor: accent.color,
                  },
                ]}
                onPress={() => handleSelectFrequency(opt.id)}
              >
                <Text
                  style={[
                    styles.modelLabel,
                    active && { color: accent.onAccent },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          style={[styles.secondaryBtnFull, { marginTop: 10 }]}
          onPress={handleTestNotification}
        >
          <Text style={styles.secondaryBtnText}>Send Test Notification</Text>
        </Pressable>
      </View>

      {/* Gemini AI */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="sparkles" size={18} color={accent.color} />
          <Text style={styles.cardTitle}>Gemini AI Summarizer</Text>
        </View>
        <Text style={styles.helper}>
          Runs directly from your phone using your own Gemini API key (stored encrypted on device). Reads captions, comments & screenshots together and auto-assigns categories.
        </Text>

        <TextInput
          style={styles.input}
          value={geminiKey}
          onChangeText={setGeminiKeyInput}
          placeholder="Paste Gemini API key (AIza...)"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <View style={styles.btnRow}>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent.color }]}
            onPress={handleSaveGeminiKey}
          >
            <Text style={[styles.primaryBtnText, { color: accent.onAccent }]}>
              Save Key
            </Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={handleTestGemini}
            disabled={testingAi}
          >
            {testingAi ? (
              <ActivityIndicator size="small" color={COLORS.text} />
            ) : (
              <Text style={styles.secondaryBtnText}>Test</Text>
            )}
          </Pressable>
        </View>

        <Pressable
          style={styles.linkRow}
          onPress={() => Linking.openURL('https://aistudio.google.com/apikey')}
        >
          <Ionicons name="open-outline" size={14} color={accent.color} />
          <Text style={[styles.linkText, { color: accent.color }]}>
            Get a free Gemini API key in Google AI Studio
          </Text>
        </Pressable>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Auto-summarize in background</Text>
            <Text style={styles.switchSub}>Queue summaries automatically as you share links</Text>
          </View>
          <Switch
            value={prefs.autoSummarize}
            onValueChange={handleToggleAutoSummarize}
            trackColor={{ false: COLORS.borderStrong, true: accent.color }}
            thumbColor={COLORS.white}
          />
        </View>

        <Text style={styles.subHeading}>Model (switch anytime for speed vs depth)</Text>
        <View style={styles.modelRow}>
          {MODEL_OPTIONS.map((opt) => {
            const active = prefs.geminiModel === opt.id;
            return (
              <Pressable
                key={opt.id}
                style={[
                  styles.modelChip,
                  active && {
                    backgroundColor: accent.color,
                    borderColor: accent.color,
                  },
                ]}
                onPress={() => handleSelectModel(opt.id)}
              >
                <Text
                  style={[
                    styles.modelLabel,
                    active && { color: accent.onAccent },
                  ]}
                >
                  {opt.label}
                </Text>
                <Text
                  style={[
                    styles.modelDesc,
                    active && { color: accent.onAccent, opacity: 0.85 },
                  ]}
                >
                  {opt.desc}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Optional YouTube Comments Key */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="logo-youtube" size={18} color="#F87171" />
          <Text style={styles.cardTitle}>YouTube Comments (Optional)</Text>
        </View>
        <Text style={styles.helper}>
          Thumbnails & titles always work without a key. Add a free YouTube Data API v3 key to automatically pull top comments + full descriptions!
        </Text>
        <TextInput
          style={styles.input}
          value={ytKey}
          onChangeText={setYtKeyInput}
          placeholder="Paste YouTube Data API v3 key (optional)"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <Pressable style={styles.secondaryBtnFull} onPress={handleSaveYouTubeKey}>
          <Text style={styles.secondaryBtnText}>Save YouTube Key</Text>
        </Pressable>
      </View>

      <View style={{ height: keyboardHeight > 0 ? keyboardHeight + 48 : 48 }} />
    </ScrollView>
  );
}

function StatBox({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}) {
  return (
    <View style={styles.statBox}>
      <Ionicons name={icon} size={17} color={color} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: SPACING.lg,
  },
  screenTitle: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  screenSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    marginTop: 2,
    marginBottom: SPACING.lg,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.md,
  },
  statBox: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 3,
  },
  statValue: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  busyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: SPACING.md,
  },
  busyText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  helper: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  subHeading: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: SPACING.sm,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    fontSize: 13.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
  },
  secondaryBtnFull: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  linkText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  switchTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  switchSub: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  viewTogglePill: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.pill,
    padding: 3,
    gap: 2,
  },
  viewToggleOpt: {
    width: 32,
    height: 28,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  accentSwatchWrap: {
    width: '31%',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  accentSwatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentLabel: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  modelRow: {
    flexDirection: 'row',
    gap: 6,
  },
  modelChip: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 9,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  modelLabel: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  modelDesc: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    marginTop: 2,
    textAlign: 'center',
  },
  footnote: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 8,
  },
});
