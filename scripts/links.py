#!/usr/bin/env python3
"""Archivio dei link Google Maps degli studi di tatuaggi + piano di ricerca nazionale.

Salva SOLO place_id e link Maps costruito dal place_id, piu' dati nostri
(citta', query usata, date). Nessun nome, indirizzo, recensione o altro
contenuto Google Maps viene scritto su disco.

Limiti automatici: il comando `next` non restituisce piu' query quando e'
raggiunto il tetto giornaliero (DAILY_LIMIT) o mensile (MONTHLY_LIMIT).
Il giorno di quota segue il reset di Google (mezzanotte del Pacifico, ~09:00 in Italia).

Uso:
  python scripts/links.py next [--citta Milano] [--n 10]   # senza --citta = piano Italia
  python scripts/links.py add --citta Milano --query "..." --ids ID1 ID2 ...
  python scripts/links.py budget
  python scripts/links.py left      # per gli script: "<rimanenti_oggi> <query_fatte>"
  python scripts/links.py status [--citta Milano]
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINKS = ROOT / "links" / "maps_links.csv"
QUERIES = ROOT / "links" / "query_fatte.csv"
ZONE = ROOT / "data" / "zone.json"
COMUNI = ROOT / "data" / "comuni.json"

# Margine sotto il tetto impostato in Google Cloud (300/giorno) e sotto le 10.000 gratuite/mese
DAILY_LIMIT = int(os.environ.get("TATTOO_DAILY_LIMIT", "290"))
MONTHLY_LIMIT = int(os.environ.get("TATTOO_MONTHLY_LIMIT", "9000"))
QUOTA_TZ = timezone(timedelta(hours=-8))  # Pacifico (senza ora legale: margine di un'ora)

LINK_FIELDS = ["place_id", "link_maps", "citta", "query", "data_scoperta"]
QUERY_FIELDS = ["query", "citta", "risultati", "nuovi", "data", "giorno_quota"]
PLACE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,}$")


def _read(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _append(path: Path, fields: list[str], rows: list[dict]) -> None:
    new = not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        if new:
            w.writeheader()
        w.writerows(rows)


def _quota_day() -> str:
    return datetime.now(QUOTA_TZ).date().isoformat()


def _norm_id(raw: str) -> str | None:
    pid = raw.strip().strip(",").removeprefix("places/")
    m = re.search(r"place_id:([A-Za-z0-9_-]+)", pid)
    if m:
        pid = m.group(1)
    return pid if PLACE_ID_RE.match(pid) else None


def _norm_q(q: str) -> str:
    return " ".join(q.lower().split())


# ---------------------------------------------------------------- budget

def _budget() -> dict:
    qs = _read(QUERIES)
    today = _quota_day()
    month = today[:7]
    used_day = sum(1 for q in qs if q.get("giorno_quota") == today)
    used_month = sum(1 for q in qs if q.get("giorno_quota", "").startswith(month))
    left = max(0, min(DAILY_LIMIT - used_day, MONTHLY_LIMIT - used_month))
    return {"usate_oggi": used_day, "limite_giorno": DAILY_LIMIT,
            "usate_mese": used_month, "limite_mese": MONTHLY_LIMIT,
            "rimanenti_ora": left, "giorno_quota": today}


# ---------------------------------------------------------------- piano

def _cfg() -> dict:
    return json.loads(ZONE.read_text(encoding="utf-8"))


def _comuni() -> list[dict]:
    if not COMUNI.exists():
        return []
    return json.loads(COMUNI.read_text(encoding="utf-8"))["comuni"]


def _queries_for(citta: str, cfg: dict, comuni_idx: dict) -> list[str]:
    kws = cfg["parole_chiave"]
    zone = cfg["citta"].get(citta)
    if zone is not None:
        return [f"{k} {z}, {citta}" for z in zone for k in kws] + [f"{k} {citta}" for k in kws]
    c = comuni_idx.get(citta.lower())
    suffix = f" ({c['sigla']})" if c else ""
    return [f"{k} {citta}{suffix}" for k in kws]


def _plan() -> list[tuple[str, str]]:
    """Piano nazionale ordinato: pilota, altre citta' con quartieri, comuni per popolazione."""
    cfg = _cfg()
    comuni = _comuni()
    idx = {c["nome"].lower(): c for c in comuni}
    order = list(cfg.get("ordine_pilota", []))
    order += [c for c in cfg["citta"] if c not in order]
    gia_coperti = {c.lower() for c in cfg["citta"]}
    for zone in cfg["citta"].values():
        gia_coperti |= {z.lower() for z in zone}
    order += [c["nome"] for c in comuni if c["nome"].lower() not in gia_coperti]
    return [(citta, q) for citta in order for q in _queries_for(citta, cfg, idx)]


# ---------------------------------------------------------------- comandi

def cmd_add(a: argparse.Namespace) -> None:
    known = {r["place_id"] for r in _read(LINKS)}
    today = date.today().isoformat()
    rows, invalid, dup = [], [], 0
    for raw in a.ids:
        pid = _norm_id(raw)
        if not pid:
            invalid.append(raw)
            continue
        if pid in known:
            dup += 1
            continue
        known.add(pid)
        rows.append({
            "place_id": pid,
            "link_maps": f"https://www.google.com/maps/place/?q=place_id:{pid}",
            "citta": a.citta, "query": a.query, "data_scoperta": today,
        })
    if rows:
        _append(LINKS, LINK_FIELDS, rows)
    _append(QUERIES, QUERY_FIELDS, [{
        "query": a.query, "citta": a.citta, "risultati": len(a.ids),
        "nuovi": len(rows), "data": today, "giorno_quota": _quota_day(),
    }])
    b = _budget()
    print(json.dumps({"nuovi": len(rows), "duplicati": dup, "non_validi": invalid,
                      "totale_archivio": len(known), "query_rimanenti_oggi": b["rimanenti_ora"],
                      "stop": b["rimanenti_ora"] == 0}, ensure_ascii=False))


def cmd_next(a: argparse.Namespace) -> None:
    b = _budget()
    if b["rimanenti_ora"] == 0:
        motivo = ("limite mensile raggiunto" if b["usate_mese"] >= MONTHLY_LIMIT
                  else "limite giornaliero raggiunto: riprendi dopo le 09:00 (ora italiana)")
        print(json.dumps({"stop": True, "motivo": motivo, "budget": b}, ensure_ascii=False))
        return
    done = {_norm_q(r["query"]) for r in _read(QUERIES)}
    if a.citta:
        cfg = _cfg()
        idx = {c["nome"].lower(): c for c in _comuni()}
        todo = [(a.citta, q) for q in _queries_for(a.citta, cfg, idx)]
    else:
        todo = _plan()
    todo = [(c, q) for c, q in todo if _norm_q(q) not in done]
    n = min(a.n, b["rimanenti_ora"])
    print(json.dumps({
        "stop": not todo, "motivo": "piano completato" if not todo else None,
        "rimanenti_nel_piano": len(todo), "query_rimanenti_oggi": b["rimanenti_ora"],
        "prossime": [{"citta": c, "query": q} for c, q in todo[:n]],
    }, ensure_ascii=False))


def cmd_budget(a: argparse.Namespace) -> None:
    print(json.dumps(_budget(), ensure_ascii=False))


def cmd_left(a: argparse.Namespace) -> None:
    """Per gli script: stampa '<query_rimanenti_oggi> <query_fatte_totali>' (0 se il piano e' finito)."""
    b = _budget()
    done = {_norm_q(r["query"]) for r in _read(QUERIES)}
    piano_finito = all(_norm_q(q) in done for _, q in _plan())
    print(f"{0 if piano_finito else b['rimanenti_ora']} {len(_read(QUERIES))}")


def cmd_status(a: argparse.Namespace) -> None:
    links, queries = _read(LINKS), _read(QUERIES)
    if a.citta:
        links = [r for r in links if r["citta"] == a.citta]
        queries = [r for r in queries if r["citta"] == a.citta]
    per_citta: dict[str, int] = {}
    for r in links:
        per_citta[r["citta"]] = per_citta.get(r["citta"], 0) + 1
    ultime = queries[-20:]
    resa = round(sum(int(q["nuovi"]) for q in ultime) / len(ultime), 2) if ultime else None
    done = {_norm_q(r["query"]) for r in _read(QUERIES)}
    piano = _plan()
    print(json.dumps({
        "link_totali": len(links),
        "citta_top": dict(sorted(per_citta.items(), key=lambda x: -x[1])[:15]),
        "citta_con_link": len(per_citta),
        "query_fatte": len(queries),
        "piano_italia": {"totale": len(piano), "fatte": sum(1 for _, q in piano if _norm_q(q) in done)},
        "nuovi_medi_ultime_20_query": resa,
        "budget": _budget(),
    }, ensure_ascii=False))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("add"); s.add_argument("--citta", required=True)
    s.add_argument("--query", required=True); s.add_argument("--ids", nargs="*", default=[])
    s.set_defaults(f=cmd_add)
    s = sub.add_parser("next"); s.add_argument("--citta")
    s.add_argument("--n", type=int, default=10); s.set_defaults(f=cmd_next)
    s = sub.add_parser("budget"); s.set_defaults(f=cmd_budget)
    s = sub.add_parser("left"); s.set_defaults(f=cmd_left)
    s = sub.add_parser("status"); s.add_argument("--citta"); s.set_defaults(f=cmd_status)
    a = p.parse_args()
    a.f(a)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
