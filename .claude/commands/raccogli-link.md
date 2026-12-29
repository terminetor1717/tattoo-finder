---
description: Raccoglie i link Google Maps degli studi di tatuaggi di una città tramite l'MCP google-maps
argument-hint: <città> [numero di query, default 20]
---

Raccogli i link Google Maps degli studi di tatuaggi per la città: **$ARGUMENTS**
(primo argomento = città; secondo argomento opzionale = numero massimo di query in questa sessione, default 20).

Segui ESATTAMENTE queste regole (vedi anche CLAUDE.md):

1. Esegui `python scripts/links.py status --citta <città>` e poi `python scripts/links.py next --citta <città> --n <numero>` per avere le prossime query non ancora fatte.
   - Se la risposta ha `"stop": true` (limite giornaliero o mensile raggiunto), fermati subito e riporta il motivo.
   - Se la città non è tra quelle con quartieri in `data/zone.json`, le query sono solo per nome della città.
2. Per ogni query, chiama il tool `search_places` dell'MCP `google-maps` con il testo della query (Italia, lingua italiana).
   Se l'MCP restituisce un errore di quota (429, RESOURCE_EXHAUSTED, quota exceeded), fermati subito senza eseguire `add`.
3. Dalla risposta prendi **solo gli ID dei luoghi** (campo id o nome risorsa `places/...`) che sono plausibilmente studi di tatuaggi.
   Scarta luoghi chiaramente estranei (negozi generici, centri estetici senza tatuaggi, scuole, ecc.) basandoti sulla risposta, senza salvare il motivo.
4. Registra subito gli ID con:
   `python scripts/links.py add --citta "<città>" --query "<query esatta>" --ids <ID1> <ID2> ...`
   Esegui `add` anche se non c'è nessun ID valido (con `--ids` vuoto), così la query risulta fatta.
   Se la risposta di `add` ha `"stop": true`, fermati.
5. NON scrivere su file, log o note: nomi, indirizzi, telefoni, siti, valutazioni, recensioni o il testo del riassunto di Maps. Nel file finisce solo l'ID (il link viene costruito dallo script).
6. Se 5 query consecutive danno 0 nuovi, fermati: la zona è satura.
7. Alla fine esegui `python scripts/links.py status --citta <città>` e riporta in 3 righe: query fatte in sessione, link nuovi, totale città.
