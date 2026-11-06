"use client"

import { useActionState, useId } from "react"
import { HttpTypes } from "@medusajs/types"
import { updateCustomer } from "@lib/data/customer"

interface AccountProfileProps {
  customer: HttpTypes.StoreCustomer
}

type FormState = { success: boolean; error: string | null } | null

async function updateProfileAction(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  try {
    await updateCustomer({
      first_name: formData.get("first_name") as string,
      last_name: formData.get("last_name") as string,
      phone: formData.get("phone") as string,
    })
    return { success: true, error: null }
  } catch (err) {
    return { success: false, error: String(err) }
  }
}

export function AccountProfile({ customer }: AccountProfileProps) {
  const [state, formAction, pending] = useActionState(
    updateProfileAction,
    null
  )
  // Unique per instance: ids must not collide with other forms on the page.
  const uid = useId()
  const fieldId = (name: string) => `${uid}-${name}`

  return (
    <div className="account-profile">
      <form action={formAction}>
        <div className="field">
          <label htmlFor={fieldId("first_name")}>Nombre</label>
          <input
            id={fieldId("first_name")}
            name="first_name"
            defaultValue={customer.first_name ?? ""}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={fieldId("last_name")}>Apellido</label>
          <input
            id={fieldId("last_name")}
            name="last_name"
            defaultValue={customer.last_name ?? ""}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={fieldId("email")}>Correo</label>
          <input
            id={fieldId("email")}
            name="email"
            type="email"
            defaultValue={customer.email}
            disabled
          />
        </div>
        <div className="field">
          <label htmlFor={fieldId("phone")}>Celular</label>
          <input
            id={fieldId("phone")}
            name="phone"
            type="tel"
            defaultValue={customer.phone ?? ""}
          />
        </div>

        {state?.error && (
          <p className="account-profile__error">{state.error}</p>
        )}
        {state?.success && (
          <p className="account-profile__ok">Cambios guardados.</p>
        )}

        <div className="account-profile__actions">
          <button
            type="submit"
            className="account-auth__submit"
            disabled={pending}
          >
            {pending ? "Guardando…" : "Guardar cambios →"}
          </button>
        </div>
      </form>
    </div>
  )
}
