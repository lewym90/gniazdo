#!/usr/bin/env bash
# Instaluje (albo aktualizuje) serwer Gniazda obok istniejących aplikacji.
# Dodaje tylko: /opt/gniazdo (własny Node i kod), /var/lib/gniazdo (ogłoszenia i zdjęcia), /etc/gniazdo.env,
# użytkownika systemowego gniazdo, usługę gniazdo, polecenie gniazdo i własną trasę /etc/caddy/conf.d/gniazdo.caddy.
# Niczego innego nie zmienia. Przy błędzie trasy Caddy wycofuje ją.
# Uruchomienie (jako root): curl -fsSL https://raw.githubusercontent.com/lewym90/gniazdo/main/serwer/install.sh | bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1
DIR=/opt/gniazdo
DANE=/var/lib/gniazdo
ENVF=/etc/gniazdo.env

pytaj_o_haslo() {
  local H1 H2 O W=""
  if ! ( : </dev/tty ) 2>/dev/null; then
    echo "Nie mogę zapytać o hasło (brak terminala). Ustaw je poleceniem: gniazdo haslo"; return 0
  fi
  exec 3</dev/tty
  while :; do
    read -rsp "Wymyśl hasło do Gniazda (min. 4 znaki): " H1 <&3; echo
    [ "${#H1}" -ge 4 ] || { echo "Za krótkie, spróbuj jeszcze raz."; continue; }
    read -rsp "Wpisz je jeszcze raz: " H2 <&3; echo
    [ "$H1" = "$H2" ] && break
    echo "Hasła się różnią, spróbuj jeszcze raz."
  done
  if [ "${1:-}" = "zmiana" ]; then
    read -rp "Odłączyć wszystkie połączone urządzenia? Każde będzie musiało wpisać nowe hasło. (t/N): " O <&3
    [[ "$O" =~ ^[tT] ]] && W=--wyloguj-wszystkie
  fi
  exec 3<&-
  printf '%s' "$H1" | runuser -u gniazdo -- env GNIAZDO_DANE="$DANE" "$DIR/node/bin/node" --no-warnings "$DIR/app/ustaw-haslo.mjs" $W
}

main() {
[ "$(id -u)" -eq 0 ] || { echo "Uruchom jako root (sudo)."; exit 1; }
command -v caddy >/dev/null || { echo "STOP: ten skrypt wymaga działającego Caddy."; exit 2; }
CF=/etc/caddy/Caddyfile
grep -q 'conf.d' "$CF" || { echo "STOP: Caddyfile nie wczytuje conf.d. Nic nie zmieniam."; exit 2; }
IP=$(curl -4fsS https://api.ipify.org)
HOST="${IP//./-}.sslip.io"
WOLNE=$(df --output=avail -B1 / | tail -1)
[ "$WOLNE" -gt $((4 * 1024 * 1024 * 1024)) ] || { echo "STOP: na dysku jest mniej niż 4 GB wolnego. Nic nie zmieniam."; exit 2; }
mkdir -p "$DIR" "$DANE"

# --- port: raz wybrany zostaje w /etc/gniazdo.env ---
if [ -f "$ENVF" ] && grep -q '^PORT=' "$ENVF"; then PORT=$(grep '^PORT=' "$ENVF" | cut -d= -f2)
else
  PORT=19020
  while ss -ltnH "( sport = :$PORT )" | grep -q .; do PORT=$((PORT+1)); done
fi

case "$(uname -m)" in x86_64) ARCH=x64; ;;
  aarch64|arm64) ARCH=arm64; ;;
  *) echo "STOP: nieznany procesor $(uname -m)"; exit 2 ;; esac

# --- własny Node 24 (nie dotyka systemowego ani innych aplikacji) ---
NODE="$DIR/node/bin/node"
if [ ! -x "$NODE" ] || [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Pobieram Node.js 24 (tylko dla Gniazda)..."
  TMPN=$(mktemp -d)
  curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$TMPN/SUMS"
  FILE=$(grep -o "node-v[0-9.]*-linux-$ARCH.tar.xz" "$TMPN/SUMS" | head -1)
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/$FILE" -o "$TMPN/$FILE"
  (cd "$TMPN" && grep " $FILE\$" SUMS | sha256sum -c - >/dev/null) || { echo "STOP: suma kontrolna Node się nie zgadza."; exit 2; }
  rm -rf "$DIR/node"; mkdir -p "$DIR/node"
  tar -xJf "$TMPN/$FILE" -C "$DIR/node" --strip-components=1
  rm -rf "$TMPN"
fi
echo "Node: $("$NODE" -v)"

# --- czytanie zrzutów ekranu z Facebooka (tesseract); doinstalowywane tylko, jeśli go brak ---
if ! command -v tesseract >/dev/null || ! grep -qx pol <<<"$(tesseract --list-langs 2>/dev/null)"; then
  echo "Doinstalowuję czytanie tekstu ze zrzutów (inne aplikacje nic nie tracą)..."
  timeout 300 apt-get update -qq </dev/null >/dev/null 2>&1 || true
  timeout 600 apt-get install -y -qq --no-install-recommends tesseract-ocr tesseract-ocr-pol tesseract-ocr-eng </dev/null >/dev/null 2>&1 || echo "UWAGA: nie udało się. Zrzuty z Facebooka nie będą czytane, reszta działa."
fi

# --- przygotowanie zdjęcia do wiadomości WhatsApp (ffmpeg); doinstalowywane tylko, jeśli go brak ---
if ! command -v ffmpeg >/dev/null; then
  timeout 900 apt-get install -y -qq --no-install-recommends ffmpeg </dev/null >/dev/null 2>&1 || echo "UWAGA: brak ffmpeg, w wiadomościach będzie samo główne zdjęcie albo żadne."
fi

# --- kod serwera z GitHuba ---
echo "Pobieram najnowszą wersję Gniazda z GitHuba..."
TMP=$(mktemp -d)
curl -fsSL https://codeload.github.com/lewym90/gniazdo/tar.gz/main | tar -xz -C "$TMP"
rm -rf "$DIR/app"; mkdir -p "$DIR/app"
cp -r "$TMP"/gniazdo-main/serwer/. "$DIR/app/"
rm -rf "$TMP"

# --- konto systemowe i dane ---
id gniazdo >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$DANE" --shell /usr/sbin/nologin gniazdo
chown -R gniazdo:gniazdo "$DANE"; chmod 750 "$DANE"
# połączenie z Gońcem (jeśli ustawione poleceniem „gniazdo whatsapp”) zostaje
WA=$(grep -E '^GONIEC_(URL|KLUCZ)=' "$ENVF" 2>/dev/null || true)
( umask 077; printf 'PORT=%s\nGNIAZDO_DANE=%s\n%s\n' "$PORT" "$DANE" "$WA" > "$ENVF" )

cat > /etc/systemd/system/gniazdo.service <<EOF
[Unit]
Description=Gniazdo — ogłoszenia mieszkań w jednym miejscu
After=network-online.target
[Service]
User=gniazdo
Group=gniazdo
EnvironmentFile=$ENVF
WorkingDirectory=$DIR/app
ExecStart=$NODE --no-warnings $DIR/app/gniazdo.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DANE
ProtectHome=true
PrivateTmp=true
MemoryMax=500M
Nice=10
CPUWeight=40
IOWeight=40
[Install]
WantedBy=multi-user.target
EOF

# --- polecenie gniazdo ---
cat > /usr/local/bin/gniazdo <<EOF
#!/usr/bin/env bash
# Gniazdo — polecenia serwera. Uruchamiaj jako root.
set -euo pipefail
DIR=$DIR; DANE=$DANE
$(declare -f pytaj_o_haslo)
[ "\$(id -u)" -eq 0 ] || { echo "Uruchom jako root (sudo)."; exit 1; }
. $ENVF
case "\${1:-pomoc}" in
  stan)
    systemctl is-active --quiet gniazdo && echo "Usługa: działa" || echo "Usługa: NIE działa (gniazdo dziennik)"
    curl -fsS --max-time 10 "http://127.0.0.1:\$PORT/zdrowie"; echo
    echo "Zdjęcia: \$(du -sh \$DANE/zdjecia 2>/dev/null | cut -f1)   wolne na dysku: \$(df -h --output=avail / | tail -1 | tr -d ' ')" ;;
  haslo) pytaj_o_haslo zmiana ;;
  whatsapp)
    command -v goniec >/dev/null && [ -f /etc/goniec.env ] || { echo "Nie ma tu Gońca."; exit 1; }
    GP=\$(grep '^GONIEC_PORT=' /etc/goniec.env | cut -d= -f2)
    # tylko dwa polecenia samego Gońca: nowy kanał „gniazdo” albo nowy klucz do niego; innych kanałów nie rusza
    W=\$(goniec kanal gniazdo "Gniazdo" 2>&1 || true); K=\$(grep -oE 'gon_[A-Za-z0-9_-]+' <<<"\$W" | head -1 || true)
    if [ -z "\$K" ]; then W=\$(goniec klucz gniazdo 2>&1 || true); K=\$(grep -oE 'gon_[A-Za-z0-9_-]+' <<<"\$W" | head -1 || true); fi
    [ -n "\$K" ] || { echo "Goniec nie założył kanału:"; echo "\$W"; exit 1; }
    ( umask 077; { grep -vE '^GONIEC_|^\$' $ENVF; echo "GONIEC_URL=http://127.0.0.1:\$GP"; echo "GONIEC_KLUCZ=\$K"; } > $ENVF.nowy ); mv $ENVF.nowy $ENVF
    systemctl restart gniazdo
    if curl -fsS --max-time 90 -X POST "http://127.0.0.1:\$GP/wyslij" -H "Authorization: Bearer \$K" -H 'content-type: application/json' -d '{"tekst":"Tu Gniazdo. Będę pisać o nowych mieszkaniach."}' >/dev/null; then echo "Gotowe. W WhatsAppie masz grupę Gniazdo z pierwszą wiadomością."; else echo "Kanał jest, ale wiadomość nie wyszła. Sprawdź: goniec stan"; fi ;;
  aktualizuj) exec bash -c "curl -fsSL https://raw.githubusercontent.com/lewym90/gniazdo/main/serwer/install.sh | bash" ;;
  dziennik) journalctl -u gniazdo -n "\${2:-40}" --no-pager ;;
  odinstaluj)
    read -rp "Usunąć Gniazdo razem ze wszystkimi zapisanymi mieszkaniami? Wpisz TAK: " O
    [ "\$O" = "TAK" ] || { echo "Nic nie zmieniam."; exit 0; }
    systemctl disable --now gniazdo >/dev/null 2>&1 || true
    rm -f /etc/caddy/conf.d/gniazdo.caddy; systemctl reload caddy || true
    rm -rf /opt/gniazdo /var/lib/gniazdo /etc/gniazdo.env /etc/systemd/system/gniazdo.service
    systemctl daemon-reload; userdel gniazdo 2>/dev/null || true
    echo "Gniazdo usunięte. Reszta aplikacji bez zmian."; rm -f /usr/local/bin/gniazdo ;;
  *) cat <<'POMOC'
gniazdo stan          – czy działa, miejsce na dysku
gniazdo haslo         – zmiana hasła
gniazdo whatsapp      – powiadomienia o nowych mieszkaniach przez Gońca
gniazdo aktualizuj    – nowa wersja z GitHuba
gniazdo dziennik [n]  – ostatnie wpisy dziennika
gniazdo odinstaluj    – usuwa Gniazdo z serwera (gdy mieszkanie już znalezione)
POMOC
  ;;
esac
EOF
chmod 755 /usr/local/bin/gniazdo

# --- trasa w Caddy: tylko własny plik w conf.d ---
WC=/etc/caddy/conf.d/gniazdo.caddy
printf 'handle_path /gniazdo-api/* {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$PORT" > "$WC"
chown --reference="$CF" "$WC"; chmod 644 "$WC"
if ! caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1; then rm -f "$WC"; echo "STOP: Caddy nie przyjął trasy. Wycofałem ją, nic się nie zmieniło."; exit 2; fi

systemctl daemon-reload
systemctl enable gniazdo >/dev/null 2>&1
systemctl restart gniazdo
if ! systemctl reload caddy; then
  rm -f "$WC"; systemctl reload caddy 2>/dev/null || true
  echo "STOP: Caddy nie przeładował konfiguracji. Wycofałem trasę Gniazda, Twoje aplikacje działają jak wcześniej."
  journalctl -u caddy -n 3 --no-pager | cut -c1-200; exit 2
fi

sleep 3
echo
if curl -fsS --max-time 20 "https://$HOST/gniazdo-api/zdrowie" -o /tmp/gniazdo-zdrowie.json; then
  echo "Status: OK  $(cat /tmp/gniazdo-zdrowie.json)"
  if grep -q '"haslo":false' /tmp/gniazdo-zdrowie.json; then
    echo
    echo "=============================================="
    echo "  Teraz ustaw hasło do Gniazda."
    echo "  Litery nie będą widoczne przy wpisywaniu, to normalne."
    echo "=============================================="
    pytaj_o_haslo
  else
    echo "Hasło jest już ustawione. Zmienisz je poleceniem: gniazdo haslo"
  fi
else
  echo "Status: BŁĄD, https://$HOST/gniazdo-api/zdrowie nie odpowiada."
  journalctl -u gniazdo -n 15 --no-pager
fi
echo; echo "Twoje pozostałe aplikacje:"
for u in "https://$HOST/wir-api/zdrowie" "https://$HOST/lacznik-api/zdrowie" "https://$HOST/goniec-api/zdrowie" "https://$HOST/sygnal-api/zdrowie" "https://$HOST/midgard-api/zdrowie" \
         "https://$HOST/smart-home-push/health" "https://planer.$HOST/" "https://dom.$HOST/" "https://$HOST/nav-tts/" "https://$HOST/trendo-api/zdrowie"; do
  echo "  $(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$u")  $u"
done
echo; echo "Wolne miejsce na dysku: $(df -h --output=avail / | tail -1 | tr -d ' ')"
echo "Aplikacja: https://lewym90.github.io/gniazdo/"
echo; echo "GNIAZDO GOTOWE"
}
main </dev/null
