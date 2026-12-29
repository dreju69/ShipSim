using ShipSim.Environment;
using ShipSim.Hull;
using ShipSim.Propeller;
using ShipSim.Rudder;
using ShipSim.Ship;

namespace ShipSim.Dynamics;

// Statki z danymi 6 DOF (ShipParams.S6) liczy SixDofDynamics; pozostałe – równania poniżej.
//
// Równania ruchu MMG (3 DOF, początek układu na owrężu):
//   (m+mx) du/dt - (m+my) v r - xG m r^2           = X
//   (m+my) dv/dt + (m+mx) u r + xG m dr/dt         = Y
//   (IzG + xG^2 m + Jz) dr/dt + xG m (dv/dt + u r)  = N
public static class ShipDynamics
{
    public static Forces TotalForces(in State s, in Controls c, in ShipParams p)
    {
        Forces h = HullForces.Compute(s, p);
        PropellerResult pr = PropellerForces.Compute(s, c, p);
        Forces r = RudderForces.Compute(s, c, pr, p);

        Forces t = new Forces();
        t.X = h.X + pr.X + r.X;
        t.Y = h.Y + r.Y;
        t.N = h.N + r.N;
        return t;
    }

    // Woda spokojna, bez wiatru.
    public static State Derivatives(in State s, in Controls c, in ShipParams p)
    {
        EnvState calm = new EnvState();
        return Derivatives(s, c, p, calm);
    }

    // Z prądem, wiatrem i głębokością. Prędkości stanu (U, Vm) są prędkościami PO WODZIE.
    // Płytka woda zmienia tylko współczynniki statku (ShallowWater.Apply); przy e.Depth = 0 – bez zmian.
    // Zmiana mas dodanych z głębokością jest traktowana quasi-statycznie (bez członu d(m_y)/dt).
    public static State Derivatives(in State s, in Controls c, in ShipParams deep, in EnvState e)
    {
        ShipParams p = e.Depth > 0.0 ? ShallowWater.Apply(deep, e.Depth) : deep;

        // prędkość nad dnem (potrzebna do wiatru pozornego i do kinematyki)
        Current.NorthEast(e, out double cn, out double ce);
        Kinematics.NorthEast(s, out double vn, out double ve);
        vn += cn; ve += ce;

        if (p.S6 != null) return SixDofDynamics.Derivatives(s, c, p, p.S6, e, vn, ve);

        Forces F = TotalForces(s, c, p);
        Forces W = Wind.Compute(s, vn, ve, e, p);
        F.X += W.X; F.Y += W.Y; F.N += W.N;

        double m = p.M, xG = p.XG;

        // równanie wzdłużne – niezależne
        double du = (F.X + (m + p.My) * s.Vm * s.R + xG * m * s.R * s.R) / (m + p.Mx);

        // równania poprzeczne i odchylenia – układ 2x2:
        //   a11 dv + a12 dr = b1
        //   a21 dv + a22 dr = b2
        double a11 = m + p.My, a12 = xG * m;
        double a21 = xG * m,   a22 = p.IzG + xG * xG * m + p.Jz;
        double b1 = F.Y - (m + p.Mx) * s.U * s.R;
        double b2 = F.N - xG * m * s.U * s.R;
        double det = a11 * a22 - a12 * a21;
        double dv = (b1 * a22 - a12 * b2) / det;
        double dr = (a11 * b2 - a21 * b1) / det;

        // kinematyka
        State d = new State();
        d.X0 = vn;
        d.Y0 = ve;
        d.Psi = s.R;
        d.U = du;
        d.Vm = dv;
        d.R = dr;
        return d;
    }
}
