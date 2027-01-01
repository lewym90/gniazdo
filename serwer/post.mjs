// Gniazdo — post ze zrzutu albo wklejony: który kawałek ekranu jest ogłoszeniem, dom czy mieszkanie, jaka miejscowość.

// ---------- na zrzucie widać zwykle też końcówkę posta wyżej i początek posta niżej ----------
const PASEK = /lubi[eęą] to!?.{0,12}(dodaj )?(komentarz|udost[eęą]pnij)|dodaj komentarz.{0,14}udost[eęą]pnij|\blike\b.{0,8}\bcomment\b/i;
const LICZNIK = /^.{0,12}\d+ (komentarz\w*|udost[eę]pnie\w*)( .*)?$/i;
const AUTOR = /^.{2,70}?\s?[-–—·•:*»«.+]\s?(?:\d{1,2} (?:sty|lut|mar|kwi|maj|cze|lip|sie|wrz|pa[zź]|lis|gru)\p{L}{0,9}\.?(?: 20\d\d)?(?: o \d{1,2}:\d\d)?|\d{1,2} ?(?:min|godz|g|dni|dzie[nń]|tyg)\p{L}{0,7}\.?|wczoraj(?: o \d{1,2}:\d\d)?)(?:\s?[^\p{L}\d\s]?\s?.{0,3})$/iu;
const NIE_AUTOR = /woln[eya]|dost[eę]pn|\bod\b|\bdo\b|wprowadz|termin|kaucj|cen[ay]|\bzł\b|m2|m²|umow|remont|odbi[oó]r/i;
const SLOWA = [/\bcen[aęy]\b|koszt|\bprice\b|стоимость|ціна|оренда|аренд/i, /\d ?(zł|pln|zl|злот|зл)(?!\p{L})/iu, /\d ?(m2|m²|m\?|mkw|м2|м²|sqm)/iu, /pok[oó][ji]|sypialni|\broom|комнат|кімнат/i, /mieszkani|apartament|kawalerk|квартир|\bflat\b/i, /(?<!\p{L})dom(u|ek)?(?!\p{L})|bliźniak|szeregow/iu, /sprzeda|wynaj|for rent|сда[её]тся|здається/i, /kaucj|deposit|depozyt|залог|депозит/i, /czynsz|media|opłat/i, /działk/i, /balkon|taras|ogr[oó]d|garaż|parking|piętr/i, /ul\.|osiedl|os\./i, /(?<!\d)[4-8]\d{2}[ -]?\d{3}[ -]?\d{3}(?!\d)/];
const punkty = (t) => SLOWA.reduce((a, r) => a + (r.test(t) ? 1 : 0), 0);
// ktory: numer zrzutu, ile: z ilu. Na dalszych zrzutach ogłoszenie ciągnie się od samej góry.
export function wybierzPost(tekst, ktory = 0, ile = 1) {
  const cz = [[]]; for (const l of String(tekst).split('\n')) { const s = l.trim(); if (PASEK.test(s)) { cz.push([]); continue; } if (AUTOR.test(s) && !NIE_AUTOR.test(s)) { const p = cz.at(-1); while (p.length && !p.at(-1).trim()) p.pop(); if (p.length) p.pop(); cz.push(['\u0001']); continue; } if (LICZNIK.test(s)) continue; cz.at(-1).push(l.replace(/ Wyślij wiadomość\s*$/i, '')); } // linia nad autorem to nazwa grupy
  const w = cz.map((x) => x.join('\n').trim()).filter(Boolean).map((x) => { const t = x.replace('\u0001', '').trim(); return { t, p: punkty(t) && punkty(t) + (x[0] === '\u0001' ? 2 : 0) }; }).filter((x) => x.t); /* post widoczny od autora jest cały, ten nad nim jest ucięty */ if (w.length < 2) return w[0]?.t || ''; const naj = Math.max(...w.map((x) => x.p)); if (naj < 2) return w.map((x) => x.t).join('\n');
  if (ktory > 0 && w[0].p >= 1) return w[0].t; if (ile > 1 && ktory === 0) { const o = w.at(-1); if (o.p >= 2) return o.t; } return w.find((x) => x.p === naj).t;
}

// ---------- dom czy mieszkanie ----------
export function typZTresci(t) {
  t = String(t).trim(); const dom = /(?<!(w|do|od) )(?<!\p{L})(dom(?:u|ek)?(?= (?:w |na |o |z |do |pod |k|od |po |piętr|parter|wolno|jedno|dwu|i |\d|,)|[,.!:\n]|$)|bliźniak\p{L}*|szeregow(?:iec|ca|iec|ka)|segment(?= (?:w|na|skraj|środk)))(?! (?:kultury|pracy|studenc|opieki|handlow|seniora))/iu.exec(t), mie = /mieszka(?:nie|nia|nko)(?!ńc)|kawalerk|apartament(?!owc)|\bM[2-5]\b|квартир|\bflat\b/iu.exec(t);
  if (!dom) return 'mieszkanie'; return !mie || dom.index < mie.index ? 'dom' : 'mieszkanie';
}

// ---------- miejscowość pod Krakowem ----------
const OKOLICE = 'Modlniczka|Modlnica|Zielonki|Zabierzów|Balice|Rząska|Bolechowice|Liszki|Kryspinów|Czernichów|Mników|Skawina|Radziszów|Wola Radziszowska|Mogilany|Świątniki Górne|Libertów|Siepraw|Wieliczka|Niepołomice|Kłaj|Gdów|Biskupice|Dobczyce|Myślenice|Michałowice|Węgrzce Wielkie|Węgrzce|Słomniki|Kocmyrzów|Luborzyca|Igołomia|Wawrzeńczyce|Jerzmanowice|Krzeszowice|Bochnia|Proszowice|Kalwaria Zebrzydowska|Wadowice|Limanowa|Nowy Targ|Zakopane|Oświęcim|Olkusz|Chrzanów|Trzebinia|Śledziejowice|Czarnochowice|Kokotów|Staniątki|Podłęże|Tomaszowice|Giebułtów|Trojanowice|Bibice|Batowice|Raciborowice|Karniowice|Rudawa|Brzoskwinia|Morawica|Kaszów|Rączna|Jeziorzany|Zelków|Włosań|Kulerzów|Wrząsowice|Ochojno|Golkowice|Sygneczów|Koźmice|Raciborsko|Siercza|Sułków|Strumiany|Szczyrzyc|Jodłownik|Wielka Wieś|Szyce|Iwanowice|Więcławice|Książniczki|Masłomiąca|Korzkiew|Owczary|Januszowice|Bosutów|Dziekanowice|Baranówka|Goszcza|Cianowice|Smardzowice|Minoga'.split('|');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// odmiana wystarczająca do rozpoznania: Skawina, w Skawinie, Wieliczce, Zabierzowie, Bolechowicach
const odmiany = (n) => n.split(' ').map((x) => /ice$|yce$/.test(x) ? esc(x.slice(0, -1)) + '(?:e|ach|om)?' : /ka$/.test(x) ? esc(x.slice(0, -2)) + '(?:ka|ki|ce|kę|ką)' : /ów$/.test(x) ? esc(x.slice(0, -2)) + '(?:ów|owa|owie|owem)' : /owa$|ska$|ka$/.test(x) ? esc(x.slice(0, -1)) + '(?:a|ej|ą|ie)' : /ia$/.test(x) ? esc(x.slice(0, -2)) + '(?:ia|i|ię|ią)' : /a$/.test(x) ? esc(x.slice(0, -1)) + '(?:a|y|i|ie|ę|ą|ze)' : /[oey]$/.test(x) ? esc(x.slice(0, -1)) + '(?:o|e|y|a|ie|u|ego|em|ym|iu|ach|i)' : /i$/.test(x) ? esc(x.slice(0, -1)) + '(?:i|ach|)' : esc(x) + '(?:u|a|em|ie|iu)?').join(' ');
const WZORY = OKOLICE.map((n) => [n, new RegExp(`(?<!\\p{L})${odmiany(n)}(?!\\p{L})`, 'gu')]);
const TYLKO_OBOK = /(blisko|pobliżu|obok|koło|niedaleko|kierun\p{L}*|okolic\p{L}*|dojazd\p{L}*|tras\p{L}*|minut\p{L}*|km|min|do|od|ul\.?|ulic\p{L}*|al\.|drog\p{L}*)( \p{L}{1,3})?\s*$/iu;
// „w Szczyrzycu” → Szczyrzyc, „w Bolechowicach” → Bolechowice; właściwą formę potwierdza mapa
const mianowniki = (x) => [...new Set([x, ...(/ach$/.test(x) ? [x.slice(0, -3) + 'e', x.slice(0, -3) + 'i', x.slice(0, -3) + 'y'] : []), ...(/owie$/.test(x) ? [x.slice(0, -4) + 'ów', x.slice(0, -2)] : []), ...(/cu$|gu$|ku$|chu$|lu$|rzu$|żu$|szu$/.test(x) ? [x.slice(0, -1)] : []), ...(/ce$/.test(x) ? [x.slice(0, -2) + 'ka'] : []), ...(/ej$/.test(x) ? [x.slice(0, -2) + 'a'] : []), ...(/ie$/.test(x) ? [x.slice(0, -2), x.slice(0, -2) + 'a', x.slice(0, -2) + 'o', x.slice(0, -1)] : []), ...(/ym$/.test(x) ? [x.slice(0, -2) + 'e', x.slice(0, -1)] : []), ...(/u$/.test(x) ? [x.slice(0, -1), x.slice(0, -1) + 'e'] : [])])];
const ladnie = (s) => s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (x) => x.toUpperCase()) : s;
export function miejscowoscZ(tekst) {
  const t = String(tekst), N = '(\\p{Lu}\\p{L}{2,}(?:[ -]\\p{Lu}\\p{L}{2,})?)'; const proby = []; let gmina = null, m; const dodaj = (...x) => { for (const y of x) if (y && !/^(Krak[oó]w|Powiat|Gmina|Dom|Cena|Ładn\p{L}*|Piękn\p{L}*)/iu.test(y) && !proby.includes(y)) proby.push(y); };
  const g = new RegExp(`(?:gminie|gmina|gminy|gm\\.) ${N}`, 'u').exec(t); if (g) gmina = g[1];
  m = new RegExp(`${N},? (?:\\(?pow(?:iat|\\.)|\\(?gm(?:ina|\\.))`, 'u').exec(t); if (m) dodaj(m[1].split(' ').length > 1 && !OKOLICE.includes(m[1]) ? m[1] : m[1]);
  m = new RegExp(`(?<!\\p{L})(?:[Ww]e?|[Mm]iejscowoś\\p{L}*:?|[Ll]okalizacja:?) (?:\\p{Ll}+ ){0,2}?${N},? ?\\(?(?:w )?(?:gmin|gm\\.|powie|powia)`, 'u').exec(t); if (m) dodaj(...mianowniki(m[1]));
  const krk = /krak[oó]w/i.test(t.replace(/(?:pod|koło|k\.|blisko|od|do|obok|okolice?|niedaleko|granic\p{L}*|centrum|powiat|z) krak\p{L}*|krakowski\p{L}*/giu, ''));
  if (!krk || proby.length) { let naj = null; for (const [n, r] of WZORY) for (const x of t.matchAll(r)) if (!TYLKO_OBOK.test(t.slice(Math.max(0, x.index - 26), x.index)) && (!naj || x.index < naj.i)) { naj = { n, i: x.index }; break; } if (naj) { dodaj(naj.n); } }
  m = /(?:^|\n)[^\n\p{L}]{0,6}\d[\d ]{2,10} ?(?:\p{Lu}{3}|zł) ?[-–·•:] ?(\p{Lu}[\p{L} -]{2,30}?),/u.exec(t); if (m && !/^krak/i.test(m[1])) { const x = m[1].toLowerCase(); dodaj(ladnie(gmina && gmina.toLowerCase().replace(/ł/g, 'l') === x.replace(/ł/g, 'l') ? gmina : m[1])); } // podpis pod ofertą z Marketplace
  if (gmina && !proby.length) dodaj(...mianowniki(gmina)); return proby.length ? { nazwa: proby[0], proby: proby.slice(0, 7), gmina: gmina && gmina !== proby[0] ? gmina : null } : null;
}
