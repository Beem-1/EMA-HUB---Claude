import React, { useEffect, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
import { Button } from '../components/Button';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { supabase } from '../utils/supabase';
import { useTranslation } from 'react-i18next';
import { CONSENT_TEXTS } from '../constants/consentTexts';
import { studyText, textsForClinicCode } from '../utils/studyTexts';
import { BRAND } from '../constants/brand';
import { useTenantTheme } from '../constants/ThemeContext';

export default function ConsentScreen() {
  const { clinicCode, consentVersion } = useLocalSearchParams<{
    clinicCode: string;
    consentVersion?: string;
  }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { brandName, orgName, primaryColor } = useTenantTheme();
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<'en' | 'fi' | null>(null);

  const showLanguageSelection = selectedLanguage === null;
  const currentLang = selectedLanguage === 'en' ? 'EN' : 'FI';
  const builtIn =
    CONSENT_TEXTS[clinicCode?.toUpperCase() ?? '']?.[currentLang] || CONSENT_TEXTS.DEFAULT[currentLang];

  const [studyTexts, setStudyTexts] = useState<Awaited<ReturnType<typeof textsForClinicCode>>>({});
  useEffect(() => {
    textsForClinicCode(clinicCode).then(setStudyTexts).catch(() => {});
  }, [clinicCode]);

  const lang = currentLang.toLowerCase();
  const consentT = {
    title: studyText(studyTexts, lang, 'consent_title', builtIn.title),
    body: studyText(studyTexts, lang, 'consent_body', builtIn.body),
    privacyButton: studyText(studyTexts, lang, 'privacy_button', builtIn.privacyButton),
    acceptButton: studyText(studyTexts, lang, 'accept_button', builtIn.acceptButton),
    cancelButton: studyText(studyTexts, lang, 'cancel_button', builtIn.cancelButton),
  };

  const handleLanguageSelect = (nextLang: 'en' | 'fi') => {
    setSelectedLanguage(nextLang);
    i18n.changeLanguage(nextLang);
  };

  const handleAccept = async () => {
    setLoading(true);
    setErrorText(null);

    const { data: authData, error: authError } = await supabase.auth.signInAnonymously();
    if (authError || !authData?.user) {
      setLoading(false);
      setErrorText(t('consent.error_auth_failed'));
      return;
    }

    const deviceTz =
      (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) ||
      'Europe/Helsinki';

    const { data, error } = await supabase.rpc('register_anonymous_participant', {
      clinic_code: clinicCode,
      p_auth_id: authData.user.id,
      p_language: selectedLanguage || 'en',
    });

    if (error || !data || !data.participant_code) {
      setLoading(false);
      setErrorText(t('consent.error_reg_failed'));
      return;
    }

    // Record device IANA timezone and accepted consent version (best-effort)
    let participantId: string | undefined = data.participant_id;
    if (!participantId) {
      const { data: pRow } = await supabase
        .from('participants')
        .select('id')
        .eq('access_code', data.participant_code)
        .maybeSingle();
      participantId = pRow?.id;
    }
    if (participantId) {
      await supabase
        .from('participants')
        .update({
          timezone: deviceTz,
          consent_version: consentVersion || 'v1.0',
          consented_at: new Date().toISOString(),
        })
        .eq('id', participantId);
    }

    setLoading(false);
    router.push({
      pathname: '/participant-id',
      params: {
        participantCode: data.participant_code,
      },
    });
  };

  return (
    <View style={styles.container}>
      {/* Step Progress Pill Header */}
      <View style={styles.stepHeader}>
        <View style={styles.stepDots}>
          {[1, 2, 3, 4].map((step) => (
            <View
              key={step}
              style={[
                styles.stepPill,
                step <= (showLanguageSelection ? 1 : 2) && styles.stepPillActive,
              ]}
            />
          ))}
        </View>
        <Text style={styles.stepLabel}>
          {showLanguageSelection ? 'Step 1 of 4' : `Step 2 of 4 · ${consentVersion || 'v1.0'}`}
        </Text>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: primaryColor,
          paddingHorizontal: BRAND.space[4],
          paddingVertical: BRAND.space[3],
          borderRadius: BRAND.radius.md,
          marginBottom: BRAND.space[4],
        }}
      >
        <View>
          <Text style={{ color: BRAND.colors.surface, fontWeight: '700', fontSize: BRAND.fontSize.md }}>{brandName}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: BRAND.fontSize.xs }}>{orgName}</Text>
        </View>
        <Text
          style={{
            color: BRAND.colors.surface,
            fontSize: BRAND.fontSize.xs,
            fontWeight: '600',
            backgroundColor: 'rgba(255,255,255,0.18)',
            paddingHorizontal: BRAND.space[2],
            paddingVertical: BRAND.space[1],
            borderRadius: BRAND.radius.pill,
          }}
        >
          Consent {consentVersion || 'v1.0'}
        </Text>
      </View>

      {showLanguageSelection ? (
        <View style={styles.langCard}>
          <Text style={styles.langTitle}>Select your language</Text>
          <Text style={styles.langSubtitle}>Valitse tutkimuskieli</Text>

          <TouchableOpacity
            accessibilityRole="button"
            style={styles.langSelectButton}
            onPress={() => handleLanguageSelect('en')}
          >
            <Text style={styles.langSelectButtonText}>English (EN)</Text>
            <Feather name="arrow-right" size={18} color={BRAND.colors.surface} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.langSelectButton, styles.langSelectButtonSecondary]}
            onPress={() => handleLanguageSelect('fi')}
          >
            <Text style={[styles.langSelectButtonText, { color: BRAND.colors.ink }]}>Suomi (FI)</Text>
            <Feather name="arrow-right" size={18} color={BRAND.colors.ink} />
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.scrollContent}>
            <View style={styles.consentCard}>
              <Text style={styles.title}>{consentT.title}</Text>
              <Text style={styles.body}>{consentT.body}</Text>

              <TouchableOpacity
                accessibilityRole="button"
                style={styles.privacyButton}
                onPress={() => router.push({ pathname: '/privacy', params: { clinicCode } })}
              >
                <Feather name="file-text" size={16} color={BRAND.colors.sageDeep} />
                <Text style={styles.privacyButtonText}>{consentT.privacyButton}</Text>
              </TouchableOpacity>

              {errorText && <Text style={styles.errorText}>{errorText}</Text>}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Button
              label={consentT.cancelButton}
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => router.back()}
              disabled={loading}
            />
            <Button
              label={consentT.acceptButton}
              style={{ flex: 2 }}
              loading={loading}
              onPress={handleAccept}
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  stepHeader: {
    paddingTop: BRAND.space[7],
    paddingHorizontal: BRAND.space[6],
    paddingBottom: BRAND.space[4],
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
  langCard: {
    margin: BRAND.space[6],
    marginTop: 'auto' as any,
    marginBottom: 'auto' as any,
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: BRAND.space[7],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  langTitle: {
    fontSize: BRAND.fontSize['2xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    marginBottom: BRAND.space[1],
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  langSubtitle: {
    fontSize: BRAND.fontSize.base,
    color: BRAND.colors.inkMuted,
    marginBottom: BRAND.space[6],
  },
  langSelectButton: {
    width: '100%',
    paddingVertical: BRAND.space[4],
    paddingHorizontal: BRAND.space[5],
    borderRadius: BRAND.radius.pill,
    backgroundColor: BRAND.colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: BRAND.space[3],
    minHeight: 52,
  },
  langSelectButtonSecondary: {
    backgroundColor: BRAND.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: BRAND.colors.borderStrong,
  },
  langSelectButtonText: {
    color: BRAND.colors.surface,
    fontSize: BRAND.fontSize.base,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: BRAND.space[5],
    paddingBottom: BRAND.space[7],
  },
  consentCard: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: BRAND.space[6],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  title: {
    fontSize: BRAND.fontSize['2xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    marginBottom: BRAND.space[4],
    lineHeight: 30,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  body: {
    fontSize: BRAND.fontSize.base,
    color: BRAND.colors.inkSecondary,
    lineHeight: 24,
  },
  privacyButton: {
    marginTop: BRAND.space[6],
    paddingVertical: BRAND.space[4],
    paddingHorizontal: BRAND.space[5],
    borderRadius: BRAND.radius.pill,
    backgroundColor: BRAND.colors.sageSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BRAND.space[2],
  },
  privacyButtonText: {
    color: BRAND.colors.sageDeep,
    fontSize: BRAND.fontSize.md,
    fontWeight: '600',
  },
  errorText: {
    marginTop: BRAND.space[4],
    color: BRAND.colors.danger,
    fontSize: BRAND.fontSize.sm,
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: BRAND.space[5],
    paddingVertical: BRAND.space[4],
    paddingBottom: BRAND.space[7],
    borderTopWidth: 1,
    borderTopColor: BRAND.colors.border,
    backgroundColor: BRAND.colors.canvas,
    gap: BRAND.space[3],
  },
});
