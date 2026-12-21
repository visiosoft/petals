import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets, type Edge } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Avatar as KitAvatar, ErrorBanner, Icon, T, round, textStyle, withFont, useTheme, type IconName } from "@petals/mobile";
import { serviceImage, siteFloral, surprisedHelper } from "../lib/images";
import { useT } from "../lib/i18n";
import { Backdrop, SiteNav } from "./site";

export const colors = {
  sand: "#FFF6DC",
  coralInk: "#B42318",
  success: "#15803D",
  successBg: "#DCFCE7",
  warning: "#B45309",
  warningBg: "#FEF3C7",
  info: "#1D4ED8",
  infoBg: "#DBEAFE",
  primary100: "#E8ECF6",
  primary800: "#0B1F5B",
  gray200: "#ECEFEE",
  gray300: "#D5DBDA",
  star: "#F59E0B",
};

/** A full screen: safe areas, optional back header, scrolling body with pull-to-refresh, pinned footer. */
export function Page({
  title,
  onBack,
  right,
  children,
  footer,
  refreshing,
  onRefresh,
  edges = ["top", "bottom"],
  scroll = true,
  gap = 16,
  maxWidth = 760,
  scene,
}: {
  title?: string;
  onBack?: boolean | (() => void);
  right?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  scroll?: boolean;
  gap?: number;
  /** Widest the content column gets on a desktop screen. */
  maxWidth?: number;
  /** Decoration that stays behind the scrolling body. */
  scene?: ReactNode;
}) {
  const theme = useTheme();
  const back = onBack === true ? () => (router.canGoBack() ? router.back() : router.replace("/")) : onBack || undefined;
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={footer ? edges.filter((e) => e !== "bottom") : edges}>
      <SiteNav />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {title !== undefined || back ? (
          <View>
            <Backdrop source={siteFloral} style={[styles.header, { borderBottomWidth: 3, borderBottomColor: theme.cta }]}>
              <View style={[styles.headerRow, styles.column, { maxWidth }]}>
                <View style={styles.headerSide}>{back ? <BackButton onPress={back} /> : null}</View>
                <T variant="h2" style={[styles.headerTitle, { color: theme.primary }]} numberOfLines={1}>{title ?? ""}</T>
                <View style={[styles.headerSide, { alignItems: "flex-end" }]}>{right}</View>
              </View>
            </Backdrop>
          </View>
        ) : null}
        {scroll ? (
          <View style={styles.fill}>
          {scene}
          <ScrollView
            contentContainerStyle={[styles.body, styles.column, { gap, maxWidth }]}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} /> : undefined}
          >
            {children}
          </ScrollView>
          </View>
        ) : (
          <View style={[styles.fill, styles.column, { gap, maxWidth }]}>{children}</View>
        )}
        {footer ? (
          <Footer>
            <View style={[styles.column, { maxWidth, gap: 8 }]}>{footer}</View>
          </Footer>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Round white back button (chevron). */
export function BackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { t } = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("common.back")} onPress={onPress} hitSlop={8} style={[styles.round44, { backgroundColor: theme.surface }]}>
      <Icon name="chevron-back" size={22} />
    </Pressable>
  );
}

/** Icon inside a soft tinted circle (list rows, empty states). */
export function SoftIcon({ name, size = 44, tone = "primary" }: { name: IconName; size?: number; tone?: "primary" | "accent" | "neutral" }) {
  const theme = useTheme();
  const map = { primary: [theme.primarySoft, theme.primary], accent: [theme.accentSoft, theme.accent], neutral: [theme.raised, theme.textMuted] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={size * 0.48} color={fg} />
    </View>
  );
}

/** Rounded service thumbnail: the stock photo when there is one, otherwise the icon in a soft tile. */
export function ServiceThumb({ slug, icon, size = 52 }: { slug: string | null | undefined; icon: IconName; size?: number }) {
  const theme = useTheme();
  const img = serviceImage(slug);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, overflow: "hidden", backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "center" }}>
      {img ? <Image source={img} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: size, height: size }} /> : <Icon name={icon} size={size * 0.48} color={theme.primary} />}
    </View>
  );
}

/** Rounded white card with a soft shadow (radius 22). */
export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const theme = useTheme();
  const body = <View style={[styles.card, { backgroundColor: theme.surface }, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.92 : 1 })}>
      {body}
    </Pressable>
  );
}

/** List row: optional leading icon, title, subtitle, right side and a chevron when tappable. */
export function Row({ title, subtitle, right, onPress, icon, leading, chevron }: { title: string; subtitle?: string | null; right?: ReactNode; onPress?: () => void; icon?: ReactNode; leading?: IconName; chevron?: boolean }) {
  const theme = useTheme();
  const showChevron = chevron ?? (!!onPress && !right);
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.7 : 1, borderBottomColor: theme.raised }]}>
      {leading ? <SoftIcon name={leading} /> : icon}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyM" style={{ fontWeight: "600" }}>{title}</T>
        {subtitle ? <T variant="bodyS" muted>{subtitle}</T> : null}
      </View>
      {right}
      {showChevron ? <Icon name="chevron-forward" size={18} color={theme.textMuted} /> : null}
    </Pressable>
  );
}

/** Friendly empty state: icon in a soft circle, title, text and an optional action. */
export function Empty({ title, body, action, icon, photo = true }: { title: string; body?: string; action?: ReactNode; icon?: IconName; photo?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      {photo && !icon ? (
        <View style={{ width: 200, height: 180, alignItems: "center", justifyContent: "flex-end" }}>
          <View style={{ position: "absolute", bottom: 0, width: 170, height: 170, borderRadius: 85, backgroundColor: theme.primarySoft }} />
          <Image source={surprisedHelper} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 190, height: 190, marginBottom: 6 }} />
        </View>
      ) : (
        <SoftIcon name={icon ?? "sparkles-outline"} size={84} />
      )}
      <T variant="h4" style={{ textAlign: "center" }}>{title}</T>
      {body ? <T muted style={{ textAlign: "center" }}>{body}</T> : null}
      {action}
    </View>
  );
}

/** White bar pinned to the bottom with a soft shadow (design `.foot`). */
export function Footer({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={[styles.footer, { backgroundColor: theme.surface, paddingBottom: Math.max(12, insets.bottom + 8) }]}>{children}</View>;
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";

/** Pill button, 52 tall (44 when small). */
export function Btn({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
  small,
  style,
  flex,
}: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  flex?: boolean;
}) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const look: Record<BtnVariant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: theme.cta, fg: theme.onCta },
    secondary: { bg: theme.primarySoft, fg: theme.primary, border: theme.primary },
    ghost: { bg: "transparent", fg: theme.primary },
    danger: { bg: "#B91C1C", fg: "#FFFFFF" },
    dangerGhost: { bg: "transparent", fg: "#B91C1C" },
  };
  const l = look[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.btn,
        { minHeight: small ? 44 : 54, paddingHorizontal: small ? 18 : 24, backgroundColor: l.bg, borderColor: l.border ?? "transparent", borderWidth: l.border ? 1.5 : 0, opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
        flex && { flex: 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={l.fg} /> : <T variant="button" style={{ color: l.fg, fontWeight: "700", textAlign: "center" }}>{label}</T>}
    </Pressable>
  );
}

/** − value + with 44 px round buttons. */
export function Stepper({
  label,
  sub,
  value,
  display,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  sub?: string;
  value: number;
  display?: string;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  const theme = useTheme();
  const canDown = value - step >= min - 1e-9;
  const canUp = value + step <= max + 1e-9;
  return (
    <View style={styles.rowBetween}>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: "700" }}>{label}</T>
        {sub ? <T variant="bodyS" muted>{sub}</T> : null}
      </View>
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} −`}
          disabled={!canDown}
          onPress={() => onChange(Math.round((value - step) * 100) / 100)}
          style={[styles.stepBtn, { borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.surface, opacity: canDown ? 1 : 0.4 }]}
        >
          <Icon name="remove" size={22} />
        </Pressable>
        <T variant="h4" style={{ minWidth: 28, textAlign: "center" }}>{display ?? String(value)}</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} +`}
          disabled={!canUp}
          onPress={() => onChange(Math.round((value + step) * 100) / 100)}
          style={[styles.stepBtn, { backgroundColor: theme.primary, opacity: canUp ? 1 : 0.4 }]}
        >
          <Icon name="add" size={22} color={theme.onPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

export function Toggle({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={[styles.rowBetween, { minHeight: 44 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: "700" }}>{label}</T>
        {sub ? <T variant="bodyS" muted>{sub}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.primary, false: theme.border }} thumbColor="#FFFFFF" />
    </Pressable>
  );
}

/** Selectable card row with a radio or check box. */
export function Option({
  title,
  sub,
  selected,
  onPress,
  right,
  kind = "radio",
  disabled,
  solid,
}: {
  title: string;
  sub?: string | null;
  selected: boolean;
  onPress: () => void;
  right?: ReactNode;
  kind?: "radio" | "check";
  disabled?: boolean;
  /** Fill the whole row with the main colour when chosen. */
  solid?: boolean;
}) {
  const theme = useTheme();
  const filled = solid && selected;
  const ink = filled ? { color: theme.onPrimary } : undefined;
  return (
    <Pressable
      accessibilityRole={kind === "radio" ? "radio" : "checkbox"}
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.option,
        { borderColor: selected ? theme.primary : theme.raised, backgroundColor: filled ? theme.primary : selected ? theme.primarySoft : theme.surface, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <View
        style={[
          kind === "radio" ? styles.radio : styles.check,
          { borderColor: filled ? theme.onPrimary : selected ? theme.primary : theme.border, backgroundColor: selected && kind === "check" ? theme.primary : "transparent" },
        ]}
      >
        {selected ? kind === "radio" ? <View style={[styles.radioDot, { backgroundColor: filled ? theme.onPrimary : theme.primary }]} /> : <Icon name="checkmark" size={14} color="#fff" /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={[{ fontWeight: "700" }, ink]}>{title}</T>
        {sub ? <T variant="bodyS" muted style={ink}>{sub}</T> : null}
      </View>
      {right}
    </Pressable>
  );
}

/** Bottom sheet (design: reschedule / cancel sheets). */
export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessibilityLabel={t("common.close")} style={styles.scrim} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: theme.bg, paddingBottom: Math.max(16, insets.bottom + 8) }]}>
          <View style={[styles.grabber, { backgroundColor: theme.border }]} />
          <View style={styles.rowBetween}>
            <T variant="h3" style={{ flex: 1 }}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Icon name="close" size={22} color={theme.textMuted} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ gap: 8, paddingTop: 8 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Round avatar: initials today, a real photo when `uri` is passed. */
export function Avatar({ name, size = 48, uri, verified }: { name: string | null | undefined; size?: number; uri?: string | null; verified?: boolean }) {
  return <KitAvatar name={(name ?? "?").replace(/\./g, "")} uri={uri} size={size} verified={verified} />;
}

/** Loading → error (with retry) → content. */
export function Async<T>({ data, error, loading, onRetry, children }: { data: T | undefined; error: unknown; loading: boolean; onRetry: () => void; children: (d: T) => ReactNode }) {
  if (data !== undefined) return <>{children(data)}</>;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading) return <LoadingBlock />;
  return <LoadingBlock />;
}

export function LoadingBlock() {
  const theme = useTheme();
  return (
    <View style={{ paddingVertical: 48, alignItems: "center" }}>
      <ActivityIndicator color={theme.primary} />
    </View>
  );
}

/** Design `CustStates`: no connection / server error with a retry. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t, err } = useT();
  const offline = (error as { code?: string } | null)?.code === "network";
  return <Empty title={offline ? t("state.offline.title") : t("state.error.title")} body={err(error)} action={<Btn label={t("common.retry")} onPress={onRetry} small variant="secondary" />} />;
}

export function Stars({ value, onChange, size = 36 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6, justifyContent: "center" }} accessibilityRole={onChange ? "adjustable" : "text"} accessibilityValue={{ now: value, min: 0, max: 5 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onChange} onPress={() => onChange?.(n)} hitSlop={4} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={`${n}`}>
          <Icon name={n <= value ? "star" : "star-outline"} size={size} color={n <= value ? colors.star : theme.border} />
        </Pressable>
      ))}
    </View>
  );
}

export function Banner({ tone = "info", title, body, children }: { tone?: "info" | "warning" | "success" | "error" | "sand"; title?: string; body?: string; children?: ReactNode }) {
  const theme = useTheme();
  const map = {
    info: [colors.infoBg, "#1E40AF"],
    warning: [colors.warningBg, "#92400E"],
    success: [colors.successBg, "#166534"],
    error: [theme.errorBg, theme.errorText],
    sand: [theme.accentSoft, theme.text],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View accessibilityRole={tone === "error" || tone === "warning" ? "alert" : undefined} style={{ backgroundColor: bg, borderRadius: 20, padding: 16, gap: 6 }}>
      {title ? <T style={{ color: fg, fontWeight: "700" }}>{title}</T> : null}
      {body ? <T variant="bodyS" style={{ color: fg }}>{body}</T> : null}
      {children}
    </View>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const theme = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 999, backgroundColor: theme.raised, overflow: "hidden" }}>
      <View style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, height: "100%", backgroundColor: theme.primary, borderRadius: 999 }} />
    </View>
  );
}

/** Text-only button with a 44 px target. */
export function LinkBtn({ label, onPress, tone }: { label: string; onPress: () => void; tone?: "danger" }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
      <T variant="button" style={{ color: tone === "danger" ? "#B91C1C" : theme.primary, fontWeight: "700" }}>{label}</T>
    </Pressable>
  );
}

/** Bold label above a group of content. */
export function Section({ title, right, children, gap = 10, big }: { title: string; right?: ReactNode; children: ReactNode; gap?: number; big?: boolean }) {
  return (
    <View style={{ gap }}>
      <View style={styles.rowBetween}>
        <T variant={big ? "h3" : "h4"} style={{ flex: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </View>
  );
}

/** "Label ........ value" line. */
export function KV({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={[styles.rowBetween, { minHeight: 26 }]}>
      <T muted={!strong} variant={strong ? "h4" : "bodyM"} style={{ flex: 1 }}>{label}</T>
      <T variant={strong ? "h4" : "bodyM"} style={{ fontWeight: strong ? "800" : "600", textAlign: "right", flexShrink: 1 }}>{value}</T>
    </View>
  );
}

export function TextArea({ label, hideLabel, ...input }: TextInputProps & { label: string; hideLabel?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {hideLabel ? null : <T variant="bodyS" style={{ fontWeight: "600" }}>{label}</T>}
      <TextInput
        accessibilityLabel={label}
        multiline
        textAlignVertical="top"
        placeholderTextColor={theme.textMuted}
        selectionColor={theme.primary}
        maxFontSizeMultiplier={2}
        {...input}
        style={withFont([textStyle("bodyM"), styles.textarea, { borderColor: theme.border, backgroundColor: theme.surface, color: theme.text }, input.style])}
      />
    </View>
  );
}

/** Wraps chips onto several lines. */
export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>;
}

export function Inline({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>;
}

/** Round icon button (44 px) holding a line icon. */
export function IconBtn({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.iconBtn, { backgroundColor: theme.surface }]}>
      <Icon name={icon} size={22} />
      {badge ? (
        <View style={styles.badge}>
          <T variant="caption" style={{ color: "#fff", fontWeight: "700", fontSize: 10, lineHeight: 12 }}>{badge > 9 ? "9+" : badge}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

export { ErrorBanner };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 22 },
  column: { width: "100%", alignSelf: "center" },
  headerSide: { minWidth: 44 },
  headerTitle: { flex: 1, textAlign: "center", fontWeight: "800" },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  round44: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", shadowColor: "#14201F", shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  card: { borderRadius: round.card, padding: 16, gap: 8, shadowColor: "#14201F", shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: 1 },
  empty: { alignItems: "center", gap: 10, padding: 32 },
  body: { padding: 20, paddingBottom: 32, flexGrow: 1 },
  footer: { paddingHorizontal: 20, paddingTop: 16, gap: 8, shadowColor: "#14201F", shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -4 }, elevation: 8, borderTopLeftRadius: round.sheet, borderTopRightRadius: round.sheet },
  btn: { borderRadius: 999, alignItems: "center", justifyContent: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, borderRadius: 20, padding: 14, minHeight: 60 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, backgroundColor: "rgba(20,32,31,0.4)" },
  sheet: { borderTopLeftRadius: round.sheet, borderTopRightRadius: round.sheet, paddingHorizontal: 20, paddingTop: 8, gap: 12 },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 4 },
  closeBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  textarea: { minHeight: 96, borderWidth: 1.5, borderRadius: round.input, paddingHorizontal: 14, paddingVertical: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", shadowColor: "#14201F", shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  badge: { position: "absolute", top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: "#B91C1C", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
});
