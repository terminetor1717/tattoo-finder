#!/usr/bin/env python3
"""Avvia il server e, quando c'e' un aggiornamento pronto, lo installa e riavvia.

Se la versione nuova non parte entro 40 secondi torna da sola a quella precedente. La cartella "dati" non si tocca.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent
AGG = ROOT / "aggiornamenti"
CARTELLE = ("app", "estensione")
FILE = ("avvio.py", "Avvia Tattoo Finder.bat", "Crea collegamento sul desktop.bat")
PROGRAMMA = "Tattoo Finder.exe"
CODICE_RIAVVIO = 75


def blocca():
    """Un solo avviatore per volta puo' installare aggiornamenti."""
    AGG.mkdir(exist_ok=True)
    f = open(AGG / "blocco", "a+b")
    try:
        if os.name == "nt":
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return f
    except OSError:
        f.close()
        return None


def ammesso(rel: PurePosixPath) -> bool:
    if rel.is_absolute() or any(p in ("..", "", "__pycache__") or ":" in p or "\\" in p for p in rel.parts):
        return False
    return str(rel) in FILE or (len(rel.parts) > 1 and rel.parts[0] in CARTELLE)


def estrai(pacchetto: Path, dest: Path) -> None:
    with zipfile.ZipFile(pacchetto) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            rel = PurePosixPath(*PurePosixPath(info.filename).parts[1:])  # senza la cartella principale
            if not ammesso(rel):
                raise ValueError(f"file non ammesso nel pacchetto: {info.filename}")
            out = dest / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(z.read(info))
    if not (dest / "app/server.py").is_file() or not (dest / "estensione/manifest.json").is_file():
        raise ValueError("pacchetto incompleto")


def elenco(base: Path) -> list[Path]:
    out = [Path(f) for f in FILE if (base / f).is_file()]
    for c in CARTELLE:
        out += [p.relative_to(base) for p in (base / c).rglob("*") if p.is_file() and "__pycache__" not in p.parts]
    # il manifest per ultimo: e' il segnale con cui l'estensione capisce di doversi ricaricare
    return sorted(out, key=lambda p: p == Path("estensione/manifest.json"))


def copia(da: Path, a: Path) -> None:
    nuovi = elenco(da)
    for rel in nuovi:
        (a / rel).parent.mkdir(parents=True, exist_ok=True)
        for tentativo in range(10):
            try:
                shutil.copyfile(da / rel, a / rel)
                break
            except PermissionError:  # file aperto da antivirus o altro programma
                if tentativo == 9:
                    raise
                time.sleep(0.5)
    for rel in set(elenco(a)) - set(nuovi):
        if rel.parts[0] in CARTELLE:
            (a / rel).unlink(missing_ok=True)


def installa() -> str | None:
    info, pacchetto = AGG / "pronto.json", AGG / "pronto.zip"
    if not info.exists():
        return None
    try:
        versione = json.loads(info.read_text(encoding="utf-8"))["versione"]
        for c in ("nuova", "precedente"):
            shutil.rmtree(AGG / c, ignore_errors=True)
        estrai(pacchetto, AGG / "nuova")
        copia(ROOT, AGG / "precedente")
        try:
            copia(AGG / "nuova", ROOT)
        except OSError:
            copia(AGG / "precedente", ROOT)
            raise
        print(f"Installata la versione {versione}.")
        return versione
    except Exception as e:  # noqa: BLE001
        print(f"Aggiornamento non installato: {e}")
        return None
    finally:
        info.unlink(missing_ok=True)
        pacchetto.unlink(missing_ok=True)


def scarta(versione: str) -> None:
    f = AGG / "scartate.json"
    try:
        v = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        v = []
    f.write_text(json.dumps(v + [versione]), encoding="utf-8")


def aggiorna_programma() -> None:
    """Tiene aggiornato anche "Tattoo Finder.exe" (vale dal prossimo avvio)."""
    nuovo, attuale, vecchio = ROOT / "app/programma" / PROGRAMMA, ROOT / PROGRAMMA, AGG / "programma-precedente.exe"
    if os.name != "nt" or not nuovo.is_file():
        return
    try:
        if attuale.is_file() and attuale.read_bytes() == nuovo.read_bytes():
            return
        pronto = AGG / "programma-nuovo.exe"
        shutil.copyfile(nuovo, pronto)
        vecchio.unlink(missing_ok=True)
        if attuale.exists():
            attuale.rename(vecchio)  # un exe in uso si puo' rinominare ma non sovrascrivere
        try:
            pronto.rename(attuale)
        except OSError:
            vecchio.rename(attuale)
            raise
    except OSError as e:
        print(f"Programma non aggiornato, riprovo al prossimo avvio: {e}")


def main() -> int:
    blocco = blocca()
    argomenti = sys.argv[1:]
    while True:
        nuova = installa() if blocco else None
        if blocco:
            aggiorna_programma()
        segnale = AGG / "avviata"  # il server lo scrive quando e' in ascolto
        segnale.unlink(missing_ok=True)
        p = subprocess.Popen([sys.executable, str(ROOT / "app/server.py"), *argomenti],
                             env={**os.environ, "AXAS_AVVIO": "1" if blocco else ""})
        try:
            if nuova:
                fine = time.time() + 40
                while time.time() < fine and p.poll() is None and not segnale.exists():
                    time.sleep(0.5)
                if not segnale.exists():
                    if p.poll() is None:
                        p.kill()
                        p.wait()
                    print(f"La versione {nuova} non parte: torno a quella precedente.")
                    copia(AGG / "precedente", ROOT)
                    scarta(nuova)
                    continue
            codice = p.wait()
        except KeyboardInterrupt:
            p.wait()
            return 0
        if codice != CODICE_RIAVVIO:
            return codice
        if "--no-browser" not in argomenti:
            argomenti.append("--no-browser")  # la pagina gia' aperta si ricarica da sola


if __name__ == "__main__":
    sys.exit(main())
