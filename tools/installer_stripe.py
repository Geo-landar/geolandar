# ══════════════════════════════════════════════════════════════════
#  GEOLANDAR — installation de l'abonnement dans Stripe (à lancer depuis
#  GitHub : Actions → « Installer l'abonnement » → Run workflow).
#  Crée (ou retrouve) les formules et leurs prix, l'espace abonné avec la
#  résiliation, et l'adresse qui prévient Supabase des paiements.
#  Ne fait rien en mode réel (clé sk_live) sans confirmation explicite.
#  Écrit le secret du webhook dans le fichier indiqué par $GITHUB_ENV.
# ══════════════════════════════════════════════════════════════════
import os, sys, requests

CLE = os.environ.get("STRIPE_SECRET_KEY", "")
PROJET = os.environ.get("SUPABASE_PROJECT_REF", "tmbupyyugedmtmvzadeq")
MODE_REEL = os.environ.get("MODE_REEL", "") == "oui"
API = "https://api.stripe.com/v1/"
SITE = "https://geolandar.fr"

# Prix (en centimes) — provisoires, à confirmer par Maximilien avant le passage en mode réel
FORMULES = {
    "medium":  {"nom": "Geolandar Medium",  "mensuel": 500,  "annuel": 5000},
    "premium": {"nom": "Geolandar Premium", "mensuel": 1000, "annuel": 10000},
}
EVENEMENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated",
              "customer.subscription.deleted", "invoice.payment_failed"]

def appel(methode, chemin, **donnees):
    r = requests.request(methode, API + chemin, auth=(CLE, ""), data=donnees.get("data"), params=donnees.get("params"), timeout=60)
    if not r.ok:
        sys.exit(f"Stripe {chemin} : {r.status_code} {r.text[:300]}")
    return r.json()

def main():
    if not CLE.startswith(("sk_test_", "sk_live_", "rk_test_", "rk_live_")):
        sys.exit("Clé Stripe absente ou invalide (secret GitHub STRIPE_SECRET_KEY).")
    if "_live_" in CLE and not MODE_REEL:
        sys.exit("Clé de mode RÉEL détectée : relancer avec « mode réel = oui » une fois les prix confirmés.")
    print(f"Mode {'RÉEL' if '_live_' in CLE else 'TEST (aucun vrai paiement)'}")

    # 1. Formules et prix (retrouvés par leur « lookup_key » : pas de doublon)
    for code, f in FORMULES.items():
        for periode, montant in (("mensuel", f["mensuel"]), ("annuel", f["annuel"])):
            cle = f"geolandar_{code}_{periode}"
            existe = appel("GET", "prices", params={"lookup_keys[]": cle, "active": "true"})["data"]
            if existe:
                print(f"  = {cle} : {existe[0]['unit_amount'] / 100:.2f} € (déjà créé)"); continue
            produit = appel("GET", "products/search", params={"query": f"metadata['code']:'{code}'"})["data"]
            pid = produit[0]["id"] if produit else appel("POST", "products", data={"name": f["nom"], "metadata[code]": code})["id"]
            appel("POST", "prices", data={"product": pid, "currency": "eur", "unit_amount": montant,
                                          "recurring[interval]": "month" if periode == "mensuel" else "year",
                                          "lookup_key": cle, "tax_behavior": "inclusive"})
            print(f"  + {cle} : {montant / 100:.2f} €")

    # 2. Espace abonné : moyen de paiement, factures, résiliation (en fin de période)
    prix = appel("GET", "prices", params={"active": "true", "limit": 100})["data"]
    nos_prix = [p for p in prix if (p.get("lookup_key") or "").startswith("geolandar_")]
    donnees = {
        "business_profile[headline]": "Geolandar — gérer mon abonnement",
        "business_profile[privacy_policy_url]": SITE + "/#confidentialite",
        "business_profile[terms_of_service_url]": SITE + "/#mentions",
        "features[invoice_history][enabled]": "true",
        "features[payment_method_update][enabled]": "true",
        "features[customer_update][enabled]": "true",
        "features[customer_update][allowed_updates][]": "email",
        "features[subscription_cancel][enabled]": "true",
        "features[subscription_cancel][mode]": "at_period_end",
        "features[subscription_cancel][cancellation_reason][enabled]": "true",
        "features[subscription_cancel][cancellation_reason][options][]": ["too_expensive", "unused", "missing_features", "other"],
        "features[subscription_update][enabled]": "true",
        "features[subscription_update][default_allowed_updates][]": "price",
        "features[subscription_update][proration_behavior]": "create_prorations",
    }
    produits = {}
    for p in nos_prix: produits.setdefault(p["product"], []).append(p["id"])
    for i, (prod, ids) in enumerate(produits.items()):
        donnees[f"features[subscription_update][products][{i}][product]"] = prod
        donnees[f"features[subscription_update][products][{i}][prices][]"] = ids
    confs = appel("GET", "billing_portal/configurations", params={"is_default": "true"})["data"]
    if confs: appel("POST", f"billing_portal/configurations/{confs[0]['id']}", data=donnees); print("  = espace abonné mis à jour")
    else: appel("POST", "billing_portal/configurations", data=donnees); print("  + espace abonné créé")

    # 3. Adresse prévenue par Stripe (recréée pour obtenir son secret)
    url = f"https://{PROJET}.supabase.co/functions/v1/webhook-stripe"
    for w in appel("GET", "webhook_endpoints", params={"limit": 100})["data"]:
        if w["url"] == url: appel("DELETE", f"webhook_endpoints/{w['id']}")
    w = appel("POST", "webhook_endpoints", data={"url": url, "enabled_events[]": EVENEMENTS, "description": "Geolandar → Supabase"})
    print(f"  + avis de paiement envoyés à {url}")
    sortie = os.environ.get("GITHUB_ENV")
    if sortie:
        print(f"::add-mask::{w['secret']}")
        open(sortie, "a").write(f"STRIPE_WEBHOOK_SECRET={w['secret']}\n")

if __name__ == "__main__":
    main()
