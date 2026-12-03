import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  AppState,
  RefreshControl,
  Modal,
} from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../utils/format';
import { Feather } from '@expo/vector-icons';
import { getLocalizedField } from '../../utils/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../utils/supabase';
import { registerWebPush } from '../../utils/webPush';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { getOfflineQueueCount, syncOfflineQueue } from '../../utils/offlineQueue';
import { syncLocalNotificationsAndTimezone } from '../../hooks/usePushNotifications';
import { BRAND } from '../../constants/brand';
import { useTenantTheme } from '../../constants/ThemeContext';

export default function HomeDashboard() {
  const [pendingSurveys, setPendingSurveys] = useState<any[]>([]);
  const [completedSurveys, setCompletedSurveys] = useState<any[]>([]);
  const [eventSurveys, setEventSurveys] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'pending' | 'completed'>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [participantCode, setParticipantCode] = useState<string | null>(null);
  const [showInstallTip, setShowInstallTip] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [nextUpcomingTime, setNextUpcomingTime] = useState<string | null>(null);
  const [leaveModalVisible, setLeaveModalVisible] = useState(false);
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [customReason, setCustomReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const router = useRouter();
  const appState = useRef(AppState.currentState);
  const fetchSurveysRef = useRef<(isRefresh?: boolean) => Promise<void>>(async () => {});
  const { t, i18n } = useTranslation();
  const { applyStudyTheme, resetTheme } = useTenantTheme();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        (window.navigator as any).standalone === true;
      const dismissed = localStorage.getItem('ema_pwa_tip_dismissed') === 'true';
      if (!isStandalone && !dismissed) {
        setShowInstallTip(true);
      }
    }
  }, []);

  const installPlatform: 'ios' | 'android' | 'other' = (() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return 'other';
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'other';
  })();

  const dismissInstallTip = () => {
    setShowInstallTip(false);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.setItem('ema_pwa_tip_dismissed', 'true');
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web') {
      registerWebPush();

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const registration of registrations) {
            registration.update();
          }
        });
      }
    }

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        fetchSurveysRef.current();
      }
      appState.current = nextAppState;
    });

    let handleWebFocus: () => void;
    let handleSWMessage: (event: MessageEvent) => void;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      handleWebFocus = () => {
        if (document.visibilityState === 'visible') fetchSurveysRef.current();
      };
      handleSWMessage = (event: MessageEvent) => {
        if (event.data && event.data.type === 'PUSH_RECEIVED') fetchSurveysRef.current();
      };
      document.addEventListener('visibilitychange', handleWebFocus);
      window.addEventListener('focus', handleWebFocus);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', handleSWMessage);
      }
    }

    return () => {
      subscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        if (handleWebFocus) {
          document.removeEventListener('visibilitychange', handleWebFocus);
          window.removeEventListener('focus', handleWebFocus);
        }
        if (handleSWMessage && 'serviceWorker' in navigator) {
          navigator.serviceWorker.removeEventListener('message', handleSWMessage);
        }
      }
    };
  }, []);

  const fetchSurveys = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    else setRefreshing(true);

    const syncRes = await syncOfflineQueue();
    setPendingSyncCount(syncRes.remaining ?? (await getOfflineQueueCount()));

    const pId = await AsyncStorage.getItem('participant_id');
    const pCode = await AsyncStorage.getItem('participant_code');
    setParticipantCode(pCode);

    if (!pId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const { data: pRow } = await supabase
      .from('participants')
      .select('study_id, studies(schedule_mode, theme, safety_config)')
      .eq('id', pId)
      .maybeSingle();

    const studyId = pRow?.study_id;
    const studyRel = (pRow as any)?.studies;
    const scheduleMode = studyRel?.schedule_mode || 'enrollment';
    if (studyRel?.theme || studyRel?.safety_config) {
      applyStudyTheme(studyRel.theme, studyRel.safety_config);
    }

    let surveysQuery = supabase
      .from('surveys')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });
    if (studyId) surveysQuery = surveysQuery.eq('study_id', studyId);

    const { data: activeSurveys } = await surveysQuery;

    const { data: responsesData } = await supabase
      .from('responses')
      .select('survey_id, created_at')
      .eq('participant_id', pId);

    const { data: scheduleData } = await supabase
      .from('schedules')
      .select('*, surveys(*)')
      .eq('participant_id', pId);

    if (scheduleData) {
      syncLocalNotificationsAndTimezone(scheduleData, pId);
    }

    const completedEventSet = new Set(responsesData?.map((r) => r.survey_id) || []);
    const events = activeSurveys?.filter((s) => s.trigger_type === 'event') || [];
    // In anchor_event mode, event surveys act as one-time milestone markers; in general EMA mode, participants can log self-initiated entries anytime!
    setEventSurveys(
      scheduleMode === 'anchor_event'
        ? events.filter((s) => !completedEventSet.has(s.id))
        : events
    );

    const now = new Date();
    const pendingSch: any[] = [];
    const completedSch: any[] = [];
    let earliestFutureMs: number | null = null;

    if (scheduleData) {
      for (const sch of scheduleData) {
        if (!sch.surveys || !sch.surveys.is_active) continue;

        // Check prompt expiry window
        if (
          (sch.status === 'pending' || sch.status === 'sent') &&
          sch.expires_at &&
          new Date(sch.expires_at) < now
        ) {
          await supabase.from('schedules').update({ status: 'missed' }).eq('id', sch.id);
          continue;
        }

        const schItem = {
          ...sch.surveys,
          schedule_id: sch.id,
          trigger_time: sch.trigger_time,
          expires_at: sch.expires_at || null,
          status: sch.status,
        };

        if (sch.status === 'completed') {
          completedSch.push(schItem);
        } else if (sch.status !== 'missed') {
          const bufferNow = new Date(now.getTime() + 5 * 60000);
          const triggerMs = new Date(sch.trigger_time).getTime();
          if (
            sch.status === 'sent' ||
            (sch.status === 'pending' && triggerMs <= bufferNow.getTime())
          ) {
            pendingSch.push(schItem);
          } else if (sch.status === 'pending' && triggerMs > bufferNow.getTime()) {
            if (earliestFutureMs === null || triggerMs < earliestFutureMs) {
              earliestFutureMs = triggerMs;
            }
          }
        }
      }
    }

    setNextUpcomingTime(earliestFutureMs ? new Date(earliestFutureMs).toISOString() : null);

    const uniquePendingSch = Object.values(
      pendingSch.reduce((acc, curr) => {
        if (!acc[curr.id] || new Date(curr.trigger_time) > new Date(acc[curr.id].trigger_time)) {
          acc[curr.id] = curr;
        }
        return acc;
      }, {} as Record<string, any>)
    );

    uniquePendingSch.sort(
      (a: any, b: any) => new Date(b.trigger_time).getTime() - new Date(a.trigger_time).getTime()
    );
    completedSch.sort(
      (a, b) => new Date(b.trigger_time).getTime() - new Date(a.trigger_time).getTime()
    );

    setPendingSurveys(uniquePendingSch);
    setCompletedSurveys(completedSch);

    if (!isRefresh) setLoading(false);
    else setRefreshing(false);
  }, [applyStudyTheme]);

  useEffect(() => {
    fetchSurveysRef.current = fetchSurveys;
  }, [fetchSurveys]);

  useFocusEffect(
    useCallback(() => {
      fetchSurveys();
    }, [fetchSurveys])
  );

  const handleRefresh = useCallback(() => {
    fetchSurveys(true);
  }, [fetchSurveys]);

  const handleLogout = async () => {
    setLeaveModalVisible(false);
    await AsyncStorage.multiRemove([
      'participant_code',
      'participant_id',
      'ema_last_synced_tz',
    ]);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      localStorage.removeItem('participant_id');
    }
    await resetTheme();
    await supabase.auth.signOut().catch(() => {});
    router.replace('/login');
  };

  const handleWithdraw = async () => {
    setWithdrawing(true);
    try {
      const pId = await AsyncStorage.getItem('participant_id');
      const reasonParts = [selectedReason, customReason.trim()].filter(Boolean);
      const reasonText = reasonParts.length > 0 ? reasonParts.join(' — ') : null;
      if (pId) {
        await supabase
          .from('participants')
          .update({
            status: 'withdrawn',
            withdrawal_reason: reasonText,
            withdrawn_at: new Date().toISOString(),
          })
          .eq('id', pId);
      }
    } catch {
      // non-fatal, still allow participant to leave cleanly
    } finally {
      setWithdrawing(false);
      await handleLogout();
    }
  };

  const withdrawalReasons = [
    t('dashboard.reason_notifications'),
    t('dashboard.reason_schedule'),
    t('dashboard.reason_long'),
    t('dashboard.reason_other'),
  ];

  const currentDataset = activeTab === 'pending' ? pendingSurveys : completedSurveys;

  const renderItem = ({ item }: { item: any }) => {
    const isCompleted = activeTab === 'completed';
    return (
      <TouchableOpacity
        accessibilityRole="button"
        style={[styles.card, isCompleted && styles.cardCompleted]}
        onPress={
          isCompleted
            ? undefined
            : () =>
                router.push(
                  item.schedule_id
                    ? `/survey/${item.id}?scheduleId=${item.schedule_id}`
                    : `/survey/${item.id}`
                )
        }
        activeOpacity={isCompleted ? 1 : 0.84}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>{getLocalizedField(item, i18n.language, 'title')}</Text>
          <View style={[styles.badge, isCompleted ? styles.badgeCompleted : styles.badgePending]}>
            <Text
              style={[
                styles.badgeText,
                isCompleted ? styles.badgeTextCompleted : styles.badgeTextPending,
              ]}
            >
              {isCompleted ? t('dashboard.badge_completed') : t('dashboard.badge_pending')}
            </Text>
          </View>
        </View>

        <Text style={styles.cardDesc} numberOfLines={2}>
          {getLocalizedField(item, i18n.language, 'description') || t('dashboard.no_description')}
        </Text>

        <View style={styles.cardFooter}>
          <View style={styles.dateRow}>
            <Feather name="clock" size={13} color={BRAND.colors.inkMuted} />
            <Text style={styles.cardDate}>
              {!isCompleted && item.expires_at
                ? t('dashboard.open_until', {
                    time: formatTime(item.expires_at, i18n.language),
                  })
                : item.trigger_time
                ? `${formatDate(item.trigger_time, i18n.language)}, ${formatTime(item.trigger_time, i18n.language)}`
                : formatDate(item.created_at, i18n.language)}
            </Text>
          </View>
          {!isCompleted && (
            <View style={styles.startPill}>
              <Text style={styles.startPillText}>{t('dashboard.start') || 'Open'}</Text>
              <Feather name="arrow-right" size={13} color={BRAND.colors.surface} />
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{t('dashboard.title')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: BRAND.space[2], marginTop: BRAND.space[2], flexWrap: 'wrap' }}>
            {participantCode && (
              <View style={[styles.idChip, { marginTop: 0 }]}>
                <Text style={styles.idChipText}>{participantCode}</Text>
              </View>
            )}
            <View style={styles.progressPill}>
              <Feather name="check-circle" size={12} color={BRAND.colors.sageDeep} />
              <Text style={styles.progressPillText}>
                {t('dashboard.progress', { done: completedSurveys.length, open: pendingSurveys.length })}
              </Text>
            </View>
          </View>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.account')}
          style={styles.accountButton}
          onPress={() => {
            Haptics.selectionAsync();
            setLeaveModalVisible(true);
          }}
        >
          <Feather name="user" size={18} color={BRAND.colors.ink} />
        </TouchableOpacity>
      </View>

      {/* Offline Sync Status Banner */}
      {pendingSyncCount > 0 && (
        <View style={styles.installBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.installTitle}>
              {t('dashboard.sync_waiting', { count: pendingSyncCount })}
            </Text>
            <Text style={styles.installBody}>
              {t('dashboard.sync_body')}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => fetchSurveys(true)}
            style={styles.installDismiss}
          >
            <Feather name="refresh-cw" size={15} color={BRAND.colors.sageDeep} />
          </TouchableOpacity>
        </View>
      )}

      {/* Next Upcoming Prompt Hint when no open surveys */}
      {pendingSurveys.length === 0 && nextUpcomingTime && (
        <View
          style={{
            marginHorizontal: BRAND.space[5],
            marginBottom: BRAND.space[3],
            paddingHorizontal: BRAND.space[4],
            paddingVertical: BRAND.space[3],
            borderRadius: 12,
            backgroundColor: BRAND.colors.surface,
            borderWidth: 1,
            borderColor: BRAND.colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            gap: BRAND.space[2],
          }}
        >
          <Feather name="clock" size={14} color={BRAND.colors.sageDeep} />
          <Text style={{ fontSize: BRAND.fontSize.sm, color: BRAND.colors.inkSecondary, flex: 1 }}>
            {t('dashboard.next_survey', {
              time: formatTime(nextUpcomingTime, i18n.language),
            })}
          </Text>
        </View>
      )}

      {/* Dismissible PWA Install Coach Banner (Web Only) */}
      {showInstallTip && (
        <View style={styles.installBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.installTitle}>{t('install.title')}</Text>
            <Text style={styles.installBody}>
              {t(`install.body_${installPlatform}`)}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('install.dismiss')}
            onPress={dismissInstallTip}
            style={styles.installDismiss}
          >
            <Feather name="x" size={15} color={BRAND.colors.sageDeep} />
          </TouchableOpacity>
        </View>
      )}

      {/* Self-Initiated / Event Action Cards */}
      {eventSurveys.length > 0 && (
        <View style={styles.eventSection}>
          {eventSurveys.map((s) => (
            <TouchableOpacity
              key={s.id}
              accessibilityRole="button"
              style={styles.eventCard}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push(`/survey/${s.id}`);
              }}
              activeOpacity={0.86}
            >
              <View style={styles.eventIconCircle}>
                <Feather name="edit-3" size={18} color={BRAND.colors.surface} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.eventEyebrow}>
                  {t('dashboard.self_entry')}
                </Text>
                <Text style={styles.eventBtnText}>
                  {i18n.language === 'fi' && (s.translations?.fi?.event_label || s.translations?.fi?.title)
                    ? s.translations?.fi?.event_label || s.translations?.fi?.title
                    : s.event_label || s.title}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color={BRAND.colors.surface} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.tabContainer}>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'pending' }}
          style={[styles.tab, activeTab === 'pending' && styles.activeTab]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('pending');
          }}
        >
          <Text style={[styles.tabText, activeTab === 'pending' && styles.activeTabText]}>
            {t('dashboard.tab_pending')} ({pendingSurveys.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'completed' }}
          style={[styles.tab, activeTab === 'completed' && styles.activeTab]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('completed');
          }}
        >
          <Text style={[styles.tabText, activeTab === 'completed' && styles.activeTabText]}>
            {t('dashboard.tab_completed')} ({completedSurveys.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={BRAND.colors.sageDeep} />
        </View>
      ) : (
        <FlatList
          data={currentDataset}
          keyExtractor={(item) => item.schedule_id || item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, { paddingBottom: 112, flexGrow: 1 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[BRAND.colors.sageDeep]}
              tintColor={BRAND.colors.sageDeep}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Feather name="check" size={24} color={BRAND.colors.sageDeep} />
              <Text style={styles.emptyText}>
                {activeTab === 'pending'
                  ? t('dashboard.empty_pending')
                  : t('dashboard.empty_completed')}
              </Text>
            </View>
          }
        />
      )}

      {/* Optional Withdrawal Reason & Sign-out Modal */}
      <Modal
        visible={leaveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLeaveModalVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 18, 0.55)',
            justifyContent: 'center',
            padding: BRAND.space[5],
          }}
        >
          <View
            style={{
              backgroundColor: BRAND.colors.surface,
              borderRadius: BRAND.radius.lg,
              padding: BRAND.space[5],
              maxWidth: 420,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <Text style={{ fontSize: BRAND.fontSize.lg, fontWeight: '700', color: BRAND.colors.ink, marginBottom: BRAND.space[2] }}>
              {t('dashboard.leave_title')}
            </Text>
            <Text style={{ fontSize: 13.5, color: BRAND.colors.inkSecondary, lineHeight: 19, marginBottom: BRAND.space[3] }}>
              {t('dashboard.leave_body')}
            </Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: BRAND.space[2], marginBottom: BRAND.space[3] }}>
              {withdrawalReasons.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    accessibilityRole="button"
                    onPress={() => setSelectedReason(active ? null : reason)}
                    style={{
                      paddingHorizontal: BRAND.space[3],
                      paddingVertical: BRAND.space[2],
                      borderRadius: BRAND.radius.pill,
                      borderWidth: 1,
                      borderColor: active ? BRAND.colors.sageDeep : BRAND.colors.border,
                      backgroundColor: active ? BRAND.colors.sageSubtle : BRAND.colors.surface,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: active ? '700' : '500',
                        color: active ? BRAND.colors.sageDeep : BRAND.colors.ink,
                      }}
                    >
                      {reason}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              value={customReason}
              onChangeText={setCustomReason}
              placeholder={t('dashboard.reason_note')}
              placeholderTextColor={BRAND.colors.inkMuted}
              style={{
                borderWidth: 1,
                borderColor: BRAND.colors.border,
                borderRadius: 10,
                paddingHorizontal: BRAND.space[3],
                paddingVertical: BRAND.space[2],
                fontSize: 13.5,
                color: BRAND.colors.ink,
                marginBottom: BRAND.space[4],
              }}
            />

            <View style={{ gap: BRAND.space[2] }}>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={withdrawing}
                onPress={handleWithdraw}
                style={{
                  backgroundColor: BRAND.colors.warmAlert,
                  paddingVertical: BRAND.space[3],
                  borderRadius: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: BRAND.colors.surface, fontWeight: '700', fontSize: BRAND.fontSize.md }}>
                  {withdrawing ? '...' : t('dashboard.withdraw')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={handleLogout}
                style={{
                  backgroundColor: BRAND.colors.sageSubtle,
                  paddingVertical: BRAND.space[3],
                  borderRadius: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: BRAND.colors.sageDeep, fontWeight: '700', fontSize: BRAND.fontSize.md }}>
                  {t('dashboard.signout_only')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setLeaveModalVisible(false)}
                style={{ paddingVertical: BRAND.space[2], alignItems: 'center' }}
              >
                <Text style={{ color: BRAND.colors.inkMuted, fontSize: 13.5, fontWeight: '600' }}>
                  {t('dashboard.cancel')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: BRAND.space[6],
    paddingTop: BRAND.space[3],
    paddingBottom: BRAND.space[4],
  },
  progressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[1],
    backgroundColor: BRAND.colors.sageSubtle,
    paddingHorizontal: BRAND.space[3],
    paddingVertical: BRAND.space[1],
    borderRadius: BRAND.radius.pill,
  },
  progressPillText: {
    fontSize: BRAND.fontSize.xs,
    fontFamily: BRAND.fonts.display,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
  },
  installBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: BRAND.space[3],
    marginHorizontal: BRAND.space[5],
    marginBottom: BRAND.space[3],
    padding: BRAND.space[3],
    borderRadius: 16,
    backgroundColor: BRAND.colors.sageSubtle,
    borderWidth: 1,
    borderColor: BRAND.colors.sageSoft,
  },
  installTitle: {
    fontSize: BRAND.fontSize.sm,
    fontFamily: BRAND.fonts.display,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
    marginBottom: 2,
  },
  installBody: {
    fontSize: BRAND.fontSize.sm,
    lineHeight: 17,
    fontFamily: BRAND.fonts.body,
    color: BRAND.colors.inkMuted,
  },
  installDismiss: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -BRAND.space[2],
  },
  title: {
    fontSize: BRAND.fontSize['3xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  idChip: {
    alignSelf: 'flex-start',
    marginTop: BRAND.space[2],
    backgroundColor: BRAND.colors.sageSubtle,
    paddingHorizontal: BRAND.space[3],
    paddingVertical: BRAND.space[1],
    borderRadius: BRAND.radius.pill,
  },
  idChipText: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
    letterSpacing: 0.6,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.mono : undefined,
  },
  accountButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    borderRadius: BRAND.radius.pill,
  },
  eventSection: {
    paddingHorizontal: BRAND.space[5],
    marginBottom: BRAND.space[4],
    gap: BRAND.space[2],
  },
  eventCard: {
    backgroundColor: BRAND.colors.sageDarkHero,
    borderRadius: 20,
    padding: BRAND.space[4],
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[3],
  },
  eventIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventEyebrow: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.78)',
    marginBottom: 2,
  },
  eventBtnText: {
    color: BRAND.colors.surface,
    fontSize: BRAND.fontSize.base,
    fontWeight: '700',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: BRAND.space[5],
    marginBottom: BRAND.space[4],
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.pill,
    padding: BRAND.space[1],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: BRAND.space[2],
    borderRadius: BRAND.radius.pill,
    alignItems: 'center',
  },
  activeTab: {
    backgroundColor: BRAND.colors.ink,
  },
  tabText: {
    fontSize: BRAND.fontSize.sm,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  activeTabText: {
    color: BRAND.colors.surface,
  },
  list: {
    paddingHorizontal: BRAND.space[5],
    gap: BRAND.space[3],
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: 22,
    padding: BRAND.space[5],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  cardCompleted: {
    opacity: 0.78,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: BRAND.space[2],
    marginBottom: BRAND.space[2],
  },
  cardTitle: {
    fontSize: BRAND.fontSize.lg,
    fontWeight: '700',
    color: BRAND.colors.ink,
    flex: 1,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  badge: {
    paddingVertical: BRAND.space[1],
    paddingHorizontal: BRAND.space[3],
    borderRadius: BRAND.radius.pill,
  },
  badgePending: {
    backgroundColor: BRAND.colors.sageSubtle,
  },
  badgeCompleted: {
    backgroundColor: BRAND.colors.surfaceMuted,
  },
  badgeText: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '700',
  },
  badgeTextPending: {
    color: BRAND.colors.sageDeep,
  },
  badgeTextCompleted: {
    color: BRAND.colors.inkMuted,
  },
  cardDesc: {
    fontSize: BRAND.fontSize.md,
    color: BRAND.colors.inkSecondary,
    lineHeight: 20,
    marginBottom: BRAND.space[4],
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: BRAND.space[3],
    borderTopWidth: 1,
    borderTopColor: BRAND.colors.surfaceMuted,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[2],
  },
  cardDate: {
    fontSize: BRAND.fontSize.sm,
    color: BRAND.colors.inkMuted,
  },
  startPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[1],
    backgroundColor: BRAND.colors.ink,
    paddingVertical: BRAND.space[2],
    paddingHorizontal: BRAND.space[3],
    borderRadius: BRAND.radius.pill,
  },
  startPillText: {
    color: BRAND.colors.surface,
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    marginTop: BRAND.space[10],
    backgroundColor: BRAND.colors.surface,
    borderRadius: 22,
    padding: BRAND.space[7],
    alignItems: 'center',
    gap: BRAND.space[3],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  emptyText: {
    color: BRAND.colors.inkMuted,
    fontSize: BRAND.fontSize.md,
    textAlign: 'center',
    lineHeight: 20,
  },
});
