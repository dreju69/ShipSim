namespace ShipSim.Ship;

// Wszystkie dane statku w jednym miejscu. Wartości wymiarowe w SI (m, kg, s),
// współczynniki hydrodynamiczne bezwymiarowe wg MMG (Yasukawa & Yoshimura 2015).
// Kąty w radianach.
public struct ShipParams
{
    // --- Opis i eksploatacja ---
    public string Name;           // nazwa wyświetlana
    public double ServiceSpeedKn; // prędkość eksploatacyjna [w] – górna granica nastawy
    public double EngineRampS;    // czas zmiany obrotów od 0 do pełnych [s]

    // --- Ruch wstecz (model zastępczy – patrz Hull.cs, Propeller.cs, Rudder.cs) ---
    public double AsternThrustFactor;  // napór przy obrotach wstecz / napór naprzód przy tych samych obrotach
    public double AsternRpmFraction;   // największe obroty wstecz / obroty przy prędkości eksploatacyjnej
    public double AsternRudderFactor;  // skuteczność steru opływanego od rufy względem opływu od dziobu

    // --- Autopilot kursowy (PID) ---
    public double ApKp;           // [rad steru / rad błędu kursu]
    public double ApKd;           // [s]
    public double ApTi;           // czas całkowania [s]

    // --- Woda ---
    public double Rho;          // gęstość wody [kg/m3]

    // --- Wymiary główne ---
    public double Lpp;          // długość między pionami [m]
    public double B;            // szerokość [m]
    public double D;            // zanurzenie d [m]
    public double Volume;       // wyporność objętościowa [m3]
    public double XG;           // położenie środka ciężkości od owręża (+ na dziób) [m]
    public double Kzz;          // promień bezwładności względem osi z, ułamek Lpp [-]

    // --- Masy dodane (bezwymiarowe) ---
    public double MxNd, MyNd, JzNd;

    // --- Kadłub ---
    public double R0, Xvv, Xvr, Xrr, Xvvvv;
    public double Yv, Yr, Yvvv, Yvvr, Yvrr, Yrrr;
    public double Nv, Nr, Nvvv, Nvvr, Nvrr, Nrrr;

    // --- Śruba ---
    public double Dp;           // średnica śruby [m]
    public double Tp;           // współczynnik ssania t_P
    public double Wp0;          // współczynnik strumienia nadążającego w ruchu prostoliniowym
    public double K0, K1, K2;   // K_T(J) = K0 + K1*J + K2*J^2
    public double C1;
    public double C2Pos, C2Neg; // C2 dla beta_P > 0 i beta_P <= 0
    public double XpNd;         // położenie śruby x'_P [-]

    // --- Ster ---
    public double Ar;           // powierzchnia steru [m2]
    public double Hr;           // wysokość steru [m]
    public double Tr;           // t_R
    public double AH;           // a_H
    public double XhNd;         // x'_H
    public double XrNd;         // x'_R
    public double Eps;          // epsilon
    public double Kappa;        // kappa
    public double LrNd;         // l'_R
    public double GammaNeg, GammaPos; // gamma_R dla beta_R < 0 i beta_R > 0
    public double FAlpha;       // f_alpha (gradient siły normalnej)

    // --- Część nadwodna (wiatr) ---
    public double Loa;            // długość całkowita [m]
    public double WindAreaFront;  // powierzchnia nawiewu czołowa A_F [m2]
    public double WindAreaSide;   // powierzchnia nawiewu boczna A_L [m2]
    public double WindCx, WindCy; // współczynniki naporu wzdłużnego i poprzecznego
    public double WindLeverNd;    // położenie środka naporu bocznego / Loa (+ ku dziobowi)
    public double WindCpShiftNd;  // przesunięcie środka naporu ku nawietrznemu końcowi / Loa

    // --- Płytka woda (opcjonalne – patrz Environment/ShallowWater.cs) ---
    public ShallowPoint[]? Shallow;   // zmierzone mnożniki współczynników w punktach h/T; null = brak
    public bool ShallowTableOnly;     // true = bez wzorów empirycznych, tylko tabela (reszta jak na głębokiej wodzie)

    // --- Maszyna sterowa ---
    public double RudderRateMax;   // [rad/s]
    public double RudderMax;       // [rad]

    // --- 6 stopni swobody i zmienne zanurzenie (opcjonalne – patrz HullForm.cs, Dynamics/SixDof.cs) ---
    public HullForm? Form;         // dane kadłuba, z których liczy się współczynniki dla wybranego zanurzenia; null = brak
    public SixDofData? S6;         // dane ruchów pionowych i przechyłu (liczy HullForm.Fill); null = statek 3 DOF

    // --- Wielkości pochodne (liczone w ShipFile.Derive) ---
    public double M;            // masa [kg]
    public double IzG;          // moment bezwładności względem G [kg m2]
    public double Mx, My, Jz;   // masy dodane wymiarowe
    public double Eta;          // D_P / H_R
}

// Jeden punkt tabeli płytkiej wody: stosunek głębokości do zanurzenia h/T i mnożniki
// (wartość na płytkiej wodzie / wartość z pliku) dla wybranych pól ShipParams, np. { "Yv": 2.1, "Nr": 1.4 }.
// Nazwy pól jak w ShipParams; dozwolone są te z listy ShallowWater.TableFields.
public sealed class ShallowPoint
{
    public double HOverT { get; set; }
    public Dictionary<string, double> Factors { get; set; } = new Dictionary<string, double>();
}
