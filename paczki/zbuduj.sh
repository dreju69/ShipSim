#!/usr/bin/env bash
# Buduje paczki do pobrania (bez potrzeby instalowania .NET u odbiorcy) do paczki/wynik.
#   paczki/zbuduj.sh 1.0.0 [win-x64 osx-arm64 osx-x64]
# Paczki macOS trzeba budować na macOS (codesign, ditto); Windows – na dowolnym systemie z programem zip.
set -euo pipefail
cd "$(dirname "$0")/.."
VER="${1:?podaj wersję, np. 1.0.0}"; shift
[ $# -gt 0 ] || set -- win-x64 osx-arm64 osx-x64
OUT="$PWD/paczki/wynik"; mkdir -p "$OUT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

for RID in "$@"; do
  PUB="$TMP/pub-$RID"
  dotnet publish src/ShipSimLive -c Release -r "$RID" --self-contained -o "$PUB" \
    -p:PublishSingleFile=true -p:DebugType=none -p:IsTransformWebConfigDisabled=true \
    -p:CompressionEnabled=false -p:Version="$VER"

  case "$RID" in
    win-x64)   NAME="ShipSim-$VER-Windows" ;;
    osx-arm64) NAME="ShipSim-$VER-macOS-Apple-Silicon" ;;
    osx-x64)   NAME="ShipSim-$VER-macOS-Intel" ;;
    *) echo "Nieznany system: $RID"; exit 1 ;;
  esac
  DIR="$TMP/$NAME"; mkdir -p "$DIR/licencje"
  cp LICENSE "$DIR/licencje/ShipSim_LICENSE.txt"
  cp THIRD_PARTY.md "$DIR/licencje/"
  # licencje środowiska .NET dołączonego do programu
  NUGET="$(dotnet nuget locals global-packages --list | sed 's/^[^:]*: //')"
  for PACK in microsoft.netcore.app microsoft.aspnetcore.app; do
    SRC="$(ls -d "${NUGET%/}/$PACK.runtime.$RID"/*/ | sort -V | tail -1)"
    find "$SRC" -maxdepth 1 \( -iname "LICENSE*" -o -iname "THIRD-PARTY*" \) | while read -r F; do cp "$F" "$DIR/licencje/${PACK}_$(basename "$F")"; done
  done

  rm -f "$OUT/$NAME.zip"
  if [ "$RID" = win-x64 ]; then
    cp "$PUB/ShipSimLive.exe" "$DIR/ShipSim.exe"
    cp -R "$PUB/wwwroot" "$PUB/statki" "$DIR/"
    # BOM i CRLF, żeby Notatnik pokazał polskie znaki i wiersze
    { printf '\xef\xbb\xbf'; sed -e "s/@WERSJA@/$VER/" -e 's/$/\r/' paczki/CZYTAJ_Windows.txt; } > "$DIR/CZYTAJ.txt"
    (cd "$TMP" && zip -qr "$OUT/$NAME.zip" "$NAME")
  else
    APP="$DIR/ShipSim.app/Contents"; mkdir -p "$APP/MacOS" "$APP/Resources"
    sed "s/@WERSJA@/$VER/g" paczki/Info.plist > "$APP/Info.plist"
    cp "$PUB/ShipSimLive" "$APP/MacOS/ShipSim"; chmod +x "$APP/MacOS/ShipSim"
    cp -R "$PUB/wwwroot" "$PUB/statki" paczki/ikona/ShipSim.icns "$APP/Resources/"
    sed "s/@WERSJA@/$VER/" paczki/CZYTAJ_macOS.txt > "$DIR/CZYTAJ.txt"
    # Podpis ad hoc całego pakietu (bez certyfikatu Apple). Bez niego macOS zgłasza „aplikacja uszkodzona”.
    codesign --force --sign - "$DIR/ShipSim.app"
    codesign --verify --deep --strict "$DIR/ShipSim.app"
    ditto -c -k --norsrc --keepParent "$DIR" "$OUT/$NAME.zip"
  fi
  find "$PUB" -maxdepth 1 -type f | sed 's/^/  opublikowano: /'
  ls -l "$OUT/$NAME.zip"
done
