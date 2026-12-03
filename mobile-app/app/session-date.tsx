import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
import { Button } from '../components/Button';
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

      <Button
        label={t('session_date.continue')}
        icon="check"
        loading={loading}
        disabled={!dateStr}
        onPress={handleContinue}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
    justifyContent: 'space-between',
    padding: BRAND.space[6],
    paddingTop: BRAND.space[7],
    paddingBottom: BRAND.space[8],
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepDots: {
    flexDirection: 'row',
    gap: BRAND.space[2],
  },
  stepPill: {
    width: 28,
    height: 6,
    borderRadius: BRAND.radius.pill,
    backgroundColor: BRAND.colors.borderStrong,
  },
  stepPillActive: {
    backgroundColor: BRAND.colors.sage,
  },
  stepLabel: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    padding: BRAND.space[7],
    borderRadius: BRAND.radius.card,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: BRAND.radius.xl,
    backgroundColor: BRAND.colors.sageSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: BRAND.space[5],
  },
  title: {
    fontSize: BRAND.fontSize['2xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    textAlign: 'center',
    marginBottom: BRAND.space[2],
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  subtitle: {
    fontSize: BRAND.fontSize.md,
    color: BRAND.colors.inkSecondary,
    textAlign: 'center',
    marginBottom: BRAND.space[6],
    lineHeight: 21,
  },
  inputContainer: {
    width: '100%',
    marginBottom: BRAND.space[5],
  },
  webInput: {
    width: '100%',
    padding: BRAND.space[4],
    borderRadius: BRAND.radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: BRAND.colors.borderStrong,
    fontSize: BRAND.fontSize.base,
    color: BRAND.colors.ink,
    backgroundColor: BRAND.colors.surfaceMuted,
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  } as any,
  infoBox: {
    flexDirection: 'row',
    backgroundColor: BRAND.colors.sageSubtle,
    padding: BRAND.space[4],
    borderRadius: BRAND.radius.md,
    gap: BRAND.space[3],
    width: '100%',
  },
  infoText: {
    color: BRAND.colors.sageDeep,
    fontSize: BRAND.fontSize.sm,
    lineHeight: 19,
    fontWeight: '500',
    flex: 1,
  },
  errorText: {
    marginTop: BRAND.space[3],
    color: BRAND.colors.danger,
    fontSize: BRAND.fontSize.sm,
    fontWeight: '500',
  },
});
