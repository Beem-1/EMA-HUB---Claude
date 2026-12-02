import { Stack, useRouter, useSegments } from 'expo-router';
import '../utils/i18n';
import React, { useEffect, useState } from 'react';
import { Platform, View, StyleSheet, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { BRAND } from '../constants/brand';
import { ThemeProvider } from '../constants/ThemeContext';

const WEB_FONT_CSS = `
@font-face {
  font-family: 'Red Hat Display';
  font-style: normal;
  font-display: swap;
  font-weight: 300 900;
  src: url('/fonts/red-hat-display-latin-ext-wght-normal.woff2') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'Red Hat Display';
  font-style: normal;
  font-display: swap;
  font-weight: 300 900;
  src: url('/fonts/red-hat-display-latin-wght-normal.woff2') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'Red Hat Text';
  font-style: normal;
  font-display: swap;
  font-weight: 300 700;
  src: url('/fonts/red-hat-text-latin-ext-wght-normal.woff2') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'Red Hat Text';
  font-style: normal;
  font-display: swap;
  font-weight: 300 700;
  src: url('/fonts/red-hat-text-latin-wght-normal.woff2') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'Red Hat Mono';
  font-style: normal;
  font-display: swap;
  font-weight: 300 700;
  src: url('/fonts/red-hat-mono-latin-ext-wght-normal.woff2') format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'Red Hat Mono';
  font-style: normal;
  font-display: swap;
  font-weight: 300 700;
  src: url('/fonts/red-hat-mono-latin-wght-normal.woff2') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
body {
  background-color: ${BRAND.colors.frameEdge};
  font-family: 'Red Hat Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}
`;

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const segments = useSegments();
  const router = useRouter();
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      if (!document.getElementById('ema-redhat-fonts')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'ema-redhat-fonts';
        styleEl.textContent = WEB_FONT_CSS;
        document.head.appendChild(styleEl);
      }
    }
  }, []);

  useEffect(() => {
    async function checkAuth() {
      try {
        const code = await AsyncStorage.getItem('participant_code');
        const inAppGroup = segments[0] === '(app)';
        const isSessionDate = segments[0] === 'session-date';
        const isPrivacy = segments[0] === 'privacy';

        if (!code && (inAppGroup || isSessionDate)) {
          router.replace('/login');
        } else if (code && !inAppGroup && !isSessionDate && !isPrivacy) {
          router.replace('/(app)');
        }
      } catch (e) {
        console.error('Failed to read auth state', e);
      } finally {
        setIsReady(true);
      }
    }

    checkAuth();
  }, [segments, router]);

  if (!isReady) return null;

  const isWideWeb = Platform.OS === 'web' && width >= 540;

  return (
    <ThemeProvider>
      <View style={[styles.outerBackdrop, isWideWeb && styles.outerBackdropWide]}>
        <StatusBar style="dark" />
        <View style={[styles.appViewport, isWideWeb && styles.appViewportWide]}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
      </View>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  outerBackdrop: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  outerBackdropWide: {
    backgroundColor: BRAND.colors.frame,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: BRAND.space[5],
    paddingHorizontal: BRAND.space[4],
  },
  appViewport: {
    flex: 1,
    width: '100%',
    backgroundColor: BRAND.colors.canvas,
    overflow: 'hidden',
  },
  appViewportWide: {
    maxWidth: 440,
    maxHeight: 880,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    shadowColor: BRAND.colors.shadow,
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.16,
    shadowRadius: 40,
    elevation: 12,
  },
});
