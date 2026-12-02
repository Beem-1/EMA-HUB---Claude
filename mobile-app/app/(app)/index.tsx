import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  AppState,
  RefreshControl,
  Modal,
  TextInput,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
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

  const withdrawalReasons =
    i18n.language === 'fi'
      ? [
          'Liikaa ilmoituksia',
          'Aikataulu ei sopinut',
          'Kyselyt tuntuivat liian pitkiltä',
          'Muu / en halua kertoa',
        ]
      : [
          'Too many notifications',
          'Schedule did not fit',
          'Surveys felt too long',
          'Other / prefer not to say',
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
                ? `${i18n.language === 'fi' ? 'Avoinna klo' : 'Open until'} ${new Date(
                    item.expires_at
                  ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : item.trigger_time
                ? `${new Date(item.trigger_time).toLocaleDateString()} · ${new Date(
                    item.trigger_time
                  ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : `${new Date(item.created_at).toLocaleDateString()}`}
            </Text>
          </View>
          {!isCompleted && (
            <View style={styles.startPill}>
              <Text style={styles.startPillText}>{t('dashboard.start') || 'Open'}</Text>
              <Feather name="arrow-right" size={13} color="#FFFFFF" />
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            {participantCode && (
              <View style={[styles.idChip, { marginTop: 0 }]}>
                <Text style={styles.idChipText}>{participantCode}</Text>
              </View>
            )}
            <View style={styles.progressPill}>
              <Feather name="check-circle" size={12} color={BRAND.colors.sageDeep} />
              <Text style={styles.progressPillText}>
                {completedSurveys.length} done · {pendingSurveys.length} open
              </Text>
            </View>
          </View>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.logoutPill}
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setLeaveModalVisible(true);
          }}
        >
          <Text style={styles.logoutText}>{t('dashboard.logout')}</Text>
          <Feather name="log-out" size={14} color={BRAND.colors.ink} />
        </TouchableOpacity>
      </View>

      {/* Offline Sync Status Banner */}
      {pendingSyncCount > 0 && (
        <View style={styles.installBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.installTitle}>
              {i18n.language === 'fi'
                ? `${pendingSyncCount} vastaus(ta) odottaa verkkoyhteyttä`
                : `${pendingSyncCount} response${pendingSyncCount === 1 ? '' : 's'} waiting to sync`}
            </Text>
            <Text style={styles.installBody}>
              {i18n.language === 'fi'
                ? 'Vastauksesi ovat tallessa laitteella ja lähetetään automaattisesti heti kun yhteys palaa.'
                : 'Your answers are saved safely on this device and will upload automatically once back online.'}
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
            marginHorizontal: 20,
            marginBottom: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 12,
            backgroundColor: BRAND.colors.surface,
            borderWidth: 1,
            borderColor: BRAND.colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Feather name="clock" size={14} color={BRAND.colors.sageDeep} />
          <Text style={{ fontSize: 13, color: BRAND.colors.inkSecondary, flex: 1 }}>
            {i18n.language === 'fi'
              ? `Seuraava kysely avautuu klo ${new Date(nextUpcomingTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : `Next scheduled survey opens at ${new Date(nextUpcomingTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
          </Text>
        </View>
      )}

      {/* Dismissible PWA Install Coach Banner (Web Only) */}
      {showInstallTip && (
        <View style={styles.installBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.installTitle}>Add to Home Screen for Reminders</Text>
            <Text style={styles.installBody}>
              Tap Share → &ldquo;Add to Home Screen&rdquo; (iOS) or the browser menu → &ldquo;Install App&rdquo; (Android) to receive timely survey reminders.
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Dismiss install tip"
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
                <Feather name="edit-3" size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.eventEyebrow}>
                  {i18n.language === 'fi' ? 'OMA MERKINTÄ' : 'SELF-INITIATED ENTRY'}
                </Text>
                <Text style={styles.eventBtnText}>
                  {i18n.language === 'fi' && (s.translations?.fi?.event_label || s.translations?.fi?.title)
                    ? s.translations?.fi?.event_label || s.translations?.fi?.title
                    : s.event_label || s.title}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.tabContainer}>
        <TouchableOpacity
          accessibilityRole="button"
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
          accessibilityRole="button"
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
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 18,
              padding: 20,
              maxWidth: 420,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <Text style={{ fontSize: 17, fontWeight: '700', color: BRAND.colors.ink, marginBottom: 6 }}>
              {i18n.language === 'fi' ? 'Kirjaudu ulos tai keskeytä tutkimus' : 'Sign out or leave study'}
            </Text>
            <Text style={{ fontSize: 13.5, color: BRAND.colors.inkSecondary, lineHeight: 19, marginBottom: 12 }}>
              {i18n.language === 'fi'
                ? 'Jos keskeytät tutkimuksen, voit halutessasi valita syyn (vapaaehtoinen). Tämä auttaa tutkijoita parantamaan tutkimusta.'
                : 'If you are leaving the study, you may optionally share a reason. This helps researchers improve the study protocol.'}
            </Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {withdrawalReasons.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    accessibilityRole="button"
                    onPress={() => setSelectedReason(active ? null : reason)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 999,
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
              placeholder={
                i18n.language === 'fi'
                  ? 'Vapaaehtoinen lisäkommentti...'
                  : 'Optional additional note...'
              }
              placeholderTextColor={BRAND.colors.inkMuted}
              style={{
                borderWidth: 1,
                borderColor: BRAND.colors.border,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                fontSize: 13.5,
                color: BRAND.colors.ink,
                marginBottom: 16,
              }}
            />

            <View style={{ gap: 8 }}>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={withdrawing}
                onPress={handleWithdraw}
                style={{
                  backgroundColor: BRAND.colors.warmAlert,
                  paddingVertical: 11,
                  borderRadius: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                  {withdrawing
                    ? '...'
                    : i18n.language === 'fi'
                    ? 'Keskeytä tutkimus'
                    : 'Withdraw from study'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={handleLogout}
                style={{
                  backgroundColor: BRAND.colors.sageSubtle,
                  paddingVertical: 11,
                  borderRadius: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: BRAND.colors.sageDeep, fontWeight: '700', fontSize: 14 }}>
                  {i18n.language === 'fi' ? 'Vain kirjaudu ulos tältä laitteelta' : 'Just sign out on this device'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setLeaveModalVisible(false)}
                style={{ paddingVertical: 8, alignItems: 'center' }}
              >
                <Text style={{ color: BRAND.colors.inkMuted, fontSize: 13.5, fontWeight: '600' }}>
                  {i18n.language === 'fi' ? 'Peruuta' : 'Cancel'}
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
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 14,
  },
  progressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND.colors.sageSubtle,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  progressPillText: {
    fontSize: 11.5,
    fontFamily: BRAND.fonts.display,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
  },
  installBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 13,
    borderRadius: 16,
    backgroundColor: BRAND.colors.sageSubtle,
    borderWidth: 1,
    borderColor: BRAND.colors.sageSoft,
  },
  installTitle: {
    fontSize: 13,
    fontFamily: BRAND.fonts.display,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
    marginBottom: 2,
  },
  installBody: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: BRAND.fonts.body,
    color: BRAND.colors.inkMuted,
  },
  installDismiss: {
    padding: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  idChip: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: BRAND.colors.sageSubtle,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  idChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
    letterSpacing: 0.6,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.mono : undefined,
  },
  logoutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    minHeight: 38,
  },
  logoutText: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.colors.ink,
  },
  eventSection: {
    paddingHorizontal: 20,
    marginBottom: 14,
    gap: 8,
  },
  eventCard: {
    backgroundColor: '#5B7C44',
    borderRadius: 20,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(255, 255, 255, 0.78)',
    marginBottom: 2,
  },
  eventBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 14,
    backgroundColor: BRAND.colors.surface,
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
  },
  activeTab: {
    backgroundColor: BRAND.colors.ink,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.colors.inkMuted,
  },
  activeTabText: {
    color: '#FFFFFF',
  },
  list: {
    paddingHorizontal: 20,
    gap: 12,
  },
  card: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: 22,
    padding: 18,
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
    gap: 8,
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: BRAND.colors.ink,
    flex: 1,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  badge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  badgePending: {
    backgroundColor: BRAND.colors.sageSubtle,
  },
  badgeCompleted: {
    backgroundColor: BRAND.colors.surfaceMuted,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeTextPending: {
    color: BRAND.colors.sageDeep,
  },
  badgeTextCompleted: {
    color: BRAND.colors.inkMuted,
  },
  cardDesc: {
    fontSize: 14,
    color: BRAND.colors.inkSecondary,
    lineHeight: 20,
    marginBottom: 14,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BRAND.colors.surfaceMuted,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardDate: {
    fontSize: 12,
    color: BRAND.colors.inkMuted,
  },
  startPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND.colors.ink,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  startPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyCard: {
    marginTop: 40,
    backgroundColor: BRAND.colors.surface,
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  emptyText: {
    color: BRAND.colors.inkMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
