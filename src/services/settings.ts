import * as SecureStore from 'expo-secure-store';

const KEYS = {
  geminiApiKey: 'keepvault_gemini_api_key',
  youtubeApiKey: 'keepvault_youtube_api_key',
};

async function getSecret(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setSecret(key: string, value: string | null): Promise<void> {
  try {
    if (!value || !value.trim()) {
      await SecureStore.deleteItemAsync(key);
    } else {
      await SecureStore.setItemAsync(key, value.trim());
    }
  } catch {
    // SecureStore unavailable on web fallback
  }
}

export const getGeminiApiKey = () => getSecret(KEYS.geminiApiKey);
export const setGeminiApiKey = (val: string | null) => setSecret(KEYS.geminiApiKey, val);

export const getYouTubeApiKey = () => getSecret(KEYS.youtubeApiKey);
export const setYouTubeApiKey = (val: string | null) => setSecret(KEYS.youtubeApiKey, val);
