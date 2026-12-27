using ShipSim.Dynamics;
using ShipSim.Propeller;
using ShipSim.Ship;

namespace ShipSim.Rudder;

// Siły na sterze.
//   Statek naprzód, obroty naprzód – model MMG bez zmian.
//   Pozostałe przypadki – MODEL ZASTĘPCZY:
//     - bez naporu naprzód ster opływa tylko woda z ruchu statku (brak strumienia zaśrubowego);
//     - przy bardzo małym lub ujemnym posuwie i obrotach naprzód prędkość strumienia bierze się
//       z granicy wzoru MMG dla J -> 0 (ster działa także na statku stojącym i cofającym się);
//     - opływ od rufy (u_R < 0): siła normalna zmienia zwrot, skuteczność mnoży się przez
//       AsternRudderFactor, pomija się oddziaływanie kadłuba (a_H = 0, t_R = 0) i prostowanie strumienia.
public static class RudderForces
{
    public static Forces Compute(in State s, in Controls c, in PropellerResult prop, in ShipParams p)
    {
        Forces f = new Forces();
        double U = Math.Sqrt(s.U * s.U + s.Vm * s.Vm);
        bool thrustAhead = c.N > 1e-6 && prop.Kt > 0.0;
        if (U < 1e-6 && !thrustAhead) return f;

        // --- prędkość wzdłużna napływu na ster ---
        double uP = s.U * (1.0 - prop.Wp);
        double uR;
        if (thrustAhead && prop.Jp > 1e-3)
        {
            double a = 1.0 + p.Kappa * (Math.Sqrt(1.0 + 8.0 * prop.Kt / (Math.PI * prop.Jp * prop.Jp)) - 1.0);
            uR = p.Eps * uP * Math.Sqrt(p.Eta * a * a + (1.0 - p.Eta));
        }
        else if (thrustAhead)
        {
            double slip = p.Eps * Math.Sqrt(p.Eta) * p.Kappa * c.N * p.Dp * Math.Sqrt(8.0 * prop.Kt / Math.PI);
            uR = slip + Math.Min(s.U, 0.0);
        }
        else
        {
            uR = s.U >= 0.0 ? p.Eps * uP : s.U;
        }

        // --- prędkość poprzeczna napływu ---
        double vR;
        if (s.U >= 0.0 && U > 1e-6)
        {
            double beta = Math.Atan2(-s.Vm, s.U);
            double rNd = s.R * p.Lpp / U;
            double betaR = beta - p.LrNd * rNd;
            double gamma = betaR < 0.0 ? p.GammaNeg : p.GammaPos;
            vR = U * gamma * betaR;                       // prostowanie strumienia przez kadłub
        }
        else
        {
            vR = -(s.Vm + p.XrNd * p.Lpp * s.R);          // lokalna prędkość poprzeczna rufy, bez prostowania
        }

        // --- siła normalna ---
        double alphaR = c.Delta - Math.Atan2(vR, uR);
        double UR2 = uR * uR + vR * vR;
        double FN = 0.5 * p.Rho * p.Ar * UR2 * p.FAlpha * Math.Sin(alphaR);

        double tR = p.Tr, aH = p.AH;
        if (uR < 0.0) { FN *= p.AsternRudderFactor; tR = 0.0; aH = 0.0; }

        // --- składowe w układzie statku ---
        double xR = p.XrNd * p.Lpp;
        double xH = p.XhNd * p.Lpp;
        f.X = -(1.0 - tR) * FN * Math.Sin(c.Delta);
        f.Y = -(1.0 + aH) * FN * Math.Cos(c.Delta);
        f.N = -(xR + aH * xH) * FN * Math.Cos(c.Delta);
        return f;
    }
}
