// GEOLANDAR — reçoit les avis de Stripe (paiement, renouvellement, résiliation, impayé)
// et met à jour la table abonnements. Déployée sans vérification de jeton Supabase :
// c'est la signature Stripe qui authentifie l'appel.
import Stripe from "https://esm.sh/stripe@14.25.0?target=deno";
import { admin, stripe } from "../_commun/outils.ts";

const crypto = Stripe.createSubtleCryptoProvider();
const STATUTS: Record<string, string> = {
  active: "actif", trialing: "essai", past_due: "impaye", unpaid: "impaye",
  canceled: "resilie", incomplete: "inactif", incomplete_expired: "inactif", paused: "inactif",
};

async function enregistrer(sub: Stripe.Subscription) {
  const userId = sub.metadata?.user_id
    || ((await stripe.customers.retrieve(sub.customer as string)) as Stripe.Customer).metadata?.user_id;
  if (!userId) { console.warn("abonnement sans utilisateur", sub.id); return; }
  const prix = sub.items.data[0]?.price;
  const formule = (prix?.lookup_key ?? "").includes("premium") ? "premium" : "medium";
  await admin.from("abonnements").upsert({
    user_id: userId,
    formule,
    statut: STATUTS[sub.status] ?? "inactif",
    fin_periode: new Date(sub.current_period_end * 1000).toISOString(),
    stripe_customer: sub.customer as string,
    stripe_subscription: sub.id,
    updated_at: new Date().toISOString(),
  });
}

Deno.serve(async (req) => {
  const signature = req.headers.get("Stripe-Signature") ?? "";
  const corps = await req.text();
  let evt: Stripe.Event;
  try {
    evt = await stripe.webhooks.constructEventAsync(corps, signature, Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "", undefined, crypto);
  } catch (_e) {
    return new Response("signature invalide", { status: 400 });
  }
  try {
    if (evt.type.startsWith("customer.subscription.")) {
      await enregistrer(evt.data.object as Stripe.Subscription);
    } else if (evt.type === "checkout.session.completed") {
      const s = evt.data.object as Stripe.Checkout.Session;
      if (s.subscription) await enregistrer(await stripe.subscriptions.retrieve(s.subscription as string));
    } else if (evt.type === "invoice.payment_failed") {
      const f = evt.data.object as Stripe.Invoice;
      if (f.subscription) await enregistrer(await stripe.subscriptions.retrieve(f.subscription as string));
    }
  } catch (e) {
    console.error(e);
    return new Response("erreur", { status: 500 });   // Stripe renverra l'avis plus tard
  }
  return new Response("ok");
});
