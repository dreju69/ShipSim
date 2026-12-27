using ShipSim.Dynamics;
using ShipSim.Maneuvers;
using ShipSim.Ship;

namespace ShipSimLive.Sim;

// Napęd: nastawa prędkości -> obroty śruby -> obroty rzeczywiste z ograniczoną szybkością zmian.
// Nastawa dodatnia = naprzód, ujemna = wstecz. Tablice obrotów są przeliczane przy wczytaniu statku.
// Przejście obrotów przez zero jest ciągłe (bez czasu na zatrzymanie i przesterowanie silnika).
public static class Engine
{
    public const double KnToMs = 1852.0 / 3600.0;
    const double TableStepKn = 0.5;

    static double[] _tableRps = new double[2];
    static double[] _tableAstern = new double[2];   // obroty (ujemne) dla prędkości wstecz 0; 0,5; 1 ... w
    public static double ServiceSpeedKn;
    public static double AsternSpeedKn;             // największa nastawa wstecz [w], liczba dodatnia
    public static double RampSeconds;
    public static double RpsMax;
    public static double RpsAsternMax;              // liczba dodatnia

    // Tablice: prędkość na wodzie spokojnej -> obroty w punkcie samonapędu.
    public static void BuildTable(in ShipParams p)
    {
        ServiceSpeedKn = p.ServiceSpeedKn;
        RampSeconds = p.EngineRampS;
        int n = (int)Math.Ceiling(ServiceSpeedKn / TableStepKn) + 2;
        _tableRps = new double[n];
        for (int i = 1; i < n; i++) _tableRps[i] = SelfPropulsion.FindRps(p, i * TableStepKn * KnToMs);
        RpsMax = RpsForSpeed(ServiceSpeedKn);

        // wstecz: kolejne prędkości, dopóki obroty mieszczą się w ograniczeniu
        RpsAsternMax = p.AsternRpmFraction * RpsMax;
        List<double> ast = new List<double> { 0.0 };
        for (int i = 1; i < n; i++)
        {
            double r = SelfPropulsion.FindRpsAstern(p, i * TableStepKn * KnToMs);
            if (-r > RpsAsternMax) break;
            ast.Add(r);
        }
        ast.Add(ast[ast.Count - 1]);                // wartownik do interpolacji
        _tableAstern = ast.ToArray();
        AsternSpeedKn = (_tableAstern.Length - 2) * TableStepKn;
    }

    public static double RpsForSpeed(double kn)
    {
        if (kn < 0.0)
        {
            double a = Math.Min(-kn, AsternSpeedKn);
            int k = Math.Min((int)(a / TableStepKn), _tableAstern.Length - 2);
            double g = (a - k * TableStepKn) / TableStepKn;
            return _tableAstern[k] + g * (_tableAstern[k + 1] - _tableAstern[k]);
        }
        kn = Math.Min(kn, ServiceSpeedKn);
        int i = Math.Min((int)(kn / TableStepKn), _tableRps.Length - 2);
        double f = (kn - i * TableStepKn) / TableStepKn;
        return _tableRps[i] + f * (_tableRps[i + 1] - _tableRps[i]);
    }

    public static double Update(double rps, double rpsOrder, double dt)
    {
        double maxStep = RpsMax / RampSeconds * dt;
        return rps + Math.Clamp(rpsOrder - rps, -maxStep, maxStep);
    }
}
