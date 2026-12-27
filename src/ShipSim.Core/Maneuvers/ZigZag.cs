using ShipSim.Dynamics;
using ShipSim.Integrator;
using ShipSim.Rudder;
using ShipSim.Ship;

namespace ShipSim.Maneuvers;

public struct ZigZagResult
{
    public double FirstOvershoot;   // pierwszy kąt przeregulowania [rad]
    public double SecondOvershoot;  // drugi kąt przeregulowania [rad]
}

// Próba zygzakowa delta/psi (np. 10/10, 20/20), pierwsze wychylenie w prawo.
public static class ZigZag
{
    public static ZigZagResult Run(in ShipParams p, double U0, double rps,
                                   double deltaZ, double psiZ, double dt, double tEnd)
    {
        ZigZagResult res = new ZigZagResult();
        State s = new State { U = U0 };
        Controls c = new Controls { Delta = 0.0, N = rps };

        double deltaCmd = +deltaZ;
        int switches = 0;
        double maxPsi = double.MinValue;   // ekstremum po 1. przełączeniu
        double minPsi = double.MaxValue;   // ekstremum po 2. przełączeniu

        for (double t = 0.0; t <= tEnd; t += dt)
        {
            if (deltaCmd > 0 && s.Psi >= psiZ)
            {
                deltaCmd = -deltaZ;
                switches++;
                if (switches == 3) { res.SecondOvershoot = -minPsi - psiZ; break; }
            }
            else if (deltaCmd < 0 && s.Psi <= -psiZ)
            {
                deltaCmd = +deltaZ;
                switches++;
                if (switches == 2) res.FirstOvershoot = maxPsi - psiZ;
            }

            if (switches == 1) maxPsi = Math.Max(maxPsi, s.Psi);
            if (switches == 2) minPsi = Math.Min(minPsi, s.Psi);

            c.Delta = SteeringGear.Update(c.Delta, deltaCmd, dt, p);
            s = Rk4.Step(s, c, p, dt);
        }
        return res;
    }
}
