Symulator manewrowy statku na modelu MMG, z mostkiem w przeglądarce. Nie trzeba instalować .NET.

**Zmiany w 1.1.2**

- Poprawiony błąd: nagranie w toku przepadało bez komunikatu przy nowym starcie, zmianie statku i zamknięciu programu przez system. Teraz zapisuje się samo.
- Wyjście z mostka przyciskiem „Zakończ” kończy i zapisuje nagranie, więc od razu jest na stronie „Analiza nagrań”.
- W czasie nagrywania przycisk REC zmienia się w „Zapisz”, a komunikat o zapisie nie chowa się już pod radarem.
- Nagrania zapisują się w folderze `nagrania` obok programu. Gdy nie wolno tam pisać, trafiają jak dotąd do `ShipSim/nagrania` w folderze użytkownika. Program pokazuje, gdzie zapisuje, a lista obejmuje oba miejsca.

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
