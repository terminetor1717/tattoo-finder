"""Aggiornamenti automatici: scarica la versione nuova, ne controlla la firma e la lascia pronta per avvio.py.

Online servono due file nella stessa cartella: aggiornamento.json e lo zip che indica.
Si installa solo cio' che e' firmato con la chiave privata di Axas, anche se il sito venisse manomesso.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import urllib.request
from pathlib import Path

URL = os.environ.get("AXAS_AGGIORNAMENTI_URL", "https://raw.githubusercontent.com/terminetor1717/tattoo-finder-aggiornamenti/main")  # cartella online; vuoto = aggiornamenti spenti
CODICE_RIAVVIO = 75  # il server esce con questo codice per farsi aggiornare da avvio.py
CARTELLA = Path(__file__).resolve().parent.parent / "aggiornamenti"
SVILUPPO = (CARTELLA.parent.parent / "strumenti/pubblica.py").is_file()  # e' la cartella da cui si pubblica
CHIAVE_E = 65537
CHIAVE_N = int(
    "D567D5A63AA1AA32FD186E8168AB0F9DED5DBD8BA987B6EF33892113F42F5BA63D893C66A9ED3175D421D979142B2BE3"
    "6A7AC0DCBBA3E917ADF86C856E6F553E7F6030DA96E482EC6370DD4383E8296FC8C9DDC661A7CBB65E8172D16ED04ABA"
    "94908380332445A4E30CF140C6AC9DBB7985F26B466255A0CF494D71B20432434AE1FB831327C4C82A408E6BC4ABDF29"
    "7D60EB1BD0C1BA993FC9584115E1DFA34FFF8C10A1FA75788BC525D038FFBB05CD47FB1B09ABC7E5FCC825D9F1E4901D"
    "76143C0968627652D135C7B78921217C3D978DF4B2D2914F2185CF7EF6FB62DD97D21F5A653A3003A5970008B89818EF"
    "DA911C78808C99CC9F78784B699BB62C251570BBC8BFFBB332E709742E1E6C2E701F45A8C27F09AC5FCB81C3E7A588A0"
    "51879B4E9CD8E609EC81B6D9401ED102FAE63F17824FC726C989DF43647FA7A5DD0A2D89F81ACE6EEFB831BEA0A270F8"
    "D2EC5D971622F1ECC9E0B2FE8EF43AC78910FC1A0DA8708B4742C2DCB0A3E2F5490771C77390F8410520010BC6C05FDD"
    , 16)
_SHA256 = bytes.fromhex("3031300d060960864801650304020105000420")


def numeri(versione: str) -> tuple[int, ...]:
    if not re.fullmatch(r"\d{1,5}(\.\d{1,5}){2}", versione or ""):
        raise ValueError("numero di versione non valido")
    return tuple(int(x) for x in versione.split("."))


def firma_valida(dati: bytes, firma: bytes) -> bool:
    """RSA PKCS#1 v1.5 con SHA-256, solo libreria standard."""
    k = (CHIAVE_N.bit_length() + 7) // 8
    s = int.from_bytes(firma, "big")
    if len(firma) != k or s >= CHIAVE_N:
        return False
    fine = _SHA256 + hashlib.sha256(dati).digest()
    atteso = b"\x00\x01" + b"\xff" * (k - 3 - len(fine)) + b"\x00" + fine
    return hmac.compare_digest(pow(s, CHIAVE_E, CHIAVE_N).to_bytes(k, "big"), atteso)


def _scarica(nome: str, massimo: int) -> bytes:
    url = URL.rstrip("/") + "/" + nome
    if not url.startswith(("https://", "http://127.0.0.1:")):
        raise ValueError("gli aggiornamenti richiedono https")
    req = urllib.request.Request(url, headers={"User-Agent": "TattooFinder", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=30) as r:
        dati = r.read(massimo + 1)
    if len(dati) > massimo:
        raise ValueError("file troppo grande")
    return dati


def scartate() -> list[str]:
    try:
        return json.loads((CARTELLA / "scartate.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def cerca(versione_attuale: str) -> str | None:
    """Se c'e' una versione piu' recente la scarica e restituisce il suo numero."""
    if SVILUPPO:  # qui i file nuovi ci sono gia': scaricarli sopra cancellerebbe il lavoro non ancora pubblicato
        testo = (CARTELLA.parent / "app/server.py").read_text(encoding="utf-8")
        su_disco = re.search(r'(?m)^VERSION = "([^"]*)"', testo).group(1)
        return su_disco if su_disco != versione_attuale else None
    busta = json.loads(_scarica("aggiornamento.json", 65536))
    if not firma_valida(busta["dati"].encode("utf-8"), base64.b64decode(busta["firma"], validate=True)):
        raise ValueError("firma non valida: aggiornamento ignorato")
    d = json.loads(busta["dati"])
    nuova = d["versione"]
    if numeri(nuova) <= numeri(versione_attuale) or nuova in scartate():
        return None
    pacchetto = _scarica(f"tattoo-finder-{nuova}.zip", 30_000_000)
    if not hmac.compare_digest(hashlib.sha256(pacchetto).hexdigest(), d["sha256"]):
        raise ValueError("pacchetto diverso da quello firmato: riprovo piu' tardi")
    CARTELLA.mkdir(exist_ok=True)
    (CARTELLA / "pronto.zip").write_bytes(pacchetto)
    (CARTELLA / "pronto.json").write_text(json.dumps({"versione": nuova}), encoding="utf-8")
    return nuova
