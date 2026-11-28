import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../utils/supabase';
import { registerWebPush } from '../utils/webPush';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';


export default function ParticipantIdScreen() {
  const { participantCode } = useLocalSearchParams<{ participantCode: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const { t } = useTranslation();

  const handleCopy = () => {
    // In a real native app we'd use expo-clipboard, but for PWA/Web we can use the navigator clipboard API
    if (Platform.OS === 'web' && navigator.clipboard) {
      navigator.clipboard.writeText(participantCode);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleContinue = async () => {
    setLoading(true);
    
    // Fetch the full participant object to get the UUID for local storage
    const { data, error } = await supabase
      .from('participants')
      .select('*')
      .eq('access_code', participantCode)
      .single();

    if (error || !data) {
      setLoading(false);
      Alert.alert(t('participant_id.error_title'), t('participant_id.error_fetch_failed'));
      return;
    }

    // Save locally to log them in
    try {
      await AsyncStorage.setItem('participant_code', data.access_code);
      await AsyncStorage.setItem('participant_id', data.id);
      
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem('participant_id', data.id);
      }
      
      // Request push permissions immediately during this user gesture
      if (Platform.OS === 'web') {
        await registerWebPush();
      }
      // Navigate to session date picker
      router.replace('/session-date');
    } catch (e) {
      Alert.alert(t('participant_id.error_title'), t('participant_id.error_save_failed'));
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.successCircle}>
          <Feather name="check" color="#10b981" size={32} />
        </View>
        <Text style={styles.title}>{t('participant_id.title')}</Text>
        <Text style={styles.subtitle}>{t('participant_id.subtitle')}</Text>
        
        <View style={styles.codeContainer}>
          <Text style={styles.codeText}>{participantCode}</Text>
        </View>
        
        <TouchableOpacity 
          style={[styles.copyButton, copied && styles.copyButtonSuccess]} 
          onPress={handleCopy}
        >
          {copied ? <Feather name="check" size={18} color="#10b981" /> : <Feather name="copy" size={18} color="#4b5563" />}
          <Text style={[styles.copyButtonText, copied && { color: '#10b981' }]}>
            {copied ? t('participant_id.copied') : t('participant_id.copy')}
          </Text>
        </TouchableOpacity>

        <View style={styles.warningBox}>
          <Text style={styles.warningText}>{t('participant_id.warning')}</Text>
        </View>
        
      </View>
      
      <View style={styles.footer}>
        <TouchableOpacity style={styles.continueButton} onPress={handleContinue} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.continueButtonText}>{t('participant_id.continue')}</Text>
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
  successCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#d1fae5',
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
  codeContainer: {
    backgroundColor: '#f1f5f9',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#e2e8f0',
    marginBottom: 16,
    width: '100%',
    alignItems: 'center',
  },
  codeText: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: 6,
    color: '#0f172a',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
    backgroundColor: '#f3f4f6',
    marginBottom: 32,
  },
  copyButtonSuccess: {
    backgroundColor: '#ecfdf5',
  },
  copyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4b5563',
  },
  warningBox: {
    backgroundColor: '#fffbeb',
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#f59e0b',
  },
  warningText: {
    color: '#b45309',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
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
