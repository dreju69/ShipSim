namespace ShipSim.Dynamics;

// Stan ruchu. Ten sam typ służy też jako pochodna stanu (dX0/dt itd.).
//   X0, Y0 – pozycja owręża w układzie ziemskim (X0 na północ, Y0 na wschód) [m]
//   Psi    – kurs [rad], dodatni w prawo
//   U      – prędkość wzdłużna PO WODZIE [m/s]
//   Vm     – prędkość poprzeczna PO WODZIE na owrężu [m/s], dodatnia na prawą burtę
//   R      – prędkość kątowa [rad/s], dodatnia w prawo
// Tylko statki 6 DOF (ShipParams.S6 != null; dla pozostałych zawsze 0), osie związane ze statkiem, z w dół:
//   Z      – zanurzenie początku układu (owręże, wodnica pływania) względem położenia równowagi [m], + w dół
//   Phi    – przechył [rad], dodatni na prawą burtę;  Theta – przegłębienie [rad], dodatnie = dziób w górę
//   W, P, Q – prędkość pionowa [m/s], prędkości kątowe przechyłu i przegłębienia [rad/s]
public struct State
{
    public double X0, Y0, Psi, U, Vm, R;
    public double Z, Phi, Theta, W, P, Q;
}

// Przejście między układem statku a ziemskim (kąty Eulera zyx, Fossen i Fjellstad 1995).
// Bez przechyłu, przegłębienia i ruchu pionowego są to dotychczasowe wzory 3 DOF, liczone tak samo co do bitu.
public static class Kinematics
{
    // Składowe poziome prędkości: północna i wschodnia (po wodzie).
    public static void NorthEast(in State s, out double vn, out double ve)
    {
        double cp = Math.Cos(s.Psi), sp = Math.Sin(s.Psi);
        if (s.Phi == 0.0 && s.Theta == 0.0 && s.W == 0.0)
        {
            vn = s.U * cp - s.Vm * sp;
            ve = s.U * sp + s.Vm * cp;
            return;
        }
        double cf = Math.Cos(s.Phi), sf = Math.Sin(s.Phi), ct = Math.Cos(s.Theta), st = Math.Sin(s.Theta);
        vn = s.U * cp * ct + s.Vm * (cp * st * sf - sp * cf) + s.W * (sp * sf + cp * cf * st);
        ve = s.U * sp * ct + s.Vm * (cp * cf + sf * st * sp) + s.W * (st * sp * cf - cp * sf);
    }

    // Dodanie poziomego przyrostu prędkości (dn, de) do prędkości w układzie statku.
    public static void AddNorthEast(ref State s, double dn, double de)
    {
        double cp = Math.Cos(s.Psi), sp = Math.Sin(s.Psi);
        if (s.Phi == 0.0 && s.Theta == 0.0)
        {
            s.U += dn * cp + de * sp;
            s.Vm += -dn * sp + de * cp;
            return;
        }
        double cf = Math.Cos(s.Phi), sf = Math.Sin(s.Phi), ct = Math.Cos(s.Theta), st = Math.Sin(s.Theta);
        s.U += dn * cp * ct + de * sp * ct;
        s.Vm += dn * (cp * st * sf - sp * cf) + de * (cp * cf + sf * st * sp);
        s.W += dn * (sp * sf + cp * cf * st) + de * (st * sp * cf - cp * sf);
    }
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
