import { useState, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from '../utils/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export function usePushNotifications() {
  const [expoPushToken, setExpoPushToken] = useState('');
  const [notification, setNotification] = useState<any>(false);
  const notificationListener = useRef<any>(null);
  const responseListener = useRef<any>(null);

  const router = useRouter();
  useEffect(() => {
    if (Platform.OS !== 'web') {
      Notifications.getLastNotificationResponseAsync().then(response => {
        if (
          response &&
          response.notification.request.content.data?.surveyId &&
          response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER
        ) {
          console.log('Intercepted push notification from cold start:', response);
          const surveyId = response.notification.request.content.data.surveyId;
          const scheduleId = response.notification.request.content.data.scheduleId;
          
          if (surveyId) {
            if (scheduleId) {
              router.push(`/survey/${surveyId}?scheduleId=${scheduleId}`);
            } else {
              router.push(`/survey/${surveyId}`);
            }
          }
        }
      });
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' && 'serviceWorker' in navigator) {
      const handleMessage = (event: MessageEvent) => {
        if (event.data && event.data.type === 'EXPO_ROUTER_PUSH') {
          console.log('Received SW message to route:', event.data.url);
          router.push(event.data.url);
        }
      };
      navigator.serviceWorker.addEventListener('message', handleMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', handleMessage);
      };
    }
  }, []);

  useEffect(() => {
    registerForPushNotificationsAsync().then(token => {
      if (token) {
        setExpoPushToken(token);
        saveTokenToSupabase(token);
      }
    });

    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      setNotification(notification);
    });

    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('Intercepted push notification route:', response);
      const surveyId = response.notification.request.content.data?.surveyId;
      const scheduleId = response.notification.request.content.data?.scheduleId;
      if (surveyId) {
        if (scheduleId) {
          router.push(`/survey/${surveyId}?scheduleId=${scheduleId}`);
        } else {
          router.push(`/survey/${surveyId}`);
        }
      }
    });

    return () => {
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, []);

  async function saveTokenToSupabase(token: string) {
    try {
      const pId = await AsyncStorage.getItem('participant_id');
      if (!pId) return;

      // Upsert the token to the participant record
      await supabase
        .from('participants')
        .update({ push_token: token })
        .eq('id', pId);
    } catch (e) {
      console.error('Failed to save push token to Supabase', e);
    }
  }

  async function registerForPushNotificationsAsync() {
    let token;

    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }

    if (Device.isDevice) {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        // Did not get push permissions
        return;
      }
      try {
        const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
        token = (
          await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : { projectId: '00000000-0000-0000-0000-000000000000' })
        ).data;
      } catch(e) {
        console.log('Skipped Push Token - Missing EAS config in local development');
      }
    } else {
      console.log('Must use physical device for Push Notifications');
    }

    return token;
  }

  return { expoPushToken, notification };
}
