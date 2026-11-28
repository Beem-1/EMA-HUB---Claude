import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Platform, Alert, Dimensions } from 'react-native';
import { supabase } from '../../utils/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { LineChart } from 'react-native-chart-kit';
import { Line as SvgLine } from 'react-native-svg';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getLocalizedField } from '../../utils/i18n';

const COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', 
  '#06b6d4', '#3b82f6', '#8b5cf6', '#d946ef', '#f43f5e'
];

export default function ReportScreen() {
  const [loading, setLoading] = useState(true);
  const [sessionDate, setSessionDate] = useState<Date | null>(null);
  const [rawData, setRawData] = useState<any[]>([]);
  const [hiddenQuestions, setHiddenQuestions] = useState<Set<string>>(new Set());
  const insets = useSafeAreaInsets();
  const screenWidth = Dimensions.get('window').width;
  const { t, i18n } = useTranslation();
  const isFi = i18n.language === 'fi';

  const fetchReportData = async () => {
    setLoading(true);
    const pId = await AsyncStorage.getItem('participant_id');
    if (!pId) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('responses')
      .select('created_at, answer_value, surveys(title, translations), questions(text, question_type, options, translations)')
      .eq('participant_id', pId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    if (data) {
      setRawData(data);
    }
    
    const { data: pData } = await supabase
      .from('participants')
      .select('estimated_session_date, actual_session_date')
      .eq('id', pId)
      .single();
    if (pData) {
      const d = pData.actual_session_date || pData.estimated_session_date;
      if (d) setSessionDate(new Date(d));
    }
    
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchReportData();
    }, [])
  );

  const toggleQuestion = (qText: string) => {
    setHiddenQuestions(prev => {
      const next = new Set(prev);
      if (next.has(qText)) next.delete(qText);
      else next.add(qText);
      return next;
    });
  };

  const chartData = useMemo(() => {
    if (!rawData || rawData.length === 0) return null;

    // Filter only daily surveys for the progression dashboard
    const dailyResponses = rawData.filter(r => {
      const title = getLocalizedField(r.surveys, i18n.language, 'title').toLowerCase();
      return title.includes('daily') || title.includes('päivä');
    });

    if (dailyResponses.length === 0) return null;

    // 1. Get unique sessions (grouped by day and hour)
    const dateMap = new Map();
    dailyResponses.forEach(r => {
      const d = new Date(r.created_at);
      // Group by day and hour to allow multiple surveys per day without overwriting
      const sessionKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.getHours()}h`;
      if (!dateMap.has(sessionKey)) {
        dateMap.set(sessionKey, { label: `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`, time: d.getTime() });
      }
    });
    const uniqueSessions = Array.from(dateMap.keys()).sort((a,b) => dateMap.get(a).time - dateMap.get(b).time);
    const labels = uniqueSessions.map(k => dateMap.get(k).label);

    // 2. Group by question
    const questionsMap = new Map();
    dailyResponses.forEach(r => {
      const q = r.questions as any;
      if (!q) return;
      const qText = getLocalizedField(q, i18n.language, 'text');
      if (!qText) return;
      
      // Fix NaN issue: extract the nested .value if it's an object
      let val = r.answer_value;
      if (val && typeof val === 'object' && val.value !== undefined) {
        val = val.value;
      }
      
      const numVal = parseFloat(val);
      if (isNaN(numVal)) return; // Only plot numerical answers

      if (!questionsMap.has(qText)) {
        questionsMap.set(qText, { dataMap: new Map() });
      }

      const d = new Date(r.created_at);
      const sessionKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.getHours()}h`;
      
      questionsMap.get(qText).dataMap.set(sessionKey, numVal);
    });

    // 3. Build datasets
    const datasets: any[] = [];
    const legendItems: any[] = [];
    let colorIndex = 0;

    Array.from(questionsMap.keys()).forEach(qText => {
      const qData = questionsMap.get(qText);
      const color = COLORS[colorIndex % COLORS.length];
      colorIndex++;

      legendItems.push({ text: qText, color });

      if (hiddenQuestions.has(qText)) return;

      const dataPoints = uniqueSessions.map(sessionKey => {
        return qData.dataMap.has(sessionKey) ? qData.dataMap.get(sessionKey) : null;
      });

      // To handle nulls in react-native-chart-kit without crashing, we map null to a fallback, 
      // but react-native-chart-kit treats 0 as a value. We can interpolate or just use 0.
      // 0 is standard for this library if points are missing.
      const safeDataPoints = dataPoints.map(p => p === null ? 0 : p);

      if (safeDataPoints.length > 0) {
        datasets.push({
          data: safeDataPoints,
          color: (opacity = 1) => color,
          strokeWidth: 3
        });
      }
    });

    // Add an invisible boundary dataset to force the Y-axis to span 0-100
    // react-native-chart-kit automatically scales to the data's min/max.
    datasets.push({
      data: uniqueSessions.map(() => 100), // Max boundary
      color: () => 'rgba(0,0,0,0)' // Invisible line and dots
    });
    datasets.push({
      data: uniqueSessions.map(() => 0), // Min boundary
      color: () => 'rgba(0,0,0,0)'
    });

    if (labels.length === 0) return null;

    let interventionIndex = -1;
    if (sessionDate) {
      const sTime = sessionDate.getTime();
      let closestDiff = Infinity;
      uniqueSessions.forEach((key, idx) => {
        const time = dateMap.get(key).time;
        const diff = Math.abs(time - sTime);
        if (diff < closestDiff) {
          closestDiff = diff;
          interventionIndex = idx;
        }
      });
    }

    return { labels, datasets, legendItems, interventionIndex };
  }, [rawData, hiddenQuestions, isFi, sessionDate]);

  const downloadCSV = () => {
    if (Platform.OS === 'web') {
      let csv = 'Date,Survey,Question,Answer\n';
      rawData.forEach(r => {
        const date = new Date(r.created_at).toISOString();
        const survey = getLocalizedField(r.surveys, i18n.language, 'title') || 'Unknown';
        const question = getLocalizedField(r.questions, i18n.language, 'text') || 'Unknown';
        
        // Extract value
        let answer = r.answer_value;
        if (answer && typeof answer === 'object' && answer.value !== undefined) {
          answer = answer.value;
        } else if (typeof answer === 'object') {
          answer = JSON.stringify(answer);
        }

        const escapedQ = question.replace(/"/g, '""');
        const escapedA = String(answer).replace(/"/g, '""');
        csv += `${date},"${survey}","${escapedQ}","${escapedA}"\n`;
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'my_study_data.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      Alert.alert(t('report.notice_title'), t('report.notice_msg'));
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('report.title')}</Text>
        <TouchableOpacity style={styles.downloadBtn} onPress={downloadCSV}>
          <Text style={styles.downloadBtnText}>{t('report.export_csv')}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4f46e5" />
        </View>
      ) : chartData === null ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>{t('report.no_daily_data')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.subtitle}>{t('report.daily_progression')}</Text>
          
          {chartData.datasets.length > 0 ? (
            <View style={styles.chartWrapper}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <LineChart
                  data={{
                    labels: chartData.labels,
                    datasets: chartData.datasets
                  }}
                  width={Math.max(screenWidth - 48, chartData.labels.length * 60)} 
                  height={250}
                  yAxisLabel=""
                  yAxisSuffix=""
                  fromZero={true}
                  segments={5}
                  withVerticalLines={false}
                  withHorizontalLines={true}
                  chartConfig={{
                    backgroundColor: '#ffffff',
                    backgroundGradientFrom: '#ffffff',
                    backgroundGradientTo: '#ffffff',
                    decimalPlaces: 0,
                    color: (opacity = 1) => `rgba(0, 0, 0, ${opacity})`,
                    labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
                    style: { borderRadius: 16 },
                    propsForDots: { r: "4", strokeWidth: "2" }
                  }}
                  bezier
                  style={{ marginVertical: 8, borderRadius: 16 }}
                  renderDotContent={({x, y, index}) => {
                    if (chartData.interventionIndex === index && y < 20) {
                      return (
                        <SvgLine key={`line-${index}`} x1={x} y1={0} x2={x} y2={250} stroke="rgba(79, 70, 229, 0.4)" strokeWidth="3" strokeDasharray="5, 5" />
                      );
                    }
                    return null;
                  }}
                />
              </ScrollView>
            </View>
          ) : (
            <View style={styles.centerBox}>
               <Text style={{color: '#64748b'}}>{t('report.select_question')}</Text>
            </View>
          )}

          <View style={styles.legendContainer}>
            <Text style={styles.legendTitle}>{t('report.toggle_questions')}</Text>

            {chartData.interventionIndex !== -1 && (
              <View style={[styles.legendItem, { borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingBottom: 16, marginBottom: 8 }]}>
                <View style={[styles.legendColorBox, { backgroundColor: 'transparent', borderWidth: 2, borderColor: 'rgba(79, 70, 229, 0.4)', borderStyle: 'dashed' }]} />
                <Text style={[styles.legendText, { fontStyle: 'italic', color: '#4f46e5', fontWeight: '500' }]}>
                  {t('report.intervention_date')}
                </Text>
              </View>
            )}

            {chartData.legendItems.map((item: any, idx: number) => {
              const isHidden = hiddenQuestions.has(item.text);
              return (
                <TouchableOpacity 
                  key={idx} 
                  style={[styles.legendItem, isHidden && styles.legendItemHidden]}
                  onPress={() => toggleQuestion(item.text)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.legendColorBox, { backgroundColor: isHidden ? '#cbd5e1' : item.color }]} />
                  <Text style={[styles.legendText, isHidden && styles.legendTextHidden]} numberOfLines={2}>
                    {item.text}
                  </Text>
                  <MaterialIcons 
                    name={isHidden ? "visibility-off" : "visibility"} 
                    size={20} 
                    color={isHidden ? '#94a3b8' : item.color} 
                    style={{ marginLeft: 'auto' }}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingHorizontal: 24, 
    paddingTop: 24, 
    paddingBottom: 16 
  },
  title: { fontSize: 28, fontWeight: 'bold', color: '#0f172a' },
  downloadBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  downloadBtnText: { color: 'white', fontWeight: '600', fontSize: 14 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  centerBox: { height: 250, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, marginBottom: 16 },
  emptyText: { color: '#64748b', fontSize: 16 },
  scroll: { padding: 24, paddingBottom: 100 },
  subtitle: { fontSize: 18, fontWeight: '600', color: '#334155', marginBottom: 16 },
  chartWrapper: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 10,
    paddingRight: 0,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2
  },
  legendContainer: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2
  },
  legendTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 12
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  legendItemHidden: {
    opacity: 0.6
  },
  legendColorBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    marginRight: 12
  },
  legendText: {
    fontSize: 14,
    color: '#1e293b',
    flex: 1,
    paddingRight: 10
  },
  legendTextHidden: {
    color: '#94a3b8',
    textDecorationLine: 'line-through'
  }
});
