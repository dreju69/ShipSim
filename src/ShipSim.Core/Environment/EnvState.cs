namespace ShipSim.Environment;

// Warunki zewnętrzne. Kąty w radianach, prędkości w m/s, głębokość w m.
//   Prąd: jednorodny i stały; CurrentDir = kierunek, W KTÓRYM płynie woda.
//   Wiatr rzeczywisty: WindDir = kierunek, Z KTÓREGO wieje.
//   Głębokość: jednorodna; 0 = woda głęboka (współczynniki statku bez zmian – patrz ShallowWater.cs).
// Wartość domyślna (same zera) = woda spokojna i głęboka, bez wiatru.
public struct EnvState
{
    public double CurrentSpeed, CurrentDir;
    public double WindSpeed, WindDir;
    public double Depth;
}
