using ShipSim.Environment;
using ShipSim.Hull;
using ShipSim.Propeller;
using ShipSim.Rudder;
using ShipSim.Ship;

namespace ShipSim.Dynamics;

// Ruch statku w 6 stopniach swobody:  (M_RB + M_A) dnu/dt + C_RB(nu) nu + g(eta) + D nu = tau.
//   Układ związany ze statkiem: początek na owrężu, w płaszczyźnie symetrii, na wodnicy pływania;
//   x na dziób, y na prawą burtę, z w dół. nu = (u, v, w, p, q, r).
//
// M_RB, C_RB(nu) nu: Newton-Euler względem punktu O poza środkiem ciężkości (Fossen i Fjellstad 1995):
//     F = m [w x v + w x (w x r_G)],   M = w x (I_O w) + m r_G x (w x v).
// Siły w płaszczyźnie: te same moduły co dla statków 3 DOF (Hull, Propeller, Rudder – MMG), przyłożone na swoich wysokościach.
//   Jak w MMG, z członów Coriolisa mas dodanych zostają tylko m_y v r i -m_x u r. Pełna macierz C_A(nu) policzyłaby
//   podwójnie moment Munka, który jest już w pochodnej N'v.
// Przechył, nurzanie, kiwanie: Taimuri i in. 2020 [T] – człony hydrostatyczne z (2), masy dodane z tab. 5,
//   tłumienie 2 zeta omega M z (2)-(3); zeta(Fn) odczytano z rys. 6 [T] (wykres, więc z dokładnością ok. 0,003).
//
// ODSTĘPSTWO OD [T]: sprzężenie boczno-przechyłowe mas dodanych. W tab. 5 jest Y_pdot = Y_vdot (KG - T/2) (założenie
//   autorów). Przy początku układu na wodnicy masa dodana m_y działa T/2 PONIŻEJ początku, co daje człon -m_y T/2;
//   tak przyjęto, bo macierz mas musi być dodatnio określona i zgodna z miejscem przyłożenia siły Y_H (K_H = -Y_H T/2).
// POMINIĘTO (tak samo jak w [T]): wpływ przechyłu na siły w płaszczyźnie, wpływ płytkiej wody na ruchy pionowe i przechył,
//   pamięć cieczy. Pominięto też falowanie i osiadanie (squat).
public static class SixDofDynamics
{
    const double G = 9.81;
    const double FnMax = 0.25;   // zakres wykresu zeta(Fn)

    public static State Derivatives(in State s, in Controls c, in ShipParams p, SixDofData h, in EnvState e, double vn, double ve)
    {
        double m = p.M, xG = p.XG, zG = h.ZG;
        double u = s.U, v = s.Vm, w = s.W, P = s.P, Q = s.Q, R = s.R;

        // --- siły w płaszczyźnie (MMG) na swoich wysokościach ---
        Forces H = HullForces.Compute(s, p);
        PropellerResult pr = PropellerForces.Compute(s, c, p);
        Forces Rd = RudderForces.Compute(s, c, pr, p);
        Forces A = Wind.Compute(s, vn, ve, e, p);
        double hx = H.X + p.My * v * R;      // kadłub razem z członami Coriolisa mas dodanych
        double hy = H.Y - p.Mx * u * R;

        // moment siły (X, Y) przyłożonej na wysokości z:  K = -z Y,  M = z X
        Span<double> f = stackalloc double[6];
        f[0] = hx + pr.X + Rd.X + A.X;
        f[1] = hy + Rd.Y + A.Y;
        f[2] = 0.0;
        f[3] = -h.ZH * hy - h.ZR * Rd.Y + h.WindArm * A.Y;
        f[4] = h.ZH * hx + h.ZP * pr.X + h.ZR * Rd.X - h.WindArm * A.X;
        f[5] = H.N + Rd.N + A.N;

        // --- bryła sztywna: -C_RB(nu) nu ---
        double Ix = h.IxG + m * zG * zG, Iy = h.IyG + m * (xG * xG + zG * zG), Iz = p.IzG + m * xG * xG;
        Span<double> cr = stackalloc double[6];
        Coriolis(m, xG, zG, Ix, Iy, Iz, u, v, w, P, Q, R, cr);
        for (int i = 0; i < 6; i++) f[i] -= cr[i];

        // --- hydrostatyka ([T], wzór 2) ---
        double sf = Math.Sin(s.Phi), cf = Math.Cos(s.Phi), st = Math.Sin(s.Theta), ct = Math.Cos(s.Theta);
        double kz = p.Rho * G * h.Awp * s.Z, mg = m * G;
        f[0] += kz * st;
        f[1] -= kz * sf * ct;
        f[2] -= kz * cf * ct;
        f[3] -= mg * h.GMT * sf * cf * ct;
        f[4] -= mg * h.GML * st * cf * ct;
        f[5] -= mg * (h.GMT - h.GML * ct) * sf * st;

        // --- masy (M_RB + M_A) ---
        double IxA = 0.2 * h.IxG, IyA = 0.9 * h.IyG, zwA = 1.08 * m;      // tab. 5: -K_pdot, -M_qdot, -Z_wdot
        Span<double> a = stackalloc double[36];
        a[0] = m + p.Mx;                       a[4] = m * zG + p.Mx * h.ZH;
        a[7] = m + p.My;                       a[9] = -m * zG - p.My * h.ZH;   a[11] = m * xG;
        a[14] = m + zwA;                       a[16] = -m * xG + 0.9 * h.IyG / p.Lpp;
        a[21] = Ix + IxA + p.My * h.ZH * h.ZH; a[23] = -m * xG * zG + 0.0085 * h.IyG;
        a[28] = Iy + IyA + p.Mx * h.ZH * h.ZH;
        a[35] = Iz + p.Jz;
        for (int i = 0; i < 6; i++) for (int j = 0; j < i; j++) a[i * 6 + j] = a[j * 6 + i];

        // --- tłumienie ruchów pionowych i przechyłu ---
        Damping(p, h, Math.Abs(u), out double bw, out double bp, out double bq);
        f[2] -= bw * w;
        f[3] -= bp * P;
        f[4] -= bq * Q;

        Solve(a, f);

        State d = new State();
        d.X0 = vn;
        d.Y0 = ve;
        d.Z = -u * st + v * ct * sf + w * ct * cf;
        d.Phi = P + Q * sf * st / ct + R * cf * st / ct;
        d.Theta = Q * cf - R * sf;
        d.Psi = Q * sf / ct + R * cf / ct;
        d.U = f[0]; d.Vm = f[1]; d.W = f[2];
        d.P = f[3]; d.Q = f[4]; d.R = f[5];
        return d;
    }

    // C_RB(nu) nu; iloczyn odśrodkowy I_xz bryły względem G przyjęto 0.
    public static void Coriolis(double m, double xG, double zG, double Ix, double Iy, double Iz,
                                double u, double v, double w, double p, double q, double r, Span<double> c)
    {
        double ax = q * w - r * v, ay = r * u - p * w, az = p * v - q * u;      // w x v
        double wr = p * xG + r * zG, w2 = p * p + q * q + r * r;                // w x (w x r_G) = w (w.r_G) - r_G w^2
        c[0] = m * (ax + p * wr - xG * w2);
        c[1] = m * (ay + q * wr);
        c[2] = m * (az + r * wr - zG * w2);
        double Ixz = -m * xG * zG;                                              // element (1,3) macierzy I_O
        double hx = Ix * p + Ixz * r, hy = Iy * q, hz = Ixz * p + Iz * r;
        c[3] = q * hz - r * hy - m * zG * ay;
        c[4] = r * hx - p * hz + m * (zG * ax - xG * az);
        c[5] = p * hy - q * hx + m * xG * ay;
    }

    // Współczynniki tłumienia B = 2 zeta omega M ([T], wzory 2-3).
    public static void Damping(in ShipParams p, SixDofData h, double u, out double bw, out double bp, out double bq)
    {
        double fn = Math.Min(u / Math.Sqrt(G * p.Lpp), FnMax);
        double zw = 0.115 + 0.067 * fn, zp = 0.025 + 0.041 * fn, zq = 0.115 + 0.097 * fn;
        double mw = 2.08 * p.M, ip = 1.2 * h.IxG, iq = 1.9 * h.IyG;
        bw = 2.0 * zw * Math.Sqrt(p.Rho * G * h.Awp * mw);
        bp = 2.0 * zp * Math.Sqrt(p.M * G * Math.Max(h.GMT, 0.0) * ip);
        bq = 2.0 * zq * Math.Sqrt(p.M * G * h.GML * iq);
    }

    // Układ 6x6, macierz symetryczna dodatnio określona: rozkład Cholesky'ego w miejscu, wynik w b.
    public static void Solve(Span<double> a, Span<double> b)
    {
        for (int j = 0; j < 6; j++)
        {
            double d = a[j * 6 + j];
            for (int k = 0; k < j; k++) d -= a[j * 6 + k] * a[j * 6 + k];
            if (!(d > 0.0)) throw new InvalidOperationException("Macierz mas nie jest dodatnio określona.");
            d = Math.Sqrt(d); a[j * 6 + j] = d;
            for (int i = j + 1; i < 6; i++)
            {
                double t = a[i * 6 + j];
                for (int k = 0; k < j; k++) t -= a[i * 6 + k] * a[j * 6 + k];
                a[i * 6 + j] = t / d;
            }
        }
        for (int i = 0; i < 6; i++) { double t = b[i]; for (int k = 0; k < i; k++) t -= a[i * 6 + k] * b[k]; b[i] = t / a[i * 6 + i]; }
        for (int i = 5; i >= 0; i--) { double t = b[i]; for (int k = i + 1; k < 6; k++) t -= a[k * 6 + i] * b[k]; b[i] = t / a[i * 6 + i]; }
    }
}
