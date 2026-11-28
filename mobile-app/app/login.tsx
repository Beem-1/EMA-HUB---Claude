import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabase';
import { registerWebPush } from '../utils/webPush';

export default function LoginScreen() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { t, i18n } = useTranslation();

  const handleLogin = async () => {
    if (code.length < 5) return Alert.alert(t('login.error_title'), t('login.error_invalid_code_short'));
    const upperCode = code.trim().toUpperCase();
    
    setLoading(true);
    
    // Check if it's a valid clinic access code for a study
    // Through a function: the studies table is not readable before sign-in.
    const { data: studyRows } = await supabase.rpc('study_join_info', { p_code: upperCode });
    const studyData = Array.isArray(studyRows) && studyRows.length > 0 ? studyRows[0] : null;

    if (studyData) {
      setLoading(false);
      router.push({ pathname: '/consent', params: { clinicCode: upperCode, studyId: studyData.id } });
      return;
    }
    
    
    // 1. Sign in anonymously to establish a secure RLS session
    const { data: authData, error: authError } = await supabase.auth.signInAnonymously();
    if (authError || !authData?.user) {
      setLoading(false);
      return Alert.alert(t('login.error_title'), t('login.error_auth_failed'));
    }

    // 2. Call RPC to verify access code and link auth session
    const { data, error } = await supabase.rpc('link_anonymous_participant', {
      p_access_code: code.trim().toUpperCase(),
      p_auth_id: authData.user.id
    });

    if (error || !data || !data.participant_id) {
      setLoading(false);
      return Alert.alert(t('login.error_invalid_code_title'), t('login.error_invalid_code_long'));
    }

    // Set the language from the database (lock it in for this participant)
    if (data.language) {
      await i18n.changeLanguage(data.language);
    }

    // Save locally
    try {
      await AsyncStorage.setItem('participant_code', code.trim().toUpperCase());
      await AsyncStorage.setItem('participant_id', data.participant_id);
      // Also save to localStorage for web push (AsyncStorage uses localStorage on web, but explicit for clarity)
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        localStorage.setItem('participant_id', data.participant_id);
      }
      // Register web push notifications BEFORE navigation so iOS Safari retains the user gesture context
      if (Platform.OS === 'web') {
        await registerWebPush();
      }
      router.replace('/(app)');
    } catch (e) {
      Alert.alert(t('login.error_title'), t('login.error_save_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.toggleContainer}>
          <TouchableOpacity 
            style={[styles.toggleButton, i18n.language === 'fi' && styles.toggleButtonActive]} 
            onPress={() => i18n.changeLanguage('fi')}
          >
            <Text style={[styles.toggleText, i18n.language === 'fi' && styles.toggleTextActive]}>FI</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.toggleButton, i18n.language === 'en' && styles.toggleButtonActive]} 
            onPress={() => i18n.changeLanguage('en')}
          >
            <Text style={[styles.toggleText, i18n.language === 'en' && styles.toggleTextActive]}>EN</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>{t('login.welcome')}</Text>
        <Text style={styles.subtitle}>{t('login.subtitle')}</Text>
        
        <TextInput
          style={styles.input}
          placeholder=""
          placeholderTextColor="#9ca3af"
          autoCapitalize="characters"
          value={code}
          onChangeText={setCode}
          editable={!loading}
        />
        
        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{t('login.button')}</Text>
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
  header: {
    alignItems: 'flex-end',
    marginBottom: 24,
    zIndex: 10,
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#e2e8f0',
    borderRadius: 8,
    padding: 4,
  },
  toggleButton: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 6,
  },
  toggleButtonActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  toggleTextActive: {
    color: '#0f172a',
  },
  card: {
    backgroundColor: '#ffffff',
    padding: 24,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#0f172a',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#64748b',
    marginBottom: 32,
    lineHeight: 24,
  },
  input: {
    backgroundColor: '#f1f5f9',
    padding: 16,
    borderRadius: 12,
    fontSize: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 24,
    letterSpacing: 2,
    fontWeight: '600',
    color: '#0f172a',
  },
  button: {
    backgroundColor: '#4f46e5',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
});
