// GEOLANDAR — ouvre l'espace Stripe de l'abonné : moyen de paiement, factures, RÉSILIATION
import { admin, reponse, retour, stripe, utilisateur } from "../_commun/outils.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reponse(origin, "ok");
  try {
    const user = await utilisateur(req);
    if (!user) return reponse(origin, { erreur: "Connexion requise" }, 401);
    const { url } = await req.json().catch(() => ({}));
    const { data: ab } = await admin.from("abonnements").select("stripe_customer").eq("user_id", user.id).maybeSingle();
    if (!ab?.stripe_customer) return reponse(origin, { erreur: "Aucun abonnement" }, 404);
    const session = await stripe.billingPortal.sessions.create({ customer: ab.stripe_customer, return_url: retour(url, origin), locale: "fr" });
    return reponse(origin, { url: session.url });
  } catch (e) {
    console.error(e);
    return reponse(origin, { erreur: "Espace abonné indisponible pour le moment" }, 500);
  }
});
