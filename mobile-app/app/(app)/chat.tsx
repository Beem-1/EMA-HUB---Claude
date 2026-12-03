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
import { formatTime, localeFor } from '../../utils/format';
import { BRAND } from '../../constants/brand';

export default function ChatScreen() {
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [participantId, setParticipantId] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const { t, i18n } = useTranslation();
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
      ? formatTime(date, i18n.language)
      : date.toLocaleString(localeFor(i18n.language), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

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
        contentContainerStyle={[styles.list, { paddingBottom: BRAND.space[5] }]}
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
          <Feather name="send" size={17} color={BRAND.colors.surface} />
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
    paddingHorizontal: BRAND.space[6],
    paddingTop: BRAND.space[3],
    paddingBottom: BRAND.space[3],
  },
  title: {
    fontSize: BRAND.fontSize['3xl'],
    fontWeight: '700',
    color: BRAND.colors.ink,
    fontFamily: Platform.OS === 'web' ? BRAND.fonts.display : undefined,
  },
  secureChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[1],
    backgroundColor: BRAND.colors.sageSubtle,
    paddingVertical: BRAND.space[1],
    paddingHorizontal: BRAND.space[3],
    borderRadius: BRAND.radius.pill,
  },
  secureChipText: {
    fontSize: BRAND.fontSize.xs,
    fontWeight: '600',
    color: BRAND.colors.sageDeep,
  },
  list: {
    paddingHorizontal: BRAND.space[5],
    paddingTop: BRAND.space[2],
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: BRAND.space[8],
  },
  emptyText: {
    textAlign: 'center',
    color: BRAND.colors.inkMuted,
    lineHeight: 22,
  },
  msgWrapper: {
    marginBottom: BRAND.space[4],
    maxWidth: '82%',
  },
  msgLeft: {
    alignSelf: 'flex-start',
  },
  msgRight: {
    alignSelf: 'flex-end',
  },
  msgBubble: {
    paddingVertical: BRAND.space[3],
    paddingHorizontal: BRAND.space[4],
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
    fontSize: BRAND.fontSize.base,
    lineHeight: 21,
  },
  msgTextMe: {
    color: BRAND.colors.surface,
  },
  msgTextThem: {
    color: BRAND.colors.ink,
  },
  timeText: {
    fontSize: BRAND.fontSize.xs,
    color: BRAND.colors.inkMuted,
    marginTop: BRAND.space[1],
    paddingHorizontal: BRAND.space[1],
  },
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BRAND.space[2],
    marginHorizontal: BRAND.space[5],
    padding: BRAND.space[2],
    paddingLeft: BRAND.space[4],
    backgroundColor: BRAND.colors.surface,
    borderRadius: BRAND.radius.pill,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  input: {
    flex: 1,
    paddingVertical: BRAND.space[2],
    fontSize: BRAND.fontSize.base,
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
