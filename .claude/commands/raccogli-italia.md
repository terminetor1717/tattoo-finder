---
description: Raccoglie i link Google Maps degli studi di tatuaggi seguendo il piano Italia, fermandosi da solo al limite giornaliero
argument-hint: [numero massimo di query in questa sessione, default 50]
---

Avanza nel **piano Italia** (città grandi per quartiere, poi tutti i comuni con almeno 15.000 abitanti) per al massimo **$ARGUMENTS** query in questa sessione (default 50 se vuoto).

Regole (vedi anche CLAUDE.md):

1. Esegui `python scripts/links.py next --n 10`.
   - Se la risposta ha `"stop": true`, **fermati subito** e riporta il `motivo` (limite giornaliero, limite mensile o piano completato).
2. Per ogni voce in `prossime`, chiama `search_places` dell'MCP `google-maps` con il testo di `query`.
   - Se l'MCP restituisce un errore di quota (429, RESOURCE_EXHAUSTED, quota exceeded), **fermati subito** senza eseguire `add` per quella query.
   - Per altri errori riprova una sola volta; se fallisce ancora, passa alla query successiva senza `add`.
3. Dalla risposta prendi **solo gli ID** dei luoghi che sono plausibilmente studi di tatuaggi e registrali:
   `python scripts/links.py add --citta "<citta>" --query "<query esatta>" --ids <ID1> <ID2> ...`
   (esegui `add` anche con `--ids` vuoto, così la query risulta fatta).
   Se la risposta di `add` ha `"stop": true`, fermati.
4. Finite le 10, ripeti dal punto 1 finché non arrivi al numero massimo della sessione o a uno stop.
5. Non scrivere mai su file nomi, indirizzi, telefoni, siti, valutazioni, recensioni o il testo dei riassunti di Maps.
6. Alla fine esegui `python scripts/links.py status` e riporta in 4 righe: query fatte in sessione, link nuovi, totale archivio, query rimaste oggi e avanzamento del piano Italia.
