// Gniazdo — czyta stronę ogłoszenia i zamienia ją na jeden, wspólny zapis dla wszystkich portali.
import { naTekst, odkoduj, liczba, koszty, fakty } from './koszty.mjs';
import { typZTresci, miejscowoscZ } from './post.mjs';
import { zakupZ, odKrakowa, wygladaNaSprzedaz } from './zakup.mjs';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const PRYWATNE = /^(localhost|.*\.local|.*\.localhost|.*\.internal|0\.\d+\.\d+\.\d+|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[.*\])$/i;
const TESTY = process.env.GNIAZDO_TEST_LOKALNE === '1';
export function dobryAdres(s) {
  let u; try { u = new URL(s); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (!TESTY && (PRYWATNE.test(u.hostname) || !u.hostname.includes('.') || u.port)) return null;
  return u;
}
export function linkiZ(tekst) {
  const w = [];
  for (const m of String(tekst || '').matchAll(/(?:https?:\/\/|(?<![\w.@/])(?:www\.)?(?=(?:m\.)?(?:otodom|olx|gratka|morizon|adresowo|domiporta|facebook|fb|nieruchomosci-online|krakow\.nieruchomosci-online)\.(?:pl|com|me)\/))[^\s<>"'`]+/gi)) {
    let s = m[0].replace(/[),.;!?\]]+$/, ''); if (!/^https?:/i.test(s)) s = 'https://' + s;
    const u = dobryAdres(s); if (u) w.push(u.href);
  }
  return [...new Set(w)];
}

const PORTALE = [['otodom', 'Otodom', /(^|\.)otodom\.pl$/], ['olx', 'OLX', /(^|\.)olx\.pl$/], ['gratka', 'Gratka', /(^|\.)gratka\.pl$/], ['morizon', 'Morizon', /(^|\.)morizon\.pl$/],
  ['nonline', 'Nieruchomości-online', /(^|\.)nieruchomosci-online\.pl$/], ['domiporta', 'Domiporta', /(^|\.)domiporta\.pl$/], ['adresowo', 'Adresowo', /(^|\.)adresowo\.pl$/],
  ['facebook', 'Facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch|messenger\.com)$/]];
export function portalZ(url) {
  const h = dobryAdres(url)?.hostname || ''; const p = PORTALE.find(([, , r]) => r.test(h));
  return p ? { id: p[0], nazwa: p[1] } : { id: 'inne', nazwa: h.replace(/^(www|m)\./, '') || 'Inne' };
}
// klucz rozpoznaje to samo ogłoszenie mimo innych końcówek w linku
export function kluczZ(url) {
  const u = dobryAdres(url); if (!u) return url; const p = portalZ(url).id; let m;
  if (p === 'otodom' && (m = /-ID(\w+)/.exec(u.pathname))) return 'otodom:' + m[1];
  if (p === 'olx' && (m = /-ID(\w+)\.html/.exec(u.pathname))) return 'olx:' + m[1];
  if (p === 'gratka' && (m = /\/(\d{6,})/.exec(u.pathname))) return 'gratka:' + m[1];
  if (p === 'morizon' && (m = /(mzn\d+)/.exec(u.pathname))) return 'morizon:' + m[1];
  if (p === 'nonline' && (m = /\/(\d{5,})\.html/.exec(u.pathname))) return 'nonline:' + m[1];
  if (p === 'domiporta' && (m = /\/(\d{6,})/.exec(u.pathname))) return 'domiporta:' + m[1];
  if (p === 'adresowo' && (m = /-(\w+)$/.exec(u.pathname.replace(/\/$/, '')))) return 'adresowo:' + m[1];
  if (p === 'facebook') {
    if ((m = /marketplace\/item\/(\d+)/.exec(u.pathname))) return 'fb:' + m[1];
    if ((m = /\/(?:posts|permalink)\/(?:[^/]*\/)?([\w]+)/.exec(u.pathname))) return 'fb:' + m[1];
    const s = u.searchParams.get('story_fbid') || u.searchParams.get('multi_permalinks'); if (s) return 'fb:' + s;
  }
  return (u.hostname.replace(/^(www|m)\./, '') + u.pathname.replace(/\/$/, '') + (p === 'inne' ? u.search : '')).toLowerCase();
}

export class BladCzytania extends Error { constructor(rodzaj, tekst) { super(tekst); this.rodzaj = rodzaj; } }
export async function pobierz(url, { typ = 'text/html,application/xhtml+xml', maks = 12e6, czas = 25000, dane = false, ua = UA } = {}) {
  let b = url;
  for (let i = 0; i < 8; i++) {
    const u = dobryAdres(b); if (!u) throw new BladCzytania('link', 'Ten link nie prowadzi do ogłoszenia.');
    let r;
    try { r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(czas), headers: { 'user-agent': ua, accept: typ, 'accept-language': 'pl-PL,pl;q=0.9,en;q=0.6' } }); }
    catch { throw new BladCzytania('siec', 'Portal nie odpowiada.'); }
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { try { await r.body?.cancel(); } catch { /* */ } b = new URL(loc, u).href; continue; }
    if (Number(r.headers.get('content-length') || 0) > maks) { r.body?.cancel(); throw new BladCzytania('duze', 'Plik jest za duży.'); }
    const k = []; let n = 0;
    try { for await (const c of r.body || []) { n += c.length; if (n > maks) throw new BladCzytania('duze', 'Plik jest za duży.'); k.push(c); } } catch (e) { if (e instanceof BladCzytania) throw e; throw new BladCzytania('siec', 'Portal przerwał połączenie.'); }
    const buf = Buffer.concat(k);
    return { status: r.status, url: b, typ: r.headers.get('content-type') || '', ...(dane ? { buf } : { html: buf.toString('utf8') }) };
  }
  throw new BladCzytania('siec', 'Link w kółko przekierowuje.');
}

// ---------- wspólne ----------
const meta = (h, n) => { const m = new RegExp(`<meta[^>]*(?:property|name)=["']${n}["'][^>]*>`, 'i').exec(h); const c = m && /content=("([^"]*)"|'([^']*)')/i.exec(m[0]); return c ? odkoduj(c[2] ?? c[3]).trim() : null; };
const metaWsz = (h, n) => [...h.matchAll(new RegExp(`<meta[^>]*property=["']${n}["'][^>]*content=["']([^"']+)["']`, 'gi'))].map((m) => odkoduj(m[1]));
export function jsonLd(h) {
  const w = []; const idz = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(idz); w.push(o); for (const k in o) if (typeof o[k] === 'object') idz(o[k]); };
  for (const m of h.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { idz(JSON.parse(m[1])); } catch { /* */ } }
  return w;
}
const pary = (h, re) => { const w = {}; for (const m of h.matchAll(re)) { const k = naTekst(m[1]).replace(/:$/, '').trim(), v = naTekst(m[2]).replace(/\s+/g, ' ').trim(); if (k && v && !(k in w)) w[k] = v; } return w; };
const tak = (v) => /^(tak|yes|y|true)$/i.test(String(v || ''));
const duza = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;

// ---------- Otodom ----------
const OT = {
  building_type: ['Budynek', { block: 'blok', apartment: 'apartamentowiec', tenement: 'kamienica', house: 'dom wielorodzinny', ribbon: 'szeregowiec', infill: 'plomba', loft: 'loft' }],
  heating: ['Ogrzewanie', { urban: 'miejskie', gas: 'gazowe', electrical: 'elektryczne', boiler_room: 'kotłownia', tiled_stove: 'piece kaflowe', other: 'inne' }],
};
const OT_U = { balcony: 'balkon', garage: 'garaż / miejsce postojowe', lift: 'winda', basement: 'piwnica', terrace: 'taras', garden: 'ogródek', separate_kitchen: 'osobna kuchnia', air_conditioning: 'klimatyzacja', two_storey: 'dwupoziomowe',
  washing_machine: 'pralka', dishwasher: 'zmywarka', oven: 'piekarnik', tv: 'telewizor', furniture: 'umeblowane', closed_area: 'teren zamknięty', monitoring: 'monitoring' };
function otodom(h) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(h); if (!m) return null;
  const d = JSON.parse(m[1]); const ad = d.props?.pageProps?.ad; if (!ad) throw new BladCzytania('zniknelo', 'Tego ogłoszenia nie ma już na Otodom.');
  const c = Object.fromEntries((ad.characteristics || []).map((x) => [x.key, x.value]));
  const inf = Object.fromEntries([...(ad.topInformation || []), ...(ad.additionalInformation || [])].map((x) => [x.label, (x.values || []).map((v) => v.split('::').pop())]));
  const lok = ad.location || {}; const l = lok.reverseGeocoding?.locations || []; const ul = lok.address?.street;
  const poziom = (p) => l.find((x) => x.locationLevel === p)?.name;
  const pietro = /floor_(\d+)/.exec(c.floor_no || '')?.[1] ?? { ground_floor: 0, cellar: -1, floor_higher_10: 11, garret: 'poddasze' }[c.floor_no];
  const par = {}; for (const k in OT) { const v = OT[k][1][c[k]]; if (v) par[OT[k][0]] = v; } if (c.build_year) par['Rok budowy'] = c.build_year; if (tak(inf.rent_to_students?.[0])) par['Dla studentów'] = 'tak';
  return { aktywne: !ad.status || ad.status === 'active', tytul: ad.title, opis: ad.description, najem: liczba(c.price), adm: liczba(c.rent), kaucja: liczba(c.deposit), waluta: ad.characteristics?.find((x) => x.key === 'price')?.currency,
    metraz: Number(c.m) || null, pokoje: Number(c.rooms_num) || null, pietro: pietro == null ? null : isNaN(pietro) ? pietro : Number(pietro), pieter: Number(c.building_floors_num) || null, od: c.free_from || null,
    ulica: ul?.name ? ulicaZ(ul.name) + (ul.number ? ' ' + ul.number : '') : null, dzielnica: poziom('district') || null, okolica: poziom('residential') || null, miasto: poziom('city_or_village') || null,
    lat: lok.coordinates?.latitude, lon: lok.coordinates?.longitude, przyblizona: !ul?.number || !!lok.mapDetails?.radius,
    zdjecia: (ad.images || []).map((x) => (x.large || x.url || '').replace(/;s=\d+x\d+.*$/, '') + ';s=1280x1024;q=80').filter((x) => x.startsWith('http')),
    udogodnienia: [...(inf.extras_types || []), ...(inf.equipment_types || []), ...(inf.security_types || []), ...(tak(inf.lift?.[0]) ? ['lift'] : [])].map((x) => OT_U[x]).filter(Boolean),
    kto: { private: 'właściciel', agency: 'biuro', business: 'biuro', developer: 'deweloper' }[inf.advertiser_type?.[0]] || null, kontakt: ad.contactDetails?.name || ad.owner?.name, telefon: ad.contactDetails?.phones?.[0] || ad.owner?.phones?.[0], dodane: ad.createdAt, par, sprzedaz: ad.adCategory?.type === 'SELL', typ: ad.adCategory?.name === 'HOUSE' ? 'dom' : 'mieszkanie',
    zk: { stan: c.construction_status, rynek: c.market, dzialka: Number(c.terrain_area) || null, rodzaj: { detached: 'wolnostojący', semi_detached: 'bliźniak', ribbon: 'szeregowiec', residence: 'rezydencja', tenement: 'kamienica', farm: 'siedlisko' }[c.building_type] || null, inwestycja: ad.developmentTitle || null, firma: ad.agency?.name || null, meble: (inf.equipment_types || []).includes('furniture') || undefined, odbior: c.market === 'primary' ? c.free_from || null : null } };
}

// ---------- OLX ----------
function olx(h) {
  const m = /__PRERENDERED_STATE__\s*=\s*("(?:[^"\\]|\\.)*")/.exec(h); if (!m) return null;
  const ad = JSON.parse(JSON.parse(m[1])).ad?.ad; if (!ad?.title) return null;
  const p = Object.fromEntries((ad.params || []).map((x) => [x.name, x.value])); const wez = (r) => { const k = Object.keys(p).find((x) => r.test(x)); return k ? p[k] : null; };
  const par = {}; if (p['Rodzaj zabudowy']) par.Budynek = p['Rodzaj zabudowy'].toLowerCase(); if (p.Parking && !/^brak$/i.test(p.Parking)) par.Parking = p.Parking;
  const poz = p.Poziom; const u = []; if (tak(p.Winda)) u.push('winda'); if (tak(p.Umeblowane)) u.push('umeblowane'); if (/garaż/i.test(p.Parking || '')) u.push('garaż / miejsce postojowe'); if (tak(p.Klimatyzacja)) u.push('klimatyzacja');
  const lok = ad.location || {}; const z = String(wez(/zwierz/i) || '').toLowerCase();
  return { aktywne: ad.isActive !== false && (!ad.status || ad.status === 'active'), tytul: ad.title, opis: ad.description, najem: ad.price?.regularPrice?.value || null, waluta: ad.price?.regularPrice?.currencyCode, adm: liczba(wez(/czynsz/i)), kaucja: liczba(wez(/kaucj/i)),
    metraz: liczba(wez(/powierzchnia/i)), pokoje: /kawalerka/i.test(p['Liczba pokoi'] || '') ? 1 : liczba(p['Liczba pokoi']), pietro: /parter/i.test(poz || '') ? 0 : /poddasze/i.test(poz || '') ? 'poddasze' : liczba(poz),
    dzielnica: lok.districtName || null, miasto: lok.cityName || null, lat: ad.map?.lat, lon: ad.map?.lon, przyblizona: !ad.map?.show_detailed,
    zdjecia: (ad.photos || []).map((x) => x.replace(':443', '').replace(/;s=\d+x\d+.*$/, ';s=1280x1024')), udogodnienia: u, zwierzeta: z === 'tak' ? 'tak' : z === 'nie' ? 'nie' : null, winda: p.Winda ? tak(p.Winda) : undefined,
    kto: ad.isBusiness ? null : 'właściciel', slabeKto: true, kontakt: ad.user?.company_name || ad.contact?.name || ad.user?.name, dodane: ad.createdTime, par, sprzedaz: [14, 18].includes(ad.category?.id) || /sprzedaż/i.test(ad.category?.name || ''), typ: [18, 20].includes(ad.category?.id) || p['Powierzchnia działki'] ? 'dom' : 'mieszkanie',
    zk: { rynek: p.Rynek, dzialka: liczba(p['Powierzchnia działki']), rodzaj: p['Powierzchnia działki'] ? (p['Rodzaj zabudowy'] || '').toLowerCase() || null : null, meble: p.Umeblowane ? tak(p.Umeblowane) : undefined, firma: ad.user?.company_name || null } };
}

// ---------- Gratka i Morizon (ta sama platforma) ----------
export function nuxt(h) {
  const m = /id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(h); if (!m) return null; const a = JSON.parse(m[1]); const memo = new Map();
  const r = (i) => { if (typeof i !== 'number' || i < 0) return null; if (memo.has(i)) return memo.get(i); const v = a[i]; if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) { if (typeof v[0] === 'string') return /Reactive|Ref|Raw/.test(v[0]) ? r(v[1]) : v[0] === 'Date' ? v[1] : null; const o = []; memo.set(i, o); for (const x of v) o.push(r(x)); return o; }
    const o = {}; memo.set(i, o); for (const k in v) o[k] = r(v[k]); return o; };
  return r(0);
}
function gratka(h, url, portal) {
  const root = nuxt(h); if (!root) return null; const id = /\/(\d{6,})|(mzn\d+)/.exec(new URL(url).pathname); let p = null;
  for (const k in root.data || {}) if (k.startsWith('property-details')) { const d = root.data[k]; p = d?.data?.propertyData || d?.data?.property || d?.propertyData; if (!p) { const wid = new Set(); const szuk = (o, g) => { if (!o || typeof o !== 'object' || g > 5 || wid.has(o)) return null; wid.add(o); if (o.idOnFrontend && o.description && id && String(o.idOnFrontend) === (id[1] || id[2])) return o; for (const q in o) { const z = szuk(o[q], g + 1); if (z) return z; } return null; }; p = szuk(d, 0); } }
  if (!p?.description) return null;
  const inf = Object.fromEntries([...(p.detailedInformation || []), ...(p.buildingDetailedInformation || [])].map((x) => [x.label, x.value])); const wez = (r) => { const k = Object.keys(inf).find((x) => r.test(x)); return k ? inf[k] : null; };
  const par = {}; if (inf['Typ budynku']) par.Budynek = inf['Typ budynku'].toLowerCase(); if (inf['Rok budowy']) par['Rok budowy'] = inf['Rok budowy']; if (inf.Ogrzewanie) par.Ogrzewanie = inf.Ogrzewanie.toLowerCase(); if (inf['Stan nieruchomości']) par.Stan = inf['Stan nieruchomości'].toLowerCase();
  const lok = p.location || {}; const u = []; for (const [k, n] of [['Balkon', 'balkon'], ['Taras', 'taras'], ['Loggia', 'loggia'], ['Ogród', 'ogródek']]) if (tak(inf[k])) u.push(n);
  for (const x of [...(p.equipments || []), ...(p.facilities || [])]) { const l = (x.label || '').toLowerCase(); if (/wind/.test(l)) u.push('winda'); else if (/^meble/.test(l)) u.push('umeblowane'); else if (/postojow|garaż/.test(l)) u.push('garaż / miejsce postojowe'); else if (/piwnic|komórk/.test(l)) u.push('piwnica'); else if (/klimat/.test(l)) u.push('klimatyzacja'); else if (/pralk/.test(l)) u.push('pralka'); else if (/zmywark/.test(l)) u.push('zmywarka'); }
  const host = 'img1.staticmorizon.com.pl'; let [, miasto, dz, ok] = lok.location || []; if (/^\p{Ll}/u.test(miasto || '')) [miasto, dz, ok] = [dz, ok, null]; // powiat, dopiero potem miejscowość
  return { aktywne: !/ARCHIV|INACTIV|EXPIR/i.test(p.presentationType || ''), tytul: p.title || p.advertisementText || p.headerTitle, opis: p.description, najem: liczba(p.price?.amount), waluta: p.price?.currency, adm: liczba(wez(/czynsz|opłaty/i)), kaucja: liczba(wez(/kaucj/i)),
    metraz: liczba(p.area), pokoje: p.numberOfRoomsCount || null, pietro: p.floor ?? null, pieter: liczba(inf['Liczba pięter']), ulica: lok.street ? ulicaZ(lok.street) + (lok.number ? ' ' + lok.number : '') : null, dzielnica: dz || null, okolica: ok || null, miasto: miasto || null,
    lat: lok.map?.center?.latitude, lon: lok.map?.center?.longitude, przyblizona: !lok.number, od: wez(/dostępn/i),
    zdjecia: (p.photos || []).map((x) => `https://${host}/thumb/${x.id}/3x2_xl:fill_and_crop/${x.name || 'zdjecie'}.jpg`), zdjeciaZ: metaWsz(h, 'og:image'), udogodnienia: u, kto: { OWNER: 'właściciel', AGENT: 'biuro' }[p.contact?.person?.type] || null, kontakt: p.contact?.person?.name || p.contact?.company?.name,
    telefon: p.contact?.person?.phones?.[0] || p.contact?.company?.phones?.[0], dodane: (p.offerDetailedInformation || []).find((x) => /dodania/i.test(x.label))?.value, par, sprzedaz: p.transaction === 'SALE' || p.transaction === 'SELL', typ: /(?:^|[/-])dom-/.test(new URL(url).pathname) || inf['Typ domu'] ? 'dom' : 'mieszkanie',
    zk: { akt: /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(inf.Aktualizacja || inf['Data dodania'] || '')?.slice(1).reverse().join('-') || null, stan: inf['Stan nieruchomości'] || inf['Stan mieszkania'] || inf['Stan budynku'], rynek: inf.Rynek, dzialka: liczba(inf['Pow. działki']), rodzaj: (inf['Typ domu'] || '').toLowerCase() || null, inwestycja: inf.Inwestycja || null, firma: inf.Deweloper || p.contact?.company?.name || null, odbior: inf.Rynek === 'Pierwotny' ? inf['Dostępne od'] || null : null } };
}

// ---------- pozostałe portale: dane strukturalne + pary „etykieta: wartość” ----------
function ogolny(h, url, portal) {
  const ld = jsonLd(h); const geo = ld.find((x) => x['@type'] === 'GeoCoordinates'); const oferta = ld.find((x) => x['@type'] === 'Offer' && liczba(x.price)); const adr = ld.find((x) => x['@type'] === 'PostalAddress' && x.streetAddress && x.addressCountry !== undefined ? /krak/i.test(JSON.stringify(x)) : x['@type'] === 'PostalAddress' && x.streetAddress);
  const w = {}; let opis = null, zdj = metaWsz(h, 'og:image'); let par = {}; let aktywne = true;
  if (portal === 'nonline') {
    par = pary(h, /<strong[^>]*>([^<]{2,60})<\/strong>\s*<span(?: class="body-[a-z]+")?>([\s\S]*?)<\/span>\s*<\/li>/g);
    opis = /class="estate-desc-more"[^>]*>([\s\S]*?)<\/div>/.exec(h)?.[1] || /class="estate-desc[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(h)?.[1];
    zdj = ld.find((x) => ['Apartment', 'House', 'Residence', 'SingleFamilyResidence'].includes(x['@type']) && x.image)?.image || zdj; const gal = /"x":(\["https:[^\]]*st-nieruchomosci-online[^\]]*\])/.exec(h); if (gal) try { zdj = JSON.parse(gal[1]); } catch { /* */ }
    w.najem = liczba(par['Czynsz wynajmu']) || liczba((par.Cena || '').split('(')[0]); if (par.Czynsz && !par['Czynsz wynajmu']) w.adm = liczba(par.Czynsz); const op = par['Opłaty uzupełniające'] || ''; w.adm ||= liczba(/^[\d\s.,]+zł/.exec(op)?.[0]); w.kaucja = liczba(/kaucja:?\s*([\d\s.,]+zł)/i.exec(op)?.[1]);
    const pi = /(parter|\d+)\s*\/\s*(\d+)/i.exec(par['Rozkład mieszkania'] || ''); if (pi) { w.pietro = /parter/i.test(pi[1]) ? 0 : Number(pi[1]); w.pieter = Number(pi[2]); }
    const ch = par['Charakterystyka mieszkania'] || par['Charakterystyka domu'] || ''; w.metraz = liczba(ch); w.pokoje = Number(/(\d+) pok/.exec(ch)?.[1]) || null; w.od = par['Dostępne'];
    const ad = (par.Adres || '').split(',').map((x) => x.trim()).filter(Boolean); const ik = ad.findIndex((x) => /^kraków$/i.test(x)); if (ik > 0) { const cz = ad.slice(0, ik); const dz = cz.find((x) => /^dzielnica/i.test(x)) || (cz.length > 1 ? cz.at(-1) : null); if (dz) w.dzielnica = dz.replace(/^dzielnica\s+[IVXL]+\s*/i, ''); if (cz[0] !== dz && cz.length) { if (cz.length === 1 && OSIEDLA.test(cz[0])) w.dzielnica = cz[0]; else w.ulica = ulicaZ(cz[0]); } } if (ik < 0 && /małopolskie/i.test(ad.at(-1) || '')) { const cz = ad.slice(0, -1); if (cz.length > 1 && /(ski|cki)$/i.test(cz.at(-1))) cz.pop(); w.miastoP = cz.pop() || null; if (cz.length) w.ulica = ulicaZ(cz[0]); } w.miasto = ik >= 0 ? 'Kraków' : w.miastoP || ad[0]; if (w.ulica && /^ul\. (.+) \d+\w?$/.exec(w.ulica)?.[1] === w.miasto) w.ulica = null; // „Mników 587” to numer domu we wsi
    const mp = /"latitude":"([\d.]+)","longitude":"([\d.]+)","accuracy"/.exec(h); if (mp && Number(mp[1]) > 40) { w.lat = Number(mp[1]); w.lon = Number(mp[2]); }
    w.kto = /biuro/i.test(par['Źródło'] || '') ? 'biuro' : /prywat|właściciel|bezpośredni/i.test(par['Źródło'] || '') ? 'właściciel' : null;
  } else if (portal === 'domiporta') {
    par = pary(h, /<span class="features__item_name">([\s\S]*?)<\/span>\s*<span class="features__item_value[^"]*">([\s\S]*?)<\/span>/g); Object.assign(par, pary(h, /<dt class="features__item_name">([\s\S]*?)<\/dt>\s*<dd class="features__item_value">([\s\S]*?)<\/dd>/g));
    opis = /class="description__panel">([\s\S]*?)<\/div>/.exec(h)?.[1]?.replace(/\n/g, '<br>');
    w.najem = liczba(par.Cena); w.adm = liczba(par['Czynsz administracyjny'] || par.Czynsz); w.kaucja = liczba(par.Kaucja); w.metraz = liczba(par['Powierzchnia całkowita']); w.pokoje = liczba(par['Liczba pokoi']); w.pietro = /parter/i.test(par['Piętro'] || '') ? 0 : liczba(par['Piętro']); w.pieter = liczba(par['Liczba pięter w budynku']); w.od = par['Dostępne od'];
    const la = /itemprop="latitude" content="([\d,.]+)"/.exec(h)?.[1], lo2 = /itemprop="longitude" content="([\d,.]+)"/.exec(h)?.[1]; if (la && lo2) { w.lat = Number(la.replace(',', '.')); w.lon = Number(lo2.replace(',', '.')); } w.adres = naTekst(/itemprop="streetAddress">([^<]+)</.exec(h)?.[1]) || null; w.miejsc = naTekst(/itemprop="addressLocality">([^<]+)</.exec(h)?.[1]) || null;
    const t = meta(h, 'og:title') || ''; w.ulica = /ulica ([^,]+)/.exec(t)?.[1]; if (w.ulica) w.ulica = ulicaZ(w.ulica.trim()); const lo = (par.Lokalizacja || '').split(',').map((x) => x.trim()).filter(Boolean); w.miasto = lo[1] || (/Kraków/.test(t) ? 'Kraków' : null); w.dzielnica = lo[2]; w.okolica = lo[3] !== w.ulica?.slice(4) ? lo[3] : null;
  } else if (portal === 'adresowo') {
    opis = /<p id="description"[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1]; const t = naTekst(h).replace(/\s+/g, ' '); aktywne = !/Ogłoszenie (wstrzymane|nieaktualne|zakończone|archiwalne)/i.test(t);
    const tt = naTekst(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1]) + ' ' + (meta(h, 'og:title') || ''); w.pokoje = Number(/-(\d)-pokojow/.exec(url)?.[1]) || (/kawalerk/.test(url) ? 1 : null); w.najem = liczba(/((?:\d{1,3}(?: \d{3})+|\d{3,8})) ?zł/.exec(tt)?.[1]) || liczba(/([\d ]{3,7}) zł \/ miesiąc/.exec(t)?.[1]); w.adm = liczba(/\+ opłaty ([\d ]+) zł/.exec(t)?.[1]); w.kaucja = liczba(/Kaucja ([\d ]+) zł/.exec(t)?.[1]); const gl = /(?:miesiąc| zł)(?: \+ opłaty [\d ]+ zł)? (\d{2,3}(?:,\d+)?) m²(?: \d+ pok\p{L}*)?(?: (\d+) piętro| (parter))?/u.exec(t); if (gl) { w.metraz = liczba(gl[1]); if (gl[2] || gl[3]) w.pietro = Number(gl[2] || 0); }
    const sr = adr?.streetAddress || ''; w.ulica = /((?:ul|al|os|pl)\. [^,]+)/.exec(sr)?.[1]; w.miasto = 'Kraków'; w.dzielnica = /Kraków ([^,]+)/.exec(sr)?.[1]; if (!/krak/i.test(sr)) { w.miasto = null; w.dzielnica = null; } const mt = /^(?:Dom|Mieszkanie|Kawalerka)[^,]*?(?:do wynajęcia|na sprzedaż|na wynajem) ([\p{Lu}][^,]+)(?:, ([^,]+?))?(?:, bez pośrednika)? - /u.exec(naTekst(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1])); if (mt) { w.miasto = mt[1].trim(); if (mt[2] && /^(ul|al|os|pl)\./.test(mt[2])) w.ulica = mt[2].trim(); } const dzi = /działka ([\d ]+) m²/.exec(t); if (dzi) w.dzialkaA = liczba(dzi[1]);
    zdj = [...new Set([...h.matchAll(/src="(https:\/\/s\d?\.adresowa\.pl\/oi\/[^"]*xbig[^"]*)"/g)].map((m) => m[1]))].concat(zdj); zdj = zdj.filter((x, i, a) => a.findIndex((y) => y.split('_xbig')[0] === x.split('_xbig')[0]) === i); w.kto = /bez pośrednik|od właściciela/i.test(tt + t.slice(0, 6000)) ? 'właściciel' : null;
  } else {
    // nieznany portal: najdłuższy fragment tekstu, w którym jest mowa o pieniądzach
    const bl = h.replace(/<(script|style|svg|nav|header|footer|form|noscript)\b[\s\S]*?<\/\1>/gi, '').split(/<\/?(?:div|section|article|main|aside|td)\b[^>]*>/i).map((x) => naTekst(x)).filter((x) => x.length > 120);
    opis = bl.sort((a, b) => b.length - a.length).find((x) => /zł|pln|czynsz|kaucj|pok[oó]/i.test(x)) || ld.map((x) => x.description).filter((x) => typeof x === 'string').sort((a, b) => b.length - a.length)[0] || meta(h, 'og:description');
    w.najem = liczba(oferta?.price);
  }
  if (!w.najem && oferta && /PLN|zł/i.test(oferta.priceCurrency || 'PLN')) w.najem = liczba(oferta.price) || null;
  if (!Array.isArray(zdj)) zdj = [zdj].filter(Boolean); const tytul = meta(h, 'og:title') || naTekst(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1]);
  const d = ld.find((x) => x['@type'] === 'RealEstateListing'); if (!opis && !w.najem) return null;
  const p2 = {}; const bu = par['Typ budynku'] || /^([^;(]+)/.exec(par.Budynek || '')?.[1]; if (bu) p2.Budynek = bu.trim().toLowerCase(); const rok = par['Rok budowy'] || /rok budowy: (\d{4})/.exec(par.Budynek || '')?.[1]; if (rok) p2['Rok budowy'] = rok; if (par['Preferowani lokatorzy']) p2['Dla kogo'] = par['Preferowani lokatorzy']; const st = /stan:\s*([^,;]+)/i.exec(par['Charakterystyka mieszkania'] || par['Charakterystyka domu'] || '')?.[1]; if (st) p2.Stan = st.trim(); if (par['Miejsce parkingowe']) p2.Parking = par['Miejsce parkingowe'];
  const dod = [par['Informacje dodatkowe'], par['Wyposażenie'], par.Budynek, par['Rozkład mieszkania']].filter(Boolean).join('. ');
  const gl2 = (tytul || '') + ' ' + (meta(h, 'description') || ''); const sciezka = new URL(url).pathname; const spr = portal !== 'inne' && ((/na sprzedaż|sprzedam|\/sprzedam/i.test(gl2) || /na sprzeda/i.test(odkoduj(par.Kategoria || '') + (par['Typ oferty'] || '')) || (portal === 'adresowo' && /^.{0,200}?(Mieszkanie|Dom|Kawalerka) na sprzedaż/s.test(naTekst(h).replace(/\s+/g, ' '))) || /\/nowy-dom,|\/nowe-mieszkanie,/.test(url)) && !/wynaj/i.test(tytul || ''));
  const typ = /^\/dom/.test(sciezka) || /^\/o\/dom-/.test(sciezka) || /\bdom(y|u)?\b/i.test(odkoduj(par.Kategoria || '') + ' ' + (par['Typ oferty'] || '')) || /^\s*(mały |nowy )?dom\b/i.test(tytul || '') ? 'dom' : 'mieszkanie'; if (!w.miasto && (w.miastoP || w.miejsc)) w.miasto = w.miastoP || w.miejsc;
  const zk = { stan: st || null, rynek: par.Rynek, dzialka: liczba(par['Działka'] || par['Powierzchnia działki']) || w.dzialkaA || null, rodzaj: (par['Rodzaj domu'] && par['Rodzaj domu'] !== 'inny' ? par['Rodzaj domu'] : /^(?:dom )?(bliźniak|szeregow\p{L}*|wolnostojący)/iu.exec(par.Budynek || '')?.[1]) || null, firma: naTekst(par['Źródło'] || '').replace(/^[^:]*:\s*/, '').replace(/\s*,\s*zaktualizowan.*$/s, '').trim() || null, meble: /umeblowan/i.test(par['Wyposażenie'] || '') || undefined, akt: /dostępn/i.test(par['Status oferty'] || '') ? null : /zaktualizowan\p{L}*:?\s*(\d\d)\.(\d\d)\.(\d{4})/iu.exec(par['Źródło'] || '')?.slice(1).reverse().join('-') || null, inwestycja: par.Inwestycja || null, odbior: /pierwotn/i.test(par.Rynek || '') ? par['Termin realizacji'] || par['Dostępny'] || null : null };
  return { aktywne, typ, zk, tytul: tytul?.replace(/\s*[-|•]\s*(domiporta\.pl|adresowo\.pl|nieruchomosci-online\.pl).*$/i, ''), opis, ...w, lat: Number(geo?.latitude) || w.lat || null, lon: Number(geo?.longitude) || w.lon || null, przyblizona: true, zdjecia: zdj, udogodnienia: dod ? fakty('', dod).udogodnienia : [], dodane: d?.datePosted, par: p2, sprzedaz: spr };
}

const RYNEK = [50.06168, 19.93733];
export function odRynku(lat, lon) { if (!lat || !lon) return null; const r = Math.PI / 180, a = Math.sin((lat - RYNEK[0]) * r / 2) ** 2 + Math.cos(RYNEK[0] * r) * Math.cos(lat * r) * Math.sin((lon - RYNEK[1]) * r / 2) ** 2; return Math.round(2 * 6371 * Math.asin(Math.sqrt(a)) * 10) / 10; }
function data(s) {
  if (!s) return null; let m; const n = new Date();
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(s)) && m[2] >= 1 && m[2] <= 12 && m[1] <= 31) { let r = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : n.getFullYear(); if (!m[3] && Number(m[2]) < n.getMonth() - 1) r++; return `${r}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if (/natychmiast|zaraz|od ręki/i.test(s)) return 'zaraz';
  const mi = ['stycz', 'lut', 'mar', 'kwie', 'maj', 'czerw', 'lip', 'sierp', 'wrze', 'paźdz', 'listop', 'grud']; m = /^(\d{1,2}) (\p{L}+)(?: (\d{4}))?/u.exec(s); const im = m && mi.findIndex((x) => m[2].toLowerCase().startsWith(x));
  if (m && im >= 0) { let r = Number(m[3]) || n.getFullYear(); if (!m[3] && im < n.getMonth() - 1) r++; return `${r}-${String(im + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return s;
}
const ulicaZ = (n) => /^(ul|al|os|pl)\b\.?/i.test(n) ? n : /^osiedle /i.test(n) ? n.replace(/^osiedle /i, 'os. ') : /^aleja /i.test(n) ? n.replace(/^aleja /i, 'al. ') : 'ul. ' + n;
// składa pola portalu i opis w jeden zapis
const OSIEDLA = /^(Łuczanowice|Kościelniki|Górka Kościelnicka|Wyciąże|Przylasek|Ruszcza|Branice|Pleszów|Mogiła|Lubocza|Grębałów|Kantorowice|Węgrzynowice|Wolica|Wadów|Wróżenice|Tonie|Bronowice|Olszanica|Bielany|Przegorzały|Chełm|Wola Justowska|Tyniec|Kostrze|Bodzów|Pychowice|Skotniki|Sidzina|Kobierzyn|Kliny|Swoszowice|Opatkowice|Jugowice|Rajsko|Kosocice|Soboniowice|Wróblowice|Zbydniowice|Lusina|Bieżanów|Rybitwy|Przewóz|Rżąka|Złocień|Witkowice|Górka Narodowa|Zesławice|Mistrzejowice|Czyżyny|Ruczaj|Zakrzówek|Dębniki)( |$)/i;
export function zloz(b, portal) {
  const opis = naTekst(b.opis || ''); const f = fakty(b.tytul, opis);
  if (b.zTresci) b.sprzedaz = b.dzial ? b.dzial === 'zakup' : wygladaNaSprzedaz(`${b.tytul || ''}\n${opis}`, b.podpowiedz);
  const tr = b.zTresci ? `${b.tytul || ''}\n${opis}` : '', gdzie = b.zTresci && !b.miasto ? miejscowoscZ(tr) : null; if (gdzie) { b.miasto = gdzie.nazwa; if (gdzie.gmina) b.okolica = `gmina ${gdzie.gmina}`; }
  if (b.zTresci) { b.typ ||= typZTresci(tr); if (b.typ === 'dom') { const r = /wolnostoj|bliźniak|szereg/i.exec(tr)?.[0].toLowerCase(); if (r) b.zk = { ...b.zk, rodzaj: { wolnostoj: 'wolnostojący', bliźniak: 'bliźniak', szereg: 'szeregowiec' }[r] }; } }
  const typ = b.typ || (/^[^\n]{0,80}\b(dom|domu|domek|bliźniak|szeregow\p{L}*)\b(?! (kultury|pracy|studenc))/iu.test((b.tytul || opis).trim()) && !/mieszkani[ea] w (dom|szereg)/i.test(b.tytul || opis.slice(0, 200)) ? 'dom' : 'mieszkanie');
  const zk = b.sprzedaz ? zakupZ({ ...b, typ }, opis, f) : null;
  if (b.adm && b.najem && b.adm === b.najem) b.adm = null; // częsty błąd wystawiających: ta sama kwota w obu polach
  const k = zk ? { razem: zk.cena, skladniki: zk.cena ? [{ k: 'najem', nazwa: 'Cena', kwota: zk.cena, rodzaj: 'wliczone', z: 'portal' }] : [], jednorazowe: [], wCzynszu: [], wCzynszuPewne: [], niejasne: [], pewnosc: zk.cena ? 'wysoka' : 'niska', uwagi: [...(zk.inna ? [`W treści widnieje inna cena: ${zk.inna.toLocaleString('pl-PL')} zł`] : []), ...zk.uwagi] } : koszty(`${opis}`, { najem: b.waluta && b.waluta !== 'PLN' ? null : b.najem, adm: b.adm, kaucja: b.kaucja, bezProwizji: /bez prowizji|0 ?% prowizji/i.test(b.tytul || '') });
  const uwagi = []; const u = [...new Set([...(b.udogodnienia || []), ...f.udogodnienia])]; if (b.winda === false && u.includes('winda')) u.splice(u.indexOf('winda'), 1);
  if (u.includes('garaż / miejsce postojowe') && u.includes('garaż')) u.splice(u.indexOf('garaż'), 1); if (u.includes('komórka lokatorska') && u.includes('piwnica')) u.splice(u.indexOf('piwnica'), 1);
  if (b.metraz && f.metraz && !b.recznie && Math.abs(b.metraz - f.metraz) / b.metraz > .35) f.metraz = null;
  const poza = b.miasto && !/^krak[oó]w$/i.test(b.miasto) ; // poza Krakowem dzielnica z opisu tylko by myliła
  const calk = b.zTresci && /powierzchni\p{L}* całkowit\p{L}*:? (?:\p{L}+ )?(\d{2,3}(?:[.,]\d{1,2})?) ?m/iu.exec(tr)?.[1]; const ulica = b.ulica || f.ulica || null; const lat = Number(b.lat) || null, lon = Number(b.lon) || null;
  const par = { ...(b.par || {}) }; if (calk) par['Powierzchnia całkowita'] = `${calk} m²`; if (f.okazjonalny) par.Umowa = 'najem okazjonalny'; if (f.minOkres) par['Najkrócej na'] = f.minOkres;
  const dz = b.zk?.dzialka >= 20 && typ === 'dom' ? Math.round(b.zk.dzialka) : null; if (dz && !zk) par['Działka'] = `${dz.toLocaleString('pl-PL')} m²`; if (!zk && typ === 'dom' && b.zk?.rodzaj) par.Budynek = b.zk.rodzaj;
  return { portal: portal.nazwa, portalId: portal.id, dzial: zk ? 'zakup' : 'najem', ...(b.dzial ? { wybrany: b.dzial } : {}), typ, ...(zk ? { zakup: zk.zakup } : dz ? { dzialka: dz } : {}), odKrakowa: odKrakowa(lat, lon), tytul: (b.tytul || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null, opis: opis.slice(0, 12000), koszty: k, metraz: b.metraz || f.metraz || null, pokoje: b.pokoje || f.pokoje || null, pietro: b.pietro ?? f.pietro ?? null, pieter: b.pieter || f.pieter || null,
    od: data(b.od) || data(f.od) || null, ulica, dzielnica: poza ? null : b.dzielnica || f.dzielnica || null, okolica: b.okolica && b.okolica !== b.dzielnica ? b.okolica : null, miasto: b.miasto || null, ...(gdzie ? { proby: gdzie.proby } : {}), lat, lon, przyblizona: !!b.przyblizona, rynek: odRynku(lat, lon),
    zwierzeta: f.zwierzeta && b.zwierzeta && f.zwierzeta !== b.zwierzeta ? 'do uzgodnienia' : b.zwierzeta || f.zwierzeta || null, udogodnienia: u.map((x) => x), kto: zk?.zakup.rynek === 'pierwotny' && b.kto === 'właściciel' ? null : b.slabeKto ? (f.kto || b.kto) : b.kto || f.kto || null, kontakt: b.kontakt?.trim() || null, telefon: (b.telefon || f.telefon || '').replace(/^\+?48\s*(?=\d{3})/, '').replace(/^(\d{3})\s?(\d{3})\s?(\d{3})$/, '$1 $2 $3') || null, dodane: data(b.dodane), ...(b.zk?.akt ? { zmienione: b.zk.akt } : {}), par, uwagi };
}
// dzial: wybrany ręcznie; podpowiedz: dział, w którym ogłoszenie dodano
export const zTresci = (tekst, portal, tytul, { dzial, podpowiedz } = {}) => zloz({ tytul, dzial, podpowiedz, zTresci: true, opis: String(tekst).replace(/\n/g, '<br>') }, portal);

export function zeStrony(html, url, status = 200) {
  const portal = portalZ(url); let b = null;
  if (status === 404 || status === 410) throw new BladCzytania('zniknelo', `Tego ogłoszenia nie ma już na portalu ${portal.nazwa}.`);
  if (portal.id === 'facebook') {
    const t = meta(html, 'og:title') || '', d = meta(html, 'og:description') || '';
    if (/login|checkpoint/.test(new URL(url).pathname) || /zaloguj|log in|log into/i.test(t) || !d || d.length < 40) throw new BladCzytania('tresc', 'Facebook nie pokazuje ogłoszeń bez logowania.');
    return { ...zloz({ zTresci: true, tytul: t.replace(/ \| Facebook$/, ''), opis: d.replace(/\n/g, '<br>') }, portal), aktywne: true, zdjecia: metaWsz(html, 'og:image') };
  }
  if ([401, 403, 405, 429, 503].includes(status)) throw new BladCzytania('blokada', `${portal.nazwa} chwilowo nie wpuszcza serwera.`);
  try { b = portal.id === 'otodom' ? otodom(html) : portal.id === 'olx' ? olx(html) : ['gratka', 'morizon'].includes(portal.id) ? gratka(html, url, portal.id) : null; } catch (e) { if (e instanceof BladCzytania) throw e; }
  if (!b) b = ogolny(html, url, portal.id);
  if (!b || (!b.opis && !b.najem)) throw new BladCzytania('nieznane', 'Nie udało się odczytać tej strony.');
  if (!b.metraz) { const m = /(?<!\d)(\d{2,3})(?:-\d{1,2})?-?m2(?![a-z0-9])/i.exec(new URL(url).pathname); if (m && m[1] >= 12 && m[1] <= 400) b.metraz = Number(m[1]); }
  return { ...zloz(b, portal), aktywne: b.aktywne !== false, zdjecia: [...new Set((b.zdjecia?.length ? b.zdjecia : b.zdjeciaZ || []).filter((x) => typeof x === 'string' && x.startsWith('http')))].slice(0, 30) };
}
export async function czytaj(url) { const r = await pobierz(url); return { ...zeStrony(r.html, r.url, r.status), adres: r.url }; }
