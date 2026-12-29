using System.Runtime.InteropServices;
using System.Text;

namespace ShipSimLive.Recording;

// Folder nagrań. Program z paczki zapisuje w folderze "nagrania" obok siebie; gdy tam nie wolno pisać,
// w ShipSim/nagrania w folderze domowym (tak zapisywały wersje do 1.1.1). Lista pokazuje nagrania z obu miejsc.
public sealed class RecStore
{
    readonly string? _beside;           // null = tylko folder zapasowy
    readonly string _home;
    volatile bool _besideOk;            // zapis obok programu sprawdzony
    volatile bool _pending;             // sprawdzanie trwa (macOS może czekać na zgodę użytkownika)
    volatile string _note = "";         // wyjaśnienie dla użytkownika, gdy używany jest folder zapasowy

    RecStore(string? beside, string home, string note) { _beside = beside; _home = home; _note = note; }

    public string Dir => _besideOk ? _beside! : _home;
    public bool Pending => _pending;
    public string Note => _note;

    // "dotnet run": jeden folder w katalogu projektu.
    public static RecStore Single(string dir) => new RecStore(null, dir, "");

    public static RecStore ForPackage()
    {
        string user = System.Environment.GetFolderPath(System.Environment.SpecialFolder.UserProfile);
        string home = Path.Combine(user, "ShipSim", "nagrania");
        string? app = AppFolder(out string note);
        // W folderze Aplikacje nie zakłada się folderu "nagrania" między innymi programami.
        if (app == null || app == "/Applications" || app == Path.Combine(user, "Applications")) return new RecStore(null, home, note);
        RecStore s = new RecStore(Path.Combine(app, "nagrania"), home, "");
        // W tle: przy folderze na Biurku, w Dokumentach lub Pobranych macOS pyta o zgodę i do odpowiedzi wstrzymuje zapis.
        s._pending = true;
        _ = Task.Run(s.CheckBeside);
        return s;
    }

    void CheckBeside()
    {
        try
        {
            Directory.CreateDirectory(_beside!);
            string probe = Path.Combine(_beside!, ".proba_zapisu_" + System.Environment.ProcessId);
            File.WriteAllText(probe, "");
            File.Delete(probe);
            _besideOk = true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { UseHome(); }
        finally { _pending = false; }
    }

    void UseHome()
    {
        _besideOk = false;
        _note = $"Nie można zapisywać w folderze programu ({_beside}), dlatego nagrania trafiają do {_home}.";
    }

    // Zapisuje plik i zwraca jego nazwę; istniejącego pliku nie nadpisuje. Gdy zapis obok programu się nie uda, próbuje w folderze zapasowym.
    public string Save(string baseName, Action<string> write)
    {
        if (_besideOk)
        {
            try { return SaveIn(_beside!, baseName, write); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { UseHome(); }
        }
        return SaveIn(_home, baseName, write);
    }

    string SaveIn(string dir, string baseName, Action<string> write)
    {
        Directory.CreateDirectory(dir);
        string file = baseName + ".csv";
        for (int i = 2; Find(file) != null; i++) file = baseName + "_" + i + ".csv";
        write(Path.Combine(dir, file));
        return file;
    }

    IEnumerable<string> Folders() => _besideOk ? new[] { _beside!, _home } : new[] { _home };

    public string? Find(string file) => Folders().Select(d => Path.Combine(d, file)).FirstOrDefault(File.Exists);

    // Pełne ścieżki, od najnowszego. Przy tej samej nazwie w obu folderach ważny jest plik obok programu.
    public List<string> List()
    {
        Dictionary<string, string> found = new Dictionary<string, string>();
        foreach (string dir in Folders())
        {
            if (!Directory.Exists(dir)) continue;
            foreach (string path in Directory.GetFiles(dir, "*.csv")) found.TryAdd(Path.GetFileName(path), path);
        }
        return found.OrderByDescending(f => f.Key, StringComparer.Ordinal).Select(f => f.Value).ToList();
    }

    // ---------------------------------------------------------------- położenie programu
    // Folder, w którym użytkownik ma ShipSim.app albo ShipSim.exe. null = nie da się ustalić.
    static string? AppFolder(out string note)
    {
        note = "";
        string exe = Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory);
        if (!OperatingSystem.IsMacOS()) return exe;
        string bundle = Path.GetFullPath(Path.Combine(exe, "..", ".."));       // .../ShipSim.app
        if (!bundle.EndsWith(".app", StringComparison.OrdinalIgnoreCase)) return exe;
        // Pobraną aplikację macOS uruchamia z tymczasowej kopii tylko do odczytu; nagrania mają trafić obok oryginału.
        if (bundle.Contains("/AppTranslocation/"))
        {
            string? original = OriginalPath(bundle);
            if (original == null) { note = "macOS uruchomił program z folderu tymczasowego, dlatego nagrania trafiają do folderu domowego."; return null; }
            bundle = original;
        }
        return Path.GetDirectoryName(bundle);
    }

    const string CF = "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";
    const string Security = "/System/Library/Frameworks/Security.framework/Security";
    [DllImport(CF)] static extern IntPtr CFURLCreateFromFileSystemRepresentation(IntPtr alloc, byte[] path, nint len, byte isDir);
    [DllImport(CF)] static extern byte CFURLGetFileSystemRepresentation(IntPtr url, byte resolve, byte[] buf, nint max);
    [DllImport(CF)] static extern void CFRelease(IntPtr obj);
    [DllImport(Security)] static extern IntPtr SecTranslocateCreateOriginalPathForURL(IntPtr url, IntPtr error);

    // Funkcja systemowa bez publicznej dokumentacji; gdy jej zabraknie, zostaje folder zapasowy.
    public static string? OriginalPath(string translocated)
    {
        try
        {
            byte[] p = Encoding.UTF8.GetBytes(translocated), buf = new byte[4096];
            IntPtr url = CFURLCreateFromFileSystemRepresentation(IntPtr.Zero, p, p.Length, 1);
            if (url == IntPtr.Zero) return null;
            IntPtr orig = SecTranslocateCreateOriginalPathForURL(url, IntPtr.Zero);
            CFRelease(url);
            if (orig == IntPtr.Zero) return null;
            bool ok = CFURLGetFileSystemRepresentation(orig, 1, buf, buf.Length) != 0;
            CFRelease(orig);
            if (!ok) return null;
            string path = Path.TrimEndingDirectorySeparator(Encoding.UTF8.GetString(buf, 0, Array.IndexOf(buf, (byte)0)));
            return path.Contains("/AppTranslocation/") ? null : path;
        }
        catch (Exception ex) when (ex is EntryPointNotFoundException or DllNotFoundException) { return null; }
    }
}
