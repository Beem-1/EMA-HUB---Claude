import React, { useEffect, useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Text, TextInput } from '../components/AppText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Feather } from '@expo/vector-icons';
import Svg, { Circle, Line } from 'react-native-svg';
import { supabase } from '../utils/supabase';
import { registerWebPush } from '../utils/webPush';
import { BRAND } from '../constants/brand';
import { useTenantTheme } from '../constants/ThemeContext';

function SunburstMark() {
  const rays = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  return (
    <Svg width={34} height={34} viewBox="0 0 36 36">
      <Circle cx="18" cy="18" r="17" stroke={BRAND.colors.ink} strokeOpacity="0.16" strokeWidth="1.2" fill="none" />
      {rays.map((rad, idx) => {
        const rOuter = idx % 2 === 0 ? 14 : 11.5;
        const rInner = 5.5;
        const sin = Math.sin(rad);
        const cos = Math.cos(rad);
        return (
          <Line
            key={idx}
            x1={18 + rInner * sin}
            y1={18 - rInner * cos}
            x2={18 + rOuter * sin}
            y2={18 - rOuter * cos}
            stroke={BRAND.colors.ink}
            strokeWidth={idx % 2 === 0 ? '1.6' : '1.15'}
            strokeLinecap="round"
          />
        );
      })}
      <Circle cx="18" cy="18" r="3.4" fill={BRAND.colors.sage} />
    </Svg>
  );
}

export default function LoginScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { applyStudyTheme } = useTenantTheme();

  // Pre-fill study or participant code from Magic Join Link (?code=EXAMPLE-2027)
  useEffect(() => {
    let incoming = typeof params.code === 'string' ? params.code : '';
    if (!incoming && Platform.OS === 'web' && typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      incoming = qs.get('code') || '';
    }
    if (incoming.trim()) {
      setCode(incoming.trim().toUpperCase());
    }
  }, [params.code]);

  const handleLogin = async () => {
    setErrorText(null);
    if (code.trim().length < 5) {
      setErrorText(t('login.error_invalid_code_short'));
      return;
    }
    const upperCode = code.trim().toUpperCase();

    setLoading(true);

    const { data: studyRows } = await supabase.rpc('study_join_info', { p_code: upperCode });
    const studyData = Array.isArray(studyRows) && studyRows.length > 0 ? studyRows[0] : null;

    if (studyData) {
      await applyStudyTheme(studyData.theme, studyData.safety_config);
      setLoading(false);
      router.push({
        pathname: '/consent',
        params: {
          clinicCode: upperCode,
          studyId: studyData.id,
          consentVersion: studyData.consent_version || 'v1.0',
        },
      });
      return;
    }

    const { data: authData, error: authError } = await supabase.auth.signInAnonymously();
    if (authError || !authData?.user) {
      setLoading(false);
      setErrorText(t('login.error_auth_failed'));
      return;
    }

    const { data, error } = await supabase.rpc('link_anonymous_participant', {
      p_access_code: upperCode,
      p_auth_id: authData.user.id,
    });

    if (error || !data || !data.participant_id) {
      setLoading(false);
      setErrorText(t('login.error_invalid_code_long'));
      return;
    }

    if (data.language) {
      await i18n.changeLanguage(data.language);
    }

    try {
      await AsyncStorage.setItem('participant_code', upperCode);
      await AsyncStorage.setItem('participant_id', data.participant_id);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem('participant_id', data.participant_id);
      }
      if (Platform.OS === 'web') {
        await registerWebPush();
      }
      router.replace('/(app)');
    } catch {
      setErrorText(t('login.error_save_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Bar: Brand Mark + Pill Language Switcher */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <SunburstMark />
          <Text style={styles.brandName}>{BRAND.appName}</Text>
        </View>

        <View style={styles.toggleContainer}>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.toggleButton, i18n.language === 'fi' && styles.toggleButtonActive]}
            onPress={() => i18n.changeLanguage('fi')}
          >
            <Text style={[styles.toggleText, i18n.language === 'fi' && styles.toggleTextActive]}>FI</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.toggleButton, i18n.language === 'en' && styles.toggleButtonActive]}
            onPress={() => i18n.changeLanguage('en')}
          >
            <Text style={[styles.toggleText, i18n.language === 'en' && styles.toggleTextActive]}>EN</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Bento Onboarding Card */}
      <View style={styles.card}>
        <View style={styles.privacyChip}>
          <Feather name="shield" size={13} color={BRAND.colors.sageDeep} />
          <Text style={styles.privacyChipText}>{BRAND.privacyBadge}</Text>
        </View>

        <Text style={styles.title}>{t('login.welcome')}</Text>
        <Text style={styles.subtitle}>{t('login.subtitle')}</Text>

        <TextInput
          style={styles.input}
          placeholder="EXAMPLE-2027"
          placeholderTextColor={BRAND.colors.inkMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          value={code}
          onChangeText={(val) => {
            setCode(val);
            if (errorText) setErrorText(null);
          }}
          editable={!loading}
          returnKeyType="go"
          onSubmitEditing={handleLogin}
          blurOnSubmit
        />

        {errorText && (
          <View style={styles.errorBanner}>
            <Feather name="alert-circle" size={15} color={BRAND.colors.danger} />
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}

        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.button, loading && { opacity: 0.7 }]}
          onPress={handleLogin}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.buttonText}>{t('login.button')}</Text>
              <Feather name="arrow-right" size={17} color="#FFFFFF" />
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
    justifyContent: 'space-between',
    padding: 24,
    paddingTop: 32,
    paddingBottom: 36,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandName: {
    fontSize: 19,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: BRAND.colors.surface,
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  toggleButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  toggleButtonActive: {
    backgroundColor: BRAND.colors.ink,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  toggleTextActive: {
    color: '#FFFFFF',
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    padding: 28,
    borderRadius: BRAND.radius.card,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    shadowColor: '#1A2414',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 3,
    marginVertical: 'auto' as any,
  },
  privacyChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND.colors.sageSubtle,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    marginBottom: 16,
  },
  privacyChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: BRAND.colors.ink,
    marginBottom: 8,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  subtitle: {
    fontSize: 15,
    color: BRAND.colors.inkSecondary,
    marginBottom: 24,
    lineHeight: 23,
  },
  input: {
    backgroundColor: BRAND.colors.surfaceMuted,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: BRAND.radius.md,
    fontSize: 17,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    marginBottom: 16,
    letterSpacing: 1.5,
    fontWeight: '600',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.mono : undefined,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BRAND.colors.dangerBg,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  errorText: {
    color: BRAND.colors.danger,
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  button: {
    backgroundColor: BRAND.colors.ink,
    paddingVertical: 16,
    paddingHorizontal: 22,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
