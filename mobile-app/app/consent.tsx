import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../utils/supabase';
import { useTranslation } from 'react-i18next';

import { CONSENT_TEXTS } from '../constants/consentTexts';
import { studyText, textsForClinicCode } from '../utils/studyTexts';

export default function ConsentScreen() {
  const { clinicCode } = useLocalSearchParams<{ clinicCode: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<'en' | 'fi' | null>(null);

  // If a language hasn't been explicitly selected yet, we show a selection screen first
  const showLanguageSelection = selectedLanguage === null;

  const currentLang = selectedLanguage === 'en' ? 'EN' : 'FI';
  // Built-in fallback texts by clinic code, or the default set. A study's own
  // texts (participant_texts in the database) take precedence below.
  const builtIn = CONSENT_TEXTS[clinicCode?.toUpperCase() ?? '']?.[currentLang] || CONSENT_TEXTS.DEFAULT[currentLang];
  // The study's own texts where it has set them; the built-in ones otherwise.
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

  const handleLanguageSelect = (lang: 'en' | 'fi') => {
    setSelectedLanguage(lang);
    i18n.changeLanguage(lang);
  };

  const handleAccept = async () => {
    setLoading(true);
    
    // 1. Sign in anonymously to establish a secure RLS session
    const { data: authData, error: authError } = await supabase.auth.signInAnonymously();
    if (authError || !authData?.user) {
      setLoading(false);
      Alert.alert(
        t('consent.error_title'), 
        t('consent.error_auth_failed')
      );
      return;
    }

    // 2. Call Supabase RPC to securely generate the anonymous code, linking it to the auth session
    const { data, error } = await supabase.rpc('register_anonymous_participant', {
      clinic_code: clinicCode,
      p_auth_id: authData.user.id,
      p_language: selectedLanguage || 'en'
    });

    if (error || !data || !data.participant_code) {
      setLoading(false);
      Alert.alert(
        t('consent.error_title'), 
        t('consent.error_reg_failed')
      );
      return;
    }

    // Success! Route to the ID reveal screen with the new code
    router.push({
      pathname: '/participant-id',
      params: { 
        participantCode: data.participant_code
      }
    });
  };

  const handleCancel = () => {
    router.back();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text></Text>
      </View>

      {showLanguageSelection ? (
        <View style={styles.languageSelectionContainer}>
          <Text style={styles.languageSelectionTitle}>Select your language</Text>
          <Text style={styles.languageSelectionTitle}>Valitse kieli</Text>
          
          <TouchableOpacity 
            style={styles.langSelectButton} 
            onPress={() => handleLanguageSelect('fi')}
          >
            <Text style={styles.langSelectButtonText}>Suomi (FI)</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.langSelectButton} 
            onPress={() => handleLanguageSelect('en')}
          >
            <Text style={styles.langSelectButtonText}>English (EN)</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>{consentT.title}</Text>
        <Text style={styles.body}>{consentT.body}</Text>
        
        <TouchableOpacity 
          style={styles.privacyButton} 
          onPress={() => router.push({ pathname: '/privacy', params: { clinicCode } })}
        >
          <Text style={styles.privacyButtonText}>{consentT.privacyButton}</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.cancelButton} onPress={handleCancel} disabled={loading}>
          <Text style={styles.cancelButtonText}>{consentT.cancelButton}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.acceptButton} onPress={handleAccept} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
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
    backgroundColor: '#ffffff',
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    alignItems: 'flex-end',
    backgroundColor: '#ffffff',
    zIndex: 10,
  },
  languageSelectionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  languageSelectionTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#0f172a',
    marginBottom: 8,
  },
  langSelectButton: {
    width: '100%',
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    marginTop: 16,
  },
  langSelectButtonText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0f172a',
    marginBottom: 24,
    lineHeight: 28,
  },
  body: {
    fontSize: 15,
    color: '#334155',
    lineHeight: 24,
  },
  footer: {
    flexDirection: 'row',
    padding: 20,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1f5f9',
  },
  cancelButtonText: {
    color: '#475569',
    fontSize: 16,
    fontWeight: '600',
  },
  acceptButton: {
    flex: 2,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4f46e5',
  },
  acceptButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  privacyButton: {
    marginTop: 24,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  privacyButtonText: {
    color: '#4f46e5',
    fontSize: 16,
    fontWeight: '600',
  },
});
