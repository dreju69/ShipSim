using ShipSim.Ship;

namespace ShipSim.Rudder;

// Maszyna sterowa: ster dąży do nastawy z ograniczoną prędkością i wychyleniem.
// Wywoływana raz na krok czasu, przed całkowaniem (ster stały w obrębie kroku).
public static class SteeringGear
{
    public static double Update(double delta, double deltaCmd, double dt, in ShipParams p)
    {
        double cmd = Math.Clamp(deltaCmd, -p.RudderMax, p.RudderMax);
        double maxStep = p.RudderRateMax * dt;
        double step = Math.Clamp(cmd - delta, -maxStep, maxStep);
        return delta + step;
    }
}
