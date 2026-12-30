// Gniazdo — samo szuka nowych ofert. Czyta zwykłe listy wyników portali (rzadko, po jednej stronie naraz),
// nowe ogłoszenia czyta w całości, liczy pełny koszt i zostawia tylko pasujące.
// Nie obchodzi blokad: gdy portal odmówi, robi przerwę. Omija adresy, których portal nie chce w robots.txt.
import { pobierz, czytaj, kluczZ, portalZ, nuxt, jsonLd, BladCzytania } from './czytnik.mjs';
import { naTekst, liczba } from './koszty.mjs';

const MIN = 60e3, GODZ = 60 * MIN;
export const DOMYSLNE = { wl: true, budzet: 4500, maks: 5000, metraz: 43, pokoje: null };
const OTODOM = (n, u) => `https://www.otodom.pl/pl/wyniki/wynajem/mieszkanie/malopolskie/krakow/krakow/krakow?priceMax=${u.maks}&areaMin=${Math.floor(u.metraz)}&by=LATEST&direction=DESC${n > 1 ? '&page=' + n : ''}`;
const OLX = (n, u) => `https://www.olx.pl/nieruchomosci/mieszkania/wynajem/krakow/?search%5Border%5D=created_at:desc&search%5Bfilter_float_price:to%5D=${u.maks}&search%5Bfilter_float_m:from%5D=${Math.floor(u.metraz)}${n > 1 ? '&page=' + n : ''}`;
// co ile sprawdzać, ile stron za każdym razem i ile przy pierwszym szukaniu
export const PORTALE = [
  { id: 'olx', nazwa: 'OLX', co: 20 * MIN, stron: 1, start: 2, adres: OLX },
  { id: 'otodom', nazwa: 'Otodom', co: 20 * MIN, stron: 1, start: 2, adres: OTODOM },
  { id: 'gratka', nazwa: 'Gratka', co: GODZ, stron: 1, start: 1, adres: () => 'https://gratka.pl/nieruchomosci/mieszkania/krakow/wynajem' },
  { id: 'morizon', nazwa: 'Morizon', co: GODZ, stron: 2, start: 2, adres: (n) => 'https://www.morizon.pl/do-wynajecia/mieszkania/krakow/' + (n > 1 ? '?page=' + n : '') },
  { id: 'nonline', nazwa: 'Nieruchomości-online', co: GODZ, stron: 2, start: 2, adres: (n) => 'https://krakow.nieruchomosci-online.pl/mieszkania,wynajem/' + (n > 1 ? '?p=' + n : '') },
  { id: 'domiporta', nazwa: 'Domiporta', co: GODZ, stron: 2, start: 2, adres: (n) => 'https://www.domiporta.pl/mieszkanie/wynajme/malopolskie/krakow' + (n > 1 ? '?PageNumber=' + n : '') },
  { id: 'adresowo', nazwa: 'Adresowo', co: GODZ, stron: 2, start: 2, adres: (n) => 'https://adresowo.pl/mieszkania-wynajem/krakow/' + (n > 1 ? '_l' + n : '') },
];

// ---------- lista wyników → [{ url, cena, metraz, tytul }] ----------
export function zListy(h, id) {
  const w = []; const dodaj = (url, cena, metraz, tytul) => { if (url) w.push({ url: String(url).split(/[?#]/)[0], cena: liczba(cena) || null, metraz: liczba(metraz) || null, tytul: tytul || '' }); };
  if (id === 'olx') { const m = /__PRERENDERED_STATE__\s*=\s*("(?:[^"\\]|\\.)*")/.exec(h); for (const a of (m && JSON.parse(JSON.parse(m[1])).listing?.listing?.ads) || []) if (a.price?.regularPrice?.currencyCode === 'PLN' || !a.price?.regularPrice) dodaj(a.url, a.price?.regularPrice?.value, a.params?.find((x) => x.key === 'm')?.normalizedValue, a.title); }
  else if (id === 'otodom') { const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(h); for (const a of (m && JSON.parse(m[1]).props?.pageProps?.data?.searchAds?.items) || []) if (a.transaction === 'RENT' && a.slug) dodaj('https://www.otodom.pl/pl/oferta/' + a.slug, a.totalPrice?.currency === 'PLN' ? a.totalPrice.value : null, a.areaInSquareMeters, a.title); }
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
  if (!w.moc && d.pokoje >= 3) Object.assign(w, { moc: 1, co: `${d.pokoje}\u00a0${d.pokoje < 5 ? 'pokoje' : 'pokoi'}, jeden może być gabinetem` });
  if (!w.moc) { const r = /(?<!reception )(\bbiurk[oaiu]\p{L}*|\bdesk\b)/iu, c = z.find((x) => r.test(x) && !/reception|jako biurk|doposaż|brak|recepcj/i.test(x)); if (c) Object.assign(w, { moc: .5, co: 'jest biurko', cytat: krotko(c, r) }); }
  const f = z.find((x) => FIRMA.test(x) && !/(w|od|przez) (ramach|przedsiębior)|kodeks|pośrednictw|ubezpiecz/i.test(x));
  if (f) { if (/(\bbez\b|\bnie\b|brak|zakaz|wyklucz|(wyłącznie|tylko|jedynie) (na |w |do )?cel\p{L}* mieszk|na biuro: nie|niemożliw)/iu.test(f)) w.firma = 'nie'; else if (/możliw|można|zgod|dopuszcz|akcept|idealn|nadaje|odpowiedni|świetn|pod działaln|również|także|\bna (biuro|firmę|cele)/iu.test(f)) w.firma = 'tak'; if (w.firma) w.firmaCytat = krotko(f, FIRMA); }
  return Object.keys(w).length ? w : null;
}

// ---------- czy pasuje ----------
export function pasuje(d, u) {
  const t = d.tytul || '', r = d.koszty.razem;
  if (d.uwagi?.some((x) => /sprzedaży/.test(x)) || /^\W*(szukam|poszukuj|zamieni)/i.test(t)) return 'nie to';
  if (/^\W*(wynajm\p{L}+ |do wynajęcia |wolny |przytulny |duży |mały )*(pok[oó]j|pokoik|łóżko|miejsce w pokoju)(?! z (kuchni|aneks))\b/iu.test(t) || /(?:zł|pln)\s*(?:\/|za|na)\s*(?:dob[ęa]|noc)|wynajem na doby/i.test(`${t} ${d.opis || ''}`)) return 'pokój albo doby';
  if (d.miasto && !/krak/i.test(d.miasto)) return 'poza Krakowem';
  if (d.metraz && d.metraz < u.metraz) return 'za małe';
  if (r && r > u.maks) return 'za drogie'; if (u.pokoje && d.pokoje && d.pokoje < u.pokoje) return 'za mało pokoi';
  return null;
}

// ---------- praca w tle ----------
const godzina = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
export function uruchomSzukanie({ db, ust, ustaw, J, dodaj, znane, goniec }) {
  db.exec("CREATE TABLE IF NOT EXISTS widziane (klucz TEXT PRIMARY KEY, portal TEXT NOT NULL, url TEXT NOT NULL, cena REAL, wynik TEXT NOT NULL, proby INTEGER NOT NULL DEFAULT 0, kiedy INTEGER NOT NULL)");
  const ustawienia = () => ({ ...DOMYSLNE, ...J(ust('szukam'), {}) }); const stany = () => J(ust('portale'), {}); const stan = (id, zm) => { const s = stany(); s[id] = { ...s[id], ...zm }; ustaw('portale', JSON.stringify(s)); };
  const czeka = () => db.prepare("SELECT COUNT(*) n FROM widziane WHERE wynik = 'czeka'").get().n; const koniec = (k, w) => db.prepare('UPDATE widziane SET wynik = ?, kiedy = ? WHERE klucz = ?').run(w, Date.now(), k);
  const przerwa = (id, e) => { const n = Math.min(6, (stany()[id]?.odmowy || 0) + 1); stan(id, { odmowy: n, pauza: Date.now() + 2 ** (n - 1) * 2 * GODZ, blad: 'Portal chwilowo nie wpuszcza serwera. Spróbuję później.' }); console.log(`[szukanie] ${id}: przerwa (${e})`); };

  async function przejrzyj(p) {
    const u = ustawienia(), s = stany()[p.id] || {}; const stron = s.byl ? p.stron : p.start; let ile = 0;
    stan(p.id, { nast: Date.now() + p.co * (.9 + Math.random() * .2) });
    for (let n = 1; n <= stron; n++) {
      let l; try { const r = await pobierz(p.adres(n, u)); if ([401, 403, 405, 429, 503].includes(r.status)) return przerwa(p.id, r.status); l = r.status === 200 ? zListy(r.html, p.id) : []; }
      catch (e) { stan(p.id, { blad: e instanceof BladCzytania ? e.message : 'Nie udało się odczytać listy ogłoszeń.' }); if (!(e instanceof BladCzytania)) console.error('[szukanie]', p.id, e); return; }
      if (!l.length) { if (n === 1) { stan(p.id, { blad: 'Nie udało się odczytać listy ogłoszeń.' }); console.log(`[szukanie] ${p.id}: pusta lista`); return; } break; }
      ile += l.length;
      for (const x of l) {
        const k = kluczZ(x.url); if (znane(k)) continue; const byl = db.prepare('SELECT * FROM widziane WHERE klucz = ?').get(k);
        const zly = (x.cena && x.cena > u.maks) || (x.metraz && x.metraz < u.metraz);
        // raz odrzucone wraca tylko wtedy, gdy staniało
        if (byl) { if (byl.wynik === 'nie' && x.cena && byl.cena && x.cena < byl.cena && !zly) db.prepare("UPDATE widziane SET wynik = 'czeka', cena = ?, proby = 0 WHERE klucz = ?").run(x.cena, k); continue; }
        db.prepare('INSERT INTO widziane (klucz, portal, url, cena, wynik, kiedy) VALUES (?, ?, ?, ?, ?, ?)').run(k, portalZ(x.url).id, x.url, x.cena, zly ? 'nie' : 'czeka', Date.now());
      }
      if (n < stron) await new Promise((o) => setTimeout(o, 4000 + Math.random() * 3000));
    }
    stan(p.id, { byl: true, ostatnio: Date.now(), ile, blad: null, odmowy: 0, pauza: 0 });
  }
  async function nastepne() {
    const s = stany(); const wstrzymane = PORTALE.filter((p) => s[p.id]?.pauza > Date.now()).map((p) => p.id);
    const x = db.prepare(`SELECT * FROM widziane WHERE wynik = 'czeka' ${wstrzymane.length ? `AND portal NOT IN (${wstrzymane.map(() => '?').join()})` : ''} ORDER BY proby, ${ust('szukam.start') ? 'rowid' : 'random()'} LIMIT 1`).get(...wstrzymane); if (!x) return false;
    try { const d = await czytaj(x.url); const zle = d.aktywne === false ? 'nieaktualne' : pasuje(d, ustawienia()); if (zle) koniec(x.klucz, 'nie'); else koniec(x.klucz, await dodaj(x, d) ? 'pasuje' : 'powtórka'); }
    catch (e) {
      if (e instanceof BladCzytania && e.rodzaj === 'blokada') przerwa(x.portal, 'ogłoszenie'); else if (e instanceof BladCzytania && e.rodzaj === 'siec' && x.proby < 2) db.prepare('UPDATE widziane SET proby = proby + 1 WHERE klucz = ?').run(x.klucz);
      else { koniec(x.klucz, 'nie'); if (!(e instanceof BladCzytania && e.rodzaj === 'zniknelo')) console.log('[szukanie] nie odczytano', x.url, e.message); }
    }
    return true;
  }
  let zajety = false, ostWiad = Date.now();
  async function krok() {
    if (zajety || !ustawienia().wl) return; zajety = true;
    try {
      const g = godzina(), s = stany(); const p = g >= 6 && g < 23 ? PORTALE.find((q) => (s[q.id]?.nast || 0) <= Date.now() && (s[q.id]?.pauza || 0) <= Date.now()) : null;
      if (p) await przejrzyj(p); else if (!await nastepne() || (ust('szukam.start') && Date.now() - ostWiad > 10 * MIN)) { ostWiad = Date.now(); if (g >= 6 && g < 23) await goniec(PORTALE.every((q) => s[q.id]?.nast)); }
    } catch (e) { console.error('[szukanie]', e); } finally { zajety = false; }
  }
  function tik() { krok().finally(() => setTimeout(tik, czeka() ? 3000 + Math.random() * 2000 : 15000).unref()); }
  return {
    tik, krok, przejrzyj, nastepne, ustawienia, czeka,
    stan: () => { const s = stany(); return PORTALE.map((p) => ({ nazwa: p.nazwa, ostatnio: s[p.id]?.ostatnio || null, blad: s[p.id]?.blad || null })); },
    zapisz(b) {
      const u = ustawienia(); const n = (k, a, z) => { const v = Number(String(b[k]).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(v) || v < a || v > z) throw Object.assign(new Error('Sprawdź wpisane liczby.'), { kod: 400 }); return v; };
      if ('wl' in b) u.wl = !!b.wl; if ('budzet' in b) u.budzet = n('budzet', 300, 1e5); if ('maks' in b) u.maks = n('maks', 300, 1e5); if ('metraz' in b) u.metraz = n('metraz', 10, 500); if ('pokoje' in b) u.pokoje = b.pokoje ? n('pokoje', 1, 9) : null; if (u.budzet > u.maks) u.budzet = u.maks;
      const inne = ['maks', 'metraz', 'pokoje'].some((k) => u[k] !== ustawienia()[k]); ustaw('szukam', JSON.stringify(u));
      if (inne) { db.prepare("DELETE FROM widziane WHERE wynik = 'nie'").run(); const s = stany(); for (const k in s) Object.assign(s[k], { nast: 0, byl: false }); ustaw('portale', JSON.stringify(s)); } return { u, inne };
    },
  };
}
