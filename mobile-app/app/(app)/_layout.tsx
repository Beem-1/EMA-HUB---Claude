import { Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { useTranslation } from 'react-i18next';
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
        tabBarLabelPosition: 'beside-icon',
        tabBarStyle: {
          position: 'absolute',
          bottom: 18,
          left: 20,
          right: 20,
          backgroundColor: BRAND.colors.surface,
          borderRadius: 999,
          height: 60,
          paddingHorizontal: 8,
          borderTopWidth: 1,
          borderWidth: 1,
          borderColor: BRAND.colors.border,
          shadowColor: '#1A2414',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.08,
          shadowRadius: 18,
          elevation: 5,
        },
        tabBarItemStyle: {
          height: 58,
        },
        tabBarLabelStyle: {
          fontSize: 13,
          fontWeight: '600',
          marginLeft: 8,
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
