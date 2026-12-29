#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════
   GEOLANDAR — Générateur des pages pays (référencement)
   Lit les données directement dans index.html (PAYS, INFO, LEADERS, E, SRC)
   et produit une page HTML statique par pays dans pages/<slug>/index.html,
   une page d'index /pays/ et, avec --sitemap, le sitemap.xml complet.

   Usage :
     node generate_pages.js --only France,Vietnam,Espagne   (pages d'essai)
     node generate_pages.js --all --sitemap                  (tout)
   Ne modifie JAMAIS index.html, CNAME ni les scripts de mise à jour.
   ═══════════════════════════════════════════════════════════════ */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SITE = 'https://geolandar.fr';
// Statistiques de visites (GoatCounter, sans cookies)
const GC = '<script data-goatcounter="https://geolandar.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>';
/* Langue : français par défaut ; --en produit la version anglaise sous /en/ (mêmes adresses, préfixées) */
const EN = process.argv.includes('--en');
const LP = EN ? '/en' : '';                      // préfixe des liens internes
const OUTROOT = EN ? path.join(ROOT, 'en') : ROOT;
const T = (fr, en) => EN ? en : fr;
/* En anglais, pas d'espace avant les deux-points (« Capital: Brasília ») */
if (EN) { const _ecrire = fs.writeFileSync; fs.writeFileSync = (f, d, ...r) => _ecrire(f, /\.html$/.test(f) && typeof d === 'string' ? d.replace(/ : /g, ': ') : d, ...r); }
const OUT = path.join(OUTROOT, 'pays');          // → https://geolandar.fr[/en]/pays/<slug>/
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* ── Extraction d'un littéral JS (tableau/objet) de index.html ── */
function extract(name) {
  let s = html.indexOf('\nvar ' + name + '=');
  if (s < 0) s = html.indexOf('\nvar ' + name + ' =');
  if (s < 0) throw new Error('Données introuvables dans index.html : ' + name);
  const eq = html.indexOf('=', s);
  let open = eq + 1;
  while (html[open] !== '[' && html[open] !== '{') open++;
  const o = html[open], c = o === '[' ? ']' : '}';
  let d = 0, q = null, k;
  for (k = open; k < html.length; k++) {
    const ch = html[k];
    if (q) { if (ch === '\\') k++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { q = ch; continue; }
    if (ch === '/' && html[k + 1] === '*') { k = html.indexOf('*/', k) + 1; continue; }
    if (ch === '/' && html[k + 1] === '/') { k = html.indexOf('\n', k); continue; }
    if (ch === o) d++;
    if (ch === c && --d === 0) break;
  }
  return (0, eval)('(' + html.slice(open, k + 1) + ')');
}
const d3 = require('d3-geo'), topojson = require('topojson-client'), ic = require('i18n-iso-countries');
const TOPO50 = require('world-atlas/countries-50m.json'), TOPO110 = require('world-atlas/countries-110m.json'), LAND110 = require('world-atlas/land-110m.json');
const PAYS = extract('PAYS'), INFO = extract('INFO'), LEADERS = extract('LEADERS');
const E = extract('E'), SRC = extract('SRC'), ISOC = extract('ISO'), FLAG = extract('FLAG_DATA');
if (!PAYS.length || !E.length || !Object.keys(LEADERS).length) throw new Error('Structure de index.html inattendue');

/* ── Utilitaires ── */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const ACCENTS = { 'Suede': 'Suède', 'Norvege': 'Norvège', 'Slovenie': 'Slovénie', 'Macedoine du Nord': 'Macédoine du Nord', 'Montenegro': 'Monténégro',
  'Perou': 'Pérou', 'Senegal': 'Sénégal', 'Azerbaidjan': 'Azerbaïdjan', 'Israel': 'Israël', 'Ouzbekistan': 'Ouzbékistan', 'Turkmenistan': 'Turkménistan',
  'Nepal': 'Népal', 'Yemen': 'Yémen', 'Papouasie-NG': 'Papouasie-Nouvelle-Guinée', 'Nouvelle-Zelande': 'Nouvelle-Zélande', 'Nouvelle-Caledonie': 'Nouvelle-Calédonie',
  'Sao Tome-et-Principe': 'Sao Tomé-et-Principe', 'Saint-Vincent': 'Saint-Vincent-et-les-Grenadines', 'Saint-Kitts': 'Saint-Kitts-et-Nevis',
  'Trinidad & Tobago': 'Trinité-et-Tobago', 'Grece': 'Grèce', 'Bosnie': 'Bosnie-Herzégovine', 'Kirghizistan': 'Kirghizistan', 'Bresil': 'Brésil', 'Thailande': 'Thaïlande', 'Tchequie': 'Tchéquie', 'Armenie': 'Arménie', 'Georgie': 'Géorgie',
  'Benin': 'Bénin', 'Egypte': 'Égypte', 'Equateur': 'Équateur', 'Erythree': 'Érythrée', 'Ethiopie': 'Éthiopie',
  'Emirats arabes': 'Émirats arabes unis', 'Etats-Unis': 'États-Unis', 'Coree du Sud': 'Corée du Sud', 'Coree du Nord': 'Corée du Nord',
  'Cote d\'Ivoire': 'Côte d\'Ivoire', 'Bahrein': 'Bahreïn', 'Koweit': 'Koweït', 'Haiti': 'Haïti', 'Indonesie': 'Indonésie',
  'Jamaique': 'Jamaïque', 'Micronesie': 'Micronésie', 'Mozambique': 'Mozambique', 'Algerie': 'Algérie', 'Guinee': 'Guinée',
  'Guinee equatoriale': 'Guinée équatoriale', 'Guinee-Bissau': 'Guinée-Bissau', 'Rep. dominicaine': 'République dominicaine',
  'Rep. du Congo': 'République du Congo', 'RD Congo': 'RD Congo', 'Centrafrique': 'Centrafrique', 'Mauritanie': 'Mauritanie' };
/* Dictionnaire français → anglais (data/traductions_en.json, rempli chaque nuit par tools/traduire.py) */
let DICO = {};
if (EN) {
  try { DICO = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'traductions_en.json'), 'utf8')); } catch (e) {}
  try { Object.assign(DICO, JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'corrections_en.json'), 'utf8'))); } catch (e) {}
  ic.registerLocale(require('i18n-iso-countries/langs/en.json'));
}
const MANQUANTS = new Set();
const SEP = /( — | · | – | : |, | \/ )/;
function tr(v) {           /* texte des données : traduit en anglais si connu, sinon laissé tel quel (et noté) */
  if (!EN || v == null || v === '') return v;
  const k = String(v).trim(); if (DICO[k]) return DICO[k];
  if (SEP.test(k)) { let vu = false; const o = k.split(SEP).map(x => { const t = DICO[x.trim()]; if (t) { vu = true; return x.replace(x.trim(), t); } return x; }).join(''); if (vu) return o; }
  if (/[a-zà-ÿ]{3}/i.test(k)) MANQUANTS.add(k);
  return v;
}
const nomFR = p => ACCENTS[p] || p;
const nom = p => {
  if (!EN) return nomFR(p);
  const d = DICO[nomFR(p)] || DICO[p]; if (d && d !== nomFR(p)) return d;
  const iso = ISOC[p]; const g = iso && ic.getName(iso.toUpperCase(), 'en', { select: 'official' }); return g || nomFR(p);
};
const REGION = EN ? { EU: 'Europe', AM: 'the Americas', AF: 'Africa', AS: 'Asia', OC: 'Oceania' } : { EU: 'Europe', AM: 'Amériques', AF: 'Afrique', AS: 'Asie', OC: 'Océanie' };
const TYPE = EN ? { p: 'presidential election', l: 'legislative election', s: 'senate election', m: 'local or regional election', r: 'referendum' }
  : { p: 'présidentielle', l: 'législative', s: 'sénatoriale', m: 'municipale ou régionale', r: 'référendum' };
const TYPEF = EN ? { p: 'Presidential election', l: 'Legislative election', s: 'Senate election', m: 'Local or regional elections', r: 'Referendum' }
  : { p: 'Élection présidentielle', l: 'Élections législatives', s: 'Élections sénatoriales', m: 'Élections municipales ou régionales', r: 'Référendum' };
const MOIS = EN ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  : ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const today = new Date(); today.setHours(0, 0, 0, 0);
function fmtDate(d, cert) {
  if (!d || cert === 3) return T('date à confirmer', 'date to be confirmed');
  const [y, m, j] = d.split('-').map(Number);
  if (!m || !j || cert === 2) return m ? MOIS[m - 1] + ' ' + y : String(y);
  return j + (j === 1 && !EN ? 'er ' : ' ') + MOIS[m - 1] + ' ' + y;
}
const isoOk = d => d && /^\d{4}-\d\d-\d\d$/.test(d) && !d.endsWith('-00');
const isPast = e => isoOk(e.d) && new Date(e.d + 'T00:00:00') < today;

/* ── Données à jour depuis Supabase (comme sur le site) ──
   Les pages lisent d'abord les données écrites dans index.html, puis les
   complètent avec Supabase, mis à jour chaque nuit par l'automatisation :
   dirigeants actuels, nouvelles élections, résultats, seconds tours.
   Si Supabase ne répond pas, les pages restent générées avec les données
   du site (aucune erreur). */
const SUPA_URL = 'https://tmbupyyugedmtmvzadeq.supabase.co/rest/v1/';
const SUPA_KEY = 'sb_publishable_9uxew0C7pQiixCyKdoFwLw_7j904MMt';
function supa(table, query) {
  if (process.env.GEOLANDAR_SUPA_DIR) {           /* tests hors ligne */
    try { return JSON.parse(fs.readFileSync(path.join(process.env.GEOLANDAR_SUPA_DIR, table + '.json'), 'utf8')); } catch (e) { return null; }
  }
  try {
    const out = require('child_process').execFileSync('curl', ['-sf', '--max-time', '30',
      SUPA_URL + table + '?' + query, '-H', 'apikey: ' + SUPA_KEY, '-H', 'Authorization: Bearer ' + SUPA_KEY], { encoding: 'utf8' });
    return JSON.parse(out);
  } catch (e) { console.warn('Supabase indisponible (' + table + ') : données du site utilisées'); return null; }
}
const PAYS_SITE = new Set(PAYS.map(c => c.p));
const REGION_DE = {}; PAYS.forEach(c => { REGION_DE[c.p] = c.r; });
E.forEach(e => { if (!e.done) e.avantScrutin = true; });   /* textes rédigés avant le vote */
const dernierMot = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').trim().split(/\s+/).pop();
function memePersonneNoms(a, b) {
  var norm=function(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();};
  var A=norm(a),B=norm(b); if(!A||!B) return false; if(A===B) return true;
  var vide={bin:1,ben:1,ibn:1,al:1,el:1,de:1,da:1,du:1,von:1,van:1,der:1,prince:1,roi:1,sheikh:1,cheikh:1,abdel:1,abdul:1,mohammed:1,muhammad:1,mohamed:1,ahmed:1,ali:1,jean:1,jr:1};
  var ta=A.split(' ').filter(function(t){return t.length>=4&&!vide[t];}), tb=B.split(' ').filter(function(t){return t.length>=4&&!vide[t];});
  if(ta.some(function(t){return tb.indexOf(t)>=0;})) return true;
  var bg=function(s){var r={};for(var i=0;i<s.length-1;i++){r[s.substr(i,2)]=(r[s.substr(i,2)]||0)+1;}return r;};
  var x=bg(A.replace(/ /g,'')),y=bg(B.replace(/ /g,'')),inter=0,na=0,nb=0,k;
  for(k in x){na+=x[k]; if(y[k]) inter+=Math.min(x[k],y[k]);} for(k in y) nb+=y[k];
  return 2*inter/(na+nb)>=0.6;
}
(function majDirigeants() {
  const rows = supa('dirigeants', 'select=pays,nom,titre,parti,description,fiabilite');
  if (!Array.isArray(rows)) return;
  let n = 0;
  rows.forEach(r => {
    if (!r.pays || !r.nom || !PAYS_SITE.has(r.pays)) return;
    const ex = LEADERS[r.pays];
    if (r.fiabilite === 4 && ex) return;                         /* Wikidata hésite : on garde la fiche */
    if (ex && memePersonneNoms(ex.n, r.nom)) return;             /* même personne : fiche rédigée conservée */
    LEADERS[r.pays] = { n: r.nom, t: r.titre || (ex ? ex.t : ''), p: r.parti || '', d: r.description || '' };
    n++;
  });
  console.log('Supabase : ' + n + ' dirigeant(s) mis à jour');
})();
(function majDesignes() {   /* dirigeant désigné, pas encore en fonction (2 mois au plus) */
  const rows = supa('dirigeants', 'select=pays,designe_nom,designe_titre,designe_depuis&designe_nom=not.is.null');
  if (!Array.isArray(rows)) return;
  rows.forEach(r => {
    if (!r.pays || !LEADERS[r.pays] || !r.designe_depuis) return;
    const age = (Date.now() - new Date(r.designe_depuis + 'T00:00:00').getTime()) / 86400000;
    if (age >= 0 && age <= 60) LEADERS[r.pays].designe = r;
  });
})();
const codeType = t => { t = String(t || '').toLowerCase();
  if (['p', 'l', 's', 'r', 'm'].includes(t)) return t;
  if (/présidenti|presidential/.test(t)) return 'p';
  if (/sénat|senat/.test(t)) return 's';
  if (/référendum|referendum/.test(t)) return 'r';
  if (/municipal|local|régional|regional|provincial/.test(t)) return 'm';
  return 'l'; };
const estTypeNational = t => { t = String(t || '').toLowerCase();
  if (['p', 'l', 's', 'r'].includes(t)) return true;
  if (t === 'm') return false;
  return /présidenti|presidential|législative|legislative|générale|sénatoriale|référendum|referendum|parlementaire/.test(t)
    && !/directe|mairie|maire|locale|gouvernor|municipal|communale|régional|regional|provincial|landtag|partielle|by-election|assemblée d|conseil|cantonal|district/.test(t); };
(function majElections() {
  const rows = supa('elections', 'select=*&niveau=eq.national');
  if (!Array.isArray(rows)) return;
  let ajout = 0, res = 0;
  rows.forEach(r => {
    if (!r.pays || !r.date || !PAYS_SITE.has(r.pays)) return;
    let e = E.find(x => x.p === r.pays && x.d === r.date);
    if (!e && (!estTypeNational(r.type) || rows.some(x => x.pays === r.pays && x.date_tour2 === r.date))) return;
    if (!e) {
      if (!/^\d{4}-\d\d-\d\d$/.test(r.date) || +r.date.slice(0, 4) < today.getFullYear() - 1) return;
      e = { id: 'sb' + r.id, p: r.pays, r: REGION_DE[r.pays], t: codeType(r.type), d: r.date,
            cert: [1, 2, 3].includes(r.cert) ? r.cert : 2, done: false };
      E.push(e); ajout++;
    }
    if (r.date_tour2) e.d2 = r.date_tour2;
    const t2futur = e.d2 && isoOk(e.d2) && new Date(e.d2 + 'T00:00:00') >= today;
    if (r.winner && r.winner !== 'undefined' && !t2futur) {
      e.done = true; e.result = { winner: r.winner, party: r.party || '' }; res++;
    }
  });
  console.log('Supabase : ' + ajout + ' élection(s) ajoutée(s), ' + res + ' résultat(s)');
})();
/* Élection anticipée : la date exacte remplace l'échéance approximative du même type */
(function remplacerAnticipees() {
  for (let i = E.length - 1; i >= 0; i--) {
    const e = E[i]; if (e.done || e.cert === 1) continue;
    const cle = String(e.d || '').replace(/-00/g, '-28');
    const x = E.find(z => z !== e && z.p === e.p && z.t === e.t && z.cert === 1 && z.d &&
      ((new Date(cle + 'T00:00:00') - new Date(z.d + 'T00:00:00')) / 86400000) > 0 &&
      ((new Date(cle + 'T00:00:00') - new Date(z.d + 'T00:00:00')) / 86400000) <= 420);
    if (x) { if (!x.ctx && e.ctx) x.ctx = e.ctx; if (!(x.enjeux && x.enjeux.length) && e.enjeux) x.enjeux = e.enjeux; E.splice(i, 1); }
  }
})();
/* Doublons : une échéance « date à confirmer » qui double une autre élection du même type
   (moins de 3 ans d'écart, déjà datée ou plus tardive) est retirée des pages publiques. */
(function retirerDoublons() {
  const an = e => +(String(e.d || '').slice(0, 4)) || 0;
  const flou = e => !e.done && e.cert === 3;
  const retires = [];
  for (let i = E.length - 1; i >= 0; i--) {
    const e = E[i]; if (!flou(e) || !an(e)) continue;
    const x = E.find(z => z !== e && z.p === e.p && z.t === e.t && an(z) && Math.abs(an(z) - an(e)) <= 2 && (!flou(z) || an(z) > an(e)));
    if (x) { retires.push(e.p + ' ' + e.t + ' ' + an(e)); E.splice(i, 1); }
  }
  if (retires.length) console.log('Doublons retirés (' + retires.length + ') : ' + retires.join(', '));
})();
/* Élection « en cours » : 1er tour passé, 2nd tour à venir */
const enCours = e => e.d2 && isoOk(e.d2) && isPast(e) && new Date(e.d2 + 'T00:00:00') >= today;
/* ── Une page par élection : /elections/<pays>-<type>-<année>/ ── */
const TSLUG = { p: 'presidentielle', l: 'legislatives', s: 'senatoriales', m: 'locales', r: 'referendum' };
const TNOM = EN ? { p: 'Presidential election', l: 'Legislative election', s: 'Senate election', m: 'Local elections', r: 'Referendum' }
  : { p: 'Élection présidentielle', l: 'Élections législatives', s: 'Élections sénatoriales', m: 'Élections locales', r: 'Référendum' };
const anneeE = e => (/^\d{4}/.test(e.d || '') ? e.d.slice(0, 4) : '');
function eslug(e) {
  const y = anneeE(e); if (!y) return '';
  let s = `${slug(e.p)}-${TSLUG[e.t] || 'election'}-${y}`;
  const memes = E.filter(x => x.p === e.p && x.t === e.t && anneeE(x) === y);
  if (memes.length > 1) s += '-' + (e.d || '').slice(5, 7);
  return s;
}
/* « en France », « au Brésil », « aux États-Unis », « à Cuba » */
const AU = new Set(['bresil','japon','canada','mexique','chili','perou','venezuela','paraguay','guatemala','honduras','el-salvador','costa-rica','panama','nigeria','kenya','ghana','maroc','cameroun','senegal','mali','burkina-faso','niger','rwanda','mozambique','zimbabwe','botswana','tchad','soudan','soudan-du-sud','benin','burundi','cap-vert','gabon','liberia','malawi','lesotho','togo','danemark','portugal','luxembourg','montenegro','royaume-uni','kazakhstan','pakistan','bangladesh','vietnam','nepal','sri-lanka','liban','yemen','qatar','koweit','myanmar','cambodge','laos','bhoutan','brunei','kirghizstan','tadjikistan','turkmenistan','guyana','suriname','nicaragua','timor-oriental','vanuatu','tuvalu','belarus','somaliland','zambie-x','vatican','kosovo','salvador']);
const AUX = new Set(['etats-unis','pays-bas','emirats-arabes','philippines','comores','bahamas','fidji','maldives','seychelles','iles-salomon','iles-marshall','kiribati','tonga','samoa','palau']);
const A = { 'cuba': 'à Cuba', 'malte': 'à Malte', 'chypre': 'à Chypre', 'singapour': 'à Singapour', 'madagascar': 'à Madagascar', 'maurice': 'à Maurice', 'haiti': 'en Haïti', 'taiwan': 'à Taïwan', 'bahrein': 'à Bahreïn', 'oman': 'à Oman', 'sao-tome-et-principe': 'à Sao Tomé-et-Principe', 'saint-kitts': 'à Saint-Kitts-et-Nevis', 'sainte-lucie': 'à Sainte-Lucie', 'saint-vincent': 'à Saint-Vincent', 'antigua-et-barbuda': 'à Antigua-et-Barbuda', 'barbade': 'à la Barbade', 'grenade': 'à la Grenade', 'dominique': 'à la Dominique', 'jamaique': 'en Jamaïque', 'nauru': 'à Nauru', 'monaco': 'à Monaco', 'djibouti': 'à Djibouti', 'israel': 'en Israël', 'rep-dominicaine': 'en République dominicaine', 'rep-du-congo': 'en République du Congo', 'rd-congo': 'en République démocratique du Congo', 'papouasie-ng': 'en Papouasie-Nouvelle-Guinée', 'trinidad-tobago': 'à Trinité-et-Tobago', 'saint-marin': 'à Saint-Marin', 'liechtenstein': 'au Liechtenstein', 'bosnie': 'en Bosnie-Herzégovine' };
const THE = new Set(['us', 'nl', 'ph', 'ae', 'bs', 'mv', 'km', 'sb', 'mh', 'sc', 'cf', 'do', 'cd', 'cg', 'gb', 'gm', 'va']);
function enPays(p) {
  if (EN) return 'in ' + (THE.has(ISOC[p]) ? 'the ' : '') + nom(p);
  const s = slug(p), n = nom(p); return A[s] || (AU.has(s) ? 'au ' + n : AUX.has(s) ? 'aux ' + n : 'en ' + n);
}
const ePage = e => { const y = +anneeE(e); return !!y && y >= today.getFullYear() - 2 && y <= today.getFullYear() + 3; };
const eLien = e => ePage(e) ? `${LP}/elections/${eslug(e)}/` : '';
const IND = EN ? [['pib', 'GDP'], ['cho', 'Unemployment'], ['edu', 'Education'], ['san', 'Health'], ['dem', 'Democracy'], ['cor', 'Anti-corruption']]
  : [['pib', 'PIB'], ['cho', 'Chômage'], ['edu', 'Éducation'], ['san', 'Santé'], ['dem', 'Démocratie'], ['cor', 'Anti-corruption']];
/* Liens « autre langue » (hreflang) : chaque page française a sa version anglaise sous /en/ */
const hreflang = url => { const fr = url.replace(SITE + '/en/', SITE + '/'), en = fr.replace(SITE + '/', SITE + '/en/');
  return `<link rel="alternate" hreflang="fr" href="${fr}"><link rel="alternate" hreflang="en" href="${en}"><link rel="alternate" hreflang="x-default" href="${fr}">`; };
const ACCUEIL = EN ? '/?lang=en' : '/';
const autreLangue = url => EN ? `<a href="${url.replace(SITE + '/en/', SITE + '/')}" hreflang="fr" lang="fr">🇫🇷 Français</a>` : `<a href="${url.replace(SITE + '/', SITE + '/en/')}" hreflang="en" lang="en">🇬🇧 English</a>`;
const entete = url => `<header><a class="brand" href="${LP}/"><img src="/favicon.png" alt="" width="28" height="28"> Geolandar</a><nav><a href="${ACCUEIL}">${T('Carte et calendrier', 'Map and calendar')}</a><a href="${LP}/elections/">${T('Élections par continent', 'Elections by continent')}</a><a href="${LP}/pays/">${T('Tous les pays', 'All countries')}</a>${autreLangue(url)}</nav></header>`;
const col = s => s >= 75 ? '#10b981' : s >= 50 ? '#eab308' : s >= 30 ? '#f97316' : '#ef4444';

/* ── Sélection des pays à générer ── */
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',').map(s => s.trim()) : null;
let list = [...new Set(PAYS.map(c => c.p))];
if (only) {
  const miss = only.filter(n => !list.includes(n));
  if (miss.length) throw new Error('Pays inconnu(s) : ' + miss.join(', '));
  list = only;
} else if (!args.includes('--all')) { throw new Error('Précisez --all ou --only Pays1,Pays2'); }
const wanted = new Set(list);


/* ── Drapeaux : écrits en fichiers /flags/xx.png à partir de FLAG_DATA du site ── */
const FLAGDIR = path.join(ROOT, 'flags');
function writeFlags() {
  fs.mkdirSync(FLAGDIR, { recursive: true });
  for (const [k, b64] of Object.entries(FLAG)) fs.writeFileSync(path.join(FLAGDIR, k + '.png'), Buffer.from(b64, 'base64'));
}
const flagImg = (p, w) => ISOC[p] && FLAG[ISOC[p]] ? `<img class="flag" src="/flags/${ISOC[p]}.png" alt="${T('Drapeau', 'Flag')} : ${esc(nom(p))}" width="${w}" height="${Math.round(w * 0.74)}">` : '';

/* ── Carte : globe centré sur le pays + gros plan du pays (SVG statique) ── */
const F50 = new Map(topojson.feature(TOPO50, TOPO50.objects.countries).features.map(f => [String(f.id), f]));
const F110 = topojson.feature(TOPO110, TOPO110.objects.countries).features;
const LAND = topojson.feature(LAND110, LAND110.objects.land);
function mainPart(f) {
  if (f.geometry.type !== 'MultiPolygon') return { center: d3.geoCentroid(f), shown: f };
  const polys = f.geometry.coordinates.map(c => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: c } }));
  polys.sort((a, b) => d3.geoArea(b) - d3.geoArea(a));
  const center = d3.geoCentroid(polys[0]);
  const keep = polys.filter(x => d3.geoDistance(d3.geoCentroid(x), center) < 0.5);
  return { center, shown: { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: keep.map(k => k.geometry.coordinates) } } };
}
const REGCOL = ['#5b5fc7', '#4a7cc7', '#b5546b', '#4f6fd0', '#a8566b', '#6a55c9'];
const TRACKED = new Set(PAYS.map(c => ISOC[c.p]).filter(Boolean).map(i => String(ic.alpha2ToNumeric(i.toUpperCase()))));
const MEDIUM_REGIONS = false;
let REGD = null;
const regPos = pos => {
  const mix = (a, b, k) => { const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = h(a), B = h(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',') + ')'; };
  if (pos === null || pos === undefined) return null;
  if (pos === 0) return '#c4b5fd';
  return pos < 0 ? mix('#f9a8d4', '#dc2626', Math.min(1, -pos / 10)) : mix('#60a5fa', '#7c3aed', Math.min(1, pos / 10));
};
const NEUTRE = ['#64748b', '#475569', '#71809a', '#5b6b85', '#8a97ab', '#3f4c61', '#93a1b8', '#57667e'];
/* Régions « façon globe » : mêmes données et mêmes couleurs que le globe (data/regions.json, copie des données du site) */
function regionsDev(p, shown) {
  if (REGD === null) { try { REGD = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'regions.json'), 'utf8')); } catch (e) { REGD = {}; } }
  const geo = REGD.geo && REGD.geo[p], src = REGD.source && REGD.source[p]; if (!geo || !src) return null;
  const liste = (REGD.leaders && REGD.leaders[p] && REGD.leaders[p].liste) || {};
  const [[x0, y0], [x1, y1]] = d3.geoBounds(shown), m = 2, out = [];
  geo.features.forEach((g, i) => {
    const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
    const keep = polys.filter(c => { const [cx, cy] = d3.geoCentroid({ type: 'Polygon', coordinates: c }); return cx > x0 - m && cx < x1 + m && cy > y0 - m && cy < y1 + m; });
    if (!keep.length) return;
    const nom = g.properties[src.nameProp];
    out.push({ f: { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: keep } }, fill: regPos(liste[nom] && liste[nom].pos) || NEUTRE[i % NEUTRE.length] });
  });
  return out.length ? out : null;
}
let ADMIN = null;
function regionsOf(iso, shown) {
  if (ADMIN === null) { try { ADMIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'admin1.json'), 'utf8')); } catch (e) { ADMIN = {}; } }
  const t = ADMIN[iso]; if (!t) return null;
  const [[x0, y0], [x1, y1]] = d3.geoBounds(shown), m = 2;
  const out = [];
  for (const g of topojson.feature(t, t.objects.r).features) {
    const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
    const keep = polys.filter(c => { const [cx, cy] = d3.geoCentroid({ type: 'Polygon', coordinates: c }); return cx > x0 - m && cx < x1 + m && cy > y0 - m && cy < y1 + m; });
    if (keep.length) out.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: keep } });
  }
  return out.length ? out : null;
}
function mapSvg(p) {
  const iso = ISOC[p]; if (!iso) return null;
  const num = ic.alpha2ToNumeric(iso.toUpperCase()); const f = num && F50.get(String(num)); if (!f) return null;
  const { center, shown } = mainPart(f);
  /* Régions (offre Medium, pas encore disponible) : désactivées. Passer MEDIUM_REGIONS à true quand l'offre sera prête. */
  const rd = MEDIUM_REGIONS ? regionsDev(p, shown) : null;
  const regs = MEDIUM_REGIONS ? (rd || (regionsOf(iso, shown) || []).map((f, i) => ({ f, fill: NEUTRE[i % NEUTRE.length] }))) : [];
  if (!regs.length) regs.length = 0;
  const pth = pr => { const g = d3.geoPath(pr); g.digits(1); return g; };
  const W = 760, H = 560;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Carte de ${esc(nom(p))}${regs.length ? ' et de ses régions' : ''}">`;
  s += `<rect width="${W}" height="${H}" rx="14" fill="#0a0e1a"/>`;
  /* le pays, en grand, avec son découpage régional */
  const zbox = [8, 8, W - 8, H - 8];
  let zp = d3.geoMercator().fitExtent([[zbox[0] + 40, zbox[1] + 30], [zbox[2] - 40, zbox[3] - 30]], shown);
  if (zp.scale() > 2400) zp = d3.geoMercator().center(center).scale(2400).translate([W / 2, H / 2]);
  const zg = pth(zp);
  s += `<clipPath id="z"><rect x="${zbox[0]}" y="${zbox[1]}" width="${zbox[2] - zbox[0]}" height="${zbox[3] - zbox[1]}" rx="12"/></clipPath><g clip-path="url(#z)">`;
  s += `<path d="${F110.filter(x => { const b = zg.bounds(x); return b[1][0] > zbox[0] && b[0][0] < zbox[2] && b[1][1] > zbox[1] && b[0][1] < zbox[3] && b[1][0] - b[0][0] < 4000; }).map(x => zg(x) || '').join('')}" fill="#1e3a5f" stroke="#2f5d8f" stroke-width=".6"/>`;
  s += `<path d="${F110.filter(x => TRACKED.has(String(x.id)) && String(x.id) !== String(num)).filter(x => { const b = zg.bounds(x); return b[1][0] > zbox[0] && b[0][0] < zbox[2] && b[1][1] > zbox[1] && b[0][1] < zbox[3] && b[1][0] - b[0][0] < 4000; }).map(x => zg(x) || '').join('')}" fill="#10b981" stroke="#0a0e1a" stroke-width=".6"/>`;
  if (regs.length) s += `<g fill-opacity=".8" stroke="#fff" stroke-opacity=".85" stroke-width="1" stroke-linejoin="round">${regs.map(r => `<path fill="${r.fill}" d="${zg(r.f) || ''}"/>`).join('')}</g>`;
  else s += `<path d="${zg(shown)}" fill="#f97316" fill-opacity=".85" stroke="#fff" stroke-opacity=".85" stroke-width="1.1" stroke-linejoin="round"/>`;
  s += `</g>`;
  return s + `</svg>`;
}

/* ── Élections à venir (3 ans) par continent ── */
const CSLUG = { EU: 'europe', AM: 'ameriques', AF: 'afrique', AS: 'asie', OC: 'oceanie' };
const horizon = new Date(today); horizon.setFullYear(horizon.getFullYear() + 3);
function upcoming(r) {
  return E.filter(e => e.r === r && !e.done && (!isPast(e) || enCours(e)) && (!isoOk(e.d) || new Date(e.d + 'T00:00:00') <= horizon))
    .sort((a, b) => (a.d || '9999').localeCompare(b.d || '9999'));
}
const firstSentence = s => { const m = (s || '').match(/^.{20,160}?[.!?](\s|$)/); return m ? m[0].trim() : (s || '').slice(0, 150); };
function electionRow(e) {
  const linked = wanted.has(e.p);
  const nm = linked ? `<a href="${LP}/pays/${slug(e.p)}/">${esc(nom(e.p))}</a>` : esc(nom(e.p));
  return `<div class="card erow"><div class="ehead"><span class="who">${flagImg(e.p, 24)} <strong>${nm}</strong></span><span class="edate">${esc(fmtDate(e.d, e.cert))}</span></div><div><span class="badge">${esc(TYPEF[e.t] || T('Scrutin', 'Election'))}</span></div>${e.ctx ? `<p>${esc(firstSentence(tr(e.ctx)))}</p>` : ''}${eLien(e) ? `<p><a href="${eLien(e)}">${T('Date, enjeux et résultat →', 'Date, stakes and result →')}</a></p>` : ''}</div>`;
}

/* ── Questions fréquentes : texte visible + FAQPage (schema.org) ── */
function faqHtml(qr) {
  return `<section class="faq"><h2>${T('Questions fréquentes', 'Frequently asked questions')}</h2>` + qr.map(([q, r]) => `<details open><summary><strong>${esc(q)}</strong></summary><p>${esc(r)}</p></details>`).join('') + `</section>`;
}
function faqLd(qr) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qr.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) };
}
/* ── Génération d'une page ── */
function page(c, hasMap) {
  const p = c.p, n = nom(p), L = LEADERS[p], I = INFO[p] || {}, region = REGION[c.r] || '';
  const els = E.filter(e => e.p === p).sort((a, b) => (a.d || '').localeCompare(b.d || ''));
  const next = els.filter(e => !e.done && (!isPast(e) || enCours(e)));
  const passed = els.filter(e => (e.done || isPast(e)) && !enCours(e));
  const nextYear = next.length ? (next[0].d || '').slice(0, 4) : '';
  const first = next[0];

  const Lt = L ? tr(L.t) : '';
  const title = (first
    ? `${n}${T(' : ', ': ')}${TYPE[first.t] ? TYPE[first.t][0].toUpperCase() + TYPE[first.t].slice(1) : T('élection', 'election')} ${nextYear}, ${T('dirigeant et indicateurs', 'leader and key indicators')} | Geolandar`
    : `${n}${T(' : dirigeant, régime politique et indicateurs', ': leader, political system and key indicators')} | Geolandar`);
  const descParts = [];
  if (L) descParts.push(`${L.n}, ${EN ? Lt : Lt.charAt(0).toLowerCase() + Lt.slice(1)}`);
  if (first) descParts.push(`${T('prochaine élection : ', 'next election: ')}${TYPE[first.t] || T('scrutin', 'election')} ${fmtDate(first.d, first.cert)}`);
  descParts.push(T('indicateurs économiques, santé, éducation et démocratie', 'economy, health, education and democracy indicators'));
  let desc = `${n}${T(' : ', ': ')}` + descParts.join(T(' ; ', '; ')) + '.';
  if (desc.length > 158) desc = desc.slice(0, 155).replace(/[ ,;:]+\S*$/, '') + '…';

  const regime = tr((c.s || '').replace(/^Rép\./, 'République').replace(/Monarchie const\./, 'Monarchie constitutionnelle'));

  let body = '';
  /* Présentation */
  body += `<section><h2>${T('Présentation', 'Overview')}</h2><p>${esc(n)}${region ? ' — ' + esc(region) : ''}. ${T('Régime', 'Political system')} : <strong>${esc(regime || T('non précisé', 'not specified'))}</strong>${c.pop ? ` · Population : <strong>${esc(c.pop)}</strong>` : ''}${I.capital ? ` · ${T('Capitale', 'Capital')} : <strong>${esc(tr(I.capital))}</strong>` : ''}.</p>`;
  const rows = [[T('Capitale', 'Capital'), tr(I.capital)], [T('Langue(s)', 'Language(s)'), tr(I.langue)], [T('Monnaie', 'Currency'), tr(I.monnaie)], [T('Superficie', 'Area'), I.superficie]].filter(r => r[1]);
  if (rows.length) body += '<dl class="info">' + rows.map(r => `<div><dt>${r[0]}</dt><dd>${esc(r[1])}</dd></div>`).join('') + '</dl>';
  body += '</section>';
  /* Dirigeant */
  if (L) body += `<section><h2>${esc(n)} — ${T('dirigeant actuel', 'current leader')}</h2><div class="card"><div class="lname">${esc(L.n)}</div><div class="ltitle">${esc(Lt)}${L.p ? ' · ' + esc(tr(L.p)) : ''}</div>${L.d ? `<p>${esc(tr(L.d))}</p>` : ''}${L.designe ? (EN
    ? `<p><strong>🕓 ${esc(L.designe.designe_nom)}</strong> has been designated ${esc(tr(L.designe.designe_titre || 'chef du gouvernement'))}: government formation under way. The current leader remains in office as caretaker.</p>`
    : `<p><strong>🕓 ${esc(L.designe.designe_nom)}</strong> a été désigné(e) ${esc((L.designe.designe_titre || 'chef du gouvernement').toLowerCase())} : formation du gouvernement en cours. Le dirigeant actuel reste en fonction pour les affaires courantes.</p>`) : ''}</div></section>`;
  /* Élections à venir */
  if (next.length) {
    body += `<section><h2>${esc(n)} — ${T('prochaines élections', 'upcoming elections')}</h2>`;
    next.forEach(e => {
      body += `<div class="card"><div class="ehead"><span class="badge">${esc(TYPEF[e.t] || T('Scrutin', 'Election'))}</span><span class="edate">${esc(e.d2 ? T('1er tour : ', '1st round: ') + fmtDate(e.d, e.cert) + T(' · 2nd tour : ', ' · 2nd round: ') + fmtDate(e.d2, 1) : fmtDate(e.d, e.cert))}</span></div>`;
      if (enCours(e)) body += T(`<p><strong>Élection en cours :</strong> le 1er tour a eu lieu, le résultat définitif sera connu après le second tour.</p>`, `<p><strong>Election under way:</strong> the first round has taken place; the final result will be known after the second round.</p>`);
      if (e.ctx) body += `<p>${esc(tr(e.ctx))}</p>`;
      if (e.enjeux && e.enjeux.length) body += '<ul class="enj">' + e.enjeux.map(x => `<li><strong>${esc(tr(x.t))}</strong> — ${esc(tr(x.d))}</li>`).join('') + '</ul>';
      if (eLien(e)) body += `<p><a href="${eLien(e)}">${T('Tout sur ce scrutin →', 'All about this election →')}</a></p>`;
      body += '</div>';
    });
    body += '</section>';
  }
  if (passed.length) {
    body += `<section><h2>${esc(n)} — ${T('dernières élections', 'recent elections')}</h2>`;
    passed.slice(-2).reverse().forEach(e => {
      body += `<div class="card"><div class="ehead"><span class="badge">${esc(TYPEF[e.t] || T('Scrutin', 'Election'))}</span><span class="edate">${esc(fmtDate(e.d, e.cert))}</span></div>`;
      if (!e.done) body += T(`<div class="lock"><span aria-hidden="true">🔒</span> <strong>Résultats disponibles très prochainement</strong><br><span>Le scrutin a eu lieu : les résultats seront publiés dès leur validation.</span></div>`, `<div class="lock"><span aria-hidden="true">🔒</span> <strong>Results coming very soon</strong><br><span>The vote has taken place: results will be published once validated.</span></div>`);
      if (e.done && e.result && e.result.winner) body += `<p class="lname">${T('Vainqueur', 'Winner')} : ${esc(tr(e.result.winner))}${e.result.party ? ' <span class="ltitle">(' + esc(tr(e.result.party)) + ')</span>' : ''}</p>`;
      if (e.done && e.ctx && !e.avantScrutin) body += `<p>${esc(tr(e.ctx))}</p>`;
      if (e.done && !e.avantScrutin && e.fiabilite && e.fiabilite.txt) body += `<p class="fiab"><strong>${T('Fiabilité du scrutin', 'Election integrity')} :</strong> ${esc(tr(e.fiabilite.txt))}${e.fiabilite.src ? ' <em>(sources : ' + esc(e.fiabilite.src) + ')</em>' : ''}</p>`;
      if (eLien(e)) body += `<p><a href="${eLien(e)}">${T('Tout sur ce scrutin →', 'All about this election →')}</a></p>`;
      body += '</div>';
    });
    body += '</section>';
  }
  if (!els.length) body += EN
    ? `<section><h2>Elections ${esc(enPays(p))}</h2><p>The electoral calendar of ${esc(n)} is tracked continuously: as soon as a national election is announced, it appears on this page. Local and municipal elections take place regularly in most countries.</p><div class="lock"><span aria-hidden="true">🔒</span> <strong>Local and municipal elections: ${esc(n)}</strong><br><span>Coming soon.</span></div></section>`
    : `<section><h2>Élections en ${esc(n)}</h2><p>Le calendrier électoral de ${esc(n)} est suivi en continu : dès qu’un scrutin national est annoncé, il apparaît sur cette page. Des élections locales et municipales ont lieu régulièrement dans la plupart des pays.</p><div class="lock"><span aria-hidden="true">🔒</span> <strong>Élections locales et municipales : ${esc(n)}</strong><br><span>Disponible prochainement.</span></div></section>`;
  /* Indicateurs */
  if (c.i) body += `<section><h2>${esc(n)} — ${T('indicateurs clés', 'key indicators')}</h2><div class="grid">` + IND.map(([k, lab]) => {
    const v = c.i[k]; return v ? `<div class="ind"><div class="il">${lab}</div><div class="iv" style="color:${col(v.s)}">${esc(v.v)}</div></div>` : '';
  }).join('') + '</div></section>';
  /* Sources */
  if (SRC[p]) body += `<section><h2>${T('Source officielle', 'Official source')}</h2><p><a href="${esc(SRC[p].url)}" rel="noopener" target="_blank">${esc(SRC[p].n)}</a></p></section>`;
  /* Carte : pays sur le globe + retour vers le globe interactif */
  if (hasMap) body += `<section><h2>${esc(n)} ${T('sur la carte', 'on the map')}</h2><figure class="map"><a class="pill" href="${ACCUEIL}">← ${T('Retour', 'Back')}</a><img src="/pays/${slug(p)}/carte.svg" alt="${T('Carte', 'Map')} : ${esc(n)}${region ? ' (' + esc(region) + ')' : ''}" width="760" height="560" loading="lazy"><figcaption>${esc(n)}${region ? ' · ' + T('Région', 'Region') + ' : ' + esc(region) : ''}</figcaption></figure><p><a class="back" href="${ACCUEIL}">← ${T('Retour au globe interactif', 'Back to the interactive globe')}</a></p></section>`;
  /* Autres élections sur le continent */
  const autres = upcoming(c.r).filter(e => e.p !== p).slice(0, 6);
  if (autres.length) body += `<section><h2>${T('Autres élections', 'Other elections')} : ${esc(region)}</h2>` + autres.map(electionRow).join('') + `<p><a class="btn2" href="${LP}/elections/${CSLUG[c.r]}/">${T(`Toutes les élections en ${esc(region)} d’ici 3 ans →`, `All elections in ${esc(region)} over the next 3 years →`)}</a></p></section>`;

  const qrP = [];
  const lieuP = enPays(p);
  if (L) qrP.push(EN ? [`Who is in power ${lieuP}?`, `${L.n} (${Lt}${L.p ? ', ' + tr(L.p) : ''}). This page is checked every night against several sources.`]
    : [`Qui est au pouvoir ${lieuP} ?`, `${L.n} (${L.t}${L.p ? ', ' + L.p : ''}). La fiche est vérifiée chaque nuit à partir de plusieurs sources.`]);
  if (first) qrP.push(EN ? [`What is the next election ${lieuP}?`, `${TNOM[first.t] || 'Election'}: ${fmtDate(first.d, first.cert)}${first.cert && first.cert !== 1 ? ' (provisional date, confirmed as soon as it is officially announced)' : ''}.`]
    : [`Quelle est la prochaine élection ${lieuP} ?`, `${TNOM[first.t] || 'Scrutin'} : ${fmtDate(first.d, first.cert)}${first.cert && first.cert !== 1 ? ' (date indicative, précisée dès son annonce officielle)' : ''}.`]);
  else qrP.push(EN ? [`When are the next elections ${lieuP}?`, `No national election has been announced for the next three years. The Geolandar calendar is updated every night.`]
    : [`Quand ont lieu les prochaines élections ${lieuP} ?`, `Aucun scrutin national n’est annoncé pour les trois prochaines années. Le calendrier de Geolandar est mis à jour chaque nuit.`]);
  const regimeP = regime;
  if (regimeP) qrP.push(EN ? [`What is the political system ${lieuP}?`, `${regimeP}${I.capital ? ', with ' + tr(I.capital) + ' as its capital' : ''}${c.pop ? ' (population: ' + c.pop + ')' : ''}.`]
    : [`Quel est le régime politique ${lieuP} ?`, `${regimeP}${I.capital ? ', avec pour capitale ' + I.capital : ''}${c.pop ? ' (population : ' + c.pop + ')' : ''}.`]);
  if (passed.length) { const lp = passed[passed.length - 1]; qrP.push(EN ? [`What was the last election ${lieuP}?`, `${TNOM[lp.t] || 'Election'} of ${fmtDate(lp.d, lp.cert)}${lp.done && lp.result && lp.result.winner ? ', won by ' + tr(lp.result.winner) + (lp.result.party ? ' (' + tr(lp.result.party) + ')' : '') : ''}.`]
    : [`Quelle a été la dernière élection ${lieuP} ?`, `${TNOM[lp.t] || 'Scrutin'} du ${fmtDate(lp.d, lp.cert)}${lp.done && lp.result && lp.result.winner ? ', remportée par ' + lp.result.winner + (lp.result.party ? ' (' + lp.result.party + ')' : '') : ''}.`]); }
  body += faqHtml(qrP);
  const url = `${SITE}${LP}/pays/${slug(p)}/`;
  const ld = [faqLd(qrP), { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Geolandar', item: SITE + LP + '/' },
    { '@type': 'ListItem', position: 2, name: T('Pays', 'Countries'), item: SITE + LP + '/pays/' },
    { '@type': 'ListItem', position: 3, name: n, item: url }] }];
  return `<!DOCTYPE html>
<html lang="${T('fr', 'en')}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
${hreflang(url)}
<link rel="icon" type="image/png" href="/favicon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Geolandar">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}/og-image.png">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${CSS}</style>
${GC}
</head>
<body>
${entete(url)}
<main>
<nav class="crumb" aria-label="${T('Fil d’Ariane', 'Breadcrumb')}"><a href="${LP}/">Geolandar</a> › <a href="${LP}/pays/">${T('Pays', 'Countries')}</a> › ${esc(n)}</nav>
<h1>${flagImg(p, 44)} ${esc(n)}${T(' : ', ': ')}${first ? T('élections, ', 'elections, ') : ''}${T('dirigeant et indicateurs', 'leader and key indicators')}</h1>
${body}
<section class="cta"><h2>${T(`Explorer ${esc(n)} sur la carte interactive`, `Explore ${esc(n)} on the interactive map`)}</h2><p>${T('Globe, calendrier mondial des élections, résultats et fiabilité des scrutins dans 196 pays.', 'Globe, world election calendar, results and election integrity in 196 countries.')}</p><a class="btn" href="${ACCUEIL}">${T('Ouvrir Geolandar', 'Open Geolandar')}</a></section>
</main>
<footer>${T('Geolandar — Dans un monde de plus en plus complexe et interconnecté, comprendre ailleurs est essentiel.', 'Geolandar — In an increasingly complex and interconnected world, understanding elsewhere is essential.')} · <a href="${LP}/">geolandar.fr</a></footer>
</body>
</html>
`;
}

const CSS = `:root{--bg:#0a0e1a;--cd:#121828;--bd:#232c45;--tx:#eceff6;--mu:#8e98b3;--a:#f97316;--a1:#3b82f6}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:var(--a1)}header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:1.15rem;color:var(--a);text-decoration:none}
header nav a{margin-left:16px;color:var(--tx);text-decoration:none;font-size:.92rem}main{max-width:860px;margin:0 auto;padding:20px 16px 48px}
.crumb{font-size:.85rem;color:var(--mu);margin-bottom:8px}.crumb a{color:var(--mu)}
h1{font-size:1.9rem;line-height:1.2;margin:.2em 0 .6em}h2{font-size:1.2rem;margin:1.8em 0 .6em;color:var(--a)}
.card{background:var(--cd);border:1px solid var(--bd);border-radius:12px;padding:14px 16px;margin-bottom:12px}.card p{margin:.5em 0}
.lname{font-size:1.25rem;font-weight:700}.ltitle{color:var(--mu);font-size:.95rem}
.ehead{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap}.badge{background:#1e2a47;color:var(--a1);border-radius:999px;padding:2px 10px;font-size:.8rem;font-weight:600}.edate{color:var(--mu);font-size:.9rem}
.enj{padding-left:18px;margin:.4em 0}.enj li{margin:.4em 0}.fiab{color:var(--mu);font-size:.92rem}
.info{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0 0}.info div{background:var(--cd);border:1px solid var(--bd);border-radius:10px;padding:10px 12px}
dt{color:var(--mu);font-size:.8rem}dd{margin:2px 0 0;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.ind{background:var(--cd);border:1px solid var(--bd);border-radius:10px;padding:10px 12px;text-align:center}
.il{color:var(--mu);font-size:.8rem}.iv{font-size:1.2rem;font-weight:800;margin-top:2px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chips a{background:var(--cd);border:1px solid var(--bd);border-radius:999px;padding:4px 12px;text-decoration:none;color:var(--tx);font-size:.9rem}
.cta{text-align:center;background:linear-gradient(135deg,#1a1f33,#14233f);border:1px solid var(--bd);border-radius:14px;padding:8px 16px 20px;margin-top:2em}
.btn{display:inline-block;background:var(--a);color:#fff;padding:10px 22px;border-radius:999px;text-decoration:none;font-weight:700}
figure.map{margin:0;position:relative}.pill{position:absolute;top:12px;left:50%;transform:translateX(-50%);background:#0a0e1acc;border:1px solid var(--bd);border-radius:20px;padding:6px 18px;color:var(--tx);text-decoration:none;font-size:.9rem}figure.map img{width:100%;height:auto;border-radius:12px;border:1px solid var(--bd);display:block}figcaption{color:var(--mu);font-size:.85rem;margin-top:6px}
.back,.btn2{display:inline-block;margin-top:6px;font-weight:600;text-decoration:none}.flag{border-radius:3px;vertical-align:middle;box-shadow:0 1px 6px rgba(0,0,0,.4)}
.lock{background:#161c30;border:1px dashed #3a4670;border-radius:10px;padding:10px 12px;margin:8px 0;color:var(--mu)}.lock strong{color:var(--tx)}
.who{display:flex;align-items:center;gap:8px}.erow p{margin:.4em 0;color:var(--mu);font-size:.95rem}
footer{border-top:1px solid var(--bd);color:var(--mu);font-size:.85rem;text-align:center;padding:18px 16px}
@media (max-width:600px){h1{font-size:1.5rem}}.faq details{background:var(--cd);border:1px solid var(--bd);border-radius:12px;padding:12px 16px;margin:10px 0}.faq summary{cursor:pointer}.faq p{margin:8px 0 0;color:var(--mu)}`;

/* ── Écriture ── */
fs.mkdirSync(OUT, { recursive: true });
if (!EN) writeFlags();
const done = [];
const seenP = new Set();
for (const c of PAYS.filter(x => wanted.has(x.p) && !seenP.has(x.p) && seenP.add(x.p))) {
  const dir = path.join(OUT, slug(c.p));
  fs.mkdirSync(dir, { recursive: true });
  /* la carte (carte.svg) est écrite par la version française et partagée par la version anglaise */
  const svg = EN ? fs.existsSync(path.join(ROOT, 'pays', slug(c.p), 'carte.svg')) : mapSvg(c.p);
  if (svg && !EN) fs.writeFileSync(path.join(dir, 'carte.svg'), svg);
  fs.writeFileSync(path.join(dir, 'index.html'), page(c, !!svg));
  done.push(c);
}
/* Page d'index /pays/ */
const byRegion = {};
done.forEach(c => (byRegion[c.r] = byRegion[c.r] || []).push(c));
let hub = `<!DOCTYPE html><html lang="${T('fr', 'en')}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${T('Tous les pays : dirigeants, élections et indicateurs', 'All countries: leaders, elections and key indicators')} | Geolandar</title>
<meta name="description" content="${T('Liste des pays du monde avec leur dirigeant, leur prochaine élection et leurs indicateurs clés : Europe, Amériques, Afrique, Asie, Océanie.', 'Every country in the world with its leader, next election and key indicators: Europe, the Americas, Africa, Asia, Oceania.')}">
<link rel="canonical" href="${SITE}${LP}/pays/">${hreflang(SITE + LP + '/pays/')}<link rel="icon" type="image/png" href="/favicon.png"><meta property="og:image" content="${SITE}/og-image.png"><style>${CSS}</style>${GC}</head><body>
${entete(SITE + LP + '/pays/')}
<main><h1>${T('Tous les pays : dirigeants, élections et indicateurs', 'All countries: leaders, elections and key indicators')}</h1>`;
Object.keys(REGION).forEach(r => {
  if (!byRegion[r]) return;
  hub += `<section><h2>${REGION[r]}</h2><p class="chips">` + byRegion[r].slice().sort((a, z) => nom(a.p).localeCompare(nom(z.p), T('fr', 'en'))).map(c => `<a href="${LP}/pays/${slug(c.p)}/">${esc(nom(c.p))}</a>`).join('') + '</p></section>';
});
hub += `</main><footer>Geolandar · <a href="${LP}/">geolandar.fr</a></footer></body></html>\n`;
fs.writeFileSync(path.join(OUT, 'index.html'), hub);


/* Pages « élections par continent » (3 ans) + index /elections/ */
const EDIR = path.join(OUTROOT, 'elections'); fs.mkdirSync(EDIR, { recursive: true });
const HEAD = (title, desc, url, bilingue = true) => `<!DOCTYPE html><html lang="${T('fr', 'en')}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">${bilingue ? hreflang(url) : ''}<link rel="icon" type="image/png" href="/favicon.png">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og-image.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${SITE}/og-image.png"><style>${CSS}</style>${GC}</head><body>
${bilingue ? entete(url) : entete(url).replace(/<a href="[^"]*" hreflang[^>]*>[^<]*<\/a>/, '')}<main>`;
const FOOT = `</main><footer>Geolandar · <a href="${LP}/">geolandar.fr</a></footer></body></html>\n`;
const y0 = today.getFullYear(), y1 = horizon.getFullYear();
let eh = HEAD(T(`Élections dans le monde ${y0}-${y1} : calendrier par continent | Geolandar`, `World elections ${y0}-${y1}: calendar by continent | Geolandar`), T(`Calendrier des élections à venir dans le monde sur trois ans, par continent : Europe, Amériques, Afrique, Asie et Océanie.`, `Calendar of upcoming elections worldwide over the next three years, by continent: Europe, the Americas, Africa, Asia and Oceania.`), SITE + LP + '/elections/') +
  `<h1>${T('Élections dans le monde', 'World elections')}, ${y0}-${y1}</h1><p class="chips">`;
Object.keys(REGION).forEach(r => {
  const list = upcoming(r); if (!list.length) return;
  eh += `<a href="${LP}/elections/${CSLUG[r]}/">${REGION[r].replace(/^the /, '')} (${list.length})</a>`;
  const dir = path.join(EDIR, CSLUG[r]); fs.mkdirSync(dir, { recursive: true });
  const reg = REGION[r];
  fs.writeFileSync(path.join(dir, 'index.html'),
    HEAD(T(`Élections en ${reg} ${y0}-${y1} : calendrier des scrutins à venir | Geolandar`, `Elections in ${reg} ${y0}-${y1}: upcoming election calendar | Geolandar`), T(`Toutes les élections à venir en ${reg} d’ici ${y1} : ${list.length} scrutins, avec dates, enjeux et pays concernés.`, `All upcoming elections in ${reg} until ${y1}: ${list.length} elections, with dates, stakes and countries.`), `${SITE}${LP}/elections/${CSLUG[r]}/`) +
    `<nav class="crumb"><a href="${LP}/">Geolandar</a> › <a href="${LP}/elections/">${T('Élections', 'Elections')}</a> › ${esc(reg)}</nav><h1>${T(`Élections en ${esc(reg)} : calendrier ${y0}-${y1}`, `Elections in ${esc(reg)}: ${y0}-${y1} calendar`)}</h1><p>${T(`${list.length} scrutins à venir dans les trois prochaines années, classés par date. Le calendrier est mis à jour chaque nuit.`, `${list.length} upcoming elections over the next three years, sorted by date. The calendar is updated every night.`)}</p>` +
    list.map(electionRow).join('') + FOOT);
});
eh += `</p>` + FOOT;
fs.writeFileSync(path.join(EDIR, 'index.html'), eh);

/* Pages « Élections <année> dans le monde » (année en cours et suivante) */
const ANNEES = [y0, y0 + 1];
function pageAnnee(an) {
  const L = E.filter(x => anneeE(x) === String(an) && PAYS_SITE.has(x.p) && ePage(x)).sort((a, z) => (a.d || '').localeCompare(z.d || ''));
  const passees = L.filter(x => x.done || isPast(x)), avenir = L.filter(x => !(x.done || isPast(x)));
  const nb = t => L.filter(x => x.t === t).length;
  const title = T(`Élections ${an} dans le monde : le calendrier complet | Geolandar`, `${an} elections around the world: the complete calendar | Geolandar`);
  const desc = T(`Les ${L.length} élections nationales de ${an} dans le monde, mois par mois : ${nb('p')} présidentielles, ${nb('l')} législatives, référendums… Dates, enjeux et résultats.`,
    `All ${L.length} national elections of ${an} worldwide, month by month: ${nb('p')} presidential, ${nb('l')} legislative, referendums… Dates, stakes and results.`);
  const url = `${SITE}${LP}/elections/${an}/`;
  let b = `<nav class="crumb"><a href="${LP}/">Geolandar</a> › <a href="${LP}/elections/">${T('Élections', 'Elections')}</a> › ${an}</nav><h1>${T(`Élections ${an} dans le monde`, `${an} elections around the world`)}</h1>`;
  const detail = (EN ? [['p', 'presidential'], ['l', 'legislative'], ['s', 'senate'], ['r', 'referendum'], ['m', 'local']] : [['p', 'présidentielle'], ['l', 'législatives'], ['s', 'sénatoriales'], ['r', 'référendum'], ['m', 'locales']])
    .filter(([t]) => nb(t)).map(([t, w]) => nb(t) + ' ' + (EN ? (t === 'r' && nb(t) > 1 ? 'referendums' : w) : (t === 'p' && nb(t) > 1 ? 'présidentielles' : t === 'r' && nb(t) > 1 ? 'référendums' : w))).join(', ');
  b += EN ? `<p><strong>${L.length} national elections</strong> are scheduled in ${an}${detail ? ': ' + detail : ''}. ${an === y0 ? passees.length + ' have already taken place, ' + avenir.length + ' are still to come. ' : ''}The calendar is updated every night.</p>`
    : `<p><strong>${L.length} élections nationales</strong> sont recensées en ${an}${detail ? ' : ' + detail : ''}. ${an === y0 ? passees.length + ' ont déjà eu lieu, ' + avenir.length + ' sont à venir. ' : ''}Le calendrier est mis à jour chaque nuit.</p>`;
  const majeures = L.filter(x => x.t === 'p').sort((a, z) => (isoOk(a.d) ? 0 : 1) - (isoOk(z.d) ? 0 : 1) || (a.d || '').localeCompare(z.d || ''));
  if (majeures.length) b += `<section><h2>${T(`Les élections présidentielles de ${an}`, `Presidential elections in ${an}`)}</h2><p class="chips">` + majeures.map(x => `<a href="${eLien(x)}">${esc(nom(x.p))} · ${esc(fmtDate(x.d, x.cert))}</a>`).join('') + '</p></section>';
  for (let m = 0; m < 12; m++) {
    const mm = String(m + 1).padStart(2, '0');
    const lm = L.filter(x => (x.d || '').slice(5, 7) === mm);
    if (!lm.length) continue;
    b += `<section><h2>${MOIS[m].charAt(0).toUpperCase() + MOIS[m].slice(1)} ${an} (${lm.length})</h2>` + lm.map(electionRow).join('') + '</section>';
  }
  const sansMois = L.filter(x => !/^\d{4}-(0[1-9]|1[0-2])/.test(x.d || ''));
  if (sansMois.length) b += `<section><h2>${T('Date à préciser', 'Date to be confirmed')}</h2>` + sansMois.map(electionRow).join('') + '</section>';
  const qr = EN ? [[`How many elections take place in ${an} around the world?`, `Geolandar tracks ${L.length} national elections in ${an} (including ${nb('p')} presidential and ${nb('l')} legislative elections), not counting regional and local elections.`]]
    : [[`Combien d’élections ont lieu en ${an} dans le monde ?`, `Geolandar recense ${L.length} élections nationales en ${an} (${nb('p')} présidentielles et ${nb('l')} législatives notamment), sans compter les élections régionales et locales.`]];
  if (majeures.length) qr.push([T(`Quels pays élisent leur président en ${an} ?`, `Which countries elect their president in ${an}?`), majeures.map(x => nom(x.p)).join(', ') + '.']);
  qr.push(EN ? [`Is the calendar up to date?`, `Yes: it is checked every night against several sources (Wikidata, Wikipedia, electoral authorities). A date marked “to be confirmed” is updated as soon as it is officially announced.`]
    : [`Le calendrier est-il à jour ?`, `Oui : il est vérifié chaque nuit à partir de plusieurs sources (Wikidata, Wikipédia, autorités électorales). Une date indiquée « à confirmer » est précisée dès son annonce officielle.`]);
  b += faqHtml(qr);
  b += `<section class="cta"><h2>${T('Voir ces élections sur le globe', 'See these elections on the globe')}</h2><p>${T('Globe interactif, dirigeants et institutions de 196 pays.', 'Interactive globe, leaders and institutions of 196 countries.')}</p><a class="btn" href="${ACCUEIL}">${T('Ouvrir Geolandar', 'Open Geolandar')}</a></section>`;
  const ld = [faqLd(qr), { '@context': 'https://schema.org', '@type': 'ItemList', name: T(`Élections ${an} dans le monde`, `${an} elections around the world`), numberOfItems: L.length,
    itemListElement: L.slice(0, 100).map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + eLien(x), name: `${TNOM[x.t] || 'Élection'} ${an} ${enPays(x.p)}` })) }];
  return HEAD(title, desc, url).replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld)}</script></head>`) + b + FOOT;
}
ANNEES.forEach(an => { const dir = path.join(EDIR, String(an)); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), pageAnnee(an)); });
fs.writeFileSync(path.join(EDIR, 'index.html'), eh.replace('</h1><p class="chips">', `</h1><p class="chips">` + ANNEES.map(an => `<a href="${LP}/elections/${an}/">📅 ${T('Élections ' + an, an + ' elections')}</a>`).join('')));

/* Pages par élection */
const MOISN = d => isoOk(d) ? new Date(d + 'T00:00:00') : null;
function pageElection(e) {
  const p = e.p, n = nom(p), y = anneeE(e), L = LEADERS[p], c = PAYS.find(x => x.p === p) || {}, region = REGION[e.r] || '';
  const tn = TNOM[e.t] || T('Élection', 'Election'), passe = (e.done || isPast(e)) && !enCours(e);
  const dateTxt = e.d2 ? `${T('1er tour : ', '1st round: ')}${fmtDate(e.d, e.cert)}${T(' · 2nd tour : ', ' · 2nd round: ')}${fmtDate(e.d2, 1)}` : fmtDate(e.d, e.cert);
  const lieu = enPays(p);
  const W = e.done && e.result && e.result.winner ? tr(e.result.winner) : '', Wp = W && e.result.party ? tr(e.result.party) : '';
  const title = EN ? (passe ? `${tn} ${y} ${lieu}: results and winner | Geolandar` : `${tn} ${y} ${lieu}: date, stakes and incumbent | Geolandar`)
    : (passe ? `${tn} ${y} ${lieu} : résultats et vainqueur | Geolandar` : `${tn} ${y} ${lieu} : date, enjeux et dirigeant sortant | Geolandar`);
  let desc = EN
    ? (passe ? `${tn} ${lieu} (${fmtDate(e.d, e.cert)})${W ? ': won by ' + W + (Wp ? ' (' + Wp + ')' : '') : ': official results as soon as they are published'}. Context and institutions of the country.`
      : `${tn} ${lieu}: ${dateTxt}. Stakes, incumbent leader${L ? ' (' + L.n + ')' : ''}, institutions and key indicators of the country.`)
    : (passe ? `${tn} ${lieu} (${fmtDate(e.d, e.cert)})${W ? ' : victoire de ' + W + (Wp ? ' (' + Wp + ')' : '') : ' : résultats officiels dès leur publication'}. Contexte et institutions du pays.`
      : `${tn} ${lieu} : ${dateTxt}. Enjeux du scrutin, dirigeant sortant${L ? ' (' + L.n + ')' : ''}, institutions et indicateurs du pays.`);
  if (desc.length > 158) desc = desc.slice(0, 155).replace(/[ ,;:]+\S*$/, '') + '…';
  const url = `${SITE}${LP}/elections/${eslug(e)}/`;
  let b = `<nav class="crumb" aria-label="${T('Fil d’Ariane', 'Breadcrumb')}"><a href="${LP}/">Geolandar</a> › <a href="${LP}/elections/">${T('Élections', 'Elections')}</a> › <a href="${LP}/elections/${CSLUG[e.r]}/">${esc(region)}</a> › ${esc(n)} ${y}</nav>`;
  b += `<h1>${flagImg(p, 44)} ${esc(tn)} ${y} ${esc(lieu)}</h1>`;
  b += `<div class="card"><div class="ehead"><span class="badge">${esc(tn)}</span><span class="edate">${esc(dateTxt)}</span></div>`;
  const dj = MOISN(enCours(e) ? e.d2 : e.d);
  if (!passe && dj) { const j = Math.ceil((dj - today) / 86400000); if (j > 0) b += EN ? `<p><strong>D−${j}</strong>: ${enCours(e) ? 'the second round' : 'the vote'} takes place in ${j} day${j > 1 ? 's' : ''}.</p>` : `<p><strong>J−${j}</strong> : ${enCours(e) ? 'le second tour' : 'le scrutin'} a lieu dans ${j} jour${j > 1 ? 's' : ''}.</p>`; }
  if (!passe && e.cert && e.cert !== 1) b += `<p class="ltitle">${T('Date indicative : elle sera précisée dès son annonce officielle.', 'Provisional date: it will be confirmed as soon as it is officially announced.')}</p>`;
  if (enCours(e)) b += T(`<p><strong>Élection en cours :</strong> le 1er tour a eu lieu, le résultat définitif sera connu après le second tour.</p>`, `<p><strong>Election under way:</strong> the first round has taken place; the final result will be known after the second round.</p>`);
  if (passe && W) b += `<p class="lname">${T('Vainqueur', 'Winner')} : ${esc(W)}${Wp ? ' <span class="ltitle">(' + esc(Wp) + ')</span>' : ''}</p>`;
  if (passe && !e.done) b += T(`<div class="lock"><span aria-hidden="true">🔒</span> <strong>Résultats disponibles très prochainement</strong><br><span>Le scrutin a eu lieu : les résultats seront publiés dès leur validation.</span></div>`, `<div class="lock"><span aria-hidden="true">🔒</span> <strong>Results coming very soon</strong><br><span>The vote has taken place: results will be published once validated.</span></div>`);
  b += '</div>';
  if (e.ctx && (!passe || !e.avantScrutin)) b += `<section><h2>${T('Contexte', 'Context')}</h2><p>${esc(tr(e.ctx))}</p></section>`;
  if (!passe && e.enjeux && e.enjeux.length) b += `<section><h2>${T('Les enjeux', 'What is at stake')}</h2><ul class="enj">` + e.enjeux.map(x => `<li><strong>${esc(tr(x.t))}</strong> — ${esc(tr(x.d))}</li>`).join('') + '</ul></section>';
  if (e.fiabilite && e.fiabilite.txt && (!passe || !e.avantScrutin)) b += `<section><h2>${T('Fiabilité du scrutin', 'Election integrity')}</h2><p class="fiab">${esc(tr(e.fiabilite.txt))}${e.fiabilite.src ? ' <em>(sources : ' + esc(e.fiabilite.src) + ')</em>' : ''}</p></section>`;
  if (L) b += `<section><h2>${passe ? T('Dirigeant actuel', 'Current leader') : T('Dirigeant sortant', 'Incumbent leader')}</h2><div class="card"><div class="lname">${esc(L.n)}</div><div class="ltitle">${esc(tr(L.t))}${L.p ? ' · ' + esc(tr(L.p)) : ''}</div>${L.d ? `<p>${esc(tr(L.d))}</p>` : ''}</div></section>`;
  const regime = tr((c.s || '').replace(/^Rép\./, 'République').replace(/Monarchie const\./, 'Monarchie constitutionnelle'));
  b += `<section><h2>${T(`${esc(n)} en bref`, `${esc(n)} at a glance`)}</h2><p>${T('Régime', 'Political system')} : <strong>${esc(regime || T('non précisé', 'not specified'))}</strong>${c.pop ? ` · Population : <strong>${esc(c.pop)}</strong>` : ''}.</p>`;
  if (wanted.has(p)) b += `<p><a class="btn2" href="${LP}/pays/${slug(p)}/">${T(`Fiche complète : ${esc(n)} (institutions, indicateurs) →`, `Full country profile: ${esc(n)} (institutions, indicators) →`)}</a></p>`;
  b += '</section>';
  const prec = E.filter(x => x.p === p && x.t === e.t && x !== e && x.done && x.result && x.result.winner && (x.d || '') < (e.d || ''))
    .sort((a, z) => (z.d || '').localeCompare(a.d || ''))[0];
  if (prec) b += `<section><h2>${T('Le scrutin précédent', 'The previous election')}</h2><p>${esc(TNOM[prec.t] || T('Élection', 'Election'))} ${esc(fmtDate(prec.d, prec.cert))}${T(' : victoire de ', ': won by ')}<strong>${esc(tr(prec.result.winner))}</strong>${prec.result.party ? ' (' + esc(tr(prec.result.party)) + ')' : ''}.${eLien(prec) ? ` <a href="${eLien(prec)}">${T('Voir ce scrutin →', 'See this election →')}</a>` : ''}</p></section>`;
  const mois = (e.d || '').slice(0, 7);
  const memeMois = /^\d{4}-\d{2}$/.test(mois) && !/-00$/.test(mois)
    ? E.filter(x => x.p !== p && (x.d || '').slice(0, 7) === mois && ePage(x) && PAYS_SITE.has(x.p)).sort((a, z) => (a.d || '').localeCompare(z.d || '')) : [];
  if (memeMois.length) b += `<section><h2>${T('Le même mois dans le monde', 'The same month around the world')} (${MOIS[+mois.slice(5, 7) - 1]} ${y})</h2><p class="chips">` + memeMois.slice(0, 12).map(x => `<a href="${eLien(x)}">${esc(nom(x.p))} · ${esc(TNOM[x.t] || T('Élection', 'Election'))}</a>`).join('') + '</p></section>';
  if (ANNEES.includes(+y)) b += `<p><a class="btn2" href="${LP}/elections/${y}/">${T(`Toutes les élections de ${y} dans le monde →`, `All ${y} elections around the world →`)}</a></p>`;
  const autresPays = E.filter(x => x.p === p && x !== e && ePage(x)).sort((a, z) => (a.d || '').localeCompare(z.d || ''));
  if (autresPays.length) b += `<section><h2>${T('Autres scrutins', 'Other elections')} ${esc(lieu)}</h2><p class="chips">` + autresPays.map(x => `<a href="${eLien(x)}">${esc(TNOM[x.t] || T('Élection', 'Election'))} ${anneeE(x)}</a>`).join('') + '</p></section>';
  const autres = upcoming(e.r).filter(x => x.p !== p).slice(0, 6);
  if (autres.length) b += `<section><h2>${T('Prochaines élections', 'Upcoming elections')} : ${esc(region)}</h2>` + autres.map(electionRow).join('') + `<p><a class="btn2" href="${LP}/elections/${CSLUG[e.r]}/">${T(`Calendrier complet ${esc(region)} →`, `Full calendar: ${esc(region)} →`)}</a></p></section>`;
  const qrE = [];
  if (EN) {
    const theElec = 'the ' + y + ' ' + tn.charAt(0).toLowerCase() + tn.slice(1) + ' ' + lieu;
    qrE.push([`When ${passe ? 'did' : 'does'} ${theElec} take place?`, `${dateTxt}.` + (!passe && e.cert && e.cert !== 1 ? ' Provisional date: it will be confirmed as soon as it is officially announced.' : '')]);
    if (passe && W) qrE.push([`Who won ${theElec}?`, `${W}${Wp ? ' (' + Wp + ')' : ''}.`]);
    if (L) qrE.push([passe ? `Who is in power ${lieu} today?` : `Who is the incumbent leader ${lieu}?`, `${L.n} (${tr(L.t)}${L.p ? ', ' + tr(L.p) : ''}).`]);
    qrE.push([`Where can I follow the results?`, `On this page, updated every night, and on the Geolandar interactive globe.${SRC[p] ? ' Official results are published by ' + SRC[p].n + '.' : ''}`]);
  } else {
    const plur = /^Élections/.test(tn);
    const leScrutin = (plur ? 'les ' : e.t === 'r' ? 'le ' : 'l’') + tn.charAt(0).toLowerCase() + tn.slice(1) + ' ' + y + ' ' + lieu;
    qrE.push([`Quand ${passe ? (plur ? 'ont eu lieu' : 'a eu lieu') : (plur ? 'ont lieu' : 'a lieu')} ${leScrutin} ?`,
      `${dateTxt}.` + (!passe && e.cert && e.cert !== 1 ? ' Date indicative : elle sera précisée dès son annonce officielle.' : '')]);
    if (passe && W) qrE.push([`Qui a remporté ${leScrutin} ?`, `${W}${Wp ? ' (' + Wp + ')' : ''}.`]);
    if (L) qrE.push([passe ? `Qui est au pouvoir ${lieu} aujourd’hui ?` : `Qui est le dirigeant sortant ${lieu} ?`, `${L.n} (${L.t}${L.p ? ', ' + L.p : ''}).`]);
    qrE.push([`Où suivre les résultats ?`, `Sur cette page, mise à jour chaque nuit, et sur le globe interactif de Geolandar.${SRC[p] ? ' Les résultats officiels sont publiés par ' + SRC[p].n + '.' : ''}`]);
  }
  b += faqHtml(qrE);
  b += `<section class="cta"><h2>${T('Suivre toutes les élections du monde', 'Follow every election in the world')}</h2><p>${T('Globe interactif, calendrier mondial, dirigeants et institutions de 196 pays, mis à jour chaque jour.', 'Interactive globe, world calendar, leaders and institutions of 196 countries, updated every day.')}</p><a class="btn" href="${ACCUEIL}">${T('Ouvrir Geolandar', 'Open Geolandar')}</a></section>`;
  const ld = [faqLd(qrE), { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Geolandar', item: SITE + LP + '/' },
      { '@type': 'ListItem', position: 2, name: T('Élections', 'Elections'), item: SITE + LP + '/elections/' },
      { '@type': 'ListItem', position: 3, name: `${tn} ${y} ${lieu}`, item: url }] }];
  if (isoOk(e.d)) ld.push({ '@context': 'https://schema.org', '@type': 'Event', name: `${tn} ${y} ${lieu}`, startDate: e.d,
    ...(isoOk(e.d2) ? { endDate: e.d2 } : {}), eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: n, address: { '@type': 'PostalAddress', addressCountry: (ISOC[p] || '').toUpperCase() || n } },
    description: desc, url, organizer: { '@type': 'Organization', name: SRC[p] ? SRC[p].n : T('Autorité électorale ', 'Electoral authority of ') + (n), ...(SRC[p] ? { url: SRC[p].url } : {}) }, image: SITE + '/og-image.png' });
  return HEAD(title, desc, url).replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld)}</script></head>`) + b + FOOT;
}
const EPAGES = [];
const vusE = new Set();
E.filter(e => ePage(e) && PAYS_SITE.has(e.p)).forEach(e => {
  const s = eslug(e); if (!s || vusE.has(s)) return; vusE.add(s);
  const dir = path.join(EDIR, s); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageElection(e));
  EPAGES.push(e);
});
/* Nettoyage : pages d'élections qui n'existent plus (élection déplacée, supprimée) */
fs.readdirSync(EDIR).forEach(d => { if (!Object.values(CSLUG).includes(d) && d !== 'index.html' && !vusE.has(d) && !ANNEES.map(String).includes(d)) fs.rmSync(path.join(EDIR, d), { recursive: true, force: true }); });
console.log(EPAGES.length + ' page(s) d’élection générée(s)');

/* ── Calendrier à intégrer (iframe) + page d'explication /integrer/ ── */
const AVENIR = Object.keys(REGION).flatMap(r => upcoming(r)).sort((a, z) => (a.d || '9999').localeCompare(z.d || '9999'));
const SB_URL = 'https://tmbupyyugedmtmvzadeq.supabase.co', SB_CLE = 'sb_publishable_9uxew0C7pQiixCyKdoFwLw_7j904MMt';
function attenteHtml(source) {
  return `<section class="card" id="attente" style="text-align:center"><h2 style="margin-top:0">🔔 Être prévenu du lancement</h2>
<p>Les formules intermédiaire et complète arrivent bientôt (élections régionales, composition des parlements, alertes par e-mail, conflits dans le monde…). Laissez votre adresse : nous vous écrirons une seule fois, le jour de l’ouverture.</p>
<form onsubmit="return inscrireAttente(event)" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><input id="attMail" type="email" required maxlength="200" autocomplete="email" placeholder="Votre adresse e-mail" style="flex:1;min-width:220px;max-width:320px;padding:10px 12px;border-radius:10px;border:1px solid var(--bd);background:var(--bg);color:var(--tx)"><button class="btn" type="submit" style="border:0;cursor:pointer">Me prévenir</button></form>
<p id="attMsg" style="min-height:1em"></p><p style="font-size:.75rem;color:var(--mu)">Votre adresse sert uniquement à ce message, puis elle est supprimée. Voir la politique de confidentialité sur la page d’accueil.</p></section>
<script>function inscrireAttente(ev){ev.preventDefault();var m=document.getElementById('attMail'),o=document.getElementById('attMsg'),e=(m.value||'').trim();
if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(e)){o.textContent='Adresse e-mail invalide.';return false;}o.textContent='Envoi…';
var u=location.search.match(/[?&]utm_source=([\\w-]+)/);
fetch('${SB_URL}/rest/v1/rpc/inscrire_attente',{method:'POST',headers:{apikey:'${SB_CLE}',Authorization:'Bearer ${SB_CLE}','Content-Type':'application/json'},body:JSON.stringify({e:e,f:'les deux',s:'${source}'+(u?':'+u[1]:'')})})
.then(function(r){return r.ok?r.json():Promise.reject();}).then(function(ok){o.textContent=ok?'✅ Merci ! Vous serez prévenu(e) dès l’ouverture.':'Adresse e-mail invalide.';if(ok)m.value='';})
.catch(function(){o.textContent='Inscription indisponible pour le moment. Écrivez à contact@geolandar.fr.';});return false;}</script>`;
}
if (EN) {
  /* Page d'accueil anglaise /en/ : porte d'entrée pour les moteurs de recherche, renvoie vers le globe en anglais */
  let a = `<h1>Geolandar — every election in the world</h1><p>An interactive globe tracking elections, leaders and institutions in 196 countries, updated every night.</p>
<p class="chips"><a href="/?lang=en">🌍 Open the interactive globe</a><a href="/en/elections/${y0 + 1}/">📅 ${y0 + 1} elections</a><a href="/en/elections/">🗳️ Calendar by continent</a><a href="/en/pays/">🏳️ All countries</a></p>
<section><h2>Upcoming elections</h2>` + AVENIR.filter(e => PAYS_SITE.has(e.p)).slice(0, 10).map(electionRow).join('') + `</section>`;
  fs.writeFileSync(path.join(OUTROOT, 'index.html'), HEAD('Geolandar — world elections calendar, leaders and institutions', 'Every upcoming election in the world on an interactive globe: dates, stakes, results, current leaders and key indicators for 196 countries.', SITE + '/en/') + a + FOOT);
}
if (!EN) {
  const WDIR = path.join(ROOT, 'widget', 'calendrier'); fs.mkdirSync(WDIR, { recursive: true });
  const data = AVENIR.filter(e => PAYS_SITE.has(e.p)).slice(0, 60).map(e => ({
    d: fmtDate(e.d, e.cert), p: nom(e.p), t: TYPEF[e.t] || 'Scrutin', r: CSLUG[e.r] || '',
    f: ISOC[e.p] && FLAG[ISOC[e.p]] ? `${SITE}/flags/${ISOC[e.p]}.png` : '',
    u: SITE + (eLien(e) || (wanted.has(e.p) ? `/pays/${slug(e.p)}/` : '/')) }));
  fs.writeFileSync(path.join(WDIR, 'index.html'), `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Prochaines élections dans le monde — Geolandar</title>
<style>:root{--bg:#0a0e1a;--cd:#121828;--bd:#232c45;--tx:#eceff6;--mu:#8e98b3;--a:#f97316;--a1:#3b82f6}
.clair{--bg:#ffffff;--cd:#f5f7fb;--bd:#e3e7ef;--tx:#111827;--mu:#5b6475;--a1:#2563eb}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
.w{padding:12px}h1{font-size:15px;margin:0 0 10px;display:flex;align-items:center;gap:6px}h1 b{background:linear-gradient(90deg,var(--a),var(--a1));-webkit-background-clip:text;background-clip:text;color:transparent}
a.l{display:flex;align-items:center;gap:10px;padding:8px 10px;margin-bottom:6px;background:var(--cd);border:1px solid var(--bd);border-radius:10px;color:var(--tx);text-decoration:none}a.l:hover{border-color:var(--a1)}
a.l img{width:26px;height:19px;border-radius:3px;object-fit:cover;flex:none}.n{font-weight:700}.t{color:var(--mu);font-size:12px}.d{margin-left:auto;white-space:nowrap;color:var(--a);font-weight:700;font-size:12px}
.pied{font-size:11px;color:var(--mu);margin-top:8px;text-align:right}.pied a{color:var(--a1)}</style>${GC}</head>
<body><div class="w"><h1>🗳️ <span>Prochaines élections dans le monde</span></h1><div id="l"></div>
<div class="pied">Calendrier mis à jour chaque jour par <a href="${SITE}/" target="_blank" rel="noopener">Geolandar</a></div></div>
<script>var D=${JSON.stringify(data)};
var q=new URLSearchParams(location.search),n=Math.max(3,Math.min(20,+q.get('n')||8)),r=q.get('region')||'';
if(q.get('theme')==='clair')document.body.className='clair';
var es=function(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
document.getElementById('l').innerHTML=D.filter(function(e){return !r||e.r===r;}).slice(0,n).map(function(e){
return '<a class="l" href="'+e.u+'?utm_source=widget" target="_blank" rel="noopener">'+(e.f?'<img src="'+e.f+'" alt="">':'')+'<span><span class="n">'+es(e.p)+'</span><br><span class="t">'+es(e.t)+'</span></span><span class="d">'+es(e.d)+'</span></a>';}).join('')||'<p>Aucune élection à venir.</p>';
</script></body></html>\n`);

  const IDIR = path.join(ROOT, 'integrer'); fs.mkdirSync(IDIR, { recursive: true });
  const code = `<iframe src="${SITE}/widget/calendrier/?n=8" width="100%" height="602" style="border:0;border-radius:12px;max-width:480px" loading="lazy" title="Prochaines élections dans le monde — Geolandar"></iframe>\n<p style="font-size:12px;margin:4px 0"><a href="${SITE}/elections/">Calendrier des élections dans le monde</a> — Geolandar</p>`;
  let b = `<nav class="crumb"><a href="/">Geolandar</a> › Calendrier à intégrer</nav><h1>Le calendrier des élections, sur votre site</h1>
<p>Professeurs, associations, blogs, médias : affichez gratuitement les prochaines élections dans le monde sur votre site ou votre ENT. Le calendrier se met à jour tout seul chaque jour, sans rien à faire de votre côté.</p>
<section class="card"><h2 style="margin-top:0">1. Choisissez l’affichage</h2>
<p><label>Région : <select id="oR"><option value="">Monde entier</option>${Object.keys(REGION).map(r => `<option value="${CSLUG[r]}">${REGION[r]}</option>`).join('')}</select></label>
 <label style="margin-left:10px">Nombre : <select id="oN"><option>5</option><option selected>8</option><option>12</option><option>20</option></select></label>
 <label style="margin-left:10px">Thème : <select id="oT"><option value="">Sombre</option><option value="clair">Clair</option></select></label></p>
<h2>2. Copiez ce code dans votre page</h2><textarea id="code" readonly rows="5" style="width:100%;font:12px monospace;padding:10px;border-radius:10px;background:var(--bg);color:var(--tx);border:1px solid var(--bd)">${esc(code)}</textarea>
<p><button class="btn" style="border:0;cursor:pointer" onclick="var t=document.getElementById('code');t.select();(navigator.clipboard?navigator.clipboard.writeText(t.value):Promise.reject()).then(function(){this.textContent='✅ Copié'}.bind(this)).catch(function(){document.execCommand('copy')});">Copier le code</button></p></section>
<section><h2>Aperçu</h2><iframe id="ap" src="/widget/calendrier/?n=8" width="100%" height="602" style="border:0;border-radius:12px;max-width:480px" title="Aperçu du calendrier"></iframe></section>
<section><h2>Conditions</h2><p>Gratuit, sans publicité ni cookie. Merci de laisser le lien « Calendrier des élections dans le monde — Geolandar » sous le calendrier. Une question ou un besoin particulier (établissement scolaire, média) : <a href="mailto:contact@geolandar.fr">contact@geolandar.fr</a>.</p></section>
<script>function maj(){var r=document.getElementById('oR').value,n=document.getElementById('oN').value,t=document.getElementById('oT').value;
var q='?n='+n+(r?'&region='+r:'')+(t?'&theme='+t:''),h=Math.round(90+n*64);
document.getElementById('ap').src='/widget/calendrier/'+q;document.getElementById('ap').height=h;
document.getElementById('code').value='<iframe src="${SITE}/widget/calendrier/'+q+'" width="100%" height="'+h+'" style="border:0;border-radius:12px;max-width:480px" loading="lazy" title="Prochaines élections dans le monde — Geolandar"></iframe>\\n<p style="font-size:12px;margin:4px 0"><a href="${SITE}/elections/">Calendrier des élections dans le monde</a> — Geolandar</p>';}
['oR','oN','oT'].forEach(function(i){document.getElementById(i).onchange=maj;});</script>`;
  fs.writeFileSync(path.join(IDIR, 'index.html'), HEAD('Calendrier des élections à intégrer sur votre site (gratuit) | Geolandar', 'Affichez gratuitement les prochaines élections dans le monde sur votre site, votre blog ou votre ENT : un calendrier à copier-coller, mis à jour chaque jour.', SITE + '/integrer/', false) + b + FOOT);

  /* Page d'arrivée depuis Instagram (lien de la bio) : non indexée */
  const GDIR = path.join(ROOT, 'instagram'); fs.mkdirSync(GDIR, { recursive: true });
  let g = `<h1>Bienvenue sur Geolandar 👋</h1><p>Vous venez d’Instagram ? Ici, toutes les élections du monde, les dirigeants et les institutions de 196 pays, mis à jour chaque jour.</p>
<p class="chips"><a href="/">🌍 Ouvrir le globe</a><a href="/elections/${y0 + 1}/">📅 Élections ${y0 + 1}</a><a href="/elections/">🗳️ Calendrier par continent</a><a href="/pays/">🏳️ Tous les pays</a></p>
<section><h2>Les prochaines élections</h2>` + AVENIR.filter(e => PAYS_SITE.has(e.p)).slice(0, 6).map(electionRow).join('') + `</section>` + attenteHtml('instagram');
  fs.writeFileSync(path.join(GDIR, 'index.html'), HEAD('Geolandar — toutes les élections du monde', 'Les prochaines élections dans le monde, les dirigeants et les institutions de 196 pays.', SITE + '/instagram/', false).replace('</head>', '<meta name="robots" content="noindex"></head>') + g + FOOT);
}

/* Sitemap (uniquement avec --sitemap) */
if (EN) {   /* textes sans traduction : ajoutés au dictionnaire par tools/traduire.py la nuit suivante */
  fs.writeFileSync(path.join(ROOT, 'data', 'manquants_en.json'), JSON.stringify([...MANQUANTS].sort(), null, 0));
  console.log('Anglais : ' + MANQUANTS.size + ' texte(s) encore sans traduction');
}
if (args.includes('--sitemap')) {
  const iso = today.toISOString().slice(0, 10);
  const crypto = require('crypto');
  const LMF = path.join(ROOT, 'data', EN ? 'lastmod_en.json' : 'lastmod.json');
  let LM = {}; try { LM = JSON.parse(fs.readFileSync(LMF, 'utf8')); } catch (e) {}
  const fichier = u => path.join(ROOT, u.replace(SITE + '/', ''), 'index.html');
  const S = SITE + LP;
  /* Empreinte du contenu, sans le compte à rebours (J−n) qui change chaque jour */
  const empreinte = u => { try { return crypto.createHash('sha1').update(fs.readFileSync(fichier(u), 'utf8').replace(/<strong>J−\d+<\/strong>[^<]*/g, '').replace(/\d+ jours?/g, '')).digest('hex').slice(0, 16); } catch (e) { return ''; } };
  const changees = [];
  const lastmod = u => { const h = empreinte(u); if (!LM[u] || LM[u].h !== h) { LM[u] = { h, d: iso }; changees.push(u); } return LM[u].d; };
  const urls = [[S + '/', '1.0', 'daily'], [S + '/pays/', '0.8', 'daily'], [S + '/elections/', '0.8', 'daily'], ...Object.keys(REGION).filter(r => upcoming(r).length).map(r => [`${S}/elections/${CSLUG[r]}/`, '0.8', 'daily']), ...done.map(c => [`${S}/pays/${slug(c.p)}/`, '0.7', 'weekly']), ...ANNEES.map(an => [`${S}/elections/${an}/`, '0.9', 'daily']), ...(EN ? [] : [[SITE + '/integrer/', '0.6', 'weekly']]), ...EPAGES.map(e => [`${S}/elections/${eslug(e)}/`, (e.done || isPast(e)) ? '0.6' : '0.9', 'daily'])];
  fs.writeFileSync(path.join(ROOT, EN ? 'sitemap-en.xml' : 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(([u, pr, f]) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${lastmod(u)}</lastmod>\n    <changefreq>${f}</changefreq>\n    <priority>${pr}</priority>\n  </url>`).join('\n') + '\n</urlset>\n');
  const garder = new Set(urls.map(x => x[0])); Object.keys(LM).forEach(u => { if (!garder.has(u)) delete LM[u]; });
  fs.writeFileSync(LMF, JSON.stringify(LM, null, 0));
  /* Pages nouvelles ou modifiées : envoyées à Bing et Yandex (IndexNow) par le workflow */
  (EN ? fs.appendFileSync : fs.writeFileSync)(path.join(ROOT, 'data', 'indexnow_urls.txt'), changees.join('\n') + (changees.length ? '\n' : ''));
  console.log('Sitemap : ' + urls.length + ' adresses, ' + changees.length + ' nouvelle(s) ou modifiée(s)');
}
console.log(`${done.length} page(s) générée(s) dans ${EN ? 'en/' : ''}pays/`);
