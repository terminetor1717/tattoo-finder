// Coordina l'app locale (127.0.0.1:8767) e le schede Instagram.
// Per ogni scheda tiene un "compito": a chi scrivere, cosa e se il giro può inviare da solo.
const APP = "http://127.0.0.1:8767";
const HANDLE_RE = /^[A-Za-z0-9_.]{2,30}$/;

// --- stato (sopravvive alla sospensione del service worker, si azzera chiudendo Chrome)
const leggi = async () => ({ compiti: {}, giro: null, controllo: null, ...(await chrome.storage.session.get(["compiti", "giro", "controllo"])) });
const salva = s => chrome.storage.session.set(s);

async function server(percorso, dati) {
  let r;
  try {
    r = await fetch(APP + percorso, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dati) });
  } catch {
    throw new Error("Tattoo Finder non risponde: controlla che l'app sia aperta.");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.errore || `Errore ${r.status}`);
  return j;
}

async function avvisaApp(codaCambiata = true) {
  const { giro, controllo } = await leggi();
  for (const t of await chrome.tabs.query({ url: APP + "/*" })) {
    chrome.tabs.sendMessage(t.id, { tipo: "aggiornato", giro: statoGiro(giro), controllo: statoControllo(controllo), codaCambiata }).catch(() => {});
  }
}
const statoGiro = g => g ? { attivo: g.attivo, scritti: g.scritti, inviati: g.inviati, saltati: g.saltati, messaggio: g.messaggio } : null;
const statoControllo = c => c ? { attivo: c.attivo, messaggio: c.messaggio } : null;

// --- apertura chat
async function apriChat(contatto, { tabId = null, giro = false, auto = false, pausa = 90 } = {}) {
  if (!HANDLE_RE.test(contatto.handle || "")) throw new Error("Profilo Instagram non valido.");
  if (!(contatto.messaggio || "").trim()) throw new Error("Il messaggio è vuoto.");
  const compito = {
    place_id: contatto.place_id, handle: contatto.handle, nome: contatto.nome || "", citta: contatto.citta || "",
    tipo: contatto.tipo === "richiamo" ? "richiamo" : "primo", messaggio: contatto.messaggio, giro, auto, pausa, stato: "da_scrivere",
  };
  // il compito va salvato prima di caricare la pagina, altrimenti la scheda potrebbe chiederlo troppo presto
  const esiste = tabId !== null && await chrome.tabs.get(tabId).catch(() => null);
  const tab = esiste || await chrome.tabs.create({ url: "about:blank", active: true });
  const s = await leggi();
  s.compiti[tab.id] = compito;
  await salva({ compiti: s.compiti });
  await chrome.tabs.update(tab.id, { url: "https://ig.me/m/" + contatto.handle, active: true });
  return tab.id;
}

// --- ricerca a mano dei profili mancanti: una scheda sola, il profilo lo sceglie sempre la persona
async function prossimaRicerca(tabId, citta, esclusi) {
  const r = await server("/api/cerca-ig/prossimo", { citta, esclusi });
  const s = await leggi();
  if (!r.studio) {
    delete s.compiti[tabId];
    await salva({ compiti: s.compiti });
    return { fine: r.fine };
  }
  const tab = (tabId !== null && await chrome.tabs.get(tabId).catch(() => null)) || await chrome.tabs.create({ url: "about:blank", active: true });
  s.compiti[tab.id] = { tipo: "cerca", place_id: r.studio.place_id, nome: r.studio.nome, citta, zona: r.studio.citta, restano: r.restano, esclusi, stato: "cerca" };
  await salva({ compiti: s.compiti });
  const url = "https://www.instagram.com/explore/search/keyword/?q=" + encodeURIComponent(r.studio.cerca);
  await chrome.tabs.update(tab.id, { url, active: true });
  return { ok: true };
}

// --- controllo delle risposte: prima l'elenco delle chat, poi solo le conversazioni che potrebbero avere novità
// quando = "inizio" o "fine" del giro, oppure "solo"
const MAX_CHAT = 25;
async function avviaControllo(quando, tabId = null) {
  const { contatti } = await server("/api/risposte/da-controllare", {});
  const s = await leggi();
  if (!contatti.length) {
    await salva({ controllo: { attivo: false, messaggio: "Nessuno studio in attesa di risposta." } });
    return false;
  }
  const tab = (tabId !== null && await chrome.tabs.get(tabId).catch(() => null)) || await chrome.tabs.create({ url: "about:blank", active: true });
  s.compiti[tab.id] = { tipo: "controllo", passo: "elenco", quando, ultimi: contatti.filter(c => c.ultimo).map(c => [c.place_id, c.ultimo]), stato: "controllo" };
  const controllo = { attivo: true, quando, tabId: tab.id, contatti, i: 0, risposte: 0, problemi: 0, diFila: 0, messaggio: `Controllo le risposte di ${contatti.length} studi…` };
  if (s.giro?.attivo) Object.assign(s.giro, { tabId: tab.id, messaggio: controllo.messaggio });
  await salva({ compiti: s.compiti, controllo, giro: s.giro });
  await avvisaApp(false);
  await chrome.tabs.update(tab.id, { url: "https://www.instagram.com/direct/inbox/", active: true });
  return true;
}

async function prossimaChat() {
  const s = await leggi();
  const k = s.controllo;
  if (!k?.attivo) return { fine: "Controllo fermato." };
  const c = k.contatti[k.i];
  if (!c) return fineControllo();
  s.compiti[k.tabId] = { tipo: "controllo", passo: "chat", quando: k.quando, ...c, n: k.i + 1, tot: k.contatti.length, stato: "controllo" };
  k.messaggio = `Controllo le risposte: chat ${k.i + 1} di ${k.contatti.length}.`;
  await salva({ compiti: s.compiti, controllo: k });
  await avvisaApp();
  await chrome.tabs.update(k.tabId, { url: "https://ig.me/m/" + c.handle });
  return { ok: true };
}

async function fineControllo(avviso = "") {
  const s = await leggi();
  const k = s.controllo;
  const trovate = k.risposte === 1 ? "1 risposta nuova" : `${k.risposte || "nessuna"} rispost${k.risposte ? "e nuove" : "a nuova"}`;
  const esito = avviso || `Controllo risposte finito: ${trovate}${k.problemi ? `, ${k.problemi} chat non leggibili` : ""}${k.rimandati ? `, ${k.rimandati} chat rimandate al prossimo controllo` : ""}.`;
  delete s.compiti[k.tabId];
  const giroFinito = s.giro?.attivo && k.quando === "fine";
  if (giroFinito) Object.assign(s.giro, { attivo: false, messaggio: `${s.giro.fine} ${esito}` });
  await salva({ compiti: s.compiti, giro: s.giro, controllo: { attivo: false, messaggio: esito } });
  if (k.risposte) await server("/api/risposte/smista", {}).catch(() => {});
  await avvisaApp();
  if (k.quando === "inizio" && s.giro?.attivo) {
    try { return await prossimo(); } catch (e) { await fermaGiro(e.message); throw e; }
  }
  return { fine: giroFinito ? s.giro.messaggio : esito };
}

async function fermaControllo(messaggio) {
  const s = await leggi();
  if (!s.controllo?.attivo) return { ok: true };
  if (s.compiti[s.controllo.tabId]?.tipo === "controllo") delete s.compiti[s.controllo.tabId];
  await salva({ compiti: s.compiti, controllo: { attivo: false, messaggio } });
  if (s.controllo.risposte) await server("/api/risposte/smista", {}).catch(() => {});
  return s.controllo.quando === "solo" ? (await avvisaApp(), { ok: true }) : fermaGiro(messaggio);
}

// --- giro: un contatto alla volta; il successivo si apre quando lo chiede la persona o, con l'invio automatico, dopo la pausa
async function prossimo() {
  const { giro, compiti } = await leggi();
  if (!giro?.attivo) return { fine: "Giro fermato." };
  const r = await server("/api/giro/prossimo", { citta: giro.citta, esclusi: giro.esclusi });
  if (!r.contatto) {
    if (giro.scritti) { // controllo finale, nella stessa scheda
      await salva({ giro: { ...giro, fine: r.fine } });
      if (await avviaControllo("fine", giro.tabId)) return { ok: true };
    }
    delete compiti[giro.tabId];
    await salva({ compiti, giro: { ...giro, attivo: false, messaggio: r.fine } });
    await avvisaApp();
    return { fine: r.fine };
  }
  const tabId = await apriChat(r.contatto, { tabId: giro.tabId, giro: true, auto: r.invio_automatico === true, pausa: r.pausa_secondi });
  await salva({ giro: { ...giro, tabId, messaggio: `Chat aperta: @${r.contatto.handle}` } });
  await avvisaApp();
  return { ok: true };
}

async function fermaGiro(messaggio) {
  const { giro, compiti, controllo } = await leggi();
  if (controllo?.attivo && controllo.quando !== "solo") {
    if (compiti[controllo.tabId]?.tipo === "controllo") delete compiti[controllo.tabId];
    await salva({ compiti, controllo: { attivo: false, messaggio: "Controllo risposte fermato." } });
  }
  if (giro?.attivo) {
    if (compiti[giro.tabId]) compiti[giro.tabId].giro = false;
    await salva({ compiti, giro: { ...giro, attivo: false, messaggio } });
  }
  await avvisaApp();
  return { ok: true };
}

// --- aggiornamento: l'app sostituisce i file nella cartella dell'estensione, qui ci si accorge e si ricarica
async function aggiornati() {
  const { version } = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" }).then(r => r.json()).catch(() => ({}));
  if (!version || version === chrome.runtime.getManifest().version) return;
  const { giro, compiti, controllo } = await leggi();
  if (giro?.attivo || controllo?.attivo || Object.values(compiti).some(c => c.stato === "da_scrivere" || c.stato === "invio")) return;
  const { tentata } = await chrome.storage.local.get("tentata");
  if (tentata?.version === version && Date.now() - tentata.quando < 600000) return; // niente ricariche a ripetizione
  await chrome.storage.local.set({ tentata: { version, quando: Date.now() } });
  setTimeout(() => chrome.runtime.reload(), 300);
}
// Dopo l'installazione o un aggiornamento la pagina dell'app va ricaricata per ricollegarsi.
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: APP + "/*" })) chrome.tabs.reload(t.id).catch(() => {});
});

// --- richieste dalla pagina dell'app
const DALL_APP = {
  stato: async () => { await aggiornati(); const s = await leggi(); return { giro: statoGiro(s.giro), controllo: statoControllo(s.controllo) }; },
  apri: async m => { await apriChat(m.contatto); return { ok: true }; },
  giro_avvia: async m => {
    const { giro, controllo } = await leggi();
    if (giro?.attivo) return { ok: true };
    if (controllo?.attivo) throw new Error("È in corso il controllo delle risposte: aspetta che finisca.");
    await salva({ giro: { attivo: true, citta: m.citta || "", tabId: null, esclusi: [], scritti: 0, inviati: 0, saltati: 0, problemi: 0, messaggio: "" } });
    try { return await avviaControllo("inizio") ? { ok: true } : await prossimo(); } catch (e) { await fermaGiro(e.message); throw e; }
  },
  controllo_avvia: async () => {
    const { giro, controllo } = await leggi();
    if (controllo?.attivo) return { ok: true };
    if (giro?.attivo) throw new Error("C'è un giro in corso: le risposte vengono controllate alla fine.");
    if (await avviaControllo("solo")) return { ok: true };
    await avvisaApp();
    return { fine: "Nessuno studio in attesa di risposta." };
  },
  controllo_ferma: () => fermaControllo("Controllo risposte fermato."),
  giro_ferma: () => fermaGiro("Giro fermato."),
  cerca_avvia: async m => {
    const { compiti } = await leggi();
    const aperta = Object.keys(compiti).find(id => compiti[id].tipo === "cerca");
    return prossimaRicerca(aperta ? +aperta : null, m.citta || "", []);
  },
};

// --- richieste dal riquadro nella scheda Instagram
const DA_INSTAGRAM = {
  compito: async (m, tabId) => ({ compito: (await leggi()).compiti[tabId] || null }),
  scritto: async (m, tabId) => {
    const s = await leggi();
    const c = s.compiti[tabId];
    if (c && c.stato !== "scritto") {
      c.stato = "scritto";
      if (c.giro && s.giro) s.giro.scritti++;
      await salva({ compiti: s.compiti, giro: s.giro });
      await avvisaApp(false);
    }
    return { ok: true };
  },
  // Invio automatico: va autorizzato dall'app subito prima; da qui in poi lo studio risulta già contattato.
  autorizza: async (m, tabId) => {
    const s = await leggi();
    const c = s.compiti[tabId];
    if (!c?.auto || !c.giro || !s.giro?.attivo || c.stato !== "scritto") throw new Error("Il giro non è più attivo.");
    await server("/api/giro/autorizza-invio", { place_id: c.place_id, messaggio: c.messaggio });
    c.stato = "invio";
    await salva({ compiti: s.compiti });
    return { ok: true };
  },
  invio_riuscito: async (m, tabId) => {
    const s = await leggi();
    const c = s.compiti[tabId];
    if (c?.stato !== "invio") throw new Error("Contatto non più attivo in questa scheda.");
    c.stato = "inviato";
    if (s.giro) Object.assign(s.giro, { inviati: s.giro.inviati + 1, problemi: 0 });
    await salva({ compiti: s.compiti, giro: s.giro });
    await avvisaApp();
    return { ok: true };
  },
  invio_fallito: async (m, tabId) => {
    const s = await leggi();
    const c = s.compiti[tabId];
    if (c?.stato !== "invio") throw new Error("Contatto non più attivo in questa scheda.");
    await server("/api/messaggi/" + encodeURIComponent(c.place_id), { azione: "annulla_invio" });
    Object.assign(c, { stato: "scritto", auto: false });
    await salva({ compiti: s.compiti });
    await avvisaApp();
    return { ok: true };
  },
  // Qualcosa richiede una persona: il giro si ferma e la scheda resta aperta.
  problema: async (m, tabId) => {
    const s = await leggi();
    if (s.compiti[tabId]) { s.compiti[tabId].auto = false; await salva({ compiti: s.compiti }); }
    return fermaGiro("Giro fermato: " + m.motivo);
  },
  esito: async (m, tabId) => {
    const s = await leggi();
    const c = s.compiti[tabId];
    if (!c) throw new Error("Contatto non più attivo in questa scheda.");
    if (m.esito === "inviato") {
      await server("/api/messaggi/" + encodeURIComponent(c.place_id),
        { azione: c.tipo === "richiamo" ? "richiamo_inviato" : "inviato", messaggio: c.messaggio });
      if (c.giro && s.giro) s.giro.inviati++;
    } else if (m.esito === "scarta") {
      await server("/api/messaggi/" + encodeURIComponent(c.place_id), { azione: "scarta" });
    } else if (m.esito === "salta_auto") {
      if (s.giro) s.giro.problemi++;
    } else if (!["salta", "gia_inviato"].includes(m.esito)) {
      throw new Error("Azione non valida.");
    }
    if (c.giro && s.giro) {
      s.giro.esclusi.push(c.place_id);
      if (m.esito.startsWith("salta")) s.giro.saltati++;
    }
    delete s.compiti[tabId];
    await salva({ compiti: s.compiti, giro: s.giro });
    await avvisaApp();
    if (c.giro && s.giro?.attivo && s.giro.problemi >= 3) {
      await fermaGiro("Giro fermato: 3 chat di fila non utilizzabili. Controlla Instagram prima di ripartire.");
      return { fine: "Giro fermato: 3 chat di fila non utilizzabili." };
    }
    return c.giro && s.giro?.attivo ? prossimo() : { fine: "Fatto." };
  },
  controllo_elenco: async (m, tabId) => {
    const { controllo: k } = await leggi();
    if (!k?.attivo || k.tabId !== tabId) throw new Error("Il controllo non è più attivo.");
    const fermi = new Set(m.senza_risposta); // l'ultimo messaggio è ancora il nostro: non serve aprire la chat
    await server("/api/risposte/senza", { place_id: [...fermi] });
    const aperti = k.contatti.filter(c => !fermi.has(c.place_id));
    await salva({ controllo: { ...k, contatti: aperti.slice(0, MAX_CHAT), rimandati: Math.max(0, aperti.length - MAX_CHAT) } });
    return prossimaChat();
  },
  // risposta = testo scritto dallo studio, "" = non ha risposto, assente = chat non leggibile
  controllo_chat: async (m, tabId) => {
    const s = await leggi();
    const k = s.controllo;
    if (!k?.attivo || k.tabId !== tabId || k.contatti[k.i]?.place_id !== m.place_id) throw new Error("Il controllo non è più attivo.");
    if (typeof m.risposta === "string") {
      const r = await server("/api/risposte/esito", { place_id: m.place_id, risposta: m.risposta });
      k.risposte += r.nuova ? 1 : 0;
      k.diFila = 0;
    } else {
      k.problemi++;
      k.diFila++;
    }
    k.i++;
    await salva({ controllo: k });
    if (k.diFila >= 3) {
      const motivo = "Controllo risposte fermato: 3 chat di fila non leggibili. Controlla Instagram.";
      await fermaControllo(motivo);
      return { fine: motivo };
    }
    return prossimaChat();
  },
  // handle = profilo scelto, null = non trovato, assente = salta per ora
  cerca_esito: async (m, tabId) => {
    const c = (await leggi()).compiti[tabId];
    if (c?.tipo !== "cerca" || c.place_id !== m.place_id) throw new Error("Ricerca non più attiva in questa scheda.");
    if (m.handle !== undefined) {
      if (m.handle !== null && !HANDLE_RE.test(m.handle)) throw new Error("Profilo Instagram non valido.");
      await server("/api/cerca-ig/esito", { place_id: c.place_id, handle: m.handle });
      await avvisaApp();
    }
    return prossimaRicerca(tabId, c.citta, [...c.esclusi, c.place_id]);
  },
  ferma: async (m, tabId) => {
    const s = await leggi();
    if (s.compiti[tabId]?.tipo === "controllo") return fermaControllo(s.giro?.attivo ? "Giro fermato." : "Controllo risposte fermato.");
    const eraGiro = s.compiti[tabId]?.giro;
    delete s.compiti[tabId];
    await salva({ compiti: s.compiti });
    return eraGiro ? fermaGiro("Giro fermato.") : { ok: true };
  },
};

// --- cronologia browser: ultimi 14 giorni -> app locale -> CRM (dati/supabase.json)
const CRONO_GIORNI = 14;
const CRONO_MAX = 10000;

async function sincronizzaCronologia() {
  const voci = await chrome.history.search({ text: "", startTime: Date.now() - CRONO_GIORNI * 86400000, maxResults: CRONO_MAX });
  // history.search dà una voce per URL, con l'ultima visita: basta per la scheda e per i trigger.
  const visite = voci
    .filter(v => /^https?:\/\//.test(v.url || ""))
    .map(v => ({ url: v.url, titolo: v.title || "", visited_at: v.lastVisitTime }));
  let salvate = 0;
  for (let i = 0; i < visite.length; i += 1000) {
    const pezzo = visite.slice(i, i + 1000);
    let r;
    try {
      r = await fetch(APP + "/api/cronologia", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Axas-Estensione": "1" },
        body: JSON.stringify({ visite: pezzo }),
      });
    } catch {
      throw new Error("Tattoo Finder non risponde: l'app è aperta?");
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.errore || `Errore ${r.status}`);
    salvate += j.salvate || 0;
  }
  return { visite: visite.length, salvate };
}

const cronoAvvia = () => sincronizzaCronologia()
  .then(r => console.info("cronologia sincronizzata", r))
  .catch(e => console.warn("cronologia non sincronizzata:", e.message));

chrome.alarms.create("cronologia", { periodInMinutes: 1 });  // invio frequente; il server scarta i doppioni
chrome.alarms.onAlarm.addListener(a => { if (a.name === "cronologia") cronoAvvia(); });
// controllo degli aggiornamenti anche con la pagina dell'app chiusa
chrome.alarms.create("aggiornamento", { periodInMinutes: 30 });
chrome.alarms.onAlarm.addListener(a => { if (a.name === "aggiornamento") aggiornati(); });
chrome.runtime.onStartup.addListener(cronoAvvia);
chrome.runtime.onInstalled.addListener(cronoAvvia);

chrome.runtime.onMessage.addListener((m, sender, rispondi) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  const tabella = sender.origin === APP ? DALL_APP : sender.origin === "https://www.instagram.com" ? DA_INSTAGRAM : {};
  if (!Object.hasOwn(tabella, m?.tipo)) return;
  tabella[m.tipo](m, sender.tab.id).then(rispondi, e => rispondi({ errore: e.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const s = await leggi();
  if (!s.compiti[tabId] && s.giro?.tabId !== tabId) return;
  if (s.controllo?.attivo && s.controllo.tabId === tabId) return void fermaControllo(`${s.giro?.attivo ? "Giro" : "Controllo risposte"} fermato: hai chiuso la scheda Instagram.`);
  delete s.compiti[tabId];
  await salva({ compiti: s.compiti });
  if (s.giro?.attivo && s.giro.tabId === tabId) await fermaGiro("Giro fermato: hai chiuso la scheda Instagram.");
});
