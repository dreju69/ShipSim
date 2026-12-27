namespace ShipSim.Environment;

// Prąd jednorodny i stały w czasie.
// Przy takim prądzie równania ruchu względem wody są ścisłe: prędkości stanu (U, Vm)
// to prędkości PO WODZIE, siły hydrodynamiczne liczy się z nich bez zmian,
// a prąd dochodzi tylko w kinematyce (prędkość nad dnem = po wodzie + prąd).
// Nie obejmuje: prądu zmiennego w przestrzeni (uskoki, zakola rzeki) – wymaga sił dodatkowych.
public static class Current
{
    // Składowe prądu w układzie ziemskim: północna i wschodnia [m/s].
    public static void NorthEast(in EnvState e, out double cn, out double ce)
    {
        cn = e.CurrentSpeed * Math.Cos(e.CurrentDir);
        ce = e.CurrentSpeed * Math.Sin(e.CurrentDir);
    }
}
