import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../utils/supabase';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { studyText, textsForOwnStudy } from '../utils/studyTexts';

export default function SessionDateScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [dateStr, setDateStr] = useState('');
  const { t, i18n } = useTranslation();
  const [studyTexts, setStudyTexts] = useState<Awaited<ReturnType<typeof textsForOwnStudy>>>({});

  useEffect(() => {
    textsForOwnStudy().then(setStudyTexts).catch(() => {});
  }, []);

  // We'll use a simple native HTML date picker for Web PWA to ensure the best UX
  // without adding heavyweight native date picker libraries right now.
  const isWeb = Platform.OS === 'web';

  const handleContinue = async () => {
    if (!dateStr) {
      Alert.alert(t('session_date.missing_date_title'), t('session_date.missing_date_msg'));
      return;
    }

    setLoading(true);
    
    try {
      const pId = await AsyncStorage.getItem('participant_id');
      if (!pId) {
        throw new Error('No participant ID found');
      }

      // Call the new RPC function we just created in the migration
      const { error } = await supabase.rpc('schedule_pre_intervention', {
        p_participant_id: pId,
        p_estimated_date: dateStr
      });

      if (error) {
        console.error('RPC Error:', error);
        throw error;
      }

      // Navigate to dashboard
      router.replace('/(app)');
    } catch (e: any) {
      Alert.alert(t('session_date.error_title'), e.message || t('session_date.error_save_failed'));
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Feather name="calendar" color="#4f46e5" size={32} />
        </View>
        <Text style={styles.title}>{t('session_date.title')}</Text>
        <Text style={styles.subtitle}>
          {studyText(studyTexts, i18n.language, 'session_date_subtitle', t('session_date.subtitle'))}
        </Text>
        
        <View style={styles.inputContainer}>
          {isWeb ? (
            // Native HTML5 date picker for PWA
            <input 
              type="date"
              style={styles.webInput}
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              min={new Date().toISOString().split('T')[0]}
            />
          ) : (
            <Text style={{color: 'red'}}>{t('session_date.use_web')}</Text>
          )}
        </View>

        <View style={styles.infoBox}>
          <Feather name="info" size={18} color="#0284c7" style={{marginTop: 2}} />
          <Text style={styles.infoText}>{t('session_date.info')}</Text>
        </View>
        
      </View>
      
      <View style={styles.footer}>
        <TouchableOpacity style={styles.continueButton} onPress={handleContinue} disabled={loading || !dateStr}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.continueButtonText}>{t('session_date.continue')}</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#ffffff',
    padding: 32,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
    alignItems: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#e0e7ff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 22,
  },
  inputContainer: {
    width: '100%',
    marginBottom: 24,
  },
  webInput: {
    width: '100%',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    fontSize: 18,
    color: '#0f172a',
    backgroundColor: '#f8fafc',
    fontFamily: 'inherit',
  } as any,
  infoBox: {
    flexDirection: 'row',
    backgroundColor: '#f0f9ff',
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#0ea5e9',
    gap: 10,
  },
  infoText: {
    color: '#0369a1',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    flex: 1,
  },
  footer: {
    marginTop: 32,
  },
  continueButton: {
    backgroundColor: '#4f46e5',
    padding: 18,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  continueButtonText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
});
