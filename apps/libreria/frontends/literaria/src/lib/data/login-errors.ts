/**
 * Sign-in failures travel back to /account as a short code in `?error=`. Only the
 * codes below produce a message: the text is fixed here, never echoed from the URL,
 * and no provider detail (tokens, codes, state) is ever placed in the redirect.
 */
export const LOGIN_ERROR_MESSAGES = {
  google_cancelled: "Cancelaste el inicio de sesión con Google. Puedes intentarlo de nuevo cuando quieras.",
  google_auth_failed: "Google no pudo confirmar tu identidad. Inténtalo de nuevo.",
  callback_failed: "No pudimos completar el inicio de sesión con Google. Inténtalo de nuevo.",
  customer_create_failed: "Iniciaste sesión, pero no pudimos preparar tu cuenta. Inténtalo de nuevo en unos minutos.",
  mfa_required: "Tu cuenta necesita una verificación adicional que aún no admitimos aquí. Inténtalo de nuevo o escríbenos.",
} as const

export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES

export function loginErrorMessage(code: unknown): string | null {
  if (typeof code !== "string") return null
  return Object.prototype.hasOwnProperty.call(LOGIN_ERROR_MESSAGES, code)
    ? LOGIN_ERROR_MESSAGES[code as LoginErrorCode]
    : null
}

/** Where a failed sign-in lands; a checkout sign-in keeps `next=checkout` so the retry resumes the purchase. */
export function loginErrorPath(code: LoginErrorCode, destination?: string | null): string {
  const query = new URLSearchParams({ error: code })
  if (destination === "checkout") query.set("next", "checkout")
  return `/account?${query.toString()}`
}
