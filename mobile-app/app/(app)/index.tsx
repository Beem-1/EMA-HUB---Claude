import React, { useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Platform, Alert, AppState, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getLocalizedField } from '../../utils/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../utils/supabase';
import { registerWebPush } from '../../utils/webPush';
import ReminderSetup from '../../components/ReminderSetup';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { syncOfflineQueue } from '../../utils/offlineQueue';

export default function HomeDashboard() {
  const [pendingSurveys, setPendingSurveys] = useState<any[]>([]);
  const [completedSurveys, setCompletedSurveys] = useState<any[]>([]);
  const [eventSurveys, setEventSurveys] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'pending' | 'completed'>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [participantCode, setParticipantCode] = useState<string | null>(null);
  const router = useRouter();
  const appState = useRef(AppState.currentState);
  const { t, i18n } = useTranslation();
  
  // Register web push notifications on web platform
  useEffect(() => {
    if (Platform.OS === 'web') {
      registerWebPush();
      
      // Forcefully update the Service Worker to bypass iOS aggressive caching
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(registrations => {
          for (let registration of registrations) {
            registration.update();
          }
        });
      }
    }

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        fetchSurveys();
      }
      appState.current = nextAppState;
    });

    let handleWebFocus: () => void;
    let handleSWMessage: (event: MessageEvent) => void;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      handleWebFocus = () => {
        if (document.visibilityState === 'visible') {
          fetchSurveys();
        }
      };
      handleSWMessage = (event: MessageEvent) => {
        if (event.data && event.data.type === 'PUSH_RECEIVED') {
          fetchSurveys();
        }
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

  const fetchSurveys = async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    else setRefreshing(true);
    
    // Silently attempt to sync any offline surveys before fetching new ones
    await syncOfflineQueue();
    
    // Fetch all currently active surveys
    const { data: activeSurveys } = await supabase
      .from('surveys')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    // Identify which ones the participant has already answered
    const pId = await AsyncStorage.getItem('participant_id');
    const pCode = await AsyncStorage.getItem('participant_code');
    setParticipantCode(pCode);
    
    // Fetch responses (only used for event surveys now)
    const { data: responsesData } = await supabase
      .from('responses')
      .select('survey_id')
      .eq('participant_id', pId);

    // Fetch schedules
    const { data: scheduleData } = await supabase
      .from('schedules')
      .select('*, surveys(*)')
      .eq('participant_id', pId);

    const completedEventSet = new Set(responsesData?.map(r => r.survey_id) || []);
    const events = activeSurveys?.filter(s => s.trigger_type === 'event') || [];
    setEventSurveys(events.filter(s => !completedEventSet.has(s.id)));

    const now = new Date();
    const pendingSch: any[] = [];
    const completedSch: any[] = [];
    
    if (scheduleData) {
      for (const sch of scheduleData) {
         if (!sch.surveys || !sch.surveys.is_active) continue;
         
         const schItem = { ...sch.surveys, schedule_id: sch.id, trigger_time: sch.trigger_time, status: sch.status };
         
         if (sch.status === 'completed') {
           completedSch.push(schItem);
         } else {
           // Add a 5 minute buffer in case phone clock is slightly behind server clock
           const bufferNow = new Date(now.getTime() + 5 * 60000);
           if (sch.status === 'sent' || (sch.status === 'pending' && new Date(sch.trigger_time) <= bufferNow)) {
             pendingSch.push(schItem);
           }
         }
      }
    }
    
    // Deduplicate pending schedules to ensure max 1 piece of each survey is available
    const uniquePendingSch = Object.values(pendingSch.reduce((acc, curr) => {
      // Keep the most recent trigger_time
      if (!acc[curr.id] || new Date(curr.trigger_time) > new Date(acc[curr.id].trigger_time)) {
        acc[curr.id] = curr;
      }
      return acc;
    }, {} as Record<string, any>));

    const completedEvents = events.filter(s => completedEventSet.has(s.id));
    
    uniquePendingSch.sort((a: any, b: any) => new Date(b.trigger_time).getTime() - new Date(a.trigger_time).getTime());
    completedSch.sort((a,b) => new Date(b.trigger_time).getTime() - new Date(a.trigger_time).getTime());

    setPendingSurveys(uniquePendingSch);
    setCompletedSurveys([...completedEvents, ...completedSch]);
    
    if (!isRefresh) setLoading(false);
    else setRefreshing(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchSurveys();
    }, [])
  );

  const handleRefresh = useCallback(() => {
    fetchSurveys(true);
  }, []);

  const handleLogout = async () => {
    await AsyncStorage.removeItem('participant_code');
    await AsyncStorage.removeItem('participant_id');
    router.replace('/login');
  };



  const handleEventPress = (surveyId: string) => {
    if (Platform.OS === 'web') {
      if (window.confirm(t('dashboard.start_survey_msg'))) {
        router.push(`/survey/${surveyId}`);
      }
    } else {
      Alert.alert(
        t('dashboard.start_survey_title'), 
        t('dashboard.start_survey_msg'),
        [
          { text: t('dashboard.cancel'), style: 'cancel' },
          { text: t('dashboard.start'), onPress: () => router.push(`/survey/${surveyId}`) }
        ]
      );
    }
  };

  const currentDataset = activeTab === 'pending' ? pendingSurveys : completedSurveys;

  const renderItem = ({ item }: { item: any }) => {
    const isCompleted = activeTab === 'completed';
    const isEvent = item.trigger_type === 'event';
    return (
      <TouchableOpacity 
        style={[styles.card, isCompleted && { opacity: 0.7 }]}
        onPress={isCompleted ? undefined : () => router.push(item.schedule_id ? `/survey/${item.id}?scheduleId=${item.schedule_id}` : `/survey/${item.id}`)}
        activeOpacity={isCompleted ? 1 : 0.8}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>
          {getLocalizedField(item, i18n.language, 'title')}
        </Text>
          <View style={[styles.badge, isCompleted && { backgroundColor: '#dcfce7' }]}>
            <Text style={[styles.badgeText, isCompleted && { color: '#15803d' }]}>
              {isCompleted ? t('dashboard.badge_completed') : t('dashboard.badge_pending')}
            </Text>
          </View>
        </View>
        <Text style={styles.cardDesc} numberOfLines={2}>
          {getLocalizedField(item, i18n.language, 'description') || t('dashboard.no_description')}
        </Text>
        <Text style={styles.cardDate}>
          {item.trigger_time 
            ? `${t('dashboard.scheduled')}${new Date(item.trigger_time).toLocaleDateString()} ${new Date(item.trigger_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : `${t('dashboard.added')}${new Date(item.created_at).toLocaleDateString()}`
          }
        </Text>
        

      </TouchableOpacity>
    );
  };

  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{t('dashboard.title')}</Text>
          {participantCode && <Text style={{ color: '#64748b', fontSize: 14, marginTop: 4 }}>{t('dashboard.id')}{participantCode}</Text>}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>

          <TouchableOpacity onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            handleLogout();
          }}>
            <Text style={styles.logoutText}>{t('dashboard.logout')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ReminderSetup />

      {/* Event Trigger Buttons */}
      {eventSurveys.length > 0 && (
        <View style={styles.eventSection}>
          {eventSurveys.map(s => (
            <TouchableOpacity
              key={s.id}
              style={styles.eventBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                handleEventPress(s.id);
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.eventBtnIcon}>⚡</Text>
              <Text style={styles.eventBtnText}>
                {s.event_label === 'Intervention Completed' || s.title === 'Intervention Completed' 
                  ? t('dashboard.intervention_completed') 
                  : (i18n.language === 'fi' && (s.event_label_fi || s.title_fi) ? (s.event_label_fi || s.title_fi) : (s.event_label || s.title))}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.tabContainer}>
        <TouchableOpacity 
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
          <ActivityIndicator size="large" color="#4f46e5" />
        </View>
      ) : (
        <FlatList
          data={currentDataset}
          keyExtractor={(item) => item.schedule_id || item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, { paddingBottom: 100, flexGrow: 1 }]} // Extra padding for floating tab bar and flexGrow for empty state
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={['#4f46e5']}
              tintColor={'#4f46e5'}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>
                {activeTab === 'pending' 
                  ? t('dashboard.empty_pending')
                  : t('dashboard.empty_completed')}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#0f172a',
  },
  logoutText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: '600',
  },
  reportText: {
    color: '#4f46e5',
    fontSize: 16,
    fontWeight: '600',
  },
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderColor: '#e2e8f0',
  },
  tab: {
    paddingVertical: 12,
    marginRight: 24,
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#4f46e5',
  },
  tabText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#64748b',
  },
  activeTabText: {
    color: '#4f46e5',
    fontWeight: '600',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#64748b',
  },
  list: {
    padding: 24,
  },
  card: {
    backgroundColor: '#ffffff',
    padding: 20,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0f172a',
    flex: 1,
    marginRight: 10,
  },
  badge: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    color: '#d97706',
    fontSize: 12,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 16,
    lineHeight: 20,
  },
  cardDate: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '500',
  },
  eventSection: {
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  eventBtn: {
    backgroundColor: '#4f46e5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 16,
    marginBottom: 10,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  eventBtnIcon: {
    fontSize: 20,
    marginRight: 10,
  },
  eventBtnText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
  },
});
