import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

// Use localStorage on web, AsyncStorage on native (lazy-loaded to avoid SSR crash)
let storage: any;
if (Platform.OS === 'web') {
  storage = typeof window !== 'undefined' ? window.localStorage : undefined;
} else {
  // Lazy require to avoid window reference during web SSR
  storage = require('@react-native-async-storage/async-storage').default;
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: typeof window !== 'undefined',
    detectSessionInUrl: false,
  },
});
