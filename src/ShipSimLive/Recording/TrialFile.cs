using System.Globalization;
using System.Text;
using ShipSim.Dynamics;
using ShipSim.Environment;
using ShipSim.Ship;
using ShipSimLive.Sim;

namespace ShipSimLive.Recording;

// Zapis i odczyt nagrania próby manewrowej (CSV, separator ';', kropka dziesiętna).
// Pierwsze 19 kolumn (SI, pełna precyzja) i ostatnia (głębokość, od formatu 3) wyznaczają przebieg jednoznacznie.
// Kolumny 20-26 są pochodne, w jednostkach nawigacyjnych – dla wygody w arkuszu; odczyt je pomija.
// Głębokość dopisano NA KOŃCU wiersza, żeby kolumny formatu 2 zostały na swoich miejscach;
// nagrania formatu 1 i 2 (bez tej kolumny) odczytuje się jako wodę głęboką.
// Format 4 (tylko statki 6 DOF): po głębokości 6 kolumn stanu z przechyłem i ruchem pionowym, w nagłówku zanurzenie.
// Opis nagrania z nagłówka pliku.
public struct TrialMeta
{
    public string Name;        // nazwa próby
    public string ShipName;    // nazwa statku
    public string ShipFile;    // plik statku, z którym wykonano próbę
    public double Lpp, Loa, B; // wymiary statku z chwili nagrania (do rysowania i wskaźników)
    public double Draught;     // zanurzenie statku ze zmiennym zanurzeniem [m]; 0 = nie podano
    public double Lat0, Lon0;  // położenie punktu (0, 0) na mapie [°]; NaN = nagranie bez położenia
}

public static class TrialFile
{
    const string Header = "t_s;x0_m;y0_m;psi_rad;u_ms;vm_ms;r_rads;delta_rad;n_rps;tryb;ster_zad_rad;kurs_zad_rad;" +
                          "limit_ap_rad;n_zad_rps;wiatr_ms;wiatr_z_rad;prad_ms;prad_do_rad;ap_calka_rads;" +
                          "kurs_st;kdd_st;v_dno_w;v_woda_w;ster_st;rot_st_min;obr_min;glebokosc_m";
    const string Header6 = ";z_m;przechyl_rad;przeglebienie_rad;w_ms;p_rads;q_rads";

    public static void Save(string path, string name, List<TrialRow> rows, string shipFile, in ShipParams p,
                            double lat0 = double.NaN, double lon0 = double.NaN)
    {
        CultureInfo ci = CultureInfo.InvariantCulture;
        StringBuilder sb = new StringBuilder();
        sb.AppendLine("# ShipSimLive – nagranie próby manewrowej, format " + (p.S6 != null ? 4 : 3));
        sb.AppendLine("# nazwa: " + name);
        sb.AppendLine("# statek: " + p.Name);
        sb.AppendLine("# plik_statku: " + shipFile);
        sb.AppendLine("# wymiary_m: Lpp=" + p.Lpp.ToString(ci) + "; Loa=" + p.Loa.ToString(ci) + "; B=" + p.B.ToString(ci));
        if (p.Form != null) sb.AppendLine("# zanurzenie_m: " + p.D.ToString("R", ci));
        if (!double.IsNaN(lat0) && !double.IsNaN(lon0))
            sb.AppendLine("# poczatek_geo: lat=" + lat0.ToString("R", ci) + "; lon=" + lon0.ToString("R", ci));
        sb.AppendLine("# zapisano: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", ci));
        sb.AppendLine("# krok_calkowania_s: " + SimWorld.Dt.ToString(ci) + "; wiersz co krokow: " + SimWorld.RecordEvery);
        sb.AppendLine("# x0 na polnoc, y0 na wschod; u, vm = predkosci po wodzie; wiatr_z = skad wieje; prad_do = dokad plynie; glebokosc 0 = woda gleboka");
        if (p.S6 != null) sb.AppendLine("# z + w dol od rownowagi; przechyl + na prawa burte; przeglebienie + dziob w gore");
        sb.AppendLine(p.S6 != null ? Header + Header6 : Header);
        foreach (TrialRow r in rows)
        {
            Derived(r, out double sog, out double cog, out double stw, out double _);
            double[] v = { r.T, r.X0, r.Y0, r.Psi, r.U, r.Vm, r.R, r.Delta, r.N };
            foreach (double x in v) sb.Append(x.ToString("R", ci)).Append(';');
            sb.Append(r.Mode).Append(';');
            double[] w = { r.RudderOrd, r.HeadingOrd, r.ApLimit, r.RpsOrd, r.WindSpeed, r.WindDir, r.CurSpeed, r.CurDir, r.ApInt };
            foreach (double x in w) sb.Append(x.ToString("R", ci)).Append(';');
            sb.Append(Deg360(r.Psi).ToString("F2", ci)).Append(';');
            sb.Append(cog.ToString("F2", ci)).Append(';');
            sb.Append(sog.ToString("F3", ci)).Append(';');
            sb.Append(stw.ToString("F3", ci)).Append(';');
            sb.Append((r.Delta * 180 / Math.PI).ToString("F2", ci)).Append(';');
            sb.Append((r.R * 180 / Math.PI * 60).ToString("F2", ci)).Append(';');
            sb.Append((r.N * 60).ToString("F2", ci)).Append(';');
            sb.Append(r.Depth.ToString("R", ci));
            if (p.S6 != null)
                foreach (double x in new[] { r.Z, r.Phi, r.Theta, r.W, r.P, r.Q }) sb.Append(';').Append(x.ToString("R", ci));
            sb.AppendLine();
        }
        File.WriteAllText(path, sb.ToString(), new UTF8Encoding(false));
    }

    // Nagrania w formacie 1 (bez danych statku w nagłówku) powstały na KVLCC2.
    public static List<TrialRow> Load(string path, out TrialMeta meta)
    {
        CultureInfo ci = CultureInfo.InvariantCulture;
        List<TrialRow> rows = new List<TrialRow>();
        meta = new TrialMeta { Name = "", ShipName = "KVLCC2", ShipFile = "kvlcc2.json", Lpp = 320.0, Loa = 333.0, B = 58.0, Lat0 = double.NaN, Lon0 = double.NaN };
        foreach (string line in File.ReadLines(path))
        {
            if (line.StartsWith("# nazwa: ")) { meta.Name = line.Substring(9); continue; }
            if (line.StartsWith("# statek: ")) { meta.ShipName = line.Substring(10); continue; }
            if (line.StartsWith("# plik_statku: ")) { meta.ShipFile = line.Substring(15).Trim(); continue; }
            if (line.StartsWith("# zanurzenie_m: ")) { meta.Draught = double.Parse(line.Substring(16), ci); continue; }
            if (line.StartsWith("# poczatek_geo: "))
            {
                foreach (string part in line.Substring(16).Split(';'))
                {
                    string[] kv = part.Trim().Split('=');
                    if (kv.Length != 2) continue;
                    double v = double.Parse(kv[1], ci);
                    if (kv[0] == "lat") meta.Lat0 = v; else if (kv[0] == "lon") meta.Lon0 = v;
                }
                continue;
            }
            if (line.StartsWith("# wymiary_m: "))
            {
                foreach (string part in line.Substring(13).Split(';'))
                {
                    string[] kv = part.Trim().Split('=');
                    if (kv.Length != 2) continue;
                    double v = double.Parse(kv[1], ci);
                    if (kv[0] == "Lpp") meta.Lpp = v; else if (kv[0] == "Loa") meta.Loa = v; else if (kv[0] == "B") meta.B = v;
                }
                continue;
            }
            if (line.Length == 0 || line[0] == '#' || line[0] == 't') continue;
            string[] f = line.Split(';');
            TrialRow r = new TrialRow();
            r.T = double.Parse(f[0], ci); r.X0 = double.Parse(f[1], ci); r.Y0 = double.Parse(f[2], ci);
            r.Psi = double.Parse(f[3], ci); r.U = double.Parse(f[4], ci); r.Vm = double.Parse(f[5], ci);
            r.R = double.Parse(f[6], ci); r.Delta = double.Parse(f[7], ci); r.N = double.Parse(f[8], ci);
            r.Mode = int.Parse(f[9], ci);
            r.RudderOrd = double.Parse(f[10], ci); r.HeadingOrd = double.Parse(f[11], ci);
            r.ApLimit = double.Parse(f[12], ci); r.RpsOrd = double.Parse(f[13], ci);
            r.WindSpeed = double.Parse(f[14], ci); r.WindDir = double.Parse(f[15], ci);
            r.CurSpeed = double.Parse(f[16], ci); r.CurDir = double.Parse(f[17], ci);
            r.ApInt = double.Parse(f[18], ci);
            if (f.Length > 26) r.Depth = double.Parse(f[26], ci);
            if (f.Length > 32)
            {
                r.Z = double.Parse(f[27], ci); r.Phi = double.Parse(f[28], ci); r.Theta = double.Parse(f[29], ci);
                r.W = double.Parse(f[30], ci); r.P = double.Parse(f[31], ci); r.Q = double.Parse(f[32], ci);
            }
            rows.Add(r);
        }
        return rows;
    }

    // Wielkości pochodne wiersza: prędkość nad dnem [w], kąt drogi nad dnem [°], prędkość po wodzie [w], dryf [°].
    public static void Derived(in TrialRow r, out double sogKn, out double cogDeg, out double stwKn, out double driftDeg)
    {
        Kinematics.NorthEast(new State { Psi = r.Psi, U = r.U, Vm = r.Vm, W = r.W, Phi = r.Phi, Theta = r.Theta }, out double vn, out double ve);
        vn += r.CurSpeed * Math.Cos(r.CurDir);
        ve += r.CurSpeed * Math.Sin(r.CurDir);
        double sog = Math.Sqrt(vn * vn + ve * ve);
        sogKn = sog / Engine.KnToMs;
        cogDeg = sog > 1e-6 ? Deg360(Math.Atan2(ve, vn)) : Deg360(r.Psi);
        stwKn = Math.Sqrt(r.U * r.U + r.Vm * r.Vm) / Engine.KnToMs;
        driftDeg = sog > 1e-6 ? Autopilot.WrapPi(Math.Atan2(ve, vn) - r.Psi) * 180 / Math.PI : 0.0;
    }

    public static double Deg360(double rad)
    {
        double d = rad * 180.0 / Math.PI % 360.0;
        return d < 0 ? d + 360.0 : d;
    }

    // Ponowne przeliczenie nagrania od pierwszego wiersza, z nastawami i środowiskiem z kolejnych wierszy.
    // Zwraca największą różnicę pozycji [m] i kursu [rad] względem zapisu.
    public static void Resimulate(List<TrialRow> rows, in ShipParams p, out double maxPosErr, out double maxPsiErr)
    {
        maxPosErr = 0; maxPsiErr = 0;
        if (rows.Count == 0) return;
        TrialRow a = rows[0];
        State s = new State { X0 = a.X0, Y0 = a.Y0, Psi = a.Psi, U = a.U, Vm = a.Vm, R = a.R,
                              Z = a.Z, Phi = a.Phi, Theta = a.Theta, W = a.W, P = a.P, Q = a.Q };
        Controls c = new Controls { Delta = a.Delta, N = a.N };
        double apInt = a.ApInt;
        for (int i = 0; i < rows.Count; i++)
        {
            TrialRow r = rows[i];
            maxPosErr = Math.Max(maxPosErr, Math.Sqrt(Math.Pow(s.X0 - r.X0, 2) + Math.Pow(s.Y0 - r.Y0, 2)));
            maxPsiErr = Math.Max(maxPsiErr, Math.Abs(s.Psi - r.Psi));
            // przy zmianie prądu prędkość po wodzie zmienia się skokiem – wtedy (i tylko wtedy) bierze się ją z zapisu
            if (i > 0 && (r.CurSpeed != rows[i - 1].CurSpeed || r.CurDir != rows[i - 1].CurDir)) { s.U = r.U; s.Vm = r.Vm; s.W = r.W; }
            Orders o = new Orders { Mode = r.Mode, Rudder = r.RudderOrd, Heading = r.HeadingOrd, ApLimit = r.ApLimit, Rps = r.RpsOrd };
            EnvState e = new EnvState { WindSpeed = r.WindSpeed, WindDir = r.WindDir, CurrentSpeed = r.CurSpeed, CurrentDir = r.CurDir, Depth = r.Depth };
            for (int k = 0; k < SimWorld.RecordEvery; k++) SimWorld.Advance(ref s, ref c, ref apInt, o, e, p);
        }
    }
}
