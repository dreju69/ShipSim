using System.Reflection;

namespace ShipSim.Ship;

// Statek, którego współczynniki liczy się z wymiarów i wybranego zanurzenia T (blok "Form" w pliku statku).
// Fill() wypełnia w ShipParams: D, Volume, XG, masy dodane, R0, 16 pochodnych kadłuba, f_alfa,
// powierzchnie nawiewu oraz dane 6 DOF (S6). Pozostałe pola (śruba, oddziaływanie kadłub–ster, autopilot) są w pliku.
//
// ŹRÓDŁO WZORÓW: Taimuri G., Matusiak J., Mikkola T., Kujala P., Hirdaris S., "A 6-DoF maneuvering model for the
// rapid estimation of hydrodynamic actions in deep and shallow waters", Ocean Engineering 218 (2020) 108103,
// dalej [T]: tab. 5 (masy dodane), tab. 6 (pochodne kadłuba), wzór (24).
//
// ODSTĘPSTWA OD DRUKU w [T] (kontrola C1 odtwarza kolumny DTC i KVLCC2 z tab. 4 tego artykułu):
//   Y'vrr   – w tab. 6 jest -(5,95(1-Cb)T/B + 0,11); tab. 4 odtwarza dopiero -5,95(1-Cb)(T/B)(T/L), bez 0,11;
//   N'vvr, N'vrr – tab. 6 pomija czynnik T/L, z którym zgadza się tab. 4;
//   N'rdot  – w tab. 5 jest 0,0033 B/L; przyjęto 0,33 B/L: daje dla KVLCC2 J'z = 0,013 (wartość z badań 0,011),
//             a wersja z druku 0,025;
//   X'rr    – człon x_G liczony jako (x_G/L) Y'vdot (wymiarowo zgodny); w druku x'_G Y'vdot / T.
//
// METODA STATKU ODNIESIENIA ([T], wzór 24): C = C_wzór * (C_zmierzone / C_wzór) statku odniesienia. Mnożniki są w polu
// Correction pliku statku. Dla pochodnych, dla których wzór i pomiar statku odniesienia mają różny znak albo różnią się
// ponad dwukrotnie, mnożnik nie ma sensu – wtedy bierze się wartość statku odniesienia (pole FromReference).
public sealed class HullForm
{
    public double TMin, TMax, TDesign;   // zakres i projektowe zanurzenie [m]
    public double CbDesign;              // współczynnik pełnotliwości przy TDesign
    public double CwDesign;              // współczynnik pełnotliwości wodnicy przy TDesign
    public double XGNd;                  // x_G / Lpp (+ na dziób)
    public double KG;                    // wysokość środka ciężkości nad stępką [m]
    public double KxxB, KyyNd;           // promienie bezwładności: k_xx / B, k_yy / Lpp
    public double FormFactor, CA, CW;    // opór: (1+k), poprawka na chropowatość, opór falowy przy prędkości eksploatacyjnej
    public double PropShaftZ;            // oś śruby nad stępką [m]
    public double RudderBottomZ;         // dolna krawędź steru nad stępką [m]
    public double WindSideDesign, WindFrontDesign;  // powierzchnie nawiewu przy TDesign [m2]
    public double WindArmDesign;         // środek powierzchni bocznej nad wodą przy TDesign [m]
    public Dictionary<string, double> Correction = new Dictionary<string, double>();
    public Dictionary<string, double> FromReference = new Dictionary<string, double>();

    public static readonly string[] Derivatives =
    {
        "Xvv", "Xvr", "Xrr", "Xvvvv", "Yv", "Yr", "Yvvv", "Yvvr", "Yvrr", "Yrrr", "Nv", "Nr", "Nvvv", "Nvvr", "Nvrr", "Nrrr"
    };

    public string Validate()
    {
        string m = "";
        if (!(TMin > 0 && TMin <= TDesign && TDesign <= TMax)) m += " wymagane 0 < TMin <= TDesign <= TMax;";
        if (!(CbDesign > 0.4 && CbDesign < 0.9)) m += " CbDesign;";
        if (!(CwDesign > CbDesign && CwDesign < 1)) m += " CwDesign;";
        if (!(KG > 0)) m += " KG;";
        if (!(KxxB > 0 && KyyNd > 0)) m += " KxxB, KyyNd;";
        if (!(FormFactor >= 1)) m += " FormFactor;";
        if (!(PropShaftZ > 0 && RudderBottomZ >= 0)) m += " PropShaftZ, RudderBottomZ;";
        foreach (string k in Correction.Keys.Concat(FromReference.Keys))
            if (Array.IndexOf(Derivatives, k) < 0) m += " nieznana pochodna " + k + ";";
        foreach (string k in Correction.Keys)
            if (FromReference.ContainsKey(k)) m += " " + k + " jednocześnie w Correction i FromReference;";
        return m;
    }

    // Pochodne kadłuba i masy dodane wprost ze wzorów, przeliczone na konwencję MMG (siły przez 1/2 rho L T U^2).
    public static Dictionary<string, double> SemiEmpirical(double L, double B, double T, double cb, double xG)
    {
        double tl = T / L, x = cb * B / L, y = cb * B / T, tb = T / B;
        double k = Math.PI * tl;                                            // pi (T/L)^2, podzielone przez T/L
        double yvd = -k * (1.0 + 0.16 * y - 5.1 * (B / L) * (B / L));       // Clarke 1982
        return new Dictionary<string, double>
        {
            ["MyNd"] = -yvd,
            ["JzNd"] = k * (0.0833 + 0.017 * y - 0.33 * B / L),             // Clarke 1982 (0,33 – patrz nagłówek)
            ["Xvv"] = 1.15 * x - 0.18,                                      // Yoshimura i Masumoto 2011
            ["Xvvvv"] = -6.68 * x + 1.1,
            ["Xrr"] = -0.085 * x + 0.008 + xG / L * yvd,
            ["Xvr"] = 0.117 * yvd * (0.5 + cb),                             // Lee i Shin 1998
            ["Yv"] = -k * (1.0 + 0.4 * y),                                  // Clarke 1982
            ["Yvvv"] = (-0.6469 * (1.0 - cb) * tb + 0.0027) / tl,           // Lee i Shin
            ["Yr"] = -k * (-0.645 + 0.38 * y / Math.PI),                    // Norrbin 1970
            ["Yrrr"] = (-0.023 * cb * tb + 0.0063) / tl,                    // Lee i Shin
            ["Yvvr"] = 1.5 * tb * cb - 0.65,                                // Kijima 1990
            ["Yvrr"] = -5.95 * (1.0 - cb) * tb,                             // Kijima
            ["Nv"] = -k * (0.5 + 2.4 * tl),                                 // Clarke
            ["Nvvv"] = (0.0348 - 0.5283 * (1.0 - cb) * tb) / tl,            // Lee i Shin
            ["Nr"] = -tl * (1.3192 - 0.68228 * cb - 0.00019 / (tl * tl)),   // Khattab 1984
            ["Nrrr"] = 0.25 * x - 0.056,                                    // Yoshimura i Masumoto
            ["Nvvr"] = -(57.5 * x * x - 18.4 * x + 1.6),                    // Kijima
            ["Nvrr"] = 0.5 * cb * tb - 0.05,                                // Kijima
        };
    }

    public void Fill(ref ShipParams p, double draught)
    {
        double T = draught > 0.0 ? Math.Clamp(draught, TMin, TMax) : TDesign;
        double L = p.Lpp, B = p.B;

        // Hydrostatyka. Objętość rośnie z zanurzeniem jak T^(Cw/Cb), co przy TDesign daje dV/dT = Cw L B.
        double e = CwDesign / CbDesign;
        double cb = CbDesign * Math.Pow(T / TDesign, e - 1.0);
        double cw = e * cb;
        double vol = cb * L * B * T;
        // Wodnica zastępcza y = B/2 (1 - |2x/L|^n), n z Cw: momenty bezwładności powierzchni dokładnie z tego kształtu.
        double n = cw / (1.0 - cw);
        double cT = 1.0 - 3.0 / (n + 1.0) + 3.0 / (2.0 * n + 1.0) - 1.0 / (3.0 * n + 1.0);
        double cL = 1.0 - 3.0 / (n + 3.0);
        double awp = cw * L * B;
        double kb = T * e / (e + 1.0);                          // środek objętości dla V ~ T^e
        double bmT = cT * L * B * B * B / 12.0 / vol, bmL = cL * L * L * L * B / 12.0 / vol;

        p.D = T;
        p.Volume = vol;
        p.XG = XGNd * L;
        double m = p.Rho * vol;
        double halfRhoL2T = 0.5 * p.Rho * L * L * T;

        // Masy dodane i pochodne kadłuba
        p.MxNd = m / (Math.PI * Math.Sqrt(L * L * L / vol) - 14.0) / halfRhoL2T;    // Brix 1993
        Dictionary<string, double> se = SemiEmpirical(L, B, T, cb, p.XG);
        p.MyNd = se["MyNd"]; p.JzNd = se["JzNd"];
        object box = p;
        foreach (string name in Derivatives)
        {
            double v = FromReference.TryGetValue(name, out double r) ? r
                     : se[name] * (Correction.TryGetValue(name, out double f) ? f : 1.0);
            typeof(ShipParams).GetField(name)!.SetValue(box, v);
        }
        p = (ShipParams)box;

        // Opór przy prędkości eksploatacyjnej: tarcie ITTC 1957 + składowe z pliku; powierzchnia zwilżona wg Mumforda.
        double U0 = p.ServiceSpeedKn * 1852.0 / 3600.0;
        double cf = 0.075 / Math.Pow(Math.Log10(U0 * L / 1.19e-6) - 2.0, 2);
        double S = 1.7 * L * T + vol / T;
        p.R0 = (FormFactor * cf + CA + CW) * S / (L * T);

        // Ster: gradient siły normalnej wg Fujii (Yasukawa i Yoshimura 2015); wydłużenie z wysokości i powierzchni
        double aspect = p.Hr * p.Hr / p.Ar;
        p.FAlpha = 6.13 * aspect / (aspect + 2.25);

        // Nawiew: wynurzenie kadłuba dodaje pas o długości Lpp (z boku) i szerokości B (z przodu)
        double dT = TDesign - T;
        p.WindAreaSide = WindSideDesign + dT * L;
        p.WindAreaFront = WindFrontDesign + dT * B;

        p.S6 = new SixDofData
        {
            KG = KG, GMT = kb + bmT - KG, GML = kb + bmL - KG, Awp = awp, Cb = cb, Cw = cw,
            ZG = T - KG, ZH = 0.5 * T, ZP = T - PropShaftZ, ZR = T - RudderBottomZ - 0.5 * p.Hr,
            // środek nawiewu: dodany pas ma środek w połowie wynurzenia
            WindArm = (WindSideDesign * (WindArmDesign + dT) + dT * L * 0.5 * dT) / p.WindAreaSide,
            IxG = m * Math.Pow(KxxB * B, 2), IyG = m * Math.Pow(KyyNd * L, 2),
        };
    }
}

// Dane potrzebne tylko w 6 DOF. Współrzędne z liczone od wodnicy pływania w dół [m].
public sealed class SixDofData
{
    public double KG, GMT, GML;     // [m]
    public double Awp, Cb, Cw;      // pole wodnicy [m2], współczynniki pełnotliwości przy danym zanurzeniu
    public double ZG, ZH, ZP, ZR;   // środek ciężkości, siła boczna kadłuba (T/2), oś śruby, środek steru
    public double WindArm;          // środek nawiewu nad wodą [m]
    public double IxG, IyG;         // momenty bezwładności względem G [kg m2]
}
