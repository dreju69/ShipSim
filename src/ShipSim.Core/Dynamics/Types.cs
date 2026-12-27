namespace ShipSim.Dynamics;

// Stan ruchu. Ten sam typ służy też jako pochodna stanu (dX0/dt itd.).
//   X0, Y0 – pozycja owręża w układzie ziemskim (X0 na północ, Y0 na wschód) [m]
//   Psi    – kurs [rad], dodatni w prawo
//   U      – prędkość wzdłużna PO WODZIE [m/s]
//   Vm     – prędkość poprzeczna PO WODZIE na owrężu [m/s], dodatnia na prawą burtę
//   R      – prędkość kątowa [rad/s], dodatnia w prawo
public struct State
{
    public double X0, Y0, Psi, U, Vm, R;
}

// Nastawy: kąt steru (dodatni = zwrot w prawo) i obroty śruby [obr/s].
public struct Controls
{
    public double Delta;
    public double N;
}

// Siły i moment w układzie statku, odniesione do owręża.
public struct Forces
{
    public double X, Y, N;
}
