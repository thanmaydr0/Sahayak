import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import 'react-native-url-polyfill/auto';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

const isWebServer = Platform.OS === 'web' && typeof window === 'undefined';
const authStorage = {
  getItem: (key: string) => isWebServer ? Promise.resolve(null) : AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => isWebServer ? Promise.resolve() : AsyncStorage.setItem(key, value),
  removeItem: (key: string) => isWebServer ? Promise.resolve() : AsyncStorage.removeItem(key),
};

export const supabase = createClient(
  supabaseUrl || 'https://missing-project.supabase.co',
  supabasePublishableKey || 'missing-publishable-key',
  {
    auth: {
      storage: authStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);
