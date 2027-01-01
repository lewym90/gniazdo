// Gniazdo — serwer. Bez zewnętrznych bibliotek: node:http, node:sqlite, node:crypto.
// Dostaje link do ogłoszenia, czyta je w całości, liczy koszty, zapisuje zdjęcia i oddaje wszystko aplikacji.
// Uruchomienie: PORT=19020 GNIAZDO_DANE=/var/lib/gniazdo node gniazdo.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { czytaj, pobierz, linkiZ, portalZ, kluczZ, zTresci, odRynku, BladCzytania } from './czytnik.mjs';
import { praca, pasuje, uruchomSzukanie, KATEGORIE, katZ } from './szukanie.mjs';
import { odKrakowa, kluczInwestycji } from './zakup.mjs';
import { wybierzPost } from './post.mjs';
import zlib from 'node:zlib';

export const WERSJA = '1.4.4';
const TRESCI = '1.4.4'; // jak wyżej, ale tylko dla postów i wklejonych treści
const LICZENIE = '1.4.0'; // zmienia się tylko wtedy, gdy ogłoszenia trzeba przeczytać od nowa innymi zasadami
const PORT = Number(process.env.PORT || 19020);
const DANE = process.env.GNIAZDO_DANE || './dane';
const ORIGINS = (process.env.GNIAZDO_ORIGINS || 'https://lewym90.github.io,http://localhost:8767,http://127.0.0.1:8767').split(',');
const MIN_WOLNE = 3 * 1024 ** 3;
const MAX_ZDJEC = 24, MAX_ZDJECIE = 12e6, MAX_JSON = 256 * 1024;
const CO_ILE = 20 * 3600e3, CO_ILE_ZAKUP = 72 * 3600e3; // tak często sprawdzamy, czy ogłoszenie dalej wisi i ile kosztuje
const P_ZDJ = path.join(DANE, 'zdjecia');
for (const d of [DANE, P_ZDJ]) fs.mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(path.join(DANE, 'gniazdo.db'));
db.exec(`
  PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;
  CREATE TABLE IF NOT EXISTS ustawienia (klucz TEXT PRIMARY KEY, wartosc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS urzadzenia (id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, nazwa TEXT NOT NULL, utworzone INTEGER NOT NULL, ostatnio INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ogloszenia (
    id TEXT PRIMARY KEY, klucz TEXT UNIQUE, url TEXT, stan TEXT NOT NULL, blad TEXT, dane TEXT, reczne TEXT, historia TEXT, notatka TEXT NOT NULL DEFAULT '',
    ulubione INTEGER NOT NULL DEFAULT 0, odpada INTEGER NOT NULL DEFAULT 0, znikla INTEGER, wlasna INTEGER NOT NULL DEFAULT 0, utworzone INTEGER NOT NULL, sprawdzone INTEGER);
  CREATE TABLE IF NOT EXISTS zdjecia (ogl TEXT NOT NULL, nr INTEGER NOT NULL, mime TEXT NOT NULL, zrodlo TEXT, PRIMARY KEY (ogl, nr));
`);

for (const k of ['znalezione INTEGER NOT NULL DEFAULT 0', 'powiadomione INTEGER NOT NULL DEFAULT 1', "dzial TEXT NOT NULL DEFAULT 'najem'", "typ TEXT NOT NULL DEFAULT 'mieszkanie'", 'grupa TEXT', 'warianty TEXT']) try { db.exec('ALTER TABLE ogloszenia ADD COLUMN ' + k); } catch { /* już jest */ }

const teraz = () => Date.now();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const losowe = (n = 12) => crypto.randomBytes(n).toString('base64url');
const ust = (k) => db.prepare('SELECT wartosc FROM ustawienia WHERE klucz = ?').get(k)?.wartosc ?? null;
const ustaw = (k, v) => db.prepare('INSERT INTO ustawienia (klucz, wartosc) VALUES (?, ?) ON CONFLICT(klucz) DO UPDATE SET wartosc = excluded.wartosc').run(k, v);
const spij = (ms) => new Promise((o) => setTimeout(o, ms));
const wez = (id) => db.prepare('SELECT * FROM ogloszenia WHERE id = ?').get(id);
const J = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

// ---------- hasło i urządzenia (tak samo jak w Wirze i Łączniku) ----------
export function hashHasla(haslo) { const sol = crypto.randomBytes(16); return `scrypt$${sol.toString('base64')}$${crypto.scryptSync(String(haslo), sol, 64, { N: 16384, r: 8, p: 1 }).toString('base64')}`; }
function sprawdzHaslo(haslo, zapis) {
  const [alg, s, h] = String(zapis || '').split('$'); if (alg !== 'scrypt' || !s || !h) return false; const oczek = Buffer.from(h, 'base64');
  return crypto.timingSafeEqual(oczek, crypto.scryptSync(String(haslo ?? ''), Buffer.from(s, 'base64'), oczek.length, { N: 16384, r: 8, p: 1 }));
}
if (!ust('sekret')) ustaw('sekret', losowe(32));
const SEKRET = ust('sekret');
const podpis = (id, dev) => crypto.createHmac('sha256', SEKRET).update(`${id}|${dev}`).digest('base64url').slice(0, 32);
const ipKlienta = (req) => { const x = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean); return x.length ? x.at(-1) : req.socket.remoteAddress || '?'; };
const proby = new Map(); const OKNO = 15 * 60e3, MAX_PROB = 8;
function zablokowany(ip) { const p = proby.get(ip); if (!p) return 0; if (teraz() - p.t > OKNO) { proby.delete(ip); return 0; } return p.n >= MAX_PROB ? Math.ceil((OKNO - (teraz() - p.t)) / 60e3) : 0; }
function nieudana(ip) { const p = proby.get(ip); if (!p || teraz() - p.t > OKNO) proby.set(ip, { n: 1, t: teraz() }); else p.n++; }
function urzadzenie(t) { if (!t) return null; const d = db.prepare('SELECT * FROM urzadzenia WHERE token = ?').get(sha(t)); if (d && teraz() - d.ostatnio > 60e3) db.prepare('UPDATE urzadzenia SET ostatnio = ? WHERE id = ?').run(teraz(), d.id); return d || null; }

// ---------- zdjęcia ----------
const wolne = () => { try { const s = fs.statfsSync(DANE); return s.bavail * s.bsize; } catch { return Infinity; } };
export function rodzajObrazu(b) {
  if (b.length < 100) return null; if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'; if (b.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'; if (b.toString('latin1', 4, 12) === 'ftypavif') return 'image/avif'; return null;
}
const plikZdj = (ogl, nr) => path.join(P_ZDJ, ogl, String(nr));
const zdjecia = (ogl) => db.prepare('SELECT nr, zrodlo FROM zdjecia WHERE ogl = ? ORDER BY nr').all(ogl);
function zapiszZdjecie(ogl, buf, zrodlo, nr) {
  const mime = rodzajObrazu(buf); if (!mime || wolne() < MIN_WOLNE || !wez(ogl)) return false;
  nr ??= (db.prepare('SELECT MAX(nr) m FROM zdjecia WHERE ogl = ?').get(ogl).m ?? -1) + 1;
  fs.mkdirSync(path.join(P_ZDJ, ogl), { recursive: true }); fs.writeFileSync(plikZdj(ogl, nr), buf);
  db.prepare('INSERT OR REPLACE INTO zdjecia (ogl, nr, mime, zrodlo) VALUES (?, ?, ?, ?)').run(ogl, nr, mime, zrodlo || null); return true;
}
const wToku = new Map(); // id → ile zdjęć jeszcze się pobiera
async function pobierzZdjecia(ogl, adresy, { maks = MAX_ZDJEC, dobierz = false } = {}) {
  const mam = new Set(zdjecia(ogl).map((z) => z.nr)); if (mam.size && !dobierz) return; // zdjęcia zapisujemy raz, przy pierwszym odczycie
  const lista = adresy.slice(0, maks).map((u, nr) => ({ u, nr })).filter((x) => !mam.has(x.nr)); if (!lista.length) return; wToku.set(ogl, lista.length);
  const rob = async () => { for (let x; (x = lista.shift());) { for (let p = 0; p < 2; p++) { try { const r = await pobierz(x.u, { typ: 'image/jpeg,image/webp,image/png,*/*;q=0.5', maks: MAX_ZDJECIE, dane: true }); if (r.status === 200 && zapiszZdjecie(ogl, r.buf, x.u, x.nr)) break; } catch { /* spróbuj raz jeszcze */ } if (!wez(ogl)) return; await spij(600); } wToku.set(ogl, Math.max(0, (wToku.get(ogl) || 1) - 1)); } };
  await Promise.all([rob(), rob(), rob()]); wToku.delete(ogl);
}

// ---------- położenie z adresu (gdy portal nie podał współrzędnych) ----------
let ostGeo = 0;
// środek tak dużej dzielnicy wypada kilometry od mieszkania, więc bez ulicy lepiej nie pokazywać żadnego miejsca
const DUZE = /^(Dębniki|Podgórze|Nowa Huta|Prądnik|Zwierzyniec|Swoszowice|Bieżanów|Prokocim|Podgórze Duchackie|Wzgórza|Mistrzejowice|Czyżyny|Bronowice|Śródmieście|Łagiewniki)/;
// długa ulica to na mapie kilka odcinków; bierzemy numer domu albo odcinek w podanej dzielnicy, a gdy dalej nie wiadomo który, nie zgadujemy
export function wybierzMiejsce(l, d, q) {
  l = (l || []).filter((x) => /Kraków/.test(x.display_name)); if (!l.length) return null; const nr = /^[^,]*? (\d+\p{L}?)$/iu.exec(d.ulica || '')?.[1]?.toLowerCase();
  const dom = nr && l.find((x) => String(x.address?.house_number || '').toLowerCase().split(/[,;/ ]/).includes(nr)); if (dom) return dom;
  const wDz = d.dzielnica && !q.startsWith(d.dzielnica) ? l.filter((x) => x.display_name.includes(d.dzielnica)) : []; if (wDz.length) l = wDz;
  const p = l.map((x) => ({ lat: Number(x.lat), lon: Number(x.lon) })); const rozrzut = Math.max(...p.map((a) => km(a, p[0]))); return rozrzut > 1.8 ? null : l[Math.floor(l.length / 2)] && l[0];
}
async function polozenie(d) {
  if (d.lat || process.env.GNIAZDO_BEZ_GEO === '1') return d;
  const poza = d.miasto && !/krak/i.test(d.miasto), ul = d.ulica?.replace(/^(ul|al|pl)\. /, '').replace(/^os\. /, 'osiedle ');
  const proby = d.proby?.length && poza ? [ul && `${ul}, ${d.miasto}`, ...d.proby] : poza ? [ul && `${ul}, ${d.miasto}`, d.miasto] : [ul && `${ul}, Kraków`, d.dzielnica && !DUZE.test(d.dzielnica) && `${d.dzielnica}, Kraków`];
  for (const q of proby.filter(Boolean)) {
    await spij(Math.max(0, ostGeo + 1100 - teraz())); ostGeo = teraz();
    try {
      const r = await pobierz(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&addressdetails=1&countrycodes=pl&bounded=1&viewbox=${d.proby ? '18.9,50.7,21.6,49.1' : poza ? '19.35,50.4,20.6,49.7' : '19.75,50.15,20.25,49.95'}&q=${encodeURIComponent(q)}`, { typ: 'application/json', czas: 10000, ua: `Gniazdo/${WERSJA} (github.com/lewym90/gniazdo; uzytek domowy)` });
      const l = JSON.parse(r.html); const nazwa = d.proby?.includes(q) ? q : d.miasto; const w = poza ? l.find((x) => ['place', 'boundary', 'highway', 'building'].includes(x.category) && x.display_name.split(', ').includes(nazwa) && /małopolsk/i.test(x.display_name)) : wybierzMiejsce(l, d, q); if (w) { const lat = Number(w.lat), lon = Number(w.lon); return { ...d, ...(poza ? { miasto: nazwa } : {}), lat, lon, przyblizona: true, rynek: odRynku(lat, lon), odKrakowa: odKrakowa(lat, lon), geo: true }; }
    } catch { /* bez mapy też działa */ }
  }
  return d;
}

const ZDJEC_ZNALEZIONE = 8, ZDJEC_ZAKUP = 4, doZdjec = new Set(); // znalezione dostają kilka zdjęć, resztę dopiero po „Zostaw”
// ---------- czytanie ----------
const kolejka = []; let pracuje = 0;
function zaplanuj(id, odswiez = false) { if (!kolejka.some((x) => x.id === id)) kolejka.push({ id, odswiez }); ruszaj(); }
function ruszaj() { while (pracuje < 2 && kolejka.length) { const z = kolejka.shift(); pracuje++; przeczytaj(z).catch((e) => console.error('czytanie', e)).finally(() => { pracuje--; ruszaj(); }); } }
// znalezione zeszło z portalu: znika, a reszta mieszkań z tej samej inwestycji zostaje przeczytana na nowo
function zniklo(o) { for (const v of J(o.warianty, [])) db.prepare("UPDATE widziane SET wynik = 'czeka', proby = 0 WHERE klucz = ?").run(kluczZ(v.url)); usun(o.id); }
async function przeczytaj({ id, odswiez }) {
  const o = wez(id); if (!o?.url) return; const stare = J(o.dane);
  try {
    let d = await czytaj(o.url); const { zdjecia: zd, aktywne, adres, ...dane } = d;
    d = await polozenie(dane); if (!wez(id)) return;
    if (o.znalezione && !o.odpada) { const kat = katZ(d.dzial, d.typ); if (['stare', 'nie to', 'do remontu', 'za daleko'].includes(pasuje(d, szukanie.ustawienia(kat), kat))) return usun(id); }
    // skrócony link (np. z aplikacji telefonu) po rozwinięciu może być ogłoszeniem, które już mamy
    const k = kluczZ(adres); if (k !== o.klucz && adres !== o.url) { const inne = db.prepare('SELECT id FROM ogloszenia WHERE klucz = ? AND id != ?').get(k, id); if (inne && !stare) { usun(id); return; } if (!inne) db.prepare('UPDATE ogloszenia SET klucz = ?, url = ? WHERE id = ?').run(k, adres, id); }
    let his = J(o.historia, []); const inaczejLiczone = stare && stare.wersja !== LICZENIE; d.wersja = LICZENIE; const byla = stare?.koszty?.razem, jest = d.koszty.razem;
    if (stare && !inaczejLiczone && byla && jest && Math.abs(byla - jest) >= 1) his = [...his, { t: teraz(), z: byla, na: jest }].slice(-20);
    db.prepare("UPDATE ogloszenia SET stan = 'gotowe', blad = NULL, dane = ?, historia = ?, sprawdzone = ?, znikla = ?, dzial = ?, typ = ? WHERE id = ?").run(JSON.stringify(d), JSON.stringify(his), teraz(), aktywne ? null : o.znikla || teraz(), d.dzial, d.typ, id);
    if (o.znalezione && !aktywne) return zniklo(o); if (zd?.length) await pobierzZdjecia(id, zd, { maks: !o.znalezione ? MAX_ZDJEC : d.dzial === 'zakup' ? ZDJEC_ZAKUP : ZDJEC_ZNALEZIONE, dobierz: !o.znalezione && doZdjec.delete(id) });
  } catch (e) {
    const zn = e instanceof BladCzytania; if (!zn) console.error('czytanie', o.url, e);
    if (stare && o.znalezione && zn && e.rodzaj === 'zniknelo') return zniklo(o);
    if (stare) { if (zn && e.rodzaj === 'zniknelo') db.prepare('UPDATE ogloszenia SET znikla = COALESCE(znikla, ?), sprawdzone = ? WHERE id = ?').run(teraz(), teraz(), id); else db.prepare('UPDATE ogloszenia SET sprawdzone = ? WHERE id = ?').run(teraz(), id); return; }
    if (zn) console.log(`[nie odczytano] ${e.rodzaj} ${o.url}`);
    db.prepare('UPDATE ogloszenia SET stan = ?, blad = ?, sprawdzone = ? WHERE id = ?').run(zn && e.rodzaj === 'zniknelo' ? 'blad' : 'tresc', zn ? e.message : 'Nie udało się odczytać tej strony.', teraz(), id);
  }
}
async function zapiszTresc(o, tekst, dzial) {
  const portal = o.url ? portalZ(o.url) : o.klucz.startsWith('zrzut:') ? { id: 'facebook', nazwa: 'Facebook' } : { id: 'wlasne', nazwa: 'Wklejone' };
  const d = await polozenie(zTresci(tekst, portal, '', { dzial, podpowiedz: o.dzial })); d.tytul = null;
  db.prepare("UPDATE ogloszenia SET stan = 'gotowe', blad = NULL, dane = ?, wlasna = 1, sprawdzone = ?, dzial = ?, typ = ? WHERE id = ?").run(JSON.stringify(d), teraz(), d.dzial, d.typ, o.id);
}
// ---------- zrzuty ekranu (Facebook): tekst czyta tesseract na tym serwerze, nic nie wychodzi na zewnątrz ----------
const TESSERACT = process.env.GNIAZDO_TESSERACT || 'tesseract';
function tess(plik, ...opcje) {
  return new Promise((ok) => {
    const p = spawn(TESSERACT, [plik, 'stdout', '-l', 'pol+eng', ...opcje], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, OMP_THREAD_LIMIT: '1' } }); let o = '';
    const t = setTimeout(() => p.kill('SIGKILL'), 90e3); p.stdout.on('data', (c) => { if (o.length < 2e5) o += c; }); p.on('error', () => { clearTimeout(t); ok(null); }); p.on('close', (k) => { clearTimeout(t); ok(k === 0 ? o : null); });
  });
}
const SMIECI = /^(lubię to!?|komentarz\w*|udostępnij|wyślij|obserwuj\w*|dołącz|odpowiedz|wyświetl (więcej|tłumaczenie|mniej)|zobacz (więcej|tłumaczenie|oryginał)|oceń (to )?tłumaczeni.*|rate this translation|pokaż (oryginał|tłumaczenie)|.* · ?dołącz.*|.*(godz|min|dni)\. ?[·*•-].{0,4}|napisz( coś| komentarz)?.*|skomentuj.*|marketplace|wyślij wiadomość.*|wyślij do sprzedawcy.*|opis sprzedawcy|szczegóły|zapisz|wiadomość|szukaj.*|\d+ (komentarz\w*|udostępnie\w*|osób|polubie\w*).*|najtrafniejsze|autor|like|comment|share|see more|see translation|\d{1,2}:\d{2}.*|.{0,3})$/i;
// Zwykłe czytanie gubi czasem całą linię, np. cenę między kreskami i emotikonami. Drugie, linia po linii, uzupełnia tylko to, czego brakuje.
const pary = (l) => { const t = l.toLowerCase().replace(/[^\p{L}]/gu, ''), z = new Set(); for (let i = 0; i < t.length - 1; i++) z.add(t.slice(i, i + 2)); return z; };
const taSama = (a, b) => { if (!a.size || !b.size) return false; let n = 0; for (const x of a) if (b.has(x)) n++; const m = Math.min(a.size, b.size); return 2 * n / (a.size + b.size) >= .55 || (m >= 9 && n / m >= .75); };
const kwoty = (l) => [...l.matchAll(/\d[\d .]*\d/g)].map((m) => m[0].replace(/\D/g, '')).filter((x) => x.length >= 3);
export function uzupelnij(glowny, tsv) {
  const linie = new Map(); for (const w of String(tsv || '').split('\n').slice(1)) { const k = w.split('\t'); if (k[0] !== '5' || !k[11]?.trim()) continue; const kl = k.slice(1, 5).join(); if (!linie.has(kl)) linie.set(kl, []); linie.get(kl).push([k[11].trim(), Number(k[10])]); }
  const g = String(glowny).split('\n').map((t) => ({ t, p: pary(t) })); let ost = -1;
  for (const sl of linie.values()) {
    while (sl.length && (sl[0][1] < 60 || !/[\p{L}\d]{2}/u.test(sl[0][0])) && !/^\d/.test(sl[0][0])) sl.shift(); if (!sl.length) continue;
    const t = sl.map((x) => x[0]).join(' '), pewnosc = sl.reduce((a, x) => a + x[1] * x[0].length, 0) / sl.reduce((a, x) => a + x[0].length, 0), p = pary(t); const i = g.findIndex((x) => taSama(p, x.p));
    if (i >= 0) { if (!kwoty(g[i].t).length && kwoty(t).length && pewnosc >= 75 && kwoty(t).every((k) => !kwoty(glowny).includes(k))) g[i] = { t, p }; ost = i; continue; }
    if (pewnosc < 75 || (t.match(/\p{L}{3,}/gu) || []).length < (kwoty(t).length ? 1 : /\d/.test(t) ? 2 : 3)) continue; g.splice(++ost, 0, { t, p });
  }
  return g.map((x) => x.t).join('\n');
}
export async function ocr(plik) { const a = await tess(plik, '--psm', '3'); if (a === null) return null; return uzupelnij(a, await tess(plik, '--psm', '6', 'tsv')); }
export function sklejZrzuty(teksty) {
  const w = [], byly = new Set(); const kl = (l) => l.toLowerCase().replace(/[^\p{L}\d]/gu, '');
  for (const t of teksty) for (let l of String(t).split('\n')) {
    l = l.replace(/[ \t]+/g, ' ').replace(/^[^\p{L}\d(+*•\-–]+/u, '').replace(/\bz[1lIt]\b/g, 'zł').replace(/(\d) ?z[1lI](?!\p{L})/gu, '$1 zł').replace(/\bm[?”"'°](?=\s|[,.;)]|$)/g, 'm²').trim(); if (!l) { if (w.at(-1)) w.push(''); continue; }
    l = l.replace(/^a (?=\p{Lu})/u, '').replace(/^(?!w |z |i |o |u |a |na |od |do |ul |za |po |ok |nr |we |ze )\p{Ll}{1,2} (?=\p{Lu})/u, ''); if (SMIECI.test(l) || /^lubię to!? .*(komentarz|udostępnij)/i.test(l)) continue; const k = kl(l); if (k.length > 8 && byly.has(k)) continue; byly.add(k); w.push(l);
  }
  // zdanie złamane przez szerokość ekranu wraca do jednej linii
  const s = []; for (const l of w) { const p = s.at(-1); if (p && l && /[\p{Ll},+(]$/u.test(p) && p.length > 26 && /^[\p{Ll}\d+(]/u.test(l) && !/^\d+ ?(zł|pln)/i.test(l)) s[s.length - 1] = `${p} ${l}`; else if (p && l && p.length > 26 && /^(zł|pln)\b/i.test(l)) s[s.length - 1] = `${p} ${l}`; else s.push(l); }
  return s.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function odczytajZrzuty(id) {
  const kat = path.join(DANE, 'zrzuty', id); let pliki = []; try { pliki = fs.readdirSync(kat).sort((a, b) => parseInt(a) - parseInt(b)); } catch { /* */ }
  const teksty = []; let brak = false; for (const f of pliki) { const t = await ocr(path.join(kat, f)); if (t === null) brak = true; else teksty.push(t); }
  fs.rmSync(kat, { recursive: true, force: true }); const o = wez(id); if (!o) return; const tekst = sklejZrzuty(teksty.map((t, i) => wybierzPost(t, i, teksty.length)));
  if (tekst.replace(/\s/g, '').length < 40) { db.prepare("UPDATE ogloszenia SET stan = 'tresc', blad = ? WHERE id = ?").run(brak ? 'Serwer nie umie jeszcze czytać zrzutów. Uruchom na nim: gniazdo aktualizuj' : 'Na zrzutach nie widać treści ogłoszenia.', id); return; }
  await zapiszTresc(o, tekst);
}
function usun(id) { db.prepare('DELETE FROM ogloszenia WHERE id = ?').run(id); db.prepare('DELETE FROM zdjecia WHERE ogl = ?').run(id); fs.rmSync(path.join(P_ZDJ, id), { recursive: true, force: true }); fs.rmSync(path.join(DANE, 'zrzuty', id), { recursive: true, force: true }); }

// po restarcie dokończ to, co było w trakcie
for (const o of db.prepare("SELECT id, url FROM ogloszenia WHERE stan = 'czyta'").all()) if (fs.existsSync(path.join(DANE, 'zrzuty', o.id))) odczytajZrzuty(o.id); else if (o.url) zaplanuj(o.id); else usun(o.id);
// po nowej wersji kosztów przelicz to, co już zapisane, bez czekania na dobowe sprawdzenie
// posty i wklejone treści czyta serwer sam, więc nowe zasady obejmują je od razu
if (ust('tresci') !== TRESCI) { for (const o of db.prepare("SELECT * FROM ogloszenia WHERE stan = 'gotowe' AND (wlasna = 1 OR json_extract(dane, '$.portalId') = 'facebook')").all()) { const d = J(o.dane); if (d?.opis) { const n = zTresci(d.portalId === 'facebook' ? wybierzPost(d.opis) : d.opis, { id: d.portalId, nazwa: d.portal }, '', { dzial: d.wybrany, podpowiedz: o.dzial }); const zapisz = (x) => db.prepare('UPDATE ogloszenia SET dane = ?, dzial = ?, typ = ? WHERE id = ?').run(JSON.stringify({ ...x, tytul: null }), x.dzial, x.typ, o.id); zapisz(n); if (process.env.GNIAZDO_BEZ_STARTU !== '1') polozenie(n).then((x) => { if (x.lat && wez(o.id)) zapisz(x); }).catch(() => {}); } } ustaw('tresci', TRESCI); }
if (ust('koszty') !== LICZENIE) { db.prepare("UPDATE ogloszenia SET sprawdzone = 0 WHERE stan = 'gotowe' AND wlasna = 0 AND url IS NOT NULL AND znikla IS NULL").run(); ustaw('koszty', LICZENIE); if (process.env.GNIAZDO_BEZ_STARTU !== '1') db.prepare("SELECT id FROM ogloszenia WHERE stan = 'gotowe' AND sprawdzone = 0").all().forEach((o, i) => setTimeout(() => zaplanuj(o.id, true), 2000 + i * 4000).unref()); }
// raz na dobę każde ogłoszenie: czy dalej wisi i czy nie zmieniła się cena (po jednym, bez pośpiechu)
if (process.env.GNIAZDO_BEZ_STARTU !== '1') setInterval(() => {
  const o = db.prepare("SELECT id FROM ogloszenia WHERE stan = 'gotowe' AND url IS NOT NULL AND wlasna = 0 AND odpada = 0 AND znikla IS NULL AND sprawdzone < CASE WHEN dzial = 'zakup' AND znalezione = 1 THEN ? ELSE ? END ORDER BY sprawdzone LIMIT 1").get(teraz() - CO_ILE_ZAKUP, teraz() - CO_ILE);
  if (o) zaplanuj(o.id, true);
}, 45e3).unref();

// ---------- poprawki ręczne ----------
const POLA = { ulica: 't', dzielnica: 't', metraz: 'n', pokoje: 'n', pietro: 'n', telefon: 't', najem: 'n', adm: 'n', media: 'n', kaucja: 'n', prowizja: 'n', dzialka: 'n', stan: 't' };
const STANY = { gotowe: 'gotowe do zamieszkania', deweloperski: 'stan deweloperski' };
const MEDIA = ['media', 'prad', 'internet', 'gaz', 'ogrzewanie', 'woda', 'smieci'];
export function zReczne(d, r) {
  if (!r || !Object.keys(r).length) return d; const w = structuredClone(d); const k = w.koszty;
  for (const p of ['ulica', 'dzielnica', 'metraz', 'pokoje', 'pietro', 'telefon']) if (p in r) w[p] = r[p];
  if (w.zakup) { // przy zakupie: cena, czynsz do wspólnoty, stan i działka
    const z = w.zakup; if (r.najem) { k.razem = r.najem; k.skladniki = [{ k: 'najem', nazwa: 'Cena', kwota: r.najem, z: 'reka' }]; } if ('adm' in r) z.czynsz = r.adm; if ('dzialka' in r) z.dzialka = r.dzialka; if (STANY[r.stan]) Object.assign(z, { stan: r.stan, stanOpis: STANY[r.stan], stanCytat: null }); z.cenaM = k.razem && w.metraz ? Math.round(k.razem / w.metraz) : null; return w;
  }
  const wstaw = (kl, nazwa, v, usunTez = [kl]) => { const i = k.skladniki.findIndex((s) => usunTez.includes(s.k)); k.skladniki = k.skladniki.filter((s) => !usunTez.includes(s.k)); if (v) k.skladniki.splice(i < 0 ? (kl === 'najem' ? 0 : k.skladniki.length) : i, 0, { k: kl, nazwa, kwota: v, okolo: false, opcja: false, z: 'reka' }); };
  if ('najem' in r) wstaw('najem', 'Najem', r.najem); if ('adm' in r) wstaw('adm', 'Czynsz administracyjny', r.adm, ['adm', 'admMedia']); if ('media' in r) { wstaw('media', 'Media', r.media, MEDIA); if (r.media) k.dolicz = []; }
  if ('kaucja' in r) k.kaucja = r.kaucja == null ? null : { kwota: r.kaucja, z: 'reka' }; if ('prowizja' in r) k.prowizja = r.prowizja == null ? null : { kwota: r.prowizja, z: 'reka' };
  const l = k.skladniki.filter((s) => !s.opcja); if (l.some((s) => s.k === 'najem')) k.razem = Math.round(l.reduce((s, x) => s + x.kwota, 0) * 100) / 100; k.okolo = l.some((s) => s.okolo); if (['najem', 'adm', 'media'].some((x) => x in r)) k.podaneRazem = null;
  k.start = k.razem && k.kaucja?.kwota != null ? Math.round((k.razem + k.kaucja.kwota + (k.prowizja?.kwota || 0)) * 100) / 100 : null; return w;
}

// ---------- to samo mieszkanie na różnych portalach ----------
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 71.4);
export function toSamo(a, b) {
  const na = a.koszty.skladniki.find((s) => s.k === 'najem')?.kwota, nb = b.koszty.skladniki.find((s) => s.k === 'najem')?.kwota;
  if ((a.dzial || 'najem') !== (b.dzial || 'najem') || (a.typ || 'mieszkanie') !== (b.typ || 'mieszkanie')) return false;
  if (!na || na !== nb || !a.metraz || !b.metraz || Math.abs(a.metraz - b.metraz) >= 1 || (a.pokoje && b.pokoje && a.pokoje !== b.pokoje) || (a.pietro != null && b.pietro != null && a.pietro !== b.pietro)) return false;
  const ul = (x) => (x.ulica || '').replace(/^(ul|al|os|pl)\. /, '').replace(/ \d+\w?$/, '').toLowerCase().split(' ').pop(); if (ul(a) && ul(a) === ul(b)) return true;
  if (a.lat && b.lat) return km(a, b) < 1.5; return (!!a.dzielnica && a.dzielnica === b.dzielnica) || (!!a.miasto && a.miasto !== 'Kraków' && a.miasto === b.miasto);
}
function wpis(o, dev, skrot) {
  const d0 = J(o.dane), r = J(o.reczne, {}); let d = d0 ? zReczne(d0, r) : null; const k = podpis(o.id, dev.id), pr = d ? praca(d) : null; const s = !!(skrot && o.znalezione && d); if (s) { const { opis, par, telefon, ...reszta } = d; d = reszta; }
  return { id: o.id, url: o.url, portal: o.url ? portalZ(o.url) : o.klucz.startsWith('zrzut:') ? { id: 'facebook', nazwa: 'Facebook' } : { id: 'wlasne', nazwa: 'Wklejone' }, stan: o.stan, blad: o.blad, dzial: o.dzial, typ: o.typ, ...(s ? { skrot: true } : {}), ...(o.warianty ? { warianty: J(o.warianty, []) } : {}), d, reczne: Object.keys(r), historia: J(o.historia, []), notatka: o.notatka, znalezione: !!o.znalezione, praca: pr, ulubione: !!o.ulubione, odpada: !!o.odpada, znikla: o.znikla, utworzone: o.utworzone, sprawdzone: o.sprawdzone,
    zdjecia: zdjecia(o.id).map((z) => `/zdjecie/${o.id}/${z.nr}?u=${dev.id}&k=${k}`), zdjeciaWToku: wToku.get(o.id) || 0 };
}
// dzial podaje nowsza aplikacja: dostaje tylko ten dział (i to, czego jeszcze nie przeczytano), a znalezione bez pełnego opisu
function lista(dev, dzial) {
  const w = db.prepare(`SELECT * FROM ogloszenia WHERE dzial = ? ${dzial ? 'OR dane IS NULL' : ''} ORDER BY utworzone DESC, rowid DESC`).all(dzial || 'najem').map((o) => wpis(o, dev, !!dzial));
  const g = new Map(); for (const o of w) { const c = o.d?.koszty.skladniki.find((s) => s.k === 'najem')?.kwota; o.toSamo = o.d ? [] : undefined; if (c) g.set(c, [...(g.get(c) || []), o]); }
  for (const l of g.values()) if (l.length > 1) for (const a of l) a.toSamo = l.filter((b) => b !== a && toSamo(a.d, b.d)).map((b) => ({ id: b.id, portal: b.portal.nazwa, razem: b.d.koszty.razem }));
  return w;
}
// lista zmienia się rzadziej, niż aplikacja o nią pyta
const pamiecListy = new Map();
function gotowaLista(dev, dzial) {
  const kl = `${dev.id}|${dzial || ''}`, stan = `${db.prepare("SELECT total_changes() n").get().n}|${[...wToku].join()}`; const p = pamiecListy.get(kl); if (p?.stan === stan) return p;
  const t = JSON.stringify(lista(dev, dzial)), znak = sha(t).slice(0, 16); const n = p?.znak === znak ? { ...p, stan } : { stan, znak, t: zlib.gzipSync(`{"znak":"${znak}","dzial":"${dzial || 'najem'}","ogloszenia":${t}}`, { level: 5 }) }; pamiecListy.delete(kl); pamiecListy.set(kl, n); if (pamiecListy.size > 6) pamiecListy.delete(pamiecListy.keys().next().value); return n;
}

// ---------- samo szuka ofert ----------
const GONIEC = process.env.GONIEC_URL && process.env.GONIEC_KLUCZ ? { url: process.env.GONIEC_URL.replace(/\/+$/, ''), klucz: process.env.GONIEC_KLUCZ } : null;
const zlote = (n) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ')} zł`;
const zm = (x) => x[0].toUpperCase() + x.slice(1);
// to, czym mieszkanie się wyróżnia; rzeczy zwykłe (pralka, meble) pomijamy
const ATUTY = [['ogródek', '🌿 ogródek'], ['taras', '☀️ taras'], ['klimatyzacja', '❄️ klimatyzacja'], ['dwupoziomowe', '🪜 dwa poziomy'], ['garaż / miejsce postojowe', '🚗 garaż lub miejsce postojowe'], ['garaż', '🚗 garaż'], ['balkon', '🪴 balkon'], ['loggia', '🪴 loggia'], ['osobna kuchnia', '🍳 osobna kuchnia'], ['winda', '🛗 winda'], ['komórka lokatorska', '📦 komórka lokatorska'], ['piwnica', '📦 piwnica']];
const kiedyWolne = (od) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(od || ''); if (od === 'zaraz' || m && new Date(od) <= new Date()) return 'od zaraz'; return m ? `od ${Number(m[3])}.${m[2]}.${m[1]}` : null; };
export function opisWiadomosci(o, d, u) {
  const k = d.koszty, p = praca(d), licza = k.skladniki.filter((s) => !s.opcja), opcje = k.skladniki.filter((s) => s.opcja); const l = [];
  // 1. miejsce do pracy: najważniejsze, więc na samej górze
  if (p?.moc === 2) l.push(`💻 *${p.co === 'gabinet' ? 'GABINET LUB POKÓJ DO PRACY' : 'MIEJSCE DO PRACY ZDALNEJ'}* 💻`, `_„${p.cytat.replace(/[_*~]/g, '')}”_`, '');
  // 2. cena
  const sam = licza.every((s) => s.k === 'najem') && !k.dolicz?.length && !k.brak?.length && !k.wCenie?.includes('wszystkie opłaty');
  l.push(k.razem ? `💰 *${k.okolo ? 'ok. ' : ''}${zlote(k.razem)} miesięcznie*` : k.niejasne?.length ? '💰 *Cena w opisie, sprawdź*' : '💰 *Bez ceny*');
  const dol = [k.brak?.length ? 'czynsz (kwoty nie podano)' : '', k.dolicz?.length ? `${k.dolicz.join(', ')} wg zużycia` : ''].filter(Boolean).join(' oraz ');
  if (dol) l.push(`plus ${dol}`); else if (sam && k.razem) l.push('sam najem, opłat nie podano');
  if (k.razem > u.budzet) l.push(`${zlote(k.razem - u.budzet)} ponad budżet, może do negocjacji`);
  // 3. gdzie i co
  l.push('', `📍 *${d.ulica || d.okolica || d.dzielnica || 'Kraków'}*${d.dzielnica && (d.ulica || d.okolica) ? `, ${d.dzielnica}` : ''}${d.rynek != null ? ` (${String(d.rynek).replace('.', ',')} km od Rynku)` : ''}`);
  const pi = d.pietro == null ? null : d.pietro === 0 ? 'parter' : d.pietro === -1 ? 'suterena' : typeof d.pietro === 'string' ? d.pietro : `${d.pietro}. piętro${d.pieter ? ` z ${d.pieter}` : ''}`;
  l.push(`🏠 ${[d.metraz && `*${String(d.metraz).replace('.', ',')} m²*`, d.pokoje && `${d.pokoje} ${d.pokoje === 1 ? 'pokój' : d.pokoje < 5 ? 'pokoje' : 'pokoi'}`, pi].filter(Boolean).join(', ') || 'szczegóły w ogłoszeniu'}`);
  const od = kiedyWolne(d.od); if (od) l.push(`🔑 wolne ${od}`);
  // 4. czym się wyróżnia
  const parkPlatny = opcje.some((s) => s.k === 'parking') || licza.some((s) => s.k === 'parking'); const at = ATUTY.filter(([n]) => d.udogodnienia.includes(n) && !(parkPlatny && /garaż/.test(n))).map(([, t]) => t).slice(0, 5);
  if (p?.moc && p.moc < 2) at.unshift(p.moc === 1 ? `💻 ${p.co}` : '💻 jest biurko'); if (p?.firma === 'tak') at.unshift('✅ można prowadzić działalność'); if (d.zwierzeta === 'tak') at.push('🐾 zwierzęta mile widziane');
  if (at.length) l.push('', '*Wyróżnia się*', ...at); if (p?.firma === 'nie') l.push('', '⚠️ *Właściciel nie chce działalności gospodarczej*');
  // 5. koszty w skrócie
  l.push('', '*Koszty*', ...licza.map((s) => `• ${s.nazwa}: ${s.okolo ? 'ok. ' : ''}${zlote(s.kwota)}`), ...opcje.map((s) => `• ${s.nazwa}, ${s.niejasne ? 'osobno' : 'opcjonalnie'}: ${zlote(s.kwota)}`));
  l.push(`• Kaucja: ${k.kaucja ? k.kaucja.kwota ? zlote(k.kaucja.kwota) : k.kaucja.kwota === 0 ? 'bez kaucji' : 'jest, kwoty nie podano' : 'nie podano'}`, `• Prowizja: ${k.prowizja ? k.prowizja.kwota ? zlote(k.prowizja.kwota) : k.prowizja.kwota === 0 ? 'bez prowizji' : 'jest, kwoty nie podano' : 'nie podano'}`);
  if (k.niejasne?.length && k.razem) l.push('⚠️ W opisie są jeszcze inne kwoty, zajrzyj'); if (licza.some((s) => s.inna)) l.push(`⚠️ W opisie podano inną cenę najmu: ${zlote(licza.find((s) => s.inna).inna)}`);
  if (o.url) l.push('', `👉 *${d.portal || 'Ogłoszenie'}*`, o.url); return l.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// zdjęcie do wiadomości: u góry główne w całości, bez przycinania, pod nim pasek z trzema kolejnymi (ffmpeg; bez niego idzie samo główne, jeśli to JPEG)
const FFMPEG = process.env.GNIAZDO_FFMPEG || 'ffmpeg';
export function zdjecieDoWiadomosci(pliki, ramka = false) { // niebieska ramka = jest miejsce do pracy
  pliki = pliki.filter((f) => fs.existsSync(f)).slice(0, 4); if (!pliki.length) return Promise.resolve(null); if (pliki.length < 4) pliki = pliki.slice(0, 1);
  const maly = (i, n, x) => `[${i}:v]scale=394:296:force_original_aspect_ratio=increase,crop=394:296,setsar=1,format=yuvj420p,pad=${x ? 404 : 394}:296:0:0:white[${n}]`;
  const f = pliki.length === 4 ? ['[0:v]scale=1202:1100:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,format=yuvj420p,pad=1202:ih+10:(ow-iw)/2:0:white[a]', maly(1, 'b', 1), maly(2, 'c', 1), maly(3, 'd', 0), '[b][c][d]hstack=inputs=3[p]', '[a][p]vstack=inputs=2[w]'].join(';') : '[0:v]scale=1280:1280:force_original_aspect_ratio=decrease,setsar=1,format=yuvj420p[w]';
  const caly = ramka ? f + ';[w]pad=iw+48:ih+48:24:24:color=0x1f6fe0[r]' : f;
  return new Promise((ok) => {
    const c = [], p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-threads', '1', ...pliki.flatMap((x) => ['-i', x]), '-filter_complex', caly, '-map', ramka ? '[r]' : '[w]', '-frames:v', '1', '-q:v', '4', '-f', 'mjpeg', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] }); const t = setTimeout(() => p.kill('SIGKILL'), 30e3); let byl = false;
    const kon = (b) => { if (byl) return; byl = true; clearTimeout(t); if (b?.length > 1000) return ok(b); try { const a = fs.readFileSync(pliki[0]); ok(rodzajObrazu(a) === 'image/jpeg' && a.length < 3e6 ? a : null); } catch { ok(null); } };
    p.stdout.on('data', (x) => c.push(x)); p.on('error', () => kon(null)); p.on('close', (k) => kon(k === 0 ? Buffer.concat(c) : null));
  });
}
async function wyslijWhatsApp(tekst, zdjecie = null) {
  if (!GONIEC) return false;
  const proba = async (b) => (await fetch(GONIEC.url + '/wyslij', { method: 'POST', signal: AbortSignal.timeout(60000), headers: { authorization: 'Bearer ' + GONIEC.klucz, 'content-type': 'application/json' }, body: JSON.stringify(b) })).status;
  try { let s = 0; if (zdjecie) try { s = await proba({ tekst, zdjecie: zdjecie.toString('base64') }); } catch { s = -1; } // Goniec sprzed 1.1.0 nie przyjmie zdjęcia: wtedy sam tekst
    if (zdjecie && s === -1 && !(await fetch(GONIEC.url + '/zdrowie', { signal: AbortSignal.timeout(10000) }).then((r) => r.ok, () => false))) return false; if (s !== 200) s = await proba({ tekst }); if (s !== 200) console.log('[whatsapp]', s); return s === 200; } catch (e) { console.log('[whatsapp]', e.message); return false; }
}
let nieWczesniej = 0;
async function powiadom(wszystkiePrzejrzane) {
  if (!ust('szukam.start')) { // pierwsze szukanie: jedna krótka wiadomość zamiast dziesiątek
    if (!wszystkiePrzejrzane || szukanie.czeka('nm')) return; const n = db.prepare("SELECT COUNT(*) n FROM ogloszenia WHERE znalezione = 1 AND odpada = 0 AND dzial = 'najem' AND typ = 'mieszkanie'").get().n; ustaw('szukam.start', String(teraz())); db.prepare('UPDATE ogloszenia SET powiadomione = 1').run();
    await wyslijWhatsApp(`🏠 *Gniazdo przejrzało portale*\n\nPasujących mieszkań na start: *${n}*. Czekają w aplikacji w zakładce Znalezione.\n\nOd teraz piszę tylko o nowych.`); return;
  }
  if (teraz() < nieWczesniej) return; const l = db.prepare('SELECT * FROM ogloszenia WHERE znalezione = 1 AND odpada = 0 AND powiadomione = 0 AND dzial = \'najem\' AND typ = \'mieszkanie\' ORDER BY utworzone').all(); if (!l.length) return; if (!GONIEC) { db.prepare('UPDATE ogloszenia SET powiadomione = 1').run(); return; }
  // każde mieszkanie to osobna wiadomość; gdy zbierze się ich dużo (np. po przerwie), najpierw te z miejscem do pracy, a reszta czeka w aplikacji
  const u = szukanie.ustawienia(), oznacz = (o) => db.prepare('UPDATE ogloszenia SET powiadomione = 1 WHERE id = ?').run(o.id); const wg = l.map((o) => ({ o, d: J(o.dane) })).map((x) => ({ ...x, m: praca(x.d)?.moc || 0 })); const wybrane = l.length > 12 ? [...wg].sort((a, b) => b.m - a.m).slice(0, 10) : wg;
  for (const { o, d, m } of wybrane) {
    if (!await wyslijWhatsApp(opisWiadomosci(o, d, u).slice(0, 3900), await zdjecieDoWiadomosci(zdjecia(o.id).map((z) => plikZdj(o.id, z.nr)), m === 2))) { nieWczesniej = teraz() + 5 * 60e3; return; }
    oznacz(o); await spij(2500);
  }
  if (wybrane.length < l.length) { await wyslijWhatsApp(`Nowych mieszkań jest więcej. Pozostałe (${l.length - wybrane.length}) czekają w aplikacji w zakładce Znalezione.`); for (const o of l) oznacz(o); }
}
export const szukanie = uruchomSzukanie({ db, ust, ustaw, J, goniec: powiadom,
  znane: (k) => !!db.prepare('SELECT 1 FROM ogloszenia WHERE klucz = ?').get(k),
  dodaj: dodajZnalezione });
export async function dodajZnalezione(x, pelne) {
    const { zdjecia: zd, aktywne, adres, ...dane } = pelne; if (db.prepare('SELECT 1 FROM ogloszenia WHERE klucz = ?').get(x.klucz)) return false;
    const d = await polozenie(dane); d.wersja = LICZENIE; const kat = katZ(d.dzial, d.typ); if (pasuje(d, szukanie.ustawienia(kat), kat)) return 'nie'; // po ustaleniu położenia może się okazać, że za daleko
    for (const o of db.prepare("SELECT dane, reczne FROM ogloszenia WHERE stan = 'gotowe' AND dzial = ? AND typ = ? AND json_extract(dane, '$.koszty.razem') IS NOT NULL").all(d.dzial, d.typ)) if (toSamo(zReczne(J(o.dane), J(o.reczne, {})), d)) return false;
    // kolejne mieszkanie w tej samej inwestycji dopisuje się do jednej karty
    const grupa = kluczInwestycji(d), g = grupa && db.prepare('SELECT id, url, warianty FROM ogloszenia WHERE grupa = ? ORDER BY znalezione, utworzone LIMIT 1').get(grupa);
    if (g) { const w = J(g.warianty, []).filter((v) => v.url !== x.url && teraz() - v.t < 45 * 864e5); w.push({ url: x.url, cena: d.koszty.razem, metraz: d.metraz, pokoje: d.pokoje, pietro: d.pietro, t: teraz() }); db.prepare('UPDATE ogloszenia SET warianty = ? WHERE id = ?').run(JSON.stringify(w.sort((a, b) => a.cena - b.cena).slice(0, 80)), g.id); return 'wariant'; }
    const id = losowe(9); db.prepare("INSERT INTO ogloszenia (id, klucz, url, stan, dane, utworzone, sprawdzone, znalezione, powiadomione, dzial, typ, grupa) VALUES (?, ?, ?, 'gotowe', ?, ?, ?, 1, ?, ?, ?, ?)").run(id, x.klucz, x.url, JSON.stringify(d), teraz(), teraz(), kat === 'nm' ? 0 : 1, d.dzial, d.typ, grupa);
    if (zd?.length) await pobierzZdjecia(id, zd, { maks: d.dzial === 'zakup' ? ZDJEC_ZAKUP : ZDJEC_ZNALEZIONE }); return true;
}
function posprzataj() { // odrzucone znalezione po tygodniu znikają na dobre (i nie wracają)
  for (const o of db.prepare('SELECT id FROM ogloszenia WHERE znalezione = 1 AND ((odpada = 1 AND COALESCE(sprawdzone, utworzone) < ?) OR znikla IS NOT NULL)').all(teraz() - 7 * 864e5)) usun(o.id);
  // ofert sprzedaży jest dużo: zostają najnowsze, a dawno znalezione i nietknięte ustępują miejsca
  for (const typ of ['mieszkanie', 'dom']) for (const o of db.prepare("SELECT id FROM ogloszenia WHERE znalezione = 1 AND odpada = 0 AND dzial = 'zakup' AND typ = ? ORDER BY utworzone DESC LIMIT -1 OFFSET 700").all(typ)) usun(o.id);
}
if (process.env.GNIAZDO_BEZ_STARTU !== '1') { posprzataj(); setInterval(posprzataj, 6 * 3600e3).unref(); if (process.env.GNIAZDO_BEZ_SZUKANIA !== '1') setTimeout(szukanie.tik, 8000).unref(); }

// ---------- HTTP ----------
function cors(req) { const o = req.headers.origin; const h = { 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }; if (o && ORIGINS.includes(o)) h['Access-Control-Allow-Origin'] = o; return h; }
function cialo(req, maks) { return new Promise((ok, zle) => { const k = []; let n = 0; req.on('data', (c) => { n += c.length; if (n > maks) { zle(Object.assign(new Error('Za duże.'), { kod: 413 })); req.destroy(); } else k.push(c); }); req.on('end', () => ok(Buffer.concat(k))); req.on('error', zle); }); }
async function json(req) { const b = await cialo(req, MAX_JSON); try { const j = b.length ? JSON.parse(b.toString('utf8')) : {}; return j && typeof j === 'object' ? j : {}; } catch { throw Object.assign(new Error('Zły zapis danych.'), { kod: 400 }); } }

async function obsluz(req, res) {
  const nag = cors(req); const send = (kod, obj) => { res.writeHead(kod, { ...nag, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, nag); return res.end(); }
  const u = new URL(req.url, 'http://x'); const p = u.pathname.replace(/\/+$/, '') || '/'; const POST = req.method === 'POST'; const ip = ipKlienta(req);
  if (p === '/zdrowie' || p === '/') return send(200, { ok: true, wersja: WERSJA, haslo: !!ust('haslo') });
  if (p === '/polacz' && POST) {
    const blok = zablokowany(ip); if (blok) return send(429, { blad: `Za dużo błędnych prób. Spróbuj za ${blok} min.` });
    const b = await json(req); const zapis = ust('haslo'); if (!zapis) return send(503, { blad: 'Hasło nie jest jeszcze ustawione na serwerze (polecenie: gniazdo haslo).' });
    if (!sprawdzHaslo(b.haslo, zapis)) { nieudana(ip); return send(401, { blad: 'Nieprawidłowe hasło.' }); }
    proby.delete(ip); const token = losowe(32); const nazwa = String(b.nazwa || 'Urządzenie').replace(/[\u0000-\u001f]/g, '').slice(0, 40) || 'Urządzenie';
    db.prepare('INSERT INTO urzadzenia (token, nazwa, utworzone, ostatnio) VALUES (?, ?, ?, ?)').run(sha(token), nazwa, teraz(), teraz()); return send(200, { token });
  }
  const mZ = /^\/zdjecie\/([\w-]{6,40})\/(\d{1,3})$/.exec(p);
  if (mZ && ['GET', 'HEAD'].includes(req.method)) {
    const dev = Number(u.searchParams.get('u')), k = Buffer.from(u.searchParams.get('k') || ''), o = Buffer.from(podpis(mZ[1], dev));
    if (!dev || k.length !== o.length || !crypto.timingSafeEqual(k, o) || !db.prepare('SELECT 1 FROM urzadzenia WHERE id = ?').get(dev)) return send(403, { blad: 'Brak dostępu.' });
    const z = db.prepare('SELECT * FROM zdjecia WHERE ogl = ? AND nr = ?').get(mZ[1], Number(mZ[2])); let st; try { st = z && fs.statSync(plikZdj(z.ogl, z.nr)); } catch { /* */ } if (!st) return send(404, { blad: 'Nie ma tego zdjęcia.' });
    res.writeHead(200, { ...nag, 'Content-Type': z.mime, 'Content-Length': st.size, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(plikZdj(z.ogl, z.nr)).on('error', () => res.destroy()).pipe(res);
  }
  const auth = String(req.headers.authorization || ''); const dev = urzadzenie(auth.startsWith('Bearer ') ? auth.slice(7) : null); if (!dev) return send(401, { blad: 'Połącz urządzenie hasłem.' });
  if (p === '/ja') return send(200, { nazwa: dev.nazwa, wersja: WERSJA });
  if (p === '/wyloguj' && POST) { db.prepare('DELETE FROM urzadzenia WHERE id = ?').run(dev.id); return send(200, { ok: true }); }
  if (p === '/ogloszenia' && req.method === 'GET') {
    const dz = u.searchParams.get('dzial'), l = gotowaLista(dev, ['najem', 'zakup'].includes(dz) ? dz : null); if (u.searchParams.get('znam') === l.znak) return send(200, { bezZmian: true });
    const gz = /gzip/.test(req.headers['accept-encoding'] || ''); res.writeHead(200, { ...nag, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); return res.end(gz ? l.t : zlib.gunzipSync(l.t));
  }
  if (p === '/szukam') {
    if (POST) {
      const b = await json(req), kat = Object.hasOwn(KATEGORIE, b.kat || 'nm') ? b.kat || 'nm' : 'nm'; const { u: n, inne } = szukanie.zapisz(b, kat);
      if (inne) { if (kat === 'nm') ustaw('szukam.start', ''); const K = KATEGORIE[kat]; for (const o of db.prepare('SELECT id, dane FROM ogloszenia WHERE znalezione = 1 AND odpada = 0 AND dzial = ? AND typ = ?').all(K.dzial, K.typ)) if (pasuje(J(o.dane), n, kat)) usun(o.id); }
    }
    const kat = Object.fromEntries(Object.keys(KATEGORIE).map((k) => [k, { ...szukanie.ustawienia(k), czeka: szukanie.czeka(k) }]));
    return send(200, { ...szukanie.ustawienia(), portale: szukanie.stan('najem'), portaleZakup: szukanie.stan('zakup'), kat, czeka: szukanie.czeka('nm'), whatsapp: !!GONIEC });
  }
  if (p === '/ogloszenia' && POST) {
    const cialoJ = await json(req), tekst = String(cialoJ.tekst || '').slice(0, 60000), gdzie = cialoJ.dzial === 'zakup' ? 'zakup' : 'najem'; const linki = linkiZ(tekst).slice(0, 60); const nowe = [], byly = [];
    const nowyWpis = (url, klucz) => { const id = losowe(9); db.prepare("INSERT INTO ogloszenia (id, klucz, url, stan, utworzone, dzial) VALUES (?, ?, ?, 'czyta', ?, ?)").run(id, klucz, url, teraz(), gdzie); return id; };
    const reszta = linki.reduce((t, l) => t.replaceAll(l, ' '), tekst).replace(/https?:\/\/\S+/g, ' ').trim();
    const samaTresc = !linki.length || (linki.length === 1 && portalZ(linki[0]).id === 'facebook' && reszta.length > 80);
    if (samaTresc) {
      if (reszta.length < 40) return send(400, { blad: 'Nie widzę tu linku do ogłoszenia.' });
      const url = linki[0] || null, kl = url ? kluczZ(url) : 'tekst:' + sha(reszta).slice(0, 24); const jest = db.prepare('SELECT * FROM ogloszenia WHERE klucz = ?').get(kl);
      if (jest && jest.stan === 'gotowe') return send(200, { nowe, byly: [jest.id] }); const id = jest?.id || nowyWpis(url, kl); await zapiszTresc(wez(id), reszta); return send(200, { nowe: [id], byly });
    }
    for (const url of linki) { const k = kluczZ(url); const jest = db.prepare('SELECT id, odpada FROM ogloszenia WHERE klucz = ? OR url = ?').get(k, url); if (jest) { db.prepare('UPDATE ogloszenia SET znalezione = 0 WHERE id = ?').run(jest.id); byly.push(jest.id); continue; } const id = nowyWpis(url, k); nowe.push(id); zaplanuj(id); }
    return send(200, { nowe, byly });
  }
  if (p === '/zrzuty' && POST) { const gdzie = (await json(req).catch(() => ({}))).dzial === 'zakup' ? 'zakup' : 'najem', id = losowe(9); db.prepare("INSERT INTO ogloszenia (id, klucz, url, stan, utworzone, dzial) VALUES (?, ?, NULL, 'czyta', ?, ?)").run(id, 'zrzut:' + id, teraz(), gdzie); return send(200, { id }); }
  const m = /^\/ogloszenia\/([\w-]{6,40})(?:\/(tresc|zdjecie|odswiez|zrzut|odczytaj))?$/.exec(p);
  if (m) {
    const o = wez(m[1]); if (!o) return send(404, { blad: 'Tego ogłoszenia już tu nie ma.' });
    if (!m[2] && req.method === 'GET') return send(200, wpis(o, dev, false));
    if (!m[2] && req.method === 'DELETE') { usun(o.id); return send(200, { ok: true }); }
    if (!m[2] && POST) {
      const b = await json(req);
      if (o.znalezione && (b.zostaw || b.ulubione || b.notatka || b.reczne)) { db.prepare('UPDATE ogloszenia SET znalezione = 0, odpada = 0, utworzone = ? WHERE id = ?').run(teraz(), o.id); doZdjec.add(o.id); zaplanuj(o.id, true); }
      if (['najem', 'zakup'].includes(b.dzial) && b.dzial !== o.dzial && J(o.dane)?.opis && (o.wlasna || !o.url)) { await zapiszTresc(o, J(o.dane).opis, b.dzial); return send(200, { ok: true }); }
      if ('ulubione' in b) db.prepare('UPDATE ogloszenia SET ulubione = ? WHERE id = ?').run(b.ulubione ? 1 : 0, o.id);
      if ('odpada' in b) db.prepare('UPDATE ogloszenia SET odpada = ?, sprawdzone = CASE znalezione WHEN 1 THEN ? ELSE sprawdzone END WHERE id = ?').run(b.odpada ? 1 : 0, teraz(), o.id);
      if (typeof b.notatka === 'string') db.prepare('UPDATE ogloszenia SET notatka = ? WHERE id = ?').run(b.notatka.slice(0, 4000), o.id);
      if (b.reczne && typeof b.reczne === 'object') {
        const r = J(o.reczne, {}); for (const k in b.reczne) { if (!Object.hasOwn(POLA, k)) continue; const v = b.reczne[k]; if (v === null || v === '') r[k] = null; else if (POLA[k] === 'n') { const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(n) || n < -1 || n > 1e8) return send(400, { blad: 'Sprawdź wpisane liczby.' }); r[k] = n; } else r[k] = String(v).trim().slice(0, 120); }
        db.prepare('UPDATE ogloszenia SET reczne = ? WHERE id = ?').run(JSON.stringify(r), o.id);
        const d = J(o.dane); if (d && ('ulica' in b.reczne) && (!d.lat || d.geo) && r.ulica) { const n = await polozenie({ ...d, lat: null, lon: null, ulica: r.ulica }); if (n.lat) db.prepare('UPDATE ogloszenia SET dane = ? WHERE id = ?').run(JSON.stringify({ ...d, lat: n.lat, lon: n.lon, rynek: n.rynek, odKrakowa: n.odKrakowa, przyblizona: true, geo: true }), o.id); }
      }
      return send(200, { ok: true });
    }
    if (m[2] === 'tresc' && POST) { const t = String((await json(req)).tekst || '').trim(); if (t.length < 20) return send(400, { blad: 'Wklej całą treść ogłoszenia.' }); await zapiszTresc(o, t.slice(0, 20000)); return send(200, { ok: true }); }
    if (m[2] === 'zdjecie' && POST) { if (zdjecia(o.id).length >= 40) return send(400, { blad: 'To ogłoszenie ma już komplet zdjęć.' }); const b = await cialo(req, MAX_ZDJECIE); return zapiszZdjecie(o.id, b, 'wlasne') ? send(200, { ok: true }) : send(400, { blad: 'Tego zdjęcia nie da się dodać.' }); }
    if (m[2] === 'zrzut' && POST) { const b = await cialo(req, MAX_ZDJECIE); if (!rodzajObrazu(b)) return send(400, { blad: 'Tego zrzutu nie da się odczytać.' }); const kat = path.join(DANE, 'zrzuty', o.id); fs.mkdirSync(kat, { recursive: true }); const n = fs.readdirSync(kat).length; if (n >= 12) return send(400, { blad: 'Najwyżej 12 zrzutów naraz.' }); fs.writeFileSync(path.join(kat, `${n}.jpg`), b); return send(200, { ok: true }); }
    if (m[2] === 'odczytaj' && POST) { db.prepare("UPDATE ogloszenia SET stan = 'czyta', blad = NULL WHERE id = ?").run(o.id); odczytajZrzuty(o.id).catch((e) => { console.error('zrzuty', e); db.prepare("UPDATE ogloszenia SET stan = 'tresc', blad = 'Nie udało się odczytać zrzutów.' WHERE id = ?").run(o.id); }); return send(200, { ok: true }); }
    if (m[2] === 'odswiez' && POST) { if (!o.url) return send(400, { blad: 'To ogłoszenie nie ma linku.' }); if (!o.dane) db.prepare("UPDATE ogloszenia SET stan = 'czyta', blad = NULL WHERE id = ?").run(o.id); zaplanuj(o.id, true); return send(200, { ok: true }); }
  }
  return send(404, { blad: 'Nie ma takiego adresu.' });
}
export const serwer = http.createServer((req, res) => { obsluz(req, res).catch((e) => { if (res.headersSent) return res.destroy(); res.writeHead(e.kod || 500, { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ blad: e.kod ? e.message : 'Błąd serwera.' })); if (!e.kod) console.error(e); }); });
if (process.env.GNIAZDO_BEZ_STARTU !== '1') serwer.listen(PORT, '127.0.0.1', () => console.log(`Gniazdo ${WERSJA} na 127.0.0.1:${PORT}`));
