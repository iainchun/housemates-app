import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useHousehold, type Preview } from '@/lib/household';
import { sameName } from '@/lib/logic';
import { CurrencyPicker, phoneCurrency } from '@/components/currency';
import { Button, Choices, Field, Hero, Screen, Section, useBottomSpace, useTheme } from '@/components/ui';

type Step = 'start' | 'create' | 'code' | 'pick';

export default function Onboarding() {
  const h = useHousehold();
  const t = useTheme();
  const bottom = useBottomSpace();
  const [step, setStep] = useState<Step>('start');
  const [houseName, setHouseName] = useState('');
  const [myName, setMyName] = useState('');
  const [currency, setCurrency] = useState(phoneCurrency);
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [claim, setClaim] = useState<string>('new');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!houseName.trim() || !myName.trim()) return Alert.alert('Fill in both names');
    setBusy(true);
    await h.createHousehold(houseName, myName, currency);
    setBusy(false);
  };

  const lookUp = async () => {
    setBusy(true);
    const p = await h.previewHousehold(code);
    setBusy(false);
    if (!p) return Alert.alert('No house with that code', 'Check the 6 letters and numbers with your housemate.');
    setPreview(p);
    const open = p.members.find((m) => !m.claimed);
    setClaim(open ? open.id : 'new');
    setStep('pick');
  };

  const join = async () => {
    if (claim === 'new' && !myName.trim()) return Alert.alert('What’s your name?');
    const same = claim === 'new' ? preview?.members.find((m) => sameName(m.name, myName)) : undefined;
    if (same) {
      return Alert.alert(`${same.name} is already in this house`, same.claimed
        ? 'Try adding a last initial.'
        : `If that’s you, pick ${same.name} from the list. If not, try adding a last initial.`);
    }
    setBusy(true);
    await h.joinHousehold(code, claim === 'new' ? null : claim, myName);
    setBusy(false);
  };

  const titles: Record<Step, string> = {
    start: 'Chores and shared costs, sorted',
    create: 'Set up your house',
    code: 'Join your house',
    pick: preview ? `Join ${preview.householdName}` : 'Join',
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom }}>
          <Hero eyebrow="Housemates" title={titles[step]}
            sub={step === 'start' ? 'See what you need to do today, and split the toilet paper fairly.' : undefined} />

          {step === 'start' ? (
            <Section>
              <View style={{ gap: 10 }}>
                <Button label="Start a new house" onPress={() => setStep('create')} />
                <Button label="Join a house with a code" kind="ghost" onPress={() => setStep('code')} />
              </View>
            </Section>
          ) : null}

          {step === 'create' ? (
            <Section>
              <Field label="House name" value={houseName} onChangeText={setHouseName} placeholder="e.g. Maple St. house" maxLength={40} autoFocus />
              <Field label="Your name" value={myName} onChangeText={setMyName} placeholder="What your housemates call you" maxLength={24} />
              <CurrencyPicker value={currency} onChange={setCurrency} />
              <View style={{ gap: 10 }}>
                <Button label={busy ? 'Creating…' : 'Create house'} onPress={create} disabled={busy} />
                <Button label="Back" kind="ghost" onPress={() => setStep('start')} />
              </View>
            </Section>
          ) : null}

          {step === 'code' ? (
            <Section>
              <Field label="Invite code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="ABC123" autoCapitalize="characters"
                autoCorrect={false} maxLength={6} autoFocus style={{ fontSize: 26, letterSpacing: 6, fontWeight: '700' }} />
              <View style={{ gap: 10 }}>
                <Button label={busy ? 'Looking…' : 'Next'} onPress={lookUp} disabled={busy || code.trim().length < 6} />
                <Button label="Back" kind="ghost" onPress={() => setStep('start')} />
              </View>
            </Section>
          ) : null}

          {step === 'pick' && preview ? (
            <Section>
              <Text style={{ color: t.mut, marginBottom: 12 }}>Already in the house: {preview.members.filter((m) => m.claimed).map((m) => m.name).join(', ') || 'nobody yet'}</Text>
              <Choices label="Which one is you?" value={[claim]} onChange={(v) => setClaim(v[0])}
                options={[...preview.members.filter((m) => !m.claimed).map((m) => ({ value: m.id, label: m.name })), { value: 'new', label: 'I’m not listed' }]} />
              {claim === 'new' ? <Field label="Your name" value={myName} onChangeText={setMyName} maxLength={24} autoFocus /> : null}
              <View style={{ gap: 10 }}>
                <Button label={busy ? 'Joining…' : 'Join house'} onPress={join} disabled={busy} />
                <Button label="Back" kind="ghost" onPress={() => setStep('code')} />
              </View>
            </Section>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
