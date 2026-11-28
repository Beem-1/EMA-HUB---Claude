import { Platform } from 'react-native';
import { supabase } from '../utils/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The public half of the web push key pair; the push scheduler holds the
// private half. Set at build time (netlify.toml / .env).
const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY || '';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerWebPush() {
  if (Platform.OS !== 'web') return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!VAPID_PUBLIC_KEY) {
    console.warn('Web push is not configured: EXPO_PUBLIC_VAPID_PUBLIC_KEY is not set.');
    return;
  }

  try {
    // Request notification permission IMMEDIATELY to retain iOS user gesture context
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      console.log('Web push permission denied');
      return;
    }

    // Register service worker
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    // Subscribe to push
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });

    const subscriptionJSON = subscription.toJSON();

    // Get participant ID (check multiple storage key formats)
    const pId = localStorage.getItem('participant_id') 
      || localStorage.getItem('__EXPO_AsyncStorage_participant_id')
      || (() => {
        // Scan all localStorage keys for participant_id
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.includes('participant_id')) {
            return localStorage.getItem(key);
          }
        }
        return null;
      })();
    
    if (!pId) {
      console.log('Web push: No participant_id found in storage');
      return;
    }

    console.log('Web push: Saving subscription for participant', pId);

    // Save to Supabase using the new RPC to ensure uniqueness across participants
    await supabase.rpc('set_web_push_subscription', {
      p_participant_id: pId,
      p_subscription: subscriptionJSON
    });

    console.log('Web push subscription saved successfully');
  } catch (err) {
    console.error('Failed to register web push:', err);
  }
}
