import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { PRIVACY_TEXTS } from '../constants/privacyTexts';
import { studyText, textsForClinicCode, textsForOwnStudy } from '../utils/studyTexts';

export default function PrivacyScreen() {
  const router = useRouter();
  const { i18n } = useTranslation();
  
  const { clinicCode } = useLocalSearchParams<{ clinicCode?: string }>();
  const currentLang = i18n.language === 'en' ? 'EN' : 'FI';
  const builtIn = PRIVACY_TEXTS[currentLang];
  // Before sign-in the study comes from the clinic code; afterwards from the
  // participant's own row. Built-in texts where the study has set none.
  const [studyTexts, setStudyTexts] = useState<Awaited<ReturnType<typeof textsForOwnStudy>>>({});
  useEffect(() => {
    (clinicCode ? textsForClinicCode(clinicCode) : textsForOwnStudy()).then(setStudyTexts).catch(() => {});
  }, [clinicCode]);
  const lang = currentLang.toLowerCase();
  const t = {
    title: studyText(studyTexts, lang, 'privacy_title', builtIn.title),
    body: studyText(studyTexts, lang, 'privacy_body', builtIn.body),
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.title}</Text>
        <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
          <MaterialIcons name="close" size={28} color="#0f172a" />
        </TouchableOpacity>
      </View>
      <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.body}>{t.body}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingHorizontal: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    zIndex: 10,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0f172a',
  },
  closeButton: {
    padding: 8,
    marginRight: -8,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 60,
  },
  body: {
    fontSize: 15,
    color: '#334155',
    lineHeight: 24,
  },
});
