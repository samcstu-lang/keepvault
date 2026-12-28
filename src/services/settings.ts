import * as SecureStore from 'expo-secure-store';

const KEYS = {
  geminiApiKey: 'keepvault_gemini_api_key',
  youtubeApiKey: 'keepvault_youtube_api_key',
  googleClientId: 'keepvault_google_oauth_client_id',
  googleAccessToken: 'keepvault_google_access_token',
  googleTokenExpiresAt: 'keepvault_google_token_expires_at',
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

export const getGoogleClientId = () => getSecret(KEYS.googleClientId);
export const setGoogleClientId = (val: string | null) => setSecret(KEYS.googleClientId, val);

export async function getStoredGoogleToken(): Promise<{
  accessToken: string | null;
  isExpired: boolean;
}> {
  const token = await getSecret(KEYS.googleAccessToken);
  const expStr = await getSecret(KEYS.googleTokenExpiresAt);
  const exp = expStr ? Number(expStr) : 0;
  return {
    accessToken: token,
    isExpired: !token || !exp || Date.now() >= exp - 30_000,
  };
}

export async function setStoredGoogleToken(
  accessToken: string | null,
  expiresInSec?: number
): Promise<void> {
  if (!accessToken) {
    await setSecret(KEYS.googleAccessToken, null);
    await setSecret(KEYS.googleTokenExpiresAt, null);
    return;
  }
  const expiresAt = Date.now() + (expiresInSec ?? 3500) * 1000;
  await setSecret(KEYS.googleAccessToken, accessToken);
  await setSecret(KEYS.googleTokenExpiresAt, String(expiresAt));
}
