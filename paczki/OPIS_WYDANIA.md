Symulator manewrowy statku na modelu MMG, z mostkiem w przeglądarce. Nie trzeba instalować .NET.

**Zmiany w 1.1.0**

- Nowy statek: kontenerowiec 150 × 22 m z modelem 6 stopni swobody. Zanurzenie od 6 do 9 m wybiera się na ekranie startowym.
- Przechył, przegłębienie i nurzanie tego statku na mostku, a w analizie nagrań wykres przechyłu i przegłębienia.
- Obracający się model 3D wybranego statku na ekranie startowym.
- Modele 3D poszczególnych statków także w widoku z mostka.
- Po ponownym uruchomieniu programu lista statków zgadza się z wczytanym statkiem.

Kontenerowiec 150 m to statek typowy dla swoich wymiarów, a nie konkretna jednostka. Część danych jest założona, a wyników nie porównano z próbami rzeczywistego statku. Szczegóły: `docs/model_6dof.md` w repozytorium.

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

Dokładniejsza instrukcja jest w pliku `CZYTAJ.txt` w paczce. Nagrania prób zapisują się w folderze `ShipSim/nagrania` w folderze użytkownika.

Program nie służy do nawigacji.
