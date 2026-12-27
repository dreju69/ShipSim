using ShipSim.Dynamics;
using ShipSim.Ship;

namespace ShipSim.Propeller;

// Wynik obliczeń śruby – ster potrzebuje K_T, J_P i w_P.
public struct PropellerResult
{
    public double X;    // napór netto wzdłuż statku [N] (ujemny = wstecz)
    public double Wp;   // współczynnik strumienia nadążającego
    public double Jp;   // współczynnik posuwu (tylko obroty naprzód)
    public double Kt;   // współczynnik naporu (tylko obroty naprzód; 0 przy obrotach wstecz)
}

// Cztery przypadki pracy śruby stałej:
//   statek naprzód, obroty naprzód – model MMG bez zmian (jedyny oparty na danych statku);
//   statek wstecz,  obroty naprzód – ten sam wielomian K_T przy ujemnym J, bez strumienia nadążającego;
//   obroty wstecz – MODEL ZASTĘPCZY: napór = AsternThrustFactor * napór z wielomianu K_T,
//                   przy ruchu wstecz dla J liczonego z prędkości wstecz, przy ruchu naprzód
//                   (hamowanie) dla J = 0. Nie jest to charakterystyka czteroćwiartkowa śruby.
// Pominięto: siłę boczną i moment od śruby pracującej wstecz (zarzucanie rufy), opór śruby zatrzymanej.
public static class PropellerForces
{
    public static PropellerResult Compute(in State s, in Controls c, in ShipParams p)
    {
        PropellerResult res = new PropellerResult();
        double U = Math.Sqrt(s.U * s.U + s.Vm * s.Vm);

        if (s.U >= 0.0)
        {
            // kąt dryfu w miejscu śruby
            double beta = Math.Atan2(-s.Vm, s.U);
            double rNd = U > 1e-6 ? s.R * p.Lpp / U : 0.0;
            double betaP = beta - p.XpNd * rNd;
            double C2 = betaP > 0.0 ? p.C2Pos : p.C2Neg;
            res.Wp = 1.0 - (1.0 - p.Wp0) * (1.0 + (1.0 - Math.Exp(-p.C1 * Math.Abs(betaP))) * (C2 - 1.0));
        }
        // przy ruchu wstecz śruba jest od strony napływu: Wp = 0

        double n = c.N;
        if (Math.Abs(n) < 1e-6) return res;   // śruba stoi – brak naporu

        double thrustUnit = p.Rho * n * n * Math.Pow(p.Dp, 4);
        if (n > 0.0)
        {
            res.Jp = Math.Max(s.U * (1.0 - res.Wp) / (n * p.Dp), -1.0);
            res.Kt = p.K0 + p.K1 * res.Jp + p.K2 * res.Jp * res.Jp;
            res.X = (1.0 - p.Tp) * thrustUnit * res.Kt;
        }
        else
        {
            double js = s.U < 0.0 ? -s.U / (-n * p.Dp) : 0.0;
            double kt = p.K0 + p.K1 * js + p.K2 * js * js;
            res.X = -(1.0 - p.Tp) * p.AsternThrustFactor * thrustUnit * kt;
        }
        return res;
    }
}
