import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

let configured = false;

export function ensureGoogleSignInConfigured(): void {
  if (configured) return;
  GoogleSignin.configure({
    scopes: [DRIVE_FILE_SCOPE],
  });
  configured = true;
}

/** Opens the native Android Google Play Services account picker (no browser redirect / URI scheme!). */
export async function signInWithGoogleNative(): Promise<{
  email: string;
  accessToken: string;
} | null> {
  ensureGoogleSignInConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  try {
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      return null; // user cancelled
    }
    // Make sure drive.file scope is granted
    const scopes = response.data.scopes ?? [];
    if (!scopes.includes(DRIVE_FILE_SCOPE)) {
      await GoogleSignin.addScopes({ scopes: [DRIVE_FILE_SCOPE] });
    }
    const tokens = await GoogleSignin.getTokens();
    return {
      email: response.data.user.email,
      accessToken: tokens.accessToken,
    };
  } catch (err) {
    if (isErrorWithCode(err)) {
      if (err.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (err.code === statusCodes.IN_PROGRESS) {
        throw new Error('Google sign-in is already in progress.');
      }
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Google Play Services is unavailable or needs an update.');
      }
      if (err.code === '10' || err.code === 'DEVELOPER_ERROR') {
        throw new Error(
          'Google Sign-In DEVELOPER_ERROR (code 10): double-check that your Google Cloud Android OAuth Client uses package "com.keepvault.app" and the exact SHA-1 fingerprint from "eas credentials".'
        );
      }
    }
    throw err;
  }
}

/** Returns a fresh Google Drive access token silently if signed in. */
export async function getFreshGoogleAccessToken(): Promise<string> {
  ensureGoogleSignInConfigured();
  try {
    const hasPrev = GoogleSignin.hasPreviousSignIn();
    if (!hasPrev) {
      throw new Error('Please connect your Google account first.');
    }
    await GoogleSignin.signInSilently();
    const tokens = await GoogleSignin.getTokens();
    if (!tokens.accessToken) {
      throw new Error('Could not get a Google Drive access token. Try signing in again.');
    }
    return tokens.accessToken;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Please reconnect Google Drive.';
    throw new Error(`Google Drive session needs refresh: ${msg}`);
  }
}

export async function getSignedInGoogleEmail(): Promise<string | null> {
  ensureGoogleSignInConfigured();
  const current = GoogleSignin.getCurrentUser();
  if (current?.user?.email) return current.user.email;
  try {
    if (!GoogleSignin.hasPreviousSignIn()) return null;
    const silent = await GoogleSignin.signInSilently();
    return silent.type === 'success' ? silent.data.user.email : null;
  } catch {
    return null;
  }
}

export async function signOutGoogleNative(): Promise<void> {
  ensureGoogleSignInConfigured();
  try {
    await GoogleSignin.signOut();
  } catch {
    // ignore sign out error
  }
}
