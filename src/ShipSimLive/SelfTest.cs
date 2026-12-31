using System.Globalization;
using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Maneuvers;
using ShipSim.Ship;
using ShipSimLive.Recording;
using ShipSimLive.Sim;

namespace ShipSimLive;

// Kontrole przyrządu, uruchamiane:  dotnet run -- --kontrola
// Każda używa tego samego kodu (SimWorld.Step), który pracuje pod interfejsem użytkownika.
public static class SelfTest
{
    const double Deg = Math.PI / 180.0;

    static void Run(double seconds) { int n = (int)Math.Round(seconds / SimWorld.Dt); for (int i = 0; i < n; i++) SimWorld.Step(); }

    public static void RunAll(string recDir, string shipDir)
    {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        SimWorld.Init(shipDir);
        ShipParams p = SimWorld.P;
        double L = p.Lpp;
        Console.WriteLine($"Statek: {p.Name} ({SimWorld.ShipFileName}), Lpp = {L} m; obroty przy {Engine.ServiceSpeedKn} w: {Engine.RpsMax * 60:F1} obr/min");

        // K0 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K0. Plik statki/kvlcc2.json wobec danych wpisanych w kod (Kvlcc2.Create), pole po polu");
        {
            object a = ShipFile.Load(Path.Combine(shipDir, "kvlcc2.json")), b = Kvlcc2.Create();
            int n = 0, diff = 0;
            foreach (System.Reflection.FieldInfo f in typeof(ShipParams).GetFields())
            {
                n++;
                if (!Equals(f.GetValue(a), f.GetValue(b))) { diff++; Console.WriteLine($"        RÓŻNICA {f.Name}: plik {f.GetValue(a)}, kod {f.GetValue(b)}"); }
            }
            Console.WriteLine($"        pól: {n}, różnych: {diff}");
        }

        // K1 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K1. Cyrkulacja 35° w prawo nagrana w pętli symulatora i policzona analizą nagrania,");
        Console.WriteLine("    porównana z próbą wsadową z etapu 1 (ShipSim.Core, TurningCircle)");
        SimWorld.Env = new EnvState(); SimWorld.Reset(15.5, 0.0);
        SimWorld.Recording = true;
        Run(60);
        SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 35 * Deg;
        Run(2400);
        List<TrialRow> rec1 = new List<TrialRow>(SimWorld.Rec);
        TrialMetrics m1 = TrialAnalysis.Compute(rec1, L);
        TurningResult batch = TurningCircle.Run(p, 15.5 * Engine.KnToMs, Engine.RpsMax, 35 * Deg, 0.1, 2400.0, null);
        Console.WriteLine("        wielkość           nagranie   próba wsadowa");
        Console.WriteLine($"        AD/L               {m1.AdvanceM / L,8:F3}   {batch.Advance / L,8:F3}");
        Console.WriteLine($"        przesunięcie/L     {m1.TransferM / L,8:F3}   {batch.Transfer / L,8:F3}");
        Console.WriteLine($"        DT/L               {m1.TacticalDiameterM / L,8:F3}   {batch.TacticalDiameter / L,8:F3}");
        Console.WriteLine($"        średnica ustal./L  {m1.SteadyDiameterM / L,8:F3}   {batch.SteadyDiameter / L,8:F3}");

        // K2 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K2. Prąd jednorodny 2 w na 090°: ta sama cyrkulacja; tor nad dnem minus znos prądu");
        Console.WriteLine("    powinien pokryć się z torem z K1 (własność modelu, nie wynik)");
        SimWorld.Env = new EnvState { CurrentSpeed = 2 * Engine.KnToMs, CurrentDir = 90 * Deg };
        SimWorld.Reset(15.5, 0.0);
        SimWorld.Recording = true;
        Run(60);
        SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 35 * Deg;
        Run(2400);
        double maxDiff = 0;
        for (int i = 0; i < rec1.Count; i++)
        {
            TrialRow a = rec1[i], b = SimWorld.Rec[i];
            double dx = b.X0 - a.X0, dy = b.Y0 - 2 * Engine.KnToMs * b.T - a.Y0;
            maxDiff = Math.Max(maxDiff, Math.Sqrt(dx * dx + dy * dy));
        }
        TrialMetrics m2 = TrialAnalysis.Compute(SimWorld.Rec, L);
        Console.WriteLine($"        największa różnica torów po odjęciu znosu: {maxDiff:E2} m");
        Console.WriteLine($"        nad dnem: AD/L {m2.AdvanceM / L:F3}, DT/L {m2.TacticalDiameterM / L:F3} (bez prądu {m1.AdvanceM / L:F3}, {m1.TacticalDiameterM / L:F3})");

        // K3 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K3. Wiatr: kurs 000° na autopilocie, wiatr z 090° (z prawej burty), stan po 40 min");
        Console.WriteLine("    (dryf ujemny = znos w lewo, czyli z wiatrem; ster ujemny = w lewo)");
        Console.WriteLine("        wiatr[m/s]  V[w]   dryf[°]  ster[°]  odchyłka kursu[°]");
        foreach (double w in new[] { 0.0, 10.0, 20.0, 30.0 })
        {
            SimWorld.Env = new EnvState { WindSpeed = w, WindDir = 90 * Deg };
            SimWorld.Reset(15.5, 0.0);
            Run(2400);
            TrialFile.Derived(SimWorld.CurrentRow(), out double sog, out _, out _, out double drift);
            Console.WriteLine($"        {w,8:F0}  {sog,6:F2}  {drift,7:F2}  {SimWorld.C.Delta / Deg,7:F2}   {Autopilot.WrapPi(SimWorld.S.Psi) / Deg,7:F2}");
        }
        Console.WriteLine("    To samo przy 5 w (obroty jak dla 5 w na wodzie spokojnej):");
        foreach (double w in new[] { 10.0, 20.0 })
        {
            SimWorld.Env = new EnvState { WindSpeed = w, WindDir = 90 * Deg };
            SimWorld.Reset(5.0, 0.0);
            Run(3600);
            TrialFile.Derived(SimWorld.CurrentRow(), out double sog, out _, out _, out double drift);
            double herr = Autopilot.WrapPi(SimWorld.S.Psi) / Deg;
            Console.WriteLine($"        {w,8:F0}  {sog,6:F2}  {drift,7:F2}  {SimWorld.C.Delta / Deg,7:F2}   {herr,7:F2}");
        }

        // K4 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K4. Zapis -> odczyt -> ponowne przeliczenie próby ze zmianami nastaw, wiatru i prądu");
        SimWorld.Env = new EnvState(); SimWorld.Reset(12.0, 45 * Deg);
        SimWorld.Recording = true;
        Run(120);
        SimWorld.PendingEnv = new EnvState { WindSpeed = 15, WindDir = 300 * Deg, CurrentSpeed = 0.8, CurrentDir = 200 * Deg };
        Run(300);
        SimWorld.PendingOrd.Heading = 120 * Deg;
        Run(600);
        SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(6.0);
        Run(600);
        SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = -20 * Deg;
        Run(600);
        Directory.CreateDirectory(recDir);
        string path = Path.Combine(recDir, "kontrola_K4.csv");
        TrialFile.Save(path, "kontrola K4", SimWorld.Rec, SimWorld.ShipFileName, p);
        List<TrialRow> loaded = TrialFile.Load(path, out TrialMeta meta);
        TrialFile.Resimulate(loaded, p, out double ePos, out double ePsi);
        Console.WriteLine($"        nagłówek: statek \"{meta.ShipName}\", plik {meta.ShipFile}, Lpp {meta.Lpp} m");
        Console.WriteLine($"        wierszy: {loaded.Count}, czas {loaded[loaded.Count - 1].T:F0} s; największa różnica: pozycja {ePos:E2} m, kurs {ePsi / Deg:E2}°");
        File.Delete(path);

        // K5 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K5. Zmiana kursu o 30° na autopilocie (15,5 w, limit steru 20°)");
        SimWorld.Env = new EnvState(); SimWorld.Reset(15.5, 0.0);
        Run(10);
        SimWorld.PendingOrd.Heading = 30 * Deg;
        double peak = 0, tReach = -1;
        for (int i = 0; i < 12000; i++)
        {
            SimWorld.Step();
            peak = Math.Max(peak, SimWorld.S.Psi / Deg);
            if (tReach < 0 && SimWorld.S.Psi >= 29 * Deg) tReach = SimWorld.Time - 10;
        }
        Console.WriteLine($"        29° osiągnięte po {tReach:F0} s; przeregulowanie {peak - 30:F2}°; kurs końcowy {SimWorld.S.Psi / Deg:F3}°");

        // K6 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K6. Nastawa prędkości -> prędkość ustalona na wodzie spokojnej (po 2 h)");
        foreach (double kn in new[] { 4.0, 8.0, 12.0 })
        {
            SimWorld.Env = new EnvState(); SimWorld.Reset(15.5, 0.0);
            SimWorld.PendingOrd.SpeedKn = kn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(kn);
            Run(7200);
            Console.WriteLine($"        nastawa {kn,5:F1} w -> {SimWorld.S.U / Engine.KnToMs:F3} w");
        }

        // K7 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K7. Granica stosowalności: maszyna stop przy wietrze 15 m/s z 090°, ster ręczny 0°, 3 h");
        SimWorld.Env = new EnvState { WindSpeed = 15, WindDir = 90 * Deg };
        SimWorld.Reset(15.5, 0.0);
        SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 0; SimWorld.PendingOrd.Rps = 0; SimWorld.PendingOrd.SpeedKn = 0;
        bool finite = true; double maxRot = 0; double tBelow2 = -1;
        for (int i = 0; i < 108000 && finite; i++)
        {
            SimWorld.Step();
            State s = SimWorld.S;
            finite = double.IsFinite(s.U) && double.IsFinite(s.Vm) && double.IsFinite(s.R) && double.IsFinite(s.Psi);
            maxRot = Math.Max(maxRot, Math.Abs(s.R) / Deg * 60);
            double stw = Math.Sqrt(s.U * s.U + s.Vm * s.Vm) / Engine.KnToMs;
            if (tBelow2 < 0 && stw < 2.0) tBelow2 = SimWorld.Time;
        }
        {
            State s = SimWorld.S;
            Console.WriteLine($"        obliczenia skończone: {(finite ? "tak" : "NIE – wartości nieskończone po " + SimWorld.Time.ToString("F0") + " s")}");
            Console.WriteLine($"        poniżej 2 w po {tBelow2:F0} s; na końcu u = {s.U / Engine.KnToMs:F2} w, v = {s.Vm / Engine.KnToMs:F2} w, kurs {TrialFile.Deg360(s.Psi):F0}°, największa prędkość kątowa {maxRot:F1} °/min");
        }

        // K8 ---------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("K8. Ruch wstecz (model zastępczy – liczby pokazują zachowanie przyrządu, nie statku)");
        Console.WriteLine($"    a) największa nastawa wstecz: {Engine.AsternSpeedKn:F1} w przy {Engine.RpsAsternMax * 60:F1} obr/min (ograniczenie obrotów)");
        foreach (double kn in new[] { -2.0, -Engine.AsternSpeedKn })
        {
            SimWorld.Env = new EnvState(); SimWorld.Reset(0.0, 0.0);
            SimWorld.PendingOrd.SpeedKn = kn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(kn);
            Run(7200);
            Console.WriteLine($"       nastawa {kn,5:F1} w -> po 2 h u = {SimWorld.S.U / Engine.KnToMs:F3} w, odchyłka kursu {Autopilot.WrapPi(SimWorld.S.Psi) / Deg:F2}° (autopilot)");
        }
        {
            Console.WriteLine("    b) hamowanie: z prędkości eksploatacyjnej cała wstecz, ster ręczny 0°");
            SimWorld.Env = new EnvState(); SimWorld.Reset(Engine.ServiceSpeedKn, 0.0);
            SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 0;
            SimWorld.PendingOrd.SpeedKn = -Engine.AsternSpeedKn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(-Engine.AsternSpeedKn);
            double track = 0, px = 0, py = 0, tZeroRpm = -1; bool ok = true;
            while (SimWorld.S.U > 0 && SimWorld.Time < 7200 && ok)
            {
                SimWorld.Step();
                track += Math.Sqrt(Math.Pow(SimWorld.S.X0 - px, 2) + Math.Pow(SimWorld.S.Y0 - py, 2)); px = SimWorld.S.X0; py = SimWorld.S.Y0;
                if (tZeroRpm < 0 && SimWorld.C.N <= 0) tZeroRpm = SimWorld.Time;
                ok = double.IsFinite(SimWorld.S.U);
            }
            Console.WriteLine($"       obroty przez zero po {tZeroRpm:F0} s; statek zatrzymany po {SimWorld.Time:F0} s; droga hamowania {track:F0} m = {track / L:F1} L;" +
                              $" zejście z kursu {SimWorld.S.Y0:F0} m, zmiana kursu {SimWorld.S.Psi / Deg:F1}°");
            Console.WriteLine("       (kryterium IMO dla drogi hamowania: 15 L, dla dużych statków do 20 L)");
        }
        {
            Console.WriteLine("    c) kierunek działania steru");
            SimWorld.Env = new EnvState(); SimWorld.Reset(0.0, 0.0);
            SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 0;
            SimWorld.PendingOrd.SpeedKn = -Engine.AsternSpeedKn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(-Engine.AsternSpeedKn);
            Run(1800);
            double u0 = SimWorld.S.U / Engine.KnToMs, psi0 = SimWorld.S.Psi;
            SimWorld.PendingOrd.Rudder = 20 * Deg;
            Run(300);
            Console.WriteLine($"       wstecz {u0:F2} w, ster 20° w prawo, po 5 min: kurs zmienił się o {(SimWorld.S.Psi - psi0) / Deg:F1}° (oczekiwane: ujemnie – rufa w prawo, dziób w lewo)");
            // czy rozpoczęty zwrot da się zatrzymać sterem przeciwnym?
            foreach (double tRud in new[] { 30.0, 60.0, 120.0 })
            {
                SimWorld.Reset(0.0, 0.0);
                SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 0;
                SimWorld.PendingOrd.SpeedKn = -Engine.AsternSpeedKn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(-Engine.AsternSpeedKn);
                Run(1800);
                SimWorld.PendingOrd.Rudder = 20 * Deg; Run(tRud);
                double rAt = SimWorld.S.R / Deg * 60;
                SimWorld.PendingOrd.Rudder = -35 * Deg;
                double tStop = -1;
                for (int i = 0; i < 12000; i++) { SimWorld.Step(); if (SimWorld.S.R >= 0) { tStop = (i + 1) * SimWorld.Dt; break; } }
                string res = tStop >= 0 ? $"zwrot zatrzymany po {tStop:F0} s" : "zwrotu NIE zatrzymano w ciągu 20 min";
                Console.WriteLine($"       ster 20° w prawo przez {tRud:F0} s (prędkość kątowa {rAt:F1} °/min), potem 35° w lewo: {res}");
            }

            SimWorld.Reset(0.0, 0.0);
            SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 35 * Deg;
            SimWorld.PendingOrd.SpeedKn = 8; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(8);
            Run(120);
            Console.WriteLine($"       ze stanu spoczynku, ster 35° w prawo, nastawa 8 w, po 2 min: kurs {SimWorld.S.Psi / Deg:F1}°, u = {SimWorld.S.U / Engine.KnToMs:F2} w (oczekiwane: zwrot w prawo od początku)");
        }
        {
            Console.WriteLine("    d) autopilot przy ruchu wstecz: nastawa cała wstecz, po 30 min zmiana kursu zadanego o 20°");
            SimWorld.Env = new EnvState(); SimWorld.Reset(0.0, 0.0);
            SimWorld.PendingOrd.SpeedKn = -Engine.AsternSpeedKn; SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(-Engine.AsternSpeedKn);
            Run(1800);
            SimWorld.PendingOrd.Heading = 20 * Deg;
            double maxErrLate = 0; bool ok = true;
            for (int i = 0; i < 36000 && ok; i++)
            {
                SimWorld.Step(); ok = double.IsFinite(SimWorld.S.Psi);
                if (i >= 24000) maxErrLate = Math.Max(maxErrLate, Math.Abs(Autopilot.WrapPi(SimWorld.S.Psi - 20 * Deg)) / Deg);
            }
            Console.WriteLine($"       obliczenia skończone: {(ok ? "tak" : "NIE")}; największa odchyłka od kursu 20° w ostatnich 20 min: {maxErrLate:F1}°; ster na końcu {SimWorld.C.Delta / Deg:F1}°");
            Console.WriteLine("       (odchyłka rzędu 180° = autopilot NIE opanowuje zwrotu wstecz przy limicie steru 20°; por. punkt c – ręcznie, sterem 35°, zwrot daje się zatrzymać)");
        }

        // S1-S4: płytka woda -------------------------------------------------
        ShallowChecks(recDir, shipDir);

        // C1-C7: kontenerowiec 6 DOF -----------------------------------------
        SelfTest6.Run(recDir, shipDir);
        SelfTestTankers.Run(shipDir);
        SelfTestTrack.Run(recDir, shipDir);

        // T ----------------------------------------------------------------
        Console.WriteLine();
        Console.WriteLine("T.  Próby standardowe każdego statku z folderu statki (woda spokojna, prędkość eksploatacyjna)");
        Console.WriteLine("    cyrkulacja 35°: AD/L, DT/L w prawo | w lewo;  zygzak: 1. / 2. przeregulowanie [°]");
        foreach (string shipPath in Directory.GetFiles(shipDir, "*.json").OrderBy(f => f))
        {
            string file = Path.GetFileName(shipPath);
            try { SimWorld.LoadShip(file); }
            catch (Exception ex) { Console.WriteLine($"    {file}: NIE WCZYTANO – {ex.Message}"); continue; }
            ShipParams q = SimWorld.P;
            double U = Engine.ServiceSpeedKn * Engine.KnToMs, n0 = Engine.RpsMax;
            TurningResult ts = TurningCircle.Run(q, U, n0, 35 * Deg, 0.1, 2400.0, null);
            TurningResult tp = TurningCircle.Run(q, U, n0, -35 * Deg, 0.1, 2400.0, null);
            ZigZagResult z10 = ZigZag.Run(q, U, n0, 10 * Deg, 10 * Deg, 0.1, 3000.0);
            ZigZagResult z20 = ZigZag.Run(q, U, n0, 20 * Deg, 20 * Deg, 0.1, 3000.0);
            Console.WriteLine($"    {file}  –  {q.Name}, n = {n0 * 60:F1} obr/min");
            Console.WriteLine($"        cyrkulacja: {ts.Advance / q.Lpp:F2}, {ts.TacticalDiameter / q.Lpp:F2} | {tp.Advance / q.Lpp:F2}, {tp.TacticalDiameter / q.Lpp:F2};" +
                              $"  zygzak 10/10: {z10.FirstOvershoot / Deg:F1} / {z10.SecondOvershoot / Deg:F1};  20/20: {z20.FirstOvershoot / Deg:F1} / {z20.SecondOvershoot / Deg:F1}");
        }
        Console.WriteLine("    Odniesienie dla konfiguracji modelu L7 (tab. 6 w Dai i Li, PMRes 2019):");
        Console.WriteLine("        symulacja autorów metody: 3.31, 3.36 | 3.26, 3.26;  zygzak 10/10: 5.2 / 15.8;  20/20: 10.9 / 16.8");
        Console.WriteLine("        model swobodny (MARIN):   3.25, 3.34 | 3.11, 3.08;  zygzak 10/10: 8.2 / 21.9;  20/20: 13.7 / 14.8");
        SimWorld.LoadShip(SimWorld.DefaultShip);
    }

    // Kontrole płytkiej wody (etap 1 projektu "płytka woda i efekt brzegowy").
    static void ShallowChecks(string recDir, string shipDir)
    {
        SimWorld.LoadShip(SimWorld.DefaultShip);
        ShipParams p = SimWorld.P;
        double L = p.Lpp, T = p.D;

        Console.WriteLine();
        Console.WriteLine("S1. Płytka woda – granica wody głębokiej: Depth = 0 musi dać wyniki identyczne co do bitu,");
        Console.WriteLine("    h/T = 50 – praktycznie identyczne");
        {
            int same = 0, total = 0;
            Random rnd = new Random(1);
            for (int i = 0; i < 200; i++)
            {
                State s = new State { U = 1 + 7 * rnd.NextDouble(), Vm = rnd.NextDouble() - 0.5, R = 0.004 * (rnd.NextDouble() - 0.5), Psi = rnd.NextDouble() };
                Controls c = new Controls { Delta = 0.6 * (rnd.NextDouble() - 0.5), N = 0.3 + rnd.NextDouble() };
                EnvState e = new EnvState { WindSpeed = 10, WindDir = 1.0, CurrentSpeed = 0.5, CurrentDir = 2.0 };
                State a = ShipDynamics.Derivatives(s, c, p, e);
                e.Depth = 0.0;
                State b = ShipDynamics.Derivatives(s, c, p, e);
                total++;
                if (a.U == b.U && a.Vm == b.Vm && a.R == b.R && a.X0 == b.X0 && a.Y0 == b.Y0 && a.Psi == b.Psi) same++;
            }
            Console.WriteLine($"        pochodne stanu przy Depth = 0: identyczne w {same} z {total} losowych stanów");
            TurningResult deep = TurningCircle.Run(p, 7 * Engine.KnToMs, SelfPropulsion.FindRps(p, 7 * Engine.KnToMs), 35 * Deg, 0.1, 3000.0, null);
            ShipParams q = ShallowWater.Apply(p, 50 * T);
            TurningResult far = TurningCircle.Run(q, 7 * Engine.KnToMs, SelfPropulsion.FindRps(q, 7 * Engine.KnToMs), 35 * Deg, 0.1, 3000.0, null);
            Console.WriteLine($"        h/T = 50: DT/L {far.TacticalDiameter / L:F3} wobec {deep.TacticalDiameter / L:F3} na wodzie głębokiej " +
                              $"(różnica {100 * (far.TacticalDiameter / deep.TacticalDiameter - 1):F2}%)");
        }

        Console.WriteLine();
        Console.WriteLine("S2. Płytka woda – trend: cyrkulacja 35° w prawo i zygzak 20/20 przy 7 w (obroty samonapędu na danej głębokości),");
        Console.WriteLine("    wzory empiryczne (Kijima 1990 z n(N'r) od T/L – tymczasowo; wake Rotteveel 2013 z ograniczeniem). DT ma rosnąć, gdy h/T maleje.");
        Console.WriteLine("        h/T    Fr_h   Y'v      Y'r      N'v      N'r      w_P0   AD/L   DT/L   DT/DTgł  zygzak 20/20 [°]");
        {
            double U0 = 7 * Engine.KnToMs;
            double[] hts = { 0.0, 3.0, 1.8, 1.5, 1.2 };
            double dtDeep = 0, dtPrev = 0;
            bool monotonic = true;
            foreach (double ht in hts)
            {
                double h = ht * T;
                ShipParams q = ShallowWater.Apply(p, h);
                double n = SelfPropulsion.FindRps(q, U0);
                TurningResult tr = TurningCircle.Run(q, U0, n, 35 * Deg, 0.1, 4000.0, null);
                ZigZagResult z = ZigZag.Run(q, U0, n, 20 * Deg, 20 * Deg, 0.1, 4000.0);
                if (ht == 0.0) dtDeep = tr.TacticalDiameter;
                else if (tr.TacticalDiameter < dtPrev) monotonic = false;
                dtPrev = tr.TacticalDiameter;
                string label = ht == 0.0 ? " głęb." : $"{ht,6:F1}";
                Console.WriteLine($"        {label} {ShallowWater.FrH(U0, h),5:F2}  {q.Yv,7:F3}  {q.Yr,7:F3}  {q.Nv,7:F3}  {q.Nr,7:F3}  {q.Wp0,5:F3}  " +
                                  $"{tr.Advance / L,5:F2}  {tr.TacticalDiameter / L,5:F2}  {tr.TacticalDiameter / dtDeep,6:F2}   {z.FirstOvershoot / Deg,5:F1} / {z.SecondOvershoot / Deg,5:F1}");
            }
            Console.WriteLine($"        DT rośnie monotonicznie przy malejącym h/T: {(monotonic ? "TAK" : "NIE")}");
            Console.WriteLine("        Odniesienia (KVLCC2, DT/DTgł): Kim i in. 2017 (wzory Ankudinova, nie pomiar): 1,21 / 1,50 / 2,81 przy h/T 1,8 / 1,5 / 1,2;");
            Console.WriteLine("        Nguyen, Nguyen, Yoon 2020 (próby na uwięzi CWNU, ok. 7 w): +46% przy h/T 1,2.");
        }

        Console.WriteLine();
        Console.WriteLine("S3. Płytka woda – tabela pomiarowa w pliku statku: wczytanie, interpolacja w T/h, odrzucenie błędnej tabeli");
        {
            string text = File.ReadAllText(Path.Combine(shipDir, SimWorld.DefaultShip));
            int brace = text.IndexOf('{') + 1;
            string table = "\n  \"ShallowTableOnly\": true,\n  \"Shallow\": [ { \"HOverT\": 1.5, \"Factors\": { \"Yv\": 2.0 } }, { \"HOverT\": 1.2, \"Factors\": { \"Yv\": 4.0, \"Nr\": 3.0 } } ],";
            string tmp = Path.Combine(Path.GetTempPath(), "shipsim_kontrola_S3.json");
            File.WriteAllText(tmp, text.Insert(brace, table));
            ShipParams t = ShipFile.Load(tmp);
            double y15 = ShallowWater.Apply(t, 1.5 * T).Yv / t.Yv, y30 = ShallowWater.Apply(t, 3.0 * T).Yv / t.Yv;
            double y12 = ShallowWater.Apply(t, 1.2 * T).Yv / t.Yv, y11 = ShallowWater.Apply(t, 1.1 * T).Yv / t.Yv;
            double nr15 = ShallowWater.Apply(t, 1.5 * T).Nr / t.Nr, nv12 = ShallowWater.Apply(t, 1.2 * T).Nv / t.Nv;
            Console.WriteLine($"        mnożnik Y'v przy h/T 3,0 / 1,5 / 1,2 / 1,1: {y30:F4} / {y15:F4} / {y12:F4} / {y11:F4}  (oczekiwane 1,5000 / 2,0000 / 4,0000 / 4,0000)");
            Console.WriteLine($"        mnożnik N'r przy h/T 1,5 (punkt 1,2 = 3,0, liniowo w T/h od 1 przy T/h = 0): {nr15:F4}  (oczekiwane 2,6000)");
            Console.WriteLine($"        N'v bez danych w tabeli przy ShallowTableOnly: mnożnik {nv12:F4}  (oczekiwany 1,0000)");
            File.WriteAllText(tmp, text.Insert(brace, "\n  \"Shallow\": [ { \"HOverT\": 1.5, \"Factors\": { \"Foo\": 2.0 } } ],"));
            string err = "";
            try { ShipFile.Load(tmp); } catch (InvalidDataException ex) { err = ex.Message; }
            Console.WriteLine($"        nieznane pole w tabeli: {(err.Contains("Foo") ? "odrzucone – " + err : "NIE ODRZUCONE")}");
            File.Delete(tmp);
        }

        Console.WriteLine();
        Console.WriteLine("S4. Płytka woda w symulatorze: nagranie ze zmianą głębokości -> zapis -> odczyt -> ponowne przeliczenie");
        {
            SimWorld.Env = new EnvState(); SimWorld.Reset(8.0, 0.0);
            SimWorld.Recording = true;
            Run(120);
            SimWorld.PendingEnv.Depth = 1.3 * T;
            Run(300);
            SimWorld.PendingOrd.Mode = 0; SimWorld.PendingOrd.Rudder = 35 * Deg;
            Run(600);
            Directory.CreateDirectory(recDir);
            string path = Path.Combine(recDir, "kontrola_S4.csv");
            TrialFile.Save(path, "kontrola S4", SimWorld.Rec, SimWorld.ShipFileName, p);
            List<TrialRow> loaded = TrialFile.Load(path, out TrialMeta _);
            TrialFile.Resimulate(loaded, p, out double ePos, out double ePsi);
            Console.WriteLine($"        wierszy: {loaded.Count}, głębokość w ostatnim wierszu {loaded[loaded.Count - 1].Depth:F2} m (zadana {1.3 * T:F2} m);" +
                              $" największa różnica: pozycja {ePos:E2} m, kurs {ePsi / Deg:E2}°");
            File.Delete(path);
            SimWorld.Env = new EnvState(); SimWorld.PendingEnv = new EnvState();
        }
    }
}
