using ShipSim.Dynamics;
using ShipSim.Ship;

namespace ShipSim.Hull;

// Siły hydrodynamiczne na kadłubie.
//
// RUCH NAPRZÓD: wielomiany MMG w v', r' (Yasukawa & Yoshimura 2015) – bez zmian względem etapu 1.
//
// RUCH WSTECZ – MODEL ZASTĘPCZY: kadłub traktowany jak symetryczny dziób-rufa, czyli ruch wstecz
// liczy się jak ruch naprzód kadłuba odbitego względem owręża:
//     (u, v, r) -> (-u, v, -r),   (X, Y, N) -> (-X, Y, -N).
// W części liniowej daje to: tłumienie boczne (Y'v) i tłumienie obrotu (N'r) bez zmiany,
// zmianę znaku przy Y'r i N'v – tak samo jak w modelu ujednoliconym Yoshimury i in. (MARSIM 2009).
// Współczynniki pozostają jednak te z ruchu naprzód; rufa i dziób rzeczywistego statku się różnią,
// więc wynik jest jakościowy. Opór wstecz przyjęto równy oporowi naprzód.
//
// PRZEJŚCIE: gdy składowa wzdłużna jest mała (|u| < 0,2 U, czyli dryf ponad ok. 78°), oba opisy
// są mieszane płynnie, żeby siły nie miały skoku przy u = 0. W tym zakresie wielomiany i tak
// pracują poza kątami dryfu, dla których je wyznaczono.
public static class HullForces
{
    const double BlendBand = 0.2;

    public static Forces Compute(in State s, in ShipParams p)
    {
        Forces f = new Forces();
        double U = Math.Sqrt(s.U * s.U + s.Vm * s.Vm);
        if (U < 1e-6) return f;

        double c = s.U / U;                       // cosinus kąta dryfu
        if (c >= BlendBand) return Ahead(s.Vm, s.R, U, p);
        if (c <= -BlendBand) return Astern(s.Vm, s.R, U, p);

        double t = (c + BlendBand) / (2.0 * BlendBand);
        double w = t * t * (3.0 - 2.0 * t);       // waga opisu "naprzód": 0 ... 1, gładko
        Forces a = Ahead(s.Vm, s.R, U, p), b = Astern(s.Vm, s.R, U, p);
        f.X = w * a.X + (1.0 - w) * b.X;
        f.Y = w * a.Y + (1.0 - w) * b.Y;
        f.N = w * a.N + (1.0 - w) * b.N;
        return f;
    }

    static Forces Astern(double vm, double r, double U, in ShipParams p)
    {
        Forces m = Ahead(vm, -r, U, p);
        m.X = -m.X;
        m.N = -m.N;
        return m;
    }

    static Forces Ahead(double vm, double rate, double U, in ShipParams p)
    {
        Forces f = new Forces();
        double v = vm / U;              // v'
        double r = rate * p.Lpp / U;    // r'
        double v2 = v * v, r2 = r * r;

        double Xnd = -p.R0 + p.Xvv * v2 + p.Xvr * v * r + p.Xrr * r2 + p.Xvvvv * v2 * v2;
        double Ynd = p.Yv * v + p.Yr * r + p.Yvvv * v2 * v + p.Yvvr * v2 * r + p.Yvrr * v * r2 + p.Yrrr * r2 * r;
        double Nnd = p.Nv * v + p.Nr * r + p.Nvvv * v2 * v + p.Nvvr * v2 * r + p.Nvrr * v * r2 + p.Nrrr * r2 * r;

        double q = 0.5 * p.Rho * p.Lpp * p.D * U * U;
        f.X = q * Xnd;
        f.Y = q * Ynd;
        f.N = q * p.Lpp * Nnd;
        return f;
    }
}
