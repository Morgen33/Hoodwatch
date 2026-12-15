import type Stripe from "stripe";
import { getStripe } from "@/lib/billing/stripe";
import { finishPayNow, syncSubscription } from "@/lib/billing/sync";
import { logEvent } from "@/lib/log";

// Stripe → Tapped In. Every event is signature-checked with STRIPE_WEBHOOK_SECRET before anything is trusted.
// Events to send (Stripe Dashboard → Developers → Webhooks): checkout.session.completed,
// customer.subscription.created, customer.subscription.updated, customer.subscription.deleted,
// customer.subscription.trial_will_end, invoice.paid, invoice.payment_failed.
export async function POST(req: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return new Response("Billing not configured", { status: 503 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch (e) {
    void logEvent("webhook_bad_signature", { message: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200) });
    return new Response("Bad signature", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object;
        if (s.mode === "setup" && s.metadata?.intent === "pay_now" && s.client_reference_id) {
          // "Subscribe now" during a free trial: card saved, end the trial on the same subscription.
          await finishPayNow(stripe, s.id, s.client_reference_id);
        }
        if (s.mode === "subscription" && s.subscription) {
          const subId = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
          await syncSubscription(stripe, subId, s.client_reference_id);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
      case "customer.subscription.trial_will_end":
        await syncSubscription(stripe, event.data.object.id);
        break;
      case "invoice.paid":
      case "invoice.payment_failed": {
        const ref = event.data.object.parent?.subscription_details?.subscription;
        const subId = typeof ref === "string" ? ref : ref?.id;
        if (subId) await syncSubscription(stripe, subId);
        break;
      }
      default:
        break;
    }
  } catch (e) {
    // 500 makes Stripe retry later (e.g. the database was briefly unreachable).
    await logEvent("webhook_failed", { type: event.type, id: event.id, message: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) });
    return new Response("Handler error", { status: 500 });
  }
  return Response.json({ received: true });
}
