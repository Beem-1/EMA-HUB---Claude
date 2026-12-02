import { Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { BRAND } from '../../constants/brand';

export default function AppLayout() {
  usePushNotifications();
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: BRAND.colors.ink,
        tabBarInactiveTintColor: BRAND.colors.inkMuted,
        headerShown: false,
        // Label below the icon: beside-icon gave each of the three tabs too little
        // width, so "Surveys" was truncated to "Surv…" (FI labels are longer still).
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          position: 'absolute',
          bottom: 18,
          left: 20,
          right: 20,
          backgroundColor: BRAND.colors.surface,
          borderRadius: BRAND.radius.pill,
          height: 72,
          paddingHorizontal: 8,
          borderTopWidth: 1,
          borderWidth: 1,
          borderColor: BRAND.colors.border,
          shadowColor: BRAND.colors.shadow,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.08,
          shadowRadius: 18,
          elevation: 5,
        },
        tabBarItemStyle: {
          height: 68,
          paddingTop: 8,
          paddingBottom: 6,
        },
        tabBarLabelStyle: {
          ...(Platform.OS === 'web' ? { fontFamily: BRAND.fonts.body } : null),
          fontSize: BRAND.fontSize.xs,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('dashboard.tab_surveys'),
          tabBarIcon: ({ color }) => <Feather name="clipboard" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: t('dashboard.tab_chat'),
          tabBarIcon: ({ color }) => <Feather name="message-circle" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="report"
        options={{
          title: t('dashboard.tab_report'),
          tabBarIcon: ({ color }) => <Feather name="bar-chart-2" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="survey/[id]"
        options={{
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
    </Tabs>
  );
}
