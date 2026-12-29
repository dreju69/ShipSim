# Zbiornikowce dodane w wersji 1.1.1

Jedenaście zbiornikowców do przewozu chemikaliów i produktów naftowych, od 92 do 168 m długości, z modelem 6 stopni swobody.
Równania, wzory i metoda statku odniesienia są takie same jak dla kontenerowca 150 m: [model_6dof.md](model_6dof.md).

> **To nie są odwzorowania własności manewrowych rzeczywistych statków.** Wymiary są prawdziwe, ale źródła nie zawierają żadnych danych
> manewrowych (prób cyrkulacji, zygzaka ani zatrzymania), więc wyników nie było z czym porównać. Armator nie brał udziału w tej pracy.

## Dane statków

| Statek | Rok | Loa [m] | Lpp [m] | B [m] | Zanurzenie [m] | Wys. boczna [m] | Nośność [t] | Moc [kW] | Prędkość [w] | Śruba [m] | C_B |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Amazonith | 2004 | 92,86 | 87,3 (zał.) | 14,1 | 4,0–5,7 | 7,20 | 3500 | 2060 | 12,5 | 3,3 | 0,708 |
| Amethyst | 2002 | 92,27 | 86,03 (źr.) | 13,6 | 4,3–6,1 | 7,65 | 4284 | 2400 | 12,5 | 3,2 | 0,806 |
| Amonith | 1999 | 92,6 | 87,0 (źr.) | 15,3 | 4,4–6,25 | 7,70 | 4482 | 2760 | 13,0 | 3,75 | 0,742 |
| Aragonith | 1999 | 92,6 | 87,0 (bliźn.) | 15,33 | 4,4–6,25 | 7,70 | 4482 | 2760 | 13,0 | 3,75 | 0,741 |
| Amuleth | 2016 | 101,8 | 94,68 (źr.) | 15,3 | 4,5–6,5 | 8,20 | 5459 | 2640 | 12,5 | 3,7 | 0,787 |
| Azuryth | 2008 | 105,5 | 99,2 (zał.) | 16,8 | 4,4–6,28 | 8,00 zał. | 5605 | 3015 | 13,0 | 3,7 | 0,746 |
| Agath | 2020 | 121,62 | 114,3 (zał.) | 16,0 | 4,4–6,33 | 8,20 zał. | 6257 | 2350 | 12,5 | 3,6 | 0,755 |
| Amaranth | 2008 | 109,0 | 103,1 (źr.) | 16,8 | 4,7–6,65 | 8,30 | 6405 | 3015 | 13,0 | 3,8 | 0,762 |
| Alvanith | 2021 | 118,0 | 112,1 (zał.) | 17,0 | 4,6–6,6 | 8,50 | 7356 | 3015 | 13,0 | 3,8 | 0,797 |
| Apatyth 2024 | 2024 | 119,14 | 113,2 (zał.) | 17,0 | 4,8–6,9 | 9,00 zał. | 8116 | 3015 | 13,0 | 3,9 | 0,825 |
| Apatyth 2004 | 2004 | 167,57 | 158,0 (zał.) | 26,56 | 6,4–9,19 | 13,80 | 24086 | nie znaleziono | 15,0 | 5,5 | 0,814 |

- **Ze źródeł:** Loa, B, zanurzenie letnie i nośność (karty statków publikowane przez armatora, unibaltic.pl). Lpp oznaczone „źr.”, wysokości
  boczne bez dopisku i moce pochodzą z publicznych stron: unibaltic.pl, scheepvaartwest.be, polandatsea.com, ship-photos.de, shipnext.com
  (odczyt 29 XII 2026). Wartości podpisane u armatora „Air Draft” zinterpretowano jako wysokość boczną.
- **Dwa statki o nazwie Apatyth:** karty opisują jednostkę z 2024 r. (119 m) i starszą z 2004 r. (IMO 9247388, 168 m), która według źródeł
  w styczniu 2024 r. zmieniła nazwę na Kukki. **Amonith** to jednostka z 1999 r. z karty, a nie nowsza o tej samej nazwie.
- **Aragonith:** Lpp i moc przyjęto z bliźniaczego Amonitha.

## Co jest założone

- Lpp i wysokości boczne z dopiskiem „zał.”, prędkość eksploatacyjna (dla Amonith źródło podaje 14,5 w, przyjęto 13 w;
  dla Apatyth 2004 nie znaleziono żadnej wartości).
- Masa statku pustego 0,18 t na m³ iloczynu Lpp·B·D (dla Apatyth 2004: 0,14); stąd wyporność i C_B. C_W = (1 + 2 C_B)/3.
- Środek ciężkości na 0,62 wysokości bocznej, promienie bezwładności, położenie środka wyporu.
- Średnica śruby (dla Amethyst i Amonith dobrana do podanych obrotów, więc zgodność obrotów nie jest niezależnym sprawdzeniem),
  charakterystyka śruby z KCS, współczynniki t = 0,20 i w = 0,32. Śruby nastawne są liczone jak stałe.
- Ster o powierzchni 2 % Lpp·T; współczynniki współdziałania kadłuba, śruby i steru z KVLCC2.
- Opór falowy dobrany tak, żeby prędkość eksploatacyjna wymagała 85 % mocy przy sprawności napędu 0,60 (dla Apatyth 2004 mocy nie znaleziono).
- Część nadwodna (wiatr), narastanie obrotów i ruch wstecz.

Każdy plik w `src/ShipSimLive/statki/` ma własny wykaz w polach `_potwierdzone`, `_zalozone` i `_zrodlo`.

## Wyniki prób obliczeniowych

Woda spokojna i głęboka, prędkość eksploatacyjna, ster 35°. AD to wysunięcie, DT średnica taktyczna (cyrkulacja w prawo).

| Statek | T [m] | Wyporność [t] | GM [m] | AD/L | DT/L | Przeregulowania 10/10 [°] | 20/20 [°] | Zatrzymanie [L] |
|---|---|---|---|---|---|---|---|---|
| Amazonith | 5,70 | 5092 | 1,30 | 3,35 | 3,11 | 5,8 / 11,9 | 16,2 | 10,2 |
| Amazonith | 4,00 | 3404 | 1,38 | 2,86 | 2,59 | 6,0 / 11,9 | 16,7 | 8,2 |
| Amethyst | 6,10 | 5896 | 0,85 | 3,33 | 3,05 | 6,4 / 13,6 | 17,4 | 10,6 |
| Amethyst | 4,30 | 4041 | 0,84 | 2,98 | 2,77 | 6,3 / 12,0 | 16,5 | 8,7 |
| Amonith | 6,25 | 6327 | 1,48 | 3,39 | 3,05 | 6,5 / 14,3 | 17,7 | 10,6 |
| Amonith | 4,40 | 4277 | 1,59 | 2,96 | 2,63 | 6,3 / 12,9 | 17,3 | 8,6 |
| Aragonith | 6,25 | 6331 | 1,49 | 3,39 | 3,05 | 6,5 / 14,3 | 17,8 | 10,6 |
| Aragonith | 4,40 | 4279 | 1,60 | 2,96 | 2,63 | 6,3 / 12,9 | 17,3 | 8,6 |
| Amuleth | 6,50 | 7596 | 1,17 | 3,33 | 3,08 | 6,2 / 13,7 | 16,4 | 10,7 |
| Amuleth | 4,50 | 5087 | 1,28 | 2,95 | 2,77 | 5,9 / 11,4 | 15,3 | 8,6 |
| Azuryth | 6,28 | 8003 | 1,90 | 3,29 | 2,98 | 6,5 / 15,1 | 17,0 | 10,6 |
| Azuryth | 4,40 | 5384 | 2,23 | 2,92 | 2,68 | 6,0 / 12,2 | 15,8 | 8,5 |
| Agath | 6,33 | 8959 | 1,45 | 3,28 | 3,16 | 5,5 / 11,7 | 14,0 | 11,0 |
| Agath | 4,40 | 5986 | 1,67 | 2,85 | 2,77 | 5,3 / 10,3 | 13,5 | 8,8 |
| Amaranth | 6,65 | 8996 | 1,69 | 3,32 | 3,06 | 6,2 / 13,9 | 16,1 | 11,2 |
| Amaranth | 4,70 | 6134 | 1,91 | 2,94 | 2,74 | 5,8 / 11,7 | 15,1 | 9,0 |
| Alvanith | 6,60 | 10275 | 1,66 | 3,36 | 3,17 | 6,2 / 14,5 | 15,6 | 11,5 |
| Alvanith | 4,60 | 6944 | 2,00 | 3,05 | 3,06 | 5,7 / 10,8 | 13,7 | 9,1 |
| Apatyth 2024 | 6,90 | 11229 | 1,34 | 3,41 | 3,26 | 6,3 / 14,8 | 15,5 | 12,2 |
| Apatyth 2024 | 4,80 | 7614 | 1,62 | 3,15 | 3,27 | 5,6 / 10,5 | 13,3 | 9,7 |
| Apatyth 2004 | 9,19 | 32177 | 2,34 | 3,40 | 3,26 | 6,7 / 18,1 | 15,1 | 13,7 |
| Apatyth 2004 | 6,40 | 21799 | 3,36 | 3,26 | 3,58 | 5,3 / 10,1 | 11,7 | 10,9 |

Wszystkie przypadki mieszczą się w kryteriach IMO MSC.137(76). To sprawdza tylko, że model zachowuje się jak statek tej wielkości.
Pełny wydruk, także w lewo i na płytkiej wodzie: [raport_kontrolny.txt](raport_kontrolny.txt), punkty C8 i C9.

## Ograniczenia

- Wzory na płytką wodę są dla tych kadłubów niedokładne. Średnica cyrkulacji powinna rosnąć, gdy ubywa głębokości, a w modelu przy h/T od 2 do 3
  miejscami lekko maleje. Przy pełnym zanurzeniu Amethyst, Amonith, Aragonith i Amuleth prawie nie zmieniają cyrkulacji aż do h/T = 1,3,
  więc wpływ płytkiej wody jest dla nich prawdopodobnie zaniżony.
- Statki odniesienia (KVLCC2 i KCS) są znacznie większe od tych zbiornikowców.

## Modele 3D

Sylwetki (nadbudówka na rufie, podniesiona rufa i dziobówka, zbiorniki pokładowe, żuraw, maszty, kolory) odtworzono w uproszczeniu
ze zdjęć na kartach statków. Zdjęć i znaków armatora nie ma w repozytorium ani na modelach; na dziobach jest tylko nazwa statku.
Ten sam model widać na ekranie startowym, z zewnątrz i z mostka.
