// Gniazdo — samo szuka nowych ofert. Czyta zwykłe listy wyników portali (rzadko, po jednej stronie naraz),
// nowe ogłoszenia czyta w całości, liczy pełny koszt i zostawia tylko pasujące.
// Nie obchodzi blokad: gdy portal odmówi, robi przerwę. Omija adresy, których portal nie chce w robots.txt.
import { pobierz, czytaj, kluczZ, portalZ, nuxt, jsonLd, BladCzytania } from './czytnik.mjs';
import { naTekst, liczba } from './koszty.mjs';

const MIN = 60e3, GODZ = 60 * MIN;
// cztery szukania: mieszkania i domy na wynajem oraz mieszkania i domy do kupienia
export const KATEGORIE = {
  nm: { dzial: 'najem', typ: 'mieszkanie', domyslne: { wl: true, budzet: 4500, maks: 5000, metraz: 43, pokoje: null } },
  nd: { dzial: 'najem', typ: 'dom', domyslne: { wl: true, budzet: 7000, maks: 7000, metraz: 43, pokoje: null, km: 20 } },
  zd: { dzial: 'zakup', typ: 'dom', domyslne: { wl: true, budzet: 1e6, maks: 1e6, metraz: 43, pokoje: null, km: 20 } },
  zm: { dzial: 'zakup', typ: 'mieszkanie', domyslne: { wl: true, budzet: 1e6, maks: 1e6, metraz: 43, pokoje: null } },
};
export const DOMYSLNE = KATEGORIE.nm.domyslne;
export const katZ = (dzial, typ) => (dzial === 'zakup' ? 'z' : 'n') + (typ === 'dom' ? 'd' : 'm');
const str = (n, znak, jak = 'page=') => n > 1 ? znak + jak + n : '';
const OTODOM = (co) => (n, u) => `https://www.otodom.pl/pl/wyniki/${co}/malopolskie/krakow/krakow/krakow?${/dom$/.test(co) ? 'distanceRadius=25&' : ''}priceMax=${u.maks}&areaMin=${Math.floor(u.metraz)}&by=LATEST&direction=DESC${str(n, '&')}`;
const OLX = (co, dom) => (n, u) => `https://www.olx.pl/nieruchomosci/${co}/krakow/?${dom ? 'search%5Bdist%5D=30&' : ''}search%5Border%5D=created_at:desc&search%5Bfilter_float_price:to%5D=${u.maks}&search%5Bfilter_float_m:from%5D=${Math.floor(u.metraz)}${str(n, '&')}`;
const stala = (a, jak) => (n) => a + (jak && n > 1 ? jak + n : '');
// co ile sprawdzać, ile stron za każdym razem i ile przy pierwszym szukaniu; „nm” zostaje przy dawnych nazwach w bazie
const z = (kat, portal, co, stron, start, ...adresy) => adresy.map((adres, i) => ({ id: kat === 'nm' ? portal : `${portal}.${kat}${i || ''}`, portal, kat, co: co * MIN, stron, start, adres }));
const NO = 'nieruchomosci-online.pl', DP = 'https://www.domiporta.pl', MZ = 'https://www.morizon.pl', GR = 'https://gratka.pl/nieruchomosci', AD = 'https://adresowo.pl';
export const LISTY = [
  ...z('nm', 'olx', 10, 1, 2, OLX('mieszkania/wynajem')), ...z('nm', 'otodom', 10, 1, 2, OTODOM('wynajem/mieszkanie')), ...z('nm', 'gratka', 30, 1, 1, stala(GR + '/mieszkania/krakow/wynajem')),
  ...z('nm', 'morizon', 30, 2, 2, stala(MZ + '/do-wynajecia/mieszkania/krakow/', '?page=')), ...z('nm', 'nonline', 30, 2, 2, stala(`https://krakow.${NO}/mieszkania,wynajem/`, '?p=')),
  ...z('nm', 'domiporta', 30, 2, 2, stala(DP + '/mieszkanie/wynajme/malopolskie/krakow', '?PageNumber=')), ...z('nm', 'adresowo', 30, 2, 2, stala(AD + '/mieszkania-wynajem/krakow/', '_l')),

  ...z('nd', 'olx', 30, 1, 3, OLX('domy/wynajem', 1)), ...z('nd', 'otodom', 30, 1, 3, OTODOM('wynajem/dom')), ...z('nd', 'gratka', 60, 1, 1, stala(GR + '/domy/krakow/wynajem')),
  ...z('nd', 'morizon', 60, 1, 2, ...['krakow', 'krakowski', 'wielicki'].map((x) => stala(`${MZ}/do-wynajecia/domy/${x}/`, '?page='))),
  ...z('nd', 'nonline', 60, 1, 2, ...['krakow', 'wieliczka', 'skawina', 'zabierzow'].map((x) => stala(`https://${x}.${NO}/domy,wynajem/`, '?p='))),
  ...z('nd', 'domiporta', 60, 1, 2, ...['krakow', 'krakowski', 'wielicki'].map((x) => stala(`${DP}/dom/wynajme/malopolskie/${x}`, '?PageNumber='))), ...z('nd', 'adresowo', 60, 1, 1, stala(AD + '/domy-wynajem/krakow/')),

  ...z('zd', 'olx', 300, 3, 6, OLX('domy/sprzedaz', 1)), ...z('zd', 'otodom', 300, 3, 8, OTODOM('sprzedaz/dom')), ...z('zd', 'gratka', 300, 1, 1, ...['krakow', 'powiat-krakowski', 'powiat-wielicki'].map((x) => stala(`${GR}/domy/${x}`))),
  ...z('zd', 'morizon', 300, 2, 3, ...['krakow', 'krakowski', 'wielicki'].map((x) => stala(`${MZ}/domy/${x}/`, '?page='))),
  ...z('zd', 'nonline', 300, 2, 3, ...['krakow', 'wieliczka', 'skawina', 'zabierzow'].map((x) => stala(`https://${x}.${NO}/domy,sprzedaz/`, '?p='))),
  ...z('zd', 'domiporta', 300, 2, 3, ...['krakow', 'krakowski', 'wielicki'].map((x) => stala(`${DP}/dom/sprzedam/malopolskie/${x}`, '?PageNumber='))), ...z('zd', 'adresowo', 300, 1, 2, ...['krakow', 'powiat-krakowski'].map((x) => stala(`${AD}/domy/${x}/`, '_l'))),

  ...z('zm', 'olx', 300, 4, 5, OLX('mieszkania/sprzedaz')), ...z('zm', 'otodom', 300, 5, 8, OTODOM('sprzedaz/mieszkanie')), ...z('zm', 'gratka', 300, 1, 1, stala(GR + '/mieszkania/krakow')),
  ...z('zm', 'morizon', 300, 3, 4, stala(MZ + '/mieszkania/krakow/', '?page=')), ...z('zm', 'nonline', 300, 3, 4, stala(`https://krakow.${NO}/mieszkania,sprzedaz/`, '?p=')),
  ...z('zm', 'domiporta', 300, 2, 3, stala(DP + '/mieszkanie/sprzedam/malopolskie/krakow', '?PageNumber=')), ...z('zm', 'adresowo', 300, 2, 3, stala(AD + '/mieszkania/krakow/', '_l')),
];
const NAZWY = { olx: 'OLX', otodom: 'Otodom', gratka: 'Gratka', morizon: 'Morizon', nonline: 'Nieruchomości-online', domiporta: 'Domiporta', adresowo: 'Adresowo' };
export const PORTALE = Object.entries(NAZWY).map(([id, nazwa]) => ({ id, nazwa }));

// ---------- lista wyników → [{ url, cena, metraz, tytul }] ----------
export function zListy(h, id) {
  const w = []; const dodaj = (url, cena, metraz, tytul) => { if (url) w.push({ url: String(url).split(/[?#]/)[0], cena: liczba(cena) || null, metraz: liczba(metraz) || null, tytul: tytul || '' }); };
  if (id === 'olx') { const m = /__PRERENDERED_STATE__\s*=\s*("(?:[^"\\]|\\.)*")/.exec(h); for (const a of (m && JSON.parse(JSON.parse(m[1])).listing?.listing?.ads) || []) if (a.price?.regularPrice?.currencyCode === 'PLN' || !a.price?.regularPrice) dodaj(a.url, a.price?.regularPrice?.value, a.params?.find((x) => x.key === 'm')?.normalizedValue, a.title); }
  else if (id === 'otodom') { const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(h); for (const a of (m && JSON.parse(m[1]).props?.pageProps?.data?.searchAds?.items) || []) if (a.slug) dodaj('https://www.otodom.pl/pl/oferta/' + a.slug, a.totalPrice?.currency === 'PLN' ? a.totalPrice.value : null, a.areaInSquareMeters, a.title); }
  else if (id === 'gratka' || id === 'morizon') {
    const r = nuxt(h), byly = new Set(); const host = id === 'gratka' ? 'https://gratka.pl' : 'https://www.morizon.pl';
    (function idz(o, g) { if (!o || typeof o !== 'object' || g > 9 || byly.has(o)) return; byly.add(o); if (o.idOnFrontend && o.url && o.price !== undefined) return dodaj(new URL(o.url, host).href, o.price?.currency === 'PLN' ? o.price.amount : null, o.area, o.title); for (const k in o) idz(o[k], g + 1); })(r?.data, 0);
  } else if (id === 'nonline' || id === 'domiporta') {
    for (const x of jsonLd(h)) {
      if (id === 'nonline' && x['@type'] === 'Offer' && /\/\d{5,}\.html$/.test(x.url || '')) dodaj(x.url, x.price, x.itemOffered?.floorSize?.value, x.name);
      if (id === 'domiporta' && [x['@type']].flat().includes('RealEstateListing') && /\/\d{6,}$/.test(x.url || '')) dodaj(x.url, x.offers?.price, x.offers?.itemOffered?.floorSize?.value, x.name);
    }
  } else if (id === 'adresowo') for (const c of h.split(/data-offer-card/).slice(1)) { const u = /href="(\/o\/[a-z0-9-]+)"/.exec(c)?.[1]; if (!u) continue; const t = naTekst(c.slice(0, 12000)).replace(/\s+/g, ' '); dodaj('https://adresowo.pl' + u, /(\d{1,3}(?: \d{3})+|\d{3,5}) ?zł/.exec(t)?.[1], /(\d+(?:[.,]\d+)?) ?m²/.exec(t)?.[1], ''); }
  return w.filter((x, i) => w.findIndex((y) => y.url === x.url) === i);
}

// ---------- miejsce do pracy i prowadzenie firmy ----------
const zdania = (t) => String(t || '').split(/\n|(?<=[.!?;])(?<!\bok\.)\s+/).map((x) => x.trim()).filter(Boolean);
const USLUGI = /gabinet\p{L}* (spa\b|lekar|kosmet|stomat|denty|weteryn|fizjo|masaż|odnow|urod|medy)|(blisko|obok|pobliżu|sąsiedztw|okolic\p{L}*|w budynku|na parterze)[^.]{0,60}(gabinet|biur)/iu;
const PRACA = [
  ['gabinet', /\bgabinet(?!\p{L}*\s+(lekar|kosmet))|home[ -]?office|domow\p{L}* biur|pok[oó]j\p{L}* (biurow|do pracy)|\bstudy room\b/iu],
  ['miejsce do pracy', /(miejsc\p{L}*|kąci\p{L}*|kąt|stref\p{L}*|przestrze\p{L}*|stanowisk\p{L}*|wnęk\p{L}*|części?ą?|jadaln\p{L}*)[^.\n]{0,40}?(do|na|dla) (\p{L}+ )?(prac(y|ę)(?!\p{L})|nauki|biurk\p{L}*)|biurk\p{L}*[^.\n]{0,20} do pracy|dedicated work ?space|working area|(przestrze|układ|pok[oó]j|sypialni|miejsc)\p{L}*[^.\n]{0,60}prac\p{L}* zdaln/iu],
];
const NIE_PRACA = /^okolic|spokój osob|światłow|internet|wi-?fi|drukow|co-?working|mieszkańc\p{L}* (mają|korzyst)|części wspóln|sal[ai] multimed|dojazd|osób pracując|osoby pracując|ludzi pracuj/iu;
const FIRMA = /działalnoś\p{L}* gospodarcz|prowadz\p{L}* (firm|działalnoś)|rejestr\p{L}* (firm|działalnoś)|adres\p{L}* firm|zarejestrowa\p{L}* (firm|działalnoś)|wynaj\p{L}* na (firmę|biuro)|na (biuro|cele biurowe)|(pod|na) działalnoś|działalnoś\p{L}* (biurow|usług)|nadaje się na biuro|(wyłącznie|tylko|jedynie) (na |w |do )?cel\p{L}* mieszk/iu;
export function praca(d) {
  const w = {}; const z = zdania(`${d.tytul || ''}\n${d.opis || ''}`); const krotko = (s, r) => { s = s.replace(/^[^\p{L}\d]+/u, ''); if (s.length <= 150) return s; const i = Math.max(0, (r.exec(s)?.index || 0) - 40); const k = s.slice(i, i + 140); return (i ? '…' + k.replace(/^\S*\s+/, '') : k).replace(/\s+\S*$/, '') + '…'; };
  for (const [co, r] of PRACA) { const c = z.find((x) => r.test(x) && !USLUGI.test(x) && !(co === 'gabinet' ? /światłow|co-?working|multimed/i : NIE_PRACA).test(x) && !/(brak|bez|nie ma) (biurk|miejsca do pracy|gabinet)/i.test(x)); if (c) { Object.assign(w, { moc: 2, co, cytat: krotko(c, r) }); break; } }
  if (!w.moc && d.pokoje >= 3 && d.typ !== 'dom' && d.dzial !== 'zakup') Object.assign(w, { moc: 1, co: `${d.pokoje}\u00a0${d.pokoje < 5 ? 'pokoje' : 'pokoi'}, jeden może być gabinetem` });
  if (!w.moc) { const r = /(?<!reception )(\bbiurk[oaiu]\p{L}*|\bdesk\b)/iu, c = z.find((x) => r.test(x) && !/reception|jako biurk|doposaż|brak|recepcj/i.test(x)); if (c) Object.assign(w, { moc: .5, co: 'jest biurko', cytat: krotko(c, r) }); }
  const f = d.dzial !== 'zakup' && z.find((x) => FIRMA.test(x) && !/(w|od|przez) (ramach|przedsiębior)|kodeks|pośrednictw|ubezpiecz/i.test(x));
  if (f) { if (/(\bbez\b|\bnie\b|brak|zakaz|wyklucz|(wyłącznie|tylko|jedynie) (na |w |do )?cel\p{L}* mieszk|na biuro: nie|niemożliw)/iu.test(f)) w.firma = 'nie'; else if (/możliw|można|zgod|dopuszcz|akcept|idealn|nadaje|odpowiedni|świetn|pod działaln|również|także|\bna (biuro|firmę|cele)/iu.test(f)) w.firma = 'tak'; if (w.firma) w.firmaCytat = krotko(f, FIRMA); }
  return Object.keys(w).length ? w : null;
}

// ---------- czy pasuje ----------
export function pasuje(d, u, kat = 'nm') {
  const t = d.tytul || '', r = d.koszty.razem, K = KATEGORIE[kat], dom = K.typ === 'dom', zakup = K.dzial === 'zakup';
  if ((d.dzial || 'najem') !== K.dzial || /^\W*(szukam|poszukuj|zamieni|kupi)/i.test(t)) return 'nie to';
  if ((d.typ || 'mieszkanie') !== K.typ) return 'inny typ';
  if (d.zmienione && Date.now() - new Date(d.zmienione) > 183 * 24 * GODZ) return 'stare'; // porzucone ogłoszenia sprzed miesięcy
  if (!dom && d.miasto && !/krak/i.test(d.miasto)) return 'poza Krakowem';
  if (dom && d.odKrakowa != null && d.odKrakowa > u.km) return 'za daleko';
  if (d.metraz && d.metraz < u.metraz) return 'za małe'; if (u.pokoje && d.pokoje && d.pokoje < u.pokoje) return 'za mało pokoi';
  if (zakup) { const s = d.zakup || {}; if (!r || r < 1e5) return 'bez ceny'; if (r > u.maks) return 'za drogie'; if (s.stan === 'remont') return 'do remontu'; if (s.udzialy || /partycypac|\bTBS\b|^\W*działk|do rozbiórki|do wyburzenia/iu.test(t)) return 'nie to'; return null; }
  if (/^\W*(wynajm\p{L}+ |do wynajęcia |wolny |przytulny |duży |mały )*(pok[oó]j|pokoik|łóżko|miejsce w pokoju)(?! z (kuchni|aneks))\b/iu.test(t) || /(?:zł|pln)\s*(?:\/|za|na)\s*(?:dob[ęa]|noc)|wynajem na doby/i.test(`${t} ${d.opis || ''}`)) return 'pokój albo doby';
  if (dom && ((r && r < 1500) || /krótkoterminow|wypoczyn|na doby|wakac|sylwest|kwater|pracowni[ck]|(?<![\d-])([5-9]|\d\d)(-\d+)?[ -]?(os[oó]b|os\b|ludzi|miejsc(?! (park|post|garaż)))/iu.test(t))) return 'pokój albo doby';
  return r && r > u.maks ? 'za drogie' : null;
}

// ---------- praca w tle ----------
const godzina = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
export function uruchomSzukanie({ db, ust, ustaw, J, dodaj, znane, goniec }) {
  db.exec("CREATE TABLE IF NOT EXISTS widziane (klucz TEXT PRIMARY KEY, portal TEXT NOT NULL, url TEXT NOT NULL, cena REAL, wynik TEXT NOT NULL, proby INTEGER NOT NULL DEFAULT 0, kiedy INTEGER NOT NULL)");
  try { db.exec("ALTER TABLE widziane ADD COLUMN kat TEXT NOT NULL DEFAULT 'nm'"); } catch { /* już jest */ }
  const klU = (kat) => kat === 'nm' ? 'szukam' : 'szukam.' + kat;
  const ustawienia = (kat = 'nm') => ({ ...KATEGORIE[kat].domyslne, ...J(ust(klU(kat)), {}) }); const stany = () => J(ust('portale'), {}); const stan = (id, zm) => { const s = stany(); s[id] = { ...s[id], ...zm }; ustaw('portale', JSON.stringify(s)); };
  const czeka = (kat) => (kat ? db.prepare("SELECT COUNT(*) n FROM widziane WHERE wynik = 'czeka' AND kat = ?").get(kat) : db.prepare("SELECT COUNT(*) n FROM widziane WHERE wynik = 'czeka'").get()).n; const koniec = (k, w) => db.prepare('UPDATE widziane SET wynik = ?, kiedy = ? WHERE klucz = ?').run(w, Date.now(), k);
  // odmowa dotyczy całego portalu, więc przerwę mają wszystkie jego listy
  const przerwa = (id, e) => { const n = Math.min(6, (stany()[id]?.odmowy || 0) + 1); stan(id, { odmowy: n, pauza: Date.now() + 2 ** (n - 1) * 2 * GODZ, blad: 'Portal chwilowo nie wpuszcza serwera. Spróbuję później.' }); console.log(`[szukanie] ${id}: przerwa (${e})`); };

  async function przejrzyj(p) {
    const u = ustawienia(p.kat), s = stany()[p.id] || {}; const pierwszy = !s.byl, stron = pierwszy ? p.start : p.stron, zakup = KATEGORIE[p.kat].dzial === 'zakup'; let ile = 0;
    stan(p.id, { nast: Date.now() + Math.min(p.co, 30 * MIN) }); // gdyby coś przerwało, wróci szybciej
    for (let n = 1; n <= stron; n++) {
      let l; try { const r = await pobierz(p.adres(n, u)); if ([401, 403, 405, 429, 503].includes(r.status)) return przerwa(p.portal, r.status); l = r.status === 200 ? zListy(r.html, p.portal) : []; }
      catch (e) { stan(p.id, { blad: e instanceof BladCzytania ? e.message : 'Nie udało się odczytać listy ogłoszeń.' }); if (!(e instanceof BladCzytania)) console.error('[szukanie]', p.id, e); return; }
      if (!l.length) { if (n === 1 && ['nm', 'zm', 'zd'].includes(p.kat)) { stan(p.id, { blad: 'Nie udało się odczytać listy ogłoszeń.' }); console.log(`[szukanie] ${p.id}: pusta lista`); return; } break; }
      ile += l.length; let nowych = 0;
      for (const x of l) {
        const k = kluczZ(x.url); if (znane(k)) continue; const byl = db.prepare('SELECT * FROM widziane WHERE klucz = ?').get(k);
        const zly = (x.cena && x.cena > u.maks) || (x.metraz && x.metraz < u.metraz) || (zakup && x.cena && x.cena < 1e5);
        // raz odrzucone wraca tylko wtedy, gdy staniało
        if (byl) { if (byl.wynik === 'nie' && byl.kat === p.kat && x.cena && byl.cena && x.cena < byl.cena && !zly) db.prepare("UPDATE widziane SET wynik = 'czeka', cena = ?, proby = 0 WHERE klucz = ?").run(x.cena, k); continue; }
        db.prepare('INSERT INTO widziane (klucz, portal, url, cena, wynik, kiedy, kat) VALUES (?, ?, ?, ?, ?, ?, ?)').run(k, portalZ(x.url).id, x.url, x.cena, zly ? 'nie' : 'czeka', Date.now(), p.kat); nowych++;
      }
      if (zakup && !pierwszy && !nowych) break; // dalej są już tylko znane
      if (n < stron) await new Promise((o) => setTimeout(o, 4000 + Math.random() * 3000));
    }
    stan(p.id, { nast: Date.now() + p.co * (.9 + Math.random() * .2), byl: true, ostatnio: Date.now(), ile, blad: null }); stan(p.portal, { odmowy: 0, pauza: 0 });
  }
  // najem ma pierwszeństwo: zakup czeka, aż wszystko do wynajęcia będzie przeczytane
  async function nastepne(przed = null) {
    const s = stany(); const wstrzymane = PORTALE.filter((p) => s[p.id]?.pauza > Date.now()).map((p) => p.id), wyl = Object.keys(KATEGORIE).filter((k) => !ustawienia(k).wl || (przed && (przed === 'nd' ? k !== 'nm' : KATEGORIE[k].dzial !== 'najem'))); const nie = (kol, l) => l.length ? `AND ${kol} NOT IN (${l.map(() => '?').join()})` : '';
    const x = db.prepare(`SELECT * FROM widziane WHERE wynik = 'czeka' ${nie('portal', wstrzymane)} ${nie('kat', wyl)} ORDER BY CASE kat WHEN 'nm' THEN 0 WHEN 'nd' THEN 1 ELSE 2 END, proby, ${ust('szukam.start') ? 'rowid' : 'random()'} LIMIT 1`).get(...wstrzymane, ...wyl); if (!x) return false;
    try { const d = await czytaj(x.url); const zle = d.aktywne === false ? 'nieaktualne' : pasuje(d, ustawienia(x.kat), x.kat); if (zle) { koniec(x.klucz, 'nie'); if (d.koszty.razem) db.prepare('UPDATE widziane SET cena = ? WHERE klucz = ?').run(x.cena || d.koszty.razem, x.klucz); } else { const w = await dodaj(x, d); koniec(x.klucz, w === true ? 'pasuje' : w || 'powtórka'); } }
    catch (e) {
      if (e instanceof BladCzytania && e.rodzaj === 'blokada') przerwa(x.portal, 'ogłoszenie'); else if (e instanceof BladCzytania && e.rodzaj === 'siec' && x.proby < 2) db.prepare('UPDATE widziane SET proby = proby + 1 WHERE klucz = ?').run(x.klucz);
      else { koniec(x.klucz, 'nie'); if (!(e instanceof BladCzytania && e.rodzaj === 'zniknelo')) console.log('[szukanie] nie odczytano', x.url, e.message); }
    }
    return true;
  }
  let zajety = false;
  async function krok() {
    if (zajety) return; zajety = true;
    try {
      const g = godzina(), dzien = g >= 6 && g < 23, s = stany(); const wl = Object.fromEntries(Object.keys(KATEGORIE).map((k) => [k, ustawienia(k).wl]));
      const p = dzien ? LISTY.find((q) => wl[q.kat] && (s[q.id]?.nast || 0) <= Date.now() && (s[q.portal]?.pauza || 0) <= Date.now()) : null;
      const najpierw = p && p.kat !== 'nm' && await nastepne(p.kat); // nowa oferta najmu nie czeka na przeglądanie innych list
      if (p && !najpierw) await przejrzyj(p); else if (najpierw || !await nastepne() || ust('szukam.start')) { if (dzien && wl.nm) await goniec(LISTY.every((q) => q.kat !== 'nm' || s[q.id]?.nast)); }
    } catch (e) { console.error('[szukanie]', e); } finally { zajety = false; }
  }
  function tik() { krok().finally(() => setTimeout(tik, czeka() ? 3000 + Math.random() * 2000 : 15000).unref()); }
  return {
    tik, krok, przejrzyj, nastepne, ustawienia, czeka,
    stan: (dzial) => { const s = stany(); return PORTALE.map((p) => { const l = LISTY.filter((x) => x.portal === p.id && KATEGORIE[x.kat].dzial === dzial).map((x) => s[x.id]).filter(Boolean); return { nazwa: p.nazwa, ostatnio: Math.max(0, ...l.map((x) => x.ostatnio || 0)) || null, blad: s[p.id]?.pauza > Date.now() ? s[p.id].blad : l.length && l.every((x) => x.blad) ? l[0].blad : null }; }); },
    zapisz(b, kat = 'nm') {
      const u = ustawienia(kat), zakup = KATEGORIE[kat].dzial === 'zakup'; const n = (k, a, z) => { const v = Number(String(b[k]).replace(/[\s\u00a0]/g, '').replace(',', '.')); if (!Number.isFinite(v) || v < a || v > z) throw Object.assign(new Error('Sprawdź wpisane liczby.'), { kod: 400 }); return v; };
      if ('wl' in b) u.wl = !!b.wl; if ('budzet' in b) u.budzet = n('budzet', 300, 1e8); if ('maks' in b) u.maks = n('maks', zakup ? 1e5 : 300, 1e8); if ('metraz' in b) u.metraz = n('metraz', 10, 500); if ('pokoje' in b) u.pokoje = b.pokoje ? n('pokoje', 1, 9) : null; if ('km' in b && u.km) u.km = n('km', 1, 30); if (u.budzet > u.maks || !('budzet' in b) && kat !== 'nm') u.budzet = u.maks;
      const inne = ['maks', 'metraz', 'pokoje', 'km'].some((k) => u[k] !== ustawienia(kat)[k]); ustaw(klU(kat), JSON.stringify(u));
      if (inne) { db.prepare("DELETE FROM widziane WHERE wynik = 'nie' AND kat = ?").run(kat); const s = stany(); for (const l of LISTY) if (l.kat === kat && s[l.id]) Object.assign(s[l.id], { nast: 0, byl: false }); ustaw('portale', JSON.stringify(s)); } return { u, inne };
    },
  };
}
