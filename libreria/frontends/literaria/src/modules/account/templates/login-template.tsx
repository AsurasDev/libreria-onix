import { storeName } from "@lib/store-brand"
import GoogleButton from "@modules/account/components/google-button"

const LoginTemplate = ({ checkout = false }: { checkout?: boolean }) => (
  <section className="account-auth">
    <div className="account-auth__intro">
      <div className="account-auth__eyebrow">Tu cuenta · {storeName}</div>
      <h1 className="account-auth__title">Qué bueno <em>verte</em>.</h1>
      <p className="account-auth__sub">
        {checkout
          ? "Para comprar necesitas una cuenta. Inicia sesión o crea tu cuenta con Google; conservaremos los libros de tu bolsa para continuar con el pedido."
          : "Entra con Google para consultar tus pedidos y guardar tus direcciones de envío."}
      </p>
    </div>
    <div className="account-auth__form" data-testid="login-page">
      <GoogleButton label="Continuar con Google" checkout={checkout} />
    </div>
  </section>
)

export default LoginTemplate
