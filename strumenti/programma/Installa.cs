// Installatore: copia app e Python in una cartella dell'utente (niente password di amministratore), crea i collegamenti e avvia.
// Se l'app c'e' gia' non tocca niente, dati compresi: agli aggiornamenti pensa l'app.
// Opzioni per le prove: /cartella=PERCORSO  /silenzioso (niente finestre, collegamenti e avvio)
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

static class Installa
{
    const string Nome = "Axas Tattoo Finder", Exe = "Tattoo Finder.exe";
    static volatile int percento;

    static void Estrai(string dest)
    {
        string lavoro = dest + ".installazione";
        if (Directory.Exists(lavoro)) Directory.Delete(lavoro, true); // resto di un'installazione interrotta
        using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("pacchetto.zip"))
        using (var z = new ZipArchive(s, ZipArchiveMode.Read))
        {
            int n = 0;
            foreach (var e in z.Entries)
            {
                string f = Path.Combine(lavoro, e.FullName.Replace('/', '\\'));
                Directory.CreateDirectory(Path.GetDirectoryName(f));
                if (e.Name != "") e.ExtractToFile(f, true);
                percento = ++n * 100 / z.Entries.Count;
            }
        }
        if (!Directory.Exists(dest)) { Directory.Move(lavoro, dest); return; }
        // la cartella esiste ma l'app no: si aggiungono i file senza toccare il resto
        foreach (string f in Directory.GetFiles(lavoro, "*", SearchOption.AllDirectories))
        {
            string a = Path.Combine(dest, f.Substring(lavoro.Length + 1));
            Directory.CreateDirectory(Path.GetDirectoryName(a));
            File.Copy(f, a, true);
        }
        Directory.Delete(lavoro, true);
    }

    static void Collegamento(Environment.SpecialFolder dove, string dest)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(t);
        object c = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { Path.Combine(Environment.GetFolderPath(dove), Nome + ".lnk") });
        c.GetType().InvokeMember("TargetPath", BindingFlags.SetProperty, null, c, new object[] { Path.Combine(dest, Exe) });
        c.GetType().InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, c, new object[] { dest });
        c.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, c, null);
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool silenzioso = false;
        string dest = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Nome);
        foreach (string a in args)
        {
            if (a == "/silenzioso") silenzioso = true;
            else if (a.StartsWith("/cartella=")) dest = Path.GetFullPath(a.Substring(10));
        }
        Exception errore = null;
        var lavoro = new Thread(delegate()
        {
            try
            {
                bool completa = File.Exists(Path.Combine(dest, Exe)) && File.Exists(Path.Combine(dest, "app", "server.py")) && File.Exists(Path.Combine(dest, "runtime", "python.exe"));
                if (!completa) Estrai(dest);
            }
            catch (Exception e) { errore = e; }
        });
        lavoro.Start();
        if (!silenzioso)
        {
            Application.EnableVisualStyles();
            var f = new Form { Text = Nome, ClientSize = new Size(400, 110), FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false, ControlBox = false, StartPosition = FormStartPosition.CenterScreen, Font = new Font("Segoe UI", 10), BackColor = Color.White };
            f.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            f.Controls.Add(new Label { Text = "Installo Tattoo Finder…", Left = 20, Top = 20, Width = 360 });
            var barra = new ProgressBar { Left = 20, Top = 55, Width = 360, Height = 18 };
            f.Controls.Add(barra);
            var t = new System.Windows.Forms.Timer { Interval = 100 };
            t.Tick += delegate { barra.Value = Math.Min(100, percento); if (!lavoro.IsAlive) f.Close(); };
            t.Start();
            Application.Run(f);
        }
        lavoro.Join();
        try
        {
            if (errore != null) throw errore;
            if (silenzioso) return 0;
            Collegamento(Environment.SpecialFolder.DesktopDirectory, dest);
            Collegamento(Environment.SpecialFolder.Programs, dest);
            Process.Start(new ProcessStartInfo(Path.Combine(dest, Exe)) { WorkingDirectory = dest });
            return 0;
        }
        catch (Exception e)
        {
            if (!silenzioso) MessageBox.Show("Installazione non riuscita: " + e.Message, Nome, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
