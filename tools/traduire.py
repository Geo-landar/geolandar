# ══════════════════════════════════════════════════════════════════
#  GEOLANDAR — Traduction anglaise automatique — v1.0 (09/12/2026)
#
#  Chaque nuit : relève les textes français du site (fiches pays, enjeux,
#  institutions, descriptions des dirigeants, noms des scrutins…), traduit
#  par DeepL UNIQUEMENT ceux qui ne le sont pas encore, et enregistre le
#  tout dans data/traductions_en.json (français → anglais).
#  Le site charge ce fichier quand le visiteur choisit « EN ».
#  Corriger une traduction : modifier la valeur dans data/corrections_en.json
#  (même format) ; une correction n'est jamais écrasée.
#  Clé : secret GitHub DEEPL_API_KEY (offre gratuite : 500 000 caractères/mois).
# ══════════════════════════════════════════════════════════════════
import html
import json, os, re, sys, time, requests

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(ICI, "data", "traductions_en.json")
CORRECTIONS = os.path.join(ICI, "data", "corrections_en.json")
CLE = os.environ.get("DEEPL_API_KEY", "")
PLAFOND = 400000   # caractères max par passage (crédit DeepL Developer : 1 million au total)
SUPA_URL = "https://tmbupyyugedmtmvzadeq.supabase.co/rest/v1/"
SUPA_KEY = "sb_publishable_9uxew0C7pQiixCyKdoFwLw_7j904MMt"

FRANCAIS = re.compile(r"[éèàùâêîôûçœÉÈÀ]|\b(les|des|une|est|du|dans|pour|avec|sur|par|qui|depuis|élu|pays)\b", re.I)

def textes_du_fichier(chemin):
    """Chaînes de caractères françaises des données du site (entre guillemets), sans code ni images."""
    if not os.path.exists(chemin): return set()
    h = open(chemin, encoding="utf-8").read()
    h = re.sub(r"data:[a-z/+;]+base64,[A-Za-z0-9+/=]+", "", h)
    res = set()
    for m in re.finditer(r'"((?:[^"\\\n]|\\.){12,})"|\'((?:[^\'\\\n]|\\.){12,})\'', h):
        t = (m.group(1) or m.group(2) or "")
        t = t.encode().decode("unicode_escape", errors="ignore") if "\\u" in t else t.replace("\\'", "'").replace('\\"', '"')
        t = t.strip()
        if not FRANCAIS.search(t): continue
        if re.search(r"[{}<>;=]|function|var |\+|\|\||&&|https?://|\.(js|css|png|json)\b|\":|\",|',|:'", t): continue
        if len(t) > 3000: continue
        res.add(t)
    # Textes écrits directement dans le HTML (listes des formules, pied de page…), hors scripts et styles
    corps = re.sub(r"<(script|style)\b.*?</\1>", "", h, flags=re.S | re.I)
    for m in re.finditer(r">([^<>]{3,400})<", corps):
        t = html.unescape(re.sub(r"\s+", " ", m.group(1))).strip()
        if len(t) >= 3 and FRANCAIS.search(t) and not re.search(r"[{}]|https?://", t):
            res.add(t)
    return res

def textes_supabase():
    res = set()
    h = {"apikey": SUPA_KEY, "Authorization": "Bearer " + SUPA_KEY}
    for table, champs in (("dirigeants", ["description", "titre", "designe_titre"]), ("elections", ["libelle"]),
                          ("dirigeants_regionaux", ["titre", "parti"])):
        try:
            rows = requests.get(SUPA_URL + table, headers=h, params={"select": ",".join(champs)}, timeout=60).json()
        except Exception:
            continue
        if not isinstance(rows, list): continue
        for r in rows:
            for c in champs:
                v = (r.get(c) or "").strip()
                if len(v) >= 4 and (FRANCAIS.search(v) or c in ("titre", "designe_titre")): res.add(v)
    return res

URLS = ["https://api-free.deepl.com/v2/translate", "https://api.deepl.com/v2/translate"]
if not CLE.endswith(":fx"): URLS.reverse()

def deepl(textes):
    # Selon l'offre (Free, Developer, Pro), la clé fonctionne sur l'une ou l'autre adresse :
    # on essaie la plus probable, puis l'autre si DeepL répond « clé refusée » (403).
    for i, url in enumerate(URLS):
        r = requests.post(url, headers={"Authorization": f"DeepL-Auth-Key {CLE}"}, timeout=120,
                          json={"text": textes, "source_lang": "FR", "target_lang": "EN-GB", "preserve_formatting": True})
        if r.status_code == 403 and i == 0:
            URLS.reverse(); continue
        if r.status_code == 456:
            raise RuntimeError("crédit de caractères DeepL épuisé")
        r.raise_for_status()
        return [t["text"] for t in r.json()["translations"]]

def main():
    dico = {}
    try: dico = json.load(open(SORTIE, encoding="utf-8"))
    except Exception: pass
    corr = {}
    try: corr = json.load(open(CORRECTIONS, encoding="utf-8"))
    except Exception: pass
    sources = set()
    for f in sys.argv[1:]: sources |= textes_du_fichier(f)
    sources |= textes_supabase()
    # Libellés courts sans marque du français (noms de pays, régimes, fonctions, boutons) :
    # relevés une fois dans le site et gardés dans data/textes_courts.json
    try: sources |= set(json.load(open(os.path.join(os.path.dirname(SORTIE), "textes_courts.json"), encoding="utf-8")))
    except Exception: pass
    # Textes des pages anglaises encore sans traduction (relevés par generate_pages.js --en)
    try: sources |= set(json.load(open(os.path.join(os.path.dirname(SORTIE), "manquants_en.json"), encoding="utf-8")))
    except Exception: pass
    a_faire = sorted(t for t in sources if t not in dico and t not in corr)
    print(f"  {len(sources)} textes français relevés, {len(a_faire)} à traduire")
    if a_faire and not CLE:
        print("  ✗ clé DeepL absente (secret DEEPL_API_KEY) : rien n'est traduit")
    total, lot = 0, []
    def vider():
        nonlocal lot
        if not lot: return
        for fr, en in zip(lot, deepl(lot)): dico[fr] = en
        lot = []; time.sleep(1)
    try:
        for t in (a_faire if CLE else []):
            if total + len(t) > PLAFOND:
                print(f"  ⏸ plafond de la nuit atteint ({PLAFOND} caractères) : la suite demain"); break
            lot.append(t); total += len(t)
            if len(lot) >= 40: vider()
        vider()
    except Exception as e:
        print(f"  ✗ DeepL : {e}")
    dico.update(corr)                               # les corrections manuelles l'emportent
    os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
    json.dump(dict(sorted(dico.items())), open(SORTIE, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"  ✓ {total} caractères traduits cette nuit ; dictionnaire : {len(dico)} textes")

if __name__ == "__main__":
    main()
