/** Set this and the app asks for a quick hCaptcha check before it creates a new account. */
export const captchaSiteKey = process.env.EXPO_PUBLIC_HCAPTCHA_SITE_KEY || null;

export class CaptchaError extends Error {}

export type CaptchaRequest = { resolve: (token: string) => void; reject: (e: CaptchaError) => void };

// Links sign-in, which isn't a component, to <CaptchaCheck />, which shows the check.
let show: ((r: CaptchaRequest) => void) | null = null;
let waiting: CaptchaRequest | null = null;

export function onCaptchaRequest(handler: (r: CaptchaRequest) => void) {
  show = handler;
  if (waiting) {
    handler(waiting);
    waiting = null;
  }
  return () => { if (show === handler) show = null; };
}

/** Shows the check and resolves with a single-use token. Rejects if it's cancelled or can't load. */
export function getCaptchaToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = { resolve, reject };
    if (show) show(request);
    else waiting = request;
  });
}
