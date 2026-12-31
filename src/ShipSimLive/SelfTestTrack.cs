using ShipSim.Environment;
using ShipSim.Ship;
using ShipSimLive.Recording;
using ShipSimLive.Sim;

namespace ShipSimLive;

// Kontrole N1-N3: geometria trasy i track control (Sim/RoutePath.cs, Sim/TrackControl.cs).
public static class SelfTestTrack
{
    const double Deg = Math.PI / 180.0;

    static void Steps(double seconds) { int n = (int)Math.Round(seconds / SimWorld.Dt); for (int i = 0; i < n; i++) SimWorld.Step(); }

    public static void Run(string recDir, string shipDir)
    {
        Console.WriteLine();
        Console.WriteLine("N1. Trasa: ciągłość drogi z łukami i suma kątów; zwroty 60° P, 90° L, 150° P, w tym odcinek za krótki na zadany promień");
        {
            List<RoutePoint> p = Make(0, (6000, 0), (6000, 60), (6000, -30), (1500, 120), (6000, 100));
            List<RouteSeg> path = RoutePath.Build(p, 1200, out RouteWp[] w);
            double gap = 0, dc = 0, back = 0;
            for (int i = 0; i + 1 < path.Count; i++)
            {
                RoutePoint q = path[i].At(path[i].Len);
                gap = Math.Max(gap, Math.Sqrt(Math.Pow(q.N - path[i + 1].N, 2) + Math.Pow(q.E - path[i + 1].E, 2)));
                dc = Math.Max(dc, Math.Abs(Autopilot.WrapPi(path[i].CourseAt(path[i].Len) - path[i + 1].Course)));
            }
            foreach (RouteSeg g in path)                                    // rzut punktu leżącego 30 m w prawo od drogi
                for (int i = 1; i < 10; i++)
                {
                    double s = g.Len * i / 10, c = g.CourseAt(s); RoutePoint q = g.At(s);
                    g.Project(q.N - 30 * Math.Sin(c), q.E + 30 * Math.Cos(c), out double a, out double x);
                    back = Math.Max(back, Math.Max(Math.Abs(a - s), Math.Abs(x - 30)));
                }
            Console.WriteLine($"        fragmentów: {path.Count}; największa przerwa {gap:E1} m, skok kursu {dc / Deg:E1}°, błąd rzutu {back:E1} m; promienie [m]: {string.Join(", ", w.Skip(1).Take(w.Length - 2).Select(x => x.Radius.ToString("F0")))}");
        }

        Console.WriteLine();
        Console.WriteLine("N2. Track control każdego statku: trasa 40° P, 90° L, 60° P, promień 5 długości statku, odcinki 25 długości.");
        Console.WriteLine("    Odchylenie od trasy [m]: na odcinkach (od 8 długości za zwrotem) i w zwrotach; wiatr 12 m/s z 240°, prąd 1,5 w do 090°");
        Console.WriteLine("        statek                      woda spokojna      wiatr i prąd      największy ster");
        foreach (string f in Directory.GetFiles(shipDir, "*.json").OrderBy(x => x))
        {
            string file = Path.GetFileName(f);
            string line = $"        {file,-26}";
            double rud = 0; bool ok = true;
            foreach (EnvState env in new[] { new EnvState(), new EnvState { WindSpeed = 12, WindDir = 240 * Deg, CurrentSpeed = 1.5 * Engine.KnToMs, CurrentDir = 90 * Deg } })
            {
                SimWorld.LoadShip(file);
                double v = Engine.ServiceSpeedKn * 0.8, L = SimWorld.P.Lpp;
                SimWorld.Env = env; SimWorld.Reset(v, 0.0);
                List<RoutePoint> route = Make(L, (25 * L, 0), (25 * L, 40), (25 * L, -50), (25 * L, 10));
                ok &= Sail(route, 5 * L, out double leg, out double turn, out double r);
                line += $"  {leg,6:F1} / {turn,6:F1}  "; rud = Math.Max(rud, r);
            }
            Console.WriteLine($"{line}   {rud / Deg,5:F1}°   {(ok ? "koniec trasy osiągnięty" : "NIE DOPŁYNĄŁ")}");
        }

        Console.WriteLine();
        Console.WriteLine("N3. Włączenie z boku trasy i przed nią, nagranie i ponowne przeliczenie, nastawa ręczna, koniec trasy");
        {
            SimWorld.LoadShip("kontenerowiec_150m.json"); double L = SimWorld.P.Lpp;
            List<RoutePoint> route = Make(0, (25 * L, 0), (25 * L, 70));
            foreach ((string name, double n, double e, double hdg) in new[] { ("400 m w lewo od trasy, kurs zgodny", 1000.0, -400.0, 0.0), ("2 km przed początkiem, kurs 300°", -2000.0, 600.0, 300.0), ("3 km w bok od trasy", 1500.0, 3000.0, 180.0) })
            {
                SimWorld.Env = new EnvState { CurrentSpeed = 1 * Engine.KnToMs, CurrentDir = 200 * Deg }; SimWorld.Reset(10, hdg * Deg);
                SimWorld.S.X0 = n; SimWorld.S.Y0 = e; SimWorld.Recording = true;
                bool ok = Sail(route, 5 * L, out double _, out double _, out double _);
                double end = Math.Abs(_lastXte);
                List<TrialRow> rec = SimWorld.Rec; string path = Path.Combine(recDir, "kontrola_N3.csv");
                Directory.CreateDirectory(recDir);
                TrialFile.Save(path, "kontrola N3", rec, SimWorld.ShipFileName, SimWorld.P);
                TrialFile.Resimulate(TrialFile.Load(path, out TrialMeta _), SimWorld.P, out double ePos, out double _);
                File.Delete(path); SimWorld.Recording = false;
                Console.WriteLine($"        {name}: {(ok ? "koniec trasy osiągnięty" : "NIE DOPŁYNĄŁ")}, odchylenie na końcu {end:F1} m, różnica po przeliczeniu nagrania {ePos:E1} m");
            }
            SimWorld.Env = new EnvState(); SimWorld.Reset(10, 0);
            string err = "";
            SimWorld.S.X0 = route[2].N + 500; SimWorld.S.Y0 = route[2].E + 3000;
            try { TrackControl.Engage(route, 5 * L); } catch (ArgumentException ex) { err = ex.Message; }
            Console.WriteLine($"        statek za końcem trasy: {(err != "" ? "odrzucone – " + err : "NIE ODRZUCONE")}");
        }
        SimWorld.Env = new EnvState(); SimWorld.PendingEnv = new EnvState();
        SimWorld.LoadShip(SimWorld.DefaultShip);
    }

    // Punkty trasy: start (n0, 0), potem kolejne (długość, kurs w stopniach).
    static List<RoutePoint> Make(double n0, params (double len, double crs)[] legs)
    {
        List<RoutePoint> p = new List<RoutePoint> { new RoutePoint(n0, 0) };
        foreach ((double len, double crs) in legs) p.Add(new RoutePoint(p[^1].N + len * Math.Cos(crs * Deg), p[^1].E + len * Math.Sin(crs * Deg)));
        return p;
    }

    static double _lastXte;
    static bool Sail(List<RoutePoint> route, double radius, out double maxLeg, out double maxTurn, out double maxRud)
    {
        maxLeg = maxTurn = maxRud = 0;
        double L = SimWorld.P.Lpp, since = 0;
        TrackControl.Engage(route, radius);
        bool dir = TrackControl.Direct;
        for (int i = 0; i < 200000 && TrackControl.On; i++)
        {
            Steps(0.5);
            if (!TrackControl.On) return true;
            _lastXte = TrackControl.Xte;
            maxRud = Math.Max(maxRud, Math.Abs(SimWorld.C.Delta));
            if (TrackControl.Turning) { since = 0; maxTurn = Math.Max(maxTurn, Math.Abs(TrackControl.Xte)); }
            else
            {
                since += 0.5 * Math.Max(SimWorld.S.U, 0);
                if (since > 8 * L) maxLeg = Math.Max(maxLeg, Math.Abs(TrackControl.Xte));
                else if (TrackControl.NextWp > 1) maxTurn = Math.Max(maxTurn, Math.Abs(TrackControl.Xte));
            }
        }
        return false;
    }
}
