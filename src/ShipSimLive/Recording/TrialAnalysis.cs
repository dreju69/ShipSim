using ShipSimLive.Sim;

namespace ShipSimLive.Recording;

// Wskaźniki próby liczone z nagrania.
// Chwila odniesienia t0 = pierwsza zmiana nastawy steru lub kursu względem początku nagrania
// (gdy nastawy się nie zmieniały: początek nagrania). Wielkości drogi liczone NAD DNEM,
// w układzie kursu z chwili t0 (wzdłuż = kierunek kursu początkowego).
public class TrialMetrics
{
    public double DurationS { get; set; }
    public double DistanceM { get; set; }
    public double T0 { get; set; }
    public double Heading0Deg { get; set; }
    public double Speed0Kn { get; set; }
    public double MinSpeedKn { get; set; }
    public double MaxRotDegMin { get; set; }
    public double MaxDriftDeg { get; set; }
    public double MaxRudderDeg { get; set; }
    public double HeadingChangeDeg { get; set; }      // największa zmiana kursu od t0 (ze znakiem zwrotu)
    public double? AdvanceM { get; set; }             // przy zmianie kursu o 90°
    public double? TransferM { get; set; }
    public double? Time90S { get; set; }
    public double? TacticalDiameterM { get; set; }    // przy zmianie kursu o 180°
    public double? Time180S { get; set; }
    public double? Time360S { get; set; }
    public double? SteadyDiameterM { get; set; }      // 2V/|r| na końcu, gdy zwrot trwa i jest ustalony
    public double FinalSpeedKn { get; set; }
}

public static class TrialAnalysis
{
    public static TrialMetrics Compute(List<TrialRow> rows, double lpp)
    {
        TrialMetrics m = new TrialMetrics();
        int n = rows.Count;
        if (n < 2) return m;
        const double Deg = Math.PI / 180.0;

        int i0 = 0;
        for (int i = 1; i < n; i++)
            if (rows[i].Mode != rows[0].Mode || rows[i].RudderOrd != rows[0].RudderOrd || rows[i].HeadingOrd != rows[0].HeadingOrd)
            { i0 = i; break; }
        TrialRow a = rows[i0];
        m.T0 = a.T; m.Heading0Deg = TrialFile.Deg360(a.Psi);
        TrialFile.Derived(a, out double sog0, out _, out _, out _);
        m.Speed0Kn = sog0;
        m.DurationS = rows[n - 1].T - rows[0].T;
        m.MinSpeedKn = double.MaxValue;

        double turnSign = 0, maxTurn = 0;
        for (int i = 0; i < n; i++)
        {
            TrialRow r = rows[i];
            TrialFile.Derived(r, out double sog, out _, out _, out double drift);
            if (i > 0) m.DistanceM += Math.Sqrt(Math.Pow(r.X0 - rows[i - 1].X0, 2) + Math.Pow(r.Y0 - rows[i - 1].Y0, 2));
            m.MinSpeedKn = Math.Min(m.MinSpeedKn, sog);
            m.MaxRotDegMin = Math.Max(m.MaxRotDegMin, Math.Abs(r.R) / Deg * 60);
            m.MaxDriftDeg = Math.Max(m.MaxDriftDeg, Math.Abs(drift));
            m.MaxRudderDeg = Math.Max(m.MaxRudderDeg, Math.Abs(r.Delta) / Deg);
            if (i <= i0) continue;

            double dpsi = r.Psi - a.Psi;                 // kurs w stanie jest ciągły (nie zawijany)
            if (Math.Abs(dpsi) > Math.Abs(maxTurn)) maxTurn = dpsi;
            if (turnSign == 0 && Math.Abs(dpsi) > 5 * Deg) turnSign = Math.Sign(dpsi);
            if (turnSign == 0) continue;

            double turned = turnSign * dpsi, prev = turnSign * (rows[i - 1].Psi - a.Psi);
            foreach (double mark in new[] { 90.0, 180.0, 360.0 })
            {
                double mk = mark * Deg;
                if (!(prev < mk && turned >= mk)) continue;
                double f = (mk - prev) / (turned - prev);            // interpolacja między wierszami
                double x = rows[i - 1].X0 + f * (r.X0 - rows[i - 1].X0) - a.X0;
                double y = rows[i - 1].Y0 + f * (r.Y0 - rows[i - 1].Y0) - a.Y0;
                double t = rows[i - 1].T + f * (r.T - rows[i - 1].T) - a.T;
                double along = x * Math.Cos(a.Psi) + y * Math.Sin(a.Psi);
                double across = turnSign * (-x * Math.Sin(a.Psi) + y * Math.Cos(a.Psi));
                if (mark == 90.0 && m.Time90S == null) { m.AdvanceM = along; m.TransferM = across; m.Time90S = t; }
                if (mark == 180.0 && m.Time180S == null) { m.TacticalDiameterM = across; m.Time180S = t; }
                if (mark == 360.0 && m.Time360S == null) { m.Time360S = t; }
            }
        }
        m.HeadingChangeDeg = maxTurn / Deg;

        TrialRow z = rows[n - 1];
        TrialFile.Derived(z, out double sogZ, out _, out double stwZ, out _);
        m.FinalSpeedKn = sogZ;
        // cyrkulacja ustalona: prędkość kątowa na końcu znacząca i zmieniona o < 1 % w ostatniej minucie
        int back = Math.Max(0, n - 1 - (int)(60.0 / (SimWorld.Dt * SimWorld.RecordEvery)));
        if (Math.Abs(z.R) > 0.02 * Deg && Math.Abs(z.R - rows[back].R) < 0.01 * Math.Abs(z.R))
            m.SteadyDiameterM = 2.0 * stwZ * Engine.KnToMs / Math.Abs(z.R);
        return m;
    }
}
