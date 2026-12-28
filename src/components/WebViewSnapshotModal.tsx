import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import ViewShot, { ViewShotRef } from 'react-native-view-shot';
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import { COLORS, RADIUS, SPACING } from '../theme';
import { getHostname } from '../utils/url';

interface WebViewSnapshotModalProps {
  visible: boolean;
  url: string;
  onClose: () => void;
  onCapturedScreenshot: (localUri: string) => Promise<void>;
  onCapturedText: (text: string) => Promise<void>;
}

const EXTRACT_VISIBLE_TEXT_JS = `
(function() {
  try {
    var title = document.title || '';
    var text = (document.body && document.body.innerText) ? document.body.innerText : '';
    var trimmed = text.replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 6000);
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'page_text', title: title, text: trimmed }));
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'page_text_error', error: String(e) }));
  }
})();
true;
`;

export function WebViewSnapshotModal({
  visible,
  url,
  onClose,
  onCapturedScreenshot,
  onCapturedText,
}: WebViewSnapshotModalProps) {
  const webViewRef = useRef<WebView<{}> | null>(null);
  const viewShotRef = useRef<ViewShotRef | null>(null);
  const [loading, setLoading] = useState(true);
  const [snapping, setSnapping] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(url);

  const handleSnap = async () => {
    if (!viewShotRef.current?.capture) return;
    setSnapping(true);
    try {
      const uri = await viewShotRef.current.capture();
      if (uri) {
        await onCapturedScreenshot(uri);
        Alert.alert('Screenshot saved', 'Saved permanently to this post in KeepVault.');
      }
    } catch (err) {
      Alert.alert(
        'Snapshot failed',
        err instanceof Error ? err.message : 'Could not capture the current view.'
      );
    } finally {
      setSnapping(false);
    }
  };

  const handleGrabText = () => {
    webViewRef.current?.injectJavaScript(EXTRACT_VISIBLE_TEXT_JS);
  };

  const handleMessage = async (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'page_text' && data.text) {
        await onCapturedText(data.text);
        Alert.alert(
          'Text grabbed',
          'Added visible page text to this post. Tap "Re-summarize with AI" in details to summarize it.'
        );
      } else if (data.type === 'page_text_error') {
        Alert.alert('Could not grab text', data.error || 'Unknown error');
      }
    } catch {
      // Ignore unrelated WebView messages
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </Pressable>
          <View style={styles.urlBox}>
            <Ionicons name="lock-closed" size={12} color={COLORS.textMuted} />
            <Text style={styles.urlText} numberOfLines={1}>
              {getHostname(currentUrl || url)}
            </Text>
          </View>
          <Pressable
            onPress={() => webViewRef.current?.goBack()}
            disabled={!canGoBack}
            hitSlop={10}
            style={[styles.iconBtn, !canGoBack && { opacity: 0.35 }]}
          >
            <Ionicons name="chevron-back" size={20} color={COLORS.text} />
          </Pressable>
          <Pressable
            onPress={() => webViewRef.current?.reload()}
            hitSlop={10}
            style={styles.iconBtn}
          >
            <Ionicons name="refresh" size={19} color={COLORS.text} />
          </Pressable>
        </View>

        <View style={styles.tipBar}>
          <Ionicons name="information-circle-outline" size={14} color={COLORS.accent} />
          <Text style={styles.tipText}>
            Log in once if needed (cookies stay on your phone), then tap Snap to save forever.
          </Text>
        </View>

        <View style={styles.webWrap}>
          <ViewShot
            ref={viewShotRef}
            style={styles.viewShot}
            options={{ format: 'jpg', quality: 0.88 }}
          >
            <WebView
              ref={webViewRef}
              source={{ uri: url }}
              onLoadStart={() => setLoading(true)}
              onLoadEnd={() => setLoading(false)}
              onNavigationStateChange={(nav: WebViewNavigation) => {
                setCanGoBack(nav.canGoBack);
                setCurrentUrl(nav.url);
              }}
              onMessage={handleMessage}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              domStorageEnabled
              javaScriptEnabled
              style={styles.webview}
            />
          </ViewShot>
          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color={COLORS.accent} />
            </View>
          )}
        </View>

        <View style={styles.bottomBar}>
          <Pressable style={styles.textBtn} onPress={handleGrabText}>
            <Ionicons name="document-text-outline" size={18} color={COLORS.text} />
            <Text style={styles.textBtnLabel}>Grab Text</Text>
          </Pressable>

          <Pressable
            style={[styles.snapBtn, snapping && { opacity: 0.7 }]}
            onPress={handleSnap}
            disabled={snapping}
          >
            {snapping ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="camera" size={18} color={COLORS.white} />
            )}
            <Text style={styles.snapBtnLabel}>
              {snapping ? 'Capturing...' : 'Snap Screenshot'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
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
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
  },
  urlBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  urlText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  tipBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  tipText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 11.5,
  },
  webWrap: {
    flex: 1,
    position: 'relative',
  },
  viewShot: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,14,20,0.45)',
  },
  bottomBar: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  textBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
  },
  textBtnLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  snapBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
  },
  snapBtnLabel: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
