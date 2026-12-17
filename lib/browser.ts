import { Capacitor } from '@capacitor/core';

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

// Stripe Checkout/Portal need to open outside the app's own WebView on native —
// navigating the main WebView there and back (window.location.href) is the riskiest
// pattern for session continuity in a Capacitor WKWebView and was the root cause of
// users getting logged out mid-checkout. Browser.open() presents an in-app browser
// sheet on top instead, so the app's WebView (and its live Supabase session) is never
// touched. Web behavior is unchanged — plain top-level navigation there is fine.
export async function openCheckoutUrl(url: string): Promise<void> {
  if (!isNative()) { window.location.href = url; return; }
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
  } catch {
    window.location.href = url;
  }
}

// Fires when the in-app browser sheet closes (user taps Done, or Stripe's redirect
// gets intercepted and it's closed programmatically) — the signal to re-check
// subscription state, since returning from Checkout/Portal no longer reloads the app.
export function onCheckoutBrowserFinished(callback: () => void): () => void {
  if (!isNative()) return () => {};
  let cleanup: (() => void) | undefined;
  import('@capacitor/browser').then(({ Browser }) => {
    const handle = Browser.addListener('browserFinished', callback);
    cleanup = () => { handle.then(h => h.remove()); };
  }).catch(() => {});
  return () => cleanup?.();
}
