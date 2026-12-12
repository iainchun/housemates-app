import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { captchaSiteKey, getCaptchaToken } from './captcha';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = !!url && !!key && !url.includes('YOUR-PROJECT');

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Only refresh the session while the app is in the foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** Every phone gets an anonymous account the first time it opens the app. */
let signingIn: Promise<string> | null = null;
export function ensureSignedIn(): Promise<string> {
  // Shared, so two loads at once can't create two accounts.
  signingIn ??= signIn().finally(() => { signingIn = null; });
  return signingIn;
}

async function signIn(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  // Only new accounts need the check; saved sessions refresh without it.
  const captchaToken = captchaSiteKey ? await getCaptchaToken() : undefined;
  const { data: signed, error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
  if (error || !signed.user) throw error ?? new Error('Could not sign in');
  return signed.user.id;
}
