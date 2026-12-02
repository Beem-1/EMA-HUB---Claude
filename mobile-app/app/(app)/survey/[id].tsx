import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
} from 'react-native';
import { Text, TextInput } from '../../../components/AppText';
import Slider from '@react-native-community/slider';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { supabase } from '../../../utils/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cacheSurveyData, enqueueJob, getCachedSurveyData } from '../../../utils/offlineQueue';
import { useTranslation } from 'react-i18next';
import { getLocalizedField } from '../../../utils/i18n';
import { BRAND } from '../../../constants/brand';
import { useTenantTheme } from '../../../constants/ThemeContext';

function evalCondition(
  rule: { question_order: number; operator: string; value: any },
  allQuestions: any[],
  answers: Record<string, any>
): boolean {
  const depQ = allQuestions[rule.question_order];
  if (!depQ) return true;
  const actual = answers[depQ.id];
  if (actual === null || actual === undefined || actual === '') return false;

  const actualNum = Number(actual);
  const targetNum = Number(rule.value);

  switch (rule.operator) {
    case 'eq':
      return String(actual).toLowerCase() === String(rule.value).toLowerCase();
    case 'neq':
      return String(actual).toLowerCase() !== String(rule.value).toLowerCase();
    case 'gt':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum > targetNum;
    case 'lt':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum < targetNum;
    case 'gte':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum >= targetNum;
    case 'lte':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum <= targetNum;
    default:
      return true;
  }
}

function checkShowIf(
  showIf: any,
  allQuestions: any[],
  answers: Record<string, any>
): boolean {
  if (!showIf) return true;
  if (Array.isArray(showIf.all)) {
    return showIf.all.every((r: any) => evalCondition(r, allQuestions, answers));
  }
  if (Array.isArray(showIf.any)) {
    return showIf.any.some((r: any) => evalCondition(r, allQuestions, answers));
  }
  return evalCondition(showIf, allQuestions, answers);
}

/** Replaces {{q1}}, {{q2}}, ... tokens with prior answers (1-based question index). */
function resolvePiping(
  text: string,
  allQuestions: any[],
  answers: Record<string, any>
): string {
  if (!text || !text.includes('{{')) return text;
  return text.replace(/\{\{\s*q(\d+)\s*\}\}/gi, (_match, numStr) => {
    const idx = Number(numStr) - 1;
    const q = allQuestions[idx];
    if (!q) return '';
    const val = answers[q.id];
    if (val === null || val === undefined || val === '') return '—';
    return Array.isArray(val) ? val.join(', ') : String(val);
  });
}

function checkSafetyThreshold(
  threshold: { operator?: string; value: number } | null | undefined,
  value: any
): boolean {
  if (!threshold || value === null || value === undefined || value === '') return false;
  const num = Number(value);
  const target = Number(threshold.value);
  if (isNaN(num) || isNaN(target)) return false;
  const op = threshold.operator || 'gte';
  if (op === 'gt') return num > target;
  if (op === 'lte') return num <= target;
  if (op === 'lt') return num < target;
  if (op === 'eq') return num === target;
  return num >= target;
}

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
  const [surveyVersion, setSurveyVersion] = useState(1);
  const [studyId, setStudyId] = useState<string | null>(null);
  const [triggersAnchorPost, setTriggersAnchorPost] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedOut, setLockedOut] = useState(false);
  const [crisisModal, setCrisisModal] = useState<{
    visible: boolean;
    questionId: string;
    value: any;
  } | null>(null);

  const { primaryColor, safetyConfig, applyStudyTheme } = useTenantTheme();
  const openedAtRef = useRef<string>(new Date().toISOString());
  const firstTouchRef = useRef<Record<string, number>>({});
  const editHistoryRef = useRef<Record<string, { value: any; at: string; afterPopup?: boolean }[]>>({});
  const popupShownForRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setErrorMsg((prev) => (prev ? null : prev));
  }, [answers]);

  useEffect(() => {
    setErrorMsg(null);
    setSubmitting(false);
    setLockedOut(false);
    setCrisisModal(null);
    openedAtRef.current = new Date().toISOString();
    firstTouchRef.current = {};
    editHistoryRef.current = {};
    popupShownForRef.current = new Set();

    async function fetchQuestions() {
      setLoading(true);

      if (scheduleId) {
        try {
          const { data: scheduleData } = await supabase
            .from('schedules')
            .select('status, expires_at')
            .eq('id', scheduleId)
            .single();
          if (scheduleData?.status === 'completed') {
            router.replace('/(app)');
            return;
          }
          if (
            scheduleData?.status === 'missed' ||
            (scheduleData?.expires_at && new Date(scheduleData.expires_at).getTime() < Date.now())
          ) {
            setLockedOut(true);
            setLoading(false);
            return;
          }
        } catch {
          // Offline: proceed to cached survey data
        }
      }

      let surveyData: any = null;
      let qData: any[] | null = null;
      let qError: any = null;

      try {
        const sRes = await supabase
          .from('surveys')
          .select('title, description, version, study_id, translations, trigger_type, studies(schedule_mode, theme, safety_config)')
          .eq('id', id)
          .single();
        surveyData = sRes.data;

        const qRes = await supabase
          .from('questions')
          .select('*')
          .eq('survey_id', id)
          .order('order_index', { ascending: true });
        qData = qRes.data;
        qError = qRes.error;

        if (surveyData && qData) {
          await cacheSurveyData(String(id), { surveyData, questions: qData });
        }
      } catch {
        const cached = await getCachedSurveyData(String(id));
        if (cached) {
          surveyData = cached.surveyData;
          qData = cached.questions;
        }
      }

      if (surveyData) {
        setSurveyTitle(getLocalizedField(surveyData, i18n.language, 'title'));
        setSurveyDescription(getLocalizedField(surveyData, i18n.language, 'description'));
        setSurveyVersion(surveyData.version || 1);
        setStudyId(surveyData.study_id || null);
        const studyRel = (surveyData as any)?.studies;
        const mode = studyRel?.schedule_mode || 'enrollment';
        setTriggersAnchorPost(mode === 'anchor_event' && surveyData.trigger_type === 'event');
        if (studyRel?.theme || studyRel?.safety_config) {
          applyStudyTheme(studyRel.theme, studyRel.safety_config);
        }
      }

      const data = qData;
      const error = qError;

      if (!error && data) {
        const lang = i18n.language;
        const localizedQuestions = data.map((q: any) => {
          const baseOpts = q.options;
          const transOpts = getLocalizedField(q, lang, 'options');
          let mergedOptions: any;
          if (Array.isArray(transOpts)) {
            mergedOptions = transOpts;
          } else if (Array.isArray(baseOpts)) {
            mergedOptions = baseOpts;
          } else {
            const baseObj = baseOpts && typeof baseOpts === 'object' ? (baseOpts as Record<string, unknown>) : {};
            const transObj = transOpts && typeof transOpts === 'object' ? (transOpts as Record<string, unknown>) : {};
            mergedOptions = { ...baseObj, ...transObj };
          }
          return {
            ...q,
            text: getLocalizedField(q, lang, 'text') || q.text,
            options: mergedOptions,
          };
        });

        setQuestions(localizedQuestions);

        const initialAnswers: Record<string, any> = {};
        localizedQuestions.forEach((q: any) => {
          if (q.options?.is_instruction) return;
          if (q.question_type === 'multiple_choice' && q.options?.allowMultiple)
            initialAnswers[q.id] = [];
          else initialAnswers[q.id] = null;
        });
        setAnswers(initialAnswers);
      } else {
        setErrorMsg(t('survey.load_error'));
      }
      setLoading(false);
    }

    if (id) fetchQuestions();
  }, [id, scheduleId, i18n.language, applyStudyTheme, router, t]);

  const setAnswer = (questionId: string, value: any) => {
    const nowMs = Date.now();
    if (!firstTouchRef.current[questionId]) {
      firstTouchRef.current[questionId] = nowMs;
    }
    const prevHistory = editHistoryRef.current[questionId] || [];
    const seenPopup = popupShownForRef.current.has(questionId);
    editHistoryRef.current[questionId] = [
      ...prevHistory,
      { value, at: new Date(nowMs).toISOString(), ...(seenPopup ? { afterPopup: true } : {}) },
    ];

    setAnswers((prev) => ({ ...prev, [questionId]: value }));

    const q = questions.find((item) => item.id === questionId);
    if (
      q?.options?.safety_threshold &&
      checkSafetyThreshold(q.options.safety_threshold, value) &&
      !popupShownForRef.current.has(questionId)
    ) {
      popupShownForRef.current.add(questionId);
      const cooldownHours = Number((safetyConfig as any)?.cooldownHours ?? 12);
      const cooldownKey = `ema_crisis_cooldown_${studyId || 'default'}`;
      AsyncStorage.getItem(cooldownKey)
        .then((lastStr) => {
          const lastMs = lastStr ? Number(lastStr) : 0;
          if (!lastMs || nowMs - lastMs >= cooldownHours * 3600_000) {
            AsyncStorage.setItem(cooldownKey, String(nowMs)).catch(() => {});
            setCrisisModal({ visible: true, questionId, value });
          }
        })
        .catch(() => {
          setCrisisModal({ visible: true, questionId, value });
        });
    }
  };

  // Visible questions after evaluating show_if conditional skip logic
  const visibleQuestions = useMemo(
    () => questions.filter((q) => checkShowIf(q.options?.show_if, questions, answers)),
    [questions, answers]
  );

  const progress = useMemo(() => {
    const answerable = visibleQuestions.filter((q) => !q.options?.is_instruction);
    const total = answerable.length;
    const done = answerable.filter((q) => {
      const v = answers[q.id];
      if (Array.isArray(v)) return v.length > 0;
      return v !== null && v !== '' && v !== undefined;
    }).length;
    return { done, total, ratio: total > 0 ? done / total : 0 };
  }, [visibleQuestions, answers]);

  const submitSurvey = async () => {
    const missing = visibleQuestions
      .filter((q) => !q.options?.is_instruction && !q.options?.is_optional)
      .some((q) => {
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

    const visibleIds = new Set(visibleQuestions.map((q) => q.id));
    const submittedAt = new Date().toISOString();
    const submittedMs = Date.now();
    const tzOffsetMin = -new Date().getTimezoneOffset();

    const buildPayload = (participantId: string | null) =>
      Object.keys(answers)
        .filter(
          (qId) =>
            visibleIds.has(qId) &&
            answers[qId] !== undefined &&
            answers[qId] !== null &&
            answers[qId] !== ''
        )
        .map((qId) => {
          const history = editHistoryRef.current[qId] || [];
          const firstTouch = firstTouchRef.current[qId];
          const sawPopup = popupShownForRef.current.has(qId);
          const loweredAfterPopup =
            sawPopup &&
            history.length >= 2 &&
            history.some((h) => h.afterPopup) &&
            Number(answers[qId]) < Number(history[0]?.value);
          return {
            participant_id: participantId,
            survey_id: id,
            schedule_id: scheduleId || null,
            question_id: qId,
            answer_value: { value: answers[qId] },
            paradata: {
              opened_at: openedAtRef.current,
              submitted_at: submittedAt,
              duration_ms: firstTouch ? Math.max(0, submittedMs - firstTouch) : null,
              tz_offset_minutes: tzOffsetMin,
              survey_version: surveyVersion,
              edit_count: Math.max(0, history.length - 1),
              safety_popup_triggered: sawPopup,
              lowered_after_popup: loweredAfterPopup,
              edit_history: history.slice(-10),
            },
          };
        });

    const buildSafetyAlerts = (participantId: string | null) => {
      if (safetyConfig.mode !== 'clinical_alert' || !studyId || !participantId) return [];
      const triggered = visibleQuestions.filter(
        (q) =>
          q.options?.safety_threshold &&
          (checkSafetyThreshold(q.options.safety_threshold, answers[q.id]) ||
            popupShownForRef.current.has(q.id))
      );
      return triggered.map((q) => ({
        study_id: studyId,
        participant_id: participantId,
        survey_id: id,
        question_id: q.id,
        trigger_value: String(answers[q.id]),
        threshold_label: `${q.options.safety_threshold.operator || 'gte'} ${q.options.safety_threshold.value}`,
        status: 'open',
      }));
    };

    try {
      const participantId = await AsyncStorage.getItem('participant_id');
      const payload = buildPayload(participantId);

      if (scheduleId) {
        const { error: insertError } = await supabase
          .from('responses')
          .upsert(payload, { onConflict: 'schedule_id, question_id' });
        if (insertError) throw insertError;
        const { error: schedError } = await supabase
          .from('schedules')
          .update({ status: 'completed' })
          .eq('id', scheduleId);
        if (schedError) throw schedError;
      } else {
        const { error: insertError } = await supabase.from('responses').insert(payload);
        if (insertError) throw insertError;
      }

      // IRB Option A: emit real-time clinical alert when safety threshold was triggered
      const alertsPayload = buildSafetyAlerts(participantId);
      if (alertsPayload.length > 0) {
        const { error: alertError } = await supabase.from('safety_alerts').insert(alertsPayload);
        if (alertError) throw alertError;
      }

      if (triggersAnchorPost) {
        const { error: rpcError } = await supabase.rpc('schedule_post_intervention', {
          p_participant_id: participantId,
          p_session_date: new Date().toISOString(),
        });
        if (rpcError) console.error('Failed to trigger post-intervention schedule:', rpcError);
      }

      router.replace('/(app)');
    } catch {
      const participantId = await AsyncStorage.getItem('participant_id');
      await enqueueJob({
        payload: buildPayload(participantId),
        scheduleId: scheduleId ? scheduleId.toString() : null,
        participantId: participantId || '',
        isAcuteExperience: triggersAnchorPost,
        safetyAlerts: buildSafetyAlerts(participantId),
      });
      router.replace('/(app)');
    } finally {
      setSubmitting(false);
    }
  };

  const renderQuestionInput = (q: any) => {
    switch (q.question_type) {
      case 'open_text':
        return (
          <TextInput
            style={[styles.input, { height: 100, textAlignVertical: 'top' }]}
            multiline
            placeholder={t('survey.type_answer')}
            placeholderTextColor={BRAND.colors.inkMuted}
            value={answers[q.id] || ''}
            onChangeText={(text) => setAnswer(q.id, text)}
          />
        );

      case 'number': {
        const min = q.options?.min ?? 0;
        const max = q.options?.max ?? 1000;
        const unit = q.options?.unit || '';
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: BRAND.space[3] }}>
            <TextInput
              style={[styles.input, { flex: 1, fontSize: BRAND.fontSize.lg, fontWeight: '600' }]}
              keyboardType="numeric"
              placeholder={`${min} – ${max}`}
              placeholderTextColor={BRAND.colors.inkMuted}
              value={answers[q.id] !== null && answers[q.id] !== undefined ? String(answers[q.id]) : ''}
              onChangeText={(txt) => {
                const normalized = txt.replace(',', '.');
                if (normalized.trim() === '') {
                  setAnswer(q.id, null);
                  return;
                }
                if (/^-?\d*\.?\d*$/.test(normalized)) {
                  if (normalized === '-' || normalized === '.' || normalized === '-.' || normalized.endsWith('.')) {
                    setAnswer(q.id, normalized);
                  } else {
                    const n = Number(normalized);
                    if (!isNaN(n)) setAnswer(q.id, n);
                  }
                }
              }}
            />
            {unit ? (
              <View style={styles.unitBadge}>
                <Text style={styles.unitBadgeText}>{unit}</Text>
              </View>
            ) : null}
          </View>
        );
      }

      case 'likert':
      case 'rating': {
        const scale = Number(q.options?.scale || 5);
        const minLabel = q.options?.minLabel || '';
        const maxLabel = q.options?.maxLabel || '';
        const current = answers[q.id];
        return (
          <View>
            <View style={styles.likertRow}>
              {Array.from({ length: scale }, (_, idx) => idx + 1).map((num) => {
                const selected = current === num;
                return (
                  <TouchableOpacity
                    key={num}
                    accessibilityRole="button"
                    style={[styles.likertBtn, selected && styles.likertBtnSelected]}
                    onPress={() => setAnswer(q.id, num)}
                  >
                    <Text style={[styles.likertBtnText, selected && styles.likertBtnTextSelected]}>
                      {num}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {(minLabel || maxLabel) && (
              <View style={styles.anchorLabelsRow}>
                <Text style={styles.helperText}>{minLabel}</Text>
                <Text style={styles.helperText}>{maxLabel}</Text>
              </View>
            )}
          </View>
        );
      }

      case 'multiple_choice': {
        const opts = Array.isArray(q.options) ? q.options : q.options?.choices || [];
        const isMulti = q.options?.allowMultiple === true;
        return (
          <View style={styles.optionsGrid}>
            {opts.map((opt: string, idx: number) => {
              const currentAnswers = Array.isArray(answers[q.id]) ? answers[q.id] : [];
              const isSelected = isMulti ? currentAnswers.includes(opt) : answers[q.id] === opt;
              return (
                <TouchableOpacity
                  key={idx}
                  accessibilityRole="button"
                  style={[styles.optionBtn, isSelected && styles.optionBtnSelected]}
                  onPress={() => {
                    if (isMulti) {
                      if (isSelected)
                        setAnswer(
                          q.id,
                          currentAnswers.filter((v: string) => v !== opt)
                        );
                      else setAnswer(q.id, [...currentAnswers, opt]);
                    } else {
                      setAnswer(q.id, opt);
                    }
                  }}
                >
                  <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                    {opt}
                  </Text>
                  <Feather
                    name={isSelected ? 'check-circle' : 'circle'}
                    size={18}
                    color={isSelected ? BRAND.colors.surface : BRAND.colors.borderStrong}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        );
      }

      case 'slider': {
        const min = Number(q.options?.min ?? 0);
        const max = Number(q.options?.max ?? 100);
        const minLabel = q.options?.minLabel || String(min);
        const maxLabel = q.options?.maxLabel || String(max);
        const defaultVal = Math.floor((min + max) / 2);
        const touched = answers[q.id] !== undefined && answers[q.id] !== null;
        const val = touched ? Number(answers[q.id]) : defaultVal;
        return (
          <View style={{ paddingTop: BRAND.space[1] }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: BRAND.space[2],
              }}
            >
              <Text style={styles.helperText}>{minLabel}</Text>
              <View style={[styles.valuePill, touched && styles.valuePillActive]}>
                <Text style={[styles.valuePillText, touched && styles.valuePillTextActive]}>
                  {touched ? val : '—'}
                </Text>
              </View>
              <Text style={styles.helperText}>{maxLabel}</Text>
            </View>
            <Slider
              style={{ width: '100%', height: 42 }}
              minimumValue={min}
              maximumValue={max}
              step={1}
              value={val}
              tapToSeek
              onValueChange={(newVal) => setAnswer(q.id, Math.round(newVal))}
              minimumTrackTintColor={touched ? BRAND.colors.sage : BRAND.colors.borderStrong}
              maximumTrackTintColor={BRAND.colors.border}
              // Untouched: faded thumb + "—" value pill so the midpoint is not read
              // as a pre-filled answer (VAS anchoring bias). A fully transparent
              // thumb would also hide the track on web.
              thumbTintColor={touched ? BRAND.colors.ink : BRAND.colors.sageSoft}
            />
            {!touched && (
              <Text style={[styles.helperText, { textAlign: 'center', marginTop: BRAND.space[1] }]}>
                {t('survey.slider_hint')}
              </Text>
            )}
          </View>
        );
      }

      default:
        return <Text style={{ color: BRAND.colors.danger }}>{t('survey.unsupported')}</Text>;
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={primaryColor} />
      </View>
    );
  }

  if (lockedOut) {
    return (
      <View style={[styles.center, { padding: BRAND.space[7] }]}>
        <Feather name="clock" size={40} color={BRAND.colors.warmAlert} />
        <Text style={[styles.headerTitle, { marginTop: BRAND.space[4], textAlign: 'center' }]}>
          {t('survey.window_closed_title')}
        </Text>
        <Text style={[styles.helperText, { marginTop: BRAND.space[2], textAlign: 'center', maxWidth: 300 }]}>
          {t('survey.window_closed_body')}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.submitBtn, { marginTop: BRAND.space[6], paddingHorizontal: BRAND.space[6], backgroundColor: primaryColor }]}
          onPress={() => router.replace('/(app)')}
        >
          <Text style={styles.submitBtnText}>
            {t('survey.back_to_dashboard')}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close questionnaire"
          style={styles.backButton}
          onPress={() => router.replace('/(app)')}
        >
          <Feather name="arrow-left" size={20} color={BRAND.colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {surveyTitle}
          </Text>
          <Text style={styles.headerMeta}>
            {progress.done} / {progress.total} answered
          </Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.round(progress.ratio * 100)}%`, backgroundColor: primaryColor },
          ]}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 44 }]}>
        {surveyDescription ? (
          <View style={styles.surveyDescription}>
            <Text style={styles.surveyDescriptionText}>{surveyDescription}</Text>
          </View>
        ) : null}

        {visibleQuestions.length === 0 ? (
          <Text style={styles.emptyText}>{t('survey.empty')}</Text>
        ) : (
          visibleQuestions.map((q, idx) => {
            if (q.options?.is_instruction) {
              return (
                <View key={q.id} style={styles.instructionBanner}>
                  <Text style={styles.instructionText}>{q.text}</Text>
                </View>
              );
            }

            const qNum = visibleQuestions
              .slice(0, idx + 1)
              .filter((prevQ) => !prevQ.options?.is_instruction).length;

            return (
              <View key={q.id} style={styles.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: BRAND.space[2] }}>
                  <Text style={styles.questionIndex}>
                    {t('survey.question_number', { num: qNum })}
                  </Text>
                  {q.options?.is_optional && (
                    <Text style={styles.optionalTag}>
                      {t('survey.optional')}
                    </Text>
                  )}
                </View>
                <Text style={styles.questionText}>
                  {resolvePiping(q.text, questions, answers)}
                </Text>
                {renderQuestionInput(q)}
              </View>
            );
          })
        )}

        {visibleQuestions.length > 0 && (
          <>
            {errorMsg && (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={16} color={BRAND.colors.danger} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            )}

            <TouchableOpacity
              accessibilityRole="button"
              style={styles.submitBtn}
              onPress={submitSurvey}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={BRAND.colors.surface} />
              ) : (
                <>
                  <Text style={styles.submitBtnText}>{t('survey.submit') || 'Submit Answers'}</Text>
                  <Feather name="check" size={18} color={BRAND.colors.surface} />
                </>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(crisisModal?.visible)}
        transparent
        animationType="fade"
        onRequestClose={() => setCrisisModal(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 15, 15, 0.55)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: BRAND.space[5],
          }}
        >
          <View
            style={{
              backgroundColor: BRAND.colors.surface,
              borderRadius: 20,
              padding: BRAND.space[6],
              width: '100%',
              maxWidth: 380,
              borderWidth: 2,
              borderColor: BRAND.colors.warmAlert,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: BRAND.space[3], marginBottom: BRAND.space[3] }}>
              <Feather name="heart" size={22} color={BRAND.colors.warmAlert} />
              <Text style={{ fontSize: BRAND.fontSize.lg, fontWeight: '700', color: BRAND.colors.ink, flex: 1 }}>
                {i18n.language === 'fi'
                  ? safetyConfig.crisisTitle_fi || 'Välitöntä tukea on saatavilla'
                  : safetyConfig.crisisTitle_en || 'Immediate Support Available'}
              </Text>
            </View>
            <Text style={{ fontSize: BRAND.fontSize.md, lineHeight: 20, color: BRAND.colors.inkSecondary, marginBottom: BRAND.space[4] }}>
              {i18n.language === 'fi'
                ? safetyConfig.crisisBody_fi
                : safetyConfig.crisisBody_en}
            </Text>
            {safetyConfig.crisisPhone ? (
              <View
                style={{
                  backgroundColor: BRAND.colors.warmAlertBg,
                  padding: BRAND.space[3],
                  borderRadius: 12,
                  marginBottom: BRAND.space[4],
                }}
              >
                <Text style={{ fontWeight: '700', color: BRAND.colors.warmAlert, fontSize: BRAND.fontSize.md }}>
                  {safetyConfig.crisisPhone}
                </Text>
              </View>
            ) : null}
            <Text style={{ fontSize: BRAND.fontSize.xs, color: BRAND.colors.inkMuted, marginBottom: BRAND.space[4] }}>
              {safetyConfig.mode === 'clinical_alert'
                ? t('survey.crisis_clinical_notice')
                : t('survey.crisis_anonymous_notice')}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.submitBtn, { marginTop: 0, backgroundColor: primaryColor }]}
              onPress={() => setCrisisModal(null)}
            >
              <Text style={styles.submitBtnText}>
                {t('survey.crisis_continue')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: BRAND.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: BRAND.space[5],
    paddingBottom: BRAND.space[3],
    backgroundColor: BRAND.colors.canvas,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: BRAND.fontSize.lg,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  headerMeta: {
    fontSize: BRAND.fontSize.xs,
    color: BRAND.colors.inkMuted,
    marginTop: 2,
  },
  progressTrack: {
    height: 4,
    backgroundColor: BRAND.colors.border,
    marginHorizontal: BRAND.space[5],
    borderRadius: BRAND.radius.pill,
    overflow: 'hidden',
    marginBottom: BRAND.space[2],
  },
  progressFill: {
    height: '100%',
    backgroundColor: BRAND.colors.sage,
    borderRadius: BRAND.radius.pill,
  },
  scroll: {
    padding: BRAND.space[5],
    gap: BRAND.space[4],
  },
  surveyDescription: {
    backgroundColor: BRAND.colors.sageSubtle,
    padding: BRAND.space[4],
    borderRadius: BRAND.radius.lg,
  },
  surveyDescriptionText: {
    color: BRAND.colors.sageDeep,
    fontSize: BRAND.fontSize.md,
    lineHeight: 20,
    fontWeight: '500',
  },
  instructionBanner: {
    paddingHorizontal: BRAND.space[2],
    paddingVertical: BRAND.space[2],
  },
  instructionText: {
    fontSize: BRAND.fontSize.base,
    fontWeight: '600',
    color: BRAND.colors.inkSecondary,
    lineHeight: 22,
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: 22,
    padding: BRAND.space[5],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  questionIndex: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    color: BRAND.colors.sageDeep,
  },
  optionalTag: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  questionText: {
    fontSize: BRAND.fontSize.lg,
    fontWeight: '600',
    color: BRAND.colors.ink,
    lineHeight: 24,
    marginBottom: BRAND.space[4],
  },
  input: {
    backgroundColor: BRAND.colors.surfaceMuted,
    borderRadius: BRAND.radius.md,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: BRAND.space[4],
    fontSize: BRAND.fontSize.base,
    color: BRAND.colors.ink,
  },
  unitBadge: {
    backgroundColor: BRAND.colors.sageSubtle,
    paddingVertical: BRAND.space[4],
    paddingHorizontal: BRAND.space[4],
    borderRadius: BRAND.radius.md,
  },
  unitBadgeText: {
    fontSize: BRAND.fontSize.base,
    fontWeight: '700',
    color: BRAND.colors.sageDeep,
  },
  likertRow: {
    flexDirection: 'row',
    gap: BRAND.space[2],
  },
  likertBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: BRAND.radius.md,
    backgroundColor: BRAND.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likertBtnSelected: {
    backgroundColor: BRAND.colors.ink,
    borderColor: BRAND.colors.ink,
  },
  likertBtnText: {
    fontSize: BRAND.fontSize.base,
    fontWeight: '700',
    color: BRAND.colors.ink,
  },
  likertBtnTextSelected: {
    color: BRAND.colors.surface,
  },
  anchorLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: BRAND.space[2],
  },
  optionsGrid: {
    gap: BRAND.space[2],
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: BRAND.space[4],
    paddingHorizontal: BRAND.space[4],
    borderRadius: BRAND.radius.md,
    backgroundColor: BRAND.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    minHeight: 48,
  },
  optionBtnSelected: {
    backgroundColor: BRAND.colors.ink,
    borderColor: BRAND.colors.ink,
  },
  optionText: {
    fontSize: BRAND.fontSize.base,
    fontWeight: '500',
    color: BRAND.colors.ink,
    flex: 1,
    paddingRight: BRAND.space[3],
  },
  optionTextSelected: {
    color: BRAND.colors.surface,
    fontWeight: '600',
  },
  helperText: {
    fontSize: BRAND.fontSize.xs,
    color: BRAND.colors.inkMuted,
    fontWeight: '500',
  },
  valuePill: {
    minWidth: 52,
    paddingVertical: BRAND.space[1],
    paddingHorizontal: BRAND.space[4],
    borderRadius: BRAND.radius.pill,
    backgroundColor: BRAND.colors.surfaceMuted,
    alignItems: 'center',
  },
  valuePillActive: {
    backgroundColor: BRAND.colors.ink,
  },
  valuePillText: {
    fontSize: BRAND.fontSize.lg,
    fontWeight: '700',
    color: BRAND.colors.inkMuted,
  },
  valuePillTextActive: {
    color: BRAND.colors.surface,
  },
  emptyText: {
    textAlign: 'center',
    color: BRAND.colors.inkMuted,
    marginTop: BRAND.space[6],
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BRAND.space[2],
    backgroundColor: BRAND.colors.dangerBg,
    padding: BRAND.space[4],
    borderRadius: BRAND.radius.md,
  },
  errorText: {
    color: BRAND.colors.danger,
    fontWeight: '600',
    fontSize: BRAND.fontSize.md,
  },
  submitBtn: {
    backgroundColor: BRAND.colors.ink,
    paddingVertical: BRAND.space[4],
    borderRadius: BRAND.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BRAND.space[2],
    marginTop: BRAND.space[2],
    minHeight: 54,
  },
  submitBtnText: {
    color: BRAND.colors.surface,
    fontSize: BRAND.fontSize.base,
    fontWeight: '600',
  },
});
