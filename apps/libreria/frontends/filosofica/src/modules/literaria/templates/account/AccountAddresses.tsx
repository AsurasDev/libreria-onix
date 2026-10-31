"use client"

import { useActionState, useState } from "react"
import { HttpTypes } from "@medusajs/types"
import {
  addCustomerAddress,
  deleteCustomerAddress,
  updateCustomerAddress,
} from "@lib/data/customer"

interface AccountAddressesProps {
  addresses: HttpTypes.StoreCustomerAddress[]
}

type AddrState = { success: boolean; error: string | null }

function AddressForm({
  address,
  onCancel,
  action,
}: {
  address?: HttpTypes.StoreCustomerAddress
  onCancel: () => void
  action: (prev: AddrState, fd: FormData) => Promise<AddrState>
}) {
  const [state, formAction, pending] = useActionState(action, {
    success: false,
    error: null,
  })

  return (
    <form className="address-form" action={formAction}>
      {address && (
        <input type="hidden" name="addressId" value={address.id} />
      )}
      <div className="field">
        <label>Etiqueta</label>
        <input
          name="address_name"
          defaultValue={address?.address_name ?? ""}
          placeholder="Casa, Oficina…"
        />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Nombre</label>
          <input
            name="first_name"
            defaultValue={address?.first_name ?? ""}
            required
          />
        </div>
        <div className="field">
          <label>Apellido</label>
          <input
            name="last_name"
            defaultValue={address?.last_name ?? ""}
            required
          />
        </div>
      </div>
      <div className="field">
        <label>Dirección</label>
        <input
          name="address_1"
          defaultValue={address?.address_1 ?? ""}
          required
        />
      </div>
      <div className="field">
        <label>Apto / Interior</label>
        <input name="address_2" defaultValue={address?.address_2 ?? ""} />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Ciudad</label>
          <input
            name="city"
            defaultValue={address?.city ?? ""}
            required
          />
        </div>
        <div className="field">
          <label>Departamento</label>
          <input
            name="province"
            defaultValue={address?.province ?? ""}
          />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Código postal</label>
          <input
            name="postal_code"
            defaultValue={address?.postal_code ?? ""}
          />
        </div>
        <div className="field">
          <label>Celular</label>
          <input name="phone" defaultValue={address?.phone ?? ""} />
        </div>
      </div>
      <input type="hidden" name="country_code" value="co" />

      {state.error && (
        <p className="address-form__error">{state.error}</p>
      )}

      <div className="address-form__actions">
        <button
          type="submit"
          className="account-auth__submit"
          disabled={pending}
        >
          {pending ? "Guardando…" : "Guardar dirección →"}
        </button>
        <button
          type="button"
          className="address-form__cancel"
          onClick={onCancel}
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}

export function AccountAddresses({ addresses }: AccountAddressesProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)

  const handleDelete = async (id: string) => {
    await deleteCustomerAddress(id)
  }

  const makeUpdateAction =
    (id: string) =>
    async (prev: AddrState, fd: FormData): Promise<AddrState> => {
      fd.append("addressId", id)
      return updateCustomerAddress({ addressId: id }, fd)
    }

  return (
    <div className="account-addresses">
      <div className="address-grid">
        {addresses.map((addr) => (
          <div key={addr.id} className="address-card">
            <div className="address-card__label">
              {addr.address_name || "Dirección"}
            </div>
            {addr.is_default_shipping && (
              <span className="address-card__badge">Predeterminada</span>
            )}

            {editingId === addr.id ? (
              <AddressForm
                address={addr}
                onCancel={() => setEditingId(null)}
                action={makeUpdateAction(addr.id)}
              />
            ) : (
              <>
                <div className="address-card__body">
                  {addr.first_name} {addr.last_name}
                  <br />
                  {addr.address_1}
                  {addr.address_2 ? `, ${addr.address_2}` : ""}
                  <br />
                  {addr.city}
                  {addr.province ? `, ${addr.province}` : ""}
                </div>
                <div className="address-card__actions">
                  <button
                    type="button"
                    onClick={() => setEditingId(addr.id)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(addr.id)}
                  >
                    Eliminar
                  </button>
                </div>
              </>
            )}
          </div>
        ))}

        {!showNew && (
          <button
            type="button"
            className="address-card address-card--new"
            onClick={() => setShowNew(true)}
          >
            <span className="address-card__plus">+</span>
            <span>Agregar dirección</span>
          </button>
        )}
      </div>

      {showNew && (
        <AddressForm
          onCancel={() => setShowNew(false)}
          action={async (prev, fd) =>
            addCustomerAddress({ isDefaultBilling: false, isDefaultShipping: false }, fd)
          }
        />
      )}
    </div>
  )
}
