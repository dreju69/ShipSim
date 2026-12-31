Symulator manewrowy statku na modelu MMG, z mostkiem w przeglądarce. Nie trzeba instalować .NET.

**Zmiany w 2.0.2**

- **Planowanie trasy.** Przycisk „Trasa” na mapie: kliknięcia stawiają punkty zwrotu połączone linią, a każdy odcinek ma opisany kurs i odległość. Punkt można przeciągnąć, wstawić w środku trasy albo usunąć.
- **Track control.** „Płyń po trasie (TRACK)” albo klawisz T: autopilot sam prowadzi statek po trasie, wchodzi w zwrot z wyprzedzeniem i poprawia znos od wiatru i prądu. Prędkość nadal ustawia się telegrafem. Ruch sterem lub zmiana kursu wyłącza ten tryb.
- **Pławy, stawy i latarnie polskich akwenów są w programie** (dane OpenStreetMap), więc radar i widok 3D mają je od razu, bez czekania na serwer.
- **Radar śledzi też pławy, stawy i latarnie**, a przycisk „PKT LĄD” stawia punkt odniesienia na brzegu z namiarem, odległością, CPA i TCPA.
- **Deszcz i ulewa w widoku 3D:** smugi, krople na szybie mostka, ciemniejsze niebo i gorsza widzialność.
- **Prawdziwe, wypukłe fale** rosnące ze stanem morza, więcej piany i mocniejsze kołysanie, zależne od wielkości statku.
- Program nie otwiera się już na porcie 5080, gdy zajmuje go inny program.
- Napis podczas nagrywania to teraz „Zapis”. Usunięto dawny widok klasyczny.

Fizyka ruchu statku się nie zmieniła. Track control nie sprawdza lądu, głębokości ani innych statków na trasie.

**Który plik pobrać** (lista „Assets” poniżej)

| Komputer | Plik |
|---|---|
| Windows 10/11, 64 bity | `ShipSim-…-Windows.zip` |
| Mac z procesorem M1 lub nowszym | `ShipSim-…-macOS-Apple-Silicon.zip` |
| Mac z procesorem Intel | `ShipSim-…-macOS-Intel.zip` |

**Uruchomienie:** rozpakuj cały plik ZIP i kliknij dwukrotnie ShipSim. Symulator otworzy się w przeglądarce. Mapa wymaga internetu.

**Ostrzeżenie przy pierwszym uruchomieniu.** Program nie ma płatnego podpisu cyfrowego, więc system go zatrzyma:

- **Windows:** kliknij „Więcej informacji”, potem „Uruchom mimo to”.
- **macOS:** zamknij ostrzeżenie, otwórz Ustawienia systemowe > Prywatność i ochrona, przewiń do części „Ochrona” i kliknij „Otwórz mimo to”.

Dokładniejsza instrukcja jest w pliku `CZYTAJ.txt` w paczce. Jeśli macOS zapyta o dostęp do folderu, w którym leży ShipSim (np. Biurko lub Pobrane), wybierz „Pozwól”: tam zapisują się nagrania.

Program nie służy do nawigacji.
