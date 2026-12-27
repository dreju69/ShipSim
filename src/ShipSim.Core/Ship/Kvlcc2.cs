namespace ShipSim.Ship;

// Dane statku wzorcowego KVLCC2 w skali rzeczywistej – wersja wpisana w kod.
// Te same dane są w pliku ShipSimLive/statki/kvlcc2.json; zgodność sprawdza kontrola K0.
//
// Źródło: Yasukawa H., Yoshimura Y., "Introduction of MMG standard method for ship maneuvering
// predictions", J. Mar. Sci. Technol. 20 (2015) 37-52.
// STAN SPRAWDZENIA (XI 2026):
//   potwierdzone w źródłach (tekst artykułu; tab. 1 i 5 w Dai i in., PMRes 2019, cytujące ten artykuł):
//     wymiary, wyporność, x_G, D_P, H_R, A_R, m'x, m'y, J'z, t_P, w_P0, k0-k2, C1, C2, t_R, a_H, x'H,
//     epsilon, kappa, l'R, gamma_R, f_alfa, kzz, U0, prędkość steru w skali rzeczywistej;
//     R'0 i 16 pochodnych kadłuba – tab. 3 źródła, skala modelu (sprawdzone 13 XII 2026);
//   NIEPOTWIERDZONE: x'P = -0,48 (nie ma go w źródle);
//   NIEROZSTRZYGNIĘTE: R'0 dla skali rzeczywistej (artykuł liczy opór tarcia wzorem Schoenherra).
public static class Kvlcc2
{
    public static ShipParams Create()
    {
        ShipParams p = new ShipParams();

        p.Name = "KVLCC2 (skala rzeczywista)";
        p.ServiceSpeedKn = 15.5;
        p.EngineRampS = 90.0;       // założone
        p.AsternThrustFactor = 0.6; p.AsternRpmFraction = 0.7; p.AsternRudderFactor = 0.7;   // założone
        p.ApKp = 2.0; p.ApKd = 80.0; p.ApTi = 300.0;   // przyjęte z góry: Kd = 2 L/U0, Ti = 7,5 L/U0

        p.Rho = 1025.0;

        p.Lpp = 320.0;
        p.B = 58.0;
        p.D = 20.8;
        p.Volume = 312622.0;
        p.XG = 11.2;
        p.Kzz = 0.25;

        p.MxNd = 0.022;
        p.MyNd = 0.223;
        p.JzNd = 0.011;

        p.R0 = 0.022;
        p.Xvv = -0.040; p.Xvr = 0.002; p.Xrr = 0.011; p.Xvvvv = 0.771;
        p.Yv = -0.315; p.Yr = 0.083; p.Yvvv = -1.607; p.Yvvr = 0.379; p.Yvrr = -0.391; p.Yrrr = 0.008;
        p.Nv = -0.137; p.Nr = -0.049; p.Nvvv = -0.030; p.Nvvr = -0.294; p.Nvrr = 0.055; p.Nrrr = -0.013;

        p.Dp = 9.86;
        p.Tp = 0.220;
        p.Wp0 = 0.35;                // skala rzeczywista (model L7: 0,40)
        p.K0 = 0.2931; p.K1 = -0.2753; p.K2 = -0.1385;
        p.C1 = 2.0;
        p.C2Pos = 1.6; p.C2Neg = 1.1;
        p.XpNd = -0.48;

        p.Ar = 112.5;
        p.Hr = 15.80;
        p.Tr = 0.387;
        p.AH = 0.312;
        p.XhNd = -0.464;
        p.XrNd = -0.5;
        p.Eps = 1.09;
        p.Kappa = 0.50;
        p.LrNd = -0.710;
        p.GammaNeg = 0.395; p.GammaPos = 0.640;
        p.FAlpha = 2.747;

        // Część nadwodna – WARTOŚCI SZACUNKOWE (KVLCC2 nie ma opublikowanej nadbudówki):
        // zbiornikowiec w stanie załadowanym, wolna burta ok. 9 m, nadbudówka na rufie.
        // Współczynniki ze środka zakresów podawanych dla postaci harmonicznej
        // (Cx 0,5-0,9; Cy 0,7-0,95; Cn 0,05-0,2 – Fossen 2011).
        p.Loa = 333.0;
        p.WindAreaFront = 1200.0;
        p.WindAreaSide = 3800.0;
        p.WindCx = 0.7;
        p.WindCy = 0.9;
        p.WindLeverNd = -0.05;
        p.WindCpShiftNd = 0.25;     // daje Cn = Cy * 0,25 / 2 = 0,11

        p.RudderRateMax = 1.76 * Math.PI / 180.0;   // skala rzeczywista wg artykułu (etap 1: 2,34)
        p.RudderMax = 35.0 * Math.PI / 180.0;

        Derive(ref p);
        return p;
    }

    public static void Derive(ref ShipParams p) { ShipFile.Derive(ref p); }
}
