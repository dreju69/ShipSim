using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Ship;

namespace ShipSimLive.Sim;

// Track control: autopilot prowadzi statek po zaplanowanej trasie.
// To pętla zewnętrzna: na każdym takcie (0,5 s) wylicza kurs zadany, a ster dobiera zwykły autopilot kursowy.
// Dlatego w nagraniu zwrot po trasie jest zapisany jako autopilot ze zmiennym kursem zadanym i daje się przeliczyć ponownie.
//   kurs nad dnem = kurs drogi nieco przed statkiem - arctg(odchylenie / wyprzedzenie)
//   kurs zadany   = kurs nad dnem - poprawka na znos (trójkąt prądowy z wygładzonego znosu)
// Prędkości nie zmienia. Każda nastawa steru, kursu albo trybu z mostka wyłącza track control.
public static class TrackControl
{
    const double Deg = Math.PI / 180.0;
    public const double MaxIntercept = 45 * Deg;    // największy kąt podejścia do trasy
    public const double TightLengths = 3.0;         // zwrot o promieniu mniejszym niż 3 długości statku jest za ciasny

    public static bool On;
    public static List<RouteSeg> Path = new List<RouteSeg>();
    static int _first;                              // numer punktu trasy, który w Path ma numer 1, pomniejszony o 1
    static int _k;                                  // bieżący fragment
    static double _dn, _de; static bool _driftKnown; // wygładzony znos: prędkość nad dnem minus prędkość wzdłużna po wodzie [m/s]

    // Dla interfejsu
    public static double Xte, ToWp, ToTurn, Remaining, LegCourse;
    public static int NextWp;                       // numer następnego punktu w trasie użytkownika (od 0)
    public static bool Direct, Turning;             // dojście wprost do trasy; statek jest na łuku
    public static string Note = ""; public static int NoteId;

    static void Say(string s) { Note = s; NoteId++; }

    public static void Reset() { On = false; _driftKnown = false; Note = ""; }

    // Włączenie albo zmiana trasy w trakcie. Rzuca ArgumentException z opisem, gdy po trasie nie da się płynąć.
    public static void Engage(IReadOnlyList<RoutePoint> route, double radius)
    {
        if (route.Count < 2) throw new ArgumentException("Trasa musi mieć co najmniej 2 punkty.");
        State s = SimWorld.S;
        if (s.U < 0.0) throw new ArgumentException("Statek płynie wstecz – track control działa tylko przy ruchu naprzód.");
        List<RouteSeg> path = RoutePath.Build(route, radius, out RouteWp[] _);
        int best = 0; double bd = double.MaxValue, bs = 0;
        for (int i = 0; i < path.Count; i++)
        {
            path[i].Project(s.X0, s.Y0, out double a, out double _);
            a = Math.Clamp(a, 0, path[i].Len);
            RoutePoint q = path[i].At(a);
            double d = Math.Sqrt(Math.Pow(q.N - s.X0, 2) + Math.Pow(q.E - s.Y0, 2));
            if (d < bd) { bd = d; best = i; bs = a; }
        }
        if (best == path.Count - 1 && bs >= path[best].Len) throw new ArgumentException("Statek jest już za ostatnim punktem trasy.");
        // Przed początkiem trasy albo daleko od niej: najpierw odcinek wprost do najbliższego następnego punktu.
        int wp = path[best].Wp;
        bool before = best == 0 && bs <= 0.0;
        double toWp = Dist(s, route[wp]);
        bool direct = before ? Dist(s, route[0]) > RoutePath.MinLeg : bd > Math.Max(0.5 * toWp, SimWorld.P.Lpp) && toWp > RoutePath.MinLeg;
        if (direct)
        {
            int first = before ? 0 : wp;
            List<RoutePoint> pts = new List<RoutePoint> { new RoutePoint(s.X0, s.Y0) };
            for (int i = first; i < route.Count; i++) pts.Add(route[i]);
            path = RoutePath.Build(pts, radius, out RouteWp[] _);
            best = 0; _first = first - 1;
        }
        else _first = 0;
        Path = path; _k = best; Direct = direct;
        On = true; Update();
    }

    static double Dist(in State s, RoutePoint p) => Math.Sqrt(Math.Pow(p.N - s.X0, 2) + Math.Pow(p.E - s.Y0, 2));

    // Wyłączenie z utrzymaniem kursu: na końcu trasy kurs ostatniego odcinka, w innych przypadkach bieżący.
    public static void Release(double heading)
    {
        On = false;
        SimWorld.PendingOrd.Mode = 1; SimWorld.PendingOrd.Heading = heading;
    }

    // Wołane na każdym takcie, przed przyjęciem nastaw.
    public static void Update()
    {
        State s = SimWorld.S; ShipParams p = SimWorld.P;
        double L = p.Lpp;
        Kinematics.NorthEast(s, out double vn, out double ve);
        Current.NorthEast(SimWorld.Env, out double cn, out double ce);
        vn += cn; ve += ce;
        double sog = Math.Sqrt(vn * vn + ve * ve), stw = Math.Max(s.U, 0.5);
        // Znos mierzy się tylko na prostym kursie: w zwrocie zawiera prędkość boczną od samego skrętu.
        double dn = vn - s.U * Math.Cos(s.Psi), de = ve - s.U * Math.Sin(s.Psi);
        if (!_driftKnown) { _dn = dn; _de = de; _driftKnown = true; }
        else if (Math.Abs(s.R) * L < 0.06 * stw)
        {
            double f = SimWorld.Dt * SimWorld.RecordEvery / (0.5 * L / stw + 20.0);
            _dn += f * (dn - _dn); _de += f * (de - _de);
        }
        if (!On) return;
        if (s.U < 0.0)
        {
            Release(s.Psi); Say("TRACK wyłączony: statek płynie wstecz. Autopilot trzyma kurs.");
            return;
        }

        double along, xte;
        while (true)
        {
            Path[_k].Project(s.X0, s.Y0, out along, out xte);
            if (along < Path[_k].Len) break;
            if (_k == Path.Count - 1)
            {
                double c = Path[_k].Course - Crab(Path[_k].Course, stw);
                Release(c); Say("Koniec trasy. Autopilot trzyma kurs " + ((int)Math.Round(((c / Deg) % 360 + 360) % 360) % 360).ToString("000") + "°.");
                return;
            }
            _k++;
        }
        along = Math.Max(0, along);
        RouteSeg seg = Path[_k];
        Direct = Direct && seg.Wp == 1;

        // Statek reaguje z opóźnieniem, więc bierze się kurs drogi z miejsca, do którego dopłynie po czasie lead.
        double lead = Lead(p, stw), rest = along + lead * sog;
        int j = _k;
        while (j < Path.Count - 1 && rest > Path[j].Len) { rest -= Path[j].Len; j++; }
        double course = Path[j].CourseAt(Math.Min(rest, Path[j].Len));
        double look = LookLengths * L;
        course -= Math.Clamp(Math.Atan(xte / look), -MaxIntercept, MaxIntercept);
        SimWorld.PendingOrd.Mode = 1;
        SimWorld.PendingOrd.Heading = Autopilot.WrapPi(course - Crab(course, stw));

        Xte = xte; Turning = seg.R != 0.0; NextWp = seg.Wp + _first; LegCourse = seg.CourseAt(along);
        Remaining = -along; for (int i = _k; i < Path.Count; i++) Remaining += Path[i].Len;
        ToWp = seg.Len - along; ToTurn = -1;
        if (!Turning && _k < Path.Count - 1)
        {
            RouteSeg arc = Path[_k + 1];
            ToTurn = Math.Max(0, ToWp - lead * sog);
            if (arc.R != 0.0) ToWp += Math.Abs(arc.R) * Math.Tan(arc.Len / Math.Abs(arc.R) / 2);
        }
    }

    public const double LookLengths = 5.0;      // wyprzedzenie w długościach statku; mniejsze daje wężykowanie
    const double LeadK = 0.75;                 // opóźnienie reakcji: część czasu przepłynięcia długości statku
    static double Lead(in ShipParams p, double stw) => p.ApKd / p.ApKp + LeadK * p.Lpp / stw;

    // Kąt między kursem nad dnem a dziobem, potrzebny do skasowania znosu.
    static double Crab(double course, double stw)
    {
        double side = -_dn * Math.Sin(course) + _de * Math.Cos(course);     // znos w prawo od kursu
        return Math.Asin(Math.Clamp(side / stw, -0.7, 0.7));
    }
}
