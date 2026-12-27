using System.Globalization;
using ShipSim.Dynamics;
using ShipSim.Integrator;
using ShipSim.Rudder;
using ShipSim.Ship;

namespace ShipSim.Maneuvers;

public struct TurningResult
{
    public double Advance;          // przemieszczenie wzdłuż kursu początkowego przy zmianie kursu o 90° [m]
    public double Transfer;         // przemieszczenie poprzeczne przy 90° [m]
    public double TacticalDiameter; // przemieszczenie poprzeczne przy 180° [m]
    public double SteadyDiameter;   // średnica cyrkulacji ustalonej 2U/|r| na końcu [m]
    public double SteadySpeed;      // prędkość na końcu [m/s]
    public double SteadyDrift;      // kąt dryfu na końcu [rad]
}

// Próba cyrkulacji: start z ruchu prostoliniowego U0, w t=0 nastawa steru deltaCmd.
public static class TurningCircle
{
    public static TurningResult Run(in ShipParams p, double U0, double rps, double deltaCmd,
                                    double dt, double tEnd, string? csvPath)
    {
        TurningResult res = new TurningResult();
        State s = new State { U = U0 };
        Controls c = new Controls { Delta = 0.0, N = rps };

        bool got90 = false, got180 = false;
        double sign = Math.Sign(deltaCmd);

        using StreamWriter? w = csvPath != null ? new StreamWriter(csvPath) : null;
        w?.WriteLine("t;x0;y0;psi_deg;u;vm;r_degs;delta_deg");

        for (double t = 0.0; t <= tEnd; t += dt)
        {
            if (w != null) WriteRow(w, t, s, c);

            double turned = sign * s.Psi;   // kąt zwrotu dodatni w kierunku cyrkulacji
            if (!got90 && turned >= Math.PI / 2)
            {
                res.Advance = s.X0;
                res.Transfer = Math.Abs(s.Y0);
                got90 = true;
            }
            if (!got180 && turned >= Math.PI)
            {
                res.TacticalDiameter = Math.Abs(s.Y0);
                got180 = true;
            }

            c.Delta = SteeringGear.Update(c.Delta, deltaCmd, dt, p);
            s = Rk4.Step(s, c, p, dt);
        }

        double U = Math.Sqrt(s.U * s.U + s.Vm * s.Vm);
        res.SteadySpeed = U;
        res.SteadyDiameter = 2.0 * U / Math.Abs(s.R);
        res.SteadyDrift = Math.Atan2(-s.Vm, s.U);
        return res;
    }

    private static void WriteRow(StreamWriter w, double t, in State s, in Controls c)
    {
        CultureInfo ci = CultureInfo.InvariantCulture;
        w.WriteLine(string.Join(";",
            t.ToString("F1", ci), s.X0.ToString("F2", ci), s.Y0.ToString("F2", ci),
            (s.Psi * 180 / Math.PI).ToString("F3", ci), s.U.ToString("F4", ci), s.Vm.ToString("F4", ci),
            (s.R * 180 / Math.PI).ToString("F5", ci), (c.Delta * 180 / Math.PI).ToString("F2", ci)));
    }
}
