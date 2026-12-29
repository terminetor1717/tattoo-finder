---
description: Raccoglie i link Google Maps a blocchi da 30 ricerche finché non si arriva al limite giornaliero (290) o alla fine del piano
---

Obiettivo: avanzare nel **piano Italia** fino al limite di oggi, a blocchi, senza riempire questa conversazione.

Ripeti questo ciclo:

1. Esegui `python scripts/links.py left`. Restituisce due numeri: `<ricerche_rimaste_oggi> <ricerche_fatte_totali>`.
   - Se il primo numero è `0`, **fermati**: limite giornaliero raggiunto o piano completato.
2. Avvia **un subagente** (tool Task / Agent, tipo general-purpose) con questo compito:
   "Lavora nella cartella corrente. Segui alla lettera le istruzioni del file `.claude/commands/raccogli-italia.md`, con numero massimo di query = 30. Rispetta le regole di `CLAUDE.md` (salva solo gli ID tramite `scripts/links.py`). Alla fine rispondi solo con: query fatte, link nuovi, eventuale motivo di stop."
3. Quando il subagente ha finito, scrivi qui una sola riga: `Blocco N: X query, Y link nuovi`.
4. Esegui di nuovo `python scripts/links.py left`.
   - Se il secondo numero (ricerche fatte totali) **non è aumentato** rispetto al punto 1, fermati e spiega il problema: il blocco non ha registrato nulla.
   - Se il subagente ha riportato un errore di quota di Google Maps, fermati.
   - Altrimenti torna al punto 1.

Non chiamare mai `search_places` direttamente in questa conversazione principale: lo fanno solo i subagenti.
Alla fine esegui `python scripts/links.py status` e riporta in 4 righe: blocchi fatti, link totali, ricerche rimaste oggi, avanzamento del piano Italia.
