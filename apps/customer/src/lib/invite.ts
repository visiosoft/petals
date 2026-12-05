/**
 * Invite links carry a code (…/?invite=CODE on the web, petals://?invite=CODE in the app).
 * It is kept on the device until the customer's next booking, where it is filled in for them.
 */
import { useEffect } from "react";
import * as Linking from "expo-linking";
import { secureStorage } from "@petals/mobile";

const KEY = "petals.invite";
const VALID = /^[A-Z0-9_-]{3,30}$/;

export const savedInvite = () => secureStorage.get(KEY);
export const forgetInvite = () => secureStorage.remove(KEY);
export const saveInvite = (code: string) => secureStorage.set(KEY, code);

/** Call once at the root: remembers the code from whichever link opened the app. */
export function useCaptureInvite() {
  const url = Linking.useLinkingURL();
  useEffect(() => {
    if (!url) return;
    const raw = Linking.parse(url).queryParams?.invite;
    const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
    if (VALID.test(code)) void saveInvite(code);
  }, [url]);
}
