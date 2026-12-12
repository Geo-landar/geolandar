"""
Geolandar — alertes e-mail et newsletter mensuelle (offre Medium).

Lancé chaque nuit par main.yml, après la mise à jour des élections.

  Alertes : pour chaque compte qui suit un pays (table `suivis`), un e-mail
  regroupant les nouveautés du jour : élection nationale dans 7 jours,
  élection demain, résultat publié (dans les 30 jours suivant le vote).
  Une alerte n'est jamais envoyée deux fois (table `alertes_envoyees`).

  Newsletter : le 1er de chaque mois, le calendrier des élections du mois,
  envoyé aux comptes qui l'ont demandée (preferences.newsletter).

Destinataires : abonnés Medium actifs (table `abonnements`) et, avant le
lancement, les adresses de test listées dans la variable ALERTES_TESTEURS.
Chaque e-mail contient un lien de désinscription en un clic.

Envoi par Brevo (offre gratuite : 300 e-mails par jour). Sans clé
BREVO_API_KEY, le script calcule tout et affiche ce qu'il aurait envoyé.

Variables : SUPABASE_URL, SUPABASE_KEY (clé serveur), BREVO_API_KEY,
ALERTES_TESTEURS (adresses séparées par des virgules), SITE_ALERTES
(adresse du site pour les liens), FORCER_NEWSLETTER=1 (test hors 1er du mois).
"""
import datetime
import html
import os
import re
import sys
import unicodedata

import requests

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
CLE = os.environ.get("SUPABASE_KEY", "")
BREVO = os.environ.get("BREVO_API_KEY", "")
SITE = os.environ.get("SITE_ALERTES", "https://geolandar.fr/").rstrip("/") + "/"
TESTEURS = {a.strip().lower() for a in os.environ.get("ALERTES_TESTEURS", "").split(",") if a.strip()}
EXPEDITEUR = {"name": "Geolandar", "email": os.environ.get("EXPEDITEUR", "contact@geolandar.fr")}
AUJ = datetime.date.today()
H = {"apikey": CLE, "Authorization": f"Bearer {CLE}", "Content-Type": "application/json"}

TYPES = {"p": "élection présidentielle", "l": "élections législatives", "s": "élections sénatoriales",
         "r": "référendum", "m": "élections locales"}
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre",
        "octobre", "novembre", "décembre"]


def accents():
    """Noms de pays accentués, repris de generate_pages.js (ex. Suede → Suède)."""
    try:
        js = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "generate_pages.js"),
                  encoding="utf-8").read()
        ligne = re.search(r"const ACCENTS = \{(.*?)\};", js, re.S).group(1)
        return dict(re.findall(r"'([^']+)':\s*'([^']+)'", ligne))
    except Exception:
        return {}


ACC = accents()
nom = lambda p: ACC.get(p, p)
slug = lambda s: re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-",
                        unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()))


def type_nom(t):
    t = str(t or "").lower()
    if t in TYPES: return TYPES[t]
    if re.search(r"présidenti|presidential", t): return TYPES["p"]
    if re.search(r"sénat|senat", t): return TYPES["s"]
    if "référendum" in t or "referendum" in t: return TYPES["r"]
    return TYPES["l"]


def date_fr(d):
    d = datetime.date.fromisoformat(d)
    return f"{d.day}{'er' if d.day == 1 else ''} {MOIS[d.month - 1]} {d.year}"


def lire(table, q):
    r = requests.get(f"{URL}/rest/v1/{table}?{q}", headers=H, timeout=60)
    if r.status_code >= 400:
        print(f"  ⚠️ lecture {table} impossible ({r.status_code}) : {r.text[:150]}")
        return None
    return r.json()


def noter_envoi(user_id, cles):
    lignes = [{"user_id": user_id, "cle": c} for c in cles]
    requests.post(f"{URL}/rest/v1/alertes_envoyees", headers={**H, "Prefer": "resolution=ignore-duplicates"},
                  json=lignes, timeout=60)


def envoyer(dest, sujet, corps_html, jeton):
    lien = f"{SITE}?desinscription={jeton}"
    page = f"""<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1f2937">
<div style="background:#0B1626;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold;font-size:18px">
<span style="color:#F5A524">●</span> Geolandar</div>
<div style="border:1px solid #e5e7eb;border-top:0;padding:18px;border-radius:0 0 10px 10px">{corps_html}
<p style="margin-top:24px"><a href="{SITE}" style="background:#F5A524;color:#0B1626;padding:9px 14px;border-radius:8px;text-decoration:none;font-weight:bold">Ouvrir le globe</a></p>
</div>
<p style="font-size:11px;color:#6b7280;margin-top:12px">Vous recevez cet e-mail car vous êtes abonné(e) à Geolandar et avez activé les alertes ou la newsletter.
Gérez vos choix depuis « Mon compte » sur <a href="{SITE}">geolandar.fr</a>, ou <a href="{lien}">désinscrivez-vous en un clic</a>.</p></div>"""
    if not BREVO:
        print(f"  (essai, pas de clé Brevo) → {dest} : {sujet}")
        return True
    r = requests.post("https://api.brevo.com/v3/smtp/email", timeout=60,
                      headers={"api-key": BREVO, "Content-Type": "application/json", "accept": "application/json"},
                      json={"sender": EXPEDITEUR, "to": [{"email": dest}], "subject": sujet, "htmlContent": page,
                            "headers": {"List-Unsubscribe": f"<{lien}>"}})
    if r.status_code >= 300:
        print(f"  ❌ envoi refusé pour {dest} ({r.status_code}) : {r.text[:200]}")
        return False
    return True


def destinataires():
    prefs = lire("preferences", "select=user_id,email,alertes,newsletter,jeton") or []
    abos = lire("abonnements", "select=user_id,statut,fin_periode") or []
    actifs = set()
    for a in abos:
        fin = (a.get("fin_periode") or "")[:10]
        if a.get("statut") in ("actif", "essai") and (not fin or fin >= AUJ.isoformat()):
            actifs.add(a["user_id"])
    return [p for p in prefs if p.get("email") and (p["user_id"] in actifs or p["email"].lower() in TESTEURS)]


def alertes(dests):
    suivis = lire("suivis", "select=user_id,pays") or []
    if not suivis: print("Alertes : aucun pays suivi"); return
    debut, fin = (AUJ - datetime.timedelta(days=30)).isoformat(), (AUJ + datetime.timedelta(days=8)).isoformat()
    els = lire("elections", f"select=pays,date,date_tour2,type,winner,party&niveau=eq.national"
                            f"&or=(and(date.gte.{debut},date.lte.{fin}),and(date_tour2.gte.{debut},date_tour2.lte.{fin}))") or []
    j7, j1 = (AUJ + datetime.timedelta(days=7)).isoformat(), (AUJ + datetime.timedelta(days=1)).isoformat()
    evts = {}   # pays → [(clé, texte html)]
    for e in els:
        p, t, d, d2 = e.get("pays"), type_nom(e.get("type")), e.get("date"), e.get("date_tour2")
        if not p or not d: continue
        lien = f'<a href="https://geolandar.fr/pays/{slug(p)}/">{html.escape(nom(p))}</a>'
        for quand, tour in ((d, "1er tour " if d2 else ""), (d2, "2nd tour ")):
            if not quand: continue
            if quand == j7:
                evts.setdefault(p, []).append((f"j7:{p}:{quand}", f"🗓️ {lien} : {tour}{t} <b>dans 7 jours</b>, le {date_fr(quand)}."))
            if quand == j1:
                evts.setdefault(p, []).append((f"j1:{p}:{quand}", f"🗳️ {lien} : {tour}{t} <b>demain</b>, le {date_fr(quand)}."))
        dernier = d2 or d
        w = e.get("winner")
        if w and w != "undefined" and debut <= dernier <= AUJ.isoformat():
            parti = f" ({html.escape(e['party'])})" if e.get("party") else ""
            evts.setdefault(p, []).append((f"res:{p}:{d}",
                f"✅ {lien} : {t} du {date_fr(dernier)}, résultat — victoire de <b>{html.escape(w)}</b>{parti}."))
    par_user = {}
    for s in suivis: par_user.setdefault(s["user_id"], []).append(s["pays"])
    n = 0
    for u in dests:
        if u.get("alertes") is False or u["user_id"] not in par_user: continue
        deja = {x["cle"] for x in (lire("alertes_envoyees", f"select=cle&user_id=eq.{u['user_id']}") or [])}
        nouv = [(c, txt) for p in sorted(par_user[u["user_id"]]) for c, txt in evts.get(p, []) if c not in deja]
        if not nouv: continue
        corps = "<h2 style='margin-top:0'>Vos pays suivis</h2><ul>" + "".join(f"<li style='margin:6px 0'>{t}</li>" for _, t in nouv) + "</ul>"
        pays = sorted({c.split(":")[1] for c, _ in nouv})
        sujet = "Geolandar — " + (", ".join(nom(p) for p in pays[:3]) + ("…" if len(pays) > 3 else "")) + " : alerte élection"
        if envoyer(u["email"], sujet, corps, u["jeton"]):
            noter_envoi(u["user_id"], [c for c, _ in nouv]); n += 1
    print(f"Alertes : {n} e-mail(s) envoyé(s), {sum(len(v) for v in evts.values())} événement(s) du jour")


def newsletter(dests):
    if AUJ.day != 1 and os.environ.get("FORCER_NEWSLETTER") != "1":
        print("Newsletter : pas aujourd'hui (envoyée le 1er du mois)"); return
    debut = AUJ.replace(day=1)
    fin = (debut + datetime.timedelta(days=32)).replace(day=1) - datetime.timedelta(days=1)
    els = lire("elections", f"select=pays,date,type,niveau,libelle&date=gte.{debut}&date=lte.{fin}&order=date") or []
    nat = [e for e in els if e.get("niveau") == "national"]
    reg = [e for e in els if e.get("niveau") != "national"]
    mois = f"{MOIS[AUJ.month - 1]} {AUJ.year}"
    corps = f"<h2 style='margin-top:0'>Les élections de {mois}</h2>"
    if nat:
        corps += "<ul>" + "".join(
            f"<li style='margin:6px 0'><b>{date_fr(e['date'])}</b> — <a href='https://geolandar.fr/pays/{slug(e['pays'])}/'>{html.escape(nom(e['pays']))}</a> : {type_nom(e.get('type'))}</li>"
            for e in nat) + "</ul>"
    else:
        corps += "<p>Aucune élection nationale prévue ce mois-ci.</p>"
    if reg:
        corps += (f"<p>Et <b>{len(reg)} élection(s) régionale(s), locale(s) ou partielle(s)</b>, à retrouver dans l’onglet "
                  f"« Régional » du globe.</p>")
    corps += "<p>Bonne lecture, et au mois prochain !</p>"
    n = 0
    for u in dests:
        if not u.get("newsletter"): continue
        cle = f"nl:{AUJ:%Y-%m}"
        deja = {x["cle"] for x in (lire("alertes_envoyees", f"select=cle&user_id=eq.{u['user_id']}&cle=eq.{cle}") or [])}
        if cle in deja: continue
        if envoyer(u["email"], f"Geolandar — les élections de {mois}", corps, u["jeton"]):
            noter_envoi(u["user_id"], [cle]); n += 1
    print(f"Newsletter : {n} e-mail(s) envoyé(s) ({len(nat)} élection(s) nationale(s), {len(reg)} autre(s))")


if __name__ == "__main__":
    if not URL or not CLE:
        print("SUPABASE_URL / SUPABASE_KEY manquants : rien à faire"); sys.exit(0)
    if lire("preferences", "select=user_id&limit=1") is None:
        print("Tables d'alertes absentes : exécuter geolandar_alertes.sql dans Supabase"); sys.exit(0)
    d = destinataires()
    print(f"{len(d)} destinataire(s) possible(s)" + ("" if BREVO else " — mode essai (pas de clé Brevo)"))
    alertes(d)
    newsletter(d)
