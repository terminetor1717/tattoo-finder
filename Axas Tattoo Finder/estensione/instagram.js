// Nella ricerca dei profili mancanti mostra un riquadro per confermare il profilo che la persona ha aperto.
// Nella chat aperta dall'app scrive il messaggio nel box e mostra un riquadro con i passi successivi.
// Lo invia solo se il compito è del giro e l'invio automatico è acceso nell'app; altrimenti lo fa la persona.
(async () => {
  const chiedi = async m => {
    try { return await chrome.runtime.sendMessage(m) || { errore: "L'estensione non risponde." }; }
    catch { return { errore: "L'estensione è stata aggiornata: ricarica la pagina." }; }
  };
  const { compito } = await chiedi({ tipo: "compito" });
  if (!compito) return; // scheda Instagram normale: l'estensione non fa nulla

  const attendi = ms => new Promise(r => setTimeout(r, ms));
  const BOX = 'div[contenteditable="true"][role="textbox"]';
  const trovaBox = () => [...document.querySelectorAll(BOX)].find(b => b.getClientRects().length) || null;
  const pulisci = t => (t || "").replace(/[\s​﻿]+/g, " ").trim();
  const cerca = compito.tipo === "cerca", controllo = compito.tipo === "controllo";
  const handle = (compito.handle || "").toLowerCase();

  // La chat è quella giusta se nella sua colonna (non nell'elenco a sinistra) compare il profilo dello studio.
  function chatGiusta(box) {
    const collegato = [...document.querySelectorAll("a[href]")]
      .some(a => a.hostname === location.hostname && a.pathname.toLowerCase().replace(/\/$/, "") === "/" + handle);
    if (collegato) return true;
    const parola = new RegExp(`(^|[^a-z0-9_.])${handle.replace(/\./g, "\\.")}($|[^a-z0-9_.])`);
    const sinistra = box.getBoundingClientRect().left;
    for (let el = box.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.getBoundingClientRect().left < sinistra - 120) break; // oltre c'è l'elenco delle chat
      if (parola.test(el.innerText.toLowerCase())) return true;
    }
    return false;
  }

  async function scrivi(box) {
    if (pulisci(box.innerText)) return "pieno";
    const voluto = pulisci(compito.messaggio);
    box.focus();
    await attendi(150);
    const dt = new DataTransfer();
    dt.setData("text/plain", compito.messaggio);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    await attendi(500);
    if (!pulisci(box.innerText)) { // l'editor ha ignorato l'incolla: inserimento riga per riga
      compito.messaggio.split("\n").forEach((riga, i) => {
        if (i) document.execCommand("insertLineBreak");
        if (riga) document.execCommand("insertText", false, riga);
      });
      await attendi(500);
    }
    return pulisci(box.innerText) === voluto ? "ok" : "diverso";
  }

  // --- invio automatico
  const avvisoInstagram = () => {
    if (/^\/(accounts\/login|challenge|checkpoint)/.test(location.pathname)) return "Instagram chiede l'accesso o una verifica.";
    const testo = [...document.querySelectorAll('[role="dialog"],[role="alert"]')].map(d => d.innerText).join(" ");
    return /riprova più tardi|try again later|azione bloccata|action blocked|limitiamo|we (limit|restrict)|attività sospetta|suspicious/i.test(testo)
      ? "Instagram ha mostrato un avviso di limite o blocco." : null;
  };
  // Il messaggio compare nella conversazione, fuori dal box e dall'elenco delle chat a sinistra?
  function nellaChat(box) {
    const inizio = pulisci(compito.messaggio).slice(0, 80);
    const sinistra = box.getBoundingClientRect().left - 120;
    let el = box;
    while (el.parentElement && el.parentElement !== document.body) el = el.parentElement;
    const scorri = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT,
      { acceptNode: n => n === box || /^(SCRIPT|STYLE)$/.test(n.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = scorri.nextNode(); n; n = scorri.nextNode()) {
      if (!n.contains(box) && n.getBoundingClientRect().left >= sinistra && pulisci(n.innerText).startsWith(inizio)) return true;
    }
    return false;
  }
  function premiInvio(box) {
    const r = box.getBoundingClientRect();
    const pulsante = [...document.querySelectorAll('button,[role="button"]')].find(b => {
      const p = b.getBoundingClientRect();
      return p.width && p.left >= r.left && p.top < r.bottom + 40 && p.bottom > r.top - 40
        && /^(invia|send)$/i.test((b.innerText.trim() || b.getAttribute("aria-label") || "").trim());
    });
    if (pulsante) return pulsante.click();
    box.focus();
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }

  // --- riquadro
  const ospite = document.createElement("div");
  ospite.style.cssText = `position:fixed;${cerca ? "bottom" : "top"}:14px;left:50%;transform:translateX(-50%);z-index:2147483647`;
  const radice = ospite.attachShadow({ mode: "closed" });
  radice.innerHTML = `<style>
    .r{font:14px/1.45 "Segoe UI",system-ui,sans-serif;background:#fff;color:#1d1d1f;border:1px solid #d9d5cc;border-top:4px solid #1f5f5b;
       border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22);padding:12px 16px;width:min(460px,92vw);box-sizing:border-box}
    .t{display:flex;justify-content:space-between;gap:12px}.c{color:#6b6b70}
    .s{margin:6px 0 10px}.s.err{color:#a3271d}
    .b{display:flex;gap:6px;flex-wrap:wrap}
    button{font:inherit;border:1px solid #d9d5cc;background:#fff;color:#1d1d1f;border-radius:8px;padding:6px 12px;cursor:pointer}
    button.p{background:#1f5f5b;border-color:#1f5f5b;color:#fff;font-weight:600}
    button:disabled{opacity:.5;cursor:default}
    button:focus-visible{outline:2px solid #1f5f5b;outline-offset:2px}
  </style><div class="r" role="region" aria-label="Axas Tattoo Finder"><div class="t"><b></b><span class="c"></span></div>
  <div class="s" role="status"></div><div class="b"></div></div>`;
  const q = s => radice.querySelector(s);
  q(".t b").textContent = controllo ? "Controllo risposte" : cerca ? compito.nome : (compito.nome && !compito.nome.startsWith("@") ? compito.nome + " · " : "") + "@" + compito.handle;
  q(".c").textContent = controllo ? (compito.handle ? `@${compito.handle} · ${compito.n} di ${compito.tot}` : "") : cerca ? `${compito.zona} · ne restano ${compito.restano}` : compito.citta;
  document.documentElement.append(ospite);

  function mostra(testo, pulsanti, errore = false) {
    q(".s").textContent = testo;
    q(".s").classList.toggle("err", errore);
    q(".b").replaceChildren(...pulsanti.map(([nome, azione, principale]) => {
      const b = document.createElement("button");
      b.textContent = nome;
      if (principale) b.className = "p";
      b.onclick = async () => {
        radice.querySelectorAll("button").forEach(x => x.disabled = true);
        await azione();
      };
      return b;
    }));
  }

  // --- ricerca del profilo: la persona apre un post o un profilo, qui si conferma
  const RISERVATI = /^(p|reels?|explore|stories|accounts|direct|tv|about|legal|web|challenge|checkpoint|your_activity)$/i;
  const profiloDa = p => { const h = /^\/([A-Za-z0-9_.]{2,30})\/?(?:$|(?:reels|tagged)\/?$)/.exec(p)?.[1]; return h && !RISERVATI.test(h) ? h.toLowerCase() : null; };
  function profiliAperti() {
    const dalProfilo = profiloDa(location.pathname);
    if (dalProfilo) return [dalProfilo];
    if (!/\/(p|reel)\//.test(location.pathname)) return [];
    const autori = [...(document.querySelector('[role="dialog"] article') || document).querySelectorAll("header a[href]")]
      .filter(a => a.hostname === location.hostname && a.innerText.trim()).map(a => profiloDa(a.pathname)).filter(Boolean);
    return [...new Set(autori)].slice(0, 3);
  }
  async function cercaProfilo() {
    const invia = handle => async () => {
      mostra("Passo al prossimo studio…", []);
      const r = await chiedi({ tipo: "cerca_esito", place_id: compito.place_id, handle });
      if (r.errore) return mostra(r.errore, [["Riprova", invia(handle), true], ["Chiudi", chiudi]], true);
      if (r.fine) mostra(r.fine, [["Chiudi", chiudi, true]]);
    };
    const chiudi = async () => { await chiedi({ tipo: "ferma" }); ospite.remove(); };
    let prima = null, fermo = false;
    const disegna = profili => mostra(
      profili.length ? "È il profilo giusto? Controlla nome e città prima di confermare."
        : "Apri un post dello studio, o il suo profilo. Se tra i risultati non c'è, passa oltre.",
      [...profili.map((h, i) => [`È lui: @${h}`, () => { fermo = true; return invia(h)(); }, !i]),
        ["Non c'è, prossimo", () => { fermo = true; return invia(null)(); }],
        ["Salta per ora", () => { fermo = true; return invia(undefined)(); }], ["Chiudi", chiudi]]);
    while (ospite.isConnected && !fermo) {
      const profili = profiliAperti();
      if (profili.join() !== prima) { prima = profili.join(); disegna(profili); }
      await attendi(400);
    }
  }
  if (cerca) return cercaProfilo();

  // --- controllo delle risposte: legge e basta, non scrive e non invia
  async function controllaRisposte() {
    const bottone = [[compito.quando === "solo" ? "Ferma controllo" : "Ferma giro", async () => { await chiedi({ tipo: "ferma" }); ospite.remove(); }]];
    const consegna = async m => {
      const r = await chiedi(m);
      if (r.errore) return mostra(r.errore, [["Chiudi", () => ospite.remove()]], true);
      if (r.fine) mostra(r.fine, [["Chiudi", () => ospite.remove(), true]]);
    };
    const aspetta = async (cosa, ms) => {
      for (const fine = Date.now() + ms; Date.now() < fine && ospite.isConnected; await attendi(400)) {
        if (avvisoInstagram()) return null;
        const v = cosa();
        if (v) return v;
      }
      return null;
    };
    const fermaPerAvviso = async () => {
      const avviso = avvisoInstagram();
      if (!avviso) return false;
      await chiedi({ tipo: "ferma" });
      mostra(avviso + " Controllo fermato: sistema Instagram e riprova.", [["Chiudi", () => ospite.remove()]], true);
      return true;
    };

    if (compito.passo === "elenco") {
      mostra("Guardo l'elenco delle chat…", bottone);
      const righe = () => [...document.querySelectorAll('[role="button"],[role="listitem"],[role="row"]')].filter(e => {
        const r = e.getBoundingClientRect();
        return r.height > 50 && r.height < 120 && r.width > 180 && r.left < innerWidth / 2 && e.innerText.includes("\n");
      });
      await aspetta(() => righe().length, 20000);
      if (await fermaPerAvviso()) return;
      const senza = new Set();
      let sc = righe()[0]?.parentElement;
      while (sc && !(/auto|scroll/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
      for (let giri = 0, fermo = 0; giri < 20 && fermo < 3 && senza.size < compito.ultimi.length && ospite.isConnected; giri++) {
        for (const r of righe()) {
          const nostra = r.innerText.split("\n").map(pulisci).map(x => /^(?:tu|you): ?(.+)$/i.exec(x)?.[1]).find(Boolean);
          if (nostra) for (const [id, ultimo] of compito.ultimi) if (nostra.startsWith(ultimo)) senza.add(id);
        }
        if (!sc) break;
        const prima = sc.scrollTop;
        sc.scrollTop += sc.clientHeight * 0.8;
        await attendi(900);
        fermo = sc.scrollTop === prima ? fermo + 1 : 0;
      }
      if (ospite.isConnected) await consegna({ tipo: "controllo_elenco", senza_risposta: [...senza] });
      return;
    }

    mostra("Guardo se ha risposto…", bottone);
    const colonna = box => {
      let el = box;
      while (el.parentElement && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().left > box.getBoundingClientRect().left - 120) el = el.parentElement;
      return el;
    };
    const box = await aspetta(() => { const b = trovaBox(); return b && chatGiusta(b) && b; }, 25000);
    if (await fermaPerAvviso() || !ospite.isConnected) return;
    // i messaggi dello studio stanno a sinistra, i nostri a destra
    const messaggi = () => {
      const col = colonna(box), c = col.getBoundingClientRect();
      return [...col.querySelectorAll('[role="article"]')].map(a => {
        const foglie = [...a.querySelectorAll('[dir="auto"]')].filter(e => !e.querySelector('[dir="auto"]') && pulisci(e.innerText) && e.getClientRects().length);
        const punto = foglie.at(-1) || [...a.querySelectorAll('img,video,audio,[role="presentation"]')].filter(e => e.getBoundingClientRect().width > 60).at(-1);
        if (!punto) return null;
        const r = punto.getBoundingClientRect();
        return { nostro: r.left - c.left > c.right - r.right, testo: foglie.map(e => e.innerText.trim()).join("\n") || "[allegato o messaggio vocale]" };
      }).filter(Boolean);
    };
    let risposta;
    if (box && await aspetta(() => messaggi().length, 12000)) {
      await attendi(1500); // gli ultimi messaggi possono arrivare un attimo dopo
      const m = messaggi();
      let da = m.findLastIndex(x => x.nostro && compito.primo && pulisci(x.testo).startsWith(compito.primo));
      if (da < 0) da = m.findIndex(x => x.nostro);
      if (da >= 0) risposta = m.slice(da + 1).filter(x => !x.nostro).map(x => x.testo).join("\n").slice(0, 3000);
    }
    if (await fermaPerAvviso()) return;
    const testo = risposta ? "Ha risposto." : risposta === "" ? "Non ha ancora risposto." : "Non riesco a leggere questa chat.";
    if (await conto(3 + Math.floor(Math.random() * 5), s => `${testo} Continuo tra ${s} s.`, bottone)) {
      await consegna({ tipo: "controllo_chat", place_id: compito.place_id, risposta });
    }
  }
  if (controllo) return controllaRisposte();

  const esito = valore => async () => {
    const r = await chiedi({ tipo: "esito", esito: valore });
    if (r.errore) return mostra(r.errore, finali(), true);
    if (r.fine) {
      mostra(r.fine, []);
      await attendi(compito.giro ? 6000 : 1500);
      ospite.remove();
    } // altrimenti questa scheda sta già aprendo la chat successiva
  };
  const ferma = async () => { await chiedi({ tipo: "ferma" }); ospite.remove(); };
  const copia = async () => {
    try { await navigator.clipboard.writeText(compito.messaggio); mostra("Messaggio copiato: clicca nel box e premi Ctrl+V.", finali()); }
    catch { mostra("Copia non riuscita: copia il messaggio da Tattoo Finder.", finali(), true); }
  };
  const finali = () => [
    [compito.giro ? "Inviato ✓, prossimo" : "Inviato ✓", esito("inviato"), true],
    ...(compito.giro ? [["Salta", esito("salta")], ["Scarta studio", esito("scarta")]] : []),
    ["Copia messaggio", copia],
    [compito.giro ? "Ferma giro" : "Chiudi", ferma],
  ];
  const conRiprova = () => [["Riprova", () => prepara(), true], ...finali().map(([n, a]) => [n, a])];

  // Attesa con conto alla rovescia; false se nel frattempo la persona ha chiuso il riquadro.
  async function conto(secondi, testo, pulsanti) {
    const fine = Date.now() + secondi * 1000;
    mostra(testo(secondi), pulsanti);
    while (Date.now() < fine) {
      await attendi(500);
      if (!ospite.isConnected) return false;
      q(".s").textContent = testo(Math.max(0, Math.ceil((fine - Date.now()) / 1000)));
    }
    return true;
  }
  const fermaBtn = () => [["Ferma giro", ferma]];
  async function fermati(motivo, pulsanti = finali) {
    await chiedi({ tipo: "problema", motivo: `@${compito.handle}, ${motivo}` });
    compito.auto = false;
    compito.giro = false;
    mostra(motivo, pulsanti(), true);
  }
  // Problema su questo contatto: con l'invio automatico passa oltre, altrimenti decide la persona.
  async function bloccato(motivo, pulsanti) {
    if (!compito.auto) return mostra(motivo, pulsanti, true);
    if (await conto(5, s => `${motivo} Passo al prossimo tra ${s} s.`, fermaBtn())) await esito("salta_auto")();
  }
  async function attendiProssimo() {
    if (await conto(compito.pausa, s => `Messaggio inviato ✓ Prossimo contatto tra ${s} s.`, fermaBtn())) await esito("gia_inviato")();
  }
  const incerto = () => fermati("Non riesco a confermare l'invio. Guarda la chat: il messaggio è partito?", () => [
    ["Sì, è partito", esito("gia_inviato"), true],
    ["No, non è partito", async () => {
      const r = await chiedi({ tipo: "invio_fallito" });
      mostra(r.errore || "Ok, lo studio torna in lista. Puoi inviare tu il messaggio.", finali(), !!r.errore);
    }],
  ]);

  async function invia(box) {
    if (!await conto(5, s => `Messaggio scritto. Lo invio tra ${s} s.`, fermaBtn())) return;
    const avviso = avvisoInstagram();
    if (avviso) return fermati(avviso);
    if (!box.isConnected || !chatGiusta(box) || pulisci(box.innerText) !== pulisci(compito.messaggio)) {
      return fermati("La chat o il testo sono cambiati: non ho inviato.");
    }
    const ok = await chiedi({ tipo: "autorizza" });
    if (ok.errore) return fermati(ok.errore);
    premiInvio(box); // un solo tentativo: riprovare rischierebbe un doppione
    for (let i = 0; i < 20 && !(box.isConnected && !pulisci(box.innerText) && nellaChat(box)); i++) await attendi(500);
    await attendi(1500);
    if (box.isConnected && pulisci(box.innerText) === pulisci(compito.messaggio) && !nellaChat(box)) {
      await chiedi({ tipo: "invio_fallito" });
      return fermati(avvisoInstagram() || "Il messaggio è rimasto nel box: non è partito. Invialo tu.");
    }
    if (avvisoInstagram() || !box.isConnected || !nellaChat(box)) return incerto();
    const r = await chiedi({ tipo: "invio_riuscito" });
    if (r.errore) return fermati(r.errore, () => [["Chiudi", ferma]]);
    await attendiProssimo();
  }

  async function prepara({ senzaControllo = false } = {}) {
    mostra("Apro la chat e preparo il messaggio…", [[compito.giro ? "Ferma giro" : "Chiudi", ferma]]);
    let box = null, giusta = false;
    const scadenza = Date.now() + 30000;
    while (Date.now() < scadenza && ospite.isConnected) {
      if (/^\/(accounts\/login|challenge|checkpoint)/.test(location.pathname)) {
        const motivo = "Instagram chiede l'accesso o una verifica: completala tu, poi premi Riprova.";
        return compito.auto ? fermati(motivo, conRiprova) : mostra(motivo, conRiprova(), true);
      }
      box = trovaBox();
      giusta = !!box && (senzaControllo || chatGiusta(box));
      if (giusta) break;
      await attendi(500);
    }
    if (!ospite.isConnected) return;
    if (!box) return bloccato("Non trovo il box del messaggio: forse questo profilo non accetta messaggi.", conRiprova());
    if (!giusta) {
      return bloccato(`Non riesco a confermare che questa sia la chat di @${compito.handle}. Controlla tu prima di scrivere.`,
        [["È giusta, scrivi", () => prepara({ senzaControllo: true }), true], ...finali().map(([n, a]) => [n, a])]);
    }
    if (nellaChat(box)) return bloccato("In questa chat il messaggio c'è già: non lo riscrivo.", finali());
    const r = await scrivi(box);
    if (r === "pieno") return bloccato("Nel box c'è già un testo: non l'ho toccato.", conRiprova());
    if (r === "diverso") return bloccato("Il testo nel box non corrisponde al messaggio: controllalo prima di inviare.", finali());
    await chiedi({ tipo: "scritto" });
    if (compito.auto && compito.giro && !senzaControllo) return invia(box);
    mostra("Messaggio scritto, non inviato. Rileggilo, premi Invio, poi segna qui com'è andata.", finali());
  }

  // Pagina ricaricata dopo aver già scritto: non riscrivo da solo, il messaggio potrebbe essere partito.
  if (compito.stato === "inviato") {
    await attendiProssimo();
  } else if (compito.stato === "invio") {
    await incerto();
  } else if (compito.stato === "scritto") {
    mostra("Avevo già scritto il messaggio in questa chat. Controlla se è partito.", [...finali(), ["Riscrivi", () => prepara()]]);
  } else {
    await prepara();
  }
})();
