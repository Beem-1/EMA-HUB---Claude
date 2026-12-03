import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Text } from '../../components/AppText';
import Svg, { Path, Circle, Line, Text as SvgText, Defs, LinearGradient, Stop, Rect, Polygon } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../utils/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getLocalizedField } from '../../utils/i18n';
import { formatChartStamp } from '../../utils/format';
import { BRAND, BRAND_CHART } from '../../constants/brand';

const SERIES_COLORS: readonly string[] = BRAND_CHART;
// Colour is never the only cue: every series also gets its own dash pattern and
// marker shape (WCAG 1.4.1 Use of Color).
const SERIES_DASH: (string | undefined)[] = [undefined, '9 4', '2 4', '10 3 2 3', '5 3'];
const SERIES_MARKERS = ['circle', 'square', 'diamond', 'triangle', 'circle'] as const;

function SeriesMarker({
  shape,
  cx,
  cy,
  r,
  color,
}: {
  shape: (typeof SERIES_MARKERS)[number];
  cx: number;
  cy: number;
  r: number;
  color: string;
}) {
  const common = { fill: BRAND.colors.surface, stroke: color, strokeWidth: 2.5, strokeLinejoin: 'round' as const };
  if (shape === 'square') {
    return <Rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={1.5} {...common} />;
  }
  if (shape === 'diamond') {
    const d = r * 1.3;
    return <Polygon points={`${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`} {...common} />;
  }
  if (shape === 'triangle') {
    const d = r * 1.3;
    return <Polygon points={`${cx},${cy - d} ${cx + d},${cy + d * 0.8} ${cx - d},${cy + d * 0.8}`} {...common} />;
  }
  return <Circle cx={cx} cy={cy} r={r} {...common} />;
}

function buildSmoothSvgPath(pts: { x: number; y: number }[]) {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  // Straight segments: measurements are sparse, so smoothing would imply
  // values between observations that were never recorded.
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x} ${pts[i].y}`;
  }
  return d;
}

export default function ReportScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [rawData, setRawData] = useState<any[]>([]);
  const [hiddenQuestions, setHiddenQuestions] = useState<Set<string>>(new Set());
  const [sessionDate, setSessionDate] = useState<Date | null>(null);
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();

  const fetchReportData = async () => {
    setLoading(true);
    const pId = await AsyncStorage.getItem('participant_id');
    if (!pId) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('responses')
      .select(
        'created_at, answer_value, surveys(title, translations), questions(text, question_type, options, translations)'
      )
      .eq('participant_id', pId)
      .order('created_at', { ascending: true });

    if (!error && data) {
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
    setHiddenQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(qText)) next.delete(qText);
      else next.add(qText);
      return next;
    });
  };

  const chartData = useMemo(() => {
    if (!rawData || rawData.length === 0) return null;

    // Plot all numerical items across any study survey (normalized to 0–100% of each item's scale so 1–5 Likert & 0–100 VAS coexist cleanly!)
    const dailyResponses = rawData.filter((r) => {
      let val = r.answer_value;
      if (val && typeof val === 'object' && val.value !== undefined) val = val.value;
      return val !== null && val !== '' && !isNaN(Number(val));
    });

    if (dailyResponses.length === 0) return null;

    const dateMap = new Map<string, { label: string; time: number }>();
    dailyResponses.forEach((r) => {
      const d = new Date(r.created_at);
      const sessionKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')} ${d.getHours()}h`;
      if (!dateMap.has(sessionKey)) {
        dateMap.set(sessionKey, {
          label: formatChartStamp(d, i18n.language),
          time: d.getTime(),
        });
      }
    });

    const uniqueSessions = Array.from(dateMap.keys()).sort(
      (a, b) => dateMap.get(a)!.time - dateMap.get(b)!.time
    );
    const labels = uniqueSessions.map((k) => dateMap.get(k)!.label);

    const questionsMap = new Map<string, Map<string, number>>();
    dailyResponses.forEach((r) => {
      const q = r.questions as any;
      if (!q) return;
      const qText = getLocalizedField(q, i18n.language, 'text');
      if (!qText) return;

      let val = r.answer_value;
      if (val && typeof val === 'object' && val.value !== undefined) {
        val = val.value;
      }

      const numVal = parseFloat(val);
      if (isNaN(numVal)) return;

      // Normalize 1-5 / 1-7 Likert or custom ranges onto 0-100 chart canvas if max <= 10
      const maxScale = Number(q.options?.scale || q.options?.max || 100);
      const minScale = Number(q.options?.min ?? (q.options?.scale ? 1 : 0));
      const normalized =
        maxScale > minScale && maxScale !== 100
          ? Math.round(((numVal - minScale) / (maxScale - minScale)) * 100)
          : numVal;

      if (!questionsMap.has(qText)) {
        questionsMap.set(qText, new Map());
      }

      const d = new Date(r.created_at);
      const sessionKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')} ${d.getHours()}h`;

      questionsMap.get(qText)!.set(sessionKey, normalized);
    });

    const series: { text: string; color: string; index: number; values: (number | null)[] }[] = [];
    const legendItems: { text: string; color: string }[] = [];
    let colorIndex = 0;

    Array.from(questionsMap.keys()).forEach((qText) => {
      const dataMap = questionsMap.get(qText)!;
      const color = SERIES_COLORS[colorIndex % SERIES_COLORS.length];
      colorIndex++;

      legendItems.push({ text: qText, color });
      if (hiddenQuestions.has(qText)) return;

      series.push({
        text: qText,
        color,
        index: colorIndex - 1,
        values: uniqueSessions.map((k) => (dataMap.has(k) ? dataMap.get(k)! : null)),
      });
    });

    let interventionIndex = -1;
    if (sessionDate && uniqueSessions.length > 0) {
      const sTime = sessionDate.getTime();
      let closestDiff = Infinity;
      uniqueSessions.forEach((key, idx) => {
        const diff = Math.abs(dateMap.get(key)!.time - sTime);
        if (diff < closestDiff) {
          closestDiff = diff;
          interventionIndex = idx;
        }
      });
    }

    return { labels, series, legendItems, interventionIndex };
  }, [rawData, hiddenQuestions, i18n.language, sessionDate]);

  const downloadCSV = () => {
    if (Platform.OS === 'web') {
      const escapeCsvCell = (val: unknown) => {
        let s = String(val ?? '');
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
      };
      let csv = 'Date,Survey,Question,Answer\n';
      rawData.forEach((r) => {
        const date = new Date(r.created_at).toISOString();
        const survey = getLocalizedField(r.surveys, i18n.language, 'title') || 'Unknown';
        const question = getLocalizedField(r.questions, i18n.language, 'text') || 'Unknown';

        let answer = r.answer_value;
        if (answer && typeof answer === 'object' && answer.value !== undefined) {
          answer = answer.value;
        } else if (typeof answer === 'object') {
          answer = JSON.stringify(answer);
        }

        csv += `${date},${escapeCsvCell(survey)},${escapeCsvCell(question)},${escapeCsvCell(answer)}\n`;
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'my_study_data.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  };

  // Custom Zero-Warning SVG Chart Geometry
  const svgHeight = 220;
  const padLeft = 36;
  const padRight = 40; // room for the last x-axis label, which is centred on the final point
  const padTop = 20;
  const padBottom = 34;
  const plotH = svgHeight - padTop - padBottom;
  const labelCount = chartData?.labels.length || 1;
  // Card inner width = app width (capped at the 440px web frame) − scroll padding
  // (2×20) − card padding (2×20) − border (2×1)
  const minChartWidth = Math.max(240, Math.min(windowWidth, 440) - 82);
  const svgWidth = Math.max(minChartWidth, padLeft + padRight + Math.max(1, labelCount - 1) * 86);
  const plotW = svgWidth - padLeft - padRight;

  const getX = (idx: number) =>
    labelCount <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (labelCount - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('report.title')}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.downloadBtn}
          onPress={downloadCSV}
        >
          <Feather name="download" size={14} color={BRAND.colors.surface} />
          <Text style={styles.downloadBtnText}>{t('report.export_csv')}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={BRAND.colors.sageDeep} />
        </View>
      ) : chartData === null ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>{t('report.no_daily_data')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.chartCard}>
            <View style={styles.chartCardHeader}>
              <Text style={styles.subtitle}>{t('report.daily_progression')}</Text>
              <Text style={styles.scaleBadge}>{t('report.scale_badge')}</Text>
            </View>

            {chartData.series.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`${t('report.daily_progression')}: ${chartData.series
                  .map((s) => {
                    const vals = s.values.filter((v): v is number => v !== null);
                    return vals.length
                      ? `${s.text} ${vals[0]} → ${vals[vals.length - 1]}`
                      : s.text;
                  })
                  .join('; ')}`}
              >
                <Svg width={svgWidth} height={svgHeight}>
                  <Defs>
                    <LinearGradient id="sagePlotBg" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={BRAND.colors.plotTint} stopOpacity="0.9" />
                      <Stop offset="1" stopColor={BRAND.colors.surface} stopOpacity="0.2" />
                    </LinearGradient>
                  </Defs>

                  <Rect
                    x={padLeft}
                    y={padTop}
                    width={plotW}
                    height={plotH}
                    rx={12}
                    fill="url(#sagePlotBg)"
                  />

                  {/* Contained horizontal gridlines */}
                  {[100, 75, 50, 25, 0].map((tick) => {
                    const y = getY(tick);
                    return (
                      <React.Fragment key={tick}>
                        <Line
                          x1={padLeft}
                          y1={y}
                          x2={padLeft + plotW}
                          y2={y}
                          stroke={BRAND.colors.border}
                          strokeWidth="1"
                          strokeDasharray="3 4"
                        />
                        <SvgText
                          x={padLeft - 8}
                          y={y + 4}
                          fontSize="10"
                          fill={BRAND.colors.inkMuted}
                          textAnchor="end"
                        >
                          {tick}
                        </SvgText>
                      </React.Fragment>
                    );
                  })}

                  {/* Intervention marker */}
                  {chartData.interventionIndex !== -1 && (
                    <Line
                      x1={getX(chartData.interventionIndex)}
                      y1={padTop}
                      x2={getX(chartData.interventionIndex)}
                      y2={padTop + plotH}
                      stroke={BRAND.colors.warmAlert}
                      strokeWidth="1.75"
                      strokeDasharray="4 4"
                    />
                  )}

                  {/* Smooth spline series + dots */}
                  {chartData.series.map((s, sIdx) => {
                    const pts = s.values
                      .map((v, idx) => (v === null ? null : { x: getX(idx), y: getY(v), v }))
                      .filter(Boolean) as { x: number; y: number; v: number }[];
                    return (
                      <React.Fragment key={sIdx}>
                        <Path
                          d={buildSmoothSvgPath(pts)}
                          fill="none"
                          stroke={s.color}
                          strokeWidth="2.75"
                          strokeLinecap="round"
                          strokeDasharray={SERIES_DASH[s.index % SERIES_DASH.length]}
                        />
                        {pts.map((pt, pIdx) => (
                          <SeriesMarker
                            key={pIdx}
                            shape={SERIES_MARKERS[s.index % SERIES_MARKERS.length]}
                            cx={pt.x}
                            cy={pt.y}
                            r={4.5}
                            color={s.color}
                          />
                        ))}
                      </React.Fragment>
                    );
                  })}

                  {/* X-axis session timestamps */}
                  {chartData.labels.map((lbl, idx) => (
                    <SvgText
                      key={idx}
                      x={getX(idx)}
                      y={svgHeight - 8}
                      fontSize="10"
                      fill={BRAND.colors.inkMuted}
                      textAnchor="middle"
                    >
                      {lbl}
                    </SvgText>
                  ))}
                </Svg>
              </ScrollView>
            ) : (
              <View style={styles.centerBox}>
                <Text style={{ color: BRAND.colors.inkMuted }}>{t('report.select_question')}</Text>
              </View>
            )}
          </View>

          <View style={styles.legendContainer}>
            <Text style={styles.legendTitle}>{t('report.toggle_questions')}</Text>

            {chartData.interventionIndex !== -1 && (
              <View style={styles.interventionRow}>
                <View style={styles.interventionDash} />
                <Text style={styles.interventionLabel}>{t('report.intervention_date')}</Text>
              </View>
            )}

            {chartData.legendItems.map((item, idx) => {
              const isHidden = hiddenQuestions.has(item.text);
              return (
                <TouchableOpacity
                  key={idx}
                  accessibilityRole="button"
                  accessibilityLabel={item.text}
                  accessibilityState={{ selected: !isHidden }}
                  style={[styles.legendItem, isHidden && styles.legendItemHidden]}
                  onPress={() => toggleQuestion(item.text)}
                  activeOpacity={0.75}
                >
                  <Svg width={30} height={14} accessible={false}>
                    <Line
                      x1={0}
                      y1={7}
                      x2={30}
                      y2={7}
                      stroke={isHidden ? BRAND.colors.borderStrong : item.color}
                      strokeWidth="2.5"
                      strokeDasharray={SERIES_DASH[idx % SERIES_DASH.length]}
                    />
                    <SeriesMarker
                      shape={SERIES_MARKERS[idx % SERIES_MARKERS.length]}
                      cx={15}
                      cy={7}
                      r={4}
                      color={isHidden ? BRAND.colors.borderStrong : item.color}
                    />
                  </Svg>
                  <Text
                    style={[styles.legendText, isHidden && styles.legendTextHidden]}
                    numberOfLines={2}
                  >
                    {item.text}
                  </Text>
                  <Feather
                    name={isHidden ? 'eye-off' : 'eye'}
                    size={17}
                    color={isHidden ? BRAND.colors.inkMuted : item.color}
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
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: BRAND.space[6],
    paddingTop: BRAND.space[3],
    paddingBottom: BRAND.space[4],
  },
  title: {
    fontSize: BRAND.fontSize['3xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[2],
    backgroundColor: BRAND.colors.ink,
    paddingHorizontal: BRAND.space[4],
    paddingVertical: BRAND.space[2],
    borderRadius: BRAND.radius.pill,
  },
  downloadBtnText: {
    color: BRAND.colors.surface,
    fontWeight: '600',
    fontSize: BRAND.fontSize.sm,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerBox: {
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    color: BRAND.colors.inkMuted,
    fontSize: BRAND.fontSize.base,
  },
  scroll: {
    paddingHorizontal: BRAND.space[5],
    paddingBottom: 112,
    gap: BRAND.space[4],
  },
  chartCard: {
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.card,
    padding: BRAND.space[5],
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  chartCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: BRAND.space[3],
  },
  subtitle: {
    fontSize: BRAND.fontSize.base,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  scaleBadge: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
    backgroundColor: BRAND.colors.sageSubtle,
    paddingHorizontal: BRAND.space[3],
    paddingVertical: BRAND.space[1],
    borderRadius: BRAND.radius.pill,
  },
  legendContainer: {
    backgroundColor: BRAND.colors.surface,
    padding: BRAND.space[5],
    borderRadius: BRAND.radius.card,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  legendTitle: {
    fontSize: BRAND.fontSize.sm,
    fontWeight: '700',
    color: BRAND.colors.inkMuted,
    marginBottom: BRAND.space[3],
  },
  interventionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[3],
    paddingBottom: BRAND.space[3],
    marginBottom: BRAND.space[2],
    borderBottomWidth: 1,
    borderBottomColor: BRAND.colors.surfaceMuted,
  },
  interventionDash: {
    width: 14,
    height: 3,
    backgroundColor: BRAND.colors.warmAlert,
    borderRadius: 2,
  },
  interventionLabel: {
    fontSize: BRAND.fontSize.sm,
    fontWeight: '600',
    color: BRAND.colors.warmAlert,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[3],
    paddingVertical: BRAND.space[3],
    borderBottomWidth: 1,
    borderBottomColor: BRAND.colors.surfaceMuted,
  },
  legendItemHidden: {
    opacity: 0.55,
  },
  legendColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  legendText: {
    fontSize: BRAND.fontSize.md,
    color: BRAND.colors.ink,
    flex: 1,
    fontWeight: '500',
  },
  legendTextHidden: {
    color: BRAND.colors.inkMuted,
    textDecorationLine: 'line-through',
  },
});
