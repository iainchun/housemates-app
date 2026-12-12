import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text, View } from 'react-native';
import { HouseholdProvider, useHousehold } from '@/lib/household';
import { CaptchaCheck } from '@/components/captcha';
import { Button, useTheme } from '@/components/ui';

function Gate() {
  const h = useHousehold();
  const t = useTheme();

  if (h.status === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.sun }}><ActivityIndicator color={t.sunInk} /></View>;
  }
  if (h.status === 'unconfigured' || h.status === 'error') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: t.bg }}>
        <Text style={{ color: t.ink, fontSize: 26, fontWeight: '700' }}>
          {h.status === 'unconfigured' ? 'Almost there' : h.needsCheck ? 'One quick check first' : 'Can’t reach the house'}
        </Text>
        <Text style={{ color: t.mut, fontSize: 16 }}>
          {h.status === 'unconfigured'
            ? 'Add your Supabase URL and publishable key to .env.local (see README), then restart with npx expo start --clear.'
            : h.needsCheck ? h.error : `Check your connection and try again.\n\n${h.error ?? ''}`}
        </Text>
        {h.status === 'error' ? <Button label="Try again" onPress={h.reload} /> : null}
      </View>
    );
  }

  const inHouse = !!h.household;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Protected guard={inHouse}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chore" options={{ presentation: 'modal' }} />
        <Stack.Screen name="buy" options={{ presentation: 'modal' }} />
        <Stack.Screen name="feedback" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!inHouse}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <HouseholdProvider>
      <StatusBar style="dark" />
      <Gate />
      <CaptchaCheck />
    </HouseholdProvider>
  );
}
