using ShipSim.Dynamics;
using ShipSim.Ship;

namespace ShipSim.Environment;

// Siły wiatru na część nadwodną.
// Model: napór proporcjonalny do kwadratu prędkości wiatru pozornego,
//   X_A = 1/2 rho_a A_F Cx V_R u_R
//   Y_A = 1/2 rho_a A_L Cy V_R v_R
//   N_A = Y_A * x_cp,   x_cp = (WindLeverNd + WindCpShiftNd * cos(kąt wiatru od dziobu)) * Loa
// gdzie (u_R, v_R) to prędkość powietrza względem statku w układzie statku.
// Jest to postać uproszczona (współczynniki harmoniczne: Cx cos, Cy sin, Cn sin 2) –
// oddaje charakter zjawiska, ale NIE jest charakterystyką aerodynamiczną konkretnego statku.
// Dokładny model wymaga współczynników z badań tunelowych albo regresji (np. Fujiwary).
public static class Wind
{
    public const double RhoAir = 1.225;

    // (vn, ve) – prędkość statku nad dnem w układzie ziemskim.
    public static Forces Compute(in State s, double vn, double ve, in EnvState e, in ShipParams p)
    {
        Forces f = new Forces();
        if (e.WindSpeed <= 0.0) return f;

        // prędkość powietrza (dokąd wieje) względem statku, układ ziemski
        double an = -e.WindSpeed * Math.Cos(e.WindDir) - vn;
        double ae = -e.WindSpeed * Math.Sin(e.WindDir) - ve;
        // obrót do układu statku
        double uR = an * Math.Cos(s.Psi) + ae * Math.Sin(s.Psi);
        double vR = -an * Math.Sin(s.Psi) + ae * Math.Cos(s.Psi);
        double VR = Math.Sqrt(uR * uR + vR * vR);
        if (VR < 1e-9) return f;

        double q = 0.5 * RhoAir * VR;
        f.X = q * p.WindAreaFront * p.WindCx * uR;
        f.Y = q * p.WindAreaSide * p.WindCy * vR;
        double cosFromBow = -uR / VR;   // +1 wiatr pozorny z dziobu, -1 z rufy
        double xcp = (p.WindLeverNd + p.WindCpShiftNd * cosFromBow) * p.Loa;
        f.N = f.Y * xcp;
        return f;
    }
}
