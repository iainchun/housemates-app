import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useHousehold, type FeedbackKind } from '@/lib/household';
import { Button, Choices, Field, ModalStatusBar, Screen, useBottomSpace, useModalTop, useTheme } from '@/components/ui';

export default function FeedbackForm() {
  const h = useHousehold();
  const t = useTheme();
  const top = useModalTop();
  const bottom = useBottomSpace();
  const [kind, setKind] = useState<FeedbackKind>('suggestion');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!message.trim()) return Alert.alert(kind === 'bug' ? 'What went wrong?' : 'What’s your idea?');
    setSending(true);
    const ok = await h.sendFeedback(kind, message);
    setSending(false);
    if (!ok) return;                      // what they wrote stays, so they can try again
    router.back();
    Alert.alert('Thanks!', kind === 'bug' ? 'Your bug report was sent.' : 'Your suggestion was sent.');
  };

  return (
    <Screen>
      <ModalStatusBar />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: top, paddingBottom: bottom }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: t.ink, fontSize: 28, fontWeight: '700', marginBottom: 18 }} accessibilityRole="header">Send feedback</Text>
          <Choices label="What is it?" value={[kind]} onChange={(v) => setKind(v[0])}
            options={[{ value: 'suggestion', label: 'Suggestion' }, { value: 'bug', label: 'Bug report' }]} />
          <Field label={kind === 'bug' ? 'What went wrong?' : 'What’s your idea?'} value={message} onChangeText={setMessage}
            placeholder={kind === 'bug' ? 'What you did, and what happened instead' : 'What would make the app better?'}
            maxLength={1000} multiline textAlignVertical="top" style={{ minHeight: 140, paddingTop: 12, paddingBottom: 12 }} />
          <Text style={{ color: t.mut, fontSize: 14, marginBottom: 16 }}>
            This goes to the people who make Housemates, not your house. It’s saved with your account ID, app version and phone type.
          </Text>
          <View style={{ gap: 10 }}>
            <Button label={sending ? 'Sending…' : 'Send'} onPress={send} disabled={sending} />
            <Button label="Cancel" kind="ghost" onPress={() => router.back()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
