import { Stack, useRouter, useSegments } from 'expo-router';
import '../utils/i18n';
import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    async function checkAuth() {
      try {
        const code = await AsyncStorage.getItem('participant_code');
        const inAppGroup = segments[0] === '(app)';
        const isSessionDate = segments[0] === 'session-date';
        
        if (!code && (inAppGroup || isSessionDate)) {
          router.replace('/login');
        } else if (code && !inAppGroup && !isSessionDate) {
          router.replace('/(app)');
        }
      } catch (e) {
        console.error('Failed to read auth state', e);
      } finally {
        setIsReady(true);
      }
    }
    
    // Check auth on mount or when segments change
    if (segments.length > 0) {
       checkAuth();
    } else {
       // if we are at root level (just started) we trigger it anyway
       checkAuth();
    }
  }, [segments]);

  if (!isReady) return null;

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
