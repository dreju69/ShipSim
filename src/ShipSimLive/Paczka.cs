using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace ShipSimLive;

// Uruchamianie z gotowej paczki (bez .NET SDK): foldery, wolny port, otwarcie przeglądarki.
// Przy "dotnet run" nic z tego nie działa – foldery są w katalogu projektu, port 5080.
public static class Paczka
{
    public const int Port = 5080;       // pierwszy próbowany port; gdy zajęty – kolejne, do Port + 9

    // Folder z wwwroot i statki. null = program nie jest uruchomiony z paczki.
    public static string? FindDataDir()
    {
        if (HasData(Directory.GetCurrentDirectory()) && File.Exists("ShipSimLive.csproj")) return null;
        string exe = AppContext.BaseDirectory;
        string mac = Path.GetFullPath(Path.Combine(exe, "..", "Resources"));   // ShipSim.app/Contents/Resources
        if (HasData(mac)) return mac;
        return exe;
    }

    public static bool HasData(string dir) =>
        Directory.Exists(Path.Combine(dir, "wwwroot")) && Directory.Exists(Path.Combine(dir, "statki"));

    // Szuka działającego ShipSim albo wolnego portu.
    // Zwraca port; running = true, gdy ShipSim już na nim działa. Port 0 = wszystkie zajęte.
    public static int FindPort(out bool running)
    {
        running = false;
        int free = 0;
        for (int p = Port; p < Port + 10; p++)
        {
            if (IsFree(p)) { if (free == 0) free = p; }
            else if (IsShipSim(p)) { running = true; return p; }
        }
        return free;
    }

    // Port jest zajęty także wtedy, gdy inny program nasłuchuje na wszystkich adresach (*:5080): macOS i Linux
    // pozwalają wtedy otworzyć localhost:5080 drugi raz, a przeglądarka trafia raz do jednego, raz do drugiego programu.
    public static bool IsFree(int port)
    {
        try { if (IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(e => e.Port == port)) return false; }
        catch (Exception) { /* system nie podaje listy – zostaje próba otwarcia portu */ }
        try
        {
            foreach (IPAddress ip in new[] { IPAddress.Loopback, IPAddress.IPv6Loopback })
            {
                if (ip.AddressFamily == AddressFamily.InterNetworkV6 && !Socket.OSSupportsIPv6) continue;
                TcpListener l = new TcpListener(ip, port);
                if (OperatingSystem.IsWindows()) l.ExclusiveAddressUse = true;   // inaczej Windows może „pożyczyć” zajęty port
                l.Start(); l.Stop();
            }
            return true;
        }
        catch (SocketException ex) { return ex.SocketErrorCode == SocketError.AddressNotAvailable; }
    }

    static bool IsShipSim(int port)
    {
        try
        {
            using HttpClient http = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(2) };
            return http.GetStringAsync($"http://localhost:{port}/api/app").Result.Contains("\"ShipSim\"");
        }
        catch { return false; }
    }

    public static void OpenBrowser(string url)
    {
        if (System.Environment.GetEnvironmentVariable("SHIPSIM_BEZ_PRZEGLADARKI") == "1") return;
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { Console.WriteLine("Nie udało się otworzyć przeglądarki. Otwórz ręcznie: " + url); }
    }

    // Błąd startu: w Windows okno ma zostać otwarte, żeby dało się przeczytać komunikat.
    public static void Fail(string message)
    {
        Console.WriteLine(message);
        if (OperatingSystem.IsWindows() && !Console.IsInputRedirected)
        {
            Console.WriteLine("Naciśnij Enter, aby zamknąć okno.");
            Console.ReadLine();
        }
        System.Environment.ExitCode = 1;
    }
}
