import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import Slider from '@react-native-community/slider';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../../utils/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { enqueueJob } from '../../../utils/offlineQueue';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getLocalizedField } from '../../../utils/i18n';

export default function SurveyScreen() {
  const { id, scheduleId } = useLocalSearchParams();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<Record<string, any>>({});

  const [surveyTitle, setSurveyTitle] = useState('');
  const [surveyDescription, setSurveyDescription] = useState('');
  // Answering an event-triggered survey (e.g. "After the session") records the
  // session and schedules the study's post-session protocol.
  const [marksSession, setMarksSession] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Clear error message when answers change
  useEffect(() => {
    if (errorMsg) setErrorMsg(null);
  }, [answers]);


  useEffect(() => {
    setErrorMsg(null);
    setSubmitting(false);

    async function fetchQuestions() {
      setLoading(true);
      const participantId = await AsyncStorage.getItem('participant_id');
      
      // Check if already completed
      let isCompleted = false;
      if (scheduleId) {
        const { data: scheduleData } = await supabase
          .from('schedules')
          .select('status')
          .eq('id', scheduleId)
          .single();
        if (scheduleData?.status === 'completed') {
          isCompleted = true;
        }
      } else {
        const { data: responseData } = await supabase
          .from('responses')
          .select('id')
          .eq('participant_id', participantId)
          .eq('survey_id', id)
          .limit(1);
        if (responseData && responseData.length > 0) {
          isCompleted = true;
        }
      }

      if (isCompleted) {
        const msg = 'You have already completed this survey.';
        if (Platform.OS === 'web') {
          window.alert(msg);
          router.replace('/(app)');
        } else {
          router.replace('/(app)');
        }
        return;
      }

      const { data: surveyData } = await supabase
        .from('surveys')
        .select('title, description, translations, trigger_type')
        .eq('id', id)
        .single();
        
      if (surveyData) {
        const title = getLocalizedField(surveyData, i18n.language, 'title');
        setSurveyTitle(title);
        const englishTitle = (surveyData.title || '').toLowerCase();
        setMarksSession(
          surveyData.trigger_type === 'event' ||
          // Older studies: an acute-experience survey set up as scheduled.
          englishTitle.includes('acute experience') ||
          title.toLowerCase().includes('akuutin kokemuksen')
        );
        const desc = getLocalizedField(surveyData, i18n.language, 'description');
        setSurveyDescription(desc);
      }

      const { data, error } = await supabase
        .from('questions')
        .select('*')
        .eq('survey_id', id)
        .order('order_index', { ascending: true });

      if (!error && data) {
        const lang = i18n.language;
        const localizedQuestions = data.map((q: any) => ({
          ...q,
          text: getLocalizedField(q, lang, 'text'),
          options: getLocalizedField(q, lang, 'options') || q.options,
        }));

        setQuestions(localizedQuestions);
        
        const initialAnswers: Record<string, any> = {};
        localizedQuestions.forEach((q: any) => { 
          if (q.options?.is_instruction) return;
          // Sliders start unanswered: a value is only recorded once the
          // participant moves the slider, so an untouched slider can never be
          // saved as the midpoint.
          if (q.question_type === 'multiple_choice' && q.options?.allowMultiple) initialAnswers[q.id] = [];
          else initialAnswers[q.id] = null; 
        });
        setAnswers(initialAnswers);
      } else {
        setErrorMsg(t('survey.load_error'));
      }
      setLoading(false);
    }
    
    if (id) fetchQuestions();
  }, [id, scheduleId, i18n.language]);

  const setAnswer = (questionId: string, value: any) => {
    setAnswers(prev => ({ ...prev, [questionId]: value }));
  };

  const submitSurvey = async () => {
    const missing = questions.filter(q => !q.options?.is_instruction && !q.options?.is_optional).some(q => {
      const v = answers[q.id];
      if (Array.isArray(v)) return v.length === 0;
      return v === null || v === '' || v === undefined;
    });
    if (missing) {
      setErrorMsg(t('survey.incomplete'));
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    
    try {
      const participantId = await AsyncStorage.getItem('participant_id');
      const payload = Object.keys(answers)
        .filter(qId => answers[qId] !== undefined && answers[qId] !== null)
        .map(qId => ({
          participant_id: participantId,
          survey_id: id,
          schedule_id: scheduleId || null,
          question_id: qId,
          answer_value: { value: answers[qId] }
        }));

      // Using upsert instead of insert to handle cases where responses were saved but schedule wasn't marked completed due to network drop
      const { error: insertError } = await supabase
        .from('responses')
        .upsert(payload, { onConflict: 'schedule_id, question_id' });
      if (insertError) throw insertError;
      
      if (scheduleId) {
        await supabase.from('schedules').update({ status: 'completed' }).eq('id', scheduleId);
      }

      if (marksSession) {
        await supabase.rpc('schedule_post_intervention', { 
          p_participant_id: participantId,
          p_session_date: new Date().toISOString()
        });
      }
      
      router.replace('/(app)');
    } catch (e: any) {
      console.error('Survey submission error:', e);
      const participantId = await AsyncStorage.getItem('participant_id');
      await enqueueJob({
        payload: Object.keys(answers).filter(qId => answers[qId] !== null).map(qId => ({ participant_id: participantId, survey_id: id, schedule_id: scheduleId || null, question_id: qId, answer_value: { value: answers[qId] } })),
        scheduleId: scheduleId ? scheduleId.toString() : null,
        participantId: participantId || '',
        isAcuteExperience: marksSession
      });
      router.replace('/(app)');
    } finally {
      setSubmitting(false);
    }
  };

  const renderQuestionInput = (q: any) => {
    switch(q.question_type) {
      case 'open_text':
        return <TextInput style={[styles.input, { height: 100, textAlignVertical: 'top' }]} multiline placeholder={t('survey.type_answer')} placeholderTextColor="#9ca3af" value={answers[q.id] || ''} onChangeText={(text) => setAnswer(q.id, text)} />;
      case 'multiple_choice':
        const opts = Array.isArray(q.options) ? q.options : (q.options?.choices || []);
        const isMulti = q.options?.allowMultiple === true;
        return (
          <View style={styles.optionsGrid}>
            {opts.map((opt: string, idx: number) => {
              const currentAnswers = Array.isArray(answers[q.id]) ? answers[q.id] : [];
              const isSelected = isMulti ? currentAnswers.includes(opt) : answers[q.id] === opt;
              return (
                <TouchableOpacity key={idx} style={[styles.optionBtn, isSelected && styles.optionBtnSelected]} onPress={() => {
                  if (isMulti) {
                    if (isSelected) setAnswer(q.id, currentAnswers.filter((v: string) => v !== opt));
                    else setAnswer(q.id, [...currentAnswers, opt]);
                  } else setAnswer(q.id, opt);
                }}>
                  <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>{opt}</Text>
                </TouchableOpacity>
              )
            })}
          </View>
        );
      case 'slider':
        const min = Number(q.options?.min || 0);
        const max = Number(q.options?.max || 100);
        const defaultVal = Math.floor((min + max) / 2);
        const touched = answers[q.id] !== undefined && answers[q.id] !== null;
        const val = touched ? Number(answers[q.id]) : defaultVal;
        return (
          <View style={{ paddingHorizontal: 10 }}>
            <Text style={styles.helperText}>{t('survey.range', { min, max })}</Text>
            <Slider style={{ width: '100%', height: 40, marginTop: 10 }} minimumValue={min} maximumValue={max} step={1} value={val} tapToSeek onValueChange={(newVal) => setAnswer(q.id, Math.round(newVal))} minimumTrackTintColor={touched ? '#4f46e5' : '#e2e8f0'} maximumTrackTintColor="#e2e8f0" thumbTintColor={touched ? '#4f46e5' : '#94a3b8'} />
            <Text style={{ textAlign: 'center', marginTop: 10, fontSize: 24, fontWeight: '700', color: touched ? '#4f46e5' : '#94a3b8' }}>{touched ? val : '–'}</Text>
            {!touched ? <Text style={[styles.helperText, { textAlign: 'center' }]}>{t('survey.slider_hint')}</Text> : null}
          </View>
        );
      default: return <Text style={{ color: 'red' }}>{t('survey.unsupported')}</Text>
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#4f46e5" /></View>;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#0f172a" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{surveyTitle}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-start', marginBottom: 20, paddingTop: insets.top + 10 }}>
          <TouchableOpacity 
            style={{ backgroundColor: '#e2e8f0', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}
            onPress={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              router.replace('/(app)');
            }}
          >
            <Text style={{ fontWeight: '600', color: '#0f172a' }}>✕ {t('survey.close') || 'Close'}</Text>
          </TouchableOpacity>
        </View>

        {surveyDescription ? (
          <View style={styles.surveyDescription}>
            <Text style={styles.surveyDescriptionText}>{surveyDescription}</Text>
          </View>
        ) : null}

        {questions.length === 0 ? (
          <Text style={styles.emptyText}>{t('survey.empty')}</Text>
        ) : (
          questions.map((q, idx) => {
            if (q.options?.is_instruction) {
              return (
                <View key={q.id} style={[styles.card, { backgroundColor: 'transparent', elevation: 0, shadowOpacity: 0 }]}>
                  <Text style={[styles.questionText, { fontSize: 16, color: '#475569', fontStyle: 'italic' }]}>{q.text}</Text>
                </View>
              );
            }

            // Calculate actual question number by ignoring instructions
            const qNum = questions.slice(0, idx + 1).filter(prevQ => !prevQ.options?.is_instruction).length;

            return (
              <View key={q.id} style={styles.card}>
                <Text style={styles.questionIndex}>{t('survey.question_number', { num: qNum })}</Text>
                <Text style={styles.questionText}>{q.text}</Text>
                {renderQuestionInput(q)}
              </View>
            );
          })
        )}

        {questions.length > 0 && (
          <>
            {errorMsg && (
              <View style={{ backgroundColor: '#fee2e2', padding: 16, borderRadius: 8, marginBottom: 16 }}>
                <Text style={{ color: '#ef4444', textAlign: 'center', fontWeight: 'bold' }}>{errorMsg}</Text>
              </View>
            )}

            <TouchableOpacity 
              style={styles.submitBtn} 
              onPress={submitSurvey}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>{t('survey.submit') || 'Submit'}</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
  },
  scroll: {
    padding: 20,
    paddingBottom: 40,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 40,
    fontSize: 16,
    color: '#64748b',
  },
  card: {
    backgroundColor: '#ffffff',
    padding: 20,
    borderRadius: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 20,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backButton: {
    padding: 8,
    marginLeft: -8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
  },
  surveyDescription: {
    paddingHorizontal: 24,
    marginBottom: 20,
  },
  surveyDescriptionText: {
    fontSize: 16,
    color: '#475569',
    lineHeight: 24,
  },
  questionIndex: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4f46e5',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  questionText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 20,
    lineHeight: 26,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#0f172a',
  },
  helperText: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 8,
  },
  optionsGrid: {
    width: '100%',
    flexDirection: 'column',
    gap: 10,
  },
  optionBtn: {
    width: '100%',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
  },
  optionBtnSelected: {
    borderColor: '#4f46e5',
    backgroundColor: '#eef2ff',
  },
  optionText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#64748b',
  },
  optionTextSelected: {
    color: '#4f46e5',
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: '#4f46e5',
    padding: 18,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 10,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
  },
});
