using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Integrator;
using ShipSim.Rudder;
using ShipSim.Ship;
using ShipSimLive.Recording;

namespace ShipSimLive.Sim;

// Cały stan symulacji w jednym miejscu. Dostęp z wątku pętli i z obsługi żądań – zawsze pod Lock.
//
// Zasada czasu: krok całkowania Dt = 0,1 s. Nowe nastawy i zmiany środowiska wchodzą
// tylko na "taktach" co RecordEvery kroków (0,5 s) i na tych samych taktach zapisuje się
// wiersz nagrania. Dzięki temu nagranie w pełni wyznacza przebieg i można je przeliczyć ponownie.
public static class SimWorld
{
    public static readonly object Lock = new object();
    public const double Dt = 0.1;
    public const int RecordEvery = 5;

    public static ShipParams P;
    public static string ShipDir = "";       // folder z plikami statków
    public static string ShipFileName = "";  // plik aktualnie wczytanego statku
    public static State S;
    public static Controls C;          // ster i obroty RZECZYWISTE
    public static double ApInt;        // całka błędu kursu autopilota
    public static Orders Ord, PendingOrd;
    public static EnvState Env, PendingEnv;
    public static double Time;
    public static long StepCount;

    // Punkt (0, 0) symulacji na mapie [°], ustawiany przez interfejs przy starcie próby; NaN = nieznany.
    // Fizyka go nie używa – trafia tylko do nagrań, żeby tor dało się pokazać na mapie.
    public static double GeoLat = double.NaN, GeoLon = double.NaN;

    public static bool Running;
    public static double TimeScale = 1.0;

    public static bool Recording;
    public static string RecName = "";
    public static List<TrialRow> Rec = new List<TrialRow>();
    public static double RecLat = double.NaN, RecLon = double.NaN;   // położenie (0, 0) z chwili włączenia nagrywania
    public static Action? BeforeReset;                               // zapis nagrania w toku, zanim Reset je skasuje

    public const string DefaultShip = "kvlcc2.json";

    public static void Init(string shipDir)
    {
        ShipDir = shipDir;
        LoadShip(DefaultShip);
    }

    // Zmiana statku: wczytanie pliku, przeliczenie tablicy obrotów, stan początkowy od nowa.
    // Przy błędzie w pliku rzuca wyjątek i zostawia dotychczasowy statek.
    // draught – tylko statki ze zmiennym zanurzeniem; 0 = projektowe.
    public static void LoadShip(string fileName, double draught = 0.0)
    {
        ShipParams p = ShipFile.Load(Path.Combine(ShipDir, fileName), draught);
        if (Recording) BeforeReset?.Invoke();        // jeszcze z danymi dotychczasowego statku
        P = p;
        ShipFileName = fileName;
        Engine.BuildTable(P);
        Reset(Engine.ServiceSpeedKn, 0.0);
    }

    // Stan początkowy: ruch ustalony z zadaną prędkością i kursem, ster 0, nagrywanie wyłączone.
    public static void Reset(double speedKn, double headingRad)
    {
        if (Recording) BeforeReset?.Invoke();
        speedKn = Math.Clamp(speedKn, 0.0, Engine.ServiceSpeedKn);
        S = new State { U = speedKn * Engine.KnToMs, Psi = headingRad };
        C = new Controls { Delta = 0.0, N = Engine.RpsForSpeed(speedKn) };
        Ord = new Orders { Mode = 1, Heading = headingRad, ApLimit = 20.0 * Math.PI / 180.0,
                           Rps = C.N, SpeedKn = speedKn };
        PendingOrd = Ord;
        PendingEnv = Env;
        Time = 0.0; StepCount = 0; ApInt = 0.0;
        Recording = false; Rec = new List<TrialRow>();
        TrackControl.Reset();
    }

    // Zmiana prądu: prędkość NAD DNEM pozostaje ciągła, skokowo zmienia się prędkość po wodzie.
    static void ApplyEnv(in EnvState e)
    {
        Current.NorthEast(Env, out double cn0, out double ce0);
        Current.NorthEast(e, out double cn1, out double ce1);
        double dn = cn0 - cn1, de = ce0 - ce1;
        Kinematics.AddNorthEast(ref S, dn, de);
        Env = e;
    }

    public static TrialRow CurrentRow()
    {
        TrialRow r = new TrialRow();
        r.T = Time;
        r.X0 = S.X0; r.Y0 = S.Y0; r.Psi = S.Psi; r.U = S.U; r.Vm = S.Vm; r.R = S.R;
        r.Delta = C.Delta; r.N = C.N; r.ApInt = ApInt;
        r.Mode = Ord.Mode; r.RudderOrd = Ord.Rudder; r.HeadingOrd = Ord.Heading;
        r.ApLimit = Ord.ApLimit; r.RpsOrd = Ord.Rps;
        r.WindSpeed = Env.WindSpeed; r.WindDir = Env.WindDir;
        r.CurSpeed = Env.CurrentSpeed; r.CurDir = Env.CurrentDir;
        r.Depth = Env.Depth;
        r.Z = S.Z; r.Phi = S.Phi; r.Theta = S.Theta; r.W = S.W; r.P = S.P; r.Q = S.Q;
        return r;
    }

    public static void Step()
    {
        if (StepCount % RecordEvery == 0)
        {
            TrackControl.Update();
            Ord = PendingOrd;
            if (PendingEnv.CurrentSpeed != Env.CurrentSpeed || PendingEnv.CurrentDir != Env.CurrentDir ||
                PendingEnv.WindSpeed != Env.WindSpeed || PendingEnv.WindDir != Env.WindDir ||
                PendingEnv.Depth != Env.Depth)
                ApplyEnv(PendingEnv);
            if (Recording) Rec.Add(CurrentRow());
        }
        Advance(ref S, ref C, ref ApInt, Ord, Env, P);
        StepCount++; Time = StepCount * Dt;
    }

    // Jeden krok fizyki – wspólny dla symulacji na żywo i ponownego przeliczenia nagrania.
    public static void Advance(ref State s, ref Controls c, ref double apInt, in Orders o, in EnvState e, in ShipParams p)
    {
        double cmd;
        if (o.Mode == 1) cmd = Autopilot.Rudder(s, c.N, o, ref apInt, Dt, p);
        else { cmd = o.Rudder; apInt = 0.0; }
        c.Delta = SteeringGear.Update(c.Delta, cmd, Dt, p);
        c.N = Engine.Update(c.N, o.Rps, Dt);
        s = Rk4.Step(s, c, p, e, Dt);
    }
}
