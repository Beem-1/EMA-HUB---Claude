import React, { useEffect, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { PRIVACY_TEXTS } from '../constants/privacyTexts';
import { studyText, textsForClinicCode, textsForOwnStudy } from '../utils/studyTexts';
import { BRAND } from '../constants/brand';

export default function PrivacyScreen() {
  const router = useRouter();
  const { i18n } = useTranslation();

  const { clinicCode } = useLocalSearchParams<{ clinicCode?: string }>();
  const currentLang = i18n.language === 'en' ? 'EN' : 'FI';
  const builtIn = PRIVACY_TEXTS[currentLang];
  const [studyTexts, setStudyTexts] = useState<Awaited<ReturnType<typeof textsForOwnStudy>>>({});

  useEffect(() => {
    (clinicCode ? textsForClinicCode(clinicCode) : textsForOwnStudy())
      .then(setStudyTexts)
      .catch(() => {});
  }, [clinicCode]);

  const lang = currentLang.toLowerCase();
  const copy = {
    title: studyText(studyTexts, lang, 'privacy_title', builtIn.title),
    body: studyText(studyTexts, lang, 'privacy_body', builtIn.body),
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{copy.title}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close privacy notice"
          style={styles.closeButton}
          onPress={() => router.back()}
        >
          <Feather name="x" size={20} color={BRAND.colors.ink} />
        </TouchableOpacity>
      </View>
      <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          <Text style={styles.body}>{copy.body}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 52 : 28,
    paddingHorizontal: BRAND.space[6],
    paddingBottom: BRAND.space[4],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: BRAND.fontSize.xl,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: BRAND.space[5],
    paddingBottom: BRAND.space[12],
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: BRAND.space[6],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  body: {
    fontSize: BRAND.fontSize.base,
    color: BRAND.colors.inkSecondary,
    lineHeight: 24,
  },
});
