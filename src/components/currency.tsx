import { useState } from 'react';
import { View } from 'react-native';
import { getLocales } from 'expo-localization';
import { CURRENCIES, currencyInfo, DEFAULT_CURRENCY } from '@/lib/logic';
import { Choices, Row, SmallButton } from '@/components/ui';

/** The currency of the phone's region, if the app offers it. */
export const phoneCurrency = () => {
  const code = getLocales()[0]?.currencyCode;
  return CURRENCIES.some((c) => c.code === code) ? code! : DEFAULT_CURRENCY;
};

/** Shows the current currency; the full list opens when you tap Change. */
export function CurrencyPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const { name, symbol } = currencyInfo(value);
  return (
    <View style={{ marginBottom: 8 }}>
      <Row title="Currency" sub={`${name} (${symbol})`} last
        right={<SmallButton label={open ? 'Close' : 'Change'} accessibilityLabel={open ? 'Close currency list' : 'Change currency'} onPress={() => setOpen(!open)} />} />
      {open ? (
        <Choices value={[value]} onChange={(v) => { setOpen(false); if (v[0] !== value) onChange(v[0]); }}
          options={CURRENCIES.map((c) => ({ value: c.code, label: c.name }))} />
      ) : null}
    </View>
  );
}
