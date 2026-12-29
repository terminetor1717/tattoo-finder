# Axas Tattoo Finder — versione Mac

La versione Mac fa **esattamente le stesse cose** di quella Windows: stessa app nel browser, stessa
estensione Chrome, stessi messaggi Instagram, stessa raccolta, stessi aggiornamenti automatici.
Cambia solo il "guscio": invece di `Tattoo Finder.exe` con l'icona vicino all'orologio, su Mac c'è
`Tattoo Finder.app` con l'icona nella **barra dei menu** in alto (menu: *Apri*, *Avvia al login*, *Esci*).

## Come si costruisce (serve un Mac… ma in cloud)

Il programma Mac va compilato su un Mac. Non serve possederne uno: lo compila **GitHub Actions** su un
Mac in cloud, gratis.

1. Vai su **https://github.com/terminetor1717/tattoo-finder** → scheda **Actions**.
2. Apri l'ultima esecuzione di **"Costruisci app Mac"** (parte da sola a ogni modifica caricata, oppure
   si lancia a mano con **Run workflow**).
3. Quando è verde, in fondo alla pagina c'è **Artifacts** → scarica **`Tattoo-Finder-Mac`**.
4. Dentro c'è **`Installa-Tattoo-Finder-Mac.dmg`**.

## Come si installa sul Mac

1. Doppio clic su `Installa-Tattoo-Finder-Mac.dmg`.
2. Trascina **Axas Tattoo Finder** nella cartella **Applicazioni**.
3. Primo avvio: siccome l'app non è firmata con un account sviluppatore Apple, macOS mostra un avviso.
   Chiudilo, poi **Impostazioni di Sistema → Privacy e sicurezza → Apri comunque**. Da lì in poi parte con
   un doppio clic normale.
4. Compare l'icona **AX** nella barra dei menu in alto e si apre il browser sull'app.

> Se macOS dice che l'app è **danneggiata**, oppure in alternativa all'avviso, apri il Terminale ed esegui:
> `xattr -dr com.apple.quarantine "/Applications/Axas Tattoo Finder.app"`

## Aggiornamenti: **uguali a Windows**

- L'app, quando è ferma, controlla da sola gli aggiornamenti dallo **stesso feed firmato** della versione
  Windows (`tattoo-finder-aggiornamenti`) e si aggiorna da sola. Pubblichi come sempre:
  `python strumenti/pubblica.py X.Y.Z --online` e i Mac ricevono la nuova versione entro mezz'ora circa.
- Il **`.dmg` va rifatto solo** se cambia il launcher (la parte Swift) o la versione di Python inclusa —
  esattamente come su Windows l'installatore si rifà solo se cambia Python o l'installatore stesso.

## Avvio al login

Alla prima apertura l'app si mette da sola tra quelle che partono all'accesso (in silenzio, senza aprire
il browser), come su Windows. Puoi accenderlo/spegnerlo dal menu dell'icona: **Avvia al login**.

## Dove stanno i file sul Mac

Come su Windows (lì in `%LOCALAPPDATA%`), l'app gira da una cartella scrivibile dell'utente:
`~/Library/Application Support/Axas Tattoo Finder/` (con dentro `app/`, `estensione/`, `dati/`, il Python
incluso e il registro `aggiornamenti/registro.txt`). La cartella `dati/` (chiave Google, contatti) non
viene mai toccata dagli aggiornamenti.

## Dettagli tecnici (per chi sviluppa)

- Launcher: `strumenti/programma/mac/Programma.swift` (gemello di `Programma.cs`).
- Build: `strumenti/costruisci_app.py` → `.app` + `.dmg`, Python incluso da *python-build-standalone*.
- Workflow CI: `.github/workflows/costruisci-mac.yml` (runner `macos-latest`, Apple Silicon/arm64).
- Per un Mac Intel: lanciare la build con la variabile `AXAS_MAC_ARCH=x86_64`.
