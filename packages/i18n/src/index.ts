/**
 * All user-facing text for the customer app, partner app and admin web,
 * in English and Spanish. Add a key to `en` first; TypeScript then requires
 * the same key in `es`, so no screen can ship half-translated.
 */
export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

const en = {
  "app.name": "Petals Cleaning",
  "common.continue": "Continue",
  "common.back": "Back",
  "common.loading": "Loading…",
  "common.retry": "Try again",
  "common.signOut": "Sign out",
  /** Label of the language switch: the *other* language, in that language. */
  "common.switchLanguage": "Español",

  "auth.phone.title": "Enter your mobile number",
  "auth.phone.subtitle": "We'll text you a 6-digit code to sign in.",
  "auth.phone.label": "Mobile number",
  "auth.phone.placeholder": "(310) 555-0123",
  "auth.phone.partnerTitle": "Sign in to start earning",
  "auth.phone.emailFallbackPrompt": "Texting didn't go through. Enter your email and we'll send the code there instead.",
  "auth.phone.emailLabel": "Email",
  "auth.phone.emailPlaceholder": "you@example.com",
  "auth.phone.sendByEmail": "Send code by email",
  "auth.otp.title": "Enter the code",
  "auth.otp.subtitle": "We sent a 6-digit code to {phone}.",
  "auth.otp.label": "Verification code",
  "auth.otp.resendIn": "Resend code in {seconds}s",
  "auth.otp.resend": "Resend code",
  "auth.otp.changeNumber": "Change number",
  "auth.otp.verify": "Verify",

  "home.welcome": "Welcome{name}",
  "home.customer.placeholder": "Booking arrives in Phase 1. You're signed in.",
  "home.partner.placeholder": "Jobs arrive in Phase 2. You're signed in.",
  "home.partner.pending": "Your account is waiting for approval.",

  "status.requested": "Requested",
  "status.confirmed": "Confirmed",
  "status.partner_assigned": "Partner Assigned",
  "status.on_the_way": "On the Way",
  "status.arrived": "Arrived",
  "status.in_progress": "In Progress",
  "status.completed": "Completed",
  "status.closed": "Closed",
  "status.cancelled": "Canceled",
  "status.rescheduled": "Rescheduled",
  "status.disputed": "Disputed",

  "admin.login.title": "Sign in to Petals Admin",
  "admin.login.email": "Work email",
  "admin.login.password": "Password",
  "admin.login.submit": "Sign in",
  "admin.login.forgot": "Forgot password?",
  "admin.login.orDivider": "or",
  "admin.login.google": "Sign in with Google",
  "error.google_invalid_state": "That sign-in attempt expired. Try again.",
  "error.google_exchange_failed": "Couldn't sign in with Google. Try again.",
  "error.google_no_account": "That Google account isn't linked to a Petals admin account.",
  "admin.forgot.title": "Reset your password",
  "admin.forgot.subtitle": "Enter your work email and, if it has an account, we'll send a link to reset your password.",
  "admin.forgot.submit": "Send reset link",
  "admin.forgot.sent": "If that email has an account, a reset link is on its way. Check your inbox.",
  "admin.forgot.backToLogin": "Back to sign in",
  "admin.reset.title": "Set a new password",
  "admin.reset.password": "New password",
  "admin.reset.confirm": "Confirm password",
  "admin.reset.submit": "Set password",
  "admin.reset.mismatch": "Passwords don't match.",
  "admin.reset.tooShort": "Use at least 10 characters.",
  "admin.reset.done": "Your password is set. Sign in with it now.",
  "admin.2fa.title": "Two-step verification",
  "admin.2fa.subtitle": "Enter the 6-digit code from your authenticator app.",
  "admin.2fa.setupTitle": "Set up two-step verification",
  "admin.2fa.setupSubtitle": "Scan this QR code with Google Authenticator, Microsoft Authenticator or 1Password, then enter the code it shows.",
  "admin.2fa.secret": "Can't scan? Enter this key:",
  "admin.2fa.submit": "Verify",

  "admin.nav.overview": "Overview",
  "admin.nav.liveOps": "Live operations",
  "admin.nav.bookings": "Bookings",
  "admin.nav.dispatch": "Dispatch",
  "admin.nav.partners": "Partners",
  "admin.nav.customers": "Customers",
  "admin.nav.pricing": "Services & pricing",
  "admin.nav.promotions": "Promotions",
  "admin.nav.affiliates": "Affiliates",
  "admin.nav.finance": "Finance",
  "admin.nav.support": "Support",
  "admin.nav.consultations": "Consultations",
  "admin.nav.reports": "Reports",
  "admin.nav.settings": "Settings",
  "admin.comingIn": "Coming in Phase {phase}",
  "admin.overview.title": "Overview",
  "admin.overview.phase0": "Phase 0 is live: sign-in works for customers, partners and admins. The dashboards arrive with bookings in Phase 1.",
  "admin.role.ops": "Operations",
  "admin.role.support": "Support",
  "admin.role.finance": "Finance",
  "admin.role.super_admin": "Super admin",

  "error.invalid_phone": "Enter a valid mobile number.",
  "error.code_must_be_6_digits": "The code has 6 digits.",
  "error.otp_invalid": "That code isn't right. Check it and try again.",
  "error.otp_expired": "That code has expired. Request a new one.",
  "error.otp_too_many_attempts": "Too many tries. Request a new code.",
  "error.rate_limited": "Please wait {seconds}s before asking for another code.",
  "error.sms_failed": "We couldn't send the text message. Try again in a moment.",
  "error.invalid_credentials": "Email or password is wrong.",
  "error.account_suspended": "This account is suspended. Contact support.",
  "error.challenge_expired": "Your sign-in timed out. Enter your email and password again.",
  "error.account_locked": "Too many failed sign-ins. Try again in {minutes} minutes.",
  "error.network": "No connection. Check your internet and try again.",
  "error.server_unreachable": "Can't reach the Petals server. Try again in a moment.",
  "error.unknown": "Something went wrong. Try again.",
  "error.invalid_token": "This link has expired or was already used. Request a new one.",
} as const;

export type MessageKey = keyof typeof en;

const es: Record<MessageKey, string> = {
  "app.name": "Petals Cleaning",
  "common.continue": "Continuar",
  "common.back": "Atrás",
  "common.loading": "Cargando…",
  "common.retry": "Reintentar",
  "common.signOut": "Cerrar sesión",
  "common.switchLanguage": "English",

  "auth.phone.title": "Introduce tu número de móvil",
  "auth.phone.subtitle": "Te enviaremos un código de 6 dígitos por SMS para iniciar sesión.",
  "auth.phone.label": "Número de móvil",
  "auth.phone.placeholder": "(310) 555-0123",
  "auth.phone.partnerTitle": "Inicia sesión para empezar a ganar",
  "auth.phone.emailFallbackPrompt": "No pudimos enviar el SMS. Escribe tu correo y te enviaremos el código ahí.",
  "auth.phone.emailLabel": "Correo electrónico",
  "auth.phone.emailPlaceholder": "tu@ejemplo.com",
  "auth.phone.sendByEmail": "Enviar código por correo",
  "auth.otp.title": "Introduce el código",
  "auth.otp.subtitle": "Hemos enviado un código de 6 dígitos al {phone}.",
  "auth.otp.label": "Código de verificación",
  "auth.otp.resendIn": "Reenviar código en {seconds} s",
  "auth.otp.resend": "Reenviar código",
  "auth.otp.changeNumber": "Cambiar número",
  "auth.otp.verify": "Verificar",

  "home.welcome": "Te damos la bienvenida{name}",
  "home.customer.placeholder": "Las reservas llegan en la Fase 1. Has iniciado sesión.",
  "home.partner.placeholder": "Los trabajos llegan en la Fase 2. Has iniciado sesión.",
  "home.partner.pending": "Tu cuenta está pendiente de aprobación.",

  "status.requested": "Solicitado",
  "status.confirmed": "Confirmado",
  "status.partner_assigned": "Profesional asignado",
  "status.on_the_way": "En camino",
  "status.arrived": "Ha llegado",
  "status.in_progress": "En curso",
  "status.completed": "Completado",
  "status.closed": "Cerrado",
  "status.cancelled": "Cancelado",
  "status.rescheduled": "Reprogramado",
  "status.disputed": "En disputa",

  "admin.login.title": "Inicia sesión en Petals Admin",
  "admin.login.email": "Correo del trabajo",
  "admin.login.password": "Contraseña",
  "admin.login.submit": "Iniciar sesión",
  "admin.login.forgot": "¿Olvidaste tu contraseña?",
  "admin.login.orDivider": "o",
  "admin.login.google": "Iniciar sesión con Google",
  "error.google_invalid_state": "Ese intento de acceso caducó. Inténtalo de nuevo.",
  "error.google_exchange_failed": "No se pudo iniciar sesión con Google. Inténtalo de nuevo.",
  "error.google_no_account": "Esa cuenta de Google no está vinculada a ninguna cuenta de administrador de Petals.",
  "admin.forgot.title": "Restablece tu contraseña",
  "admin.forgot.subtitle": "Introduce tu correo del trabajo y, si tiene una cuenta, te enviaremos un enlace para restablecer tu contraseña.",
  "admin.forgot.submit": "Enviar enlace",
  "admin.forgot.sent": "Si ese correo tiene una cuenta, un enlace está en camino. Revisa tu bandeja de entrada.",
  "admin.forgot.backToLogin": "Volver a iniciar sesión",
  "admin.reset.title": "Establece una nueva contraseña",
  "admin.reset.password": "Nueva contraseña",
  "admin.reset.confirm": "Confirma la contraseña",
  "admin.reset.submit": "Establecer contraseña",
  "admin.reset.mismatch": "Las contraseñas no coinciden.",
  "admin.reset.tooShort": "Usa al menos 10 caracteres.",
  "admin.reset.done": "Tu contraseña está establecida. Inicia sesión con ella ahora.",
  "admin.2fa.title": "Verificación en dos pasos",
  "admin.2fa.subtitle": "Introduce el código de 6 dígitos de tu app de autenticación.",
  "admin.2fa.setupTitle": "Configura la verificación en dos pasos",
  "admin.2fa.setupSubtitle": "Escanea este código QR con Google Authenticator, Microsoft Authenticator o 1Password y escribe el código que aparece.",
  "admin.2fa.secret": "¿No puedes escanearlo? Introduce esta clave:",
  "admin.2fa.submit": "Verificar",

  "admin.nav.overview": "Resumen",
  "admin.nav.liveOps": "Operaciones en vivo",
  "admin.nav.bookings": "Reservas",
  "admin.nav.dispatch": "Asignación",
  "admin.nav.partners": "Profesionales",
  "admin.nav.customers": "Clientes",
  "admin.nav.pricing": "Servicios y precios",
  "admin.nav.promotions": "Promociones",
  "admin.nav.affiliates": "Afiliados",
  "admin.nav.finance": "Finanzas",
  "admin.nav.support": "Soporte",
  "admin.nav.consultations": "Consultas",
  "admin.nav.reports": "Informes",
  "admin.nav.settings": "Ajustes",
  "admin.comingIn": "Disponible en la Fase {phase}",
  "admin.overview.title": "Resumen",
  "admin.overview.phase0": "La Fase 0 está activa: el inicio de sesión funciona para clientes, profesionales y administradores. Los paneles llegan con las reservas en la Fase 1.",
  "admin.role.ops": "Operaciones",
  "admin.role.support": "Soporte",
  "admin.role.finance": "Finanzas",
  "admin.role.super_admin": "Superadministrador",

  "error.invalid_phone": "Introduce un número de móvil válido.",
  "error.code_must_be_6_digits": "El código tiene 6 dígitos.",
  "error.otp_invalid": "El código no es correcto. Revísalo e inténtalo de nuevo.",
  "error.otp_expired": "El código ha caducado. Solicita uno nuevo.",
  "error.otp_too_many_attempts": "Demasiados intentos. Solicita un código nuevo.",
  "error.rate_limited": "Espera {seconds} s antes de pedir otro código.",
  "error.sms_failed": "No hemos podido enviar el SMS. Inténtalo de nuevo en un momento.",
  "error.invalid_credentials": "El correo o la contraseña no son correctos.",
  "error.account_suspended": "Esta cuenta está suspendida. Contacta con soporte.",
  "error.challenge_expired": "El inicio de sesión ha caducado. Vuelve a introducir tu correo y contraseña.",
  "error.account_locked": "Demasiados intentos fallidos. Inténtalo de nuevo en {minutes} minutos.",
  "error.network": "Sin conexión. Comprueba tu conexión a internet e inténtalo de nuevo.",
  "error.server_unreachable": "No podemos conectar con el servidor de Petals. Inténtalo de nuevo en un momento.",
  "error.unknown": "Algo ha salido mal. Inténtalo de nuevo.",
  "error.invalid_token": "Este enlace ha caducado o ya se usó. Solicita uno nuevo.",
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, es };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Picks a supported language from a device/browser language code ("es-MX" → "es"); English otherwise. */
export function pickLocale(languageCode: string | null | undefined): Locale {
  const base = languageCode?.toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : "en";
}

export function t(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  let text = dictionaries[locale][key] ?? en[key];
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
  return text;
}

/** Maps an API error code to a translated message, falling back to a generic one. */
export function errorMessage(locale: Locale, code: string, vars?: Record<string, string | number>): string {
  const key = `error.${code}` as MessageKey;
  return key in en ? t(locale, key, vars) : t(locale, "error.unknown");
}

/** A translated message for anything thrown by the API client (reads `code` and `retryAfterSeconds`). */
export function apiErrorMessage(locale: Locale, e: unknown): string {
  const err = e as { code?: unknown; retryAfterSeconds?: unknown } | null;
  if (err && typeof err.code === "string") {
    const s = typeof err.retryAfterSeconds === "number" ? err.retryAfterSeconds : 0;
    return errorMessage(locale, err.code, { seconds: s, minutes: Math.max(1, Math.ceil(s / 60)) });
  }
  return t(locale, "error.unknown");
}

/**
 * Per-app dictionaries (screen text that only one app uses). Shared text stays
 * above. TypeScript makes `es` list every key that `en` has.
 *
 *   const en = { "booking.title": "Book a clean" } as const;
 *   const es: Record<keyof typeof en, string> = { "booking.title": "Reserva una limpieza" };
 *   export const tx = createTranslator({ en, es });
 *   tx("es", "booking.title")
 */
export function createTranslator<K extends string>(dicts: { en: Record<K, string>; es: Record<K, string> }) {
  return (locale: Locale, key: K, vars?: Record<string, string | number>): string => {
    // "1 jobs" reads wrong: when the count is one, `<key>.one` is used if it exists.
    const one = Number(vars?.n ?? vars?.jobs) === 1 ? (`${key}.one` as K) : null;
    let text = (one ? dicts[locale][one] : undefined) ?? dicts[locale][key] ?? dicts.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
    return text;
  };
}

/** "Sat, Nov 30 · 10:00 AM" in California time, in the reader's language. */
export function formatDateTime(d: Date | string, locale: Locale, opts: { weekday?: boolean; time?: boolean; year?: boolean } = {}) {
  const date = typeof d === "string" ? new Date(d) : d;
  const tag = locale === "es" ? "es-US" : "en-US";
  const day = new Intl.DateTimeFormat(tag, { timeZone: "America/Los_Angeles", ...(opts.weekday !== false && { weekday: "short" }), day: "numeric", month: "short", ...(opts.year && { year: "numeric" }) }).format(date);
  if (opts.time === false) return day;
  const time = new Intl.DateTimeFormat(tag, { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", hour12: true }).format(date);
  return `${day} · ${time}`;
}

export function formatTime(d: Date | string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", hour12: true }).format(typeof d === "string" ? new Date(d) : d);
}
