import LoginTemplate from "@modules/account/templates/login-template"

/**
 * Signed-out visits to /account/saved, /account/import-interest and the other
 * dashboard-only routes have no @login segment: show sign-in instead of a 404.
 */
export default function LoginDefault() {
  return <LoginTemplate checkout={false} />
}
