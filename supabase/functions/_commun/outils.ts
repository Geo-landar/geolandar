// GEOLANDAR — outils communs des fonctions d'abonnement (Supabase Edge Functions)
import Stripe from "https://esm.sh/stripe@14.25.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

export const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", {
  apiVersion: "2024-06-20",
  httpClient: Stripe.createFetchHttpClient(),
});

// Client « administrateur » : seul autorisé à écrire dans la table abonnements
export const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

// Sites autorisés à appeler les fonctions (et vers lesquels Stripe renvoie l'abonné)
export const SITES = ["https://geolandar.fr", "https://www.geolandar.fr", "https://geo-landar.github.io"];

export function entetes(origin: string | null): Record<string, string> {
  const ok = origin && SITES.some((s) => origin.startsWith(s));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : SITES[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
}

export function reponse(origin: string | null, corps: unknown, statut = 200) {
  return new Response(JSON.stringify(corps), { status: statut, headers: entetes(origin) });
}

// Utilisateur connecté qui appelle la fonction (jeton envoyé par le site)
export async function utilisateur(req: Request) {
  const jeton = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!jeton) return null;
  const { data } = await admin.auth.getUser(jeton);
  return data?.user ?? null;
}

// Adresse de retour : la page d'où vient l'abonné, si elle fait partie du site
export function retour(url: string | undefined, origin: string | null): string {
  if (url && SITES.some((s) => url.startsWith(s))) return url;
  return (origin && SITES.some((s) => origin.startsWith(s)) ? origin : SITES[0]) + "/";
}
