import Stripe from "stripe";
import { randomToken } from "../lib/crypto";

/**
 * Card payments go through a hosted checkout page (Stripe Checkout): it handles
 * cards, Apple Pay, Google Pay and 3-D Secure, works from the apps, the web and
 * an SMS payment link. Without Stripe keys, `DevPaymentProvider` serves a local
 * test page so every flow can be tried end to end.
 */
export interface CheckoutInput {
  /** Our payment id — comes back in the webhook as client_reference_id. */
  paymentId: string;
  amountFils: number;
  description: string;
  customerEmail?: string | null;
  providerCustomerId?: string | null;
  /** Save the card for later visits (subscriptions). */
  saveCard: boolean;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date;
}

export interface PaymentEvent {
  id: string;
  type: "checkout.completed" | "checkout.expired" | "charge.refunded" | "ignored";
  paymentId?: string;
  providerRef?: string;
  amountFils?: number;
  savedMethod?: { providerCustomerId: string; providerMethodId: string; brand?: string; last4?: string; expMonth?: number; expYear?: number };
}

export interface PaymentProvider {
  readonly name: "stripe" | "dev";
  createCheckout(input: CheckoutInput): Promise<{ providerRef: string; url: string }>;
  /** Charges a saved card without the customer present (subscription visits). */
  chargeSaved(input: { paymentId: string; amountFils: number; providerCustomerId: string; providerMethodId: string; description: string }): Promise<{ providerRef: string; succeeded: boolean; message?: string }>;
  refund(input: { providerRef: string; amountFils: number; reason: string }): Promise<{ refundRef: string }>;
  /** Verifies and parses a webhook. Throws if the signature is wrong. */
  parseWebhook(rawBody: Buffer, signature: string | undefined): Promise<PaymentEvent>;
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const;
  private readonly stripe: Stripe;

  constructor(
    secretKey: string,
    private readonly webhookSecret: string,
  ) {
    this.stripe = new Stripe(secretKey);
  }

  async createCheckout(input: CheckoutInput) {
    const session = await this.stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: input.paymentId,
      line_items: [{ quantity: 1, price_data: { currency: "aed", unit_amount: input.amountFils, product_data: { name: input.description } } }],
      ...(input.providerCustomerId ? { customer: input.providerCustomerId } : { customer_creation: "always" as const }),
      ...(input.customerEmail && !input.providerCustomerId && { customer_email: input.customerEmail }),
      payment_intent_data: {
        metadata: { paymentId: input.paymentId },
        ...(input.saveCard && { setup_future_usage: "off_session" as const }),
      },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      expires_at: Math.max(Math.floor(input.expiresAt.getTime() / 1000), Math.floor(Date.now() / 1000) + 31 * 60),
    });
    return { providerRef: session.id, url: session.url! };
  }

  async chargeSaved(input: { paymentId: string; amountFils: number; providerCustomerId: string; providerMethodId: string; description: string }) {
    try {
      const pi = await this.stripe.paymentIntents.create({
        amount: input.amountFils,
        currency: "aed",
        customer: input.providerCustomerId,
        payment_method: input.providerMethodId,
        off_session: true,
        confirm: true,
        description: input.description,
        metadata: { paymentId: input.paymentId },
      });
      return { providerRef: pi.id, succeeded: pi.status === "succeeded" };
    } catch (err) {
      const e = err as { raw?: { payment_intent?: { id: string } }; message?: string };
      return { providerRef: e.raw?.payment_intent?.id ?? `failed_${input.paymentId}`, succeeded: false, message: e.message };
    }
  }

  async refund(input: { providerRef: string; amountFils: number; reason: string }) {
    let paymentIntent = input.providerRef;
    if (paymentIntent.startsWith("cs_")) {
      const session = await this.stripe.checkout.sessions.retrieve(paymentIntent);
      paymentIntent = session.payment_intent as string;
    }
    const refund = await this.stripe.refunds.create({ payment_intent: paymentIntent, amount: input.amountFils, metadata: { reason: input.reason } });
    return { refundRef: refund.id };
  }

  async parseWebhook(rawBody: Buffer, signature: string | undefined): Promise<PaymentEvent> {
    const event = this.stripe.webhooks.constructEvent(rawBody, signature ?? "", this.webhookSecret);
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.payment_status !== "paid") return { id: event.id, type: "ignored" };
      let savedMethod: PaymentEvent["savedMethod"];
      if (s.payment_intent && s.customer) {
        const pi = await this.stripe.paymentIntents.retrieve(s.payment_intent as string, { expand: ["payment_method"] });
        const pm = pi.payment_method as Stripe.PaymentMethod | null;
        if (pm?.card && pi.setup_future_usage) {
          savedMethod = {
            providerCustomerId: s.customer as string,
            providerMethodId: pm.id,
            brand: pm.card.brand,
            last4: pm.card.last4,
            expMonth: pm.card.exp_month,
            expYear: pm.card.exp_year,
          };
        }
      }
      return { id: event.id, type: "checkout.completed", paymentId: s.client_reference_id ?? undefined, providerRef: s.id, amountFils: s.amount_total ?? undefined, savedMethod };
    }
    if (event.type === "checkout.session.expired") {
      const s = event.data.object as Stripe.Checkout.Session;
      return { id: event.id, type: "checkout.expired", paymentId: s.client_reference_id ?? undefined, providerRef: s.id };
    }
    return { id: event.id, type: "ignored" };
  }
}

/** Local stand-in: a test page at /dev/pay/:paymentId with "Pay" and "Fail" buttons. */
export class DevPaymentProvider implements PaymentProvider {
  readonly name = "dev" as const;
  constructor(private readonly publicUrl: string) {}

  async createCheckout(input: CheckoutInput) {
    return { providerRef: `dev_cs_${input.paymentId}`, url: `${this.publicUrl}/dev/pay/${input.paymentId}` };
  }

  async chargeSaved(input: { paymentId: string }) {
    return { providerRef: `dev_pi_${input.paymentId}`, succeeded: true };
  }

  async refund() {
    return { refundRef: `dev_re_${randomToken(8)}` };
  }

  async parseWebhook(rawBody: Buffer): Promise<PaymentEvent> {
    return JSON.parse(rawBody.toString("utf8")) as PaymentEvent;
  }
}
