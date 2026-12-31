# ShipSimLive – symulator manewrowy z interfejsem użytkownika

Aplikacja korzysta z biblioteki `src/ShipSim.Core` (model MMG).
Fizyka liczy się w C#; interfejs działa w przeglądarce, więc program uruchamia się tak samo
pod Windows i macOS.

## Uruchomienie

Visual Studio: otworzyć `ShipSimLive.csproj`, F5 – przeglądarka otworzy http://localhost:5080.
Wiersz poleceń (w folderze `src/ShipSimLive`):

    dotnet run                  symulator, potem otworzyć http://localhost:5080
    dotnet run -- --kontrola    kontrole przyrządu K0–K8, S1–S4, C1–C7, N1–N3 i próby standardowe statków (wynik: raport_kontrolny.txt)

Folder `ShipSimLive` musi leżeć obok `ShipSim.Core` (odwołanie do `..\ShipSim.Core`).

## Interfejs ShipSim 2027 (od grudnia 2026)

Strona główna `http://localhost:5080` to nowy mostek w stylu symulatorów pilotowych. Fizyka jest ta sama (serwer C#);
zmienił się tylko interfejs. Analiza nagrań (w tym samym stylu, z mapą ENC) jest pod `http://localhost:5080/analiza.html`.

- **Ekran ustawień:** statek, miejsce startu (lista albo kliknięcie na mapie), kurs i prędkość, wiatr, prąd,
  pora dnia, widzialność, stan morza, opady, liczba innych statków.
- **Mapa w stylu ENC:** kafelki OpenStreetMap przekolorowane na barwy ECDIS (dzień / zmierzch / noc), znaki
  nawigacyjne OpenSeaMap, statek w skali, linia kursu, wektor COG/SOG (6 min), prognoza ruchu na 3 min, ślad,
  cele AIS; orientacja północ / dziób / kurs u góry. **Bez głębokości – mapa nie nadaje się do nawigacji.**
- **Trasa i track control:** punkty zwrotu klikane na mapie, opis odcinków (kurs, odległość), prowadzenie statku po trasie – patrz niżej.
- **Radar (ARPA):** echa lądu z maski OSM, pławy z OpenStreetMap, inne statki, zakłócenia od fal i opadów,
  GAIN / SEA / RAIN, zakresy 0,25–24 Mm, H UP / N UP / C UP, EBL i VRM, wektory prawdziwe i względne, ślady,
  śledzenie celów z CPA/TCPA i alarmem; śledzenie pław, staw i latarni (bez alarmu) oraz ręczne punkty odniesienia na lądzie.
- **Osobne okna:** „⧉ Osobne okno” przenosi radar albo mapę do własnego okna przeglądarki (`okno.html`), które można postawić na innym
  monitorze; treść wypełnia całe okno. Panel jest przenoszony, nie kopiowany (`js/windows.js`): kod i stan zostają w oknie głównym,
  więc musi ono być otwarte. Każde okno rysuje się własnym zegarem klatek, dlatego radar i mapa działają także przy zasłoniętym oknie głównym.
- **Widok 3D (Three.js):** z mostka, ze skrzydeł, na rufę i z zewnątrz; lornetka; morze z wypukłymi falami, odbiciami, pianą i kilwaterem, cienie słońca, deszcz (smugi, krople na szybie, chmury, gorsza widzialność), ląd z mapy OSM
  jako płaska rzeźba z drzewami i zabudową, pławy ze światłami, inne statki ze światłami nawigacyjnymi, dzień / zmierzch / noc, mgła.
- **Przyrządy:** log dopplerowski (prędkość wzdłużna, poprzeczna dziobu i rufy), HDG / COG / SOG / STW / ROT / dryf,
  koło sterowe z suwakiem steru (35° L – 0 – 35° P), telegraf maszynowy (10 pozycji), kompas z autopilotem, wskaźnik prędkości kątowej,
  wskaźnik steru, wiatr pozorny; nagrywanie prób jak dotąd.

Co jest **tylko obrazem** (nie wpływa na fizykę): fale i kołysanie w 3D, zakłócenia radaru, ruch innych statków
(stała prędkość, omijanie lądu – bez modelu hydrodynamicznego). Fale w 3D mają wysokość znaczącą od 0 do 5 m dla stanów 0–6 i biegną z wiatrem;
kołysanie zależy od długości i szerokości statku, jest wzmocnione, żeby było widoczne, i nie wchodzi do nagrań. Kontakt z lądem i kolizja są tylko sygnalizowane.
Maska lądu powstaje z kolorów mapy OSM. Granice administracyjne, obszary chronione, strefy niebezpieczne i podpisy
na wodzie są z niej usuwane, ale mosty nad wodą nadal mogą dać fałszywy alarm.

Interfejs potrzebuje internetu (tile.openstreetmap.org, tiles.openseamap.org, a poza polskimi akwenami także overpass-api.de). Bez sieci działa
fizyka i przyrządy, ale mapa, ląd w 3D i echa lądu są puste. Biblioteka Three.js (licencja MIT) jest w `wwwroot/lib`.

Kod interfejsu: `wwwroot/index.html`, `style.css`, `js/` – `main.js` (całość i sterowanie), `chart.js` (mapa),
`radar.js`, `windows.js` (osobne okna radaru i mapy), `view3d.js`, `water.js` (morze, odbicia, piana, kilwater), `waves.js` (fale i kołysanie), `rain.js` (deszcz), `shipmodels.js` (modele 3D statków: ekran startowy i widok 3D), `trafficmodels.js` (modele statków obcych), `shippreview.js` (podgląd statku na ekranie startowym), `instruments.js`, `traffic.js`, `tiles.js` (kafelki i maska lądu), `seamarks.js` (znaki nawigacyjne), `route.js` (planowanie trasy),
`sim.js` (łączność z serwerem), `geo.js` (współrzędne). Punkt startu na mapie zna tylko interfejs – fizyka liczy
w metrach od punktu (0, 0), tak jak wcześniej.

## Statki

Dane statku są w plikach `statki/*.json`; wybiera się je z listy w nagłówku interfejsu.
Zmiana statku ustawia symulację od nowa; nagranie w toku jest przedtem zapisywane.

| Plik | Statek | Stan danych |
|---|---|---|
| `kvlcc2.json` | KVLCC2, zbiornikowiec 320 × 58 m, skala rzeczywista | wymiary, masy dodane, śruba, ster, R'0 i 16 pochodnych kadłuba zgodne ze źródłami (R'0 i pochodne: tab. 3, skala modelu); niepotwierdzone x'P oraz R'0 dla skali rzeczywistej |
| `kvlcc2_model_L7.json` | ten sam statek w konfiguracji badań modelowych (w_P0 = 0,40) | służy do porównania z opublikowanymi wynikami |
| `kcs.json` | KCS, kontenerowiec 230 × 32,2 m, skala rzeczywista | kadłub, śruba i ster ze źródeł podanych w pliku; C1, C2, część nadwodna i ruch wstecz założone |
| `kontenerowiec_150m.json` | kontenerowiec 150 × 22 m, zanurzenie 6–9 m, 6 stopni swobody | współczynniki ze wzorów i z KCS, reszta założona – [model_6dof.md](model_6dof.md) |
| `agath.json` i 10 innych zbiornikowców | zbiornikowce 92–168 m, zanurzenie zmienne, 6 stopni swobody | wymiary z kart statków, współczynniki ze wzorów i z KVLCC2, reszta założona – [statki_1.1.1.md](statki_1.1.1.md) |

Porównanie z publikacją (konfiguracja modelu L7, kontrola T w `raport_kontrolny.txt`):

| Próba | ShipSimLive | Symulacja autorów metody | Model swobodny |
|---|---|---|---|
| Cyrkulacja +35°: AD/L, DT/L | 3,13; 3,11 | 3,31; 3,36 | 3,25; 3,34 |
| Cyrkulacja −35°: AD/L, DT/L | 3,14; 3,10 | 3,26; 3,26 | 3,11; 3,08 |
| Zygzak 10/10: przeregulowania | 5,4°; 14,8° | 5,2°; 15,8° | 8,2°; 21,9° |
| Zygzak 20/20: przeregulowania | 12,0°; 17,3° | 10,9°; 16,8° | 13,7°; 14,8° |

Cyrkulacja wychodzi o 4–7 % ciaśniejsza niż w symulacji autorów metody. Przyczyna nie jest ustalona;
z danych kadłuba, śruby i steru niepotwierdzone pozostaje x'P.

### Dodanie statku

1. Skopiować `statki/kvlcc2.json` pod nową nazwą (litery, cyfry, `_`, `-`).
2. Wpisać dane. Klucze = pola struktury `ShipParams` (opis w `src/ShipSim.Core/Ship/ShipParams.cs`);
   współczynniki bezwymiarowe w konwencji MMG (siły przez ½ρLdU², momenty przez ½ρL²dU²); klucze zaczynające się od `_` to opis.
3. Wzmocnienia autopilota przeskalować czasem statku: `ApKd` = 2·L/U₀, `ApTi` = 7,5·L/U₀ (L w m, U₀ w m/s).
4. Odświeżyć stronę – statek pojawi się na liście. Plik z brakami jest na liście wyszarzony, z opisem brakujących pól.
5. `dotnet run -- --kontrola`: kontrola T liczy cyrkulację i zygzaki każdego statku z folderu – porównać z danymi tego statku.

Statek ze zmiennym zanurzeniem i 6 stopniami swobody: wzorem jest `kontenerowiec_150m.json` (blok `Form`, opis pól w `Ship/HullForm.cs`).

Kodu zmieniać nie trzeba. Ograniczenie: postać sił kadłuba jest stała (wielomiany MMG w v′, r′), więc dane
w innym zapisie (np. w funkcji kąta dryfu albo z członami |v|v) trzeba najpierw przeliczyć.

## Co jest zamodelowane

| Element | Model | Stan |
|---|---|---|
| Kadłub, śruba, ster | MMG, 3 stopnie swobody, RK4, krok 0,1 s | z etapu 1 |
| Przechył, przegłębienie, nurzanie | równania 6 DOF, tylko statki z blokiem `Form` | patrz model_6dof.md; bez falowania |
| Maszyna sterowa | ograniczenie prędkości 1,76°/s i wychylenia 35° | wg artykułu |
| Napęd | nastawa prędkości -> obroty (tablica samonapędu) -> narastanie obrotów 90 s | czas narastania założony |
| Autopilot | PID kursu z ograniczeniem steru | wzmocnienia przyjęte z góry |
| Prąd | jednorodny, stały: równania względem wody + znos w kinematyce | ścisłe dla takiego prądu |
| Wiatr | napór kwadratowy, współczynniki harmoniczne | powierzchnie i współczynniki szacunkowe |
| Ruch wstecz | kadłub odbity dziób-rufa, napór wstecz i ster opływany od rufy ze współczynnikami założonymi | model zastępczy, wynik jakościowy |
| Płytka woda | jednorodna głębokość; mnożniki współczynników MMG zależne od T/h: tabela pomiarowa z pliku statku, inaczej wzory Kijimy (1990) dla Y′v, Y′r, N′v, N′r i poprawka w_P0 (Rotteveel 2013, ograniczona do 0,6) | współczynniki wzorów do potwierdzenia w oryginale; masy dodane, opór i oddziaływanie kadłub–ster bez poprawki |

Czego nie ma: efektu brzegowego, głębokości zmiennej w przestrzeni, osiadania (squat), falowania, prądu zmiennego w przestrzeni,
holowników, sterów strumieniowych. Poniżej ok. 2 w po wodzie model MMG traci wiarygodność –
interfejs pokazuje wtedy ostrzeżenie. Przykład z kontroli K7: po zatrzymaniu maszyny przy wietrze 15 m/s
z 090° statek po 3 h dryfuje z prędkością ok. 0,65 w w kierunku ok. 190°, a nie z wiatrem (270°).
To skutek użycia wielomianów kadłuba daleko poza zakresem kątów dryfu, dla których je wyznaczono
(ok. 20°) – wyniku z tego zakresu nie należy interpretować.

## Ruch wstecz

Model MMG opisuje ruch naprzód. Ruch wstecz dodano jako **model zastępczy** – oddaje kierunki zjawisk, nie liczby:

- **Kadłub:** traktowany jak symetryczny dziób-rufa (ruch wstecz = ruch naprzód kadłuba odbitego). W części liniowej
  zgadza się to z modelem ujednoliconym Yoshimury i in. (MARSIM 2009), ale współczynniki pozostają te z ruchu naprzód.
- **Śruba:** przy obrotach wstecz napór = 0,6 naporu naprzód (`AsternThrustFactor`), obroty do 0,7 eksploatacyjnych
  (`AsternRpmFraction`). To nie jest charakterystyka czteroćwiartkowa śruby.
- **Ster:** opływany od rufy działa odwrotnie (rufa idzie w stronę wychylenia) ze skutecznością 0,7 (`AsternRudderFactor`);
  przy obrotach naprzód działa w strumieniu śruby także na statku stojącym i cofającym się.
- **Pominięto:** zarzucanie rufy przez śrubę pracującą wstecz, czas zatrzymania i przesterowania silnika.

Trzy współczynniki `Astern*` są w pliku statku i są założone, nie zmierzone. Wyniki kontroli K8 dla KVLCC2:
największa prędkość wstecz 8,0 w; droga hamowania z 15,5 w przy „cała wstecz” 10,1 L w 937 s; zwrot wstecz
daje się zatrzymać ręcznie sterem przeciwnym 35°, ale **autopilot (limit 20°) go nie opanowuje** – przy ruchu wstecz sterować ręcznie.

## Sterowanie

- **Kurs:** autopilot (kurs zadany, limit steru) albo ster ręczny (suwak: przeciąganie co 1°, kliknięcie na skali co 5°).
- **Prędkość:** nastawa od „cała wstecz” (wartości ujemne) do prędkości eksploatacyjnej statku; ustala obroty odpowiadające tej prędkości na wodzie spokojnej.
- **Środowisko:** wiatr (węzły, kierunek skąd), prąd (węzły, kierunek dokąd); zmiana w trakcie próby dozwolona.
- **Tempo:** ×1 … ×60. **Stan początkowy:** prędkość i kurs ruchu ustalonego.

Nastawy i zmiany środowiska wchodzą w życie na taktach co 0,5 s – tych samych, na których zapisuje się nagranie.

## Trasa i track control

Punkty zwrotu klika się na mapie (przycisk „Trasa”). Zapisują się w przeglądarce jako szerokość i długość. Geometrię liczy program
(`Sim/RoutePath.cs`, adres `/api/route/plan`): odcinki proste i łuk o zadanym promieniu styczny do obu odcinków. Gdy dwa łuki nie mieszczą się
na odcinku, promień maleje; poniżej 3 długości statku interfejs ostrzega. Kursy i odległości są liczone na płaszczyźnie lokalnej, tej samej, w której płynie statek.

Track control (`Sim/TrackControl.cs`) to pętla zewnętrzna wywoływana co 0,5 s. Ster dobiera dotychczasowy autopilot kursowy, a track control podaje mu kurs:

- kurs drogi brany z miejsca, do którego statek dopłynie po czasie `ApKd/ApKp + 0,75 L/U` (stąd wejście w zwrot przed łukiem),
- poprawka na odchylenie w bok: arctg(odchylenie / 5 L), najwyżej 45°,
- poprawka na znos od wiatru i prądu z trójkąta prądowego; znos jest mierzony tylko poza zwrotem.

Prędkości nie zmienia. Wyłącza go każda nastawa steru, kursu lub trybu, ruch wstecz i koniec trasy (autopilot trzyma wtedy kurs).
W nagraniu przebieg jest zapisany jako autopilot ze zmiennym kursem zadanym, więc format pliku się nie zmienił i nagranie daje się przeliczyć ponownie.
Kontrole N1–N3 płyną trasą ze zwrotami 40°, 90° i 60° każdym statkiem, na wodzie spokojnej oraz z wiatrem 12 m/s i prądem 1,5 w.
Trasa nie jest sprawdzana pod kątem lądu, głębokości ani innych statków.

## Nagrania

Przycisk „Nagrywaj” zapisuje próbę do `nagrania/<data>_<nazwa>.csv`: stan, ster i obroty, nastawy,
wiatr i prąd co 0,5 s. Pierwsze 19 kolumn (SI, pełna precyzja) wyznacza przebieg jednoznacznie;
(statki 6 DOF: format 4, dodatkowo zanurzenie w nagłówku i 6 kolumn na końcu wiersza)
dalsze kolumny powtarzają najważniejsze wielkości w stopniach i węzłach – do arkusza.

Folder wybiera `Recording/RecStore.cs`: w paczce `nagrania` obok programu (na macOS obok oryginalnego ShipSim.app, także gdy system
uruchamia go z tymczasowej kopii), a gdy zapis tam się nie uda lub program leży w folderze Aplikacje – `ShipSim/nagrania` w folderze
domowym. Lista obejmuje oba miejsca. Nowy start, zmiana statku, wyjście z mostka i zamknięcie programu zapisują nagranie w toku.

Strona `analiza.html`: tor na mapie ENC (te same kafelki i barwy co na mostku, sylwetki statku co 30 s – 5 min,
wektor COG, przyrządy w chwili kursora), suwak czasu i odtwarzanie (spacja, strzałki), wykresy ze wspólnym kursorem
(z głębokością, jeśli była ustawiona) oraz wskaźniki próby. Nowy interfejs zapisuje przy starcie położenie geograficzne
punktu (0,0) w nagłówku nagrania (`# poczatek_geo: lat=...; lon=...`); nagrania bez tego wiersza stawiane są w ostatnio
używanym miejscu i można je przenieść kliknięciem na mapie (zapamiętywane w przeglądarce). Fizyka położenia nie używa.

Wskaźniki próby: wysunięcie, przesunięcie
boczne, średnica taktyczna i ustalona, czasy do 90/180/360°. Przy każdym otwarciu program przelicza
nagranie ponownie od pierwszego wiersza i pokazuje różnicę względem zapisu. W nagłówku nagrania jest plik statku;
jeśli jego dane zmieniły się od czasu próby, kontrola pokaże niezgodność (dotyczy to nagrań sprzed 16 XI 2026 wieczorem,
bo wyporność KVLCC2 została poprawiona z 312 600 na opublikowane 312 622 m³).

## Układ kodu

    Program.cs                pętla czasu, adresy /api/..., uruchomienie
    statki/*.json             dane statków
    Sim/SimWorld.cs           cały stan symulacji i krok
    Sim/Autopilot.cs, Engine.cs, Orders.cs
    Sim/RoutePath.cs, TrackControl.cs  geometria trasy i prowadzenie po niej
    Recording/TrialFile.cs    zapis, odczyt, ponowne przeliczenie
    Recording/RecStore.cs     folder nagrań: obok programu albo zapasowy
    Recording/TrialAnalysis.cs wskaźniki próby
    SelfTest.cs, SelfTest6.cs, SelfTestTrack.cs  kontrole K0–K8, S1–S4, T, C1–C7 (6 DOF), N1–N3 (trasa)
    wwwroot/index.html, js/    interfejs ShipSim 2027 (mapa, radar, 3D, przyrządy)
    wwwroot/analiza.html, analiza.css, js/analysis.js  analiza nagrań na mapie ENC
    wwwroot/dane/znaki_pl.json znaki nawigacyjne polskich akwenów (tworzy je narzedzia/pobierz_znaki.mjs)

    ../ShipSim.Core/Environment/   wiatr, prąd, płytka woda

## Płytka woda

Głębokość wpisuje się w panelu Środowisko (0 = woda głęboka). Obowiązuje od najbliższego taktu i jest zapisywana
w nagraniu (ostatnia kolumna `glebokosc_m`, format 3; starsze nagrania odczytuje się jako wodę głęboką).
Interfejs pokazuje h/T, zapas wody pod stępką i liczbę Froude'a głębokościową Fr_h; powyżej 0,6 – ostrzeżenie.

Model zmienia tylko współczynniki statku (`src/ShipSim.Core/Environment/ShallowWater.cs`):

- **Tabela pomiarowa** (pierwszeństwo): w pliku statku klucz `"Shallow"`, np.
  `"Shallow": [ { "HOverT": 1.5, "Factors": { "Yv": 2.0, "Nr": 1.3 } }, { "HOverT": 1.2, "Factors": { "Yv": 4.0 } } ]` –
  mnożnik = wartość na płytkiej wodzie / wartość z pliku; interpolacja liniowa w T/h od mnożnika 1 na wodzie głębokiej.
  `"ShallowTableOnly": true` wyłącza wzory empiryczne.
- **Wzory empiryczne**: Kijima i in. (MARSIM 1990) dla Y′v, Y′r, N′v, N′r (wykładnik N′r z T/L zamiast 2T/L – tymczasowo, do sprawdzenia); w_P0 wg Rotteveela (2013) z ograniczeniem do 0,6.
  Współczynniki wzorów odczytano ze źródeł wtórnych – do potwierdzenia w oryginale.
- Zmiana obrotów nie jest przeliczana: ta sama nastawa daje na płytkiej wodzie mniejszą prędkość.

Kontrole S1-S4 (`--kontrola`): granica wody głębokiej, trend cyrkulacji z głębokością, tabela w pliku statku, nagranie.
