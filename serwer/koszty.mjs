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

// ---------- jeden zapis kwot i słów ----------
// „2,650 PLN”, „2.650,00 zł”, „2,650.00 zł”, „PLN 2650”, „zł 2 650”, „2'650 zł”, „2,6 tys.”, „2.5k” → „2650 zł”
const WAL = '(?:zł(?:ot\\p{L}*)?|zl(?:ot\\p{L}*)?|pln|зл(?:от\\p{L}*)?|zlotys?|z\\u0142oty(?:ch)?)';
const reW = (w, f = 'giu') => new RegExp(w, f);
const PO_WAL = reW(`${WAL}(?!\\p{L})`), PRZED_WAL = reW(`(?<!\\p{L})(${WAL})\\.? ?(\\d[\\d .,']*\\d)(?! ?${WAL}(?!\\p{L}))(?![\\d%])`), KWOTA_WAL = reW(`(?<![\\d.,])(\\d{1,3}(?:[ .,'’]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?(?=\\s?(?:,-|\\.-)?\\s?${WAL}(?!\\p{L}))`);
const TYS_BEZ = /(?<![\d.,])([1-9]\d?)[,'’]((?:\d)\d{2})(?![\d]|[.,]\d)(?!\s*(?:m\b|m2|m²|km|mkw|kw|%))/g;
export function ujednolic(t) {
  t = String(t ?? '').replace(/(\d)[\u00a0\u202f\u2009](?=\d)/g, '$1 ').replace(/(?<![\d.,])(\d{1,2})(?:[.,](\d))? ?k(?= ?(?:zł|zl|pln)?(?![\p{L}\d]))/giu, (m, a, b, i, c) => /m|kw/i.test(c.slice(i + m.length, i + m.length + 2)) ? m : `${Number(a) * 1000 + Number(b || 0) * 100} zł`).replace(/(\d+)[.,](\d) ?tys\.?(?!\p{L})(?: ?(?:zł|pln|złotych))?/giu, (m, a, b) => `${Number(a) * 1000 + Number(b) * 100} zł`);
  t = t.split('\n').map((l) => {
    if (!/\d/.test(l)) return l; l = l.replace(/(\p{L}{4,}):? ?[-–](\d{3,})/gu, '$1: $2');
    l = l.replace(PRZED_WAL, (m, w, n, i, c) => /\d\s?$/.test(c.slice(0, i)) ? m : `${n.replace(/[.,\s]+$/, '')} zł`);
    l = l.replace(KWOTA_WAL, (m, a, b) => a.replace(/[ .,'’]/g, '') + (b && Number(b) ? ',' + b.padEnd(2, '0') : '') + ' ').replace(PO_WAL, 'zł');
    return /czynsz|najem|najm|wynaj|kaucj|depozyt|opłat|cen[ay]|koszt|rent|odstęp|media/i.test(l) ? l.replace(TYS_BEZ, '$1$2') : l;
  }).join('\n');
  return t.replace(/ {2,}/g, ' ');
}
// Facebook sam tłumaczy posty i robi to koślawo („komisja od agencji”, „depozyt na bezpieczeństwo”), a część postów jest po ukraińsku albo rosyjsku
const SLOWNIK = [
  [/\bkomisj(a|i|ę|ą)\b(?=[^.\n]{0,40}(agen|biur|nieruch|pośred|:|\d|dotyczy|wymag|jest|obowiąz))/giu, 'prowizja'], [/(opłat\p{L}*|usług\p{L}*|wynagrodzeni\p{L}*) (agencyjn\p{L}*|agencji|pośrednika|realtora|rieltora)/giu, 'prowizja'],
  [/(depozyt|zastaw|zabezpieczenie|wadium|zadatek)(?=( na bezpieczeństwo| zabezpieczając\p{L}*| finansow\p{L}*| pieniężn\p{L}*| kaucj\p{L}*)?\s*[:–-]? ?(\d|wymag|w wysok|zwrotn|jest|równ|jed))/giu, 'kaucja'], [/\bdepozyt na bezpieczeństwo/giu, 'kaucja'],
  [/(wypożyczenie|dzierżawa|renta|opłata za (najem|wynajem|czynsz))(?=[^\n\d]{0,24}\d)/giu, 'wynajem'], [/(opłat\p{L}*|koszt\p{L}*) (za )?(zarządzani\p{L}*|administracj\p{L}*|budynk\p{L}*)/giu, 'opłata administracyjna'],
  [/\b(narzędzia|użyteczności|usługi komunalne|opłaty komunalne)(?=\s*[:–-]? ?(ok\p{L}*\.? )?(\d{2,4} ?zł|według|wg|osobno|dodatkowo))/giu, 'media'], [/(według|wg|zgodnie z|po|na podstawie) (wynik\p{L}* |odczyt\p{L}* )?(pomiar\p{L}*|metr\p{L}* zużycia|odczyt\p{L}*|liczb\p{L}*)/giu, 'wg liczników'],
];
const WSCHOD = [
  [/комунальн\p{L}*( платеж\p{L}*| послуг\p{L}*| услуг\p{L}*)?|коммунальн\p{L}*( платеж\p{L}*| услуг\p{L}*)?/giu, 'media'], [/адм[иі]н\p{L}*( оплат\p{L}*| плат\p{L}*| платіж| платеж| збір| сбор)?|чинш\p{L}*( адм\p{L}*)?/giu, 'czynsz administracyjny'], [/кауц\p{L}*|депозит\p{L}*|застав\p{L}*|залог\p{L}*|завдаток/giu, 'kaucja'], [/ком[иі]с\p{L}*|пров[иі]з\p{L}*/giu, 'prowizja'],
  [/(вартість|стоимость|ціна|цена|плата за)( оренд\p{L}*| аренд\p{L}*| найм\p{L}*)?|оренд\p{L}*(?=[^\n\d]{0,12}\d)|аренд\p{L}*(?=[^\n\d]{0,12}\d)|одстемпн\p{L}*|відступн\p{L}*/giu, 'cena najmu'], [/електр\p{L}*|электр\p{L}*|св[іе]тло|свет(?!\p{L})/giu, 'prąd'], [/(?<!\p{L})газ(?!\p{L})/giu, 'gaz'], [/(?<!\p{L})вод[аиыу](?!\p{L})/giu, 'woda'], [/[іи]нтернет/giu, 'internet'], [/опаленн\p{L}*|отоплен\p{L}*/giu, 'ogrzewanie'], [/см[іи]тт\p{L}*|мусор/giu, 'śmieci'],
  [/(за|по|згідно) (показник\p{L}*|л[іи]чильник\p{L}*|сч[её]тчик\p{L}*)( л[іи]чильник\p{L}*| сч[её]тчик\p{L}*)?/giu, 'wg liczników'], [/парк\p{L}*|гараж\p{L}*/giu, 'garaż'], [/без (?=prowizja)/giu, 'bez '], [/(?<!\p{L})(та|і|и)(?!\p{L})/giu, 'oraz'], [/(?<!\p{L})на м[іе]сяц\p{L}*/giu, 'miesięcznie'],
  [/(?<=\d) ?(кв\.? ?м\p{L}*\.?|м2|м²|м\.? ?кв\.?)/giu, ' m²'], [/(\d)[- ]?(х|о?ти|ох|ьох|ми)?[- ]?(к[іо]мнатн\p{L}*|к[іо]мнат\p{L}*)/giu, '$1 pokoje'], [/(\d{1,2})[- ]?(й|ий|ой|му|ому|м)? ?(поверс?[іх]\p{L}*|поверх\p{L}*|этаж\p{L}*)/giu, '$1 piętro'], [/(поверх|этаж):? ?(?=\d)/giu, 'piętro: '], [/балкон\p{L}*/giu, 'balkon'], [/(посудомийн\p{L}*|посудомоечн\p{L}*)( машин\p{L}*)?/giu, 'zmywarka'], [/(без|не\p{L}*)( \p{L}+)? (тварин|животн)\p{L}*/giu, 'bez zwierząt'],
];
const OBCA = '\u0001'; // znak na końcu linii przetłumaczonej z ukraińskiego albo rosyjskiego
export function poPolsku(t, znacz = false) {
  t = ujednolic(t); for (const [r, z] of SLOWNIK) t = t.replace(r, z); if (!/[\u0400-\u04ff]{3}/.test(t)) return t;
  return t.split('\n').map((l) => { if (!/[\u0400-\u04ff]{3}/.test(l)) return l; for (const [r, z] of WSCHOD) l = l.replace(r, z); return l.replace(/bez prowizja/g, 'bez prowizji') + (znacz ? OBCA : ''); }).join('\n');
}

// ---------- rodzaje opłat (kolejność ma znaczenie) ----------
const KLASY = [
  ['pomin', /omijasz|oszczędz|ubezpiecz|\bOC\b|polis|notari|kara\b|karn|roczn|\/ ?rok|na rok|sprzątani[ea] końc|insurance|rabat|zniżk|gratis|oszczędz|dopłat[ay] do|okazjonaln|odsetk/i],
  ['kaucja', /kaucj|depozyt|deposit/i],
  ['prowizja', /prowizj|wynagrodzeni\w* (dla |do )?(biur|agencj|pośredni|jednoraz)|opłat\w* (dla|do) (biur|agencj|pośredni)|commission|agency fee/i],
  ['razem', /ze wszystkim|z mediami łącznie|całość|razem|(?<!wy)łączn|sumaryczn|w sumie|całkowity koszt|all.?in|koszt całk|\btotal/i],
  ['parking', /postojow|parking|garaż|garaz|miejsc\w* (park|post)/i],
  ['komorka', /komórk|piwnic|storage/i],
  ['admMedia', /czynsz\w*( adm\w*)? (i|oraz|\+|z) (zaliczk\w* (na )?)?(\w+ )?(media|opłat)|czynsz ?\/ ?media|dodatkow\w* opłat|opłat\w* dodatkow|pozostał\w* opłat|opłaty? (za )?media i (eksploat|admin)|opłat\w* (eksploatac\w*|administrac\w*) (i|oraz) (zaliczk\w* na )?media|opłat\w* administrac\w* media/i],
  ['adm', /admin|\badm\b|eksploat|wspóln|spółdziel|wspólnot|czynsz dodatkowy|czynsz do |building (maint|serv)/i],
  ['media', /\bmedi(a|ów)\b|utilities|\bbills\b|opłaty licznikowe|\blicznik/i],
  ['najem', /najm|najem|odstępn|odstepn|wynajm|wynajem|wynajęci|opłat[ay] za (mieszkanie|lokal)|dla właściciela|\brent\b|basic fee|apartment fee/i],
  ['prad', /prąd|\bprad\b|energi|electric/i],
  ['internet', /internet|światłow|swiatlow|telewiz|\btv\b|wi-?fi/i],
  ['gaz', /\bgaz(u|em)?\b|\bgas\b/i],
  ['ogrzewanie', /ogrzew|\bco\b|\bc\.o|mpec|heating/i],
  ['woda', /\bwod[aęyo]|water/i],
  ['smieci', /śmieci|smieci|odpad|garbage/i],
  ['czynsz', /czynsz/i],
  ['cena', /\bcen[aęy]\b|\bkoszt|kwota|opłat[ay]\b|oplat[ay]\b|\bprice\b/i],
];
const MEDIA_SLOWA = [['prąd', /prąd|\bprad\b|elektryk|energi|electric/i], ['woda', /\bwod[aęyo]/i], ['ogrzewanie', /ogrzew|\bCO\b|c\.o\./], ['gaz', /\bgaz(u|em)?\b/i],
  ['internet', /internet/i], ['śmieci', /śmieci|\bodpad/i], ['media', /\bmedi(a|ów)\b(?! społ| expert| markt)|bieżące opłaty|\brachunki\b|utilities|\bbills\b/i]];
const NAZWY = { najem: 'Najem', adm: 'Czynsz administracyjny', admMedia: 'Czynsz z mediami', media: 'Media', prad: 'Prąd', internet: 'Internet', gaz: 'Gaz', ogrzewanie: 'Ogrzewanie',
  woda: 'Woda', smieci: 'Śmieci', parking: 'Miejsce postojowe', komorka: 'Komórka lokatorska' };
const klasa = (t) => { for (const [k, r] of KLASY) if (r.test(t)) return k; return null; };
const OPCJA = /opcj|możliw|mozliw|można|mozna|nie obowiązk|nieobowiązk|optional|dodatkow(ą|o|e|a)\b|ewentualn|jeśli|w razie|na życzenie/i;
const OPCJA_M = /opcj|możliw|mozliw|optional|ewentualn|na życzenie/i;
const OBOWIAZEK = /(?<!nie |nie jest )(obligator|obowiązk|obowiazk)|mandatory|konieczn/i;
const OKOLO = /\bok\b|około|okolo|orientac|średnio|zwykle|\+\/-|~|±|szacun|przykład|\bod\b|zaliczk|approx|może|w zależności/i;

const skroty = (l) => l.replace(/(os\p{L}*\.?) ?; ?(?=\d[\d ]* ?(zł|pln))/giu, '$1, ').replace(/(\p{Ll}{3}|\d)([.!])(?=\p{Lu}\p{Ll}{2})/gu, '$1$2 ').replace(/\b(ok|ul|al|os|adm|tel|nr|pok|m\.in|tzw|np|mies|godz|maks|min|śr|gen|św|plk|płk|dr|ks|bl|kl|pow)\.(?=[ \d:,)]|$)/gi, '$1 ')
  .replace(/m-?cz?(?![a-ząęółśżźćń])/gi, 'mies').replace(/\bc\.o\./gi, 'CO').replace(/(\d) ?tys\.?(?!\p{L})( ?(zł|pln))?/giu, '$1 000 zł');
function linie(tekst) {
  const w = [];
  for (const l0 of naTekst(tekst).split('\n')) {
    let buf = '';
    for (const z of skroty(l0).split(/(?<=[^\s\d][.!?;]|\d{3}[.!;]|zł[.;])\s+(?=[\p{Lu}•\-–*])|[;•→|]| \/ (?=\p{Lu})/u)) { buf = (z || '').trim(); if (buf) w.push(buf); }
  }
  return w;
}
// nawiasy zamieniane na spacje tej samej długości, żeby pozycje w tekście się zgadzały
const bezZam = (s) => s.replace(/\([^()]*\)/g, (m) => ' '.repeat(m.length)); // tylko domknięte nawiasy
const bezNaw = (s) => s.replace(/\([^)]*\)?/g, (m) => ' '.repeat(m.length));
const RE_KWOTA = /(?<![\d\p{L}/.,]|\d-)(\d{1,3}(?:[ .]\d{3})+|\d{1,5})(?:,(\d{1,2}|-+))?(?:,-)?\s*(zł|zl|pln|złot\w*)(?![\p{L}])/giu;
const RE_GOLA = /(?<![\d\p{L}/.,:-])(\d{1,2}[ .]\d{3}|\d{2,5})(?![\d,.]*\d)(?!\s*(?:m\b|m2|m²|mkw|min|metr|m od|km|w\b|mb|mbit|r\b|rok|%|cm|os|dni|mies|pok|pi[eę]t|(?!czynsz|najem|najm|odst|internet|prąd|gaz|med|kauc|razem|dla|mies|plus|opłat|garaż|post|park|adm|śmie|wod|ogrz|koszt|netto|brutto|łącz|zwrot|wymag|płat|msc|wraz|jest|do nego)\p{L}{3,}))/giu;
function kwotyZ(s, gola) {
  const w = []; let m; RE_KWOTA.lastIndex = 0;
  while ((m = RE_KWOTA.exec(s))) w.push({ od: m.index, do: m.index + m[0].length, kwota: tys(m[1]) + (/^\d/.test(m[2] || '') ? Number('0.' + m[2].padEnd(2, '0')) : 0) });
  if (gola) {
    RE_GOLA.lastIndex = 0;
    while ((m = RE_GOLA.exec(s))) { const k = tys(m[1]); if (w.some((x) => m.index < x.do && m.index + m[0].length > x.od)) continue; if ((k < 100 && !(k >= 20 && /\+\s*$/.test(s.slice(0, m.index)) || k >= 20 && m.index < 2 && /^\s*(zł )?(internet|prąd|gaz)/i.test(s.slice(m.index + m[0].length)))) || k > 30000 || (k >= 1900 && k <= 2035 && /(\b(rok\w*|z|od|w|do|dnia|\d)|stycz\p{L}*|lut\p{L}*|mar\p{L}*|kwie\p{L}*|maj\p{L}*|czerw\p{L}*|lip\p{L}*|sierp\p{L}*|wrze\p{L}*|paźdz\p{L}*|listop\p{L}*|grud\p{L}*)[ .]*$/iu.test(s.slice(0, m.index)))) continue; w.push({ od: m.index, do: m.index + m[0].length, kwota: k, gola: true }); }
    w.sort((a, b) => a.od - b.od);
  }
  return w;
}
// tekst w obcym języku (te same opłaty powtórzone po angielsku albo ukraińsku) liczy się tylko wtedy, gdy nie ma polskiego
const OBCY = /[\u0400-\u04ff]{3}|\b(the|rent|fees?|deposit|utilit\w*|monthly|month|electricity|commission|charges?|costs?|parking space|total|approx\w*|refundable|additional|with|and|for|people|person|garage|lease|available|consumption|landlord|agency)\b/i;
const POLSKI = /[ąćęłńśźż]|\b(cen[ay]|kawalerk\w*|pokoj\w*|mieszkani\w*|czynsz\w*|kaucja|media|opata|prowizja|wynajem|najem|zwrotna|razem|gaz|garaz|internet i|depozyt)\b/i;
const obca = (l) => l.includes('\u0001') || OBCY.test(l) && !POLSKI.test(l.replace(/zł/g, ''));

// dzieli po „+” poza nawiasami
function czesci(l) { const w = []; let g = 0, od = 0; for (let i = 0; i < l.length; i++) { if (l[i] === '(') g++; else if (l[i] === ')') g = Math.max(0, g - 1); else if (l[i] === '+' && !g && l[i + 1] !== '/' && !/\d$/.test(l.slice(0, i)) || (l[i] === '+' && !g && /\d$/.test(l.slice(0, i)) && /^\s*(ok |około )?[\d\p{Ll}]/u.test(l.slice(i + 1)))) { w.push(l.slice(od, i)); od = i + 1; } } w.push(l.slice(od));
  // „prąd + internet: 200 zł” to jedna etykieta, a nie dwa składniki
  for (let i = 0; i < w.length - 1; i++) if (!/\d{2}/.test(w[i]) && !/:/.test(w[i]) && /^[^\d:]{0,40}:/.test(w[i + 1])) { w.splice(i, 2, w[i] + '+' + w[i + 1]); i--; }
  return w; }
// ostatni kawałek po przecinku / „oraz” / „a” poza nawiasami
function ostatni(s) { const b = bezNaw(s); let p = 0; for (const m of b.matchAll(/, | oraz | ; | \/ | a (?=dodatk|czynsz|kaucj|opłat)/g)) p = m.index + m[0].length; return s.slice(p); }
function pierwszyKaw(s) { const m = /, | oraz | ; | \/ (?=\p{L}{4})| a (?=dodatk|czynsz|kaucj|opłat)| i (?=\d)/u.exec(bezNaw(s)); return m ? s.slice(0, m.index) : s; }
const PUSTE = /^[\s\d.,:;()*•–—\-/&=~>|]*(?:(?:ok|około|okolo|ca|to|od|do|tj|wynosi\w*|w|kwocie|wysokości|zł|pln|mies\w*|orientacyjnie|umownie|razem z|tylko|obecnie|aktualnie)[\s.,:;()\-–~]*)*$/i;
const MED = ['media', 'prad', 'internet', 'gaz', 'ogrzewanie', 'woda', 'smieci'];
const zMediami = (t) => /(,| i | oraz | z | wraz|\/|\+)[^:]{0,34}(\bmedi(a|ów|ami)\b|prąd|energi)/i.test(bezNaw(t)) && !/(\bmedi(a|ów|ami)\b|prąd|energi\S*)[^,]{0,22}(wg|według|zuży|licznik|osobno|dodatkowo)/i.test(t);

// cytaty mają być dosłowne: linia po ujednoliceniu → linia z ogłoszenia
function oryginaly(tekst) {
  const w = new Map(); const a = naTekst(tekst).split('\n'), b = poPolsku(naTekst(tekst)).split('\n'); if (a.length !== b.length) return w;
  a.forEach((x, i) => { if (x === b[i]) return; const p = linie(b[i]), o = linie(x); p.forEach((q, j) => w.set(q.replace(/(\p{L}{4,})(\d{3,})/gu, '$1 $2').slice(0, 260), (p.length === o.length ? o[j] : x).slice(0, 260))); }); return w;
}
export function pozycje(tekst) {
  const poz = [], zuzycie = [], wCenie = new Set(), jest = new Set(); let ls = linie(poPolsku(naTekst(tekst), true).replace(/(\p{L}{4,})(\d{3,})/gu, '$1 $2'));
  const polskie = ls.some((l) => !obca(l) && /\d{3} ?(zł|zl|pln)/i.test(l) && /czynsz|najem|najm|odstęp|kaucj|opłat|cena|koszt/i.test(l));
  if (polskie) { // ten sam cennik bywa powtórzony po angielsku albo ukraińsku; zostaje tylko to, czego nie ma po polsku
    const kw = new Set(), kla = new Set(); for (const l of ls) if (!obca(l)) for (const c of czesci(l)) for (const a of kwotyZ(c, false)) { kw.add(a.kwota); kla.add(klasa(bezNaw(c))); }
    ls = ls.filter((l) => { if (!obca(l)) return true; const a = kwotyZ(l, false); const k = klasa(bezNaw(l)); return a.length === 1 && !kw.has(a[0].kwota) && ['adm', 'admMedia', 'kaucja', 'prowizja', 'najem', 'media', 'parking'].includes(k) && !kla.has(k) && !(k === 'adm' && kla.has('admMedia')) && !(k === 'adm' && kla.has('czynsz')) || a.length === 1 && (k === 'kaucja' && !kla.has('kaucja') || ['najem', 'cena'].includes(k) && !['najem', 'cena', 'razem', 'czynsz', null].some((x) => kla.has(x))); });
  }
  ls = ls.map((l) => l.replaceAll(OBCA, '').trim()).filter(Boolean);
  ls.forEach((linia0, nr) => {
    const linia = linia0.replace(/(^|\s)plus (?=\S)/gi, '$1+ ').replace(/(?<![\d.,])(?:od )?\d{2,4} ?(?:zł|pln)? ?(?:[-–]|do) ?(\d{2,4}) ?(?=zł|pln)/gi, 'ok $1 ')
      .replace(/\(([^()]*)\)/g, (m, x) => (x.match(/\d{2,} ?(?:zł|zl|pln)|\p{L} \d{3,5}(?!\d)/giu) || []).length > 1 && /najem|czynsz/i.test(x) ? `, ${x}` : m);
    const dot = /czynsz|najem|najm|wynaj|kaucj|depoz|opłat|oplat|media|prąd|prad|odstępn|odstepn|cen[aęy]|koszt|rent|deposit|gaz|internet|garaż|postoj|parking/i.test(linia);
    const cz = czesci(linia); const formula = cz.length > 1 && cz.filter((c) => kwotyZ(c, dot).length).length > 1; const plusP = /^[\s•\-–*]*\+/.test(linia);
    cz.forEach((c, ci) => {
      const ile = kwotyZ(c, dot); const zPlus = ci > 0 || plusP;
      ile.forEach((a, i) => {
        const pr = c.slice(i ? ile[i - 1].do : 0, a.od), po = c.slice(a.do, ile[i + 1]?.od ?? c.length); const bl = ostatni(pr); let kl = null, et = '';
        const spr = (t, zMed) => { const b = bezZam(t); let k = klasa(b); if (k === 'admMedia' && /czynsz/i.test(b) && !/\bmedi|prąd|energi/i.test(b)) k = 'adm'; if (k === 'adm' && zMed && zMediami(t)) k = 'admMedia'; return k; };
        if (!PUSTE.test(bezZam(bl))) {
          const dwukropek = /:\s*(\p{L}{2,12}\.?\s*){0,3}[~(]?\s*$/u.test(bezNaw(bl).trimEnd()) || /:\s*$/.test(bl.trim()) || (/ [-–]\s*$/.test(bl) && MEDIA_SLOWA.some(([, r]) => r.test(bl)) && !/najem|najm|odstęp/i.test(pr)); const glowa = dwukropek && !/^\s*(koszt\w*|opłaty|cena|warunki|kwoty)[^:,]{0,12}:/i.test(pr) ? pr : bl;
          et = glowa; kl = spr(glowa, true); if (kl === 'cena' || !kl) { const k2 = klasa(bezNaw(pierwszyKaw(po))) || (/^\s*\((?!w tym|zawier|obejm)/i.test(po) ? klasa(pierwszyKaw(po)) : null); if (k2 && k2 !== 'cena' && !/^\W*(w tym|zawiera|obejm)/i.test(po)) { if (!kl || !/:/.test(bl)) { kl = k2; et = pierwszyKaw(po); } } }
          if (!kl || kl === 'cena') { const k3 = spr(pr, true); if (k3 && k3 !== 'cena' && !['razem', 'pomin', 'kaucja'].includes(k3)) { kl = k3; et = pr; } }
          if (!kl) { kl = klasa(bl); et = bl; }
        } else {
          const p1 = pierwszyKaw(po); if (/(ok|około|orientacyjnie|średnio|umownie|wynosi\w*)[\s.:]*$/i.test(pr) && /\p{L}{4}/u.test(pr)) { kl = spr(pr, true); et = pr; if (['razem', 'pomin', 'cena'].includes(kl)) kl = null; }
          if (!kl && !/^\W*(w tym|zawiera|obejm)/i.test(p1)) { kl = spr(p1.replace(/^(\W*(mies\w*|m-c|netto|brutto|na miesiąc)\W*)/i, ' '), true); et = p1; if (!kl) { kl = klasa(p1); } }
          if (!kl && i > 0 && !PUSTE.test(pr)) { kl = klasa(bezNaw(pr)); et = pr; }
          if (!kl && ci === 0 && i === 0 && nr && ls[nr - 1].length < 80 && !kwotyZ(ls[nr - 1], false).length) { kl = spr(ls[nr - 1], true); et = ls[nr - 1]; }
        }
        const tylkoOplaty = /^[\s•*\-–]*((miesięczne|stałe|pozostałe|szacowan[ey]|szacunkowe|orientacyjne|comiesięczne|inne) )*opłat[ya][^:\d]{0,20}:?\s*(ok|około|ca)?\s*$/i.test(pr); if (kl === 'cena' && tylkoOplaty && i === 0 && (ile.length === 1 && !formula || ci > 0)) kl = 'admMedia';
        if (/w tej kwocie|zawart\p{L}* (jest|są)|w tym (jest )?zaliczk/iu.test(pr)) kl = 'pomin';
        if (!kl && ci === 0 && i === 0 && formula && a.kwota >= 800) kl = 'najem';
        if ((!kl || kl === 'cena' || kl === 'najem') && /^\W*(w tym|zawiera|wszystk|all|ze wszystk)/i.test(po) && !(kl === 'najem' && /^\W*(w tym|zawiera)/i.test(po) && /dodatkowo|opłat\p{L}* administr|czynsz adm/iu.test(ls.slice(nr + 1, nr + 5).join(' ')))) kl = 'razem'; { const wN = /^\s*(?:zł)?\s*\(\s*(najem|odstępne|najmu|czynsz (?:adm|najmu)\p{L}*)/iu.exec(po); if (wN) kl = /adm/i.test(wN[1]) ? kl === 'admMedia' ? kl : 'adm' : 'najem'; } if (/^\s*(zł)?\s*(za|to) wszystk|^\W*(razem|łącznie|całość)\b/i.test(po)) kl = 'razem';
        // „2600 + 680”: druga kwota bez podpisu to opłaty do czynszu
        if (!kl && ci > 0 && PUSTE.test(pr) && !kwotyZ(cz[ci - 1], false).length) { const k = klasa(cz[ci - 1]); if (['parking', 'komorka'].includes(k)) kl = k; }
        let bezPodpisu = false; if (!kl && ci > 0 && formula && a.kwota >= 150 && a.kwota <= 2500 && !/\p{L}{3}/u.test(c.slice(0, a.od)) && !/^\W*(zł)?\W*\p{L}{3}/u.test(po)) { kl = 'adm'; bezPodpisu = true; }
        if (kl === 'razem' && /opłat\w*[^:]{0,30}(administr|media)|czynsz\w* (i|oraz) media|dodatkow\w* opłat|opłat\w* dodatkow/i.test(pr) && !/miesięczn\w+ koszt|najm|wynajm/i.test(pr)) kl = 'admMedia';
        if (a.kwota < 20 && kl !== 'prad' && kl !== 'gaz') return; if (a.gola && !kl && !(ci === 0 && formula)) return;
        if (kl === 'razem' && MEDIA_SLOWA.some(([n, r]) => n !== 'media' && r.test(bezZam(pr))) && !/opłat|koszt|czynsz|najm|najem|mieszkani/i.test(pr)) kl = 'media';
        // „prąd + gaz według zużycia (razem ok 350 zł)”
        let nazwa = null; if (/\(\s*(razem|łącznie|w sumie)[^)]*$/i.test(c.slice(0, a.od)) && MEDIA_SLOWA.some(([, r]) => r.test(linia))) { kl = 'media'; }
        if (kl === 'media' || MED.includes(kl)) { const mm = MEDIA_SLOWA.filter(([n, r]) => n !== 'media' && r.test(kl === 'media' && /razem|(?<!wy)łącznie/i.test(pr) ? linia.slice(Math.max(0, linia.search(/prąd|gaz|wod|ogrz|energ/i))) : bezNaw(et))).map(([n]) => n); if (mm.length > 1) { nazwa = mm; kl = 'media'; } }
        const okol = linia.slice(Math.max(0, linia.indexOf(c)), linia.indexOf(c) + a.do + 28); const lok = c.slice(Math.max(0, i ? ile[i - 1].do : 0), a.do + pierwszyKaw(po).length);
        const extra = ['parking', 'komorka'].includes(kl); const opcja = OBOWIAZEK.test(lok) || (extra && OBOWIAZEK.test(linia)) ? false : (extra ? OPCJA : OPCJA_M).test(lok) || (extra && (OPCJA_M.test(linia) || !(zPlus || formula || /(najm|najem|odstępn|wynaj)\p{L}*[^.]{0,25}\d{3,4} ?(zł|pln)?[^.]*czynsz|czynsz[^.]*\d{3} ?(zł|pln)[^.]*(postoj|garaż|park)/iu.test(linia))));
        const os = /^\s*(zł|pln)?\s*(\/|od|za|na)? ?(1 ?|jedną |jednej )?os(ob|\b|\.)/i.test(po) && !/^\W*(dla|przy)/i.test(po) && /^\s*(\/|od|za|na) ?/i.test(po) || /^\s*(zł|pln)?\s*(\/ ?)?(mies\p{L}*|m-?c|msc)\.? ?(\/|od|za|na) ?(1 |jedn\p{L}* )?os/iu.test(po);
        poz.push({ bezPodpisu, gola: !!a.gola, k: kl, kwota: zaokr(a.kwota), okolo: OKOLO.test(bezNaw(bl || pr).slice(-40)) || /^\s*(ok|około)\b/i.test(pr), opcja, niejasne: extra && opcja && !OPCJA.test(linia), naOsobe: os, wNaw: bezNaw(c)[a.od] === ' ', media: nazwa, plus: zPlus || formula, cz: ci, czesc: c, lok: c.slice(i ? ile[i - 1].do : 0, ile[i + 1]?.od ?? c.length), cytat: linia0.slice(0, 260), po, linia, nr, i: poz.length });
      });
      // media bez kwoty: „+ prąd”, „prąd wg zużycia”, „dodatkowo płatne: internet oraz prąd”
      for (const [n, r] of [['prąd', /prąd[^,.;()]{0,12}(wg|według)\b/i], ['gaz', /\bgaz[^,.;()]{0,12}(wg|według)\b/i]]) if (r.test(ile.length ? c.slice(ile.at(-1).do) : c)) zuzycie.push(n);
      const resztka = ile.length ? c.slice(ile.at(-1).do) : c; const t = !ile.length && zPlus ? resztka : bezNaw(resztka);
      const zu = /zuży|zuzy|wg\b[^.]{0,12}(wskaz|licznik|rachun)|licznik|rachun|taryf|osobno|we własnym zakresie/i;
      if (!ile.length || /oraz|,| i /.test(t) || zu.test(t)) {
        let sl = []; const m = zu.exec(t); const dod = /dodatkow\w* (płat|opłat|koszt)|opłaty dodatkow|dodatkowo:|poza czynszem|nie są (w cenie|uwzgl|wlicz)/i.test(linia);
        const zam = /(?<!nie są (uwzględnione )?)w cenie(?! \d)|(?<!nie są |nie )wliczon|bez dodatk|opomiarow|w tym |zawiera|obejmuj|w skład|zaliczk|gratis/i;
        if (!ile.length && zPlus) sl = MEDIA_SLOWA.filter(([, r]) => r.test(t)); else if (dod && !zam.test(t)) sl = MEDIA_SLOWA.filter(([, r]) => r.test(t)); else if (m && !(ile.length && zam.test(t))) { const przed = t.slice(0, m.index), kon = /[:(]/.test(resztka.slice(m.index)) ? resztka.slice(m.index) : ''; const zdanie = !zam.test(przed) ? przed.slice(-220) : ''; sl = MEDIA_SLOWA.filter(([, r]) => r.test(zdanie) || r.test(kon)); if (/zależnoś|zmienia/i.test(przed) && ile.length === 0 && /czynsz|kwota/i.test(przed)) sl = []; }
        if (ile.length && zam.test(t.slice(0, 60)) && !zPlus) sl = dod ? sl : []; const dp = /dodatkowo:? (płatn\p{L}* )?(jest |są )?(tylko |jedynie |jest )?(.{3,60})/iu.exec(t); if (dp && !sl.length && !ile.some((x) => x.od > c.length - resztka.length)) sl = MEDIA_SLOWA.filter(([, r]) => r.test(dp[4]));
        if (sl.length > 1) sl = sl.filter(([n]) => n !== 'media'); zuzycie.push(...sl.map(([n]) => n));
      }
      if (zPlus && ile.length && !/\(\s*(razem|łącznie|w sumie)/i.test(c)) { const g = pierwszyKaw(c.slice(0, ile[0].od)); if (g.length < c.slice(0, ile[0].od).length) zuzycie.push(...MEDIA_SLOWA.filter(([n, r]) => n !== 'media' && r.test(g)).map(([n]) => n)); }
    });
    // „najem 2500 + czynsz administracyjny + prąd”: czynsz jest osobno, tylko nikt nie podał ile
    if (/\+/.test(linia) && linia.split('+').slice(1).some((x) => /^\W*(koszt\w* |opłat\w* )?czynsz\w*(?! (najmu|dla właśc|za wynaj))/i.test(x) && !/\d/.test(x))) jest.add('adm');
    if (/czynsz\w* (do )?(administr|spółdz|wspóln|adm\b)/i.test(linia) && !kwotyZ(linia, true).length && /dodatkow|płatn|\+|opłaty|:|zależ|zużyci/i.test(linia) && !/brak|nie ma|bez |zawart|w czynszu|\bw cenie/i.test(linia)) jest.add('adm');
    if (/w cenie|wliczon|bez dodatkowych opłat|w kwocie czynszu najmu|included/i.test(linia) && !/cenie \d/i.test(linia)) for (const c of linia.split(/, |\. | \+ /)) if (/w cenie|wliczon|bez dodatkowych opłat|w kwocie czynszu/i.test(c) || /w kwocie czynszu najmu/i.test(linia)) {
      if (/internet/i.test(c)) wCenie.add('internet'); if (/postojow|parking|garaż/i.test(c)) wCenie.add('miejsce postojowe'); if (/komórk/i.test(c)) wCenie.add('komórka lokatorska');
      if (/wszystk\p{L}* (opłat|media|koszt)|całość opłat|media (są )?(wliczon|w cenie)/iu.test(c)) wCenie.add('wszystkie opłaty');
    }
  });
  if (ls.some((l) => /całość opłat[^.]{0,40}(w kwocie|w cenie)|wszystkie opłaty (są )?(wliczon|w cenie)|stała opłata[^.]{0,30}całość/i.test(l))) wCenie.add('wszystkie opłaty');
  if (ls.some((l) => /(brak|bez|nie ma)( instalacji)? gaz/i.test(l))) while (zuzycie.includes('gaz')) zuzycie.splice(zuzycie.indexOf('gaz'), 1);
  return { poz, zuzycie: [...new Set(zuzycie)], wCenie: [...wCenie], jest, ls };
}

function prowizja(ls, poz, najem, portalBez) {
  const l0 = ls.filter((l) => /prowizj|prowizyj|commission|agency fee|(wynagrodzeni\p{L}*|opłat\p{L}*) (jednorazow\p{L}* )?(dla |do |z tytułu )?(biur|agencj|pośredni)|biur\p{L}*( nieruchomości)? pobiera|pobieran\p{L}* jest wynagrodzenie/iu.test(l) && !/GRATIS|umowy sprzedaży nieruchomości z rynku/i.test(l));
  const nie = /bez (żadnej |dodatkowej )?prowizji|bezprowizyj|brak\w* prowizji|nie płaci\w* prowizji|\b0 ?%|zero prowizji|prowizj[^.\d]{0,30}\b0 ?(zł|pln)|\b0 ?(zł|pln) prowizji|nie pobiera\w* prowizj|no (agency )?(commission|fee)|bez\W+(pośredników|pośrednika|opłat)( i|,| oraz) prowizji|bez kosztów prowizji|bez dodatkowych kosztów prowizji|prowizji i ukrytych|bez.{0,30}opłat dla (pośred|agencj|biura)|nie ma (prowizji|opłaty dla agencji)|prowizji i opłat/i;
  const bez = l0.find((l) => nie.test(l)); const tak = l0.filter((l) => !nie.test(l) && !/^\W*prowizja\W*brak|brak prowizji/i.test(l));
  let znana = null;
  for (const cala of tak) {
    const kl = cala.split(/ oraz |, (?=\p{L})| i (?=\d)/u).find((x) => /prowizj|wynagrodz|biur|agencj|pośredni|commission/i.test(x)) || cala; const l = /kaucj/i.test(cala) ? kl : cala;
    const p = poz.find((x) => x.cytat === cala.slice(0, 260) && x.k === 'prowizja') || poz.find((x) => x.cytat === cala.slice(0, 260) && !['kaucja', 'najem', 'adm', 'admMedia', 'razem'].includes(x.k) && x.kwota >= 300);
    if (p) { const net = /netto|\+ ?vat/i.test(p.linia); znana = { kwota: zaokr(p.kwota * (net ? 1.23 : 1)), ...(net ? { opis: `${licz(p.kwota)} zł + VAT` } : {}), cytat: cala.slice(0, 260) }; break; }
    const pr = [...l.matchAll(/(\d{1,3}) ?%/g)].map((x) => Number(x[1])).filter((x) => x !== 23 && x > 0); const vat = /23 ?%|\+ ?vat|plus vat|netto/i.test(l) ? 1.23 : 1;
    if (najem && pr.length) { znana = { kwota: zaokr(najem * pr[0] / 100 * vat), opis: `${pr[0]}% najmu${vat > 1 ? ' + VAT' : ''}`, cytat: cala.slice(0, 260) }; break; }
    if (najem && /jednomiesi|1.?-? ?miesi|równowart|jednego (miesi|czynsz)|wysokości .{0,20}czynsz/i.test(l)) { znana = { kwota: zaokr(najem * vat), opis: `miesięczny najem${vat > 1 ? ' + VAT' : ''}`, cytat: cala.slice(0, 260) }; break; }
  }
  if (znana) return { ...znana, sprzeczne: !!bez };
  if (tak.length) return { kwota: null, opis: 'jest, kwoty nie podano', cytat: tak[0].slice(0, 260), sprzeczne: !!bez };
  if (bez) return { kwota: 0, cytat: bez.slice(0, 260) };
  return portalBez ? { kwota: 0 } : null;
}

const JEDNA = /(?:(?:dla|przy|za|na)\s+|[-–]\s*)(1|jednej|jedną|1 mieszkającej|1-ej)\s*(\p{L}+\s+)?os|\(\s*1 ?os|\/ ?1 ?os/iu;
// „500 zł (1 os.), 700 zł (2 os.)” – szukacie dla dwojga, więc bierzemy kwotę dla dwóch osób
function dlaDwojga(p) {
  const s = p.czesc; const m = /(\d[\d ]{1,6}(?:,\d\d)?) ?(?:zł|zl|pln)?(?:\/[^\s\d]+)?[^\d]{0,26}(?:2|dw[óo]ch|dwie|dwojga) ?(?:-?ch )?os/iu.exec(s.slice(0)) || /(?:2|dw[óo]ch|dwie|dwojga) ?os\p{L}*\.?[^\d]{0,16}(\d[\d ]{1,6}(?:,\d\d)?) ?(?:zł|pln)/iu.exec(s);
  if (m && JEDNA.test(s) || (m && /jedn\p{L}* osob/iu.test(s))) { const k = liczba(m[1]); if (k && k !== p.kwota && (k < 5000 || p.k === 'razem') && k > 20) return { kwota: k, uwaga: 'Policzone dla 2 osób.' }; if (k === p.kwota) return { kwota: k }; }
  if (p.naOsobe && !m && !['adm', 'admMedia', 'czynsz'].includes(p.k)) return { kwota: zaokr(p.kwota * 2), uwaga: `${licz(p.kwota)} zł od osoby, policzone dla 2.` };
  const kolejna = /każd\p{L}* (kolejn|następn|dodatkow)\p{L}* (osob\p{L}*)?[^\d]{0,22}(\d{2,3})/iu.exec(p.linia); if (JEDNA.test(p.linia) && kolejna && !m) return { kwota: p.kwota + Number(kolejna[3]), uwaga: `Policzone dla 2 osób: ${licz(p.kwota)} zł + ${kolejna[3]} zł.` };
  if ((JEDNA.test(p.lok) || p.naOsobe) && !m) return { kwota: p.kwota, uwaga: 'To kwota dla 1 osoby. We dwoje będzie więcej.' };
  return { kwota: p.kwota };
}
const licz = (n) => String(n).replace('.', ',');
const blisko = (a, b, t = 5) => Math.abs(a - b) <= t;

// portal: { najem, adm, kaucja } — liczby z pól ogłoszenia
export function koszty(tekst, portal = {}) {
  const { poz, zuzycie, wCenie, jest, ls } = pozycje(tekst); const pf = { ...portal }; if (pf.adm && pf.adm < 20) pf.adm = null; if (pf.kaucja && pf.kaucja < 20) pf.kaucja = null;
  const zn = (k, w = () => true) => poz.find((p) => p.k === k && !p.uzyta && w(p));
  const razemy = poz.filter((p) => p.k === 'razem' && p.kwota >= 500 && p.kwota <= 60000).map((p) => ({ ...p, kwota: dlaDwojga(p).kwota })); const skl = [];
  const dodaj = (k, kwota, z, p, inne = {}) => skl.push({ k, nazwa: p?.media ? duza(polaczSl(p.media)) : NAZWY[k], kwota, okolo: !!p?.okolo, opcja: false, z, ...(p ? { cytat: p.cytat } : {}), ...inne });

  // --- media osobno wycenione
  let med = []; for (const k of MED) { const l = poz.filter((x) => x.k === k && !x.opcja && x.kwota >= 10 && x.kwota <= 2500); if (!l.length) continue; let p = l[0];
    // „250 zł bez ogrzewania, 500 zł z ogrzewaniem”, „lato 80, zima 300” – to warianty, a nie suma
    const war = poz.filter((x) => x.nr === p.nr && x.cz === p.cz && MED.includes(x.k) && x !== p); if (war.length && /bez ogrzewania|\blat(o|em)\b|\bzim(a|ą|ie)\b|w sezonie|poza sezonem/i.test(p.linia)) { const mx = [p, ...war].sort((a, b) => b.kwota - a.kwota)[0]; p = { ...mx, k: p.k, media: p.media, wariant: true }; for (const x of war) x.uzyta = true; }
    if (!l[0].uzyta || p.wariant) med.push(p); }
  med = med.filter((p) => !blisko(p.kwota, pf.najem || -99, 1)); med = med.filter((p, i) => !med.some((q, j) => j < i && q.nr === p.nr && q.i === p.i));
  const og = med.find((p) => p.k === 'media'); if (og) { const dr = med.filter((p) => p !== og && (p.nr === og.nr || (og.media || []).includes({ prad: 'prąd', smieci: 'śmieci' }[p.k] || p.k))); if (dr.length && (blisko(dr.reduce((s, p) => s + p.kwota, 0), og.kwota) || dr.every((p) => p.kwota === og.kwota))) med = med.filter((p) => !dr.includes(p)); }
  const gz = med.find((p) => p.k === 'gaz'), oz = med.find((p) => p.k === 'ogrzewanie'); if (gz && oz && gz.kwota === oz.kwota) med = med.filter((p) => p !== gz);
  for (const p of med) { if (p.wariant) { p.fin = p.kwota; p.uw = 'Kwota w sezonie grzewczym, latem mniej.'; continue; } const d = dlaDwojga(p); p.fin = d.kwota; p.uw = ['internet'].includes(p.k) ? undefined : d.uwaga; if (p.k === 'internet') p.fin = p.kwota; }
  const mSum = med.reduce((s, p) => s + p.fin, 0);

  // --- najem
  let najem = pf.najem || null, nz = 'portal', nc = null; const nO = zn('najem', (x) => x.kwota >= 400 && !x.opcja);
  const admK = poz.filter((p) => ['adm', 'admMedia'].includes(p.k) && !p.opcja && p.kwota <= 6000);
  if (najem) {
    // w polu ceny bywa suma wszystkiego, a w opisie jest rozbicie
    const adm0 = admK.find((p) => p.kwota !== najem); if (nO && adm0 && pf.adm && nO.kwota !== najem && blisko(nO.kwota + adm0.kwota, najem + pf.adm, 2)) { najem = nO.kwota; nz = 'opis'; nc = nO; pf.adm = null; }
    else if (nO && nO.kwota < najem - 5 && poz.some((p) => p.k === 'parking' && blisko(nO.kwota + p.kwota, najem, 1))) { for (const p of poz) if (p.k === 'parking' && blisko(nO.kwota + p.kwota, najem, 1)) p.opcja = false; najem = nO.kwota; nz = 'opis'; nc = nO; }
    else if (nO && nO.kwota < najem - 5) { const a = admK.filter((p) => p.kwota !== nO.kwota).at(0)?.kwota || 0; if ([a, a + mSum, mSum].some((x) => x && blisko(nO.kwota + x, najem))) { najem = nO.kwota; nz = 'opis'; nc = nO; pf.adm = null; } }
  } else {
    const kand = nO || zn('czynsz', (x) => x.kwota >= 800 && poz.some((y) => y !== x && ['adm', 'admMedia', 'media', 'czynsz'].includes(y.k) && y.kwota < x.kwota)) || poz.find((x) => (x.k === 'cena' || x.k === null) && x.kwota >= 800 && x.kwota <= 30000) || (poz.some((x) => x.k === 'czynsz' && x.plus && x.cz > 0) ? null : zn('czynsz', (x) => x.kwota >= 800));
    if (kand) { najem = kand.kwota; nz = 'opis'; nc = kand; }
  }
  if (nc) nc.uzyta = true;
  if (najem) { const inny = nz === 'portal' && nO && !blisko(nO.kwota, najem, 1) && Math.abs(nO.kwota - najem) / najem < .45 && Math.abs(nO.kwota - najem) / najem > .01 && !poz.some((p) => ['najem', 'cena', 'czynsz'].includes(p.k) && blisko(p.kwota, najem, 1)) ? nO : nz === 'portal' && !nO && admK.length && poz.find((p) => p.k === 'czynsz' && p.kwota > 800 && Math.abs(p.kwota - najem) / najem < .3 && !blisko(p.kwota, najem, 1) && !admK.some((q) => q.kwota === p.kwota)) || null; dodaj('najem', najem, nz, nc ? { ...nc, okolo: false } : null, inny ? { uwaga: `W opisie jest inna kwota: ${licz(inny.kwota)} zł.`, inna: inny.kwota } : {}); }

  // --- czynsz administracyjny
  const allIn = najem && (razemy.some((r) => blisko(r.kwota, najem, 1)) && !admK.length || (wCenie.includes('wszystkie opłaty') && !pf.adm && !admK.some((p) => p.plus))) && nz === 'portal';
  let D = poz.filter((p) => !p.uzyta && ['adm', 'admMedia', 'czynsz'].includes(p.k) && !p.opcja && !blisko(p.kwota, najem || -99, 1) && p.kwota < Math.max(najem || 0, 1500) * (p.k === 'czynsz' ? .7 : 1.1)).sort((a, b) => (b.k === 'admMedia') - (a.k === 'admMedia') || (a.k === 'czynsz') - (b.k === 'czynsz') || a.i - b.i)[0] || null;
  let S = pf.adm || null, dw = D && dlaDwojga(D); const T = razemy.map((r) => r.kwota); let adm = null;
  const park = poz.filter((p) => p.k === 'parking').map((p) => p.kwota); const zgadza = (x) => najem && T.some((t) => [0, ...park].some((q) => blisko(t, najem + x + q, 12)));
  if (allIn) { med = []; adm = null; }
  else if (D && S && !blisko(dw.kwota, S, 1) && !blisko(D.kwota, S, 1)) {
    const n = med.length; let czesc = false; for (let b = 1; b < 1 << n && !czesc; b++) { let s = dw.kwota; for (let i = 0; i < n; i++) if (b >> i & 1) s += med[i].fin; if (blisko(s, S)) czesc = true; }
    const zO = () => ({ p: D, kwota: dw.kwota, z: 'opis', uwaga: dw.uwaga }), zP = () => ({ p: D, kwota: S, z: 'portal' });
    if (czesc || zgadza(dw.kwota) || zgadza(dw.kwota + mSum)) adm = zO(); else if (zgadza(S) || zgadza(S + mSum)) adm = zP();
    else if (n && S > dw.kwota && S - dw.kwota >= mSum * .5) { adm = zO(); adm.uwaga = [adm.uwaga, `W polu ogłoszenia jest ${licz(S)} zł, pewnie razem z mediami.`].filter(Boolean).join(' '); }
    else { adm = dw.kwota > S ? zO() : zP(); const druga = dw.kwota > S ? S : dw.kwota; adm.uwaga = [adm.uwaga, `${dw.kwota > S ? 'W polu ogłoszenia' : 'W opisie'} jest ${licz(druga)} zł, liczę wyższą kwotę.`].filter(Boolean).join(' '); }
    adm.k = D.k === 'admMedia' ? 'admMedia' : 'adm';
  } else if (D) adm = { k: D.k === 'admMedia' ? 'admMedia' : 'adm', p: D, kwota: S && blisko(D.kwota, S, 1) && !dw.uwaga?.startsWith('Policzone') ? S : dw.kwota, z: S && blisko(dw.kwota, S, 1) ? 'portal' : 'opis', uwaga: dw.uwaga };
  else if (S) {
    const ten = med.find((p) => blisko(p.fin, S, 1) || blisko(p.kwota, S, 1)); if (ten) { med = med.filter((p) => p !== ten); adm = { k: 'admMedia', p: ten, kwota: ten.fin, z: 'portal', uwaga: ten.uw }; }
    else if (!(med.length > 1 && blisko(mSum, S))) adm = { k: 'adm', kwota: S, z: 'portal', p: null };
  }
  if (adm?.p?.bezPodpisu) adm.uwaga = [adm.uwaga, 'W ogłoszeniu nie napisano, za co jest ta kwota.'].filter(Boolean).join(' ');
  if (adm) dodaj(adm.k, adm.kwota, adm.z, adm.p, adm.uwaga ? { uwaga: adm.uwaga } : {}); if (adm?.p && adm.z === 'portal') skl.at(-1).okolo = !!adm.p.okolo;
  // „czynsz i media: 600 (w tym prąd 200)” – to, co jest już w środku, nie dolicza się drugi raz
  if (adm?.k === 'admMedia') med = med.filter((p) => p.nr !== adm.p?.nr || !p.wNaw || p.media);
  for (const p of med) dodaj(p.k, p.fin, 'opis', p, p.uw ? { uwaga: p.uw } : {});

  // --- parking i komórka
  let suma = skl.reduce((s, x) => s + x.kwota, 0);
  for (const k of ['parking', 'komorka']) {
    const l = poz.filter((x) => x.k === k && x.kwota <= 1200 && x.kwota >= 20 && !/dwóch miejsc|dwa miejsca|2 miejsc/i.test(x.linia)); let p = l.find((x) => !x.opcja) || l.find((x) => !x.niejasne) || l[0]; if (!p) continue;
    let opcja = p.opcja; if (opcja && najem && T.some((t) => blisko(t, suma + p.kwota)) && !T.some((t) => blisko(t, suma, 12))) opcja = false; if (!opcja) suma += p.kwota;
    dodaj(k, p.kwota, 'opis', p, { opcja, ...(opcja && p.niejasne && !l.some((x) => x.opcja && !x.niejasne) && !ls.some((x) => /(postoj|garaż|parking)/i.test(x) && OPCJA.test(x)) ? { niejasne: true } : {}) });
  }
  const pelne = razemy.filter((r) => /wszystk|z medi|całość|cał[ay] koszt/i.test(r.linia)); const maMed = skl.some((s) => MED.includes(s.k) && s.k !== 'internet');
  { const teraz = skl.filter((s) => !s.opcja).reduce((s, x) => s + x.kwota, 0); const r = pelne.sort((a, b) => b.kwota - a.kwota)[0]; if (najem && r && !maMed && adm?.k !== 'admMedia' && !allIn && zuzycie.length && r.kwota - teraz > 30 && r.kwota - teraz < 1500) skl.push({ k: 'media', nazwa: 'Media', kwota: zaokr(r.kwota - teraz), okolo: true, opcja: false, z: 'opis', cytat: r.cytat, uwaga: 'Wyliczone z podanej sumy.' }); }
  const liczone = skl.filter((s) => !s.opcja); const razem = najem ? zaokr(liczone.reduce((s, x) => s + x.kwota, 0)) : razemy[0]?.kwota ?? null; const maja = new Set(liczone.map((s) => s.k)); const wSrodku = new Set(med.flatMap((p) => p.media || []));

  // --- co dochodzi według zużycia
  const pelna = razemy.some((r) => blisko(r.kwota, razem, 12) && /wszystk|całość|\ball\b|stała cena|z mediami|z medi/i.test(r.linia)) || allIn || wCenie.includes('wszystkie opłaty');
  let dol = pelna ? [] : zuzycie.filter((z) => !wSrodku.has(z) && !(z === 'prąd' && maja.has('prad')) && !(z === 'internet' && (maja.has('internet') || wCenie.includes('internet'))) && !(z === 'woda' && maja.has('woda')) && !(z === 'gaz' && maja.has('gaz')) && !(z === 'ogrzewanie' && maja.has('ogrzewanie')) && !(z === 'śmieci' && maja.has('smieci')) && !(maja.has('media') && z !== 'internet' && !wSrodku.size) && !(z === 'media' && ['media', 'prad'].some((m) => maja.has(m))));
  if (maja.has('admMedia') && adm?.p) { const t = adm.p.cytat; dol = dol.filter((z) => (z !== 'media' || /\+\s*media/i.test(adm.p.linia)) && !(/prąd|energi/i.test(t.split('+')[0]) && z === 'prąd' && !zuzyciePewne(ls, 'prąd')) && !(['woda', 'ogrzewanie', 'śmieci'].includes(z))); }
  // czynsz z zaliczkami na wodę i ogrzewanie: te media już są w środku
  const wAdm = ls.filter((l) => /czynsz|administr|eksploat/i.test(l) && /w tym|zawier|obejm|wlicz|w skład|zaliczk|\(/i.test(l)).join(' '); if (adm && wAdm) dol = dol.filter((z) => !((z === 'woda' && /wod[aęyo]/i.test(wAdm) || z === 'ogrzewanie' && /ogrzew|\bCO\b|mpec/i.test(wAdm) || z === 'śmieci' && /śmiec|odpad|nieczyst/i.test(wAdm)) && !zuzyciePewne(ls, z)));
  if (dol.length > 1 && dol.includes('media')) dol = dol.length > 2 ? dol.filter((z) => z !== 'media') : ['media'];
  const brak = []; if (!adm && !allIn && !pelna && jest.has('adm')) brak.push('czynsz administracyjny');

  // --- kaucja
  let kaucja = null; const kO = zn('kaucja', (x) => x.kwota >= 300); const kl = ls.filter((x) => /kaucj|depozyt/i.test(x));
  if (pf.kaucja) { kaucja = { kwota: pf.kaucja, z: 'portal' }; if (kO && !blisko(kO.kwota, pf.kaucja, 1)) kaucja = kO.kwota > pf.kaucja ? { kwota: kO.kwota, z: 'opis', cytat: kO.cytat, uwaga: `W polu ogłoszenia jest ${licz(pf.kaucja)} zł.` } : { ...kaucja, uwaga: `W opisie jest ${licz(kO.kwota)} zł.` }; }
  else if (kO) kaucja = { kwota: kO.kwota, z: 'opis', cytat: kO.cytat };
  else if (kl.length) {
    const bezK = kl.find((x) => /bez kaucji|brak kaucji|kaucj\w*:? ?(brak|nie ma)/i.test(x)); const l = kl.find((x) => /mies|czynsz|krotn|najm|\d ?-?mc\b/i.test(x));
    if (bezK) kaucja = { kwota: 0, z: 'opis', cytat: bezK.slice(0, 260) };
    else if (l && najem) { const m = /(\d)(?:,(\d))? ?-? ?(?:krotn|mies|mc\b|m-c)/i.exec(l); const n = /dwu(krot|mies)|dwóch|podwójn/i.test(l) ? 2 : /półtora/i.test(l) ? 1.5 : m ? Number(m[1] + (m[2] ? '.' + m[2] : '')) : /jedno|jedneg|miesięcznego|wys\w* [^.]{0,14}(czynsz|najm)|równowart/i.test(l) ? 1 : 0; kaucja = n > 0 && n <= 6 ? { kwota: zaokr(najem * n), z: 'opis', cytat: l.slice(0, 260) } : { kwota: null, z: 'opis', cytat: l.slice(0, 260) }; }
    else kaucja = { kwota: null, z: 'opis', cytat: kl[0].slice(0, 260) };
  }
  const prow = prowizja(ls, poz, najem, pf.bezProwizji); const podane = razemy.filter((r) => r.kwota >= (najem || 0) * .9)[0];
  const start = razem && kaucja?.kwota != null ? zaokr(razem + kaucja.kwota + (prow?.kwota || 0)) : null;
  // kwoty z opisu, które do niczego nie trafiły: lepiej je pokazać niż twierdzić, że ich nie ma
  const znane = [razem, kaucja?.kwota, prow?.kwota, start, pf.najem, pf.adm, pf.kaucja, ...skl.flatMap((s) => [s.kwota, s.inna]), ...razemy.map((r) => r.kwota)].filter(Boolean); const cytaty = new Set(skl.map((s) => s.cytat)); const tylkoNr = new Set();
  const wOr = oryginaly(tekst), or = (c) => c && (wOr.get(c) || c); for (const x of [...skl, kaucja, prow]) if (x?.cytat) x.cytat = or(x.cytat);
  const niejasne = poz.filter((p) => (najem ? p.k === null && !p.gola && p.kwota >= 100 && p.kwota < 10000 : p.kwota >= 300) && p.k !== 'pomin' && !znane.some((z) => blisko(z, p.kwota, 1)) && !cytaty.has(p.cytat) && !tylkoNr.has(p.nr) && tylkoNr.add(p.nr)).map((p) => p.cytat);
  if (!najem) for (const l of ls) if (/\d{3}/.test(l) && /zł|cen|czynsz|najem|najm|opłat|koszt/i.test(l) && !/\d{3}[ -]?\d{3}[ -]?\d{3}/.test(l) && !poz.some((p) => p.cytat === l.slice(0, 260)) && niejasne.length < 4) niejasne.push(l.slice(0, 260));
  return { niejasne: niejasne.slice(0, 4).map(or), skladniki: skl, razem, okolo: liczone.some((s) => s.okolo), dolicz: dol, brak, wCenie: wCenie.filter((x) => !(x === 'miejsce postojowe' && maja.has('parking'))), podaneRazem: podane && razem && !razemy.some((r) => blisko(r.kwota, razem, 6)) ? { kwota: podane.kwota, cytat: or(podane.cytat) } : null, kaucja, prowizja: prow, start };
}
const zuzyciePewne = (ls, z) =>  { const r = MEDIA_SLOWA.find(([n]) => n === z)?.[1]; return ls.some((l) => { const m = /(wg|według) (odczyt\w* |faktyczn\w* |rzeczywist\w* |indywid\w* )?(zuży|licznik|wskaz|taryf)/i.exec(l); return m && r?.test(bezNaw(l.slice(Math.max(0, m.index - 160), m.index)).split(/\.\s*|;/).pop()) && !/zaliczk|zawier|w tym/i.test(l.slice(0, m.index)); }) || ls.some((l) => /licznik\w*:/i.test(l) && r?.test(l)); };
const duza = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
const polaczSl = (l) => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} i ${l.at(-1)}`;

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
  const c = poPolsku(naTekst(`${tytul || ''}\n${tekst || ''}`)); const f = {};
  let m = /(?<![\d,.])(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:m2|m²|m ?kw|mkw|metr\w* kw|metr[oó]w|sqm|sq\.? ?m\w*|m(?=[\s,.]))/i.exec(c); if (m) { const n = Number(m[1].replace(',', '.')); if (n >= 10 && n <= 400) f.metraz = n; }
  m = /(?<!\d)([1-9])[ -]*(?:osobn\w* |oddzieln\w* )?pok(?:oj|oi|ó|\b)/i.exec(c) || /(jedno|dwu|trzy|cztero|pięcio)[ -]?pokoj/i.exec(c) || /(?<!\d)([1-6])[ -]room/i.exec(c);
  if (m) f.pokoje = Number(m[1]) || LICZEBNIKI[m[1].toLowerCase()]; else if (/kawalerk|\bstudio\b/i.test(c)) f.pokoje = 1;
  m = /(?<!\d)(\d{1,2})\.?(?:-?(?:szym|gim|cim|tym|ym|im))? ?(?:pi[eę]tr|p\.)/i.exec(c) || /pi[eę]tro:? ?(\d{1,2})/i.exec(c);
  if (m) f.pietro = Number(m[1]); else { const p = PIETRA.find(([s]) => new RegExp(`${s}\\p{L}* pi[eę]tr`, 'iu').test(c)); if (p) f.pietro = p[1]; else if (/(na|wysoki\w*|niski\w*) parter/i.test(c)) f.pietro = 0; }
  m = /(?:pi[eę]tro:? ?|p\. ?)?\d{1,2} ?(?:\/|z) ?(\d{1,2}) ?(?:pi[eę]t|kondyg)/i.exec(c); if (m) f.pieter = Number(m[1]);
  const uRe = /(?<!\p{L})([Uu][Ll]\.?|[Uu]lic[ayęi]|[Aa][Ll]\.|[Aa]lej[aię]|[Oo]s\.|[Oo]siedl[eua]|[Pp]l\.) *((?:(?:gen|ks|dr|płk|pplk|prof|bp|św|kard|mjr|rtm|inż)\.? )*(?:(?:\p{Lu}\p{Ll}{0,2}\. ?)+(?=\p{Lu}\p{Ll})\p{Lu}[\p{L}-]*|\p{Lu}[\p{L}-]*|\d+(?= \p{Lu}))(?: (?:\p{Lu}[\p{L}-]+|[A-E](?![\p{L}\d])|i(?= \p{Lu})|\d+-go))*)(?: (\d{1,3}[a-zA-Z]?)(?!\d)(?![\d/ ]*(?:m|zł|pok|\p{L}{2})))?/gu;
  const ulice = [...c.matchAll(uRe)].filter((x) => !/(obok|blisko|pobliżu|niedaleko|skrzyżowani\p{L}*|róg|rogu|do|od|okolic\p{L}*|przystan\p{L}*|pętl\p{L}*|bliskoś\p{L}*|m do|wzdłuż|między|biuro\p{L}*|siedzib\p{L}*)[ :,(]*(z |na |przy )?$/iu.test(c.slice(Math.max(0, x.index - 32), x.index)) && !/NIERUCHOMOŚCI\s*$/.test(c.slice(Math.max(0, x.index - 20), x.index)) && !/^[\s,]*\d\d-\d{3}/.test(c.slice(x.index + x[0].length)) && !/NIERUCHOMOŚCI[\s\S]{0,24}$/.test(c.slice(Math.max(0, x.index - 40), x.index)));
  m = ulice.find((x) => x[3]) && ulice[0] && ulice.find((x) => x[3] && x[2].slice(0, 5).toLowerCase() === ulice[0][2].slice(0, 5).toLowerCase()) || ulice[0];
  if (m) f.ulica = (/^os/i.test(m[1]) ? 'os. ' : /^al/i.test(m[1]) ? 'al. ' : /^pl/i.test(m[1]) ? 'pl. ' : 'ul. ') + mianownik(bezKrzyku(m[2].replace(/[.\s-]+$/, ''))).replace(/skim$/, /^os/i.test(m[1]) ? 'skie' : 'skim') + (m[3] ? ' ' + m[3] : '');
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
  const u = []; const ma = (n, r, nie) => { if (['taras', 'ogródek'].includes(n)) { if (c.split(/[\n.;]/).some((x) => r.test(x) && !nie.test(x))) u.push(n); return; } const l = c.split(/[\n.;]/).find((x) => r.test(x)); if (l && !(nie && nie.test(l))) u.push(n); };
  ma('klimatyzacja', /klimatyz|\bklima\b|\ba\/c\b/i, /bez klim|brak klim/i); ma('balkon', /balkon/i, /bez balk|brak balk|zakaz/i); ma('taras', /\btaras(?!ow)/i, /balkonów ?\/ ?tarasów|wiślane taras|rozległymi tarasami|taras\w* (widok|ogóln|wspóln)/i); ma('loggia', /loggi/i); ma('ogródek', /ogródek|ogródk/i, /działk|ROD|widok\p{L}* na|pobliż|plac zabaw|jordan|restaur|kawiar|wspóln/iu);
  ma('winda', /\bwind[aąęy]/i, /bez wind|brak wind/i); ma('zmywarka', /zmywark|dishwasher/i, /bez zmyw|brak zmyw/i); ma('pralka', /\bpralk|pralko-/i, /bez pral|brak pral|miejsce na pral/i); ma('piekarnik', /piekarnik/i, /bez piek|brak piek/i);
  ma('garaż', /garaż/i, /brak|bez garaż/i); ma('komórka lokatorska', /komórk\p{L}* lokat|\bpiwnic/iu, /brak|bez kom/i); ma('umeblowane', /umeblowan|w pełni wyposaż/i, /nieumeblowan|bez mebli/i); ma('osobna kuchnia', /(osobn|oddzieln|oddzieloną|widn)\p{L}* kuchni/iu);
  f.udogodnienia = u;
  return f;
}
