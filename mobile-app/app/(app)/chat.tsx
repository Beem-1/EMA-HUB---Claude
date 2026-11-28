import React, { useEffect, useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import { supabase } from '../../utils/supabase';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

export default function ChatScreen() {
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [participantId, setParticipantId] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const router = useRouter();
  const { t } = useTranslation();

  useEffect(() => {
    async function loadChat() {
      const pId = await AsyncStorage.getItem('participant_id');
      setParticipantId(pId);
      if (!pId) return;

      // 1. Fetch History
      const { data } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('participant_id', pId)
        .order('created_at', { ascending: true });
        
      if (data) setMessages(data);

      // 2. Subscribe to realtime inserts
      const channel = supabase
        .channel(`mobile_chat_${pId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `participant_id=eq.${pId}` },
          (payload) => {
            setMessages(prev => [...prev, payload.new]);
          }
        )
        .subscribe();

      return () => { supabase.removeChannel(channel); };
    }
    loadChat();
  }, []);

  const insets = useSafeAreaInsets();

  const sendMessage = async () => {
    if (!inputText.trim() || !participantId) return;
    
    const text = inputText;
    setInputText('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    
    await supabase.from('chat_messages').insert([{
      participant_id: participantId,
      sender_type: 'participant',
      text: text
    }]);
  };

  const renderMessage = ({ item }: { item: any }) => {
    const isMe = item.sender_type === 'participant';
    return (
      <View style={[styles.msgWrapper, isMe ? styles.msgRight : styles.msgLeft]}>
        <View style={[styles.msgBubble, isMe ? styles.msgBubbleMe : styles.msgBubbleThem]}>
          <Text style={[styles.msgText, isMe ? styles.msgTextMe : styles.msgTextThem]}>{item.text}</Text>
        </View>
        <Text style={styles.timeText}>
          {(() => {
            const date = new Date(item.created_at);
            const today = new Date();
            const isToday = date.getDate() === today.getDate() && 
                            date.getMonth() === today.getMonth() && 
                            date.getFullYear() === today.getFullYear();
            
            if (isToday) {
              return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            } else {
              return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            }
          })()}
        </Text>
      </View>
    );
  };

  return (
    <>
      <Stack.Screen 
        options={{
          title: t('chat.title'),
          headerShown: true,
          headerLeft: () => (
            <TouchableOpacity onPress={() => router.back()} style={{ marginLeft: -8, padding: 8 }}>
              <MaterialIcons name="arrow-back-ios" size={24} color="#4f46e5" />
            </TouchableOpacity>
          )
        }} 
      />
      <KeyboardAvoidingView 
        style={[styles.container, { paddingBottom: 0 }]} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={renderMessage}
        contentContainerStyle={[styles.list, { paddingBottom: 110 }]} // Extra padding for floating tab bar + input
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t('chat.empty')}</Text>
          </View>
        }
      />
      
      <View style={[styles.inputArea, { paddingBottom: insets.bottom + 85 }]}>
        <TextInput
          style={styles.input}
          placeholder={t('chat.placeholder')}
          placeholderTextColor="#9ca3af"
          value={inputText}
          onChangeText={setInputText}
          multiline
        />
        <TouchableOpacity style={styles.sendBtn} onPress={sendMessage} disabled={!inputText.trim()}>
          <MaterialIcons name="send" size={24} color={inputText.trim() ? '#4f46e5' : '#9ca3af'} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  list: {
    padding: 16,
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  emptyText: {
    textAlign: 'center',
    color: '#64748b',
    lineHeight: 22,
  },
  msgWrapper: {
    marginBottom: 16,
    maxWidth: '80%',
  },
  msgLeft: {
    alignSelf: 'flex-start',
  },
  msgRight: {
    alignSelf: 'flex-end',
  },
  msgBubble: {
    padding: 14,
    borderRadius: 20,
  },
  msgBubbleMe: {
    backgroundColor: '#4f46e5',
    borderBottomRightRadius: 4,
  },
  msgBubbleThem: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderBottomLeftRadius: 4,
  },
  msgText: {
    fontSize: 16,
  },
  msgTextMe: {
    color: '#ffffff',
  },
  msgTextThem: {
    color: '#0f172a',
  },
  timeText: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 4,
    alignSelf: 'flex-end',
    paddingHorizontal: 4,
  },
  inputArea: {
    flexDirection: 'row',
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'flex-end',
  },
  input: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 16,
    maxHeight: 100,
    color: '#0f172a',
  },
  sendBtn: {
    padding: 12,
    marginLeft: 4,
  },
});
