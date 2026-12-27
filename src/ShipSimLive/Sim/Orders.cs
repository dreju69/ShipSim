namespace ShipSimLive.Sim;

// Nastawy z mostka. Kąty w radianach, obroty w obr/s.
public struct Orders
{
    public int Mode;            // 0 = ster ręczny, 1 = autopilot (utrzymanie kursu)
    public double Rudder;       // nastawa steru (tryb ręczny), + w prawo
    public double Heading;      // kurs zadany (autopilot)
    public double ApLimit;      // największe wychylenie steru dozwolone autopilotowi
    public double Rps;          // nastawa obrotów śruby
    public double SpeedKn;      // nastawa prędkości, z której wyliczono Rps (do wyświetlania)
}
