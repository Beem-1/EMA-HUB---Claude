import React, { useEffect, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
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
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 14,
          marginBottom: 14,
        }}
      >
        <View>
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>{brandName}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>{orgName}</Text>
        </View>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: '600',
            backgroundColor: 'rgba(255,255,255,0.18)',
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 999,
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
            <Feather name="arrow-right" size={18} color="#FFFFFF" />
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
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.cancelButton}
              onPress={() => router.back()}
              disabled={loading}
            >
              <Text style={styles.cancelButtonText}>{consentT.cancelButton}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.acceptButton}
              onPress={handleAccept}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.acceptButtonText}>{consentT.acceptButton}</Text>
              )}
            </TouchableOpacity>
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
    paddingTop: 28,
    paddingHorizontal: 24,
    paddingBottom: 14,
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
  langCard: {
    margin: 24,
    marginTop: 'auto' as any,
    marginBottom: 'auto' as any,
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: 28,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  langTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: BRAND.colors.ink,
    marginBottom: 4,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  langSubtitle: {
    fontSize: 15,
    color: BRAND.colors.inkMuted,
    marginBottom: 24,
  },
  langSelectButton: {
    width: '100%',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: BRAND.colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    minHeight: 52,
  },
  langSelectButtonSecondary: {
    backgroundColor: BRAND.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: BRAND.colors.borderStrong,
  },
  langSelectButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 28,
  },
  consentCard: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: 24,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: BRAND.colors.ink,
    marginBottom: 16,
    lineHeight: 30,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  body: {
    fontSize: 15,
    color: BRAND.colors.inkSecondary,
    lineHeight: 24,
  },
  privacyButton: {
    marginTop: 22,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: BRAND.colors.sageSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  privacyButtonText: {
    color: BRAND.colors.sageDeep,
    fontSize: 14,
    fontWeight: '600',
  },
  errorText: {
    marginTop: 14,
    color: BRAND.colors.danger,
    fontSize: 13,
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: BRAND.colors.border,
    backgroundColor: BRAND.colors.canvas,
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    minHeight: 50,
  },
  cancelButtonText: {
    color: BRAND.colors.inkSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  acceptButton: {
    flex: 2,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND.colors.ink,
    minHeight: 50,
  },
  acceptButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
