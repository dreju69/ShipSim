using ShipSim.Dynamics;
using ShipSim.Ship;

namespace ShipSim.Maneuvers;

// Punkt samonapędu: obroty śruby, przy których w ruchu prostoliniowym
// z prędkością U0 suma sił wzdłużnych jest zerowa (bisekcja).
public static class SelfPropulsion
{
    public static double FindRps(in ShipParams p, double U0)
    {
        State s = new State { U = U0 };
        double lo = 0.01, hi = 10.0;
        for (int i = 0; i < 100; i++)
        {
            double mid = 0.5 * (lo + hi);
            Controls c = new Controls { Delta = 0.0, N = mid };
            double X = ShipDynamics.TotalForces(s, c, p).X;
            if (X > 0.0) hi = mid; else lo = mid;
        }
        return 0.5 * (lo + hi);
    }

    // To samo dla ruchu wstecz z prędkością Uast > 0: zwraca obroty ujemne.
    public static double FindRpsAstern(in ShipParams p, double Uast)
    {
        State s = new State { U = -Uast };
        double lo = -10.0, hi = -0.01;          // lo: za dużo ciągu wstecz, hi: za mało
        for (int i = 0; i < 100; i++)
        {
            double mid = 0.5 * (lo + hi);
            Controls c = new Controls { Delta = 0.0, N = mid };
            double X = ShipDynamics.TotalForces(s, c, p).X;
            if (X < 0.0) lo = mid; else hi = mid;
        }
        return 0.5 * (lo + hi);
    }
}
