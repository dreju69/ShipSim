#!/usr/bin/env bash
# Sprawdza gotową paczkę tak, jak używa jej odbiorca: rozpakowanie, start z innego folderu, strona, próba z nagraniem,
# drugie uruchomienie, zajęty port, zakończenie z przeglądarki.   paczki/sprawdz.sh <plik.zip>
set -euo pipefail
ZIP="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
T="$(mktemp -d)/Folder ze spacją i ąę"; mkdir -p "$T"; cd "$T"
case "$(uname -s)" in
  Darwin) ditto -x -k "$ZIP" . ;;
  MINGW*|MSYS*) powershell -NoProfile -Command "Expand-Archive -LiteralPath '$(cygpath -w "$ZIP")' -DestinationPath '$(cygpath -w "$T")'" ;;
  *) unzip -q "$ZIP" ;;
esac
EXE="$(find "$T" \( -name ShipSim.exe -o -path '*/MacOS/ShipSim' -o -name ShipSim -type f \) | head -1)"
export SHIPSIM_BEZ_PRZEGLADARKI=1
start() { (cd / && env -u DOTNET_ROOT "$EXE" "$@" </dev/null) & }
get()   { curl -fsS --noproxy '*' --max-time 10 "$@"; }
post()  { get -H 'Content-Type: application/json' -d "$2" "$1"; }
ok()    { echo "OK   $*"; }
wait_up() { for _ in $(seq 60); do get "$1/api/app" >/dev/null 2>&1 && return; sleep 0.5; done; echo "BŁĄD: brak odpowiedzi $1"; exit 1; }
wait_down() { for _ in $(seq 30); do get "$1/api/app" >/dev/null 2>&1 || return 0; sleep 0.5; done; echo "BŁĄD: program się nie zakończył"; exit 1; }

U=http://localhost:5080
start; P1=$!; wait_up $U; ok "start: $(get $U/api/app)"
get $U/ | grep -q 'ShipSim 2027'; get $U/js/main.js >/dev/null; get $U/lib/three.module.min.js >/dev/null; get $U/analiza.html >/dev/null
ok "strona i pliki interfejsu"
SHIPS="$(get $U/api/ships)"; for S in kcs kontenerowiec_150m kvlcc2 kvlcc2_model_L7 agath alvanith amaranth amazonith amethyst amonith amuleth apatyth_2004 apatyth_2024 aragonith azuryth; do grep -q "\"$S.json\"" <<<"$SHIPS"; done; ok "statki"
post $U/api/reset '{"speedKn":15,"headingDeg":0}'; post $U/api/rec/start '{"name":"test_paczki"}'
post $U/api/orders '{"mode":0,"rudderDeg":20}'; post $U/api/sim '{"running":true,"timeScale":20}'; sleep 3
get $U/api/state | cut -c1-160; echo
start; P2=$!; wait $P2; ok "drugie uruchomienie nie tworzy drugiego serwera"
F="$(post $U/api/quit '{"quit":true}' | sed 's/.*"file":"\([^"]*\)".*/\1/')"
wait $P1; wait_down $U
HOME_DIR="${USERPROFILE:-$HOME}"; [ -s "$HOME_DIR/ShipSim/nagrania/$F" ]
grep -qv '^#' "$HOME_DIR/ShipSim/nagrania/$F"; ok "zakończenie zapisało nagranie $F ($(wc -l < "$HOME_DIR/ShipSim/nagrania/$F") wierszy)"

node -e 'require("http").createServer((q,r)=>r.end("inny program")).listen(5080,"127.0.0.1")' & N=$!
for _ in $(seq 40); do get http://127.0.0.1:5080/ 2>/dev/null | grep -q "inny program" && break; sleep 0.5; done
get http://127.0.0.1:5080/ | grep -q "inny program"
start; P3=$!; wait_up http://localhost:5081; ok "port 5080 zajęty -> 5081"
post http://localhost:5081/api/quit '{"quit":true}' >/dev/null; wait $P3; kill $N
rm -f "$HOME_DIR/ShipSim/nagrania/$F"
ok "wszystko"
