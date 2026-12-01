import * as WebBrowser from "expo-web-browser";

/**
 * Opens a hosted checkout page (Stripe Checkout, or the local test page) in an in-app browser.
 * Resolves when the person closes it (iOS) or right after it opens (Android) — callers then
 * refetch the booking; the server's webhook is the only source of truth for "paid".
 */
export async function openCheckout(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: "#FFFFFF",
      controlsColor: "#6A5AE0",
      dismissButtonStyle: "close",
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
    });
  } catch {
    // Already open or no browser available — nothing else to do; the screen offers "Pay now" again.
  }
}
