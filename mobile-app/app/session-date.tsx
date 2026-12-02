import React, { useEffect, useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabase';
import { studyText, textsForOwnStudy } from '../utils/studyTexts';
import { BRAND } from '../constants/brand';

export default function SessionDateScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [dateStr, setDateStr] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const { t, i18n } = useTranslation();
  const [studyTexts, setStudyTexts] = useState<Awaited<ReturnType<typeof textsForOwnStudy>>>({});

  useEffect(() => {
    textsForOwnStudy().then(setStudyTexts).catch(() => {});
  }, []);

  const isWeb = Platform.OS === 'web';

  const handleContinue = async () => {
    if (!dateStr) {
      setErrorText(t('session_date.missing_date_msg'));
      return;
    }

    setLoading(true);
    setErrorText(null);

    try {
      const pId = await AsyncStorage.getItem('participant_id');
      if (!pId) throw new Error('No participant ID found');

      const { error } = await supabase.rpc('schedule_pre_intervention', {
        p_participant_id: pId,
        p_estimated_date: dateStr,
      });

      if (error) throw error;
      router.replace('/(app)');
    } catch (e: any) {
      setErrorText(e.message || t('session_date.error_save_failed'));
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.stepHeader}>
        <View style={styles.stepDots}>
          {[1, 2, 3, 4].map((step) => (
            <View key={step} style={[styles.stepPill, styles.stepPillActive]} />
          ))}
        </View>
        <Text style={styles.stepLabel}>{t('session_date.step')}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Feather name="calendar" color={BRAND.colors.sageDeep} size={26} />
        </View>
        <Text style={styles.title}>{t('session_date.title')}</Text>
        <Text style={styles.subtitle}>
          {studyText(studyTexts, i18n.language, 'session_date_subtitle', t('session_date.subtitle'))}
        </Text>

        <View style={styles.inputContainer}>
          {isWeb ? (
            <input
              type="date"
              style={styles.webInput}
              value={dateStr}
              onChange={(e) => {
                setDateStr(e.target.value);
                setErrorText(null);
              }}
              min={new Date().toISOString().split('T')[0]}
            />
          ) : (
            <Text style={{ color: BRAND.colors.danger }}>{t('session_date.use_web')}</Text>
          )}
        </View>

        <View style={styles.infoBox}>
          <Feather name="info" size={16} color={BRAND.colors.sageDeep} style={{ marginTop: 2 }} />
          <Text style={styles.infoText}>{t('session_date.info')}</Text>
        </View>

        {errorText && <Text style={styles.errorText}>{errorText}</Text>}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        style={[styles.continueButton, (!dateStr || loading) && { opacity: 0.55 }]}
        onPress={handleContinue}
        disabled={loading || !dateStr}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={styles.continueButtonText}>{t('session_date.continue')}</Text>
            <Feather name="check" size={17} color="#FFFFFF" />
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
  iconCircle: {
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
    marginBottom: 24,
    lineHeight: 21,
  },
  inputContainer: {
    width: '100%',
    marginBottom: 18,
  },
  webInput: {
    width: '100%',
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: BRAND.colors.borderStrong,
    fontSize: 16,
    color: BRAND.colors.ink,
    backgroundColor: BRAND.colors.surfaceMuted,
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  } as any,
  infoBox: {
    flexDirection: 'row',
    backgroundColor: BRAND.colors.sageSubtle,
    padding: 14,
    borderRadius: 14,
    gap: 10,
    width: '100%',
  },
  infoText: {
    color: BRAND.colors.sageDeep,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    flex: 1,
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
