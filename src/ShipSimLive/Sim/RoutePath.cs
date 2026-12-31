namespace ShipSimLive.Sim;

// Trasa: punkty zwrotu połączone odcinkami prostymi, z zaokrągleniem łukiem o zadanym promieniu.
// Układ lokalny symulacji: N = północ, E = wschód [m]; kursy w radianach.
public readonly record struct RoutePoint(double N, double E);

// Fragment drogi: odcinek (R = 0) albo łuk (R > 0 zwrot w prawo, R < 0 w lewo).
public struct RouteSeg
{
    public double N, E, Course, Len, R;     // punkt i kurs początkowy, długość, promień ze znakiem
    public int Wp;                          // punkt zwrotu, do którego prowadzi odcinek albo wokół którego jest łuk

    public readonly double CourseAt(double s) => R == 0.0 ? Course : Course + s / R;

    public readonly RoutePoint At(double s)
    {
        if (R == 0.0) return new RoutePoint(N + s * Math.Cos(Course), E + s * Math.Sin(Course));
        double c = Course + s / R;
        return new RoutePoint(N + R * (Math.Sin(c) - Math.Sin(Course)), E - R * (Math.Cos(c) - Math.Cos(Course)));
    }

    // Rzut punktu na fragment: droga od jego początku (może wyjść poza 0..Len) i odchylenie w bok, + w prawo.
    public readonly void Project(double n, double e, out double along, out double xte)
    {
        double dn = n - N, de = e - E;
        if (R == 0.0)
        {
            along = dn * Math.Cos(Course) + de * Math.Sin(Course);
            xte = -dn * Math.Sin(Course) + de * Math.Cos(Course);
            return;
        }
        // środek łuku leży w odległości R w bok od punktu początkowego
        double cn = dn + R * Math.Sin(Course), ce = de - R * Math.Cos(Course);
        double sg = Math.Sign(R), course = Math.Atan2(ce, cn) + sg * Math.PI / 2;
        along = R * Autopilot.WrapPi(course - Course);
        // punkt przed początkiem łuku i punkt za jego połową różnią się o pełny obrót
        if (along < -0.25 * Math.PI * Math.Abs(R) && Math.Abs(Len / R) > Math.PI / 2) along += 2 * Math.PI * Math.Abs(R);
        xte = sg * (Math.Abs(R) - Math.Sqrt(cn * cn + ce * ce));
    }
}

public struct RouteWp { public double Course, Dist, Radius, Turn; }   // odcinek do punktu; promień i kąt zwrotu w punkcie

public static class RoutePath
{
    public const double MinLeg = 10.0;      // najkrótszy odcinek [m]

    public static List<RouteSeg> Build(IReadOnlyList<RoutePoint> p, double radius, out RouteWp[] wps)
    {
        int n = p.Count;
        wps = new RouteWp[n];
        for (int i = 1; i < n; i++)
        {
            double dn = p[i].N - p[i - 1].N, de = p[i].E - p[i - 1].E;
            wps[i].Dist = Math.Sqrt(dn * dn + de * de); wps[i].Course = Math.Atan2(de, dn);
            if (wps[i].Dist < MinLeg) throw new ArgumentException($"Punkty {i} i {i + 1} leżą za blisko siebie.");
        }
        // styczna łuku T = R tg(kąt/2); gdy dwa łuki nie mieszczą się na odcinku, oba promienie maleją
        double[] tan = new double[n];
        for (int i = 1; i < n - 1; i++)
        {
            wps[i].Turn = Autopilot.WrapPi(wps[i + 1].Course - wps[i].Course);
            tan[i] = Math.Tan(Math.Min(Math.Abs(wps[i].Turn), 179.0 * Math.PI / 180) / 2);
        }
        for (int i = 1; i < n - 1; i++)
        {
            double f = 1.0;
            foreach ((int a, int b, int leg) in new[] { (i - 1, i, i), (i, i + 1, i + 1) })
            {
                double need = radius * (tan[a] + tan[b]);
                if (need > wps[leg].Dist) f = Math.Min(f, wps[leg].Dist / need);
            }
            wps[i].Radius = radius * f;
        }
        List<RouteSeg> path = new List<RouteSeg>();
        for (int i = 1; i < n; i++)
        {
            double t0 = wps[i - 1].Radius * tan[i - 1], t1 = wps[i].Radius * tan[i];
            double c = wps[i].Course;
            path.Add(new RouteSeg { N = p[i - 1].N + t0 * Math.Cos(c), E = p[i - 1].E + t0 * Math.Sin(c), Course = c, Len = Math.Max(0, wps[i].Dist - t0 - t1), Wp = i });
            if (Math.Abs(wps[i].Turn) < 1e-3 || i == n - 1) continue;
            path.Add(new RouteSeg { N = p[i].N - t1 * Math.Cos(c), E = p[i].E - t1 * Math.Sin(c), Course = c,
                                    R = Math.Sign(wps[i].Turn) * wps[i].Radius, Len = wps[i].Radius * Math.Abs(wps[i].Turn), Wp = i });
        }
        return path;
    }
}
