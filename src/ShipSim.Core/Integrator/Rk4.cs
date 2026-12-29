using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Ship;

namespace ShipSim.Integrator;

// Klasyczna metoda Rungego-Kutty 4. rzędu; nastawy stałe w obrębie kroku.
public static class Rk4
{
    public static State Step(in State s, in Controls c, in ShipParams p, double dt)
    {
        EnvState calm = new EnvState();
        return Step(s, c, p, calm, dt);
    }

    public static State Step(in State s, in Controls c, in ShipParams p, in EnvState e, double dt)
    {
        State k1 = ShipDynamics.Derivatives(s, c, p, e);
        State k2 = ShipDynamics.Derivatives(AddScaled(s, k1, 0.5 * dt), c, p, e);
        State k3 = ShipDynamics.Derivatives(AddScaled(s, k2, 0.5 * dt), c, p, e);
        State k4 = ShipDynamics.Derivatives(AddScaled(s, k3, dt), c, p, e);

        State n = s;
        n.X0  += dt / 6.0 * (k1.X0  + 2 * k2.X0  + 2 * k3.X0  + k4.X0);
        n.Y0  += dt / 6.0 * (k1.Y0  + 2 * k2.Y0  + 2 * k3.Y0  + k4.Y0);
        n.Psi += dt / 6.0 * (k1.Psi + 2 * k2.Psi + 2 * k3.Psi + k4.Psi);
        n.U   += dt / 6.0 * (k1.U   + 2 * k2.U   + 2 * k3.U   + k4.U);
        n.Vm  += dt / 6.0 * (k1.Vm  + 2 * k2.Vm  + 2 * k3.Vm  + k4.Vm);
        n.R   += dt / 6.0 * (k1.R   + 2 * k2.R   + 2 * k3.R   + k4.R);
        if (p.S6 == null) return n;

        n.Z     += dt / 6.0 * (k1.Z     + 2 * k2.Z     + 2 * k3.Z     + k4.Z);
        n.Phi   += dt / 6.0 * (k1.Phi   + 2 * k2.Phi   + 2 * k3.Phi   + k4.Phi);
        n.Theta += dt / 6.0 * (k1.Theta + 2 * k2.Theta + 2 * k3.Theta + k4.Theta);
        n.W     += dt / 6.0 * (k1.W     + 2 * k2.W     + 2 * k3.W     + k4.W);
        n.P     += dt / 6.0 * (k1.P     + 2 * k2.P     + 2 * k3.P     + k4.P);
        n.Q     += dt / 6.0 * (k1.Q     + 2 * k2.Q     + 2 * k3.Q     + k4.Q);
        return n;
    }

    private static State AddScaled(in State s, in State d, double h)
    {
        State r = s;
        r.X0 += h * d.X0; r.Y0 += h * d.Y0; r.Psi += h * d.Psi;
        r.U += h * d.U;   r.Vm += h * d.Vm; r.R += h * d.R;
        r.Z += h * d.Z;   r.Phi += h * d.Phi; r.Theta += h * d.Theta;
        r.W += h * d.W;   r.P += h * d.P;   r.Q += h * d.Q;
        return r;
    }
}
