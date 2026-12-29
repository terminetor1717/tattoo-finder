#!/usr/bin/env python3
"""Costruisce l'app Mac (Tattoo Finder.app) e il .dmg di installazione. GIRA SOLO SU macOS.

  python3 strumenti/costruisci_app.py

È il gemello di costruisci_exe.py. Serve macOS con gli Xcode Command Line Tools (swiftc, iconutil,
hdiutil): tutti inclusi in macOS o installabili con "xcode-select --install". Di solito non si lancia
a mano: lo fa GitHub Actions su un Mac in cloud (.github/workflows/costruisci-mac.yml).

Produce in pubblicazione/:
  Axas Tattoo Finder.app          il programma con l'icona nella barra dei menu e Python incluso
  Installa-Tattoo-Finder-Mac.dmg  il file da scaricare: si apre e si trascina l'app in Applicazioni

L'app ha solo una firma locale, non quella di un account sviluppatore Apple: al primo avvio macOS chiede
conferma (Impostazioni di Sistema > Privacy e sicurezza > Apri comunque). Gli aggiornamenti dell'app arrivano comunque da soli come su Windows.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

QUI = Path(__file__).resolve().parent
BASE = QUI.parent
NOME = "Axas Tattoo Finder"
SORGENTE = BASE / NOME                      # cartella con avvio.py, app/, estensione/
MAC = QUI / "programma" / "mac"
USCITA = BASE / "pubblicazione"
# Python pronto all'uso e spostabile, da python-build-standalone (Astral). arm64 = Mac Apple Silicon.
ARCH = os.environ.get("AXAS_MAC_ARCH", "aarch64")      # "aarch64" (M1/M2/M3...) o "x86_64" (Mac Intel)
PY_SERIE = os.environ.get("AXAS_PY_SERIE", "3.12")     # serie di Python da includere


def versione() -> str:
    testo = (SORGENTE / "app/server.py").read_text(encoding="utf-8")
    return re.search(r'(?m)^VERSION = "([^"]*)"', testo).group(1)


def esegui(*cmd: str) -> None:
    subprocess.run([str(c) for c in cmd], check=True)


def scarica_python(dest: Path) -> None:
    """Scarica l'ultimo Python «standalone» per Mac e lo mette in dest/ (dest/bin/python3)."""
    # Niente API di GitHub: sui Mac in cloud l'indirizzo e' condiviso e risponde spesso "rate limit exceeded".
    base = "https://github.com/astral-sh/python-build-standalone/releases"
    req = urllib.request.Request(f"{base}/latest/download/SHA256SUMS", headers={"User-Agent": "TattooFinder"})
    with urllib.request.urlopen(req, timeout=60) as r:
        somme = r.read().decode("utf-8")
    m = re.search(rf"(?m)^([0-9a-f]{{64}})\s+\*?(cpython-{re.escape(PY_SERIE)}\.\d+\+(\d+)-{ARCH}-apple-darwin-install_only\.tar\.gz)$", somme)
    if not m:
        sys.exit(f"Non trovo un Python {PY_SERIE} per {ARCH} nell'ultima release di python-build-standalone.")
    sha, nome, data = m.groups()
    url = f"{base}/download/{data}/{urllib.parse.quote(nome)}"
    print(f"Scarico Python: {nome}")
    with tempfile.TemporaryDirectory() as tmp:
        tgz = Path(tmp) / "python.tar.gz"
        with urllib.request.urlopen(url, timeout=300) as r, open(tgz, "wb") as f:
            shutil.copyfileobj(r, f)
        if hashlib.sha256(tgz.read_bytes()).hexdigest() != sha:
            sys.exit("Il Python scaricato non corrisponde a quello pubblicato: riprova.")
        with tarfile.open(tgz) as t:
            t.extractall(tmp)   # crea una cartella "python/"
        shutil.move(str(Path(tmp) / "python"), str(dest))
    py = dest / "bin/python3"
    esegui(py, "-c", "import ssl, sqlite3; print('Python incluso ok:', __import__('sys').version.split()[0])")


def copia_payload(dest: Path) -> None:
    """Copia l'app (avvio.py, app/, estensione/) che poi girerà nella cartella scrivibile dell'utente."""
    dest.mkdir(parents=True)
    shutil.copyfile(SORGENTE / "avvio.py", dest / "avvio.py")

    def salta(cartella, nomi):
        return [n for n in nomi if n == "__pycache__" or n == "programma"]  # "programma" = exe Windows, inutile

    shutil.copytree(SORGENTE / "app", dest / "app", ignore=salta)
    shutil.copytree(SORGENTE / "estensione", dest / "estensione", ignore=salta)
    (dest / "VERSIONE").write_text(versione(), encoding="utf-8")


def costruisci_icone(risorse: Path, contents_lib: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        esegui("swift", MAC / "icona.swift", tmp)
        esegui("iconutil", "-c", "icns", Path(tmp) / "icona.iconset", "-o", risorse / "icona.icns")
        shutil.copyfile(Path(tmp) / "barra.png", risorse / "barra.png")


def main() -> None:
    if sys.platform != "darwin":
        sys.exit("Questo script costruisce l'app Mac e va eseguito su macOS (lo fa GitHub Actions in cloud).")
    for strumento in ("swiftc", "swift", "iconutil", "hdiutil", "codesign"):
        if not shutil.which(strumento):
            sys.exit(f"Manca «{strumento}». Installa gli Xcode Command Line Tools: xcode-select --install")

    v = versione()
    USCITA.mkdir(exist_ok=True)
    app = USCITA / f"{NOME}.app"
    shutil.rmtree(app, ignore_errors=True)
    macos = app / "Contents/MacOS"
    risorse = app / "Contents/Resources"
    agenti = app / "Contents/Library/LaunchAgents"
    for d in (macos, risorse, agenti):
        d.mkdir(parents=True)

    # 1) eseguibile dal sorgente Swift
    print("Compilo il launcher Swift...")
    esegui("swiftc", "-O", f"-target", f"{ARCH}-apple-macos13.0",
           "-framework", "AppKit", "-framework", "ServiceManagement",
           "-o", macos / "Tattoo Finder", MAC / "Programma.swift")

    # 2) Info.plist (con la versione) e LaunchAgent
    plist = (MAC / "Info.plist").read_text(encoding="utf-8").replace("{{VERSIONE}}", v)
    (app / "Contents/Info.plist").write_text(plist, encoding="utf-8")
    shutil.copyfile(MAC / "com.axas.tattoofinder.avvio.plist", agenti / "com.axas.tattoofinder.avvio.plist")

    # 3) icone
    print("Creo le icone...")
    costruisci_icone(risorse, agenti)

    # 4) l'app vera e propria + Python incluso
    print("Copio l'app...")
    copia_payload(risorse / "payload")
    print("Includo Python...")
    scarica_python(risorse / "payload/runtime")

    # 5) firma locale ("ad hoc"), per ultima: senza, macOS dice che l'app scaricata è danneggiata.
    #    Non sostituisce la firma Apple: al primo avvio serve comunque la conferma.
    print("Firmo l'app...")
    esegui("codesign", "--force", "--deep", "--sign", "-", app)
    esegui("codesign", "--verify", "--deep", "--strict", app)

    # 6) .dmg da scaricare (trascina in Applicazioni)
    print("Creo il .dmg...")
    dmg = USCITA / "Installa-Tattoo-Finder-Mac.dmg"
    dmg.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        palco = Path(tmp) / "dmg"
        palco.mkdir()
        esegui("cp", "-R", app, palco / app.name)
        os.symlink("/Applications", palco / "Applicazioni")
        esegui("hdiutil", "create", "-volname", NOME, "-srcfolder", palco, "-ov", "-format", "UDZO", dmg)

    dimensione = sum(f.stat().st_size for f in app.rglob("*") if f.is_file()) / 1e6
    print(f"\nFatto. Versione {v}.")
    print(f"  {app}  ({dimensione:.0f} MB)")
    print(f"  {dmg}  ({dmg.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
