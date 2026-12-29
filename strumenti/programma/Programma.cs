// "Tattoo Finder.exe": avvia l'app senza finestra nera e mette un'icona vicino all'orologio.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Programma
{
    static readonly string Radice = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Registro = Path.Combine(Radice, "aggiornamenti", "registro.txt");
    static StreamWriter scrittore;
    static bool fineSessione;

    // Avvio con Windows: stessa chiave e stesso nome in app/server.py, che lo accende la prima volta
    const string ChiaveAvvio = @"Software\Microsoft\Windows\CurrentVersion\Run", NomeAvvio = "Axas Tattoo Finder";
    static readonly string ComandoAvvio = "\"" + Application.ExecutablePath + "\" --no-browser";

    static bool ConWindows()
    {
        using (var k = Registry.CurrentUser.OpenSubKey(ChiaveAvvio))
            return k != null && string.Equals(k.GetValue(NomeAvvio) as string, ComandoAvvio, StringComparison.OrdinalIgnoreCase);
    }

    static void CambiaConWindows()
    {
        bool acceso = ConWindows();
        using (var k = Registry.CurrentUser.CreateSubKey(ChiaveAvvio))
        {
            if (acceso) k.DeleteValue(NomeAvvio, false);
            else k.SetValue(NomeAvvio, ComandoAvvio);
        }
    }

    static bool Funziona(string programma, string argomenti)
    {
        try
        {
            using (var p = Process.Start(new ProcessStartInfo(programma, argomenti + "--version") { UseShellExecute = false, CreateNoWindow = true }))
                return p.WaitForExit(10000) && p.ExitCode == 0;
        }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }

    // Python dell'installatore oppure, nella versione zip, quello del PC
    static ProcessStartInfo Python(string argomenti)
    {
        string incluso = Path.Combine(Radice, "runtime", "python.exe");
        if (File.Exists(incluso)) return new ProcessStartInfo(incluso, argomenti);
        if (Funziona("py", "-3 ")) return new ProcessStartInfo("py", "-3 " + argomenti);
        if (Funziona("python", "")) return new ProcessStartInfo("python", argomenti);
        throw new FileNotFoundException("Python non trovato.");
    }

    static Process Avvia(string argomenti, bool principale)
    {
        var i = Python("avvio.py " + argomenti);
        i.WorkingDirectory = Radice;
        i.UseShellExecute = false;
        i.CreateNoWindow = true;
        i.EnvironmentVariables.Remove("PYTHONHOME");
        i.EnvironmentVariables.Remove("PYTHONPATH");
        i.EnvironmentVariables["PYTHONUTF8"] = "1";
        i.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
        if (principale)
        {
            i.EnvironmentVariables["AXAS_PROGRAMMA"] = "1";
            i.RedirectStandardInput = true; // chiudendolo l'app capisce che deve fermarsi
            i.RedirectStandardOutput = true;
            i.RedirectStandardError = true;
            i.StandardOutputEncoding = Encoding.UTF8;
            i.StandardErrorEncoding = Encoding.UTF8;
        }
        var p = new Process();
        p.StartInfo = i;
        if (principale)
        {
            p.OutputDataReceived += Scrivi;
            p.ErrorDataReceived += Scrivi;
        }
        p.Start();
        if (principale)
        {
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }
        return p;
    }

    static void Scrivi(object o, DataReceivedEventArgs e)
    {
        if (e.Data == null) return;
        lock (Registro) { scrittore.WriteLine(DateTime.Now.ToString("dd/MM HH:mm:ss  ") + e.Data); scrittore.Flush(); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        string argomenti = string.Join(" ", args);
        Application.EnableVisualStyles();
        bool primo;
        // il nome dipende dalla cartella: due copie in cartelle diverse non si confondono
        string nome = "AxasTattooFinder-" + Radice.ToLowerInvariant().GetHashCode().ToString("x");
        using (new Mutex(true, nome, out primo))
        {
            try
            {
                if (!primo) { Avvia(argomenti, false); return 0; } // gia' aperta: mostra solo la pagina
                Directory.CreateDirectory(Path.GetDirectoryName(Registro));
                bool lungo = File.Exists(Registro) && new FileInfo(Registro).Length > 1000000;
                scrittore = new StreamWriter(Registro, !lungo, new UTF8Encoding(false));
                var p = Avvia(argomenti, true);
                using (var icona = new NotifyIcon())
                {
                    var menu = new ContextMenuStrip();
                    menu.Items.Add("Apri Tattoo Finder", null, delegate { Avvia("", false); });
                    var conWindows = new ToolStripMenuItem("Avvia con Windows", null, delegate { CambiaConWindows(); });
                    menu.Items.Add(conWindows);
                    menu.Opening += delegate { conWindows.Checked = ConWindows(); };
                    menu.Items.Add("Esci", null, delegate { Application.Exit(); });
                    icona.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                    icona.Text = "Axas Tattoo Finder";
                    icona.ContextMenuStrip = menu;
                    icona.DoubleClick += delegate { Avvia("", false); };
                    icona.Visible = true;
                    SystemEvents.SessionEnding += delegate { fineSessione = true; Application.Exit(); };
                    if (Array.IndexOf(args, "--no-browser") < 0) // all'avvio di Windows parte in silenzio
                        icona.ShowBalloonTip(5000, "Tattoo Finder è attivo", "Si apre nel browser. Per chiuderlo: tasto destro su questa icona, poi Esci.", ToolTipIcon.None);
                    var t = new System.Windows.Forms.Timer();
                    t.Interval = 1000;
                    t.Tick += delegate { if (p.HasExited) Application.Exit(); };
                    t.Start();
                    Application.Run();
                    icona.Visible = false;
                }
                if (!fineSessione && p.HasExited && p.ExitCode != 0)
                {
                    MessageBox.Show("Tattoo Finder si è fermato per un errore.\n\nI dettagli sono in:\n" + Registro, "Axas Tattoo Finder", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return 1;
                }
                p.StandardInput.Close();
                p.WaitForExit(8000);
                return 0;
            }
            catch (Exception e)
            {
                MessageBox.Show("Non riesco ad avviare Tattoo Finder: " + e.Message + "\n\nReinstallalo con il file di installazione.", "Axas Tattoo Finder", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
    }
}
