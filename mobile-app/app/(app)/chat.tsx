import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { supabase } from '../../utils/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { BRAND } from '../../constants/brand';

export default function ChatScreen() {
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [participantId, setParticipantId] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function loadChat() {
      const pId = await AsyncStorage.getItem('participant_id');
      if (!active) return;
      setParticipantId(pId);
      if (!pId) return;

      const { data } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('participant_id', pId)
        .order('created_at', { ascending: true });

      if (active && data) setMessages(data);

      channel = supabase
        .channel(`mobile_chat_${pId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
            filter: `participant_id=eq.${pId}`,
          },
          (payload) => {
            setMessages((prev) =>
              prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new]
            );
          }
        )
        .subscribe();
    }
    loadChat();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  const sendMessage = async () => {
    if (!inputText.trim() || !participantId) return;

    const text = inputText;
    setInputText('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const { data, error } = await supabase
      .from('chat_messages')
      .insert([
        {
          participant_id: participantId,
          sender_type: 'participant',
          text: text,
        },
      ])
      .select()
      .single();

    if (error) {
      setInputText(text);
      console.error('Failed to send chat message:', error);
      return;
    }

    if (data) {
      setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
    }
  };

  const renderMessage = ({ item }: { item: any }) => {
    const isMe = item.sender_type === 'participant';
    const date = new Date(item.created_at);
    const today = new Date();
    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();

    const formattedTime = isToday
      ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

    return (
      <View style={[styles.msgWrapper, isMe ? styles.msgRight : styles.msgLeft]}>
        <View style={[styles.msgBubble, isMe ? styles.msgBubbleMe : styles.msgBubbleThem]}>
          <Text style={[styles.msgText, isMe ? styles.msgTextMe : styles.msgTextThem]}>
            {item.text}
          </Text>
        </View>
        <Text style={[styles.timeText, isMe ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
          {formattedTime}
        </Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{t('chat.title')}</Text>
        <View style={styles.secureChip}>
          <Feather name="lock" size={12} color={BRAND.colors.sageDeep} />
          <Text style={styles.secureChipText}>{t('chat.team')}</Text>
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderMessage}
        contentContainerStyle={[styles.list, { paddingBottom: 20 }]}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t('chat.empty')}</Text>
          </View>
        }
      />

      <View style={[styles.inputArea, { marginBottom: Math.max(insets.bottom, 0) + 92 }]}>
        <TextInput
          style={styles.input}
          placeholder={t('chat.placeholder')}
          placeholderTextColor={BRAND.colors.inkMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
        />
        <TouchableOpacity
          style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
          onPress={sendMessage}
          disabled={!inputText.trim()}
          accessibilityRole="button"
          accessibilityLabel="Send message"
        >
          <Feather name="send" size={17} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BRAND.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 12,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  secureChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND.colors.sageSubtle,
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
  },
  secureChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 8,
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
    color: BRAND.colors.inkMuted,
    lineHeight: 22,
  },
  msgWrapper: {
    marginBottom: 14,
    maxWidth: '82%',
  },
  msgLeft: {
    alignSelf: 'flex-start',
  },
  msgRight: {
    alignSelf: 'flex-end',
  },
  msgBubble: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  msgBubbleMe: {
    backgroundColor: BRAND.colors.ink,
    borderBottomRightRadius: 6,
  },
  msgBubbleThem: {
    backgroundColor: BRAND.colors.surface,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    borderBottomLeftRadius: 6,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 21,
  },
  msgTextMe: {
    color: '#FFFFFF',
  },
  msgTextThem: {
    color: BRAND.colors.ink,
  },
  timeText: {
    fontSize: 12,
    color: BRAND.colors.inkMuted,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    padding: 6,
    paddingLeft: 16,
    backgroundColor: BRAND.colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  input: {
    flex: 1,
    paddingVertical: 8,
    fontSize: 15,
    maxHeight: 90,
    color: BRAND.colors.ink,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: BRAND.colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: BRAND.colors.borderStrong,
  },
});
