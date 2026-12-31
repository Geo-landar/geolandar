"""
Geolandar — indicateurs économiques détaillés (offre Premium).

Télécharge, pour tous les pays, une série d'indicateurs de la Banque mondiale
(données ouvertes, licence CC BY 4.0) sur les 15 dernières années et les écrit
dans data/economie.json, lu par le site (fiche pays, onglet Économie).

Lancé chaque nuit par main.yml, mais ne refait le téléchargement qu'une fois
par semaine (les séries de la Banque mondiale changent rarement), sauf si
FORCER_ECONOMIE=1.
"""
import datetime
import json
import os
import sys
import time

import requests

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(ICI, "data", "economie.json")
DEBUT = datetime.date.today().year - 15

# code Banque mondiale → (libellé français, libellé anglais, unité, rubrique)
INDICATEURS = {
    "NY.GDP.MKTP.CD":       ("PIB", "GDP", "usd", "Croissance"),
    "NY.GDP.PCAP.CD":       ("PIB par habitant", "GDP per capita", "usd", "Croissance"),
    "NY.GDP.MKTP.KD.ZG":    ("Croissance du PIB", "GDP growth", "%", "Croissance"),
    "FP.CPI.TOTL.ZG":       ("Inflation", "Inflation", "%", "Croissance"),
    "SL.UEM.TOTL.ZS":       ("Chômage", "Unemployment", "%", "Emploi et société"),
    "SI.POV.GINI":          ("Inégalités (indice de Gini)", "Inequality (Gini index)", "pt", "Emploi et société"),
    "SI.POV.DDAY":          ("Pauvreté extrême (moins de 2,15 $ par jour)", "Extreme poverty (under $2.15 a day)", "%", "Emploi et société"),
    "GC.DOD.TOTL.GD.ZS":    ("Dette de l'État", "Central government debt", "% PIB", "Finances publiques"),
    "GC.TAX.TOTL.GD.ZS":    ("Recettes fiscales", "Tax revenue", "% PIB", "Finances publiques"),
    "MS.MIL.XPND.GD.ZS":    ("Dépenses militaires", "Military spending", "% PIB", "Finances publiques"),
    "NE.EXP.GNFS.ZS":       ("Exportations", "Exports", "% PIB", "Commerce et dépendances"),
    "NE.IMP.GNFS.ZS":       ("Importations", "Imports", "% PIB", "Commerce et dépendances"),
    "BN.CAB.XOKA.GD.ZS":    ("Solde courant", "Current account balance", "% PIB", "Commerce et dépendances"),
    "BX.KLT.DINV.WD.GD.ZS": ("Investissements étrangers entrants", "Foreign direct investment, inflows", "% PIB", "Commerce et dépendances"),
    "TX.VAL.FUEL.ZS.UN":    ("Part des hydrocarbures dans les exportations", "Fuel share of merchandise exports", "%", "Commerce et dépendances"),
    "EG.IMP.CONS.ZS":       ("Dépendance énergétique (importations nettes)", "Energy dependence (net imports)", "% conso.", "Commerce et dépendances"),
    "NV.AGR.TOTL.ZS":       ("Agriculture", "Agriculture", "% PIB", "Structure de l'économie"),
    "NV.IND.TOTL.ZS":       ("Industrie", "Industry", "% PIB", "Structure de l'économie"),
    "NV.SRV.TOTL.ZS":       ("Services", "Services", "% PIB", "Structure de l'économie"),
}


def a_jour():
    try:
        maj = json.load(open(SORTIE, encoding="utf-8")).get("maj", "")
        return (datetime.date.today() - datetime.date.fromisoformat(maj)).days < 7
    except Exception:
        return False


def serie(code):
    """Toutes les valeurs d'un indicateur pour tous les pays (une seule requête paginée)."""
    res, page = {}, 1
    while True:
        for essai in range(3):
            try:
                r = requests.get(f"https://api.worldbank.org/v2/country/all/indicator/{code}",
                                 params={"format": "json", "date": f"{DEBUT}:{datetime.date.today().year}",
                                         "per_page": 20000, "page": page}, timeout=90)
                r.raise_for_status()
                meta, lignes = r.json()
                break
            except Exception as e:
                if essai == 2: raise
                time.sleep(5)
        for l in lignes or []:
            iso2 = (l.get("country") or {}).get("id", "")
            v = l.get("value")
            if v is None or len(iso2) != 2 or not iso2.isalpha(): continue
            res.setdefault(iso2.lower(), []).append([int(l["date"]), round(v, 3 if abs(v) < 100 else 0)])
        if page >= (meta or {}).get("pages", 1): break
        page += 1
    for k in res: res[k].sort()
    return res


def main():
    if a_jour() and os.environ.get("FORCER_ECONOMIE") != "1":
        print("Économie : données de moins de 7 jours, rien à faire"); return
    pays, ok = {}, 0
    for code in INDICATEURS:
        try:
            s = serie(code); ok += 1
            for iso, pts in s.items(): pays.setdefault(iso, {})[code] = pts
            print(f"  ✓ {code} : {len(s)} pays")
        except Exception as e:
            print(f"  ✗ {code} : {e}")
    if ok < len(INDICATEURS) // 2:
        print("Économie : trop d'indicateurs en échec, ancien fichier conservé"); sys.exit(0)
    sortie = {"maj": datetime.date.today().isoformat(),
              "source": "Banque mondiale, World Development Indicators (CC BY 4.0)",
              "indicateurs": {c: {"fr": v[0], "en": v[1], "unite": v[2], "rubrique": v[3]} for c, v in INDICATEURS.items()},
              "pays": pays}
    os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
    json.dump(sortie, open(SORTIE, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"Économie : {len(pays)} pays, {ok}/{len(INDICATEURS)} indicateurs, {os.path.getsize(SORTIE) // 1024} Ko")


if __name__ == "__main__":
    main()
