// Gniazdo — aplikacja. Wklejasz link, serwer czyta ogłoszenie, tu widzisz zdjęcia, koszty i położenie.
const WERSJA = '1.4.4';
const API = (localStorage.getItem('gniazdo.api') || 'https://188-68-247-201.sslip.io/gniazdo-api').replace(/\/+$/, '');
const $ = (s, w = document) => w.querySelector(s);
const pam = { get: (k) => { try { return localStorage.getItem('gniazdo.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('gniazdo.' + k, v); } catch { /* */ } }, del: (k) => { try { localStorage.removeItem('gniazdo.' + k); } catch { /* */ } } };
const UA = navigator.userAgent, IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const el = { log: $('#logowanie'), app: $('#aplikacja'), lista: $('#lista'), pomoc: $('#pomoc'), pusto: $('#pusto'), mapaW: $('#mapa-widok'), mapaK: $('#mapa-karta'), kryt: $('#kryteria'), wybor: $('#wybor'), szcz: $('#szczegoly'), ark: $('#arkusz'), gal: $('#galeria'), toast: $('#toast'), plik: $('#plik') };

let token = pam.get('token'), dzial = pam.get('dzial') === 'zakup' ? 'zakup' : 'najem', dane = [], zakladka = 'wszystkie', kolejnosc = pam.get('kolejnosc') || 'nowe', kolejnoscZ = pam.get('kolejnoscZ') || 'praca', widok = 'lista', otwarte = null, wybranyPin = null, wczytane = false; if (dzial === 'zakup') { zakladka = 'znalezione'; kolejnosc = pam.get('kolejnosc.zakup') || 'nowe'; kolejnoscZ = kolejnosc; }
// najem i zakup mają osobne listy, zakładki, filtry i kolejność
const kDane = (d) => d === 'zakup' ? 'dane.zakup' : 'dane', zPamieci = (d) => { try { return JSON.parse(pam.get(kDane(d)) || '[]'); } catch { return []; } };
dane = zPamieci(dzial); const inny = {}; let staryserwer = false; const pelne = new Map();
let typF = pam.get('typ.' + dzial) || '', stanF = pam.get('stan') || '';

// ---------- słowa i liczby ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ik = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const NB = '\u00a0';
const licz = (n, d = 0) => { const s = (Math.round(n * 10 ** d) / 10 ** d).toFixed(Number.isInteger(Math.round(n * 10 ** d) / 10 ** d) ? 0 : d).split('.'); return s[0].replace(/\B(?=(\d{3})+$)/g, NB) + (s[1] ? ',' + s[1] : ''); };
const zl = (n, d = 0) => `${licz(n, d)}${NB}zł`;
const odm = (n, a, b, c) => n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const MIES = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const dzien = (t) => { const d = new Date(t); return `${d.getDate()} ${MIES[d.getMonth()]}`; };
function kiedy(t) { const d = new Date(t), n = new Date(); const g = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; if (d.toDateString() === n.toDateString()) return `dziś o ${g}`; if (d.toDateString() === new Date(n - 864e5).toDateString()) return `wczoraj o ${g}`; return dzien(t); }
function wolneOd(s) { if (!s) return null; if (s === 'zaraz') return 'od zaraz'; if (/uzgodn/.test(s)) return 'termin do uzgodnienia'; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return `od: ${s}`; const d = new Date(+m[1], m[2] - 1, +m[3]); return d <= new Date() ? 'od zaraz' : `od ${dzien(d)}`; }
const pokoje = (n) => n ? `${n}${NB}${odm(n, 'pokój', 'pokoje', 'pokoi')}` : null;
const pietro = (d) => { const p = d.pietro; if (p == null) return null; const s = p === 0 ? 'parter' : p === -1 ? 'suterena' : typeof p === 'string' ? p : `${p}.${NB}piętro`; return d.pieter && typeof p === 'number' && p >= 0 ? `${s} z${NB}${d.pieter}` : s; };
const zaMiastem = (d) => !!d?.miasto && !/^krak[oó]w$/i.test(d.miasto);
const miejsce = (d) => (zaMiastem(d) ? d.ulica || d.miasto : d?.ulica || d?.okolica || d?.dzielnica || d?.miasto) || 'Bez adresu';
const podmiejsce = (d) => [...new Set([d.okolica, d.dzielnica, d.miasto && d.miasto !== 'Kraków' ? d.miasto : null])].filter((x) => x && x !== miejsce(d)).join(', ');
const polacz = (l) => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} i${NB}${l.at(-1)}`;
const dolicz = (k) => [k.brak?.length ? '+ czynsz (kwoty nie podano)' : '', k.dolicz?.length ? `+ ${polacz(k.dolicz)} wg${NB}zużycia` : ''].filter(Boolean).join(' ');
const grupa = (k) => k === 'najem' ? 'najem' : k === 'adm' || k === 'admMedia' ? 'adm' : ['parking', 'komorka'].includes(k) ? 'inne' : 'media';
const daleko = (d) => zaMiastem(d) || d.odKrakowa > 0 ? d.odKrakowa > 0 ? `${licz(d.odKrakowa, 1)}${NB}km od granic Krakowa` : d.odKrakowa === 0 ? 'przy granicy Krakowa' : '' : d.rynek != null ? `${licz(d.rynek, 1)}${NB}km od Rynku` : '';
const rzecz = (o) => o?.typ === 'dom' ? 'dom' : 'mieszkanie';
const stanTxt = (z) => !z.stan ? 'Stanu nie podano' : `${z.stanOpis[0].toUpperCase()}${z.stanOpis.slice(1)}${z.umeblowane ? ', umeblowane' : ''}`;
const inwest = (o) => { const l = o.warianty; if (!l?.length) return null; const m = l.map((x) => x.metraz).filter(Boolean); const a = Math.min(...m), b = Math.max(...m); return `W tej inwestycji jeszcze ${l.length} ${o.typ === 'dom' ? odm(l.length, 'dom', 'domy', 'domów') : odm(l.length, 'mieszkanie', 'mieszkania', 'mieszkań')} ${l.length === 1 ? 'za' : 'od'} ${zl(Math.min(...l.map((x) => x.cena)))}${m.length ? `, ${a === b ? licz(a) : `${licz(a)}–${licz(b)}`}${NB}m²` : ''}`; };
const zdj = (o) => o.zdjecia.map((x) => API + x);

function skladniki(k) {
  const g = {}; for (const s of k.skladniki) if (!s.opcja) (g[grupa(s.k)] ??= []).push(s);
  const naz = { najem: 'najem', adm: g.adm?.[0]?.k === 'admMedia' ? 'czynsz i media' : 'czynsz', media: g.media?.length === 1 ? { prad: 'prąd', internet: 'internet', gaz: 'gaz', ogrzewanie: 'ogrzewanie', woda: 'woda', smieci: 'śmieci', media: 'media' }[g.media[0].k] : 'media', inne: g.inne?.length === 1 ? (g.inne[0].k === 'parking' ? 'postój' : 'komórka') : 'postój i komórka' };
  return ['najem', 'adm', 'media', 'inne'].filter((x) => g[x]).map((x) => ({ g: x, nazwa: naz[x], kwota: g[x].reduce((s, y) => s + y.kwota, 0) }));
}
const pasek = (sk) => `<div class="pasek" aria-hidden="true">${sk.map((s) => `<i class="s-${s.g}" style="flex:${Math.max(1, Math.round(s.kwota))}"></i>`).join('')}</div>`;
const tylkoNajem = (k) => k.skladniki.length > 0 && k.skladniki.filter((s) => !s.opcja).every((s) => s.k === 'najem') && !k.dolicz?.length && !k.brak?.length && !k.wCenie?.includes('wszystkie opłaty');

// ---------- rozmowa z serwerem ----------
let toastT;
function toast(t, ms = 3000) { el.toast.textContent = t; try { el.toast.hidePopover(); } catch { /* */ } try { el.toast.showPopover(); } catch { /* */ } clearTimeout(toastT); toastT = setTimeout(() => { try { el.toast.hidePopover(); } catch { /* */ } }, ms); }
async function api(s, { method = 'GET', body, raw } = {}) {
  let r; try { r = await fetch(API + s, { method, body: raw || (body ? JSON.stringify(body) : undefined), headers: { ...(raw ? { 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' }), ...(token ? { authorization: 'Bearer ' + token } : {}) } }); } catch { throw new Error('Nie ma połączenia z serwerem.'); }
  const j = await r.json().catch(() => ({})); if (r.status === 401 && s !== '/polacz') { wyloguj(); throw new Error('Wpisz hasło jeszcze raz.'); } if (!r.ok) throw new Error(j.blad || `Serwer zgłosił błąd (${r.status}).`); return j;
}
let odliczanie, trwa = null, jeszczeRaz = false, zmiany = 0, znak = null, ruszana = false, ostZapis = 0;
// W trakcie oglądania lista stoi w miejscu. Nowe oferty czekają na „Odśwież”, a od razu widać tylko to, co sam przed chwilą zmieniłeś.
// Całość wchodzi przy włączeniu aplikacji, przełączeniu działu, po przycisku i po dłuższej nieobecności.
let calosc = true, swieze = null, ukryta = 0; const ruszone = new Set(), DLUGO = 15 * 60e3;
function scal() {
  if (!swieze) return false; const nowe = new Map(swieze.map((o) => [o.id, o])); let zm = false;
  const l = []; for (const o of dane) { const n = nowe.get(o.id), moje = ruszone.has(o.id) || o.stan === 'czyta' || o.zdjeciaWToku; nowe.delete(o.id); if (!n) { if (moje) zm = true; else l.push(o); } else if ((moje || o.id === otwarte) && JSON.stringify(n) !== JSON.stringify(o)) { l.push(n); zm = true; } else l.push(o); }
  const dod = [...nowe.values()].filter((o) => ruszone.has(o.id)); if (dod.length) zm = true; if (zm) dane = [...dod, ...l]; return zm;
}
const ileNowych = () => { if (!swieze) return 0; const s = new Set(dane.map((o) => o.id)); return swieze.filter((o) => !s.has(o.id) && wZakladce[zakladka](o) && wFiltrze(o)).length; };
function rysujOdswiez() { const n = ileNowych(), b = $('#odswiez'); b.classList.toggle('sa', !!n); $('span', b).textContent = b.disabled ? 'Odświeżam…' : n ? `Odśwież, ${n} ${odm(n, 'nowe', 'nowe', 'nowych')}` : 'Odśwież'; }
async function odswiezWszystko(cicho) {
  const b = $('#odswiez'); if (b.disabled) return; const byly = new Set(dane.map((o) => o.id)); calosc = true; znak = null; b.disabled = true; rysujOdswiez();
  wczytajSzukam(); await wczytaj(); for (let i = 0; i < 3 && calosc && cicho; i++) { await new Promise((r) => setTimeout(r, 2000)); await wczytaj(); } // po odblokowaniu telefonu sieć wraca z opóźnieniem
  const nieudane = calosc; calosc = false; b.disabled = false; rysujOdswiez(); if (cicho) return; if (nieudane) return toast('Nie udało się odświeżyć. Sprawdź internet i spróbuj jeszcze raz.');
  const n = widoczne().filter((o) => !byly.has(o.id)).length; toast(n ? `${n} ${odm(n, 'nowe ogłoszenie', 'nowe ogłoszenia', 'nowych ogłoszeń')}.` : 'Nie ma nic nowego.');
}
async function pobierzDane() {
  const z = zmiany, dz = dzial;
  try {
    const j = await api(`/ogloszenia?dzial=${dz}` + (wczytane && znak ? '&znam=' + znak : '')); if (!token) return;
    if (dz !== dzial) { jeszczeRaz = true; return; } // w międzyczasie przełączony dział
    if (z !== zmiany) { jeszczeRaz = true; await new Promise((r) => setTimeout(r, 250)); return; } // odpowiedź sprzed zmiany – pobierz świeżą
    if (j.bezZmian) return; staryserwer = !j.dzial; znak = j.znak; const l = staryserwer && dz === 'zakup' ? [] : j.ogloszenia;
    if (wczytane && !calosc && widoczne().length) { swieze = l; if (scal()) rysuj(); else rysujOdswiez(); return; }
    dane = l; swieze = null; ruszone.clear(); if (calosc) { calosc = false; if (wczytane) { pierwsze = true; ktoraLista = ''; scrollTo(0, 0); } } if (!wczytane && !ruszana && zakladka === 'wszystkie' && !location.search && dane.some(wZakladce.znalezione)) zakladka = 'znalezione'; wczytane = true;
    if (Date.now() - ostZapis > 60000) { ostZapis = Date.now(); let zn = 0; const s = JSON.stringify(dane.filter((o) => o.znalezione ? !o.odpada && ++zn <= 40 : true)); if (s.length < 1e6) pam.set(kDane(dz), s); } rysuj();
  } catch (e) { if (!wczytane && token) { wczytane = true; rysuj(); toast(e.message); } }
}
function przelaczDzial(d) {
  pam.set('dzial', d); if (d === dzial) return; zapiszNotatke(); inny[dzial] = { dane, zakladka, wczytane }; const n = inny[d] || { dane: zPamieci(d), zakladka: 'znalezione', wczytane: false };
  calosc = true; swieze = null; dzial = d; dane = n.dane; wczytane = n.wczytane; zakladka = n.zakladka; znak = null; ruszana = true; wybranyPin = null; ostZapis = 0; ktoraLista = ''; typF = pam.get('typ.' + d) || ''; const kz = d === 'zakup' ? ['kolejnosc.zakup', 'kolejnosc.zakup'] : ['kolejnosc', 'kolejnoscZ']; kolejnosc = pam.get(kz[0]) || 'nowe'; kolejnoscZ = pam.get(kz[1]) || (d === 'zakup' ? 'nowe' : 'praca');
  pierwsze = true; scrollTo(0, 0); rysuj(); wczytaj(); wczytajSzukam();
}
// jedno pobieranie naraz; prośba w trakcie dokłada następne, świeże
function wczytaj() {
  if (!token) return Promise.resolve(); if (trwa) { jeszczeRaz = true; return trwa; } clearTimeout(odliczanie);
  return trwa = (async () => { do { jeszczeRaz = false; await pobierzDane(); } while (jeszczeRaz && token); })().finally(() => { trwa = null; if (token) odliczanie = setTimeout(() => document.hidden ? null : wczytaj(), dane.some((o) => o.stan === 'czyta' || o.zdjeciaWToku) ? 1500 : 30000); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { ukryta = Date.now(); return; } if (ukryta && Date.now() - ukryta > DLUGO && token && !el.app.hidden) odswiezWszystko(true); else wczytaj(); });
$('#odswiez').onclick = () => odswiezWszystko();
const znajdz = (id) => dane.find((o) => o.id === id);
const rusz = (id) => ruszone.add(id);
async function wyslij(sciezka, opt) { zmiany++; znak = null; swieze = null; const id = /^\/ogloszenia\/([^/]+)/.exec(sciezka)?.[1]; if (id) rusz(id); try { const j = await api(sciezka, opt); if (sciezka === '/zrzuty') rusz(j.id); if (sciezka === '/ogloszenia') [...j.nowe, ...j.byly].forEach(rusz); return j; } finally { zmiany++; swieze = null; } }
async function zmien(o, zm, cicho) { Object.assign(o, zm); if (!cicho) rysuj(); else if (widok === 'lista') rysujListe(); try { await wyslij('/ogloszenia/' + o.id, { method: 'POST', body: zm }); } catch (e) { toast(e.message); wczytaj(); } }

// ---------- lista ----------
const wZakladce = { znalezione: (o) => o.znalezione && !o.odpada, wszystkie: (o) => !o.odpada && !o.znalezione && !o.ulubione, // każda oferta jest tylko w jednej zakładce
  ulubione: (o) => o.ulubione && !o.odpada, odpadly: (o) => o.odpada };
const wFiltrze = (o) => !o.d || ((!typF || rzecz(o) === typF) && (dzial !== 'zakup' || !stanF || (stanF === 'umeblowane' ? o.d.zakup?.umeblowane : stanF === 'nie' ? !o.d.zakup?.stan : o.d.zakup?.stan === stanF)));
function widoczne() {
  const l = dane.filter((o) => wZakladce[zakladka](o) && wFiltrze(o)); const n = (v) => v == null ? Infinity : v; const pierw = (o) => o.d ? 1 : 0;
  const por = { nowe: () => 0, tanie: (a, b) => n(a.d?.koszty.razem) - n(b.d?.koszty.razem), metr: (a, b) => n(a.d?.zakup?.cenaM) - n(b.d?.zakup?.cenaM), duze: (a, b) => (b.d?.metraz || 0) - (a.d?.metraz || 0), blisko: (a, b) => n(a.d?.rynek) - n(b.d?.rynek), praca: (a, b) => (b.praca?.moc || 0) - (a.praca?.moc || 0) }[zakladka === 'znalezione' ? kolejnoscZ : kolejnosc] || (() => 0);
  return l.map((o, i) => [o, i]).sort(([a, i], [b, j]) => pierw(a) - pierw(b) || (a.d && b.d ? por(a, b) : 0) || i - j).map(([o]) => o);
}
// iPhone zamyka stronę, gdy zdjęć w pamięci jest za dużo, więc w pamięci są tylko te na ekranie i tuż obok
const PUSTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const img = (x, alt) => `<img src="${PUSTY}" data-src="${esc(x)}" alt="${alt}" decoding="async" draggable="false">`;
function okno(t, pokaz = true, obok = 1) {
  if (!t) return; const pion = t.scrollWidth <= t.clientWidth + 5 && t.children.length > 1; const n = pion ? 0 : Math.round(t.scrollLeft / (t.clientWidth || 1));
  [...t.children].forEach((x, i) => { if (!x.dataset.src) return; if (pion && pokaz) x.loading = 'lazy'; const ma = pokaz && (pion || Math.abs(i - n) <= obok), cel = ma ? x.dataset.src : PUSTY; if (x.getAttribute('src') !== cel) x.src = cel; });
}
// karta daleko od ekranu to puste pudełko o swojej wysokości; treść i zdjęcia dostaje dopiero, gdy się zbliża
function napelnij(x) { if (x._pelna === x._h) return; const t = $('.tasma', x)?.scrollLeft || x._przes || 0; x.innerHTML = x._h; x._pelna = x._h; x.style.height = ''; const t2 = $('.tasma', x); if (t && t2) t2.scrollLeft = t; okno(t2, !lekko, x._ruszona ? 1 : 0); }
function oproznij(x) { if (!x._pelna) return; x._przes = $('.tasma', x)?.scrollLeft || 0; x.style.height = x.offsetHeight + 'px'; okno($('.tasma', x), false); x.innerHTML = ''; x._pelna = null; }
const przyEkranie = new IntersectionObserver((l) => { for (const e of l) { const x = e.target; x._blisko = e.isIntersecting; if (x._blisko) napelnij(x); else if (!x.contains(document.activeElement)) oproznij(x); } }, { rootMargin: '600px 0px' });
// gdyby strona padła dwa razy z rzędu zaraz po starcie, trzeci start idzie bez zdjęć na liście
const nieudane = Number(pam.get('start') || 0), lekko = nieudane >= 2; pam.set('start', nieudane + 1); const udany = () => pam.del('start'); setTimeout(udany, 12000); addEventListener('pagehide', udany); document.addEventListener('visibilitychange', () => { if (document.hidden) udany(); });
if (lekko) { pam.del('dane'); pam.del('dane.zakup'); dane = []; }
function fotoHTML(o, ile = 10) {
  const z = zdj(o); const alt = esc(`Zdjęcie, ${miejsce(o.d)}`);
  if (!z.length) return `<div class="brak-foto">${ik('foto')}<span>${o.zdjeciaWToku ? 'Pobieram zdjęcia…' : 'Bez zdjęć'}</span></div>`;
  return `<div class="tasma">${z.slice(0, ile).map((x) => img(x, alt)).join('')}</div>${z.length > 1 ? `<button class="strzalka l" data-a="wstecz" aria-label="Poprzednie zdjęcie" hidden>${ik('wstecz')}</button><button class="strzalka p" data-a="dalej" aria-label="Następne zdjęcie">${ik('dalej')}</button><span class="licznik">1/${z.length}</span>` : ''}`;
}
function wstazki(o, pelne) {
  const w = []; const p = o.praca, kat = szukam?.kat?.[rzecz(o) === 'dom' ? 'nd' : 'nm'] || szukam, ponad = kat && dzial === 'najem' && o.znalezione && o.d?.koszty.razem - kat.budzet, zk = o.d?.zakup;
  if (p?.moc === 2 && !pelne) w.push(['praca', p.co === 'gabinet' ? 'Jest gabinet albo pokój na gabinet' : 'Jest miejsce do pracy']); else if (p?.moc && !pelne) w.push(['praca lekka', p.co[0].toUpperCase() + p.co.slice(1)]);
  if (p?.firma && !pelne) w.push(p.firma === 'tak' ? ['dobra', 'Można prowadzić działalność'] : ['', 'Właściciel nie chce działalności gospodarczej']);
  if (ponad > 0) w.push(['info', `${zl(ponad)} ponad budżet`]); const h = o.historia?.at(-1);
  if (o.znikla) w.push(['', `Zniknęło z portalu ${dzien(o.znikla)}`]);
  if (h && Date.now() - h.t < 21 * 864e5) w.push([h.na < h.z ? 'dobra' : '', `${h.na < h.z ? 'Staniało' : 'Podrożało'} o ${zl(Math.abs(h.na - h.z))} (${dzien(h.t)})`]);
  if (zk && !pelne) { const iw = inwest(o); if (iw) w.push(['info', iw]); for (const x of zk.doplaty || []) w.push([x.obowiazkowe ? '' : 'info', `${x.nazwa} dodatkowo ${zl(x.kwota)}${x.obowiazkowe ? ', obowiązkowe' : ''}`]); }
  if (zk) for (const x of o.d.koszty.uwagi || []) w.push(['', x]);
  if (o.toSamo?.length && !pelne) w.push(['info', `Ta sama oferta jest też z: ${[...new Set(o.toSamo.map((x) => x.portal))].join(', ')}`]);
  const inna = o.d?.koszty.skladniki.find((s) => s.inna)?.inna; if (inna && !pelne) w.push(['', `W opisie podano inną cenę najmu: ${zl(inna)}`]);
  if (o.d?.koszty.razem && o.d.koszty.niejasne?.length && !pelne) w.push(['', 'W opisie są jeszcze inne kwoty. Zajrzyj w szczegóły.']);
  for (const u of o.d?.uwagi || []) w.push(['', u]);
  return w.map(([k, t]) => `<p class="wstazka ${k}">${/^praca/.test(k) ? ik('praca') : ''}${esc(t)}</p>`).join('');
}
const NA = { Otodom: 'Otodom', OLX: 'OLX', Gratka: 'Gratce', Morizon: 'Morizonie', Domiporta: 'Domiporcie', Facebook: 'Facebooku', Adresowo: 'Adresowie', 'Nieruchomości-online': 'Nieruchomości-online' };
function kartaHTML(o) {
  if (o.stan === 'czyta') return `<div class="foto"></div><div class="tresc-karty"><p>Czytam ogłoszenie, ${esc(o.portal.nazwa)}…</p><div class="kreska" style="width:55%"></div><div class="kreska" style="width:80%"></div></div>`;
  if (!o.d) {
    const fb = o.portal.id === 'facebook', nie = o.stan === 'blad', otw = `<a class="zwykly" href="${esc(o.url)}" target="_blank" rel="noopener">${fb ? 'Otwórz post' : 'Otwórz ogłoszenie'}</a>`;
    return `<div class="do-uzup"><h2>${nie ? NA[o.portal.nazwa] ? `Tego ogłoszenia nie ma już na ${NA[o.portal.nazwa]}` : 'Tego ogłoszenia już nie ma' : fb || !o.url ? 'Dodaj treść posta z Facebooka' : 'Nie udało się odczytać ogłoszenia'}</h2>${nie ? '' : `<p>${!o.url ? esc(o.blad) : fb ? 'Facebook pokazuje ogłoszenia tylko zalogowanym. Zrób zrzut ekranu posta albo skopiuj jego tekst, a Gniazdo wyciągnie z niego ceny, metraż oraz adres.' : `${esc(o.blad)} Spróbuj ponownie albo wklej samą treść.`}</p>`}
      <div class="rzad">${nie ? '' : `${fb || !o.url ? '<button class="drugi" data-a="zrzuty">Dodaj zrzuty</button>' : ''}<button class="${fb || !o.url ? 'zwykly' : 'drugi'}" data-a="tresc">Wklej tekst</button>`}${nie || !o.url ? '' : otw}${nie || fb || !o.url ? '' : '<button class="zwykly" data-a="odswiez">Spróbuj ponownie</button>'}<button class="zwykly" data-a="usun">Usuń</button></div></div>`;
  }
  const d = o.d, k = d.koszty, sk = skladniki(k); const cech = [];
  const zk = d.zakup; if (zk) { if (zk.rynek) cech.push(`<span>rynek ${zk.rynek}</span>`); if (zk.czynsz) cech.push(`<span>czynsz ${zl(zk.czynsz)}</span>`); if (zk.odbior && zk.rynek === 'pierwotny' && wolneOd(zk.odbior) !== 'od zaraz') cech.push(`<span>odbiór: ${esc(/^\d{4}-/.test(zk.odbior) ? wolneOd(zk.odbior).replace(/^od /, '') : zk.odbior)}</span>`); }
  const w = zk ? null : wolneOd(d.od); if (w) cech.push(`<span>${esc(w)}</span>`); if (d.zwierzeta && !zk) cech.push(d.zwierzeta === 'tak' ? '<span class="tak">zwierzęta mile widziane</span>' : d.zwierzeta === 'nie' ? '<span class="nie">bez zwierząt</span>' : '<span>zwierzęta do uzgodnienia</span>'); if (d.kto) cech.push(`<span>${esc(d.kto)}</span>`);
  const plakietka = zk ? `<span class="plakietka ${zk.stan || 'nie'}">${esc(o.typ === 'dom' ? `Dom, ${stanTxt(zk)[0].toLowerCase()}${stanTxt(zk).slice(1)}` : stanTxt(zk))}</span>` : o.typ === 'dom' ? '<span class="plakietka">Dom</span>' : '';
  return `<div class="foto">${fotoHTML(o)}${plakietka}${o.url ? `<a class="portal idz" href="${esc(o.url)}" target="_blank" rel="noopener" aria-label="Otwórz ogłoszenie, ${esc(o.portal.nazwa)}">${NA[o.portal.nazwa] ? `Otwórz na ${NA[o.portal.nazwa]}` : 'Otwórz ogłoszenie'}${ik('dalej')}</a>` : `<span class="portal">${esc(o.portal.nazwa)}</span>`}<button class="serce" data-a="ulub" aria-pressed="${o.ulubione}" aria-label="Ulubione">${ik('serce')}</button></div>
    <div class="tresc-karty"><div class="cena">${zk ? `<strong>${k.razem ? zl(k.razem) : 'Bez ceny'}</strong>${zk.cenaM ? `<span>${zl(zk.cenaM)} za m²</span>` : ''}` : k.razem ? `<strong>${k.okolo ? 'ok. ' : ''}${zl(k.razem)}</strong><span>${tylkoNajem(k) ? 'sam najem, opłat nie podano' : dolicz(k) || 'miesięcznie'}</span>` : `<strong>${k.niejasne?.length ? 'Sprawdź cenę' : 'Bez ceny'}</strong>${k.niejasne?.length ? '<span>jest w opisie</span>' : ''}`}</div>
    ${!zk && sk.length > 1 ? `${pasek(sk)}<div class="skladniki">${sk.map((s) => `<span><i class="s-${s.g}"></i>${s.nazwa} ${licz(s.kwota)}</span>`).join('')}</div>` : ''}
    <div class="gdzie"><h2>${esc(miejsce(d))}</h2><p>${esc([podmiejsce(d), daleko(d)].filter(Boolean).join(', '))}</p></div>
    <div class="liczby">${[d.metraz && `${licz(d.metraz, 2)}${NB}m²`, pokoje(d.pokoje), o.typ === 'dom' ? zk?.dzialka && `działka ${licz(zk.dzialka)}${NB}m²` || d.dzialka && `działka ${licz(d.dzialka)}${NB}m²` : pietro(d)].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
    ${cech.length ? `<div class="cechy">${cech.join('')}</div>` : ''}${wstazki(o)}${o.notatka ? `<p class="notka">${esc(o.notatka)}</p>` : ''}${o.znalezione && !o.odpada ? '<div class="decyzja"><button class="drugi" data-a="zostaw">Do moich</button><button class="drugi pusty" data-a="odpada">Odpada</button></div>' : ''}</div>`;
}
let pierwsze = true;
const doPomocy = (o) => !o.d && o.stan !== 'czyta';
const PARTIA = 24; let ileKart = PARTIA, ktoraLista = '';
const dalej = document.createElement('div'); dalej.className = 'dalej'; el.lista.after(dalej);
function dolozKarty() { let n = 0; while (!dalej.hidden && widok === 'lista' && dalej.getBoundingClientRect().top < innerHeight + 1500 && n++ < 4) { ileKart += PARTIA; rysujListe(); } }
addEventListener('scroll', dolozKarty, { passive: true }); addEventListener('resize', dolozKarty);
function rysujListe() {
  const l = widoczne(), kl = zakladka + (zakladka === 'znalezione' ? kolejnoscZ : kolejnosc); if (kl !== ktoraLista) { ktoraLista = kl; ileKart = PARTIA; }
  const k = l.filter((o) => !doPomocy(o)); ukladaj(el.pomoc, l.filter(doPomocy)); ukladaj(el.lista, k.slice(0, ileKart)); dalej.hidden = k.length <= ileKart; if (l.length) pierwsze = false; }
function ukladaj(gdzie, l) {
  const stare = new Map([...gdzie.children].map((x) => [x.dataset.id, x])); let poprz = null;
  for (const o of l) {
    let x = stare.get(o.id); const h = kartaHTML(o);
    if (!x) { x = document.createElement('article'); x.dataset.id = o.id; x.className = 'karta' + (pierwsze ? '' : ' nowa'); przyEkranie.observe(x); }
    x.classList.toggle('czyta', o.stan === 'czyta'); x.classList.toggle('znikla', !!o.znikla);
    if (x._h !== h) { x._h = h; if (x._blisko) napelnij(x); else if (!x._pelna && !x.style.height) x.style.height = '640px'; }
    stare.delete(o.id); const cel = poprz ? poprz.nextSibling : gdzie.firstChild; if (x !== cel) gdzie.insertBefore(x, cel); poprz = x;
  }
  for (const x of stare.values()) { przyEkranie.unobserve(x); x.remove(); }
}
function rysuj() {
  if (!token) return;
  for (const b of document.querySelectorAll('[data-z]')) { b.setAttribute('aria-selected', b.dataset.z === zakladka); $('b', b).textContent = dane.filter((o) => wZakladce[b.dataset.z](o) && wFiltrze(o)).length || ''; }
  for (const b of document.querySelectorAll('.dzialy [data-dzial]')) b.setAttribute('aria-pressed', b.dataset.dzial === dzial); const zakup = dzial === 'zakup'; $('#typ').value = typF; $('#stan').value = stanF; $('.f-stan').hidden = !zakup; $('#kolejnosc [value=metr]').hidden = $('#kolejnosc [value=metr]').disabled = !zakup; for (const x of ['#typ', '#stan']) $(x).parentElement.classList.toggle('wl', !!$(x).value);
  el.kryt.hidden = zakladka !== 'znalezione' || widok === 'mapa' || !szukam || (zakup && !szukam.kat); if (!el.kryt.hidden) $('span', el.kryt).textContent = opisKryteriow();
  rysujOdswiez(); const mapa = widok === 'mapa'; $('.odswiezanie').hidden = mapa; el.mapaW.hidden = !mapa; el.lista.hidden = el.pomoc.hidden = mapa; if (mapa) dalej.hidden = true; const puste = !mapa && wczytane && !widoczne().length; el.pusto.hidden = !puste; $('.f-kolej').hidden = mapa; $('#kolejnosc').value = zakladka === 'znalezione' ? kolejnoscZ : kolejnosc;
  const kt = kategorie().filter((x) => !typF || (x[1] === 'd') === (typF === 'dom')).map((x) => szukam?.kat?.[x]).filter(Boolean), zFiltrem = puste && (typF || stanF) && dane.some(wZakladce[zakladka]);
  if (puste) el.pusto.innerHTML = staryserwer && (zakup || typF === 'dom') ? `<h2>Zaktualizuj serwer</h2><p>${zakup ? 'Oferty' : 'Domy'} pojawią się po aktualizacji. Otwórz Termius i wpisz:</p><p><code>gniazdo aktualizuj</code></p>`
    : zFiltrem ? '<p>Przy tych filtrach nic tu nie ma.</p><p><button class="drugi" data-a="bez-filtrow">Pokaż wszystkie</button></p>'
    : zakladka === 'znalezione' ? `<p>${kt.length && kt.every((x) => !x.wl) ? 'Szukanie jest wyłączone.' : kt.some((x) => x.czeka) || (szukam?.kat && !(zakup ? szukam.portaleZakup : szukam.portale).some((x) => x.ostatnio)) || (szukam && !szukam.kat && szukam.czeka) ? 'Przeglądam portale. Pierwsze oferty pojawią się tu za chwilę.' : 'Nic nowego. Gdy pojawi się pasująca oferta, będzie tutaj.'}</p>` : dane.length || zakup ? `<p>${zakladka === 'ulubione' ? 'Dotknij serca na zdjęciu, a oferta trafi tutaj.' : zakladka === 'odpadly' ? 'Tu trafią oferty, które odrzucisz.' : 'Tu są oferty, które sam dodasz albo przeniesiesz ze Znalezionych.'}</p>`
    : `<img src="ikony/ikona-192.png" alt=""><h2>Dodaj pierwsze mieszkanie</h2><ol><li>W ogłoszeniu wybierz Udostępnij, a potem Kopiuj link.</li><li>${matchMedia('(min-width:900px)').matches ? 'Wklej link w pole u góry' : 'Wróć tutaj i dotknij Wklej link'}. Może być kilka linków naraz.</li></ol>`;
  if (mapa) rysujMape(); else rysujListe(); if (otwarte) rysujSzczegoly();
}
document.addEventListener('scroll', (e) => { const t = e.target; if (!t.classList?.contains('tasma')) return; const ka = t.closest('.karta'); if (ka) ka._ruszona = true; okno(t, !(lekko && ka)); const n = Math.round(t.scrollLeft / t.clientWidth), f = t.parentElement, l = $('.licznik', f); if (l) l.textContent = `${n + 1}/${l.textContent.split('/')[1]}`; const a = $('.strzalka.l', f), b = $('.strzalka.p', f); if (a) a.hidden = n === 0; if (b) b.hidden = n >= t.children.length - 1; }, true);
const przesun = (b, k) => { const t = $('.tasma', b.parentElement); t.scrollBy({ left: k * t.clientWidth, behavior: 'smooth' }); };

for (const w of [el.lista, el.pomoc]) w.addEventListener('click', (e) => {
  if (e.target.closest('a[href]')) return; const x = e.target.closest('.karta'); if (!x) return; const o = znajdz(x.dataset.id); if (!o) return; const b = e.target.closest('[data-a]'); const a = b?.dataset.a;
  if (a === 'ulub') return serce(o); if (a === 'zostaw') return zostaw(o); if (a === 'odpada') return odrzuc(o); if (a === 'dalej') return przesun(b, 1); if (a === 'wstecz') return przesun(b, -1);
  if (a === 'zrzuty') return arkuszZrzutow(o); if (a === 'tresc') return arkuszTresci(o); if (a === 'odswiez') return odswiez(o); if (a === 'usun') return usun(o, b); if (o.d) otworz(o.id);
});
function zostaw(o) { zmien(o, { znalezione: false, zostaw: true }); toast('Jest w zakładce Moje.'); }
function odrzuc(o) { zmien(o, { odpada: !o.odpada }); toast(o.odpada ? 'Przeniesione do zakładki Odpadły.' : 'Wróciło na listę.'); }
function serce(o) { zmien(o, { ulubione: !o.ulubione, ...(!o.ulubione && o.znalezione ? { znalezione: false } : {}), ...(!o.ulubione && o.odpada ? { odpada: false } : {}) }); toast(o.ulubione ? 'Jest w zakładce Ulubione.' : o.odpada ? 'Serce zdjęte.' : 'Wróciło do zakładki Moje.'); }
async function odswiez(o) { try { await wyslij(`/ogloszenia/${o.id}/odswiez`, { method: 'POST' }); if (o.d) toast('Sprawdzam ogłoszenie jeszcze raz.'); else o.stan = 'czyta'; rysuj(); setTimeout(wczytaj, 1200); } catch (e) { toast(e.message); } }
async function usun(o, b) {
  if (b && !b.dataset.pewne) { b.dataset.pewne = 1; b.textContent = 'Na pewno usunąć?'; b.classList.add('zly'); setTimeout(() => { delete b.dataset.pewne; b.textContent = 'Usuń'; b.classList.remove('zly'); }, 4000); return; }
  zamknijSzczegoly(); dane = dane.filter((x) => x !== o); rysuj(); try { await wyslij('/ogloszenia/' + o.id, { method: 'DELETE' }); toast('Usunięte.'); } catch (e) { toast(e.message); wczytaj(); }
}

// ---------- szczegóły ----------
const NAZWY = { najem: 'Najem', adm: 'Czynsz administracyjny' };
const wnosi = (c, kw) => c && c.replace(/[\d\s.,:;–-]|zł\w*|pln|miesi\p{L}*|kaucja|zwrotna|zabezpieczając\p{L}*|czynsz|najmu|administracyjny|miejsce|postojowe|parkingowe|opcjonaln\p{L}*|opłata|\bok\b|[()/•*]/giu, '').length > 6;
function pozHTML(s) { const cyt = wnosi(s.cytat) ? s.cytat : ''; const ma = cyt || s.uwaga; return `<div class="poz ${s.opcja ? 'opcja' : ''}"><div><span>${s.opcja ? '' : `<i class="s-${grupa(s.k)}"></i>`}${esc(s.nazwa || NAZWY[s.k])}</span><b>${s.okolo ? 'ok. ' : ''}${zl(s.kwota, 2)}</b></div>${s.z === 'reka' ? '<small>Wpisane ręcznie</small>' : ma ? `<small>${s.uwaga ? esc(s.uwaga) + ' ' : ''}${cyt && !s.uwaga?.startsWith('W opisie') ? `„${esc(cyt)}”` : ''}</small>` : ''}</div>`; }
function pracaHTML(p, zk) {
  if (!p) return ''; const w = []; if (p.moc) w.push(`<p><b>${esc(p.co === 'gabinet' ? 'Gabinet albo pokój na gabinet' : p.co[0].toUpperCase() + p.co.slice(1))}</b>${p.cytat ? `<small>„${esc(p.cytat)}”</small>` : ''}</p>`);
  if (p.firma) w.push(`<p class="${p.firma === 'nie' ? 'zle' : ''}"><b>${p.firma === 'tak' ? 'Można prowadzić działalność' : 'Właściciel nie chce działalności gospodarczej'}</b><small>„${esc(p.firmaCytat)}”</small></p>`); else if (!zk) w.push('<p><small>O działalności gospodarczej nie ma ani słowa. Zapytaj właściciela o zgodę.</small></p>');
  return `<section><h3>Do pracy</h3><div class="do-pracy">${w.join('')}</div></section>`;
}
// ile dochodzi do ceny: podatek, notariusz, księga wieczysta (stawki maksymalne na koniec 2026 r.)
function kosztyZakupu(cena, z) {
  const taksa = cena <= 60000 ? 310 + .03 * Math.max(0, cena - 10000) : cena <= 1e6 ? 1010 + .004 * (cena - 60000) : cena <= 2e6 ? 4770 + .002 * (cena - 1e6) : 6770 + .0025 * (cena - 2e6);
  const l = []; const nowe = z.rynek === 'pierwotny';
  l.push(nowe ? { n: 'Podatek (PCC)', k: 0, o: 'Przy zakupie od dewelopera VAT jest już w cenie i PCC zwykle nie ma.' } : { n: 'Podatek (PCC) 2%', k: Math.round(cena * .02), o: '0 zł, jeśli żadne z Was nie miało jeszcze własnego mieszkania ani domu.' });
  l.push({ n: 'Notariusz', k: Math.round(taksa / 2 * 1.23), o: 'Najwyższa dozwolona stawka z VAT, można negocjować. Do tego odpisy aktu, zwykle kilkaset złotych.' }, { n: 'Wpis do księgi wieczystej', k: nowe ? 300 : 200, o: nowe ? 'Wpis własności i założenie nowej księgi.' : '' });
  const p = z.prowizja; if (p?.procent) l.push({ n: `Prowizja biura ${licz(p.procent, 2)}%${p.vat ? ' z VAT' : ''}`, k: Math.round(cena * p.procent / 100 * (p.vat ? 1.23 : 1)), o: `„${p.cytat}”` });
  for (const x of z.doplaty || []) if (x.obowiazkowe) l.push({ n: `${x.nazwa}, obowiązkowe`, k: x.kwota, o: `„${x.cytat}”` }); return l;
}
function zakupHTML(o, d) {
  const z = d.zakup, c = d.koszty.razem, w = (n, b, m) => `<div class="poz"><div><span>${esc(n)}</span><b>${b}</b></div>${m ? `<small>${esc(m)}</small>` : ''}</div>`; const l = c ? kosztyZakupu(c, z) : [], suma = l.reduce((a, x) => a + x.k, 0), bezPcc = l[0]?.k ? suma - l[0].k : null;
  return `<section><h3>Cena</h3><div class="rachunek"><div class="suma"><span>${o.typ === 'dom' ? 'Dom' : 'Mieszkanie'}</span><strong>${c ? zl(c) : 'nie podano'}${z.cenaM ? `<small>${zl(z.cenaM)} za m²</small>` : ''}</strong></div>${w('Stan', esc(stanTxt(z)), z.stanCytat ? `„${z.stanCytat.slice(0, 200)}”` : z.stanOpis?.startsWith('pewnie') ? 'Ogłoszenie o tym nie mówi, a nowe lokale są zwykle bez wykończenia. Zapytaj.' : !z.stan ? 'W ogłoszeniu nie ma o tym słowa. Zapytaj.' : '')}${o.typ === 'dom' && !z.czynsz ? '' : w('Czynsz do wspólnoty', z.czynsz ? `${zl(z.czynsz)} miesięcznie` : 'nie podano')}${(z.doplaty || []).filter((x) => !x.obowiazkowe).map((x) => w(x.nazwa, zl(x.kwota), x.cytat ? `„${x.cytat}”` : '')).join('')}</div>
    ${c ? `<div class="rachunek start"><div class="suma"><span>Koszty zakupu, szacunek</span><strong>${zl(suma)}${bezPcc != null ? `<small>${zl(bezPcc)} bez PCC</small>` : ''}</strong></div>${l.map((x) => w(x.n, x.k ? zl(x.k) : '0 zł', x.o)).join('')}${z.prowizja?.zero ? w('Prowizja', 'bez prowizji', `„${z.prowizja.cytat}”`) : !z.prowizja && d.kto === 'biuro' ? w('Prowizja biura', 'nie podano', 'Zapytaj, ile płaci kupujący.') : ''}</div>` : ''}</section>
    ${o.warianty?.length ? `<section><h3>${inwest(o).split(/ (?:od|za) /)[0]}</h3><ul class="warianty">${o.warianty.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener"><span>${esc([x.metraz && `${licz(x.metraz, 1)}${NB}m²`, pokoje(x.pokoje), o.typ === 'dom' ? null : pietro(x)].filter(Boolean).join(', '))}</span><b>${zl(x.cena)}</b></a></li>`).join('')}</ul></section>` : ''}`;
}
async function doczytaj(id) { try { const j = await api('/ogloszenia/' + id); if (j.d) { pelne.set(id, { opis: j.d.opis, par: j.d.par, telefon: j.d.telefon }); if (pelne.size > 60) pelne.delete(pelne.keys().next().value); if (otwarte === id) rysujSzczegoly(); } } catch { /* zostaje skrót */ } }
function szczegolyHTML(o) {
  const pel = o.skrot ? pelne.get(o.id) : null, d = pel ? { ...o.d, ...pel } : o.d, zk = d.zakup, k = d.koszty, sk = skladniki(k), licza = k.skladniki.filter((s) => !s.opcja), opcje = k.skladniki.filter((s) => s.opcja);
  const mapa = d.lat ? (IOS ? `https://maps.apple.com/?ll=${d.lat},${d.lon}&q=${encodeURIComponent(miejsce(d))}` : `https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lon}`) : null;
  const f = [['Metraż', d.metraz && `${licz(d.metraz, 2)}${NB}m²`], ['Pokoje', d.pokoje], ['Piętro', o.typ === 'dom' ? null : pietro(d)], ...(zk ? [['Działka', zk.dzialka && `${licz(zk.dzialka)}${NB}m²`], ['Rodzaj', o.typ === 'dom' ? zk.rodzaj : null], ['Rynek', zk.rynek], ['Odbiór', zk.odbior && (/^\d{4}-/.test(zk.odbior) ? wolneOd(zk.odbior) : zk.odbior)], ['Inwestycja', zk.inwestycja]] : [['Wolne', wolneOd(d.od)]]), ['Zwierzęta', zk ? null : { tak: 'mile widziane', nie: 'nie', 'do uzgodnienia': 'do uzgodnienia' }[d.zwierzeta]], ['Wystawia', d.kto], ...Object.entries(d.par || {}).filter(([x]) => !(zk && /^(Stan|Kaucja|Umowa|Dla kogo|Najkrócej na|Rynek)$/.test(x)))].filter(([, v]) => v);
  const udog = (d.udogodnienia || []).filter((x) => !(d.par?.Parking && /garaż|postojow/.test(x)));
  const gl = (x) => (x || '').toLowerCase().replace(/[^\p{L}\d]/gu, ''); const [l1, ...rl] = (d.opis || '').split('\n'); const opis = d.tytul && gl(l1).length > 8 && (gl(d.tytul).startsWith(gl(l1).slice(0, 40)) || gl(l1).startsWith(gl(d.tytul).slice(0, 40))) && l1.length < d.tytul.length + 25 ? rl.join('\n').trim() : d.opis;
  const pr = k.prowizja, prTxt = pr ? pr.kwota == null ? 'jest, kwoty nie podano' : pr.kwota ? zl(pr.kwota, 2) : 'bez prowizji' : d.kto === 'biuro' ? 'nie podano, biuro' : 'nie podano';
  return `<button class="okragly zamknij" data-a="zamknij" aria-label="Zamknij">${ik('x')}</button><div class="przewin" tabindex="-1"><div class="uklad"><div class="lewa"><div class="foto">${fotoHTML(o, 40)}</div></div><div class="prawa" tabindex="-1"><div class="wnetrze">
    <div class="naglowek"><h2>${esc(miejsce(d))}</h2><p>${esc([podmiejsce(d), daleko(d) && `${daleko(d)} w linii prostej`].filter(Boolean).join(', '))}</p>${d.tytul ? `<p class="tytul">${esc(d.tytul)}</p>` : ''}${mapa ? `<a href="${mapa}" target="_blank" rel="noopener">Pokaż na mapie${d.przyblizona ? ' (miejsce przybliżone)' : ''}</a>` : ''}${wstazki(o, true)}${(o.toSamo || []).map((x) => `<button class="wstazka info" data-a="skocz" data-id="${x.id}">Ta sama oferta: ${esc(x.portal)}${x.razem ? ', ' + zl(x.razem) : ''}</button>`).join('')}</div>
    ${zk ? zakupHTML(o, d) : `<section><h3>Koszty</h3><div class="rachunek"><div class="suma"><span>Co miesiąc</span><strong>${k.razem ? (k.okolo ? 'ok. ' : '') + zl(k.razem, 2) : k.niejasne?.length ? 'sprawdź opis' : 'nie podano'}</strong></div>${sk.length > 1 ? pasek(sk) : ''}${licza.map(pozHTML).join('')}
      ${k.dolicz?.length ? `<div class="poz"><div><span>Do tego ${esc(polacz(k.dolicz))}</span><b>wg zużycia</b></div></div>` : ''}${(k.brak || []).map((x) => `<div class="poz"><div><span>${esc(x[0].toUpperCase() + x.slice(1))}</span><b>kwoty nie podano</b></div></div>`).join('')}${k.wCenie?.length ? `<div class="poz"><div><span>W cenie</span><b>${esc(polacz(k.wCenie))}</b></div></div>` : ''}${tylkoNajem(k) ? '<div class="poz"><small>W ogłoszeniu nie ma słowa o czynszu ani mediach. Zapytaj o nie.</small></div>' : ''}
      ${k.niejasne?.length ? `<div class="poz"><div><span>Nie wiem, czego dotyczą te kwoty:</span></div>${k.niejasne.map((x) => `<small>„${esc(x)}”</small>`).join('')}</div>` : ''}${k.podaneRazem ? `<div class="poz"><small>W ogłoszeniu podano inną sumę: ${zl(k.podaneRazem.kwota, 2)}. „${esc(k.podaneRazem.cytat)}”</small></div>` : ''}${opcje.map((s) => pozHTML({ ...s, nazwa: `${s.nazwa}, ${s.niejasne ? 'osobno (dopytaj, czy obowiązkowe)' : 'opcjonalnie'}` })).join('')}</div>
      <div class="rachunek start"><div class="suma"><span>Na start</span><strong>${k.start ? (k.okolo ? 'ok. ' : '') + zl(k.start, 2) + (k.prowizja && k.prowizja.kwota == null ? '<small>plus prowizja</small>' : '') : 'nie wiadomo'}</strong></div>${k.razem ? `<div class="poz"><div><span>Pierwszy miesiąc</span><b>${k.okolo ? 'ok. ' : ''}${zl(k.razem, 2)}</b></div></div>` : ''}<div class="poz"><div><span>Kaucja</span><b>${k.kaucja ? (k.kaucja.kwota ? zl(k.kaucja.kwota, 2) : k.kaucja.kwota === 0 ? 'bez kaucji' : 'jest, kwoty nie podano') : 'nie podano'}</b></div>${k.kaucja?.uwaga ? `<small>${esc(k.kaucja.uwaga)}</small>` : ''}${k.kaucja?.kwota != null && wnosi(k.kaucja?.cytat) ? `<small>„${esc(k.kaucja.cytat)}”</small>` : ''}</div><div class="poz"><div><span>Prowizja${pr?.opis && pr.kwota ? ` (${esc(pr.opis)})` : ''}</span><b>${prTxt}</b></div>${pr?.sprzeczne ? '<small>W ogłoszeniu jest też napisane, że prowizji nie ma. Dopytaj.</small>' : ''}${pr?.cytat && pr.kwota !== 0 ? `<small>„${esc(pr.cytat)}”</small>` : ''}</div></div></section>`}
    ${pracaHTML(o.praca, zk)}<section><h3>${o.typ === 'dom' ? 'Dom' : 'Mieszkanie'}</h3><dl class="fakty">${f.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${udog.length ? `<ul class="jest">${udog.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>
    <section><h3>Wasza notatka</h3><textarea id="notatka" placeholder="Np. dzwonić po 17, pytać o miejsce w garażu" aria-label="Notatka">${esc(o.notatka)}</textarea></section>
    ${o.skrot && !pel ? '<section><h3>Opis z ogłoszenia</h3><p class="cicho">Wczytuję opis…</p></section>' : ''}${opis ? `<section><h3>Opis z ogłoszenia</h3><div class="opis ${opis.length > 500 ? 'krotki' : ''}">${esc(opis)}</div>${opis.length > 500 ? '<button class="zwykly" data-a="opis">Pokaż cały opis</button>' : ''}</section>` : ''}
    <div class="stopka">${d.kontakt ? `<p>Kontakt: ${esc(d.kontakt)}</p>` : ''}<p>${o.znikla || !o.sprawdzone || !o.url ? '' : `Sprawdzone ${kiedy(o.sprawdzone)}`}</p><button class="zwykly" data-a="popraw">Popraw dane</button><button class="zwykly" data-a="dodaj-zdj">Dodaj zdjęcia</button>${o.url && o.portal.id !== 'facebook' ? '<button class="zwykly" data-a="odswiez">Sprawdź teraz</button>' : ''}<button class="zwykly" data-a="usun">Usuń</button></div>
  </div></div></div></div><div class="dzialania">${o.url ? `<a class="glowny" href="${esc(o.url)}" target="_blank" rel="noopener">${o.znalezione && !o.odpada ? 'Otwórz' : 'Otwórz ogłoszenie'}</a>` : ''}${d.telefon ? `<a class="${o.url ? 'kw' : 'glowny'}" href="tel:+48${esc(d.telefon.replace(/\D/g, '').replace(/^(00)?48(?=\d{9}$)/, ''))}" aria-label="Zadzwoń ${esc(d.telefon)}">${ik('tel')}${o.url ? '' : esc(d.telefon)}</a>` : ''}${o.znalezione && !o.odpada ? '<button class="drugi" data-a="zostaw">Do moich</button>' : `<button class="kw" data-a="ulub" aria-pressed="${o.ulubione}" aria-label="Ulubione">${ik('serce')}</button>`}<button class="drugi" data-a="odpada">${o.odpada ? 'Przywróć' : 'Odpada'}</button></div>`;
}
function rysujSzczegoly() {
  const o = znajdz(otwarte); if (!o?.d) return zamknijSzczegoly(); const h = szczegolyHTML(o); if (el.szcz._h === h || document.activeElement?.id === 'notatka' || notT) return;
  const p = ['.przewin', '.lewa', '.prawa', '.tasma'].map((s) => [s, $(s, el.szcz)?.scrollTop || 0, $(s, el.szcz)?.scrollLeft || 0]); const caly = $('.opis', el.szcz) && !$('.opis.krotki', el.szcz) && el.szcz._id === o.id;
  el.szcz.innerHTML = h; if (el.szcz._id === o.id) { for (const [s, t, l] of p) { const x = $(s, el.szcz); if (x) { x.scrollTop = t; x.scrollLeft = l; } } if (caly) { $('.opis', el.szcz)?.classList.remove('krotki'); $('[data-a=opis]', el.szcz)?.remove(); } } el.szcz._h = h; el.szcz._id = o.id; if (el.szcz.open) okno($('.tasma', el.szcz));
}
function otworz(id) { if (swieze) { const p = otwarte; otwarte = id; if (scal()) { rysujListe(); } otwarte = p; } if (znajdz(id)?.skrot && !pelne.has(id)) doczytaj(id); const juz = !!otwarte; otwarte = id; el.szcz._h = null; if (!juz) el.szcz._id = null; rysujSzczegoly(); if (!el.szcz.open) { el.szcz.showModal(); okno($('.tasma', el.szcz)); $(matchMedia('(min-width:900px)').matches ? '.prawa' : '.przewin', el.szcz)?.focus({ preventScroll: true }); history.pushState({ szcz: 1 }, ''); } }
function zamknijSzczegoly(zHistorii) { if (!otwarte) return; zapiszNotatke(); otwarte = null; el.szcz.close(); el.szcz.innerHTML = ''; el.szcz._h = null; if (!zHistorii && history.state?.szcz) { cofam++; history.back(); } }
let cofam = 0;
function wpis() { history.pushState({ okno: 1 }, ''); }
el.gal.addEventListener('close', () => { el.gal.innerHTML = ''; });
for (const d of [el.gal, el.ark]) d.addEventListener('close', () => { if (d._cofniete) d._cofniete = false; else if (history.state?.okno) { cofam++; history.back(); } });
addEventListener('popstate', () => { if (cofam) { cofam--; return; } for (const d of [el.gal, el.ark]) if (d.open) { d._cofniete = true; d.close(); return; } zamknijSzczegoly(true); });
el.szcz.addEventListener('cancel', (e) => { e.preventDefault(); zamknijSzczegoly(); });
let notT = null;
function zapiszNotatke() { if (!notT) return; clearTimeout(notT); notT = null; const o = znajdz(otwarte), v = $('#notatka')?.value; if (o && v != null && v !== o.notatka) zmien(o, { notatka: v }, true); }
el.szcz.addEventListener('input', (e) => { if (e.target.id === 'notatka') { clearTimeout(notT); notT = setTimeout(zapiszNotatke, 900); } }); el.szcz.addEventListener('focusout', (e) => { if (e.target.id === 'notatka') zapiszNotatke(); });
el.szcz.addEventListener('click', (e) => {
  if (e.target === el.szcz && poza(e, el.szcz)) return zamknijSzczegoly(); const o = znajdz(otwarte); if (!o) return; const b = e.target.closest('[data-a]'), a = b?.dataset.a;
  if (e.target.tagName === 'IMG') return galeria(o, [...e.target.parentElement.children].indexOf(e.target));
  if (a === 'zamknij') zamknijSzczegoly(); else if (a === 'ulub') serce(o); else if (a === 'zostaw') zostaw(o); else if (a === 'dalej') przesun(b, 1); else if (a === 'wstecz') przesun(b, -1); else if (a === 'skocz') { el.szcz._id = null; otworz(b.dataset.id); }
  else if (a === 'odpada') { zamknijSzczegoly(); odrzuc(o); } else if (a === 'opis') { $('.opis', el.szcz).classList.remove('krotki'); b.remove(); } else if (a === 'usun') usun(o, b); else if (a === 'odswiez') odswiez(o); else if (a === 'popraw') arkuszPoprawek(o); else if (a === 'dodaj-zdj') wybierzZdjecia(async (p) => { toast('Dodaję zdjęcia…', 20000); const n = await wyslijZdjecia(o.id, p); toast(n === p.length ? `Dodane zdjęcia: ${n}.` : `Dodane zdjęcia: ${n} z ${p.length}. Resztę spróbuj dodać jeszcze raz.`, 5000); wczytaj(); });
});
function galeria(o, n) { const z = zdj(o); el.gal.innerHTML = `<button class="okragly zamknij" aria-label="Zamknij zdjęcia">${ik('x')}</button><div class="tasma" tabindex="0" autofocus>${z.map((x) => img(x, 'Zdjęcie mieszkania')).join('')}</div>${z.length > 1 ? `<button class="strzalka l" data-k="-1" aria-label="Poprzednie zdjęcie">${ik('wstecz')}</button><button class="strzalka p" data-k="1" aria-label="Następne zdjęcie">${ik('dalej')}</button>` : ''}<span class="licznik">${n + 1}/${z.length}</span>`; el.gal.showModal(); wpis(); const t = $('.tasma', el.gal); t.scrollLeft = n * t.clientWidth; okno(t); }
el.gal.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) przesun(b, +b.dataset.k); else if (e.target.closest('.zamknij')) el.gal.close(); });
el.gal.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { e.preventDefault(); przesun($('.tasma', el.gal), k); } });

// ---------- arkusze ----------
function arkusz(h) { el.ark.innerHTML = `<button class="okragly zam" data-a="zam" aria-label="Zamknij">${ik('x')}</button>${h}`; if (!el.ark.open) { el.ark.showModal(); wpis(); } }
const poza = (e, d) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; }; let wcisnietePoza = false;
el.ark.addEventListener('pointerdown', (e) => { wcisnietePoza = e.target === el.ark && poza(e, el.ark); });
el.ark.addEventListener('click', (e) => { if (e.target.closest('[data-a=zam]') || (wcisnietePoza && e.target === el.ark && poza(e, el.ark))) el.ark.close(); });
function wybierzZdjecia(cb) { el.plik.value = ''; el.plik.onchange = () => { if (el.plik.files.length) cb([...el.plik.files]); }; el.plik.click(); }
async function zmniejsz(f) { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); const s = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); return new Promise((o, z) => c.toBlob((x) => x ? o(x) : z(), 'image/jpeg', .84)); }
async function wyslijZdjecia(id, pliki) { let n = 0; for (const f of pliki) { try { await wyslij(`/ogloszenia/${id}/zdjecie`, { method: 'POST', raw: await zmniejsz(f) }); n++; } catch { /* następne */ } } return n; }
// zrzut ekranu: ciemne tło odwracamy (lepiej się czyta), a z dużego zdjęcia w środku robimy osobne zdjęcie mieszkania
async function rozlozZrzut(f) {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); const s = Math.min(1, 3200 / Math.max(b.width, b.height)), w = Math.round(b.width * s), h = Math.round(b.height * s); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, w, h); b.close();
  const m = document.createElement('canvas'), mw = 90, mh = Math.max(1, Math.round(h * mw / w)); m.width = mw; m.height = mh; const mx = m.getContext('2d'); mx.drawImage(c, 0, 0, mw, mh); const p = mx.getImageData(0, 0, mw, mh).data; const his = new Map(); for (let i = 0; i < p.length; i += 4) { const k = (p[i] >> 4) << 8 | (p[i + 1] >> 4) << 4 | p[i + 2] >> 4; his.set(k, (his.get(k) || 0) + 1); }
  const [tlo, ile] = [...his].sort((a, b) => b[1] - a[1])[0]; const t = [(tlo >> 8) * 16 + 8, (tlo >> 4 & 15) * 16 + 8, (tlo & 15) * 16 + 8]; const udzial = ile / (mw * mh);
  const tresc = []; for (let y = 0; y < mh; y++) { let n = 0; for (let q = 0; q < mw; q++) { const i = (y * mw + q) * 4; if (Math.abs(p[i] - t[0]) + Math.abs(p[i + 1] - t[1]) + Math.abs(p[i + 2] - t[2]) < 48) n++; } tresc.push(n / mw < .3); }
  let naj = [0, 0], od = -1, przerwa = 0; for (let y = 0; y <= mh; y++) { if (tresc[y]) { if (od < 0) od = y; przerwa = 0; } else if (od >= 0 && (++przerwa > 3 || y === mh)) { const kon = y - przerwa + 1; if (kon - od > naj[1] - naj[0]) naj = [od, kon]; od = -1; przerwa = 0; } }
  const wys = naj[1] - naj[0], maFoto = wys > mw * .4, caleFoto = udzial < .12 && wys > mh * .8 || h < w * 1.15 && wys > mh * .8; const jpg = (k, q) => new Promise((o, z) => k.toBlob((v) => v ? o(v) : z(), 'image/jpeg', q)); if (caleFoto) return { foto: await zmniejsz(f) };
  let foto = null; if (maFoto) { const y0 = Math.round(naj[0] / mh * h) + 2, hh = Math.round(wys / mh * h) - 4, k = document.createElement('canvas'), sk = Math.min(1, 1600 / w); k.width = Math.round(w * sk); k.height = Math.round(hh * sk); k.getContext('2d').drawImage(c, 0, y0, w, hh, 0, 0, k.width, k.height); foto = await jpg(k, .86); x.fillStyle = `rgb(${t})`; x.fillRect(0, y0, w, hh); }
  if (t[0] + t[1] + t[2] < 330) { const d = x.getImageData(0, 0, w, h), q = d.data; for (let i = 0; i < q.length; i += 4) q[i] = q[i + 1] = q[i + 2] = 255 - (q[i] * .3 + q[i + 1] * .59 + q[i + 2] * .11); x.putImageData(d, 0, 0); }
  return { zrzut: await jpg(c, .9), foto };
}
async function dodajZrzuty(pliki, o) {
  try {
    toast(pliki.length > 1 ? `Wysyłam ${pliki.length} ${odm(pliki.length, 'obraz', 'obrazy', 'obrazów')}…` : 'Wysyłam zrzut…', 60000); const cz = []; for (const f of pliki.slice(0, 20)) { try { cz.push(await rozlozZrzut(f)); } catch { /* nieczytelny plik */ } }
    if (!cz.some((x) => x.zrzut)) return toast('Na tych obrazach nie ma tekstu ogłoszenia. Dodaj zrzut z treścią posta.', 5000);
    const id = o?.id || (await wyslij('/zrzuty', { method: 'POST', body: { dzial } })).id; if (!o && zakladka !== 'wszystkie') zakladka = 'wszystkie'; if (widok === 'mapa') przelacz('lista');
    for (const x of cz) if (x.zrzut) await wyslij(`/ogloszenia/${id}/zrzut`, { method: 'POST', raw: x.zrzut }); for (const x of cz.toSorted((a, b) => !!a.zrzut - !!b.zrzut)) if (x.foto) await wyslij(`/ogloszenia/${id}/zdjecie`, { method: 'POST', raw: x.foto }).catch(() => {});
    await wyslij(`/ogloszenia/${id}/odczytaj`, { method: 'POST' }); toast('Czytam treść ze zrzutów…'); await wczytaj(); sprawdzDzial([id]); scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) { toast(e.message); wczytaj(); }
}
function arkuszZrzutow(o) {
  arkusz(`<h2>Zrzuty z Facebooka</h2><ol><li>Na Facebooku rozwiń cały opis i zrób zrzut ekranu. Przy długim opisie zrób kilka.</li><li>Wróć tutaj i wybierz te zrzuty. Możesz od razu zaznaczyć też zdjęcia mieszkania.</li></ol><button class="glowny" data-a="wybierz">${ik('foto')}Wybierz zrzuty</button>${o ? '<button class="zwykly" data-a="tekst">Wolę wkleić tekst posta</button>' : ''}`);
  $('[data-a=wybierz]', el.ark).onclick = () => wybierzZdjecia((p) => { el.ark.close(); dodajZrzuty(p, o); }); const t = $('[data-a=tekst]', el.ark); if (t) t.onclick = () => arkuszTresci(o);
}
for (const b of document.querySelectorAll('[data-zrzuty]')) b.onclick = () => arkuszZrzutow();
function arkuszTresci(o) {
  const fb = o.portal.id === 'facebook'; let pliki = [];
  arkusz(`<h2>${fb ? 'Treść posta z Facebooka' : 'Treść ogłoszenia'}</h2><ol>${o.url ? `<li><a href="${esc(o.url)}" target="_blank" rel="noopener">Otwórz ${fb ? 'post' : 'ogłoszenie'}</a></li>` : ''}<li>Zaznacz tekst i skopiuj całość.</li><li>Wróć i wklej tutaj:</li></ol><form><textarea required minlength="20" placeholder="Wklej treść" aria-label="Treść ogłoszenia" style="min-height:140px"></textarea><p style="margin:12px 0 8px"><button type="button" class="drugi" data-a="zdj">${ik('foto')}Dodaj zdjęcia</button></p><div class="miniatury"></div><button class="glowny" style="margin-top:12px">Zapisz ogłoszenie</button></form>`);
  $('[data-a=zdj]', el.ark).onclick = () => wybierzZdjecia((p) => { pliki.push(...p); $('.miniatury', el.ark).innerHTML = pliki.map((x) => `<img src="${URL.createObjectURL(x)}" alt="">`).join(''); });
  $('form', el.ark).onsubmit = async (e) => { e.preventDefault(); const b = $('form .glowny', el.ark); b.disabled = true; b.textContent = pliki.length ? 'Zapisuję ze zdjęciami…' : 'Zapisuję…'; try { await wyslij(`/ogloszenia/${o.id}/tresc`, { method: 'POST', body: { tekst: $('textarea', el.ark).value } }); const n = pliki.length ? await wyslijZdjecia(o.id, pliki) : 0; el.ark.close(); if (n < pliki.length) toast(`Dodane zdjęcia: ${n} z ${pliki.length}. Resztę dodasz w szczegółach.`, 6000); await wczytaj(); } catch (x) { toast(x.message); b.disabled = false; b.textContent = 'Zapisz ogłoszenie'; } };
}
function arkuszPoprawek(o) {
  const d = o.d, k = d.koszty; const s = (f) => { const l = k.skladniki.filter((x) => !x.opcja && f(x.k)); return l.length ? l.reduce((a, x) => a + x.kwota, 0) : null; };
  const zk = d.zakup, pola = zk ? [['najem', 'Cena (zł)', k.razem], ['adm', 'Czynsz do wspólnoty (zł)', zk.czynsz], ['metraz', 'Metraż (m²)', d.metraz], o.typ === 'dom' ? ['dzialka', 'Działka (m²)', zk.dzialka] : ['pietro', 'Piętro (parter to 0)', typeof d.pietro === 'number' ? d.pietro : null], ['pokoje', 'Pokoje', d.pokoje], ['telefon', 'Telefon', d.telefon], ['ulica', 'Ulica i numer', d.ulica, 1], ['dzielnica', 'Dzielnica', d.dzielnica, 1]] : [['najem', 'Najem (zł)', s((x) => x === 'najem')], ['adm', 'Czynsz administracyjny (zł)', s((x) => grupa(x) === 'adm')], ['media', 'Media razem (zł)', s((x) => grupa(x) === 'media')], ['kaucja', 'Kaucja (zł)', k.kaucja?.kwota], ['prowizja', 'Prowizja (zł)', k.prowizja?.kwota], ['metraz', 'Metraż (m²)', d.metraz], ['pokoje', 'Pokoje', d.pokoje], ['pietro', 'Piętro (parter to 0)', typeof d.pietro === 'number' ? d.pietro : null], ['ulica', 'Ulica i numer', d.ulica, 1], ['dzielnica', 'Dzielnica', d.dzielnica], ['telefon', 'Telefon', d.telefon]];
  const na = (v) => v == null ? '' : String(v).replace('.', /^\d+\.\d+$/.test(String(v)) ? ',' : '.');
  const stany = zk ? `<label class="szer">Stan<select name="stan"><option value="">nie podano</option><option value="gotowe" ${zk.stan === 'gotowe' ? 'selected' : ''}>gotowe do zamieszkania</option><option value="deweloperski" ${zk.stan === 'deweloperski' ? 'selected' : ''}>stan deweloperski</option></select></label>` : '';
  const dzialy = ['facebook', 'wlasne'].includes(o.portal.id) ? `<label class="szer">Rodzaj ogłoszenia<select name="dzial"><option value="najem" ${zk ? '' : 'selected'}>na wynajem</option><option value="zakup" ${zk ? 'selected' : ''}>na sprzedaż</option></select></label>` : '';
  arkusz(`<h2>Popraw dane</h2><form class="formularz">${dzialy}${stany}${pola.map(([n, e, v, sz]) => `<label class="${sz ? 'szer' : ''}">${e}<input name="${n}" value="${esc(na(v))}" ${sz || n === 'dzielnica' ? '' : `inputmode="${n === 'telefon' ? 'tel' : 'decimal'}"`} autocomplete="off"></label>`).join('')}<button class="glowny szer">Zapisz</button></form>`);
  $('form', el.ark).onsubmit = async (e) => { e.preventDefault(); const nd = e.target.elements.dzial?.value; if (nd && nd !== (zk ? 'zakup' : 'najem')) { try { await wyslij('/ogloszenia/' + o.id, { method: 'POST', body: { dzial: nd } }); } catch (x) { return toast(x.message); } el.ark.close(); zamknijSzczegoly(); await wczytaj(); return sprawdzDzial([o.id]); }
    const r = {}; for (const [n, , v] of pola) { const x = e.target.elements[n].value.trim(); if (x !== na(v)) r[n] = x || null; } if (zk) { const x = e.target.elements.stan.value; if (x !== (zk.stan || '')) r.stan = x || null; } if (Object.keys(r).length) try { await wyslij('/ogloszenia/' + o.id, { method: 'POST', body: { reczne: r } }); } catch (x) { return toast(x.message); } el.ark.close(); wczytaj(); };
}
function arkuszWklej() {
  arkusz('<h2>Wklej link do ogłoszenia</h2><p>Może być kilka linków naraz albo skopiowany tekst posta z Facebooka.</p><form><textarea required aria-label="Linki do ogłoszeń" placeholder="https://"></textarea><button class="glowny" style="margin-top:14px">Dodaj</button></form>');
  const t = $('textarea', el.ark); t.focus(); $('form', el.ark).onsubmit = async (e) => { e.preventDefault(); await dodaj(t.value); };
}
$('#btn-ust').onclick = async () => {
  arkusz(`<h2>Ustawienia</h2><p id="stan-serwera"></p><button class="drugi" id="odlacz">Odłącz to urządzenie</button>`);
  $('#odlacz').onclick = async () => { try { await api('/wyloguj', { method: 'POST' }); } catch { /* */ } wyloguj(); };
  try { const j = await api('/ja'); $('#stan-serwera').textContent = `To urządzenie: ${j.nazwa}. Wersja ${WERSJA}.`; } catch (e) { const s = $('#stan-serwera'); if (s) s.textContent = e.message; }
};

// ---------- dodawanie ----------
const maLink = (t) => /https?:\/\/\S+\.\S+|(otodom|olx|gratka|morizon|facebook|domiporta|adresowo)\.(pl|com)\/\S+/i.test(t || '');
// sam tekst posta (bez linku) też wystarczy
const maTresc = (t) => (t || '').length > 60 && /\d{3}/.test(t) && /zł|pln|czynsz|kaucj|najem|najm|wynaj|sprzeda|odstęp|pok[oó]|m2|m²|rent/i.test(t);
let dodaje = false;
async function dodaj(t) {
  if (dodaje) return false; dodaje = true;
  try {
    const j = await wyslij('/ogloszenia', { method: 'POST', body: { tekst: t, dzial } }); if (zakladka !== 'wszystkie') zakladka = 'wszystkie'; if (widok === 'mapa') przelacz('lista');
    const n = j.nowe.length, b = j.byly.length; await wczytaj(); scrollTo({ top: 0, behavior: 'smooth' }); if (el.ark.open) el.ark.close();
    if (!n && b) { const o = znajdz(j.byly[0]); toast(b === 1 ? o?.odpada ? 'To już było, jest w zakładce Odpadły.' : 'To ogłoszenie już tu jest.' : 'Wszystkie te ogłoszenia już tu są.'); if (b === 1 && o?.d) setTimeout(() => otworz(o.id), 500); }
    else if (n > 1 || b) toast(`Dodaję ${n} ${odm(n, 'ogłoszenie', 'ogłoszenia', 'ogłoszeń')}${b ? `, ${b} już tu ${odm(b, 'było', 'były', 'było')}` : ''}.`);
    if (n === 1 && !b) czekajNaTresc(j.nowe[0]); if (n || b) sprawdzDzial([...j.nowe, ...j.byly]); return true;
  } catch (e) { toast(e.message); return false; } finally { dodaje = false; }
}
// po przeczytaniu wiadomo, czy to najem, czy zakup; gdy trafiło do drugiego działu, przechodzimy tam
async function sprawdzDzial(ids) {
  if (staryserwer) return; let czas = 0; const zostalo = new Set(ids), tam = [];
  while (zostalo.size && czas < 90) { for (const id of [...zostalo]) { const o = znajdz(id); if (o && !o.d && o.stan === 'czyta') continue; if (o?.d || (o && o.stan !== 'czyta')) { zostalo.delete(id); if (o.d && o.dzial && o.dzial !== dzial) tam.push(id); continue; } try { const x = await api('/ogloszenia/' + id); if (x.stan === 'czyta') continue; if (x.d && x.dzial !== dzial) tam.push(id); } catch { /* usunięte */ } zostalo.delete(id); } if (zostalo.size) { await new Promise((r) => setTimeout(r, 900)); czas++; } }
  if (!tam.length) return; const cel = dzial === 'zakup' ? 'najem' : 'zakup', gdzie = cel === 'zakup' ? 'Zakup' : 'Najem'; if (tam.length === ids.length) { przelaczDzial(cel); zakladka = 'wszystkie'; rysuj(); toast(ids.length === 1 ? `To ogłoszenie jest w dziale ${gdzie}.` : `Te ogłoszenia są w dziale ${gdzie}.`, 4500); } else toast(`W dziale ${gdzie} ${odm(tam.length, 'jest', 'są', 'jest')} ${tam.length} z tych ogłoszeń.`, 5000);
}
// jeden link z Facebooka: od razu otwórz miejsce na treść
async function czekajNaTresc(id) { for (let i = 0; i < 20; i++) { const o = znajdz(id); if (!o || o.d || o.stan === 'blad') return; if (o.stan === 'tresc') { if (o.portal.id === 'facebook' && !document.querySelector('dialog[open]')) arkuszZrzutow(o); return; } await new Promise((r) => setTimeout(r, 700)); } }
$('#btn-wklej').onclick = async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { /* bez zgody */ } if (maLink(t) || maTresc(t)) return dodaj(t); if (t) toast('W schowku nie ma linku do ogłoszenia.'); arkuszWklej(); };
$('#wklej-gora').onsubmit = async (e) => { e.preventDefault(); const p = $('#pole-gora'); if (p.value.trim() && await dodaj(p.value)) p.value = ''; };
document.addEventListener('paste', (e) => { if (!token || /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.id !== 'pole-gora') return; const t = e.clipboardData?.getData('text'); if (maLink(t) || maTresc(t)) { e.preventDefault(); $('#pole-gora').value = ''; dodaj(t); } });

// ---------- mapa ----------
let mapa, warstwa, dopasowane = '';
function wczytajLeaflet() { return wczytajLeaflet.p ??= new Promise((ok, zle) => { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'js/leaflet/leaflet.css'; document.head.append(c); const s = document.createElement('script'); s.src = 'js/leaflet/leaflet.js'; s.onload = ok; s.onerror = () => { wczytajLeaflet.p = null; zle(new Error('Mapa się nie wczytała. Sprawdź internet.')); }; document.head.append(s); }); }
async function rysujMape() {
  try { await wczytajLeaflet(); } catch (e) { return toast(e.message); } if (widok !== 'mapa') return; const L = window.L;
  if (!mapa) { mapa = L.map('mapa', { zoomControl: matchMedia('(min-width:900px)').matches, attributionControl: true }).setView([50.0617, 19.9373], 12); mapa.attributionControl.setPrefix(false); mapa.attributionControl.setPosition('topright'); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(mapa); L.marker([50.06168, 19.93733], { interactive: false, icon: L.divIcon({ className: '', html: '<span class="rynek">Rynek</span>', iconSize: [0, 0] }) }).addTo(mapa); warstwa = L.layerGroup().addTo(mapa); mapa.on('click', () => { wybranyPin = null; rysujMape(); }); }
  mapa.invalidateSize(); const l = widoczne().filter((o) => o.d?.lat); const odcisk = JSON.stringify([dzial, zakladka, wybranyPin, wczytane, l.map((o) => [o.id, o.d.lat, o.d.koszty.razem, o.ulubione, o.zdjecia[0], o.d.metraz])]); if (mapa._odcisk === odcisk) return; mapa._odcisk = odcisk; warstwa.clearLayers();
  for (const o of l) L.marker([o.d.lat, o.d.lon], { zIndexOffset: o.id === wybranyPin ? 1000 : o.ulubione ? 500 : 0, title: miejsce(o.d), icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="pin ${o.ulubione ? 'ulub' : ''} ${o.id === wybranyPin ? 'wybrany' : ''}" style="margin-top:-6px">${o.d.koszty.razem ? dzial === 'zakup' ? `${licz(o.d.koszty.razem / 1000)} tys.` : licz(o.d.koszty.razem) : '?'}</span>` }) }).on('click', (e) => { L.DomEvent.stopPropagation(e); wybranyPin = o.id; rysujMape(); }).addTo(warstwa);
  const kl = dzial + zakladka + l.map((o) => o.id).join(); if (kl !== dopasowane && l.length) { dopasowane = kl; mapa.fitBounds(L.latLngBounds(l.map((o) => [o.d.lat, o.d.lon])).pad(.18), { maxZoom: 14, animate: false }); }
  const o = l.find((x) => x.id === wybranyPin); el.mapaK.innerHTML = o ? `<button class="mini" data-id="${o.id}">${o.zdjecia[0] ? `<img src="${esc(API + o.zdjecia[0])}" alt="">` : ''}<div><strong>${o.d.koszty.razem ? (o.d.koszty.okolo ? 'ok. ' : '') + zl(o.d.koszty.razem) : 'Bez ceny'}</strong><p>${esc(miejsce(o.d))}</p><p>${esc([o.d.metraz && `${licz(o.d.metraz, 1)} m²`, pokoje(o.d.pokoje), o.portal.nazwa].filter(Boolean).join(', '))}</p></div></button>` : !l.length && wczytane ? '<p class="wstazka info">Żadna oferta w tej zakładce nie ma jeszcze położenia.</p>' : '';
}
el.mapaK.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) otworz(b.dataset.id); };
function przelacz(w) { widok = w; const b = $('#btn-widok'); b.setAttribute('aria-label', w === 'mapa' ? 'Pokaż listę' : 'Pokaż mapę'); $('use', b).setAttribute('href', w === 'mapa' ? '#i-lista' : '#i-mapa'); scrollTo(0, 0); rysuj(); }
$('#btn-widok').onclick = () => przelacz(widok === 'mapa' ? 'lista' : 'mapa');
$('.zakladki').onclick = (e) => { const b = e.target.closest('[data-z]'); if (b) { ruszana = true; zakladka = b.dataset.z; if (zakladka === 'znalezione') wczytajSzukam(); wybranyPin = null; pierwsze = true; scrollTo(0, 0); rysuj(); } };
$('#kolejnosc').onchange = (e) => { const v = e.target.value; if (dzial === 'zakup') { kolejnosc = kolejnoscZ = v; pam.set('kolejnosc.zakup', v); } else if (zakladka === 'znalezione') { kolejnoscZ = v; pam.set('kolejnoscZ', v); } else { kolejnosc = v; pam.set('kolejnosc', v); } pierwsze = true; rysuj(); };

// ---------- czego szukamy ----------
let szukam = null; try { szukam = JSON.parse(pam.get('szukam') || 'null'); } catch { /* */ }
async function wczytajSzukam() { try { szukam = await api('/szukam'); pam.set('szukam', JSON.stringify(szukam)); rysuj(); } catch { /* starszy serwer albo brak sieci */ } return szukam; }
const kategorie = () => dzial === 'zakup' ? ['zm', 'zd'] : ['nm', 'nd'];
const krotkaKwota = (n) => n >= 1e6 && n % 1e5 === 0 ? `${licz(n / 1e6, 1)}${NB}mln${NB}zł` : zl(n);
function opisKryteriow() {
  const k = szukam.kat; if (!k) return szukam.wl ? `Szukam: do ${zl(szukam.maks)}, od ${licz(szukam.metraz)}${NB}m²` : 'Szukanie wyłączone'; const [m, d] = kategorie().map((x) => k[x]); const l = [];
  if (typF !== 'dom') l.push(m.wl ? `mieszkania do ${krotkaKwota(m.maks)}, od ${licz(m.metraz)}${NB}m²` : 'mieszkania wyłączone'); if (typF !== 'mieszkanie') l.push(d.wl ? `domy do ${krotkaKwota(d.maks)}, do ${licz(d.km)}${NB}km od Krakowa` : 'domy wyłączone'); const t = l.join('; '); return t[0].toUpperCase() + t.slice(1);
}
$('#kryteria').onclick = async () => {
  await wczytajSzukam(); const u = szukam; if (!u) return toast('Nie ma połączenia z serwerem.'); const zakup = dzial === 'zakup'; const p = (zakup ? u.portaleZakup : u.portale) || []; const zle = p.filter((x) => x.blad), ost = Math.max(0, ...p.map((x) => x.ostatnio || 0)); const kat = u.kat || { nm: u }, ks = kategorie().filter((x) => kat[x]), czeka = ks.reduce((a, x) => a + (kat[x].czeka || 0), 0); if (!ks.length) return toast('Najpierw zaktualizuj serwer.');
  const pole = (k, n, e, v, t = 'numeric', ph = '') => `<label>${e}<input name="${k}.${n}" inputmode="${t}" value="${v == null ? '' : t === 'decimal' ? String(v).replace('.', ',') : n === 'pokoje' ? v : licz(v)}" placeholder="${ph}" autocomplete="off"></label>`;
  arkusz(`<h2>Czego szukamy</h2><form class="formularz">${ks.map((k) => { const x = kat[k], dom = k[1] === 'd'; return `<label class="szer przelacznik"><input type="checkbox" role="switch" name="${k}.wl" ${x.wl ? 'checked' : ''}><span>${dom ? 'Domy' : 'Mieszkania'} ${zakup ? 'do kupienia' : 'na wynajem'}</span></label>${k === 'nm' ? pole(k, 'budzet', 'Budżet ze wszystkim (zł)', x.budzet) + pole(k, 'maks', 'Pokazuj do (zł)', x.maks) : pole(k, 'maks', zakup ? 'Cena do (zł)' : 'Ze wszystkim do (zł)', x.maks)}${dom ? pole(k, 'km', 'Do ilu km od Krakowa', x.km) : ''}${pole(k, 'metraz', 'Metraż od (m²)', x.metraz, 'decimal')}${pole(k, 'pokoje', 'Pokoje od', x.pokoje, 'numeric', 'dowolnie')}`; }).join('')}<button class="glowny szer">Zapisz</button></form>
    <p class="stan-szukania">${czeka ? `Do przeczytania zostało ${licz(czeka)} ${odm(czeka, 'ogłoszenie', 'ogłoszenia', 'ogłoszeń')}. ` : ''}${ost ? `Ostatnio sprawdzane ${kiedy(ost)}.` : 'Pierwsze przeglądanie portali właśnie trwa.'}${zle.length ? ` Teraz nie odpowiada: ${esc(polacz(zle.map((x) => x.nazwa)))}. Spróbuję później.` : ''}${zakup ? ' Oferty do remontu pomijam.' : u.whatsapp ? '' : ' Powiadomienia na WhatsApp są wyłączone.'}</p>`);
  $('form', el.ark).onsubmit = async (e) => {
    e.preventDefault(); const f = e.target.elements;
    try { for (const k of ks) { const b = { kat: k, wl: f[k + '.wl'].checked }; for (const n of ['budzet', 'maks', 'metraz', 'km', 'pokoje']) if (f[`${k}.${n}`]) b[n] = f[`${k}.${n}`].value.trim() || null; const st = kat[k], ta = (n) => String(b[n] ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.') === String(st[n] ?? ''); if (b.wl === st.wl && ['budzet', 'maks', 'metraz', 'km', 'pokoje'].every((n) => !(n in b) || ta(n))) continue; szukam = await wyslij('/szukam', { method: 'POST', body: b }); }
      pam.set('szukam', JSON.stringify(szukam)); el.ark.close(); toast('Zapisane.'); wczytaj(); rysuj(); } catch (x) { toast(x.message); }
  };
};
for (const b of document.querySelectorAll('[data-dzial]')) b.onclick = () => { const w = b.closest('#wybor'); if (w) { w.hidden = true; pam.set('dzial', b.dataset.dzial); if (b.dataset.dzial !== dzial) przelaczDzial(b.dataset.dzial); start(); } else przelaczDzial(b.dataset.dzial); };
$('#typ').onchange = (e) => { typF = e.target.value; pam.set('typ.' + dzial, typF); pierwsze = true; ktoraLista = ''; scrollTo(0, 0); rysuj(); };
$('#stan').onchange = (e) => { stanF = e.target.value; pam.set('stan', stanF); pierwsze = true; ktoraLista = ''; scrollTo(0, 0); rysuj(); };
el.pusto.onclick = (e) => { if (e.target.closest('[data-a=bez-filtrow]')) { typF = stanF = ''; pam.set('typ.' + dzial, ''); pam.set('stan', ''); rysuj(); } };
setInterval(() => { if (token && !document.hidden && zakladka === 'znalezione') wczytajSzukam(); }, 60000);

// ---------- logowanie i start ----------
function nazwaUrz() { return /iPhone/.test(UA) ? 'iPhone' : IOS ? 'iPad' : /Android/.test(UA) ? (/Mobile/.test(UA) ? 'telefon z Androidem' : 'tablet z Androidem') : /Windows/.test(UA) ? 'komputer z Windows' : /Mac/.test(UA) ? 'Mac' : 'urządzenie'; }
$('#form-logowanie').onsubmit = async (e) => { e.preventDefault(); const b = $('#btn-polacz'), p = $('#pole-haslo'), z = $('#blad-logowania'); b.disabled = true; z.textContent = ''; try { token = (await api('/polacz', { method: 'POST', body: { haslo: p.value, nazwa: nazwaUrz() } })).token; pam.set('token', token); p.value = ''; start(); } catch (x) { z.textContent = x.message; } finally { b.disabled = false; } };
function wyloguj() { token = null; dane = []; swieze = null; calosc = true; wczytane = false; for (const k in inny) delete inny[k]; pam.del('token'); pam.del('dane'); pam.del('dane.zakup'); el.ark.close(); zamknijSzczegoly(); el.lista.innerHTML = ''; start(); }
function start() {
  const wybierz = token && !pam.get('dzial'); el.log.hidden = !!token; el.wybor.hidden = !wybierz; el.app.hidden = !token || !!wybierz; if (!token || wybierz) return; rysuj(); wczytajSzukam(); if (lekko) setTimeout(() => toast('Aplikacja ostatnio się zamykała, więc lista jest teraz bez zdjęć. Są w szczegółach.', 7000), 1500);
  const q = new URLSearchParams(location.search), t = [q.get('url'), q.get('text'), q.get('title')].filter(Boolean).join(' '); if (location.search) history.replaceState(null, '', location.pathname);
  wczytaj().then(() => { if (maLink(t)) dodaj(t); });
}
start();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
