import React, { useEffect, useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabase';
import { registerWebPush } from '../utils/webPush';
import { BRAND } from '../constants/brand';

export default function ParticipantIdScreen() {
  const { participantCode } = useLocalSearchParams<{ participantCode: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [needsAnchorDate, setNeedsAnchorDate] = useState(false);
  const { t } = useTranslation();

  useEffect(() => {
    async function checkMode() {
      if (!participantCode) return;
      const { data } = await supabase
        .from('participants')
        .select('study_id, studies(schedule_mode)')
        .eq('access_code', participantCode)
        .maybeSingle();
      const mode = (data as any)?.studies?.schedule_mode || 'enrollment';
      setNeedsAnchorDate(mode === 'anchor_event');
    }
    checkMode();
  }, [participantCode]);

  const handleCopy = () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(participantCode).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }).catch(() => {});
    }
  };

  const handleContinue = async () => {
    setLoading(true);
    setErrorText(null);

    const { data, error } = await supabase
      .from('participants')
      .select('*, studies(schedule_mode)')
      .eq('access_code', participantCode)
      .single();

    if (error || !data) {
      setLoading(false);
      setErrorText(t('participant_id.error_fetch_failed'));
      return;
    }

    try {
      await AsyncStorage.setItem('participant_code', data.access_code);
      await AsyncStorage.setItem('participant_id', data.id);

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem('participant_id', data.id);
      }

      if (Platform.OS === 'web') {
        await registerWebPush();
      }

      const mode = (data as any)?.studies?.schedule_mode || 'enrollment';
      if (mode === 'anchor_event') {
        router.replace('/session-date');
      } else {
        if (mode === 'enrollment') {
          const { error: schedErr } = await supabase.rpc('schedule_from_enrollment', { p_participant_id: data.id });
          if (schedErr) console.error('Failed to schedule from enrollment:', schedErr);
        }
        router.replace('/(app)');
      }
    } catch {
      setErrorText(t('participant_id.error_save_failed'));
      setLoading(false);
    }
  };

  const totalSteps = needsAnchorDate ? 4 : 3;

  return (
    <View style={styles.container}>
      <View style={styles.stepHeader}>
        <View style={styles.stepDots}>
          {Array.from({ length: totalSteps }, (_, i) => i + 1).map((step) => (
            <View key={step} style={[styles.stepPill, step <= 3 && styles.stepPillActive]} />
          ))}
        </View>
        <Text style={styles.stepLabel}>Step 3 of {totalSteps}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.successCircle}>
          <Feather name="check" color={BRAND.colors.sageDeep} size={28} />
        </View>
        <Text style={styles.title}>{t('participant_id.title')}</Text>
        <Text style={styles.subtitle}>{t('participant_id.subtitle')}</Text>

        <View style={styles.codeContainer}>
          <Text style={styles.codeText}>{participantCode}</Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.copyButton, copied && styles.copyButtonSuccess]}
          onPress={handleCopy}
        >
          <Feather
            name={copied ? 'check' : 'copy'}
            size={16}
            color={copied ? BRAND.colors.sageDeep : BRAND.colors.ink}
          />
          <Text style={[styles.copyButtonText, copied && { color: BRAND.colors.sageDeep }]}>
            {copied ? t('participant_id.copied') : t('participant_id.copy')}
          </Text>
        </TouchableOpacity>

        <View style={styles.warningBox}>
          <Feather name="bookmark" size={16} color={BRAND.colors.warmAlert} style={{ marginTop: 2 }} />
          <Text style={styles.warningText}>{t('participant_id.warning')}</Text>
        </View>

        {errorText && <Text style={styles.errorText}>{errorText}</Text>}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        style={styles.continueButton}
        onPress={handleContinue}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={styles.continueButtonText}>{t('participant_id.continue')}</Text>
            <Feather name="arrow-right" size={17} color="#FFFFFF" />
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
    justifyContent: 'space-between',
    padding: 24,
    paddingTop: 28,
    paddingBottom: 32,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepDots: {
    flexDirection: 'row',
    gap: 6,
  },
  stepPill: {
    width: 28,
    height: 6,
    borderRadius: 999,
    backgroundColor: BRAND.colors.borderStrong,
  },
  stepPillActive: {
    backgroundColor: BRAND.colors.sage,
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    padding: 28,
    borderRadius: BRAND.radius.card,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
  },
  successCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: BRAND.colors.sageSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 23,
    fontWeight: '700',
    color: BRAND.colors.ink,
    textAlign: 'center',
    marginBottom: 8,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  subtitle: {
    fontSize: 14,
    color: BRAND.colors.inkSecondary,
    textAlign: 'center',
    marginBottom: 22,
    lineHeight: 21,
  },
  codeContainer: {
    backgroundColor: BRAND.colors.surfaceMuted,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: BRAND.radius.md,
    borderWidth: 1,
    borderColor: BRAND.colors.borderStrong,
    marginBottom: 14,
    width: '100%',
    alignItems: 'center',
  },
  codeText: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 3,
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.mono : undefined,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: BRAND.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    marginBottom: 18,
  },
  copyButtonSuccess: {
    backgroundColor: BRAND.colors.sageSubtle,
    borderColor: BRAND.colors.sage,
  },
  copyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: BRAND.colors.ink,
  },
  warningBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: BRAND.colors.warmAlertBg,
    padding: 14,
    borderRadius: 14,
    width: '100%',
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: BRAND.colors.inkSecondary,
  },
  errorText: {
    marginTop: 12,
    color: BRAND.colors.danger,
    fontSize: 13,
    fontWeight: '500',
  },
  continueButton: {
    backgroundColor: BRAND.colors.ink,
    paddingVertical: 16,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
