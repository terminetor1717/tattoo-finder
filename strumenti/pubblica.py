#!/usr/bin/env python3
"""Pubblica una versione nuova di Tattoo Finder (app + estensione) per tutti i PC.

  python strumenti/pubblica.py 1.7.0            prepara, prova e firma in "pubblicazione/"
  python strumenti/pubblica.py 1.7.0 --online   ... e la carica online (git push)

Aggiorna anche "Axas Tattoo Finder.zip", da usare per installare l'app su un PC nuovo.
La chiave di firma sta in ~/.axas/tattoo-finder-firma.pem: va tenuta segreta e al sicuro (copia di riserva!).
Senza quella chiave i PC gia' installati non accettano piu' aggiornamenti.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
NOME = "Axas Tattoo Finder"
CHIAVE = Path.home() / ".axas/tattoo-finder-firma.pem"


def sostituisci(f: Path, schema: str, nuovo: str) -> None:
    testo = f.read_bytes().decode("utf-8")
    testo, n = re.subn(schema, nuovo, testo, count=1)
    if n != 1:
        sys.exit(f"Non trovo la versione in {f}")
    f.write_bytes(testo.encode("utf-8"))


def controlla_manifest(est: Path) -> None:
    m = json.loads((est / "manifest.json").read_text(encoding="utf-8"))
    citati = [m["background"]["service_worker"]] + [j for c in m["content_scripts"] for j in c.get("js", []) + c.get("css", [])]
    mancanti = [c for c in citati if not (est / c).is_file()]
    if mancanti:
        sys.exit(f"Nell'estensione mancano: {', '.join(mancanti)}")


def prova(pacchetto: Path) -> None:
    """Avvia davvero il pacchetto in una cartella temporanea: una versione che non parte non si pubblica."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        zipfile.ZipFile(pacchetto).extractall(tmp)
        radice = Path(tmp) / NOME
        (radice / "aggiornamenti").mkdir()
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            porta = s.getsockname()[1]
        p = subprocess.Popen([sys.executable, "app/server.py", "--no-browser"], cwd=radice,
                             env={**os.environ, "AXAS_PORTA": str(porta), "AXAS_AVVIO": "1", "AXAS_AGGIORNAMENTI_URL": ""})
        fine = time.time() + 30
        while time.time() < fine and p.poll() is None and not (radice / "aggiornamenti/avviata").exists():
            time.sleep(0.3)
        ok = (radice / "aggiornamenti/avviata").exists()
        p.kill()
        p.wait()
    if not ok:
        sys.exit("La versione nuova non parte: non pubblico niente.")


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("versione")
    a.add_argument("--online", action="store_true")
    a.add_argument("--sorgente", type=Path, default=BASE / NOME)
    a.add_argument("--uscita", type=Path, default=BASE / "pubblicazione")
    o = a.parse_args()
    if not re.fullmatch(r"\d{1,5}(\.\d{1,5}){2}", o.versione):
        sys.exit("Versione non valida: usa tre numeri, ad esempio 1.7.0")
    src = o.sorgente
    ultima = o.uscita / "aggiornamento.json"
    if ultima.exists():
        v = json.loads(json.loads(ultima.read_text(encoding="utf-8"))["dati"])["versione"]
        if [int(x) for x in o.versione.split(".")] <= [int(x) for x in v.split(".")]:
            sys.exit(f"La versione deve essere maggiore di {v}, l'ultima preparata.")

    sostituisci(src / "app/server.py", r'(?m)^VERSION = "[^"]*"', f'VERSION = "{o.versione}"')
    sostituisci(src / "estensione/manifest.json", r'"version": "[^"]*"', f'"version": "{o.versione}"')
    controlla_manifest(src / "estensione")

    # Solo questi: la cartella "dati" (chiave Google, contatti) non entra mai nel pacchetto.
    file = [src / f for f in ("avvio.py", "Avvia Tattoo Finder.bat", "Crea collegamento sul desktop.bat")]
    for c in ("app", "estensione"):
        file += sorted(p for p in (src / c).rglob("*") if p.is_file() and "__pycache__" not in p.parts)
    for f in file:
        if re.search(rb"AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY", f.read_bytes()):
            sys.exit(f"{f} contiene una chiave segreta: non pubblico niente.")
    o.uscita.mkdir(exist_ok=True)
    pacchetto = o.uscita / f"tattoo-finder-{o.versione}.zip"
    with zipfile.ZipFile(pacchetto, "w", zipfile.ZIP_DEFLATED) as z:
        for f in file:
            z.write(f, f"{NOME}/{f.relative_to(src).as_posix()}")
    try:
        prova(pacchetto)
        dati = json.dumps({"versione": o.versione, "sha256": hashlib.sha256(pacchetto.read_bytes()).hexdigest()})
        openssl = shutil.which("openssl") or r"C:\Program Files\Git\usr\bin\openssl.exe"
        firma = subprocess.run([openssl, "dgst", "-sha256", "-sign", str(CHIAVE)], input=dati.encode(),
                               stdout=subprocess.PIPE, check=True).stdout
        sys.path.insert(0, str(src / "app"))
        sys.dont_write_bytecode = True
        import aggiornamenti
        if not aggiornamenti.firma_valida(dati.encode(), firma):
            sys.exit("La chiave di firma non corrisponde a quella nell'app: non pubblico niente.")
    except BaseException:
        pacchetto.unlink(missing_ok=True)
        raise
    ultima.write_text(json.dumps({"dati": dati, "firma": base64.b64encode(firma).decode()}, indent=1), encoding="utf-8")
    if src == BASE / NOME:
        shutil.copyfile(pacchetto, BASE / f"{NOME}.zip")
    print(f"Versione {o.versione} pronta e firmata in {o.uscita}")

    if o.online:
        git = ["git", "-C", str(o.uscita)]
        subprocess.run([*git, "add", "aggiornamento.json", pacchetto.name], check=True)
        subprocess.run([*git, "commit", "-m", f"Tattoo Finder {o.versione}"], check=True)
        subprocess.run([*git, "push"], check=True)
        print("Caricata online: i PC la installano da soli entro mezz'ora circa, quando l'app è ferma.")


if __name__ == "__main__":
    main()
