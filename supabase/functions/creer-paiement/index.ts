// GEOLANDAR — ouvre la page de paiement Stripe pour s'abonner (Medium ou Premium)
import { admin, reponse, retour, stripe, utilisateur } from "../_commun/outils.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reponse(origin, "ok");
  try {
    const user = await utilisateur(req);
    if (!user) return reponse(origin, { erreur: "Connexion requise" }, 401);
    const { formule = "medium", periode = "mensuel", url } = await req.json().catch(() => ({}));
    const cle = `geolandar_${formule === "premium" ? "premium" : "medium"}_${periode === "annuel" ? "annuel" : "mensuel"}`;
    const prix = await stripe.prices.list({ lookup_keys: [cle], active: true, limit: 1 });
    if (!prix.data.length) return reponse(origin, { erreur: "Formule indisponible" }, 400);

    // Client Stripe : réutilisé s'il existe déjà
    const { data: ab } = await admin.from("abonnements").select("stripe_customer,statut").eq("user_id", user.id).maybeSingle();
    if (ab && ["actif", "essai"].includes(ab.statut)) return reponse(origin, { erreur: "Abonnement déjà actif" }, 409);
    let client = ab?.stripe_customer;
    if (!client) {
      client = (await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })).id;
      await admin.from("abonnements").upsert({ user_id: user.id, email: user.email, stripe_customer: client, updated_at: new Date().toISOString() });
    }
    const page = retour(url, origin);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: client,
      client_reference_id: user.id,
      line_items: [{ price: prix.data[0].id, quantity: 1 }],
      locale: "fr",
      allow_promotion_codes: true,
      subscription_data: { metadata: { user_id: user.id } },
      success_url: page + (page.includes("?") ? "&" : "?") + "abonnement=merci",
      cancel_url: page,
      custom_text: { submit: { message:
        "En vous abonnant, vous demandez l'accès immédiat au contenu et renoncez à votre droit de rétractation de 14 jours. Résiliable à tout moment depuis « Mon compte »." } },
    });
    return reponse(origin, { url: session.url });
  } catch (e) {
    console.error(e);
    return reponse(origin, { erreur: "Paiement indisponible pour le moment" }, 500);
  }
});
