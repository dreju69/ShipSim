namespace ShipSimLive.Recording;

// Jeden wiersz nagrania próby: stan, nastawy wykonane, nastawy zadane i środowisko.
// Jednostki SI, kąty w radianach. Wiersz zapisywany co SimWorld.RecordEvery kroków.
public struct TrialRow
{
    public double T;
    public double X0, Y0, Psi, U, Vm, R;     // stan (U, Vm po wodzie)
    public double Delta, N;                  // ster i obroty rzeczywiste
    public double ApInt;                     // stan autopilota (całka błędu kursu)
    public int Mode;
    public double RudderOrd, HeadingOrd, ApLimit, RpsOrd;
    public double WindSpeed, WindDir, CurSpeed, CurDir;
    public double Depth;                     // głębokość [m], 0 = woda głęboka
    public double Z, Phi, Theta, W, P, Q;    // ruch pionowy, przechył, przegłębienie (statki 6 DOF; dla 3 DOF zawsze 0)
}
