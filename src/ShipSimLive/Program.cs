using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using ShipSim.Environment;
using ShipSim.Ship;
using ShipSimLive;
using ShipSimLive.Recording;
using ShipSimLive.Sim;

// ShipSimLive – symulator manewrowy z interfejsem w przeglądarce.
//   dotnet run                 -> serwer na http://localhost:5080
//   dotnet run -- --kontrola   -> kontrole przyrządu, bez interfejsu
// Z gotowej paczki (Paczka.cs): sam wybiera wolny port i otwiera przeglądarkę.

const double Deg = Math.PI / 180.0;
CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;

string? packDir = Paczka.FindDataDir();          // null = "dotnet run" w folderze projektu
string dataDir = packDir ?? Directory.GetCurrentDirectory();
string shipDir = Path.Combine(dataDir, "statki");
if (packDir != null)
{
    try { Console.OutputEncoding = System.Text.Encoding.UTF8; } catch (IOException) { }
    if (!Paczka.HasData(dataDir))
    {
        Paczka.Fail("Brak plików programu. Rozpakuj cały plik ZIP i uruchom ShipSim z rozpakowanego folderu.");
        return;
    }
}
if (args.Contains("--kontrola")) { SelfTest.RunAll(packDir == null ? Path.Combine(dataDir, "nagrania") : Path.GetTempPath(), shipDir); return; }

int port = Paczka.Port;
if (packDir != null)
{
    port = Paczka.FindPort(out bool already);
    if (already) { Paczka.OpenBrowser($"http://localhost:{port}"); return; }
    if (port == 0) { Paczka.Fail($"Porty {Paczka.Port}–{Paczka.Port + 9} są zajęte przez inne programy."); return; }
}
else if (!Paczka.IsFree(port)) { Paczka.Fail($"Port {port} jest zajęty przez inny program (albo drugi ShipSim)."); return; }

string autoSaved = "", autoSaveError = "";
RecStore recs = packDir == null ? RecStore.Single(Path.Combine(dataDir, "nagrania")) : RecStore.ForPackage();
SimWorld.Init(shipDir);

// ---------------------------------------------------------------- pętla czasu
// Co 20 ms czasu rzeczywistego wykonuje tyle kroków po 0,1 s, ile wynika z przyspieszenia.
Thread loop = new Thread(() =>
{
    Stopwatch sw = Stopwatch.StartNew();
    double last = 0, budget = 0;
    while (true)
    {
        Thread.Sleep(20);
        double now = sw.Elapsed.TotalSeconds, el = now - last; last = now;
        lock (SimWorld.Lock)
        {
            if (!SimWorld.Running) { budget = 0; continue; }
            budget += el * SimWorld.TimeScale;
            int n = Math.Min((int)(budget / SimWorld.Dt), 2000);
            budget -= n * SimWorld.Dt;
            for (int i = 0; i < n; i++) SimWorld.Step();
        }
    }
});
loop.IsBackground = true;
loop.Start();

// ---------------------------------------------------------------- serwer
WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = dataDir });
builder.WebHost.UseUrls($"http://localhost:{port}");
builder.Logging.SetMinimumLevel(LogLevel.Warning);
WebApplication app = builder.Build();
// Bez pamięci podręcznej przeglądarki: stan ma być zawsze świeży, a po zmianie plików interfejsu
// przeglądarka (zwłaszcza Safari) nie może podać starej wersji.
app.Use(async (ctx, next) => { ctx.Response.Headers["Cache-Control"] = "no-store"; await next(); });
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = c => c.Context.Response.Headers["Cache-Control"] = "no-store" });

// Czy program działa z paczki (wtedy interfejs pokazuje przycisk „Zakończ program”) i gdzie są nagrania.
app.MapGet("/api/app", () => new { name = "ShipSim", packaged = packDir != null, recDir = recs.Dir, recNote = recs.Note, recPending = recs.Pending });

// Zakończenie programu z przeglądarki – na macOS program nie ma własnego okna. Nagranie w toku jest zapisywane.
// Parametr w JSON jest celowy: obca strona www nie wyśle takiego żądania bez zgody serwera (CORS).
app.MapPost("/api/quit", (QuitIn q) =>
{
    if (packDir == null || q.Quit != true) return Results.BadRequest();
    string file = "";
    try { file = StopRecording(); }
    catch (Exception ex) when (q.Force != true) { return SaveFailed(ex); }
    catch (Exception) { lock (SimWorld.Lock) SimWorld.Recording = false; }     // użytkownik zgodził się zakończyć bez zapisu
    _ = Task.Run(async () => { await Task.Delay(300); app.Lifetime.StopApplication(); });
    return Results.Ok(new { file, recDir = recs.Dir });
});

app.MapGet("/api/ship", () =>
{
    lock (SimWorld.Lock)
        return new ShipDto(SimWorld.ShipFileName, SimWorld.P.Name, SimWorld.P.Lpp, SimWorld.P.Loa, SimWorld.P.B, SimWorld.P.D,
                           Engine.ServiceSpeedKn, Engine.AsternSpeedKn, Engine.RpsMax * 60, SimWorld.P.RudderMax / Deg,
                           SimWorld.P.S6 != null, SimWorld.P.Form?.TMin ?? 0, SimWorld.P.Form?.TMax ?? 0,
                           SimWorld.P.Volume * SimWorld.P.Rho / 1000, SimWorld.P.S6?.GMT ?? 0);
});

app.MapGet("/api/state", () =>
{
    lock (SimWorld.Lock)
    {
        TrialRow r = SimWorld.CurrentRow();
        TrialFile.Derived(r, out double sog, out double cog, out double stw, out double drift);
        return new StateDto(
            SimWorld.Time, SimWorld.Running, SimWorld.TimeScale,
            r.X0, r.Y0, TrialFile.Deg360(r.Psi), cog, sog, stw, drift, r.R / Deg * 60,
            r.Delta / Deg, r.N * 60, r.U / Engine.KnToMs, r.Vm / Engine.KnToMs,
            SimWorld.PendingOrd.Mode, SimWorld.PendingOrd.Rudder / Deg, TrialFile.Deg360(SimWorld.PendingOrd.Heading),
            SimWorld.PendingOrd.ApLimit / Deg, SimWorld.PendingOrd.SpeedKn, SimWorld.PendingOrd.Rps * 60,
            SimWorld.PendingEnv.WindSpeed / Engine.KnToMs, TrialFile.Deg360(SimWorld.PendingEnv.WindDir),
            SimWorld.PendingEnv.CurrentSpeed / Engine.KnToMs, TrialFile.Deg360(SimWorld.PendingEnv.CurrentDir),
            SimWorld.Recording, SimWorld.RecName, SimWorld.Rec.Count,
            stw < 2.0,
            SimWorld.PendingEnv.Depth, SimWorld.Env.Depth > 0 ? SimWorld.Env.Depth / SimWorld.P.D : 0.0,
            SimWorld.Env.Depth > 0 ? SimWorld.Env.Depth - SimWorld.P.D : 0.0,
            ShallowWater.FrH(stw * Engine.KnToMs, SimWorld.Env.Depth), ShallowWater.FrHLimit,
            r.Phi / Deg, r.Theta / Deg, r.Z,
            new TrackDto(TrackControl.On, TrackControl.Direct, TrackControl.Turning, TrackControl.NextWp, TrackControl.Xte, TrackControl.ToWp, TrackControl.ToTurn,
                         TrackControl.Remaining, TrialFile.Deg360(TrackControl.LegCourse), TrackControl.Note, TrackControl.NoteId));
    }
});

// Lista statków = pliki *.json w folderze "statki" (bez podfolderów).
app.MapGet("/api/ships", () =>
{
    List<ShipInfo> list = new List<ShipInfo>();
    foreach (string path in Directory.GetFiles(shipDir, "*.json").OrderBy(f => f))
    {
        try { list.Add(new ShipInfo(Path.GetFileName(path), ShipFile.Load(path).Name, "")); }
        catch (Exception ex) { list.Add(new ShipInfo(Path.GetFileName(path), "", ex.Message)); }
    }
    return list;
});

// Zmiana statku: symulacja wraca do stanu początkowego, nagranie w toku jest najpierw zapisywane.
app.MapPost("/api/ship/select", (ShipSelectIn r) =>
{
    if (r.File == null || !Regex.IsMatch(r.File, @"^[A-Za-z0-9_\-]+\.json$")) return Results.BadRequest(new { error = "Niepoprawna nazwa pliku." });
    lock (SimWorld.Lock)
    {
        try { SimWorld.LoadShip(r.File, r.Draught is double d && double.IsFinite(d) ? d : 0.0); }
        catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
        return Results.Ok(TakeAutoSaved());
    }
});

// Nastawy mostka. Pola pominięte (null) pozostają bez zmian.
app.MapPost("/api/orders", (OrdersIn o) =>
{
    lock (SimWorld.Lock)
    {
        if (o.Mode != null || o.RudderDeg != null || o.HeadingDeg != null) TrackControl.On = false;   // nastawa ręczna ma pierwszeństwo
        if (o.Mode != null) SimWorld.PendingOrd.Mode = o.Mode.Value == 1 ? 1 : 0;
        if (o.RudderDeg != null) SimWorld.PendingOrd.Rudder = Math.Clamp(o.RudderDeg.Value, -35, 35) * Deg;
        if (o.HeadingDeg != null) SimWorld.PendingOrd.Heading = o.HeadingDeg.Value * Deg;
        if (o.ApLimitDeg != null) SimWorld.PendingOrd.ApLimit = Math.Clamp(o.ApLimitDeg.Value, 1, 35) * Deg;
        if (o.SpeedKn != null)
        {
            double kn = Math.Clamp(o.SpeedKn.Value, -Engine.AsternSpeedKn, Engine.ServiceSpeedKn);
            SimWorld.PendingOrd.SpeedKn = kn;
            SimWorld.PendingOrd.Rps = Engine.RpsForSpeed(kn);
        }
    }
    return Results.Ok();
});

// Geometria trasy (bez zmiany stanu): kursy i odległości odcinków, łuki zwrotów i droga do narysowania na mapie.
app.MapPost("/api/route/plan", (RouteIn r) =>
{
    try
    {
        List<RoutePoint> pts = RoutePoints(r, out double radius);
        List<RouteSeg> path = RoutePath.Build(pts, radius, out RouteWp[] wps);
        double lpp; lock (SimWorld.Lock) lpp = SimWorld.P.Lpp;
        List<double[]> line = new List<double[]>();
        foreach (RouteSeg g in path)
        {
            int m = g.R == 0.0 ? 1 : Math.Max(2, (int)Math.Ceiling(Math.Abs(g.Len / g.R) / (3 * Deg)));
            for (int i = 0; i <= m; i++) { RoutePoint q = g.At(g.Len * i / m); line.Add(new[] { q.N, q.E }); }
        }
        return Results.Ok(new
        {
            path = line,
            wps = wps.Select(w => new { course = TrialFile.Deg360(w.Course), dist = w.Dist, radius = w.Radius, turn = w.Turn / Deg,
                                        tight = Math.Abs(w.Turn) > 5 * Deg && w.Radius < TrackControl.TightLengths * lpp - 1 })
        });
    }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

// Track control: włączenie (także zmiana trasy w trakcie) i wyłączenie z utrzymaniem bieżącego kursu.
app.MapPost("/api/track", (RouteIn r) =>
{
    lock (SimWorld.Lock)
    {
        try
        {
            if (r.On == true) TrackControl.Engage(RoutePoints(r, out double radius), radius);
            else if (TrackControl.On) TrackControl.Release(SimWorld.S.Psi);
            return Results.Ok(new { on = TrackControl.On });
        }
        catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
    }
});

static List<RoutePoint> RoutePoints(RouteIn r, out double radius)
{
    if (r.Points == null || r.Points.Length < 2) throw new ArgumentException("Trasa musi mieć co najmniej 2 punkty.");
    if (r.Points.Length > 200 || r.Points.Any(q => q == null || q.Length != 2 || Math.Abs(q[0]) > 1e7 || Math.Abs(q[1]) > 1e7)) throw new ArgumentException("Niepoprawna trasa.");
    radius = Math.Clamp(r.RadiusM ?? 1000, 50, 20000);
    return r.Points.Select(q => new RoutePoint(q[0], q[1])).ToList();
}

app.MapPost("/api/env", (EnvIn e) =>
{
    lock (SimWorld.Lock)
    {
        if (e.WindKn != null) SimWorld.PendingEnv.WindSpeed = Math.Clamp(e.WindKn.Value, 0, 100) * Engine.KnToMs;
        if (e.WindDirDeg != null) SimWorld.PendingEnv.WindDir = e.WindDirDeg.Value * Deg;
        if (e.CurrentKn != null) SimWorld.PendingEnv.CurrentSpeed = Math.Clamp(e.CurrentKn.Value, 0, 10) * Engine.KnToMs;
        if (e.CurrentDirDeg != null) SimWorld.PendingEnv.CurrentDir = e.CurrentDirDeg.Value * Deg;
        // głębokość: 0 lub mniej = woda głęboka; płycej niż MinHOverT * T – przyjmuje się tę granicę
        if (e.DepthM != null)
            SimWorld.PendingEnv.Depth = e.DepthM.Value > 0
                ? Math.Clamp(e.DepthM.Value, ShallowWater.MinHOverT * SimWorld.P.D, 10000.0) : 0.0;
    }
    return Results.Ok();
});

// Położenie punktu (0, 0) na mapie – zapisywane w nagraniach (fizyka go nie używa).
app.MapGet("/api/geo", () =>
{
    lock (SimWorld.Lock)
        return Results.Ok(new { lat = double.IsNaN(SimWorld.GeoLat) ? (double?)null : SimWorld.GeoLat,
                                lon = double.IsNaN(SimWorld.GeoLon) ? (double?)null : SimWorld.GeoLon });
});
app.MapPost("/api/geo", (GeoIn g) =>
{
    if (g.Lat == null || g.Lon == null || Math.Abs(g.Lat.Value) > 85 || Math.Abs(g.Lon.Value) > 180) return Results.BadRequest();
    lock (SimWorld.Lock) { SimWorld.GeoLat = g.Lat.Value; SimWorld.GeoLon = g.Lon.Value; }
    return Results.Ok();
});

app.MapPost("/api/sim", (SimIn s) =>
{
    lock (SimWorld.Lock)
    {
        if (s.Running != null) SimWorld.Running = s.Running.Value;
        if (s.TimeScale != null) SimWorld.TimeScale = Math.Clamp(s.TimeScale.Value, 0.1, 60);
    }
    return Results.Ok();
});

app.MapPost("/api/reset", (ResetIn r) =>
{
    lock (SimWorld.Lock)
    {
        SimWorld.Env = SimWorld.PendingEnv;
        SimWorld.Reset(r.SpeedKn, r.HeadingDeg * Deg);
        return Results.Ok(TakeAutoSaved());
    }
});

// ---------------------------------------------------------------- nagrania
app.MapPost("/api/rec/start", (RecIn r) =>
{
    lock (SimWorld.Lock)
    {
        SimWorld.RecName = string.IsNullOrWhiteSpace(r.Name) ? "proba" : r.Name.Trim();
        SimWorld.Rec = new List<TrialRow>();
        SimWorld.RecLat = SimWorld.GeoLat; SimWorld.RecLon = SimWorld.GeoLon;
        SimWorld.Recording = true;
    }
    return Results.Ok();
});

app.MapPost("/api/rec/stop", () =>
{
    try { return Results.Ok(new { file = StopRecording(), recDir = recs.Dir }); }
    catch (Exception ex) { return SaveFailed(ex); }
});

static IResult SaveFailed(Exception ex) => Results.Json(new { error = "Nie udało się zapisać nagrania: " + ex.Message }, statusCode: 500);

// Zapis nagrania w toku. Zwraca nazwę pliku albo "", gdy nie było czego zapisać.
// Gdy zapis się nie uda, rzuca wyjątek, a nagrywanie trwa dalej – można spróbować ponownie.
string StopRecording()
{
    lock (SimWorld.Lock)
    {
        if (!SimWorld.Recording) return "";
        if (SimWorld.Rec.Count < 2) { SimWorld.Recording = false; return ""; }
        string safe = Regex.Replace(SimWorld.RecName, "[^A-Za-z0-9_-]+", "_");
        string file = recs.Save(DateTime.Now.ToString("yyyyMMdd_HHmmss") + "_" + safe, path =>
            TrialFile.Save(path, SimWorld.RecName, SimWorld.Rec, SimWorld.ShipFileName, SimWorld.P, SimWorld.RecLat, SimWorld.RecLon));
        SimWorld.Recording = false; SimWorld.Rec = new List<TrialRow>();
        return file;
    }
}

// Nowy start i zmiana statku kasują przebieg, więc nagranie w toku zapisuje się samo; wynik trafia do odpowiedzi.
object TakeAutoSaved()
{
    object r = new { saved = autoSaved, saveError = autoSaveError };
    autoSaved = autoSaveError = "";
    return r;
}

app.MapGet("/api/rec/list", () =>
{
    List<RecInfo> list = new List<RecInfo>();
    foreach (string path in recs.List())
    {
        string name = "";
        foreach (string line in File.ReadLines(path).Take(3))
            if (line.StartsWith("# nazwa: ")) name = line.Substring(9);
        list.Add(new RecInfo(Path.GetFileName(path), name, new FileInfo(path).Length / 1024));
    }
    return list;
});

app.MapGet("/api/rec/get", (string file) =>
{
    if (!Regex.IsMatch(file, @"^[A-Za-z0-9_\-]+\.csv$")) return Results.BadRequest();
    string? path = recs.Find(file);
    if (path == null) return Results.NotFound();

    List<TrialRow> rows = TrialFile.Load(path, out TrialMeta meta);
    string name = meta.Name;
    double lpp = meta.Lpp;
    int n = rows.Count;
    double[] t = new double[n], x = new double[n], y = new double[n], hdg = new double[n], psi = new double[n];
    double[] sog = new double[n], stw = new double[n], cog = new double[n], drift = new double[n];
    double[] rud = new double[n], rot = new double[n], rpm = new double[n], rpmOrd = new double[n];
    double?[] rudOrd = new double?[n], hdgOrd = new double?[n];
    double[] wind = new double[n], windDir = new double[n], cur = new double[n], curDir = new double[n];
    double[] depth = new double[n], roll = new double[n], pitch = new double[n], heave = new double[n];
    for (int i = 0; i < n; i++)
    {
        TrialRow r = rows[i];
        TrialFile.Derived(r, out sog[i], out cog[i], out stw[i], out drift[i]);
        t[i] = r.T - rows[0].T; x[i] = r.X0; y[i] = r.Y0;
        hdg[i] = TrialFile.Deg360(r.Psi); psi[i] = r.Psi / Deg;
        rud[i] = r.Delta / Deg; rot[i] = r.R / Deg * 60; rpm[i] = r.N * 60; rpmOrd[i] = r.RpsOrd * 60;
        rudOrd[i] = r.Mode == 0 ? r.RudderOrd / Deg : null;
        // kurs zadany w tej samej, ciągłej skali co kurs (bez skoku 360/0)
        hdgOrd[i] = r.Mode == 1 ? psi[i] + Autopilot.WrapPi(r.HeadingOrd - r.Psi) / Deg : null;
        wind[i] = r.WindSpeed / Engine.KnToMs; windDir[i] = TrialFile.Deg360(r.WindDir);
        cur[i] = r.CurSpeed / Engine.KnToMs; curDir[i] = TrialFile.Deg360(r.CurDir);
        depth[i] = r.Depth;
        roll[i] = r.Phi / Deg; pitch[i] = r.Theta / Deg; heave[i] = r.Z;
    }
    // Ponowne przeliczenie – z danymi statku, na którym wykonano próbę (z jego aktualnego pliku).
    double? ePos = null, ePsiDeg = null;
    string resimNote = "";
    string shipPath = Path.Combine(shipDir, meta.ShipFile);
    if (!Regex.IsMatch(meta.ShipFile, @"^[A-Za-z0-9_\-]+\.json$") || !File.Exists(shipPath)) resimNote = "brak pliku statku " + meta.ShipFile;
    else
    {
        try
        {
            ShipParams sp = ShipFile.Load(shipPath, meta.Draught);
            lock (SimWorld.Lock)      // tablica obrotów i czas narastania należą do statku wczytanego w symulatorze
            {
                if (meta.ShipFile != SimWorld.ShipFileName) resimNote = "do kontroli trzeba wybrać w symulatorze statek " + meta.ShipFile;
                else if (sp.D != SimWorld.P.D) resimNote = FormattableString.Invariant($"do kontroli trzeba ustawić w symulatorze zanurzenie {sp.D:0.##} m");
                else { TrialFile.Resimulate(rows, sp, out double a, out double b); ePos = a; ePsiDeg = b / Deg; }
            }
        }
        catch (Exception ex) { resimNote = ex.Message; }
    }
    return Results.Ok(new
    {
        file, name, lpp, t, x, y, hdg, psi, sog, stw, cog, drift, rud, rudOrd, hdgOrd, rot, rpm, rpmOrd,
        wind, windDir, cur, curDir, depth, roll, pitch, heave, sixDof = rows.Any(r => r.Phi != 0.0), draught = meta.Draught,
        lat0 = double.IsNaN(meta.Lat0) ? (double?)null : meta.Lat0, lon0 = double.IsNaN(meta.Lon0) ? (double?)null : meta.Lon0,
        metrics = TrialAnalysis.Compute(rows, lpp),
        shipName = meta.ShipName, shipFile = meta.ShipFile, loa = meta.Loa, b = meta.B,
        resimPosErr = ePos, resimHdgErrDeg = ePsiDeg, resimNote
    });
});

string url = $"http://localhost:{port}";
if (packDir == null) Console.WriteLine($"ShipSimLive: {url}   (Ctrl+C kończy)");
else
{
    Console.WriteLine($"ShipSim działa pod adresem {url}");
    Console.WriteLine("Aby zakończyć, zamknij to okno albo kliknij w przeglądarce „Zakończ program”.");
    app.Lifetime.ApplicationStarted.Register(() => Paczka.OpenBrowser(url));
}
// Nagranie w toku zapisuje się także przy zakończeniu programu przez system (wylogowanie, zamknięcie czarnego okna w Windows).
void SaveOnExit() { try { StopRecording(); } catch (Exception ex) { Console.WriteLine("Nie udało się zapisać nagrania: " + ex.Message); } }
SimWorld.BeforeReset = () =>
{
    try { autoSaved = StopRecording(); } catch (Exception ex) { autoSaveError = "Nie udało się zapisać poprzedniego nagrania: " + ex.Message; }
};
app.Lifetime.ApplicationStopping.Register(SaveOnExit);
using PosixSignalRegistration hup = PosixSignalRegistration.Create(PosixSignal.SIGHUP, c => { c.Cancel = true; SaveOnExit(); app.Lifetime.StopApplication(); });
app.Run();

// ---------------------------------------------------------------- dane wymieniane z interfejsem
record ShipDto(string File, string Name, double Lpp, double Loa, double B, double Draught, double MaxSpeedKn, double AsternSpeedKn, double MaxRpm, double MaxRudderDeg,
    bool SixDof, double DraughtMin, double DraughtMax, double DisplacementT, double Gm);   // DraughtMax = 0: zanurzenie stałe
record StateDto(double T, bool Running, double TimeScale,
    double X, double Y, double Hdg, double Cog, double Sog, double Stw, double Drift, double Rot,
    double Rudder, double Rpm, double UKn, double VKn,
    int Mode, double RudderOrd, double HeadingOrd, double ApLimit, double SpeedOrd, double RpmOrd,
    double WindKn, double WindDir, double CurrentKn, double CurrentDir,
    bool Recording, string RecName, int RecRows, bool LowSpeed,
    double DepthM, double HOverT, double UkcM, double FrH, double FrHLimit,
    double RollDeg, double PitchDeg, double HeaveM,    // przechył + na prawą, przegłębienie + dziób w górę, z + w dół
    TrackDto Track);
// NextWp – numer punktu od 0; Xte + w prawo od trasy; ToTurn – droga do rozpoczęcia zwrotu, -1 = brak
record TrackDto(bool On, bool Direct, bool Turning, int NextWp, double Xte, double ToWp, double ToTurn, double Remaining, double LegCourse, string Note, int NoteId);
record RouteIn(bool? On, double[][]? Points, double? RadiusM);   // punkty [północ, wschód] w metrach
record OrdersIn(int? Mode, double? RudderDeg, double? HeadingDeg, double? ApLimitDeg, double? SpeedKn);
record EnvIn(double? WindKn, double? WindDirDeg, double? CurrentKn, double? CurrentDirDeg, double? DepthM);
record SimIn(bool? Running, double? TimeScale);
record ResetIn(double SpeedKn, double HeadingDeg);
record QuitIn(bool? Quit, bool? Force);
record RecIn(string? Name);
record ShipSelectIn(string? File, double? Draught);
record GeoIn(double? Lat, double? Lon);
record ShipInfo(string File, string Name, string Error);
record RecInfo(string File, string Name, long SizeKb);
