using ShipSim.Ship;

namespace ShipSim.Environment;

// Płytka woda o jednorodnej głębokości h.
//
// Współczynniki MMG statku mnoży się przez czynniki zależne od tau = T/h (T = zanurzenie p.D):
//     C(h) = f_C(tau) * C(woda głęboka),   f_C(0) = 1.
// Hull.cs, Propeller.cs i Rudder.cs nie zmieniają się – dostają poprawioną kopię ShipParams.
// Przy Depth = 0 (EnvState domyślny) nic się nie zmienia: wyniki są identyczne jak bez tego modułu.
//
// Źródła czynników, w kolejności ważności:
//   1) tabela "Shallow" z pliku statku (pomiary): mnożnik pola w punktach h/T, interpolacja liniowa
//      w tau między punktem tau = 0 (mnożnik 1) a punktami tabeli; poza ostatnim punktem – wartość z niego;
//   2) wzory empiryczne poniżej (wyłącza je ShallowTableOnly = true);
//   3) brak – pole jak na wodzie głębokiej.
//
// WZORY EMPIRYCZNE – STAN SPRAWDZENIA (XII 2026):
//   Kijima, Nakiri, Tsutsui, Matsunaga, "Prediction method of ship manoeuvrability in deep and shallow
//   waters", MARSIM & ICSM 90, Tokio 1990. Oryginału NIE czytano; postać wzorów i wykładniki odczytano
//   z dwóch wtórnych źródeł (Rotteveel, praca mgr TU Delft 2013; Vantorre, FHR – tekst z OCR):
//     Y'v, N'v, N'r:  f = 1/(1 - tau)^n - tau,
//        n(Y'v) = 0,40 Cb B/T,  n(N'v) = 0,425 Cb B/T,  n(N'r) = -7,14 (T/L) + 1,5;
//        UWAGA – n(N'r): w źródłach wtórnych odczytano -7,14 k + 1,5 bez jednoznacznej definicji k.
//        Przy k = 2T/L (smukłość) cyrkulacja KVLCC2 MALEJE na płytkiej wodzie (DT/DTgł 0,92 / 0,86 / 0,69
//        przy h/T 1,8 / 1,5 / 1,2) – sprzecznie z pomiarami. Przy k = T/L: 1,23 / 1,42 / 2,80, zgodnie z
//        Kim i in. 2017 (1,21 / 1,50 / 2,81). Przyjęto T/L TYMCZASOWO (decyzja XII 2026) – do sprawdzenia w oryginale.
//     Y'r: (Y'r - m' - m'x) * (1 + a1 tau + a2 tau^2 + a3 tau^3), a_i z x = Cb B/T:
//        a1 = -5,5 x^2 + 26 x - 31,5;  a2 = 37 x^2 - 185 x + 230;  a3 = -38 x^2 + 197 x - 250.
//     DO POTWIERDZENIA w oryginale: wszystkie współczynniki powyżej.
//   Współczynnik strumienia nadążającego (Rotteveel 2013, dopasowanie do danych Ravena i KVLCC2):
//     w_P0(h) / w_P0 = 1 + 0,3356 x + 0,0356 x^2,  x = T / (h - T);
//     przy pełnych statkach i małym zapasie wody daje wartości niefizyczne (KVLCC2, h/T = 1,2: w_P0 > 1),
//     dlatego wynik ogranicza się do WakeMax – ograniczenie przyjęte, nie z badań.
//   Bez poprawki (wartości z wody głębokiej, chyba że poda je tabela): masy dodane, opór R'0,
//     pochodne nieliniowe kadłuba, t_P, współczynniki oddziaływania kadłub–ster (a_H, x'_H, gamma_R, l'_R, epsilon).
//
// Zakres: wzory wyznaczono dla prędkości poniżej krytycznej; przy Fr_h = V/sqrt(g h) powyżej ok. 0,6
// wynik jest poza zakresem danych. Głębokość mniejszą niż MinHOverT * T przyjmuje się jako MinHOverT * T.
public static class ShallowWater
{
    public const double G = 9.81;
    public const double MinHOverT = 1.1;    // dolna granica obliczeń (statek praktycznie na dnie)
    public const double WakeMax = 0.6;      // górna granica w_P0 przy poprawce empirycznej
    public const double FrHLimit = 0.6;     // powyżej – poza zakresem wzorów

    // Pola, które wolno podać w tabeli "Shallow" pliku statku.
    public static readonly string[] TableFields =
    {
        "R0", "Xvv", "Xvr", "Xrr", "Xvvvv",
        "Yv", "Yr", "Yvvv", "Yvvr", "Yvrr", "Yrrr",
        "Nv", "Nr", "Nvvv", "Nvvr", "Nvrr", "Nrrr",
        "MxNd", "MyNd", "JzNd",
        "Tp", "Wp0", "Tr", "AH", "XhNd", "Eps", "Kappa", "LrNd", "GammaNeg", "GammaPos", "FAlpha"
    };

    // tau = T/h z ograniczeniem do h >= MinHOverT * T. Dla depth <= 0 (woda głęboka) zwraca 0.
    public static double Tau(in ShipParams p, double depth)
    {
        if (!(depth > 0.0)) return 0.0;
        return p.D / Math.Max(depth, MinHOverT * p.D);
    }

    // Liczba Froude'a głębokościowa.
    public static double FrH(double speed, double depth) => depth > 0.0 ? Math.Abs(speed) / Math.Sqrt(G * depth) : 0.0;

    // Współczynniki statku dla głębokości depth [m]. depth <= 0 – kopia bez zmian.
    public static ShipParams Apply(in ShipParams deep, double depth)
    {
        ShipParams p = deep;
        double tau = Tau(deep, depth);
        if (tau <= 0.0) return p;

        if (!deep.ShallowTableOnly)
        {
            double cb = deep.Volume / (deep.Lpp * deep.B * deep.D);
            double x = cb * deep.B / deep.D;
            double k = deep.D / deep.Lpp;   // T/L – patrz uwaga o n(N'r) w nagłówku
            p.Yv = deep.Yv * Kijima(tau, 0.40 * x);
            p.Nv = deep.Nv * Kijima(tau, 0.425 * x);
            p.Nr = deep.Nr * Kijima(tau, -7.14 * k + 1.5);

            double a1 = -5.5 * x * x + 26.0 * x - 31.5;
            double a2 = 37.0 * x * x - 185.0 * x + 230.0;
            double a3 = -38.0 * x * x + 197.0 * x - 250.0;
            double mNd = 2.0 * deep.Volume / (deep.Lpp * deep.Lpp * deep.D);   // m' = m / (1/2 rho L^2 d)
            double yr = deep.Yr - mNd - deep.MxNd;
            p.Yr = yr * (1.0 + tau * (a1 + tau * (a2 + tau * a3))) + mNd + deep.MxNd;

            double xw = tau / (1.0 - tau);                                    // T / (h - T)
            p.Wp0 = Math.Min(deep.Wp0 * (1.0 + 0.3356 * xw + 0.0356 * xw * xw), Math.Max(WakeMax, deep.Wp0));
        }

        if (deep.Shallow != null)
        {
            ShipParams src = deep;
            foreach (string name in TableFields)
            {
                if (!Interpolate(deep.Shallow, name, tau, out double factor)) continue;
                Field(ref p, name) = Field(ref src, name) * factor;
            }
        }

        ShipFile.Derive(ref p);   // masy dodane wymiarowe z (ewentualnie) poprawionych bezwymiarowych
        return p;
    }

    static double Kijima(double tau, double n) => 1.0 / Math.Pow(1.0 - tau, n) - tau;

    // Mnożnik pola z tabeli dla danego tau; false, gdy tabela tego pola nie podaje.
    // Tabela musi być uporządkowana malejąco wg HOverT (robi to SortTable przy wczytywaniu pliku).
    static bool Interpolate(ShallowPoint[] table, string name, double tau, out double factor)
    {
        double t0 = 0.0, f0 = 1.0;   // punkt wody głębokiej
        bool any = false;
        factor = 1.0;
        foreach (ShallowPoint pt in table)
        {
            if (!pt.Factors.TryGetValue(name, out double f1)) continue;
            any = true;
            double t1 = 1.0 / pt.HOverT;
            if (tau <= t1)
            {
                factor = f0 + (f1 - f0) * (tau - t0) / (t1 - t0);
                return true;
            }
            t0 = t1; f0 = f1;
        }
        factor = f0;   // płycej niż ostatni punkt tabeli
        return any;
    }

    public static void SortTable(ref ShipParams p)
    {
        if (p.Shallow != null) Array.Sort(p.Shallow, (a, b) => b.HOverT.CompareTo(a.HOverT));
    }

    // Sprawdzenie tabeli przy wczytywaniu pliku. Zwraca opis błędów ("" = bez błędów).
    public static string Validate(in ShipParams p)
    {
        if (p.Shallow == null) return "";
        string m = "";
        foreach (ShallowPoint pt in p.Shallow)
        {
            if (!(pt.HOverT > 1.0)) m += " Shallow: HOverT musi być > 1 (jest " + pt.HOverT + ");";
            if (pt.Factors == null) { m += " Shallow: brak Factors;"; continue; }
            foreach (KeyValuePair<string, double> kv in pt.Factors)
            {
                if (Array.IndexOf(TableFields, kv.Key) < 0) m += " Shallow: nieznane pole " + kv.Key + ";";
                else if (!double.IsFinite(kv.Value)) m += " Shallow: zła wartość " + kv.Key + ";";
            }
        }
        if (p.Shallow.Select(q => q.HOverT).Distinct().Count() != p.Shallow.Length) m += " Shallow: powtórzone HOverT;";
        return m;
    }

    static ref double Field(ref ShipParams p, string name)
    {
        switch (name)
        {
            case "R0": return ref p.R0;
            case "Xvv": return ref p.Xvv;
            case "Xvr": return ref p.Xvr;
            case "Xrr": return ref p.Xrr;
            case "Xvvvv": return ref p.Xvvvv;
            case "Yv": return ref p.Yv;
            case "Yr": return ref p.Yr;
            case "Yvvv": return ref p.Yvvv;
            case "Yvvr": return ref p.Yvvr;
            case "Yvrr": return ref p.Yvrr;
            case "Yrrr": return ref p.Yrrr;
            case "Nv": return ref p.Nv;
            case "Nr": return ref p.Nr;
            case "Nvvv": return ref p.Nvvv;
            case "Nvvr": return ref p.Nvvr;
            case "Nvrr": return ref p.Nvrr;
            case "Nrrr": return ref p.Nrrr;
            case "MxNd": return ref p.MxNd;
            case "MyNd": return ref p.MyNd;
            case "JzNd": return ref p.JzNd;
            case "Tp": return ref p.Tp;
            case "Wp0": return ref p.Wp0;
            case "Tr": return ref p.Tr;
            case "AH": return ref p.AH;
            case "XhNd": return ref p.XhNd;
            case "Eps": return ref p.Eps;
            case "Kappa": return ref p.Kappa;
            case "LrNd": return ref p.LrNd;
            case "GammaNeg": return ref p.GammaNeg;
            case "GammaPos": return ref p.GammaPos;
            case "FAlpha": return ref p.FAlpha;
            default: throw new ArgumentException("Pole spoza listy ShallowWater.TableFields: " + name);
        }
    }
}
