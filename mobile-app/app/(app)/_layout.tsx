import { Tabs } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { useTranslation } from 'react-i18next';

export default function AppLayout() {
  usePushNotifications();
  const { t } = useTranslation();
  
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: '#4f46e5',
      tabBarInactiveTintColor: '#94a3b8',
      headerShown: false,
      tabBarStyle: {
        position: 'absolute',
        bottom: 25,
        left: 20,
        right: 20,
        backgroundColor: '#ffffff',
        borderRadius: 30,
        height: 65,
        paddingBottom: 0,
        borderTopWidth: 0,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 20,
        elevation: 5,
      },
      tabBarLabelStyle: {
        fontSize: 12,
        fontWeight: '600',
        marginBottom: 10,
      },
      tabBarIconStyle: {
        marginTop: 5,
      }
    }}>
      <Tabs.Screen 
        name="index" 
        options={{ 
          title: t('dashboard.tab_surveys'),
          tabBarIcon: ({ color, size }) => <MaterialIcons name="assignment" size={size} color={color} />
        }} 
      />
      <Tabs.Screen 
        name="chat" 
        options={{ 
          title: t('dashboard.tab_chat'),
          tabBarIcon: ({ color, size }) => <MaterialIcons name="chat" size={size} color={color} />
        }} 
      />
      <Tabs.Screen 
        name="report" 
        options={{ 
          title: t('dashboard.tab_report'),
          tabBarIcon: ({ color, size }) => <MaterialIcons name="insert-chart" size={size} color={color} />
        }} 
      />
      <Tabs.Screen 
        name="survey/[id]" 
        options={{ 
          href: null,
          tabBarStyle: { display: 'none' }
        }} 
      />
    </Tabs>
  );
}
