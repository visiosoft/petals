import { Alert, Platform, type AlertButton } from "react-native";

/**
 * Alert.alert does nothing on the web, so buttons that ask first (log out, delete) looked dead there.
 * On the web this uses the browser's own dialog: OK runs the action button, Cancel the cancel button.
 */
export function ask(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== "web") return Alert.alert(title, message, buttons);
  const text = [title, message].filter(Boolean).join("\n\n");
  const action = buttons?.find((b) => b.style !== "cancel");
  if (!action || buttons!.length < 2) {
    window.alert(text);
    action?.onPress?.();
    return;
  }
  if (window.confirm(text)) action.onPress?.();
  else buttons!.find((b) => b.style === "cancel")?.onPress?.();
}
