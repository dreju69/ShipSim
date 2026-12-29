using System.Text.Json;
using ShipSim.Environment;

namespace ShipSim.Ship;

// Dane statku w pliku JSON.
// Klucze pliku = nazwy pól struktury ShipParams (wielkość liter bez znaczenia).
// Dwa wyjątki dla wygody: prędkość i zakres steru podaje się w stopniach
// ("RudderRateDegS", "RudderMaxDeg"). Klucze zaczynające się od "_" to opis i źródła – są pomijane.
// Opcjonalnie "Form": dane kadłuba 6 DOF ze zmiennym zanurzeniem (patrz HullForm.cs) – wtedy wymiary zależne od zanurzenia,
// masy dodane i pochodne kadłuba są liczone, a nie wczytywane.
// Opcjonalnie "Shallow": [ { "HOverT": 1.5, "Factors": { "Yv": 2.0, "Nr": 1.3 } }, ... ] – zmierzone mnożniki
// współczynników na płytkiej wodzie (patrz Environment/ShallowWater.cs) i "ShallowTableOnly": true/false.
public static class ShipFile
{
    // draught – zanurzenie [m]; używane tylko przez statki z blokiem "Form" (0 = zanurzenie projektowe).
    public static ShipParams Load(string path, double draught = 0.0)
    {
        string text = File.ReadAllText(path);
        JsonSerializerOptions opt = new JsonSerializerOptions
        {
            IncludeFields = true,
            PropertyNameCaseInsensitive = true,
            ReadCommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true
        };
        ShipParams p = JsonSerializer.Deserialize<ShipParams>(text, opt);

        using JsonDocument doc = JsonDocument.Parse(text, new JsonDocumentOptions
            { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true });
        if (doc.RootElement.TryGetProperty("RudderRateDegS", out JsonElement rate))
            p.RudderRateMax = rate.GetDouble() * Math.PI / 180.0;
        if (doc.RootElement.TryGetProperty("RudderMaxDeg", out JsonElement max))
            p.RudderMax = max.GetDouble() * Math.PI / 180.0;

        if (p.Form != null)
        {
            string form = p.Form.Validate();
            if (form.Length > 0) throw new InvalidDataException("Plik statku " + Path.GetFileName(path) + ": Form:" + form);
            p.Form.Fill(ref p, draught);
        }

        string missing = Missing(p);
        if (missing.Length > 0)
            throw new InvalidDataException("Plik statku " + Path.GetFileName(path) + ": brak lub zero w polach:" + missing);
        string shallow = ShallowWater.Validate(p);
        if (shallow.Length > 0)
            throw new InvalidDataException("Plik statku " + Path.GetFileName(path) + ":" + shallow);
        ShallowWater.SortTable(ref p);

        Derive(ref p);
        return p;
    }

    // Pola, bez których model nie ma sensu (wartość 0 = nie podano).
    static string Missing(in ShipParams p)
    {
        string m = "";
        void Need(double v, string name) { if (!(v > 0.0)) m += " " + name; }
        if (string.IsNullOrWhiteSpace(p.Name)) m += " Name";
        Need(p.ServiceSpeedKn, "ServiceSpeedKn"); Need(p.EngineRampS, "EngineRampS");
        Need(p.AsternThrustFactor, "AsternThrustFactor"); Need(p.AsternRpmFraction, "AsternRpmFraction"); Need(p.AsternRudderFactor, "AsternRudderFactor");
        Need(p.ApKp, "ApKp"); Need(p.ApKd, "ApKd"); Need(p.ApTi, "ApTi");
        Need(p.Rho, "Rho"); Need(p.Lpp, "Lpp"); Need(p.B, "B"); Need(p.D, "D"); Need(p.Volume, "Volume"); Need(p.Kzz, "Kzz");
        Need(p.MxNd, "MxNd"); Need(p.MyNd, "MyNd"); Need(p.JzNd, "JzNd"); Need(p.R0, "R0");
        Need(-p.Yv, "Yv(<0)"); Need(-p.Nv, "Nv(<0)"); Need(-p.Nr, "Nr(<0)");
        Need(p.Dp, "Dp"); Need(p.K0, "K0"); Need(p.Ar, "Ar"); Need(p.Hr, "Hr"); Need(p.FAlpha, "FAlpha");
        Need(p.Eps, "Eps"); Need(p.GammaNeg, "GammaNeg"); Need(p.GammaPos, "GammaPos");
        Need(p.RudderRateMax, "RudderRateDegS"); Need(p.RudderMax, "RudderMaxDeg");
        Need(p.Loa, "Loa");
        return m;
    }

    // Wielkości wymiarowe z bezwymiarowych (wspólne dla każdego statku).
    public static void Derive(ref ShipParams p)
    {
        double halfRhoL2d = 0.5 * p.Rho * p.Lpp * p.Lpp * p.D;
        double halfRhoL4d = halfRhoL2d * p.Lpp * p.Lpp;

        p.M = p.Rho * p.Volume;
        p.IzG = p.M * Math.Pow(p.Kzz * p.Lpp, 2);
        p.Mx = p.MxNd * halfRhoL2d;
        p.My = p.MyNd * halfRhoL2d;
        p.Jz = p.JzNd * halfRhoL4d;
        p.Eta = p.Dp / p.Hr;
    }
}
