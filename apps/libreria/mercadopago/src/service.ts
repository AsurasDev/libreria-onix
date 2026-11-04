import { AbstractPaymentProvider, BigNumber } from "@medusajs/framework/utils"
import type {
  InitiatePaymentInput, InitiatePaymentOutput, UpdatePaymentInput, UpdatePaymentOutput,
  AuthorizePaymentInput, AuthorizePaymentOutput, GetPaymentStatusInput, GetPaymentStatusOutput,
  CapturePaymentInput, CapturePaymentOutput, CancelPaymentInput, CancelPaymentOutput,
  DeletePaymentInput, DeletePaymentOutput, RefundPaymentInput, RefundPaymentOutput,
  RetrievePaymentInput, RetrievePaymentOutput, ProviderWebhookPayload, WebhookActionResult,
  BigNumberInput,
} from "@medusajs/framework/types"
import { MercadoPagoClient } from "./client"
import { digest, equalHex, verifyWebhookSignature } from "./security"

export type Options = {
  accessToken: string
  webhookSecret: string
  bindingSecret: string
  mode: "test" | "production"
  notificationUrl: string
  returnUrl: string
  preferenceTtlMinutes?: number
}
// Campos de la API de Mercado Pago que usa el proveedor; los valores llegan de JSON
// sin validar, así que los que se comprueban en tiempo de ejecución son unknown.
type PaymentMetadata = { medusa_session_id?: unknown; expected_amount?: unknown; binding?: unknown; mode?: unknown }
type Payment = {
  id: string | number
  status: string
  metadata?: PaymentMetadata
  external_reference?: unknown
  currency_id?: unknown
  collector_id?: unknown
  live_mode?: unknown
  transaction_amount: number
}
// verifyPayment comprueba que medusa_session_id es un ID de sesión válido.
type VerifiedPayment = Payment & { metadata: PaymentMetadata & { medusa_session_id: string } }
type Preference = { id: string; init_point?: unknown }
type PaymentSearch = { results?: Payment[] }
type Refund = { id: string | number; status: string; amount?: unknown }
type WebhookBody = { type?: unknown; data?: { id?: unknown } }
type Session = Record<string, unknown>

function positiveAmount(value: unknown): number {
  const amount = new BigNumber(value as BigNumberInput).numeric
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.001) {
    throw new Error("A positive COP amount with at most two decimals is required")
  }
  return amount
}
function checkoutUrl(value: unknown): string {
  if (typeof value !== "string") throw new Error("Mercado Pago did not return a checkout URL")
  const url = new URL(value)
  if (url.protocol !== "https:" || !["www.mercadopago.com.co", "www.mercadopago.com"].includes(url.hostname)) {
    throw new Error("Unexpected Mercado Pago checkout URL")
  }
  return url.toString()
}

export default class MercadoPagoProvider extends AbstractPaymentProvider<Options> {
  static identifier = "mercadopago"
  private readonly client: MercadoPagoClient
  private account?: { id: number; tags?: string[]; site_id: string }
  static validateOptions(options: Record<string, unknown>) {
    for (const key of ["accessToken", "webhookSecret", "bindingSecret"]) {
      if (typeof options[key] !== "string" || !(options[key] as string).trim()) throw new Error(`Mercado Pago ${key} is required`)
    }
    if ((options.bindingSecret as string).length < 32) throw new Error("bindingSecret must contain at least 32 characters")
    if (!["test", "production"].includes(String(options.mode))) throw new Error("Mercado Pago mode must be test or production")
    for (const key of ["notificationUrl", "returnUrl"]) {
      const url = new URL(String(options[key]))
      if (url.protocol !== "https:" || url.username || url.password) throw new Error(`${key} must use HTTPS without credentials`)
    }
    const ttl = options.preferenceTtlMinutes ?? 60
    if (typeof ttl !== "number" || !Number.isInteger(ttl) || ttl < 5 || ttl > 1440) throw new Error("preferenceTtlMinutes must be between 5 and 1440")
  }
  constructor(container: Record<string, unknown>, private readonly options: Options) {
    super(container, options)
    MercadoPagoProvider.validateOptions(options)
    this.client = new MercadoPagoClient(options.accessToken)
  }
  private async merchant() {
    if (!this.account) {
      const account = await this.client.request<{ id: number; tags?: string[]; site_id: string }>("/users/me")
      if (account.site_id !== "MCO") throw new Error("A Colombian Mercado Pago seller account is required")
      const test = account.tags?.includes("test_user") === true
      if (test !== (this.options.mode === "test")) throw new Error("Seller account does not match Mercado Pago mode")
      this.account = account
    }
    return this.account
  }
  private binding(session: string, amount: number, collector: number) {
    return digest(this.options.bindingSecret, `${session}|${amount}|COP|${collector}|${this.options.mode}`)
  }
  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    if (input.currency_code.toLowerCase() !== "cop") throw new Error("This provider accepts COP only")
    const amount = positiveAmount(input.amount)
    const session = String(input.data?.session_id || "")
    if (!/^payses_[a-zA-Z0-9]+$/.test(session)) throw new Error("Medusa payment session ID is required")
    const merchant = await this.merchant()
    const signature = this.binding(session, amount, merchant.id)
    const back = new URL(this.options.returnUrl)
    back.searchParams.set("session_id", session)
    const now = new Date()
    const expires = new Date(now.getTime() + (this.options.preferenceTtlMinutes ?? 60) * 60000)
    const preference = await this.client.request<Preference>("/checkout/preferences", "POST", {
      items: [{ id: session, title: "Pedido de libros", quantity: 1, unit_price: amount, currency_id: "COP" }],
      external_reference: session,
      metadata: { medusa_session_id: session, expected_amount: amount, binding: signature, mode: this.options.mode },
      back_urls: { success: back.toString(), pending: back.toString(), failure: back.toString() },
      auto_return: "approved",
      notification_url: this.options.notificationUrl,
      expires: true,
      expiration_date_from: now.toISOString(),
      expiration_date_to: expires.toISOString(),
    }, input.context?.idempotency_key || session)
    return {
      id: String(preference.id), status: "pending",
      data: {
        session_id: session, preference_id: preference.id,
        checkout_url: checkoutUrl(preference.init_point),
        expected_amount: amount, currency_code: "cop", collector_id: merchant.id,
        binding: signature, mode: this.options.mode, expires_at: expires.toISOString(),
      },
    }
  }
  private async verifyPayment(payment: Payment, data?: Session): Promise<VerifiedPayment> {
    const merchant = await this.merchant()
    const meta = payment.metadata || {}
    const session = meta.medusa_session_id
    const expected = positiveAmount(meta.expected_amount)
    if (typeof session !== "string" || !/^payses_[a-zA-Z0-9]+$/.test(session)
      || payment.external_reference !== session || payment.currency_id !== "COP"
      || Number(payment.collector_id) !== merchant.id
      // Checkout Pro can return live_mode=true for simulated payments between
      // test users. merchant() verifies the account environment independently.
      || typeof payment.live_mode !== "boolean"
      || (this.options.mode === "production" && payment.live_mode !== true)
      || meta.mode !== this.options.mode
      || !equalHex(String(meta.binding || ""), this.binding(session, expected, merchant.id))
      || positiveAmount(payment.transaction_amount) !== expected) {
      throw new Error("Mercado Pago payment does not match its Medusa session")
    }
    if (data && (data.session_id !== session || Number(data.expected_amount) !== expected || data.binding !== meta.binding)) {
      throw new Error("Mercado Pago payment does not match the current checkout amount")
    }
    return payment as VerifiedPayment
  }
  private async findPayment(data: Session): Promise<Payment | undefined> {
    if (data.payment_id) {
      const id = String(data.payment_id)
      if (!/^\d+$/.test(id)) throw new Error("Invalid Mercado Pago payment ID")
      return this.verifyPayment(await this.client.request<Payment>(`/v1/payments/${id}`), data)
    }
    if (typeof data.session_id !== "string" || !/^payses_[a-zA-Z0-9]+$/.test(data.session_id)) throw new Error("Missing Medusa session ID")
    const found = await this.client.request<PaymentSearch>(`/v1/payments/search?external_reference=${encodeURIComponent(data.session_id)}&sort=date_created&criteria=desc&limit=100`)
    const results: Payment[] = found.results || []
    // Checkout retries can leave an older rejected payment alongside an approved one.
    const payment = results.find(p => p.status === "approved" || p.status === "authorized") || results[0]
    return payment ? this.verifyPayment(payment, data) : undefined
  }
  private status(payment?: Payment): GetPaymentStatusOutput["status"] {
    switch (payment?.status) {
      case "approved": return "captured"
      case "authorized": return "authorized"
      case "rejected": return "error"
      case "cancelled": case "refunded": case "charged_back": return "canceled"
      default: return "pending"
    }
  }
  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = input.data || {}
    const payment = await this.findPayment(data)
    return { status: this.status(payment), data: { ...data, ...(payment ? { payment_id: payment.id, provider_status: payment.status } : {}) } }
  }
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    return this.getPaymentStatus(input)
  }
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const data = input.data || {}
    let payment = await this.findPayment(data)
    if (payment?.status === "authorized") {
      payment = await this.verifyPayment(await this.client.request<Payment>(`/v1/payments/${payment.id}`, "PUT", { capture: true }, input.context?.idempotency_key), data)
    }
    if (payment?.status !== "approved") throw new Error("Mercado Pago payment has not been captured")
    return { data: { ...data, payment_id: payment.id, provider_status: payment.status } }
  }
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    if (!input.context?.idempotency_key) throw new Error("A refund idempotency key is required")
    const data = input.data || {}
    const payment = await this.findPayment(data)
    if (!payment || !["approved", "refunded"].includes(payment.status)) throw new Error("Payment is not refundable")
    const amount = positiveAmount(input.amount)
    const refund = await this.client.request<Refund>(`/v1/payments/${payment.id}/refunds`, "POST", { amount }, input.context.idempotency_key)
    if (refund.status !== "approved" || Number(refund.amount) !== amount) throw new Error("Mercado Pago did not confirm the refund")
    return { data: { ...data, payment_id: payment.id, last_refund_id: refund.id } }
  }
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const data = input.data || {}
    const payment = await this.findPayment(data)
    if (payment?.status === "approved") throw new Error("Captured payments must be refunded, not canceled")
    if (payment && ["pending", "in_process", "authorized"].includes(payment.status)) {
      const canceled = await this.client.request<Payment>(`/v1/payments/${payment.id}`, "PUT", { status: "cancelled" }, input.context?.idempotency_key)
      if (canceled.status !== "cancelled") throw new Error("Mercado Pago did not confirm cancellation")
    }
    await this.expirePreference(data)
    return { data: { ...data, provider_status: "cancelled" } }
  }
  private async expirePreference(data: Session) {
    if (typeof data.preference_id !== "string" || !/^[a-zA-Z0-9-]+$/.test(data.preference_id)) throw new Error("Missing preference ID")
    await this.client.request(`/checkout/preferences/${data.preference_id}`, "PUT", {
      expires: true,
      expiration_date_from: new Date(Date.now() - 120000).toISOString(),
      expiration_date_to: new Date(Date.now() - 60000).toISOString(),
    })
  }
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return this.cancelPayment(input)
  }
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = input.data || {}
    if (Number(data.expected_amount) === positiveAmount(input.amount) && input.currency_code.toLowerCase() === "cop") return { data }
    const payment = await this.findPayment(data)
    if (payment && ["approved", "authorized", "pending", "in_process"].includes(payment.status)) throw new Error("Resolve the existing payment before changing the checkout amount")
    await this.expirePreference(data)
    const replacement = await this.initiatePayment(input)
    return { status: replacement.status, data: replacement.data }
  }
  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const result = await this.getPaymentStatus(input)
    return { data: result.data }
  }
  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = payload.data as WebhookBody
    if (body.type !== "payment") return { action: "not_supported" }
    const id = String(body.data?.id || "")
    if (!/^\d+$/.test(id) || !verifyWebhookSignature(this.options.webhookSecret, id, payload.headers)) {
      throw new Error("Invalid Mercado Pago webhook signature")
    }
    const payment = await this.verifyPayment(await this.client.request<Payment>(`/v1/payments/${id}`))
    // Refunds and chargebacks need operational reconciliation, never another cart completion.
    if (["refunded", "charged_back"].includes(payment.status)) return { action: "not_supported" }
    const actions: Record<string, WebhookActionResult["action"]> = {
      approved: "captured", authorized: "authorized", pending: "pending",
      in_process: "pending", rejected: "failed", cancelled: "canceled",
    }
    if (!actions[payment.status]) return { action: "not_supported" }
    return {
      action: actions[payment.status],
      data: { session_id: payment.metadata.medusa_session_id, amount: new BigNumber(payment.transaction_amount) },
    }
  }
}
