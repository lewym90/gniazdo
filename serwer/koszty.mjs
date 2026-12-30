// Gniazdo — czytanie kosztów i faktów z treści ogłoszenia (bez AI, bez bibliotek).
// Zasada: niczego nie zgadujemy. Każda kwota z opisu ma przy sobie zdanie, z którego pochodzi.

const ENC = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', sup2: '²', sup3: '³', ndash: '–', mdash: '—', oacute: 'ó', Oacute: 'Ó',
  bull: '•', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bdquo: '„', middot: '·', deg: '°', euro: '€', times: '×', rarr: '→', shy: '' };
export const odkoduj = (s) => String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, k) => {
  if (k[0] === '#') { const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENC[k] ?? m;
});
export function naTekst(html) {
  let s = String(html ?? '').replace(/\r/g, '').replace(/<(script|style|svg|button|noscript)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<sup>\s*2\s*<\/sup>/gi, '²').replace(/<br\s*\/?>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n• ').replace(/<\/(p|div|li|ul|ol|h\d|tr|section)>/gi, '\n').replace(/<[a-z/!][^>]*>/gi, '');
  s = odkoduj(odkoduj(s)).replace(/<[a-z/][^>]*>/gi, '');
  return s.replace(/[\u00a0\u202f\u2007\u2009]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const tys = (s) => Number(String(s).replace(/[ .](?=\d{3})/g, ''));
export function liczba(s) {
  const m = /(\d{1,3}(?:[ .]\d{3})+|\d+)(?:[,.](\d{1,2}))?(?!\d)/.exec(String(s ?? '').replace(/[\u00a0\u202f]/g, ' '));
  return m ? tys(m[1]) + (m[2] ? Number('0.' + m[2]) : 0) : null;
}
const zaokr = (n) => Math.round(n * 100) / 100;

// ---------- rodzaje opłat (kolejność ma znaczenie) ----------
const KLASY = [
  ['pomin', /ubezpiecz|\bOC\b|polis|notari|kara\b|karn|roczn|\/ ?rok|na rok|sprzątani[ea] końc|insurance|rabat|zniżk|gratis|oszczędz|dopłat[ay] do|okazjonaln|odsetk/i],
  ['kaucja', /kaucj|depozyt|deposit/i],
  ['prowizja', /prowizj|wynagrodzeni\w* (dla )?(biur|agencj|pośredni|jednoraz)|commission|agency fee/i],
  ['razem', /razem|łączn|sumaryczn|w sumie|całkowity koszt|all.?in|koszt całk|\btotal/i],
  ['parking', /postojow|parking|garaż|garaz/i],
  ['komorka', /komórk|piwnic|storage/i],
  ['admMedia', /czynsz\w*( adm\w*)? (i|oraz|\+|z) (zaliczk\w* (na )?)?(\w+ )?(media|opłat)|czynsz ?\/ ?media/i],
  ['adm', /admin|eksploat|wspóln|spółdziel|wspólnot|czynsz dodatkowy|czynsz do |building (maint|serv)/i],
  ['media', /\bmedi(a|ów)\b|utilities|opłaty licznikowe|\blicznik/i],
  ['najem', /najm|najem|odstępn|odstepn|wynajm|wynajem|wynajęci|opłat[ay] za (mieszkanie|lokal)|dla właściciela|\brent\b|basic fee|apartment fee/i],
  ['prad', /prąd|\bprad\b|energi[aęi]|electric/i],
  ['internet', /internet|światłow|swiatlow|telewiz|\btv\b|wi-?fi/i],
  ['gaz', /\bgaz(u|em)?\b|\bgas\b/i],
  ['ogrzewanie', /ogrzew|\bco\b|\bc\.o|mpec|heating/i],
  ['woda', /\bwod[aęyo]|water/i],
  ['smieci', /śmieci|smieci|odpad|garbage/i],
  ['czynsz', /czynsz/i],
  ['cena', /\bcen[aęy]\b|\bkoszt|kwota|opłat[ay]\b|oplat[ay]\b|\bprice\b/i],
];
const MEDIA_SLOWA = [['prąd', /prąd|\bprad\b|energi[aęi]\b|electric/i], ['woda', /\bwod[aęyo]/i], ['ogrzewanie', /ogrzew|\bCO\b|c\.o\./], ['gaz', /\bgaz(u|em)?\b/i],
  ['internet', /internet/i], ['śmieci', /śmieci|\bodpad/i], ['media', /\bmedi(a|ów)\b(?! społ)/i]];
const NAZWY = { najem: 'Najem', adm: 'Czynsz administracyjny', admMedia: 'Czynsz i media', media: 'Media', prad: 'Prąd', internet: 'Internet', gaz: 'Gaz', ogrzewanie: 'Ogrzewanie',
  woda: 'Woda', smieci: 'Śmieci', parking: 'Miejsce postojowe', komorka: 'Komórka lokatorska' };
const klasa = (t) => { for (const [k, r] of KLASY) if (r.test(t)) return k; return null; };
const OPCJA = /opcj|możliw|mozliw|można|mozna|optional|dodatkow(ą|o|e|a)\b|ewentualn|jeśli|w razie|na życzenie/i;
const OPCJA_M = /opcj|możliw|mozliw|optional|ewentualn|na życzenie/i;
const OBOWIAZEK = /obligator|obowiązk|obowiazk|mandatory|konieczn/i;
const OKOLO = /\bok\b|około|okolo|orientac|średnio|zwykle|\+\/-|~|±|szacun|przykład|\bod\b|zaliczk|approx|może|w zależności/i;

const skroty = (l) => l.replace(/\b(ok|ul|al|os|adm|tel|nr|pok|m\.in|tzw|np|mies|godz|maks|min|śr|gen|św|plk|płk|dr|ks|bl|kl|pow)\.(?=[ \d:,)]|$)/gi, '$1')
  .replace(/m-?cz?(?![a-ząęółśżźćń])/gi, 'mies').replace(/\bc\.o\./gi, 'CO').replace(/(\d) ?tys\.? ?(?=zł|pln)/gi, '$1 000 ');
function linie(tekst) {
  const w = [];
  for (const l0 of naTekst(tekst).split('\n')) {
    let buf = '';
    for (const z of skroty(l0).split(/(?<=[^\s\d][.!?;]|\d{3}[.!;]|zł[.;])\s+(?=[\p{Lu}•\-–*])|[;•→|]| \/ (?=\p{Lu})/u)) { buf = (z || '').trim(); if (buf) w.push(buf); }
  }
  return w;
}
// przecinki dzielą tylko poza nawiasami i nie w liczbach
function kawalki(linia) {
  const w = []; let g = 0, b = '';
  linia = linia.replace(/ plus (?=\S)/gi, ' + ').replace(/\(([^()]*)\)/g, (m, x) => (x.match(/\d{2,} ?(?:zł|zl|pln)|\p{L} \d{3,5}(?!\d)/giu) || []).length > 1 && /najem|czynsz/i.test(x) ? `, ${x}` : m).replace(/(?<![\d.,])\d{2,4} ?[-–] ?(\d{2,4}) ?(?=zł|pln)/gi, 'ok $1 ');
  for (let i = 0; i < linia.length; i++) {
    const c = linia[i];
    if ('([{'.includes(c)) g++; if (')]}'.includes(c)) g = Math.max(0, g - 1);
    if (!g && ((c === ',' && linia[i + 1] === ' ') || (c === '+' && linia[i + 1] !== '/'))) { w.push({ t: b, plus: w.plus }); w.plus = c === '+'; b = ''; } else b += c;
  }
  w.push({ t: b, plus: w.plus });
  return w.map((x) => ({ t: x.t.trim(), plus: !!x.plus })).filter((x) => x.t);
}
const RE_KWOTA = /(?<![\d\p{L}/.,]|\d-)(\d{1,3}(?:[ .]\d{3})+|\d{2,5})(?:,(\d{1,2}|-+))?(?:,-)?\s*(zł|zl|pln|złot\w*)(?![\p{L}])/giu;
const RE_GOLA = /(?<![\d\p{L}/.,:-])(\d{1,2}[ .]\d{3}|\d{3,5})(?![\d,.]*\d)(?!\s*(?:m\b|m2|m²|mkw|min|metr|m od|km|w\b|mb|mbit|r\b|rok|%|cm|os|\p{L}{3,}ow))/giu;

function kwotyZ(kaw, golaDozwolona) {
  const w = []; let m;
  RE_KWOTA.lastIndex = 0;
  while ((m = RE_KWOTA.exec(kaw))) w.push({ od: m.index, do: m.index + m[0].length, kwota: tys(m[1]) + (/^\d/.test(m[2] || '') ? Number('0.' + m[2]) : 0) });
  if (!w.length && golaDozwolona) {
    RE_GOLA.lastIndex = 0;
    while ((m = RE_GOLA.exec(kaw))) { const k = tys(m[1]); if (k >= 100 && k <= 30000 && !(k >= 1900 && k <= 2035 && /\b(rok|z|od|w|do)\s*$/i.test(kaw.slice(0, m.index)))) w.push({ od: m.index, do: m.index + m[0].length, kwota: k }); }
  }
  return w;
}
const bezNaw = (s) => s.replace(/\([^)]*\)?/g, ' ');

export function pozycje(tekst) {
  const poz = []; const zuzycie = []; const wCenie = new Set();
  const ls = linie(tekst);
  ls.forEach((linia, nr) => {
    const kaw = kawalki(linia);
    const jestSlowo = klasa(linia) && /czynsz|najem|najm|kaucj|opłat|media|prąd|odstępn|cena|rent|deposit|\+/i.test(linia) || (kaw.some((k) => k.plus) && /\d{3}/.test(linia));
    const formula = kaw.some((k) => k.plus) && kaw.filter((k) => kwotyZ(k.t, jestSlowo).length).length > 1;
    let poprz = null;
    for (const k of kaw) {
      const ile = kwotyZ(k.t, jestSlowo);
      if (!ile.length) {
        const zu = /zuży|zuzy|licznik|rachun|taryf|dodatkowo płat|osobno|wg wsk|consumption/i.test(linia) || k.plus;
        const m = zu && MEDIA_SLOWA.filter(([, r]) => r.test(k.t)).map(([n]) => n);
        if (m?.length && !/w cenie|wliczon|bez dodatk|opomiarow|zawiera|w tym/i.test(k.t) && !/\d{3} ?(zł|pln).*(zawiera|w tym|obejmuj|w skład)|zawiera|obejmuj|w skład/i.test(bezNaw(linia.slice(0, Math.max(0, linia.indexOf(k.t)))))) zuzycie.push(...m);
        continue;
      }
      ile.forEach((a, i) => {
        const przed = k.t.slice(i ? ile[i - 1].do : 0, a.od), po = k.t.slice(a.do, ile[i + 1]?.od ?? k.t.length);
        const pB = bezNaw(przed);
        let kl = klasa(pB), etyk = przed;
        if (!kl || kl === 'cena') { const k2 = klasa(bezNaw(po)) || klasa(po.replace(/w tym.*/i, '')); if (k2 && k2 !== 'cena' && !/w tym|zawiera/i.test(po.slice(0, 14))) { kl = k2; etyk = po; } else if (!kl && k2) kl = k2; }
        if (!kl) kl = klasa(przed);
        // „czynsz adm: ok” w poprzedniej linii, kwota w następnej
        if (!kl && !przed.trim() && i === 0 && kaw[0] === k && nr && !kwotyZ(ls[nr - 1], false).length && ls[nr - 1].length < 70) { kl = klasa(bezNaw(ls[nr - 1])); etyk = ls[nr - 1]; }
        if (kl === 'cena' && /w tym|zawiera|wszystk/i.test(po)) kl = 'razem';
        const caly = k.t;
        const opcja = OBOWIAZEK.test(caly) || OBOWIAZEK.test(linia) ? false : (['parking', 'komorka'].includes(kl) ? OPCJA : OPCJA_M).test(caly.slice(0, a.do + 25)) || (['parking', 'komorka'].includes(kl) && !(formula && !OPCJA.test(caly)));
        poz.push({ k: kl, kwota: zaokr(a.kwota), okolo: OKOLO.test(bezNaw(przed).slice(-40)) || OKOLO.test(etyk.slice(0, 20)), opcja, plus: k.plus || formula, cytat: linia.slice(0, 240), nr, i: poz.length });
      });
    }
    if (/w cenie|wliczon|bez dodatkowych opłat|included/i.test(linia) && !/cenie \d/i.test(linia)) {
      for (const c of kaw.length > 1 ? kaw.map((k) => k.t) : linia.split(/\. /)) if (/w cenie|wliczon|bez dodatkowych opłat/i.test(c)) {
        if (/internet/i.test(c)) wCenie.add('internet'); if (/postojow|parking|garaż/i.test(c)) wCenie.add('miejsce postojowe'); if (/komórk/i.test(c)) wCenie.add('komórka lokatorska');
      }
    }
  });
  return { poz, zuzycie: [...new Set(zuzycie)], wCenie: [...wCenie], ls };
}

function prowizja(ls, poz, najem, portalBez) {
  const linie = ls.filter((l) => /prowizj|wynagrodzeni\w* (dla )?(biur|agencj|pośredni|jednoraz)|wynagrodzenie do biura|commission/i.test(l));
  const nie = /bez (żadnej |dodatkowej )?prowizji|brak prowizji|\b0 ?%|zero prowizji|prowizj\w*[^.\d]{0,12}\b0 ?(zł|pln)|nie pobiera\w* prowizj|no commission|bez\W+(pośredników|pośrednika|opłat)( i|,| oraz) prowizji|bez kosztów prowizji|bez dodatkowych kosztów prowizji|nie płacisz prowizji|bez pośredników i prowizji|prowizji i ukrytych/i;
  const zlo = linie.filter((l) => !nie.test(l) && /\d ?%|miesi|pobiera|płat|wynos|najemc|jednoraz/i.test(l) && !/\d{1,3} ?% nie/i.test(l));
  const bez = linie.find((l) => nie.test(l));
  for (const l of zlo) {
    const p = poz.find((x) => x.k === 'prowizja' && x.cytat === l.slice(0, 240));
    if (p) return { kwota: p.kwota, cytat: p.cytat, sprzeczne: !!bez };
    const pr = [...l.matchAll(/(\d{1,3}) ?%/g)].map((x) => Number(x[1])).filter((x) => x !== 23 && x > 0);
    const vat = /23 ?%|\+ ?vat|plus vat|netto/i.test(l) ? 1.23 : 1;
    if (najem && pr.length) return { kwota: zaokr(najem * pr[0] / 100 * vat), opis: `${pr[0]}% najmu${vat > 1 ? ' + VAT' : ''}`, cytat: l.slice(0, 240), sprzeczne: !!bez };
    if (najem && /jednomiesi|1.?-? ?miesi|równowart|jednego miesi|wysokości .{0,20}czynsz/i.test(l)) return { kwota: zaokr(najem * vat), opis: `miesięczny najem${vat > 1 ? ' + VAT' : ''}`, cytat: l.slice(0, 240), sprzeczne: !!bez };
  }
  if (zlo.length) return { kwota: null, opis: 'jest, kwoty nie podano', cytat: zlo[0].slice(0, 240), sprzeczne: !!bez };
  if (bez) return { kwota: 0, cytat: bez.slice(0, 240) };
  if (portalBez) return { kwota: 0 };
  return null;
}

// portal: { najem, adm, admMedia?, kaucja } — liczby z pól ogłoszenia (pewniejsze niż opis)
export function koszty(tekst, portal = {}) {
  const { poz, zuzycie, wCenie, ls } = pozycje(tekst);
  const pierwszy = (k, w = () => true) => poz.find((p) => p.k === k && w(p));
  let najem = portal.najem || null, najemZ = 'portal', najemC;
  if (!najem) {
    const p = pierwszy('najem', (x) => x.kwota >= 400) || pierwszy('czynsz', (x) => x.kwota >= 800 && poz.some((y) => y !== x && ['adm', 'admMedia', 'media'].includes(y.k)))
      || poz.find((x) => (x.k === 'cena' || x.k === null) && x.kwota >= 800 && x.kwota <= 30000) || (poz.some((x) => x.k === 'czynsz' && x.plus) ? null : pierwszy('czynsz', (x) => x.kwota >= 800));
    if (p) { najem = p.kwota; najemC = p; p.uzyta = true; najemZ = 'opis'; }
  }
  const skl = [];
  const dodaj = (k, kwota, z, p, opcja = false) => skl.push({ k, nazwa: NAZWY[k], kwota, okolo: !!p?.okolo, opcja, z, ...(p ? { cytat: p.cytat } : {}) });
  if (najem) dodaj('najem', najem, najemZ, najemC ? { ...najemC, okolo: false } : null);

  const admOpis = poz.filter((p) => !p.uzyta && p.kwota !== najem && ['adm', 'admMedia', 'czynsz'].includes(p.k) && !p.opcja && p.kwota < (najem || 1e9))[0] || null;
  const MED = ['media', 'prad', 'internet', 'gaz', 'ogrzewanie', 'woda', 'smieci'];
  const med = []; for (const k of MED) { const p = poz.find((x) => x.k === k && !x.opcja && x.kwota <= 2500 && x.kwota >= 10); if (p) med.push(p); }
  // „media 300 zł (prąd 150, woda 150)” – nie liczymy dwa razy
  const og = med.find((p) => p.k === 'media');
  if (og) { const drob = med.filter((p) => p !== og && p.nr === og.nr); if (drob.length && Math.abs(drob.reduce((s, p) => s + p.kwota, 0) - og.kwota) < 6) for (const d of drob) med.splice(med.indexOf(d), 1); }
  const gz = med.find((p) => p.k === 'gaz'), og2 = med.find((p) => p.k === 'ogrzewanie'); if (gz && og2 && gz.kwota === og2.kwota) med.splice(med.indexOf(gz), 1); // ta sama opłata w dwóch językach
  let adm = null; let mediaDoLiczenia = med;
  if (portal.adm) {
    if (admOpis?.k === 'admMedia' && admOpis.kwota > portal.adm) { adm = { k: 'admMedia', kwota: admOpis.kwota, z: 'opis', p: admOpis }; mediaDoLiczenia = []; }
    else if (admOpis && Math.abs(admOpis.kwota - portal.adm) > 1) {
      const n = med.length; let pas = false;
      for (let b = 1; b < 1 << n && !pas; b++) { let s = admOpis.kwota; for (let i = 0; i < n; i++) if (b >> i & 1) s += med[i].kwota; if (Math.abs(s - portal.adm) <= 5) pas = true; }
      adm = pas ? { k: 'adm', kwota: admOpis.kwota, z: 'opis', p: admOpis } : { k: 'adm', kwota: portal.adm, z: 'portal', inaczej: admOpis };
    } else {
      // samo „media 700 zł” w opisie = to samo, co pole „czynsz dodatkowo” na portalu
      const tenSam = med.find((p) => Math.abs(p.kwota - portal.adm) <= 1);
      if (tenSam) mediaDoLiczenia = med.filter((p) => p !== tenSam);
      const zamiast = !admOpis && !tenSam && med.length > 1 && Math.abs(med.reduce((s, p) => s + p.kwota, 0) - portal.adm) <= 5;
      if (!zamiast) adm = { k: 'adm', kwota: portal.adm, z: 'portal', p: admOpis || tenSam || null };
    }
  } else if (admOpis) { adm = { k: admOpis.k === 'admMedia' ? 'admMedia' : 'adm', kwota: admOpis.kwota, z: 'opis', p: admOpis }; }
  if (adm) { dodaj(adm.k, adm.kwota, adm.z, adm.p); if (adm.inaczej) skl.at(-1).uwaga = `W opisie: ${adm.inaczej.cytat}`; }
  // „250 zł (1 osoba) / 300 zł (2 osoby)” – liczymy dla dwojga
  const dwoje = adm && ls.map((l) => [l, /(\d{2,4}) ?(?:zł|pln)\S* ?\(?(?:dla |przy )?(?:1|jedn\p{L}*) os\p{L}*\)?.{0,12}?(\d{2,4}) ?(?:zł|pln)\S* ?\(?(?:dla |przy )?(?:2|dw\p{L}*) os/iu.exec(l)]).find(([l, m]) => m && ['adm', 'czynsz', 'admMedia'].includes(klasa(bezNaw(l))));
  if (dwoje && Number(dwoje[1][1]) === Math.round(adm.kwota)) Object.assign(skl.at(-1), { kwota: Number(dwoje[1][2]), uwaga: 'Policzone dla 2 osób.', cytat: dwoje[0].slice(0, 240) });
  for (const p of mediaDoLiczenia) dodaj(p.k, p.kwota, 'opis', p);
  for (const k of ['parking', 'komorka']) {
    const p = poz.find((x) => x.k === k && !x.opcja && x.kwota <= 900 && x.kwota >= 20) || poz.find((x) => x.k === k && x.kwota <= 900 && x.kwota >= 20);
    if (p && !(wCenie.includes('miejsce postojowe') && k === 'parking' && p.opcja && false)) dodaj(k, p.kwota, 'opis', p, p.opcja);
  }
  const licz = skl.filter((s) => !s.opcja);
  const razem = najem ? zaokr(licz.reduce((s, x) => s + x.kwota, 0)) : null;
  const maja = new Set(licz.map((s) => s.k));
  let dolicz = zuzycie.filter((z) => !(z === 'prąd' && maja.has('prad')) && !(z === 'internet' && (maja.has('internet') || wCenie.includes('internet'))) && !(z === 'media' && (maja.has('media') || maja.has('admMedia')))
    && !(maja.has('media') && z !== 'internet') && !(z === 'woda' && maja.has('woda')) && !(z === 'gaz' && maja.has('gaz')) && !(z === 'ogrzewanie' && maja.has('ogrzewanie')) && !(z === 'śmieci' && maja.has('smieci')));
  if (dolicz.length > 1) dolicz = dolicz.filter((z) => z !== 'media');
  const podane = poz.find((p) => p.k === 'razem' && p.kwota >= (najem || 500) && p.kwota <= 40000);

  // kaucja
  let kaucja = null;
  const kO = pierwszy('kaucja', (x) => x.kwota >= 300);
  if (portal.kaucja) kaucja = { kwota: portal.kaucja, z: 'portal' };
  else if (kO) kaucja = { kwota: kO.kwota, z: 'opis', cytat: kO.cytat };
  else {
    const l = ls.find((x) => /kaucj/i.test(x) && /miesi/i.test(x));
    if (l && najem) { const m = /(\d)(?:,(\d))?.?-? ?(?:krotn|miesi)/i.exec(l); const n = /dwu|dwóch/i.test(l) ? 2 : /półtora/i.test(l) ? 1.5 : m ? Number(m[1] + (m[2] ? '.' + m[2] : '')) : 1; if (n > 0 && n <= 6) kaucja = { kwota: zaokr(najem * n), z: 'opis', cytat: l.slice(0, 240) }; }
    else if (!l) { const b = ls.find((x) => /bez kaucji|brak kaucji/i.test(x)); if (b) kaucja = { kwota: 0, z: 'opis', cytat: b.slice(0, 240) }; }
  }
  const prow = prowizja(ls, poz, najem, portal.bezProwizji);
  const start = razem && kaucja?.kwota != null ? zaokr(razem + kaucja.kwota + (prow?.kwota || 0)) : null;
  return { skladniki: skl, razem: razem ?? podane?.kwota ?? null, okolo: licz.some((s) => s.okolo), dolicz, wCenie, podaneRazem: podane && razem && Math.abs(podane.kwota - razem) > 5 ? { kwota: podane.kwota, cytat: podane.cytat } : null, kaucja, prowizja: prow, start };
}

// ---------- fakty z opisu ----------
const DZIELNICE = ['Stare Miasto', 'Kazimierz', 'Grzegórzki', 'Prądnik Czerwony', 'Prądnik Biały', 'Krowodrza', 'Bronowice', 'Zwierzyniec', 'Dębniki', 'Łagiewniki', 'Borek Fałęcki', 'Swoszowice', 'Podgórze Duchackie',
  'Bieżanów', 'Prokocim', 'Stare Podgórze', 'Podgórze', 'Czyżyny', 'Mistrzejowice', 'Bieńczyce', 'Wzgórza Krzesławickie', 'Nowa Huta', 'Zabłocie', 'Ruczaj', 'Kliny', 'Płaszów', 'Olsza', 'Azory', 'Kleparz', 'Salwator', 'Łobzów',
  'Kurdwanów', 'Wola Duchacka', 'Ludwinów', 'Zakrzówek', 'Górka Narodowa', 'Krowodrza Górka', 'Dąbie', 'Kobierzyn', 'Skotniki', 'Wola Justowska', 'Bonarka', 'Żabiniec', 'Rakowice', 'Ugorek', 'Tonie', 'Opatkowice', 'Rybitwy', 'Podwawelskie', 'Wieliczka', 'Skawina', 'Zielonki', 'Zabierzów'];
const bezOg = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
const LICZEBNIKI = { jedno: 1, dwu: 2, trzy: 3, cztero: 4, pięcio: 5 };
const PIETRA = [['pierwsz', 1], ['drug', 2], ['trzeci', 3], ['czwart', 4], ['piąt', 5], ['szóst', 6], ['siódm', 7], ['ósm', 8], ['dziewiąt', 9], ['dziesiąt', 10]];
// „przy ul. Wrocławskiej” → „Wrocławska” (tylko nazwy jednowyrazowe)
const mianownik = (n) => / /.test(n) ? n : n.replace(/([sc]k)iej$/, '$1a').replace(/([gk])iej$/, '$1a').replace(/([^gk])iej$/, '$1ia').replace(/([^i])ej$/, '$1a');
const bezKrzyku = (n) => n === n.toUpperCase() && n.length > 3 ? n.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (x) => x.toUpperCase()).replace(/\b(Ii|Iii)\b/g, (x) => x.toUpperCase()) : n;
export function fakty(tytul, tekst) {
  const c = naTekst(`${tytul || ''}\n${tekst || ''}`); const f = {};
  let m = /(?<![\d,.])(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:m2|m²|m ?kw|mkw|metr\w* kw|metr[oó]w|m(?=[\s,.]))/i.exec(c); if (m) { const n = Number(m[1].replace(',', '.')); if (n >= 10 && n <= 400) f.metraz = n; }
  m = /(?<!\d)([1-6])[ -]*(?:osobn\w* |oddzieln\w* )?pok(?:oj|ó|\b)/i.exec(c) || /(jedno|dwu|trzy|cztero|pięcio)[ -]?pokoj/i.exec(c) || /(?<!\d)([1-6])[ -]room/i.exec(c);
  if (m) f.pokoje = Number(m[1]) || LICZEBNIKI[m[1].toLowerCase()]; else if (/kawalerk|\bstudio\b/i.test(c)) f.pokoje = 1;
  m = /(?<!\d)(\d{1,2})\.?(?:-?(?:szym|gim|cim|tym|ym|im))? ?(?:pi[eę]tr|p\.)/i.exec(c) || /pi[eę]tro:? ?(\d{1,2})/i.exec(c);
  if (m) f.pietro = Number(m[1]); else { const p = PIETRA.find(([s]) => new RegExp(`${s}\\p{L}* pi[eę]tr`, 'iu').test(c)); if (p) f.pietro = p[1]; else if (/(na|wysoki\w*|niski\w*) parter/i.test(c)) f.pietro = 0; }
  m = /(?:pi[eę]tro:? ?|p\. ?)?\d{1,2} ?(?:\/|z) ?(\d{1,2}) ?(?:pi[eę]t|kondyg)/i.exec(c); if (m) f.pieter = Number(m[1]);
  const uRe = /(?<!\p{L})([Uu][Ll]\.?|[Uu]lic[ayęi]|[Aa][Ll]\.|[Aa]lej[aię]|[Oo]s\.|[Oo]siedl[eua]|[Pp]l\.) *((?:(?:gen|ks|dr|płk|pplk|prof|bp|św|kard|mjr|rtm|inż)\.? )*(?:(?:\p{Lu}\p{Ll}{0,2}\. ?)+(?=\p{Lu}\p{Ll})\p{Lu}[\p{L}-]*|\p{Lu}[\p{L}-]*|\d+ (?=\p{Lu}))(?: (?:\p{Lu}[\p{L}-]+|[A-E](?![\p{L}\d])|i(?= \p{Lu})|\d+-go))*)(?: (\d{1,3}[a-zA-Z]?)(?!\d)(?![\d/ ]*(?:m|zł|pok|\p{L}{2})))?/gu;
  const ulice = [...c.matchAll(uRe)].filter((x) => !/(obok|blisko|pobliżu|niedaleko|skrzyżowani\p{L}*|róg|rogu|do|od|okolic\p{L}*|przystan\p{L}*|pętl\p{L}*|bliskoś\p{L}*|m do|wzdłuż|między|biuro\p{L}*|siedzib\p{L}*)[ :,(]*(z |na |przy )?$/iu.test(c.slice(Math.max(0, x.index - 32), x.index)));
  m = ulice.find((x) => x[3]) && ulice[0] && ulice.find((x) => x[3] && x[2].slice(0, 5).toLowerCase() === ulice[0][2].slice(0, 5).toLowerCase()) || ulice[0];
  if (m) f.ulica = (/^os/i.test(m[1]) ? 'os. ' : /^al/i.test(m[1]) ? 'al. ' : /^pl/i.test(m[1]) ? 'pl. ' : 'ul. ') + mianownik(bezKrzyku(m[2].replace(/[.\s-]+$/, ''))) + (m[3] ? ' ' + m[3] : '');
  const cb = bezOg(c); let naj = null; for (const d of DZIELNICE) { const i = cb.search(new RegExp(`(?<![a-z])${bezOg(d).replace(/a$/, '[aeiy]?').replace(/y$/, '(y|ach)?')}`)); if (i >= 0 && (!naj || i < naj.i)) naj = { d, i }; } if (naj) f.dzielnica = naj.d;
  if (/(bez|brak|zakaz|nie\w*) (\w+ )?(zgody na )?zwierz|zwierz\p{L}*:? ?(są |sa )?(nie\b|nieakcept|nie akcept|wykluczon)|no pets/iu.test(c)) f.zwierzeta = 'nie';
  else if (/zwierz\p{L}*( domowe)?:? ?(-|–)? ?(są |sa )?(u nas )?(ok\b|tak\b|akcept|mile|dozwol|możliw)|akcept\p{L}* (najemców ze )?(psy|koty|zwierz)|przyjazn\p{L}* zwierz|pet.?friendly|pets (ok|allowed|welcome)/iu.test(c)) f.zwierzeta = 'tak';
  else if (/zwierz\p{L}*( domowe)?:? ?(-|–)? ?(do uzgodn|do ustal|do rozmowy|po uzgodn)/iu.test(c)) f.zwierzeta = 'do uzgodnienia';
  m = /(?:dost[eę]pn\p{L}*|woln[ey]|od dnia|wprowadz\p{L}*|najem|wynajmę|mieszkanie) (?:już )?od:? ?(?:dnia )?(\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?|\d{1,2} (?:stycz|lut|mar|kwie|maj|czerw|lip|sierp|wrze|paźdz|listop|grud)\p{L}*(?: \d{4})?|(?:pocz\p{L}* |połowy |końca )?(?:stycz|lut|mar[ck]|kwie|maja|czerw|lip|sierp|wrze|paźdz|listop|grud)\p{L}*(?: \d{4})?|zaraz)/iu.exec(c);
  if (m) f.od = m[1]; else if (/od zaraz|available (now|immediately)|od ręki/i.test(c)) f.od = 'zaraz';
  if (/okazjonaln/i.test(c)) f.okazjonalny = true;
  m = /(?:minimum|min\.?|co najmniej|okres\p{L}*[^.\n]{0,25}?) ?(\d{1,2}|rok|roku|pół roku) ?(?:miesi|mies|m-c)?/iu.exec(c.split('\n').find((l) => /najm|umow|okres|najem/i.test(l) && /(min|najmn)\p{L}*\.? ?(\d{1,2} ?mies|rok|pół)/iu.test(l)) || '');
  if (m) f.minOkres = /rok/.test(m[1]) ? (/pół/.test(m[1]) ? '6 miesięcy' : '12 miesięcy') : Number(m[1]) >= 1 && Number(m[1]) <= 36 ? `${m[1]} mies.` : undefined;
  if (/licencj\p{L}* zawodow|pośrednik\p{L}* odpowiedzialn|charakter\p{L}* informacyjn\p{L}* .{0,80}kodeksu|umow\p{L}* pośrednictwa|prowizj\p{L}* biura/iu.test(c)) f.kto = 'biuro';
  else if (/bezpośrednio od właścic|od właściciela|bez pośredni|właściciel\p{L}* wynajm|ogłoszenie prywatne|ofert\p{L}* (prywatn|bezpośredni)|\bbezpośrednio\b/iu.test(c)) f.kto = 'właściciel';
  else if (/biur\p{L}* nieruchomości/iu.test(c)) f.kto = 'biuro';
  const tel = [...c.matchAll(/(?<![\d/])(?:\+?48[ -]?)?([4-8]\d{2})[ -.]?(\d{3})[ -.]?(\d{3})(?![\d/])/g)].map((x) => `${x[1]} ${x[2]} ${x[3]}`); if (tel.length) f.telefon = tel[0];
  const u = []; const ma = (n, r, nie) => { const l = c.split(/[\n.;]/).find((x) => r.test(x)); if (l && !(nie && nie.test(l))) u.push(n); };
  ma('klimatyzacja', /klimatyz|\bklima\b|\ba\/c\b/i, /bez klim|brak klim/i); ma('balkon', /balkon/i, /bez balk|brak balk|zakaz/i); ma('taras', /\btaras/i); ma('loggia', /loggi/i); ma('ogródek', /ogródek|ogródk/i, /działk|ROD/i);
  ma('winda', /\bwind[aąęy]/i, /bez wind|brak wind/i); ma('zmywarka', /zmywark|dishwasher/i, /bez zmyw|brak zmyw/i); ma('pralka', /\bpralk|pralko-/i, /bez pral|brak pral|miejsce na pral/i); ma('piekarnik', /piekarnik/i, /bez piek|brak piek/i);
  ma('garaż', /garaż/i, /brak|bez garaż/i); ma('komórka lokatorska', /komórk\p{L}* lokat|\bpiwnic/iu, /brak|bez kom/i); ma('umeblowane', /umeblowan|w pełni wyposaż/i, /nieumeblowan|bez mebli/i); ma('osobna kuchnia', /(osobn|oddzieln|oddzieloną|widn)\p{L}* kuchni/iu);
  f.udogodnienia = u;
  return f;
}
