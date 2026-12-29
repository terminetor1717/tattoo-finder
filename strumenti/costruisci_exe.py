#!/usr/bin/env python3
"""Costruisce i due programmi Windows con il compilatore C# gia' presente in Windows.

  python strumenti/costruisci_exe.py programma     app/programma/Tattoo Finder.exe (poi si distribuisce con pubblica.py)
  python strumenti/costruisci_exe.py installatore  pubblicazione/Installa-Tattoo-Finder.exe, il file da mandare alle persone

L'installatore contiene l'ultima versione pubblicata e il Python di questo PC. Va rifatto solo se cambia Python
o l'installatore stesso: chi usa un installatore vecchio riceve comunque l'ultima versione al primo avvio.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

QUI = Path(__file__).resolve().parent
BASE = QUI.parent
APP = BASE / "Axas Tattoo Finder"
SRC = QUI / "programma"
EXE = APP / "app/programma/Tattoo Finder.exe"
CSC = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
LIB_ESCLUSE = {"site-packages", "test", "__pycache__", "idlelib", "tkinter", "ensurepip", "turtledemo", "venv", "lib2to3"}


def compila(sorgente: Path, uscita: Path, *extra: str) -> None:
    uscita.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([str(CSC), "/nologo", "/target:winexe", "/optimize+", "/codepage:65001", f"/win32icon:{SRC / 'icona.ico'}",
                    "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", *extra, f"/out:{uscita}", str(sorgente)], check=True)
    print(f"{uscita} ({uscita.stat().st_size / 1e6:.1f} MB)")


def runtime(z: zipfile.ZipFile) -> None:
    py = Path(sys.base_prefix)
    file = [p for n in ("python.exe", "python3*.dll", "vcruntime*.dll", "LICENSE.txt") for p in py.glob(n)]
    file += [p for p in (py / "DLLs").iterdir()
             if p.suffix in (".pyd", ".dll") and not p.name.startswith(("_test", "_ctypes_test", "_tkinter", "tcl", "tk"))]
    file += [p for p in (py / "Lib").rglob("*") if p.is_file() and not LIB_ESCLUSE & set(p.relative_to(py / "Lib").parts)]
    for p in file:
        z.write(p, f"runtime/{p.relative_to(py).as_posix()}")


def installatore() -> None:
    pub = BASE / "pubblicazione"
    versione = json.loads(json.loads((pub / "aggiornamento.json").read_text(encoding="utf-8"))["dati"])["versione"]
    with tempfile.TemporaryDirectory() as tmp:
        pacchetto = Path(tmp) / "pacchetto.zip"
        with zipfile.ZipFile(pacchetto, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            with zipfile.ZipFile(pub / f"tattoo-finder-{versione}.zip") as app:
                nomi = {n.split("/", 1)[1]: n for n in app.namelist()}
                for rel, n in nomi.items():
                    if not rel.endswith(".bat"):  # con il programma non servono
                        z.writestr(rel, app.read(n))
                z.writestr("Tattoo Finder.exe", app.read(nomi["app/programma/Tattoo Finder.exe"]))
            runtime(z)
        compila(SRC / "Installa.cs", pub / "Installa-Tattoo-Finder.exe", f"/resource:{pacchetto},pacchetto.zip",
                "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll")
    print(f"Contiene la versione {versione} e Python {sys.version.split()[0]}")


if __name__ == "__main__":
    if not (SRC / "icona.ico").exists():
        subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(SRC / "icona.ps1"), "-Uscita", str(SRC / "icona.ico")], check=True)
    if sys.argv[1:] == ["programma"]:
        compila(SRC / "Programma.cs", EXE)
    elif sys.argv[1:] == ["installatore"]:
        installatore()
    else:
        sys.exit(__doc__)
