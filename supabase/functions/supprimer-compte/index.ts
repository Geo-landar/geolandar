// GEOLANDAR — suppression du compte à la demande de l'utilisateur (RGPD) :
// arrêt immédiat de l'abonnement Stripe, puis effacement du compte et de ses données.
import { admin, reponse, stripe, utilisateur } from "../_commun/outils.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return reponse(origin, "ok");
  try {
    const user = await utilisateur(req);
    if (!user) return reponse(origin, { erreur: "Connexion requise" }, 401);
    const { data: ab } = await admin.from("abonnements").select("stripe_subscription").eq("user_id", user.id).maybeSingle();
    if (ab?.stripe_subscription) {
      try { await stripe.subscriptions.cancel(ab.stripe_subscription); } catch (_e) { /* déjà résilié */ }
    }
    await admin.from("abonnements").delete().eq("user_id", user.id);
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
    return reponse(origin, { ok: true });
  } catch (e) {
    console.error(e);
    return reponse(origin, { erreur: "Suppression impossible pour le moment, écrivez à contact@geolandar.fr" }, 500);
  }
});
