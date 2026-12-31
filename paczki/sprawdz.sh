#!/usr/bin/env bash
# Sprawdza gotową paczkę tak, jak używa jej odbiorca: rozpakowanie, start z innego folderu, strona, próba z nagraniem,
# odczyt nagrań, zapis zastępczy, drugie uruchomienie, zajęty port, zakończenie z przeglądarki.   paczki/sprawdz.sh <plik.zip>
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
# Folder z programem (na macOS ten, w którym leży ShipSim.app) i folder zapasowy. Na macOS dom jest tymczasowy, żeby nie ruszać nagrań użytkownika.
WIN=0; case "$(uname -s)" in MINGW*|MSYS*) WIN=1 ;; esac
APPDIR="$(dirname "$EXE")"; [ $WIN = 1 ] || { APPDIR="$(cd "$APPDIR/../../.." && pwd)"; export HOME="$T/dom"; mkdir -p "$HOME"; }
REC="$APPDIR/nagrania"; OLD="${USERPROFILE:-$HOME}/ShipSim/nagrania"
start() { (cd / && env -u DOTNET_ROOT "$EXE" "$@" </dev/null) & }
get()   { curl -fsS --noproxy '*' --max-time 10 "$@"; }
post()  { get -H 'Content-Type: application/json' -d "$2" "$1"; }
ok()    { echo "OK   $*"; }
wait_up() { for _ in $(seq 60); do get "$1/api/app" >/dev/null 2>&1 && return; sleep 0.5; done; echo "BŁĄD: brak odpowiedzi $1"; exit 1; }
wait_down() { for _ in $(seq 30); do get "$1/api/app" >/dev/null 2>&1 || return 0; sleep 0.5; done; echo "BŁĄD: program się nie zakończył"; exit 1; }

pole()  { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
json()  { node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(eval(process.argv[1]))' "$1"; }
nagraj() { post $U/api/rec/start "{\"name\":\"$1\"}"; post $U/api/sim '{"running":true,"timeScale":20}'; sleep 2; }
gotowe() { for _ in $(seq 20); do [ "$(get $U/api/app | json j.recPending)" = false ] && return; sleep 0.5; done; echo "BŁĄD: sprawdzanie folderu trwa"; exit 1; }

U=http://localhost:5080
start; P1=$!; wait_up $U; ok "start: $(get $U/api/app)"
get $U/ | grep -q 'ShipSim 2027'; get $U/js/main.js >/dev/null; get $U/lib/three.module.min.js >/dev/null; get $U/analiza.html >/dev/null; get $U/okno.html >/dev/null
[ "$(get $U/dane/znaki_pl.json | json 'j.znaki.length>500')" = true ]
ok "strona, pliki interfejsu i znaki nawigacyjne"
SHIPS="$(get $U/api/ships)"; for S in kcs kontenerowiec_150m kvlcc2 kvlcc2_model_L7 agath alvanith amaranth amazonith amethyst amonith amuleth apatyth_2004 apatyth_2024 aragonith azuryth; do grep -q "\"$S.json\"" <<<"$SHIPS"; done; ok "statki"
post $U/api/reset '{"speedKn":15,"headingDeg":0}'; post $U/api/rec/start '{"name":"test_paczki"}'
post $U/api/orders '{"mode":0,"rudderDeg":20}'; post $U/api/sim '{"running":true,"timeScale":20}'; sleep 3
get $U/api/state | cut -c1-160; echo
post $U/api/track '{"on":true,"points":[[1000,0],[9000,0],[9000,9000]],"radiusM":2000}' | grep -q true; sleep 1
[ "$(get $U/api/state | json 'j.track.on && j.mode===1')" = true ]; ok "track control"
start; P2=$!; wait $P2; ok "drugie uruchomienie nie tworzy drugiego serwera"

gotowe; get $U/api/app; echo
F="$(post $U/api/rec/stop '{}' | pole file)"; [ -s "$REC/$F" ]; ok "zapis obok programu: nagrania/$F"
get $U/api/rec/list | grep -q "$F"; [ "$(get "$U/api/rec/get?file=$F" | json 'j.t.length>50 && j.resimPosErr<0.01')" = true ]; ok "odczyt i odtworzenie nagrania"
nagraj test_nowy_start; F="$(post $U/api/reset '{"speedKn":8,"headingDeg":0}' | pole saved)"; [ -s "$REC/$F" ]; ok "nowy start zapisał nagranie w toku: $F"
nagraj test_zmiana_statku; F="$(post $U/api/ship/select '{"file":"kcs.json"}' | pole saved)"; grep -q 'plik_statku: kvlcc2.json' "$REC/$F"; ok "zmiana statku zapisała nagranie w toku: $F"
mkdir -p "$OLD"; cp "$REC/$F" "$OLD/20200101_000000_test_stare.csv"
get $U/api/rec/list | grep -q 20200101_000000_test_stare; get "$U/api/rec/get?file=20200101_000000_test_stare.csv" >/dev/null; rm "$OLD/20200101_000000_test_stare.csv"; ok "nagrania z dawnego folderu są na liście"
nagraj test_zakonczenie
F="$(post $U/api/quit '{"quit":true}' | pole file)"
wait $P1; wait_down $U
[ -s "$REC/$F" ]; ok "zakończenie zapisało nagranie $F ($(wc -l < "$REC/$F") wierszy)"

if [ $WIN = 0 ]; then
  N0=$(ls "$REC" | wc -l)
  for SYG in TERM HUP; do start; P=$!; wait_up $U; gotowe; nagraj "test_$SYG"; pkill -$SYG -f "^$EXE"; wait $P || true; wait_down $U; done
  [ $(ls "$REC" | wc -l) = $((N0 + 2)) ]; ok "zamknięcie przez system zapisało nagranie"
  mv "$REC" "$T/nagrania_z_proby"; chmod a-w "$APPDIR"
  start; P=$!; wait_up $U; gotowe; get $U/api/app | grep -q 'Nie można zapisywać'; nagraj test_zapas
  F="$(post $U/api/quit '{"quit":true}' | pole file)"; wait $P; chmod u+w "$APPDIR"; [ -s "$OLD/$F" ]; ok "folder tylko do odczytu -> $OLD/$F"
fi

node -e 'require("http").createServer((q,r)=>r.end("inny program")).listen(5080,"127.0.0.1")' & N=$!
for _ in $(seq 40); do get http://127.0.0.1:5080/ 2>/dev/null | grep -q "inny program" && break; sleep 0.5; done
get http://127.0.0.1:5080/ | grep -q "inny program"
start; P3=$!; wait_up http://localhost:5081; ok "port 5080 zajęty -> 5081"
post http://localhost:5081/api/quit '{"quit":true}' >/dev/null; wait $P3; kill $N; wait $N 2>/dev/null || true
# inny program na wszystkich adresach (*:5080) – tak nasłuchuje np. EcdisSim
node -e 'require("http").createServer((q,r)=>r.end("inny program")).listen(5080)' & N=$!
for _ in $(seq 40); do get http://127.0.0.1:5080/ 2>/dev/null | grep -q "inny program" && break; sleep 0.5; done
start; P3=$!; wait_up http://localhost:5081; get http://localhost:5080/ | grep -q "inny program"; ok "port *:5080 zajęty -> 5081"
post http://localhost:5081/api/quit '{"quit":true}' >/dev/null; wait $P3; kill $N
ok "wszystko"
