using ShipSim.Dynamics;
using ShipSim.Ship;

namespace ShipSimLive.Sim;

// Autopilot kursowy: regulator PID.
//   ster = Kp * błąd + (Kp / Ti) * całka(błąd) - Kd * prędkość kątowa
// Wzmocnienia są danymi statku (ApKp, ApKd, ApTi w pliku statku).
// Przy ruchu wstecz bez naporu naprzód ster działa odwrotnie (rufa idzie w stronę wychylenia),
// więc nastawa autopilota zmienia znak.
// Całka narasta tylko przy małym błędzie (|błąd| < 5°) i gdy ster nie jest na ograniczeniu.
public static class Autopilot
{
    public const double IntegBand = 5.0 * Math.PI / 180.0;

    public static double WrapPi(double a)
    {
        a = Math.IEEERemainder(a, 2.0 * Math.PI);
        return a;
    }

    // integ – całka błędu kursu [rad*s]; stan regulatora, zapisywany w nagraniu.
    public static double Rudder(in State s, double rps, in Orders o, ref double integ, double dt, in ShipParams p)
    {
        double err = WrapPi(o.Heading - s.Psi);
        double raw = p.ApKp * err + p.ApKp / p.ApTi * integ - p.ApKd * s.R;
        double cmd = Math.Clamp(raw, -o.ApLimit, o.ApLimit);
        if (Math.Abs(err) < IntegBand && raw == cmd) integ += err * dt;
        if (s.U < 0.0 && rps <= 0.0) cmd = -cmd;
        return cmd;
    }
}
