# ShipSim – symulator manewrowy statku

Symulator ruchu statku na modelu matematycznym MMG (3 stopnie swobody, a dla większości statków 6) z mostkiem w przeglądarce:
mapa w barwach ENC, radar z ARPA, widok 3D i przyrządy nawigacyjne. Obliczenia wykonuje program w C# (.NET 10),
więc działa tak samo na Windows i macOS.

*English: a ship manoeuvring simulator based on the MMG model (3-DOF, most ships in 6-DOF), with a C# physics core and a browser-based
bridge (ENC-style chart, ARPA radar, 3D view, instruments). The interface and documentation are in Polish.*

> **Program nie służy do nawigacji.** Mapa nie zawiera głębokości, a część danych statków jest przyjęta szacunkowo
> (patrz „Ograniczenia”).

## Pobranie gotowego programu

Na stronie [Releases](https://github.com/dreju69/ShipSim/releases/latest) są paczki dla Windows (64 bity) i macOS
(Apple Silicon oraz Intel). Nie trzeba instalować .NET: wystarczy rozpakować plik ZIP i uruchomić ShipSim.
Paczki nie mają płatnego podpisu cyfrowego, więc system ostrzega przy pierwszym uruchomieniu – co wtedy zrobić,
opisuje plik `CZYTAJ.txt` w paczce. Nagrania trafiają do folderu `nagrania` obok programu,
a gdy nie wolno tam pisać – do `ShipSim/nagrania` w folderze użytkownika.

## Uruchomienie z kodu źródłowego

Potrzebny jest [.NET SDK 10](https://dotnet.microsoft.com/download) i dostęp do internetu (kafelki mapy, znaki nawigacyjne).

    cd src/ShipSimLive
    dotnet run

Potem otworzyć <http://localhost:5080>. Kontrole poprawności obliczeń, bez interfejsu:

    dotnet run -- --kontrola

Wynik kontroli z chwili publikacji: [docs/raport_kontrolny.txt](docs/raport_kontrolny.txt).

## Co umie

- cyrkulacje, zygzaki i dowolne manewry ze sterem ręcznym albo autopilotem,
- wiatr, prąd jednorodny i płytka woda o stałej głębokości,
- ruch wstecz (model zastępczy – oddaje kierunki zjawisk, nie liczby),
- nagrywanie prób do CSV i ich analiza: wysunięcie, średnica taktyczna, tor na mapie, wykresy,
- planowanie trasy na mapie (punkty zwrotu, kursy, odległości) i track control: autopilot prowadzi statek po trasie,
- inne statki, radar ze śledzeniem statków, pław i punktów na lądzie (CPA/TCPA), pora dnia, mgła, deszcz i fale jako obraz,
- radar i mapa w osobnych, skalowalnych oknach: praca na jednym, dwóch albo trzech monitorach,
- obracający się model 3D wybranego statku na ekranie startowym (uproszczony, z wymiarów statku).

Statki: KVLCC2 (zbiornikowiec, skala rzeczywista i konfiguracja modelu L7) oraz KCS (kontenerowiec).
Kontenerowiec 150 × 22 m ma model 6 stopni swobody i zanurzenie wybierane od 6 do 9 m: [docs/model_6dof.md](docs/model_6dof.md).
Jedenaście zbiornikowców chemikaliowców od 92 do 168 m (Agath, Alvanith, Amaranth, Amazonith, Amethyst, Amonith, Amuleth,
dwa statki Apatyth, Aragonith, Azuryth) też ma 6 stopni swobody i zmienne zanurzenie: [docs/statki_1.1.1.md](docs/statki_1.1.1.md).
Własny statek dodaje się jako plik JSON w `src/ShipSimLive/statki/`, bez zmian w kodzie.

## Ograniczenia

- Dla KVLCC2 opór R′0 i 16 pochodnych kadłuba to wartości dla skali modelu (Yasukawa i Yoshimura 2015, tab. 3;
  zgodność sprawdzona 13 XII 2026). **Niepotwierdzone** są x′P = −0,48 oraz użycie tego samego R′0 w skali rzeczywistej.
  Cyrkulacja w konfiguracji modelu L7 wychodzi o 4–7 % ciaśniejsza niż w symulacji autorów metody.
- Kontenerowiec 150 m to statek typowy dla swoich wymiarów, a nie konkretna jednostka: współczynniki pochodzą ze wzorów i z KCS,
  a prędkość, C_B, śruba, ster i położenie środka ciężkości są założone. Nie porównano go z próbami rzeczywistego statku.
- Zbiornikowce od 92 do 168 m mają prawdziwe wymiary, ale współczynniki pochodzą ze wzorów i z KVLCC2, a część danych jest założona.
  Nie porównano ich z próbami rzeczywistych statków, a wpływ płytkiej wody jest dla części z nich prawdopodobnie zaniżony.
- Część nadwodna statków, narastanie obrotów i współczynniki ruchu wstecz są założone.
- Współczynniki wzorów dla płytkiej wody odczytano ze źródeł wtórnych.
- Poniżej ok. 2 węzłów po wodzie model MMG traci wiarygodność.

Każdy plik statku ma pola `_zrodlo`, `_potwierdzone`, `_zalozone`, które mówią, skąd pochodzą liczby.
Pełny opis modelu: [docs/opis_techniczny.md](docs/opis_techniczny.md).

## Układ

    src/ShipSim.Core     model matematyczny: kadłub, śruba, ster, wiatr, prąd, płytka woda, całkowanie RK4
    src/ShipSimLive      serwer lokalny, interfejs (wwwroot), dane statków, nagrania, kontrole
    narzedzia            skrypt pobierający znaki nawigacyjne z OpenStreetMap
    paczki               budowanie i sprawdzanie paczek do pobrania
    docs                 opis techniczny i raport kontrolny

## Źródła i licencje obce

Wykaz bibliotek, serwisów mapowych i publikacji: [THIRD_PARTY.md](THIRD_PARTY.md).

## Licencja

Kod ShipSim: [MIT](LICENSE), © 2026 Andrzej Bąk. Plik znaków nawigacyjnych `wwwroot/dane/znaki_pl.json` to dane OpenStreetMap na licencji ODbL. Zasoby innych autorów zachowują własne licencje (patrz wyżej).
