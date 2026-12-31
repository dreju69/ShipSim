# Zasoby innych autorów

## Biblioteka dołączona do repozytorium

- **Three.js** (`src/ShipSimLive/wwwroot/lib/three.module.min.js`), © 2010–2024 three.js authors, licencja MIT –
  tekst w `src/ShipSimLive/wwwroot/lib/three.LICENSE`.

## Dane dołączone do repozytorium

- **Znaki nawigacyjne polskich akwenów** (`src/ShipSimLive/wwwroot/dane/znaki_pl.json`): wyciąg z OpenStreetMap,
  © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licencja [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  Plik tworzy skrypt `narzedzia/pobierz_znaki.mjs`; data danych jest w pliku. Licencja MIT programu go nie obejmuje.

## Dane pobierane w czasie działania (nie ma ich w repozytorium)

- Mapa: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Kafelki standardowe podlegają
  [zasadom korzystania](https://operations.osmfoundation.org/policies/tiles/); przy intensywnym lub zbiorowym użyciu
  trzeba zmienić adres w `wwwroot/js/tiles.js` na własny serwer kafelków.
- Znaki nawigacyjne: [OpenSeaMap](https://www.openseamap.org/) oraz, poza polskimi akwenami, dane OpenStreetMap przez Overpass API.
- Podkłady do wyboru: styl HOT (OpenStreetMap France) i [OpenTopoMap](https://opentopomap.org/) (CC-BY-SA).

## Dane statków

- Wymiary i nośność jedenastu zbiornikowców: karty statków na stronie [unibaltic.pl](https://www.unibaltic.pl/). Dane uzupełniające:
  scheepvaartwest.be, polandatsea.com, ship-photos.de, shipnext.com. W repozytorium są same liczby, bez kart, zdjęć i znaków armatora.
  Projekt nie jest związany z armatorem.

## Publikacje, z których pochodzą dane i wzory

Repozytorium zawiera same wartości liczbowe i wzory, bez tekstów i rysunków z publikacji.

- Yasukawa H., Yoshimura Y., *Introduction of MMG standard method for ship maneuvering predictions*,
  J. Mar. Sci. Technol. 20 (2015) 37–52 – model MMG, KVLCC2.
- Dai K., Li Y., Polish Maritime Research 2019 nr 4 – dane i wyniki porównawcze KVLCC2.
- Kołodziej R., Hoffmann P., Polish Maritime Research 2(110) 2021, 46–53 – KCS.
- SIMMAN 2020, Case 3.2 (MARIN) – charakterystyka śruby KCS.
- Taimuri G. i in., Ocean Engineering 218 (2020) 108103 – równania 6 DOF, wzory na masy dodane, pochodne kadłuba i płytką wodę.
- Fossen T.I., Fjellstad O.E., J. Mathematical Modelling of Systems 1 (1995) – równania ruchu w 6 stopniach swobody.
- Kijima K. i in., MARSIM & ICSM 90; Rotteveel E., praca magisterska, TU Delft 2013 – płytka woda.
