import { KeyboardAvoidingView, Platform, useColorScheme, View, Text, Pressable, TextInput, StyleSheet, type ViewStyle, type TextInputProps, type StyleProp } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';

const light = { bg: '#ffffff', card: '#f5f3ec', ink: '#1d1b16', mut: '#6b675c', line: '#e7e3d7', sun: '#ffd23f', sunInk: '#1d1b16', acc: '#2f4bff', accInk: '#ffffff', good: '#1d7f47', bad: '#c8341f' };
const dark: typeof light = { bg: '#14130f', card: '#211f19', ink: '#f3f0e6', mut: '#a8a393', line: '#36332b', sun: '#d9ad1f', sunInk: '#14130f', acc: '#93a2ff', accInk: '#14130f', good: '#62d394', bad: '#ff806e' };
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);

const AV = ['#2f4bff', '#e8552b', '#0f9488', '#a944cc', '#c98a00', '#d23b6a', '#4a7a1f', '#5b5bd6'];
export function Avatar({ name, index, size = 30 }: { name: string; index: number; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AV[Math.max(0, index) % AV.length], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.45 }}>{(name[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

export function Hero({ eyebrow, title, sub, children }: { eyebrow?: string; title: string; sub?: string; children?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: t.sun, paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 26, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
      {eyebrow ? <Text style={{ color: t.sunInk, opacity: 0.75, fontWeight: '500', marginBottom: 8 }}>{eyebrow}</Text> : null}
      <Text style={{ color: t.sunInk, fontSize: 34, lineHeight: 38, fontWeight: '700' }} accessibilityRole="header">{title}</Text>
      {sub ? <Text style={{ color: t.sunInk, marginTop: 8, fontWeight: '500' }}>{sub}</Text> : null}
      {children}
    </View>
  );
}

export function Section({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <Text style={{ color: t.ink, fontSize: 21, fontWeight: '700' }} accessibilityRole="header">{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={{ color: t.mut, backgroundColor: t.card, borderRadius: 16, padding: 16, overflow: 'hidden', fontSize: 15 }}>{children}</Text>;
}

export function Button({ label, onPress, kind = 'primary', disabled, style }: { label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.acc : kind === 'ghost' ? t.card : 'transparent';
  const fg = kind === 'primary' ? t.accInk : kind === 'danger' ? t.bad : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [{ minHeight: 52, borderRadius: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, borderWidth: kind === 'danger' ? 1.5 : 0, borderColor: t.line }, style]}
    >
      <Text style={{ color: fg, fontWeight: '700', fontSize: 17 }}>{label}</Text>
    </Pressable>
  );
}

export function SmallButton({ label, onPress, on, accessibilityLabel }: { label: string; onPress: () => void; on?: boolean; accessibilityLabel?: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ minHeight: 40, minWidth: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: on ? t.good : t.line, backgroundColor: on ? t.good : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ color: on ? '#fff' : t.ink, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ left, title, sub, right, onPress, last }: { left?: ReactNode; title: string; sub?: string; right?: ReactNode; onPress?: () => void; last?: boolean }) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: t.line }}>
      {left}
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {sub ? <Text style={{ color: t.mut, fontSize: 14, marginTop: 1 }}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button">{body}</Pressable> : body;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: t.ink, fontWeight: '700', fontSize: 14, marginBottom: 6 }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.mut}
        accessibilityLabel={label}
        {...props}
        style={[{ minHeight: 48, borderWidth: 1.5, borderColor: t.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: t.ink, backgroundColor: t.bg }, props.style]}
      />
    </View>
  );
}

/** Pill choices. `multi` lets several be selected. */
export function Choices<T extends string | number>({ label, options, value, onChange, multi }: {
  label?: string;
  options: { value: T; label: string }[];
  value: T[];
  onChange: (v: T[]) => void;
  multi?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={{ color: t.ink, fontWeight: '700', fontSize: 14, marginBottom: 6 }}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on }}
              onPress={() => onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}
              style={{ minHeight: 42, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: on ? t.ink : t.line, backgroundColor: on ? t.ink : 'transparent', justifyContent: 'center' }}
            >
              <Text style={{ color: on ? t.bg : t.ink, fontWeight: '500', fontSize: 15 }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  const t = useTheme();
  const style = { flex: 1, backgroundColor: t.bg };
  // Android draws the app behind the keyboard, so every screen makes room for it here.
  // On iPhone, screens with text boxes handle the keyboard themselves.
  return Platform.OS === 'android'
    ? <KeyboardAvoidingView behavior="padding" style={style}>{children}</KeyboardAvoidingView>
    : <View style={style}>{children}</View>;
}

/** Space below the last button, clear of the home bar or Android's navigation buttons. */
export function useBottomSpace() {
  const insets = useSafeAreaInsets();
  return 40 + (Platform.OS === 'android' ? insets.bottom : 0);
}

// Modals are a card below the status bar on iOS, but fill the whole screen on Android.
export function useModalTop() {
  const insets = useSafeAreaInsets();
  return 20 + (Platform.OS === 'android' ? insets.top : 0);
}
export const ModalStatusBar = () => (Platform.OS === 'android' ? <StatusBar style="auto" /> : null);
