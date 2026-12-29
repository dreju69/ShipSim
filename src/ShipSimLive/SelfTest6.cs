using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Integrator;
using ShipSim.Maneuvers;
using ShipSim.Rudder;
using ShipSim.Ship;
using ShipSimLive.Recording;
using ShipSimLive.Sim;

namespace ShipSimLive;

// Kontrole C1-C7: kontenerowiec 6 DOF ze zmiennym zanurzeniem (Ship/HullForm.cs, Dynamics/SixDof.cs).
public static class SelfTest6
{
    const double Deg = Math.PI / 180.0;
    const string File6 = "kontenerowiec_150m.json";
    static readonly double[] Draughts = { 6.0, 7.0, 8.0, 8.5, 9.0 };

    public static void Run(string recDir, string shipDir)
    {
        string path = Path.Combine(shipDir, File6);

        Console.WriteLine();
        Console.WriteLine("C1. Wzory na pochodne kadłuba (HullForm.SemiEmpirical) wobec tab. 4 w Taimuri i in. 2020; siły przez 1/2 rho L^2 U^2");
        {
            string[] names = HullForm.Derivatives;
            double[] kv = { -.00073, -.00108, -.00084, .00777, -.02526, .00494, -.04142, -.01393, -.02638, -.00047, -.00871, -.00305, -.00124, -.00897, .00619, -.00125 };
            double[] dt = { -.0029, -.0009, .0001, .0191, -.0101, .0019, -.0598, -.0151, -.0235, .0019, -.0031, -.0013, -.0163, -.0152, .0018, -.0013 };
            Dictionary<string, double> a = HullForm.SemiEmpirical(320, 58, 20.8, .8098, 11.136), b = HullForm.SemiEmpirical(355, 51, 14.5, .661, 3.4);
            int ok = 0;
            string bad = "";
            for (int i = 0; i < names.Length; i++)
            {
                double x = a[names[i]] * 20.8 / 320, y = b[names[i]] * 14.5 / 355;
                foreach ((string ship, double mine, double tab) in new[] { ("KVLCC2", x, kv[i]), ("DTC", y, dt[i]) })
                    if (Math.Abs(mine - tab) <= Math.Max(0.02 * Math.Abs(tab), 0.00006)) ok++;
                    else bad += $"\n            {ship} {names[i]}: {mine:F5} wobec {tab:F5}";
            }
            Console.WriteLine($"        zgodne (do 2% albo zaokrąglenia tabeli): {ok} z {2 * names.Length}; niezgodne:{(bad == "" ? " brak" : bad)}");
            Console.WriteLine($"        J'z ze wzoru dla KVLCC2: {a["JzNd"]:F4} (z badań 0.011); m'y: {a["MyNd"]:F3} (z badań 0.223)");
        }

        Console.WriteLine();
        Console.WriteLine("C2. Mnożniki statku odniesienia w pliku wobec policzonych z kcs.json (zmierzone / ze wzoru)");
        {
            ShipParams k = ShipFile.Load(Path.Combine(shipDir, "kcs.json")), q = ShipFile.Load(path);
            Dictionary<string, double> se = HullForm.SemiEmpirical(k.Lpp, k.B, k.D, k.Volume / (k.Lpp * k.B * k.D), k.XG);
            double worst = 0; int bad = 0;
            foreach (string n in HullForm.Derivatives)
            {
                double t = (double)typeof(ShipParams).GetField(n)!.GetValue(k)!, r = t / se[n];
                if (q.Form!.Correction.TryGetValue(n, out double f)) { worst = Math.Max(worst, Math.Abs(f - r)); if (r < 0.5 || r > 2) bad++; }
                else if (!q.Form.FromReference.TryGetValue(n, out double v) || v != t || (r >= 0.5 && r <= 2)) bad++;
            }
            Console.WriteLine($"        największa różnica mnożnika {worst:F4}; pochodnych przypisanych niezgodnie z regułą: {bad}");
        }

        Console.WriteLine();
        Console.WriteLine("C3. Równania 6 DOF: własności, które muszą zachodzić");
        {
            ShipParams q = ShipFile.Load(path);
            SixDofData h = q.S6!;
            Random rnd = new Random(2);
            double worst = 0;
            Span<double> c = stackalloc double[6];
            for (int i = 0; i < 1000; i++)
            {
                double[] n = Enumerable.Range(0, 6).Select(_ => rnd.NextDouble() - 0.5).ToArray();
                double Ix = h.IxG + q.M * h.ZG * h.ZG, Iy = h.IyG + q.M * (q.XG * q.XG + h.ZG * h.ZG), Iz = q.IzG + q.M * q.XG * q.XG;
                SixDofDynamics.Coriolis(q.M, q.XG, h.ZG, Ix, Iy, Iz, n[0], n[1], n[2], n[3], n[4], n[5], c);
                double pow = 0, abs = 0;
                for (int j = 0; j < 6; j++) { pow += n[j] * c[j]; abs += Math.Abs(n[j] * c[j]); }
                worst = Math.Max(worst, Math.Abs(pow) / abs);
            }
            Console.WriteLine($"        siły Coriolisa bryły nie wykonują pracy: |nu C nu| / suma |składników| <= {worst:E1}");

            // bez przechyłu i ruchów pionowych: porównanie z równaniami 3 DOF tego samego statku
            ShipParams flat = q; flat.S6 = null;
            double U = Engine.KnToMs * q.ServiceSpeedKn, n0 = SelfPropulsion.FindRps(q, U);
            TurningResult t6 = TurningCircle.Run(q, U, n0, 35 * Deg, 0.1, 1500, null), t3 = TurningCircle.Run(flat, U, n0, 35 * Deg, 0.1, 1500, null);
            Console.WriteLine($"        cyrkulacja 35° w 6 DOF wobec 3 DOF (te same współczynniki): AD/L {t6.Advance / q.Lpp:F3} / {t3.Advance / q.Lpp:F3}, DT/L {t6.TacticalDiameter / q.Lpp:F3} / {t3.TacticalDiameter / q.Lpp:F3}");
            TurningResult half = TurningCircle.Run(q, U, n0, 35 * Deg, 0.05, 1500, null);
            Console.WriteLine($"        krok 0,1 s wobec 0,05 s: różnica AD {Math.Abs(t6.Advance - half.Advance):F3} m, DT {Math.Abs(t6.TacticalDiameter - half.TacticalDiameter):F3} m");
        }

        Console.WriteLine();
        Console.WriteLine("C4. Próby swobodnego zaniku na stojącym statku: okres i tłumienie (nurzanie 0,5 m, przechył 5°, przegłębienie 1°)");
        Console.WriteLine("        T[m]  GM[m]   okres [s]: nurzanie  przechył (2 pi/omega wg wzoru 3)  kiwanie   zeta przechyłu (zadana 0.025)");
        foreach (double T in Draughts)
        {
            ShipParams q = ShipFile.Load(path, T);
            double w3 = Math.Sqrt(q.M * 9.81 * q.S6!.GMT / (1.2 * q.S6.IxG));
            Decay(q, new State { Z = 0.5 }, s => s.Z, out double tz, out _);
            Decay(q, new State { Phi = 5 * Deg }, s => s.Phi, out double tp, out double zp);
            Decay(q, new State { Theta = 1 * Deg }, s => s.Theta, out double tq, out _);
            Console.WriteLine($"        {T,4:F1}  {q.S6.GMT,5:F2}             {tz,8:F1}  {tp,8:F1} ({2 * Math.PI / w3:F1}) {tq,24:F1}   {zp,10:F3}");
        }

        Console.WriteLine();
        Console.WriteLine("C5. Próby standardowe w zakresie zanurzeń (woda spokojna i głęboka, prędkość eksploatacyjna)");
        Console.WriteLine("    przechył: + na prawą burtę; analitycznie: V r (KG - T/2) / (g GM), wzór (38) w Taimuri i in.");
        Console.WriteLine("        T[m]  D[t]    Cb    n[1/min]  P:AD/L DT/L | L:AD/L DT/L  Dust/L V/V0   zygzak 10/10   20/20 [°]   przechył w cyrkulacji 35° P: do wewn. / na zewn. / ustalony (analit.)");
        foreach (double T in Draughts)
        {
            ShipParams q = ShipFile.Load(path, T);
            double L = q.Lpp, U = q.ServiceSpeedKn * Engine.KnToMs, n0 = SelfPropulsion.FindRps(q, U);
            TurningResult ts = TurningCircle.Run(q, U, n0, 35 * Deg, 0.1, 1500, null), tp = TurningCircle.Run(q, U, n0, -35 * Deg, 0.1, 1500, null);
            ZigZagResult z1 = ZigZag.Run(q, U, n0, 10 * Deg, 10 * Deg, 0.1, 2000), z2 = ZigZag.Run(q, U, n0, 20 * Deg, 20 * Deg, 0.1, 2000);
            State s = new State { U = U };
            Controls c = new Controls { N = n0 };
            double hi = 0, lo = 0;
            for (int i = 0; i < 15000; i++)
            {
                c.Delta = SteeringGear.Update(c.Delta, 35 * Deg, 0.1, q);
                s = Rk4.Step(s, c, q, 0.1);
                hi = Math.Max(hi, s.Phi); lo = Math.Min(lo, s.Phi);
            }
            double an = -Math.Sqrt(s.U * s.U + s.Vm * s.Vm) * s.R * (q.S6!.KG - T / 2) / (9.81 * q.S6.GMT);
            Console.WriteLine($"        {T,4:F1}  {q.M / 1000,6:F0}  {q.S6.Cb:F3}  {n0 * 60,7:F1}   {ts.Advance / L,5:F2} {ts.TacticalDiameter / L,5:F2} | {tp.Advance / L,5:F2} {tp.TacticalDiameter / L,5:F2}   {ts.SteadyDiameter / L,5:F2} {ts.SteadySpeed / U,5:F2}" +
                              $"   {z1.FirstOvershoot / Deg,4:F1} / {z1.SecondOvershoot / Deg,4:F1}   {z2.FirstOvershoot / Deg,4:F1} / {z2.SecondOvershoot / Deg,4:F1}   {hi / Deg,5:F1} / {lo / Deg,5:F1} / {s.Phi / Deg,5:F2} ({an / Deg:F2})");
        }
        Console.WriteLine("        Kryteria IMO MSC.137(76): AD <= 4,5 L, DT <= 5 L; zygzak 10/10: 1. przeregulowanie <= 10..20° zależnie od L/V, 20/20: <= 25°.");

        Console.WriteLine();
        Console.WriteLine("C6. Statek 6 DOF w pętli symulatora: wiatr, prąd, płytka woda, nagranie -> zapis -> odczyt -> ponowne przeliczenie");
        {
            SimWorld.LoadShip(File6, 7.3);
            ShipParams q = SimWorld.P;
            SimWorld.Env = new EnvState(); SimWorld.Reset(14.0, 30 * Deg);
            SimWorld.Recording = true;
            Steps(60);
            SimWorld.PendingEnv = new EnvState { WindSpeed = 18, WindDir = 120 * Deg, CurrentSpeed = 0.8, CurrentDir = 200 * Deg };
            Steps(600);
            Console.WriteLine($"        wiatr 18 m/s z prawej burty, autopilot: przechył {SimWorld.S.Phi / Deg:F2}° (oczekiwany ujemny), odchyłka kursu {(SimWorld.S.Psi - 30 * Deg) / Deg:F2}°, ster {SimWorld.C.Delta / Deg:F1}°");
            SimWorld.PendingEnv.Depth = 1.5 * q.D;
            SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = -25 * Deg;
            Steps(600);
            Directory.CreateDirectory(recDir);
            string rec = Path.Combine(recDir, "kontrola_C6.csv");
            TrialFile.Save(rec, "kontrola C6", SimWorld.Rec, SimWorld.ShipFileName, q);
            List<TrialRow> rows = TrialFile.Load(rec, out TrialMeta meta);
            TrialFile.Resimulate(rows, ShipFile.Load(path, meta.Draught), out double ePos, out double ePsi);
            Console.WriteLine($"        wierszy {rows.Count}, zanurzenie z nagłówka {meta.Draught} m; największa różnica: pozycja {ePos:E2} m, kurs {ePsi / Deg:E2}°");
            File.Delete(rec);

            bool ok = true; double maxRoll = 0;
            foreach (double T in new[] { 6.0, 9.0 })
            {
                SimWorld.LoadShip(File6, T);
                SimWorld.Env = new EnvState { WindSpeed = 25, WindDir = 90 * Deg }; SimWorld.Reset(18.0, 0.0);
                SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 35 * Deg;
                SimWorld.PendingOrd.SpeedKn = -Engine.AsternSpeedKn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(-Engine.AsternSpeedKn);
                for (int i = 0; i < 72000 && ok; i++)
                {
                    SimWorld.Step();
                    ok = double.IsFinite(SimWorld.S.U) && double.IsFinite(SimWorld.S.Phi) && double.IsFinite(SimWorld.S.Psi);
                    maxRoll = Math.Max(maxRoll, Math.Abs(SimWorld.S.Phi) / Deg);
                }
            }
            Console.WriteLine($"        cała wstecz, ster 35°, wiatr 25 m/s, 2 h, zanurzenie 6 i 9 m: obliczenia skończone: {(ok ? "tak" : "NIE")}, największy przechył {maxRoll:F1}°");
            SimWorld.Env = new EnvState();
            SimWorld.LoadShip(SimWorld.DefaultShip);
        }
        Shallow(path);
    }

    static void Shallow(string path)
    {
        Console.WriteLine();
        Console.WriteLine("C7. Płytka woda: mnożniki z tab. 7 w Taimuri i in. wobec ilorazów z tab. 4 (KVLCC2, h/T = 1,2) i trend cyrkulacji 35° przy 8 w");
        (string, double)[] tab = { ("Xvv", .0045 / .00073), ("Xvr", .0028 / .00108), ("Xrr", .0024 / .00084), ("Xvvvv", .0482 / .00777), ("Yv", .1064 / .02526), ("Yr", .0077 / .00494),
            ("Yvvv", .2569 / .04142), ("Yvvr", .0864 / .01393), ("Yvrr", .1636 / .02638), ("Yrrr", .0014 / .00047), ("Nv", .0389 / .00871), ("Nr", .003 / .00305),
            ("Nvvv", .0077 / .00124), ("Nvvr", .0085 / .00897), ("Nvrr", .0223 / .00619), ("Nrrr", .0037 / .00125) };
        Dictionary<string, double> f = ShallowWater.TaimuriFactors(320, 58, 20.8, .8098, 1 / 1.2);
        int ok = 0; string bad = "";
        foreach ((string n, double r) in tab) if (Math.Abs(f[n] / r - 1) < 0.02) ok++; else bad += $" {n}: {f[n]:F2} wobec {r:F2};";
        Console.WriteLine($"        zgodne do 2%: {ok} z {tab.Length}; niezgodne:{(bad == "" ? " brak" : bad)}");
        double[] hts = { 0.0, 3.0, 2.0, 1.5, 1.3, 1.2 };
        Console.WriteLine("        DT/L przy h/T:   głęb.   3,0    2,0    1,5    1,3    1,2");
        foreach (double T in new[] { 6.0, 7.5, 9.0 })
        {
            ShipParams q = ShipFile.Load(path, T);
            double U = 8 * Engine.KnToMs, prev = 0; bool mono = true; string line = "";
            foreach (double ht in hts)
            {
                ShipParams sh = ShallowWater.Apply(q, ht * T);
                double d = TurningCircle.Run(sh, U, SelfPropulsion.FindRps(sh, U), 35 * Deg, 0.1, 3000, null).TacticalDiameter / q.Lpp;
                if (d < prev) mono = false;
                prev = d; line += $"  {d,5:F2}";
            }
            Console.WriteLine($"        T = {T:F1} m:      {line}   rośnie monotonicznie: {(mono ? "TAK" : "NIE")}");
        }
    }

    static void Steps(double seconds) { int n = (int)Math.Round(seconds / SimWorld.Dt); for (int i = 0; i < n; i++) SimWorld.Step(); }

    // Zanik swobodny: średni okres i tłumienie z kolejnych maksimów dodatnich.
    static void Decay(in ShipParams q, State s, Func<State, double> x, out double period, out double zeta)
    {
        List<double> t = new List<double>(), a = new List<double>();
        Controls c = new Controls();
        const double dt = 0.02;
        double y0 = x(s), y1 = y0;
        t.Add(0); a.Add(y0);
        for (int i = 1; i < 10000 && t.Count < 4; i++)
        {
            s = Rk4.Step(s, c, q, dt);
            double y2 = x(s);
            if (i > 1 && y1 > y0 && y1 >= y2) { t.Add((i - 1) * dt); a.Add(y1); }
            y0 = y1; y1 = y2;
        }
        int k = t.Count - 1;
        period = (t[k] - t[0]) / k;
        zeta = Math.Log(a[0] / a[k]) / k / (2 * Math.PI);
    }
}
