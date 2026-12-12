import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
// The package's own pop-up uses a style React Native has removed, so this uses the part inside it.
import Hcaptcha, { type HcaptchaProps } from '@hcaptcha/react-native-hcaptcha/Hcaptcha';
import { CaptchaError, captchaSiteKey, onCaptchaRequest, type CaptchaRequest } from '@/lib/captcha';
import { Button, useTheme } from '@/components/ui';

/** Full-screen "are you a person" check. Stays hidden until sign-in asks for it. */
export function CaptchaCheck() {
  const t = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const request = useRef<CaptchaRequest | null>(null);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => onCaptchaRequest((r) => {
    request.current = r;
    setLoading(true);
    setVisible(true);
  }), []);

  const finish = useCallback((settle: (r: CaptchaRequest) => void) => {
    const r = request.current;
    if (!r) return;                       // already answered
    request.current = null;
    setVisible(false);
    settle(r);
  }, []);

  const cancel = useCallback(() => {
    finish((r) => r.reject(new CaptchaError('The check was closed before it finished.')));
  }, [finish]);

  // Must stay the same between renders: the component restarts its loading timeout when it changes.
  const onMessage = useCallback<HcaptchaProps['onMessage']>((e) => {
    const data = e.nativeEvent.data;
    if (e.markUsed) {                     // only real tokens have this
      e.markUsed();
      finish((r) => r.resolve(data));
    } else if (data === 'open') {
      setLoading(false);
    } else if (data === 'challenge-closed' || data === 'cancel') {
      cancel();
    } else {
      finish((r) => r.reject(new CaptchaError(`The check couldn’t load. Check your connection and try again. (${data})`)));
    }
  }, [cancel, finish]);

  if (!captchaSiteKey || !visible) return null;
  return (
    <Modal animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={cancel}>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }}>
        <View style={{ paddingHorizontal: 20, gap: 6 }}>
          <Text style={{ color: t.ink, fontSize: 26, fontWeight: '700' }} accessibilityRole="header">Quick check</Text>
          <Text style={{ color: t.mut, fontSize: 16 }}>This keeps bots out. You only do it when you set up the app.</Text>
        </View>
        <View style={{ flex: 1, marginVertical: 12 }}>
          <Hcaptcha
            siteKey={captchaSiteKey}
            size="invisible"
            url="https://hcaptcha.com"
            jsSrc="https://js.hcaptcha.com/1/api.js"
            orientation="portrait"
            theme={scheme === 'dark' ? 'dark' : 'light'}
            sentry={false}
            onMessage={onMessage}
          />
          {loading ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <ActivityIndicator color={t.mut} size="large" />
            </View>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <Button label="Cancel" kind="ghost" onPress={cancel} />
        </View>
      </View>
    </Modal>
  );
}
