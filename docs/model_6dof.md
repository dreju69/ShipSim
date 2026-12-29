# Kontenerowiec 150 m – model 6 stopni swobody

Plik statku: `src/ShipSimLive/statki/kontenerowiec_150m.json`. Kod: `src/ShipSim.Core/Ship/HullForm.cs` (dane statku z wymiarów),
`src/ShipSim.Core/Dynamics/SixDof.cs` (równania ruchu), `src/ShipSim.Core/Environment/ShallowWater.cs` (płytka woda).

> To statek **typowy dla tych wymiarów, a nie konkretna jednostka**. Zadane były długość, szerokość i zakres zanurzenia.
> Reszta pochodzi ze wzorów, z kontenerowca KCS albo jest założona. Wyników nie porównano z próbami żadnego statku tej wielkości.

## Dane

| Wielkość | Wartość | Skąd |
|---|---|---|
| Długość między pionami, szerokość | 150 m, 22 m | zadane (długość przyjęta jako Lpp, nie całkowita) |
| Zanurzenie | 6–9 m, wybierane na ekranie ustawień | zadane |
| Zanurzenie projektowe, C_B, C_W | 8,5 m; 0,65; 0,77 | założone |
| Prędkość eksploatacyjna | 18 w | założona |
| KG | 8,2 m przy każdym zanurzeniu | założone |
| Śruba: średnica, K_T, t, w | 5,2 m (założona); reszta z KCS | |
| Ster: 22 m², wysokość 5,6 m | założone | współczynniki oddziaływania z KCS, f_α wzorem Fujii |
| Opór | tarcie ITTC 1957, (1+k) = 1,18, C_A = 0,0004, C_W = 0,0007 | składowe poza tarciem założone |
| Loa 158,5 m, nawiew, promienie bezwładności, maszyna, autopilot | w pliku statku | założone |

Wartości wynikające z zanurzenia:

| T [m] | wyporność [t] | C_B | GM [m] | okres przechyłów [s] |
|---|---|---|---|---|
| 6,0 | 12 370 | 0,610 | 0,97 | 20,0 |
| 7,0 | 14 848 | 0,627 | 0,81 | 21,7 |
| 8,0 | 17 393 | 0,643 | 0,81 | 21,5 |
| 8,5 | 18 688 | 0,650 | 0,86 | 20,8 |
| 9,0 | 19 998 | 0,657 | 0,92 | 20,0 |

**GM i przechył zależą wprost od założonego KG.** Dla rzeczywistego stanu załadowania trzeba wpisać własne `KG` w pliku statku.

## Równania

Układ związany ze statkiem: początek na owrężu, na wodnicy pływania; x na dziób, y na prawą burtę, z w dół.

    (M_RB + M_A) dν/dt + C_RB(ν) ν + g(η) + D ν = τ,     ν = (u, v, w, p, q, r)

- **M_RB, C_RB** – bryła sztywna względem punktu poza środkiem ciężkości (Fossen i Fjellstad 1995).
- **τ w płaszczyźnie** – kadłub, śruba i ster MMG, ten sam kod co dla pozostałych statków. Siły przyłożone są na swoich wysokościach:
  boczna siła kadłuba w połowie zanurzenia, śruba na osi wału, ster w środku płetwy, wiatr w środku powierzchni nawiewu.
  Stąd przechył w cyrkulacji i od wiatru.
- **M_A** – tab. 5 w Taimuri i in. (2020). Z członów Coriolisa mas dodanych zostają m_y v r i −m_x u r, jak w MMG;
  pełna macierz policzyłaby podwójnie moment Munka zawarty w N′_v.
- **g(η)** – hydrostatyka z ρgA_W, GM poprzecznym i podłużnym.
- **D** – tłumienie nurzania, przechyłu i kiwania 2ζωM; ζ odczytane z wykresu (rys. 6 tamże).

### Pochodne kadłuba

Wzory z tab. 6 w Taimuri i in., mnożone przez iloraz „wartość zmierzona / wartość ze wzoru” kontenerowca KCS (metoda statku
odniesienia, wzór 24). Gdy dla KCS iloraz jest poza zakresem 0,5–2 (X′_vr, X′_rr, X′_vvvv, Y′_rrr, N′_vvv, N′_vrr), przyjęto wartość KCS.

### Rozbieżności w źródle

Wzory z tabel 5–7 sprawdzono, odtwarzając tab. 4 tego samego artykułu (kontrole C1 i C7):

| Wzór | W druku | Przyjęto | Dlaczego |
|---|---|---|---|
| Y′_vrr | −(5,95(1−C_B)T/B + 0,11) | −5,95(1−C_B)(T/B)(T/L) | tylko tak wychodzi tab. 4 (KVLCC2 i DTC) |
| N′_vvr, N′_vrr | bez T/L | z T/L | jak wyżej |
| N′_ṙ | 0,0033 B/L | 0,33 B/L | J′_z KVLCC2 0,013 wobec 0,011 z badań; z druku 0,025 |
| f_yv (płytka woda) | 1,5 f_nr − 0,5 | 1,5 f_nv − 0,5 | tab. 4: 6,2; druk daje 3,8 |
| Y_ṗ | Y_v̇ (KG − T/2) | −m_y działa T/2 poniżej wodnicy | zgodność z początkiem układu na wodnicy |

**Nie zgadzają się** z tab. 4: X′_vr i Y′_rrr dla KVLCC2, X′_rr i Y′_rrr dla DTC oraz mnożnik N′_r na płytkiej wodzie
(1,95 ze wzoru, 0,98 z tabeli). Przyczyny nie ustalono.

### Płytka woda

Mnożniki z tab. 7 oraz wzorów (25) i (26). Nie stosuje się mnożników N′_vvr i N′_vrr: dla tak smukłego kadłuba ich wielomiany dają
niefizyczne wartości, a średnica cyrkulacji raz rośnie, raz maleje z głębokością. Wykluczono je właśnie na podstawie tego trendu.

## Wyniki (woda spokojna i głęboka, 18 w)

| T [m] | obroty [1/min] | w prawo: wysunięcie/L, śr. taktyczna/L | w lewo | zygzak 10/10: przeregulowania | 20/20 | przechył największy / ustalony |
|---|---|---|---|---|---|---|
| 6,0 | 114,2 | 3,20; 2,97 | 3,33; 3,21 | 10,0°; 11,2° | 18,8°; 13,9° | −5,5° / −1,56° |
| 7,0 | 116,9 | 3,34; 3,00 | 3,46; 3,24 | 10,2°; 13,0° | 19,6°; 15,6° | −5,6° / −1,53° |
| 8,0 | 119,5 | 3,50; 3,11 | 3,62; 3,33 | 10,2°; 14,2° | 20,2°; 17,0° | −5,0° / −1,22° |
| 8,5 | 120,7 | 3,59; 3,18 | 3,70; 3,39 | 10,1°; 14,7° | 20,3°; 17,6° | −4,4° / −1,02° |
| 9,0 | 121,9 | 3,68; 3,26 | 3,79; 3,47 | 9,9°; 14,9° | 20,3°; 18,1° | −3,7° / −0,81° |

Kryteria IMO MSC.137(76) są spełnione: AD ≤ 4,5 L, DT ≤ 5 L, a dla L/V = 16 s pierwsze przeregulowanie 10/10 ≤ 13,1°, drugie ≤ 29,6°, 20/20 ≤ 25°.
To kryteria sterowności, a nie dowód zgodności z rzeczywistym statkiem.

Przechył w cyrkulacji 35° w prawo: chwilowo 0,2–0,4° do wewnątrz, potem największy na zewnątrz i ustalony. Wzór analityczny (38)
z Taimuri i in. daje przechył ustalony o 4–42 % większy, bo pomija moment steru i masy dodane.

## Czego model nie obejmuje

Falowania (kołysanie na fali w widoku 3D jest tylko obrazem), osiadania (squat), wpływu przechyłu na siły w płaszczyźnie, wpływu płytkiej
wody na przechył i ruchy pionowe, zmiany oporu C_W z prędkością. Śruba i ster przy małym zanurzeniu mają te same współczynniki co przy
projektowym. Poniżej ok. 2 w po wodzie obowiązuje to samo zastrzeżenie co dla innych statków.

## Źródła

- Taimuri G., Matusiak J., Mikkola T., Kujala P., Hirdaris S., *A 6-DoF maneuvering model for the rapid estimation of hydrodynamic
  actions in deep and shallow waters*, Ocean Engineering 218 (2020) 108103.
- Fossen T.I., Fjellstad O.E., *Nonlinear Modelling of Marine Vehicles in 6 Degrees of Freedom*, J. Mathematical Modelling of Systems 1 (1995).
- Yasukawa H., Yoshimura Y., J. Mar. Sci. Technol. 20 (2015) 37–52.
- Kołodziej R., Hoffmann P., Polish Maritime Research 2(110) 2021 – dane KCS.
