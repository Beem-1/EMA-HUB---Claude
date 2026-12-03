import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Text, TextInput } from '../components/AppText';
import { Button } from '../components/Button';
import { PressableScale } from '../components/PressableScale';
import { useToast } from '../components/SwipeToast';
import { supabase } from '../utils/supabase';
import { registerWebPush } from '../utils/webPush';
import { BRAND } from '../constants/brand';
import { useTenantTheme } from '../constants/ThemeContext';
import { EASE_OUT } from '../constants/motion';

function SunburstMark({ inkColor, sageColor }: { inkColor: string; sageColor: string }) {
  const rays = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  return (
    <Svg width={32} height={32} viewBox="0 0 36 36">
      <Circle
        cx="18"
        cy="18"
        r="17"
        stroke={inkColor}
        strokeOpacity="0.18"
        strokeWidth="1.2"
        fill="none"
      />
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
            stroke={inkColor}
            strokeWidth={idx % 2 === 0 ? '1.6' : '1.15'}
            strokeLinecap="round"
          />
        );
      })}
      <Circle cx="18" cy="18" r="3.4" fill={sageColor} />
    </Svg>
  );
}

/**
 * Extracts a clinic join code (e.g. HEL-2026, EXAMPLE-2027) or anonymous participant ID
 * (e.g. P-4082) out of a full pasted SMS or email message.
 */
export function extractStudyCode(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const match = text.match(/\b([A-Za-z]{2,14}-\d{2,8}|P-[A-Za-z0-9]{4,10}|[A-Za-z0-9]{3,10}-[A-Za-z0-9]{3,10})\b/);
  if (match) return match[1].toUpperCase();
  return text.replace(/\s+/g, '').toUpperCase();
}

function isPlausibleCode(code: string): boolean {
  const c = code.trim().toUpperCase();
  return c.length >= 5 && /^[A-Z0-9-]{5,28}$/.test(c);
}

function SubtleReveal({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: any;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
  }, [progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced) return { opacity: p };
    return {
      opacity: p,
      transform: [{ scale: 0.95 + 0.05 * p }],
    };
  });

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

export default function LoginScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState('');
  const [matchedStudyName, setMatchedStudyName] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const { colors, isDark, applyStudyTheme } = useTenantTheme();
  const { showToast } = useToast();
  const reduced = useReducedMotion();

  const shakeX = useSharedValue(0);
  const langIndex = useSharedValue(i18n.language === 'en' ? 1 : 0);

  useEffect(() => {
    const target = i18n.language === 'en' ? 1 : 0;
    if (reduced) {
      langIndex.set(target);
    } else {
      // Apple §4 critically damped spring (no overshoot, interruptible)
      langIndex.set(withSpring(target, { damping: 34, stiffness: 360, mass: 0.9 }));
    }
  }, [i18n.language, reduced, langIndex]);

  const langThumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: langIndex.get() * 44 }],
  }));

  const triggerShake = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    if (reduced) return;
    shakeX.set(
      withSequence(
        withTiming(-6, { duration: 55, easing: EASE_OUT }),
        withTiming(5, { duration: 65, easing: EASE_OUT }),
        withTiming(-3, { duration: 65, easing: EASE_OUT }),
        withTiming(2, { duration: 55, easing: EASE_OUT }),
        withTiming(0, { duration: 60, easing: EASE_OUT })
      )
    );
  }, [reduced, shakeX]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  // Pre-fill study or participant code from Magic Join Link (?code=EXAMPLE-2027)
  useEffect(() => {
    let incoming = typeof params.code === 'string' ? params.code : '';
    if (!incoming && Platform.OS === 'web' && typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      incoming = qs.get('code') || '';
    }
    if (incoming.trim()) {
      setCode(extractStudyCode(incoming));
    }
  }, [params.code]);

  // Debounced live study verification preview when code format looks valid
  useEffect(() => {
    const trimmed = code.trim().toUpperCase();
    if (!isPlausibleCode(trimmed)) {
      setMatchedStudyName(null);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data: rows } = await supabase.rpc('study_join_info', { p_code: trimmed });
        if (!active) return;
        const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        if (row) {
          const studyLabel =
            row.name || row.title || row.theme?.brandName || trimmed;
          setMatchedStudyName(String(studyLabel));
        } else {
          setMatchedStudyName(null);
        }
      } catch {
        if (active) setMatchedStudyName(null);
      }
    }, 260);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code]);

  const handleCodeChange = (rawVal: string) => {
    if (errorText) setErrorText(null);
    // Smart extraction if user pastes a full SMS / email sentence directly into the input
    if (/\s/.test(rawVal.trim()) && rawVal.trim().length > 8) {
      const extracted = extractStudyCode(rawVal);
      if (extracted && isPlausibleCode(extracted)) {
        setCode(extracted);
        showToast(t('login.code_extracted', { code: extracted }));
        return;
      }
    }
    setCode(rawVal.toUpperCase());
  };

  const handlePasteButton = async () => {
    let rawClip = '';
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        rawClip = await navigator.clipboard.readText();
      }
    } catch {
      rawClip = '';
    }
    const extracted = extractStudyCode(rawClip);
    if (extracted && extracted.length >= 4) {
      setCode(extracted);
      setErrorText(null);
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync();
      }
      showToast(t('login.code_extracted', { code: extracted }));
    } else {
      showToast(t('login.clipboard_empty'));
    }
  };

  const handleLogin = async () => {
    setErrorText(null);
    const upperCode = extractStudyCode(code);
    if (!isPlausibleCode(upperCode)) {
      triggerShake();
      setErrorText(t('login.error_invalid_code_short'));
      return;
    }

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
      triggerShake();
      setErrorText(t('login.error_auth_failed'));
      return;
    }

    const { data, error } = await supabase.rpc('link_anonymous_participant', {
      p_access_code: upperCode,
      p_auth_id: authData.user.id,
    });

    if (error || !data || !data.participant_id) {
      setLoading(false);
      triggerShake();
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
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      router.replace('/(app)');
    } catch {
      setErrorText(t('login.error_save_failed'));
    } finally {
      setLoading(false);
    }
  };

  const valid = isPlausibleCode(code);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.canvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Math.max(insets.top, 20) + 8,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Bar: Brand Mark + FI/EN Switcher */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <SunburstMark inkColor={colors.ink} sageColor={colors.sage} />
            <Text style={[styles.brandName, { color: colors.ink }]}>{BRAND.appName}</Text>
          </View>

          <View
            style={[
              styles.langPill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.langThumb,
                { backgroundColor: colors.ink },
                langThumbStyle,
              ]}
            />
            {(['fi', 'en'] as const).map((lng) => {
              const active = i18n.language === lng;
              return (
                <PressableScale
                  key={lng}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (Platform.OS !== 'web') {
                      Haptics.selectionAsync();
                    }
                    i18n.changeLanguage(lng);
                  }}
                  contentStyle={styles.langBtn}
                >
                  <Text
                    style={[
                      styles.langText,
                      { color: active ? colors.onPrimary : colors.inkMuted },
                    ]}
                  >
                    {lng.toUpperCase()}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>

        {/* Calm Onboarding Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.title, { color: colors.ink }]}>{t('login.welcome')}</Text>
            <Text style={[styles.subtitle, { color: colors.inkSecondary }]}>
              {t('login.subtitle')}
            </Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.inputLabel, { color: colors.ink }]} nativeID="login-code-label">
              {t('login.label')}
            </Text>

            <Animated.View
              style={[
                styles.codeFieldWrap,
                {
                  backgroundColor: focused ? colors.surface : colors.surfaceMuted,
                  borderColor: errorText
                    ? colors.danger
                    : focused
                    ? isDark
                      ? 'rgba(242, 245, 238, 0.34)'
                      : 'rgba(15, 15, 15, 0.28)'
                    : colors.border,
                },
                Platform.OS === 'web'
                  ? ({
                      transition:
                        'border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease',
                      boxShadow: errorText
                        ? '0 0 0 3px rgba(197, 48, 48, 0.12)'
                        : focused
                        ? isDark
                          ? '0 0 0 3px rgba(242, 245, 238, 0.12)'
                          : '0 0 0 3px rgba(15, 15, 15, 0.06)'
                        : '0 0 0 0 rgba(0, 0, 0, 0)',
                    } as any)
                  : null,
                shakeStyle,
              ]}
            >
              <TextInput
                style={[
                  styles.codeInput,
                  { color: colors.ink },
                  Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as any) : null,
                ]}
                accessibilityLabel={t('login.label')}
                placeholder={t('login.placeholder')}
                placeholderTextColor={colors.inkMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                value={code}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChangeText={handleCodeChange}
                editable={!loading}
                returnKeyType="go"
                onSubmitEditing={handleLogin}
                blurOnSubmit
              />

              <View style={styles.codeActions}>
                {valid ? (
                  <SubtleReveal
                    style={[styles.validCheck, { backgroundColor: colors.sageSubtle }]}
                  >
                    <Svg width={14} height={14} viewBox="0 0 16 16" fill="none">
                      <Path
                        d="M3.5 8.5L6.5 11.5L12.5 4.5"
                        stroke={colors.sageDeep}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  </SubtleReveal>
                ) : null}

                {Platform.OS === 'web' ? (
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={t('login.paste')}
                    onPress={handlePasteButton}
                    contentStyle={[
                      styles.pasteChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.pasteChipText, { color: colors.inkSecondary }]}>
                      {t('login.paste')}
                    </Text>
                  </PressableScale>
                ) : null}
              </View>
            </Animated.View>
          </View>

          {valid ? (
            <SubtleReveal
              style={[styles.matchPill, { backgroundColor: colors.sageSubtle }]}
            >
              <Text style={[styles.matchPillText, { color: colors.sageDeep }]} numberOfLines={2}>
                {matchedStudyName
                  ? t('login.study_matched', { name: matchedStudyName })
                  : t('login.format_ready')}
              </Text>
              <Text style={[styles.matchPillCheck, { color: colors.sageDeep }]}>✓</Text>
            </SubtleReveal>
          ) : null}

          {errorText ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerBg }]}>
              <Feather name="alert-circle" size={15} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{errorText}</Text>
            </View>
          ) : null}

          <Button
            label={t('login.button')}
            showArrow
            loading={loading}
            sendingLabel={t('survey.sending')}
            disabled={code.trim().length < 4}
            onPress={handleLogin}
            style={{ marginTop: BRAND.space[2] }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: BRAND.space[5],
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: BRAND.space[6],
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[3],
  },
  brandName: {
    fontSize: BRAND.fontSize.xl,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  langPill: {
    position: 'relative',
    flexDirection: 'row',
    borderRadius: BRAND.radius.pill,
    padding: 3,
    borderWidth: 1,
  },
  langThumb: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: 44,
    height: 36,
    borderRadius: BRAND.radius.pill,
  },
  langBtn: {
    height: 36,
    width: 44,
    borderRadius: BRAND.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langText: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  card: {
    padding: BRAND.space[6],
    borderRadius: BRAND.radius.card,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.06,
    shadowRadius: 28,
    elevation: 3,
    marginBottom: 'auto' as any,
    marginTop: BRAND.space[4],
    gap: BRAND.space[5],
  },
  cardHeader: {
    gap: 6,
  },
  title: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.9,
    lineHeight: 34,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.1,
  },
  fieldGroup: {
    gap: 8,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  codeFieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingRight: BRAND.space[2],
  },
  codeInput: {
    flex: 1,
    paddingVertical: 14,
    paddingLeft: BRAND.space[4],
    paddingRight: BRAND.space[2],
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.3,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.mono : undefined,
  },
  codeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  validCheck: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: BRAND.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  matchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: BRAND.space[2],
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  matchPillText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  matchPillCheck: {
    fontSize: 13,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[2],
    padding: BRAND.space[3],
    borderRadius: 12,
  },
  errorText: {
    fontSize: BRAND.fontSize.sm,
    fontWeight: '500',
    flex: 1,
  },
});
