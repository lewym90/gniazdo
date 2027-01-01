// Gniazdo — ogłoszenia sprzedaży: cena, stan, rynek, działka, dopłaty. Oraz odległość od granic Krakowa.
import { naTekst, liczba, poPolsku, pozycje } from './koszty.mjs';

// ---------- granice Krakowa (OpenStreetMap, uproszczone) ----------
const KRK = [[50.012,19.792],[49.995,19.796],[49.995,19.849],[49.985,19.849],[49.985,19.862],[49.976,19.861],[49.972,19.871],[49.971,19.879],[49.98,19.887],[49.982,19.91],[49.981,19.927],[49.968,19.956],[49.969,19.963],[49.978,19.964],[49.981,19.978],[49.981,19.983],[49.973,19.981],[49.975,20.008],[49.986,20.019],[50.001,20.004],[49.999,20.047],[50.004,20.048],[50.008,20.066],[50.018,20.07],[50.024,20.065],[50.045,20.088],[50.037,20.096],[50.046,20.139],[50.045,20.209],[50.053,20.217],[50.07,20.193],[50.075,20.199],[50.086,20.185],[50.088,20.193],[50.108,20.196],[50.116,20.209],[50.122,20.159],[50.107,20.138],[50.108,20.121],[50.116,20.12],[50.119,20.096],[50.108,20.078],[50.114,20.07],[50.109,20.047],[50.113,20.04],[50.104,20.024],[50.108,19.958],[50.119,19.941],[50.114,19.925],[50.105,19.931],[50.1,19.919],[50.121,19.906],[50.126,19.893],[50.106,19.862],[50.099,19.867],[50.093,19.862],[50.092,19.843],[50.078,19.808],[50.069,19.802],[50.062,19.805],[50.058,19.822],[50.041,19.811],[50.026,19.829],[50.02,19.819],[50.026,19.806],[50.012,19.792]];
// ile kilometrów od granicy miasta; 0 = w Krakowie
export function odKrakowa(lat, lon) {
  if (!lat || !lon) return null; const P = KRK.map(([a, b]) => [(b - lon) * 71.4, (a - lat) * 111.2]); let w = false, min = Infinity;
  for (let i = 0; i < P.length - 1; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[i + 1]; if ((y1 > 0) !== (y2 > 0) && 0 < (x2 - x1) * -y1 / (y2 - y1) + x1) w = !w;
    const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1))); min = Math.min(min, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return w ? 0 : Math.round(min * 10) / 10;
}

// ---------- stan: gotowe / deweloperski / remont / null (ogłoszenie milczy) ----------
export function stanZ(pole, opis, { rynek, rok } = {}) {
  const p = String(pole || '').toLowerCase(), o = String(opis || '');
  const dewOpis = /(stan\p{L}*|standard\p{L}*) (deweloper|surow)|do (własnego )?wykończenia|do własnej aranżacji|bez wykończenia|stan surowy/iu, klucz = /pod klucz|gotow\p{L}* do (zamieszkania|wprowadz|odbioru kluczy i)|w pełni (wykończon|umeblowan|wyposażon)|wykończon\p{L}* (i|oraz) (umeblowan|wyposażon)|po (generalnym |kapitalnym |gruntownym |świeżym )?remoncie|świeżo (wykończon|wyremontowan)|(zostanie|sprzedawan\p{L}*|oferowan\p{L}*) (\p{L}+ )?umeblowan/iu;
  const rem = /do (kapitalnego |generalnego |całkowitego |gruntownego |częściowego )?remontu|wymaga (kapitalnego |generalnego |gruntownego )?remontu/iu, bezRem = /nie wymaga|bez (konieczności|potrzeby)|po remon/i;
  if (/surow|unfinished/.test(p)) return { stan: 'deweloperski', stanOpis: 'stan surowy' };
  if (/renovation|remont/.test(p) && !/po remoncie/.test(p)) return { stan: 'remont', stanOpis: 'do remontu' };
  if (/odśwież/.test(p)) return { stan: 'gotowe', stanOpis: 'do odświeżenia' };
  if (/completion|wykończenia|deweloper|w budowie/.test(p)) return { stan: 'deweloperski', stanOpis: /stan\p{L}* surow/iu.test(o) && !/stan\p{L}* deweloper/iu.test(o) ? 'stan surowy' : 'stan deweloperski' };
  if (/ready|dobry|zamieszkania|po remoncie|wykończon|nowy|idealn|wysoki/.test(p)) { const z = o.split(/[\n.!?]/).find((x) => dewOpis.test(x) && !/(od|ze) stanu|nie (jest )?w stanie|budyn|części wspóln|pierwotnie|był/i.test(x)); return z && !klucz.test(o) ? { stan: 'deweloperski', stanOpis: 'stan deweloperski', stanCytat: z.trim() } : { stan: 'gotowe', stanOpis: 'gotowe do zamieszkania' }; }
  const zd = o.split(/[\n.!?|]/).map((x) => x.trim()); const r = zd.find((x) => rem.test(x) && !bezRem.test(x)); if (r) return { stan: 'remont', stanOpis: 'do remontu', stanCytat: r };
  const k = zd.find((x) => klucz.test(x) && !/możliwoś|opcj|dodatkow|pakiet|dopłat|na życzenie|klatk|budyn|blok|kamienic|elewacj|wykończeni\p{L}* pod klucz od|pod klucz (od )?\d|aneks|cena/iu.test(x)), d = zd.find((x) => dewOpis.test(x) && !/(od|ze) stanu/i.test(x)); if (d && !k) return { stan: 'deweloperski', stanOpis: /surow/i.test(d) && !/deweloper/i.test(d) ? 'stan surowy' : 'stan deweloperski', stanCytat: d };
  if (k) return { stan: 'gotowe', stanOpis: 'gotowe do zamieszkania', stanCytat: k };
  if (Number(rok) > new Date().getFullYear() && rynek !== 'wtórny') return { stan: 'deweloperski', stanOpis: 'w budowie' };
  if (rynek === 'pierwotny') return { stan: 'deweloperski', stanOpis: 'pewnie deweloperski' }; // nowe, a ogłoszenie nie mówi o wykończeniu
  return { stan: null, stanOpis: null };
}

// ---------- cena z samej treści (wklejony post) ----------
const CENA = /(?<!\p{L})c?en[aęy](?!\p{L})/iu; // „ENA”, gdy pierwszą literę zasłania przycisk na ekranie
const ceny = (t) => { const w = []; for (const m of t.matchAll(/(?<![\d.,])(\d{1,2})(?:[.,](\d{1,3}))? ?(?:mln|milion\p{L}*)/giu)) w.push([Number(`${m[1]}.${m[2] || 0}`) * 1e6, m.index]); for (const m of t.matchAll(/(?<![\d.,])(\d{2,3}(?:[ .]?\d{3})|\d{1,2}[ .]?\d{3}[ .]?\d{3})(?:,\d\d)? ?zł(?! ?\/ ?m)/giu)) { const n = liczba(m[1]); if (n >= 50000 && n <= 3e7) w.push([n, m.index]); } for (const m of t.matchAll(/(?<![\d.,])(\d{2,3}) ?tys(?!\p{L}* ?(m2|m²|os|km))/giu)) w.push([Number(m[1]) * 1000, m.index]); return w; };
// cena przy słowie „cena” liczy się też bez „zł”, bo zrzut bywa odczytany niedokładnie
const cenyPrzyCenie = (x) => { const w = ceny(x); if (!w.length && CENA.test(x)) for (const m of x.matchAll(/(?<![\d.,])(\d{2,3}[ .]\d{3}|\d[ .]\d{3}[ .]\d{3}|\d{6,7})(?!\d)(?! ?(?:zł|z[lt])? ?\/ ?m)/giu)) { const n = liczba(m[1].replace(/\./g, '')); if (n >= 80000 && n <= 3e7) w.push([n, m.index]); } return w; };
function cenaZTresci(t) { const l = t.split('\n'); for (const r of [CENA, /kwot/i, /./]) for (const x of l) if (r.test(x) && !/miejsce postoj|garaż|komórk|działk[ai] obok|kaucj/i.test(x)) { const c = cenyPrzyCenie(x).filter(([n]) => n >= 80000); if (c.length) return c[0][0]; } return null; }
// Sprzedaż czy najem? Rozstrzyga cena: setki tysięcy to sprzedaż, nawet gdy nigdzie nie pada słowo „sprzedam”.
// Dopiero gdy z treści nic nie wynika, liczy się dział, w którym ogłoszenie dodano (podpowiedz).
export function wygladaNaSprzedaz(t, podpowiedz) {
  t = poPolsku(naTekst(t)); const slowo = /(?<!\p{L})(sprzedam|sprzedaję|do sprzedania|na sprzedaż|na własność)|rynek (wtórny|pierwotny)/iu.test(t), najem = /do wynaj|do najęcia|(?<!pod |na )wynajem (mieszkani|dom)|wynajm(ę|uj|ie)|czynsz najmu|odstępne|kaucj/i.test(t), miekko = /(?<!(idealn\p{L}*|świetn\p{L}*|doskonał\p{L}*|również|także|też) (pod |na ))(?<!pod )wynajem/iu.test(t);
  if (t.split('\n').some((x) => CENA.test(x) && !/kaucj/i.test(x) && cenyPrzyCenie(x).some(([n]) => n >= 80000))) return true;
  const duza = cenaZTresci(t); if (duza) return slowo || !najem; if (najem) return false; if (slowo) return true; if (miekko) return false;
  const mies = t.split('\n').some((x) => [...x.matchAll(/(?<![\d.,])(\d{1,2}[ .]?\d{3}) ?zł(?! ?\/ ?m(?:2|²|kw))/giu)].some((m) => { const n = liczba(m[1]); return n >= 1000 && n <= 25000 && !/(czynsz|opłat|media|administrac|parking|garaż|postoj)[^\d\n]{0,30}$/i.test(x.slice(0, m.index)); }));
  return !mies && podpowiedz === 'zakup';
}

// ---------- jeden zapis ogłoszenia sprzedaży ----------
export function zakupZ(b, opis, f) {
  const t = poPolsku(opis), cena = (b.waluta && b.waluta !== 'PLN' ? null : b.najem) || (b.zTresci ? cenaZTresci(t) : null), metraz = b.metraz || f.metraz || null, z = b.zk || {};
  const rynek = /pierwotn|primary/i.test(z.rynek || '') ? 'pierwotny' : /wtórn|secondary/i.test(z.rynek || '') ? 'wtórny' : /rynek pierwotny|od dewelopera|od inwestora/i.test(t) ? 'pierwotny' : /rynek wtórny/i.test(t) ? 'wtórny' : null; const rok = Number(b.par?.['Rok budowy']) || null;
  const s = !z.stan && /(?<!nie ?)wykończon(e|y|a)(?!\p{L})/iu.test(b.tytul || '') && !/możliw|opcj|części/i.test(b.tytul) ? { stan: 'gotowe', stanOpis: 'gotowe do zamieszkania', stanCytat: b.tytul.trim().slice(0, 160) } : stanZ(z.stan, `${b.tytul || ''}\n${t}`, { rynek, rok }); const umeblowane = z.meble === true || (z.meble !== false && /umeblowan/i.test(t) && !/nieumeblowan|bez mebli/i.test(t) && s.stan !== 'deweloperski'); if (umeblowane && !s.stan) Object.assign(s, { stan: 'gotowe', stanOpis: 'gotowe do zamieszkania' });
  // miejsce postojowe i komórka bywają osobno płatne, często obowiązkowo
  const doplaty = []; const p = pozycje(opis).poz; for (const [k, n] of [['parking', 'Miejsce postojowe'], ['komorka', 'Komórka lokatorska']]) { const x = p.filter((q) => q.k === k && q.kwota >= 3000 && q.kwota <= 250000).sort((a, c) => a.kwota - c.kwota)[0]; if (x) doplaty.push({ k, nazwa: n, kwota: x.kwota, obowiazkowe: /obowiązkow|obligator|koniecz/i.test(x.linia) && !/nieobowiązk|nie obowiązk|nie jest obow/i.test(x.linia), cytat: x.cytat }); }
  // inna cena w opisie niż w polu portalu
  let inna = null; if (cena) { const c = ceny(poPolsku(b.tytul || '')).map(([n]) => n).filter((n) => Math.abs(n - cena) / cena < .3); if (c.length && !c.some((n) => Math.abs(n - cena) / cena < .005)) inna = c[0]; } if (cena && !inna) for (const l of t.split('\n')) if (CENA.test(l) && !/miejsc|garaż|komórk|poprzedni|przed obniż|była|stara|z \d|promoc/i.test(l)) { const c = ceny(l).map(([n]) => n).filter((n) => Math.abs(n - cena) / cena < .3); if (c.length && !c.some((n) => Math.abs(n - cena) / cena < .005)) { inna = c[0]; break; } if (c.length) break; }
  const czynsz = b.adm && b.adm >= 20 && b.adm < 5000 ? b.adm : p.find((q) => ['adm', 'admMedia', 'czynsz'].includes(q.k) && q.kwota >= 50 && q.kwota < 5000)?.kwota || null;
  const dz = z.dzialka || (() => { const m = /dzia[łl](?:k|c|ek)\p{L}*[^\n.]{0,40}?(\d{1,2}(?:[.,]\d{1,2})?|\d{2,5}) ?(ar(?:ów|y|a)?\b|m2|m²)/iu.exec(t); if (!m) return null; const n = Number(m[1].replace(',', '.')); return /^a/i.test(m[2]) ? Math.round(n * 100) : n; })();
  // prowizja: procent albo wyraźne „bez prowizji”
  const pz = t.split(/\n|(?<=[.!?;]) /).filter((x) => /prowizj/i.test(x)); let prowizja = null;
  for (const x of pz) { if (/(bez|brak|0 ?%|zero) (\p{L}+ )?prowizj|prowizj\p{L}*:? ?(0 ?%|brak|zero|0 zł)|nie (płaci|pobiera|ponosi)\p{L}*[^.]{0,30}prowizj/iu.test(x)) { prowizja = { zero: true, cytat: x.trim().slice(0, 160) }; break; } const m = /prowizj\p{L}*[^\n]{0,60}?(?<!\d)([1-4](?:[.,]\d{1,2})?) ?%/iu.exec(x); if (m) { prowizja = { procent: Number(m[1].replace(',', '.')), vat: /vat/i.test(x), cytat: x.trim().slice(0, 160) }; break; } }
  // rzeczy, które łatwo przeoczyć: remont jeszcze trwa, a zdjęcia to projekt
  const uwagi = []; const kr = /(?:koniec|zakończeni\p{L}*) (?:remontu|prac|wykończeni\p{L}*)[^\n\d.]{0,25}?((?:(?:stycz|lut|mar|kwie|maj|czerw|lip|sierp|wrze|paźdz|listop|grud)\p{L}* |[I1V]{1,4} kwarta\p{L}* |\d{1,2}[./])20\d\d)/iu.exec(t.replace(/\n/g, ' ')); if (kr) uwagi.push(`Remont jeszcze trwa, koniec: ${kr[1]}`);
  if (/(zdjęci|fotografi|ilustracj)\p{L}*[^.\n]{0,40}wizualizacj|wizualizacj\p{L}*[^.\n]{0,20}(zdjęci|poglądow)/iu.test(t)) uwagi.push('Zdjęcia to wizualizacja');
  return { cena, metraz, uwagi, zakup: { cenaM: cena && metraz ? Math.round(cena / metraz) : null, ...s, umeblowane, rynek, prowizja, dzialka: b.typ === 'dom' && dz >= 20 ? Math.round(dz) : null, rodzaj: z.rodzaj || null, czynsz, doplaty, inwestycja: z.inwestycja || null, firma: z.firma || null, odbior: z.odbior || null, udzialy: /udzia[łl]\p{L}* w|(sprzedam|sprzedaż) udzia[łl]/iu.test(b.tytul || '') || undefined } , inna };
}
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\b(sp|z|o|oo|s\.?a|sk|spolka|deweloper|developer|nieruchomosci|group|grupa)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
// ta sama inwestycja dewelopera: ta sama firma i ulica (albo nazwa osiedla)
export function kluczInwestycji(d) {
  const z = d.zakup; if (!z || z.rynek !== 'pierwotny') return null; const gdzie = norm((d.ulica || '').replace(/^(ul|al|os|pl)\. /, '').replace(/ \d+\p{L}?(\/\d+)?$/u, '')) || norm(z.inwestycja); const kto = norm(z.firma || d.kontakt); if (!gdzie || !kto) return null; return `${d.typ}|${gdzie}|${kto}`;
}
