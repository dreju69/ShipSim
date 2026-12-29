using ShipSim.Environment;
using ShipSim.Integrator;
using ShipSim.Dynamics;
using ShipSim.Maneuvers;
using ShipSim.Rudder;
using ShipSim.Ship;
using ShipSimLive.Sim;

namespace ShipSimLive;

// Kontrole C8-C9: zbiornikowce 93-168 m (docs/statki_1.1.1.md) – statki z blokiem "Form" i statkiem odniesienia KVLCC2.
public static class SelfTestTankers
{
    const double Deg = Math.PI / 180.0;
    static readonly string[] Files =
    {
        "amazonith", "amethyst", "amonith", "aragonith", "amuleth", "azuryth", "agath", "amaranth", "alvanith", "apatyth_2024", "apatyth_2004"
    };

    public static void Run(string shipDir)
    {
        Console.WriteLine();
        Console.WriteLine("C8. Zbiornikowce 93-168 m: mnożniki statku odniesienia wobec policzonych z kvlcc2.json (zmierzone / ze wzoru)");
        ShipParams k = ShipFile.Load(Path.Combine(shipDir, "kvlcc2.json"));
        Dictionary<string, double> se = HullForm.SemiEmpirical(k.Lpp, k.B, k.D, k.Volume / (k.Lpp * k.B * k.D), k.XG);
        double worst = 0; int bad = 0;
        foreach (string f in Files)
        {
            HullForm h = ShipFile.Load(Path.Combine(shipDir, f + ".json")).Form!;
            foreach (string n in HullForm.Derivatives)
            {
                double t = (double)typeof(ShipParams).GetField(n)!.GetValue(k)!, r = t / se[n];
                if (h.Correction.TryGetValue(n, out double c)) { worst = Math.Max(worst, Math.Abs(c - r)); if (r < 0.5 || r > 2) bad++; }
                else if (!h.FromReference.TryGetValue(n, out double v) || v != t || (r >= 0.5 && r <= 2)) bad++;
            }
        }
        Console.WriteLine($"        największa różnica mnożnika {worst:F4}; pochodnych przypisanych niezgodnie z regułą: {bad}");

        Console.WriteLine();
        Console.WriteLine("C9. Zbiornikowce: próby standardowe (woda spokojna i głęboka, prędkość eksploatacyjna) przy największym i najmniejszym zanurzeniu");
        Console.WriteLine("    IMO = kryteria MSC.137(76): AD <= 4,5 L, DT <= 5 L, przeregulowania 10/10 (oba) zależnie od L/V, 20/20 <= 25°, droga hamowania <= 15 L");
        Console.WriteLine("    DT/L na płytkiej wodzie: ster 35° w prawo, 8 w, h/T kolejno: głęb., 3, 2, 1,5, 1,3, 1,2 (powinna rosnąć; miejscowe spadki to niedokładność wzorów)");
        Console.WriteLine("        statek         T[m]   D[t]    Cb    GM[m] okres[s] n[1/min]  P:AD/L DT/L | L:AD/L DT/L   10/10 [°]     20/20[°]  hamowanie/L  przechył najw./ustal.  IMO   DT/L na płytkiej wodzie");
        foreach (string f in Files)
        {
            string path = Path.Combine(shipDir, f + ".json");
            ShipParams top = ShipFile.Load(path);
            foreach (double T in new[] { top.Form!.TMax, top.Form.TMin })
            {
                ShipParams q = ShipFile.Load(path, T);
                double L = q.Lpp, U = q.ServiceSpeedKn * Engine.KnToMs, n0 = SelfPropulsion.FindRps(q, U);
                TurningResult ts = TurningCircle.Run(q, U, n0, 35 * Deg, 0.1, 1500, null), tp = TurningCircle.Run(q, U, n0, -35 * Deg, 0.1, 1500, null);
                ZigZagResult z1 = ZigZag.Run(q, U, n0, 10 * Deg, 10 * Deg, 0.1, 2000), z2 = ZigZag.Run(q, U, n0, 20 * Deg, 20 * Deg, 0.1, 2000);
                double stop = Stop(q, U, n0) / L, lv = L / U;
                State s = new State { U = U };
                Controls c = new Controls { N = n0 };
                double roll = 0;
                for (int i = 0; i < 9000; i++)
                {
                    c.Delta = SteeringGear.Update(c.Delta, 35 * Deg, 0.1, q);
                    s = Rk4.Step(s, c, q, 0.1);
                    if (Math.Abs(s.Phi) > Math.Abs(roll)) roll = s.Phi;
                }
                double lim1 = lv < 10 ? 10 : lv < 30 ? 5 + 0.5 * lv : 20, lim2 = lv < 10 ? 25 : lv < 30 ? 17.5 + 0.75 * lv : 40;
                bool imo = ts.Advance <= 4.5 * L && tp.Advance <= 4.5 * L && ts.TacticalDiameter <= 5 * L && tp.TacticalDiameter <= 5 * L
                    && z1.FirstOvershoot / Deg <= lim1 && z1.SecondOvershoot / Deg <= lim2 && z2.FirstOvershoot / Deg <= 25 && stop <= 15;
                double period = 2 * Math.PI * Math.Sqrt(1.2 * q.S6!.IxG / (q.M * 9.81 * q.S6.GMT));
                Console.WriteLine($"        {f,-13} {T,5:F2} {q.M / 1000,6:F0}  {q.S6.Cb:F3}  {q.S6.GMT,5:F2}  {period,5:F1}  {n0 * 60,7:F1}    {ts.Advance / L,5:F2} {ts.TacticalDiameter / L,5:F2} | {tp.Advance / L,5:F2} {tp.TacticalDiameter / L,5:F2}" +
                    $"   {z1.FirstOvershoot / Deg,4:F1} / {z1.SecondOvershoot / Deg,4:F1}   {z2.FirstOvershoot / Deg,5:F1}  {stop,9:F1}      {roll / Deg,5:F1} / {s.Phi / Deg,5:F2}       {(imo ? "tak" : "NIE")}   {Depths(q)}");
            }
        }
    }

    // Droga hamowania: z całej naprzód na największe obroty wstecz, do zatrzymania.
    static double Stop(in ShipParams q, double U, double n0)
    {
        State s = new State { U = U };
        Controls c = new Controls { N = n0 };
        double step = n0 / q.EngineRampS * 0.1, track = 0;
        for (int i = 0; i < 40000 && s.U > 0; i++)
        {
            c.N = Math.Max(c.N - step, -q.AsternRpmFraction * n0);
            s = Rk4.Step(s, c, q, 0.1);
            track += Math.Sqrt(s.U * s.U + s.Vm * s.Vm) * 0.1;
        }
        return track;
    }

    static string Depths(in ShipParams q)
    {
        double U = 8 * Engine.KnToMs;
        string line = "";
        foreach (double ht in new[] { 0.0, 3.0, 2.0, 1.5, 1.3, 1.2 })
        {
            ShipParams sh = ShallowWater.Apply(q, ht * q.D);
            line += $" {TurningCircle.Run(sh, U, SelfPropulsion.FindRps(sh, U), 35 * Deg, 0.1, 3000, null).TacticalDiameter / q.Lpp,5:F2}";
        }
        return line;
    }
}
