const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.errore || `Errore ${r.status}`);
  return j;
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n || 0).toLocaleString("it-IT");
let STATI = {}, pagina = 1;

// --- tab
function apriTab(nome) {
  $$("nav button").forEach(b => b.classList.toggle("active", b.dataset.tab === nome));
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + nome));
  if (nome === "contatti") caricaStudi();
  if (nome === "impostazioni") caricaConfig();
  if (nome === "messaggi" || nome === "risposte") caricaMessaggi();
}
$$("nav button").forEach(b => b.onclick = () => apriTab(b.dataset.tab));
document.addEventListener("click", e => { const g = e.target.closest("[data-goto]"); if (g) { e.preventDefault(); apriTab(g.dataset.goto); } });

// --- stato periodico
async function aggiorna() {
  try {
    const s = await api("/api/stato");
    STATI = s.riepilogo.stati;
    // dopo un aggiornamento la pagina si ricarica, ma non mentre stai scrivendo
    versioneAperta ??= s.versione;
    if (versioneAperta !== s.versione && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return location.reload();
    const a = s.aggiornamenti;
    $("#versione").textContent = `Axas Tattoo Finder ${s.versione} · aggiornamenti automatici ${a.attivi ? "attivi" : "spenti"}${a.messaggio ? ", " + a.messaggio : ""}`;
    $("#avviso-chiave").classList.toggle("hidden", s.chiave_impostata);
    const r = s.riepilogo, ps = r.per_stato;
    $("#kpis").innerHTML = [
      ["Studi trovati", r.totale], ["Con Instagram", ps.trovato_ig || 0], ["Solo telefono", ps.trovato_tel || 0],
      ["Da completare", ps.da_cercare || 0], ["Da verificare", ps.da_verificare || 0],
    ].map(([l, v]) => `<div class="kpi"><b>${fmt(v)}</b><span>${l}</span></div>`).join("");
    const pct = r.piano_totale ? Math.round(r.piano_fatte / r.piano_totale * 1000) / 10 : 0;
    $("#piano-box").innerHTML = `<div><b>Piano Italia:</b> ${fmt(r.piano_fatte)} di ${fmt(r.piano_totale)} ricerche (${pct}%)</div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="muted small">Ricerche fatte in totale: ${fmt(r.ricerche_fatte)} · oggi ${fmt(r.uso_ricerche.oggi)} chiamate a Google (gratuite)</div>`;
    $("#citta-top").innerHTML = r.citta_top.map(c => `<span class="chip">${esc(c.citta)} · ${c.n}</span>`).join("") || '<span class="muted small">Ancora nessuno studio.</span>';
    const uso = (nome, u, l) => `<div><b>${nome}</b>: oggi ${u.oggi} di ${l.giorno}, questo mese ${u.mese} di ${l.mese}</div>
      <div class="progress"><i style="width:${Math.min(100, u.mese / Math.max(1, l.mese) * 100)}%"></i></div>`;
    $("#uso-box").innerHTML = uso("Gruppi da 20 studi", r.uso_gruppi, r.limiti_gruppi) + uso("Schede singole", r.uso_dettagli, r.limiti);
    $("#cerca-ig-n").textContent = r.senza_ig === 1 ? "1 studio da cercare" : `${fmt(r.senza_ig)} studi da cercare`;
    $("#cerca-ig").disabled = !ESTENSIONE || !r.senza_ig;
    disegnaJob(s.job);
    if (!$("#f-stato").options[1]) $("#f-stato").innerHTML += Object.entries(STATI).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  } catch (e) { $("#kpis").innerHTML = `<span class="banner">App non raggiungibile: riapri Tattoo Finder.</span>`; }
}
let ultimoAttivo = false, versioneAperta;
function disegnaJob(j) {
  const pct = j.totale ? Math.round(j.fatti / j.totale * 100) : 0;
  const nome = j.tipo === "ricerca" ? "Ricerca su Maps" : j.tipo === "contatti" ? "Ricerca contatti" : "Nessuna operazione";
  const html = `<div class="stato">${nome} ${j.attivo ? "in corso…" : j.tipo ? "terminata" : ""}</div>
    ${j.tipo ? `<div class="progress"><i style="width:${pct}%"></i></div><div class="small muted">${j.fatti} di ${j.totale}</div>` : ""}
    ${j.log.length ? `<div class="log">${esc(j.log.join("\n"))}</div>` : ""}`;
  $$(".job").forEach(el => { el.innerHTML = html; const lg = $(".log", el); if (lg) lg.scrollTop = lg.scrollHeight; });
  $$("#avvia-ricerca, #avvia-contatti").forEach(b => b.disabled = j.attivo);
  if (ultimoAttivo && !j.attivo && $("#tab-contatti").classList.contains("active")) caricaStudi();
  ultimoAttivo = j.attivo;
}
const ESTENSIONE = document.documentElement.dataset.axasEstensione; // versione dell'estensione Chrome, se c'è
setInterval(aggiorna, 2000); aggiorna();

// --- step 1
$$("input[name=modalita]").forEach(r => r.onchange = () => $("#citta").disabled = r.value !== "citta" || !r.checked);
$("#avvia-ricerca").onclick = async () => {
  const modalita = $("input[name=modalita]:checked").value;
  try { await api("/api/ricerca/avvia", { method: "POST", body: JSON.stringify({ modalita, citta: $("#citta").value, n: +$("#n-ricerche").value, poi_contatti: $("#poi-contatti").checked }) }); aggiorna(); }
  catch (e) { alertBox(e.message); }
};
$$(".stop-btn").forEach(b => b.onclick = () => api("/api/job/ferma", { method: "POST", body: "{}" }));

// --- step 2
$("#avvia-contatti").onclick = async () => {
  try { await api("/api/contatti/avvia", { method: "POST", body: JSON.stringify({ n: +$("#n-contatti").value }) }); aggiorna(); }
  catch (e) { alertBox(e.message); }
};
$("#cerca-ig").onclick = async () => {
  try {
    const r = await estensione({ tipo: "cerca_avvia", citta: $("#f-citta").value });
    if (r.fine) alertBox(r.fine);
  } catch (e) { alertBox(e.message); }
};
if (!ESTENSIONE) $("#cerca-ig-aiuto").textContent = "Serve l'estensione: vedi la scheda Messaggi.";
async function caricaCitta() {
  const c = await api("/api/citta");
  $("#f-citta").innerHTML = '<option value="">Tutte le città</option>' + c.map(x => `<option>${esc(x)}</option>`).join("");
  $("#lista-citta").innerHTML = c.map(x => `<option value="${esc(x)}">`).join("");
}
async function caricaStudi() {
  const p = new URLSearchParams({ stato: $("#f-stato").value, citta: $("#f-citta").value, q: $("#f-q").value, pagina });
  const d = await api("/api/studi?" + p);
  const opts = Object.entries(STATI).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("#tabella tbody").innerHTML = d.righe.map(r => `<tr data-id="${esc(r.place_id)}">
    <td>${esc(r.citta)}</td>
    <td>${esc(r.nome) || '<span class="muted">—</span>'}</td>
    <td>${r.instagram ? `<a href="${esc(r.instagram)}" target="_blank" rel="noopener">${esc(r.instagram.replace(/^https:\/\/www\.instagram\.com\//, "@").replace(/\/$/, ""))}</a>`
      : `<input class="ig-input" placeholder="@profilo o link">`}</td>
    <td>${r.telefono ? `<a href="tel:${esc(r.telefono.replace(/\s/g, ""))}">${esc(r.telefono)}</a> <span class="muted small">${esc(r.fonte_telefono || "")}</span>` : `<input class="tel-input" placeholder="aggiungi">`}</td>
    <td>${r.sito ? `<a href="${esc(r.sito)}" target="_blank" rel="noopener">${esc(host(r.sito))}</a>` : '<span class="muted">—</span>'}</td>
    <td><a href="${esc(r.link_maps)}" target="_blank" rel="noopener">Apri</a></td>
    <td><select class="stato-sel">${opts}</select></td>
    <td><input class="note-input" value="${esc(r.note)}" placeholder="…"></td></tr>`).join("")
    || `<tr><td colspan="8" class="muted">Nessuno studio con questi filtri.</td></tr>`;
  d.righe.forEach(r => { const tr = $(`tr[data-id="${CSS.escape(r.place_id)}"]`); if (tr) $(".stato-sel", tr).value = r.stato; });
  const pagine = Math.max(1, Math.ceil(d.totale / 50));
  $("#pag").textContent = `Pagina ${d.pagina} di ${pagine} · ${fmt(d.totale)} studi`;
  $("#prev").disabled = d.pagina <= 1; $("#next").disabled = d.pagina >= pagine;
}
const salvaStudio = (id, dati) => api("/api/studi/" + encodeURIComponent(id), { method: "POST", body: JSON.stringify(dati) });
$("#tabella").addEventListener("change", async e => {
  const tr = e.target.closest("tr"); if (!tr) return;
  const id = tr.dataset.id;
  if (e.target.classList.contains("stato-sel")) await salvaStudio(id, { stato: e.target.value });
  if (e.target.classList.contains("note-input")) await salvaStudio(id, { note: e.target.value });
  if (e.target.classList.contains("tel-input") && e.target.value.trim()) { await salvaStudio(id, { telefono: e.target.value.trim(), stato: "trovato_tel" }); caricaStudi(); }
  if (e.target.classList.contains("ig-input") && e.target.value.trim()) { await salvaStudio(id, { instagram: e.target.value }); caricaStudi(); }
});
["#f-stato", "#f-citta"].forEach(s => $(s).onchange = () => { pagina = 1; caricaStudi(); });
let t; $("#f-q").oninput = () => { clearTimeout(t); t = setTimeout(() => { pagina = 1; caricaStudi(); }, 300); };
$("#prev").onclick = () => { pagina--; caricaStudi(); }; $("#next").onclick = () => { pagina++; caricaStudi(); };

// --- impostazioni
async function caricaConfig() {
  const c = await api("/api/config");
  $("#chiave-attuale").textContent = c.chiave_mascherata || "nessuna";
  $("#c-ggiorno").value = c.gruppi_max_giorno; $("#c-gmese").value = c.gruppi_max_mese;
  $("#c-giorno").value = c.dettagli_max_giorno; $("#c-mese").value = c.dettagli_max_mese;
  $("#c-pagine").value = c.pagine_per_ricerca; $("#c-kw").value = c.parole_chiave.join("\n");
  $("#c-telmaps").checked = !!c.telefono_da_maps;
  $("#poi-contatti").checked = c.contatti_dopo_ricerca !== false;
  $("#c-dm").value = c.dm_max_giorno; $("#c-richiamo").value = c.richiamo_dopo_giorni; $("#c-firma").value = c.firma || "";
  const profili = c.profili_chrome.includes(c.chrome_profilo) || !c.chrome_profilo ? c.profili_chrome : [c.chrome_profilo, ...c.profili_chrome];
  $("#c-profilo").innerHTML = '<option value="">Browser predefinito</option>' + profili.map(p => `<option>${esc(p)}</option>`).join("");
  $("#c-profilo").value = c.chrome_profilo;
  $("#c-pausa").value = c.pausa_invio_secondi; mostraInvio(c.invio_automatico);
  $("#cartella-estensione").textContent = c.cartella_estensione;
  if (document.activeElement !== $("#c-contesto")) $("#c-contesto").value = c.contesto_ai || "";
  aiPresenti = c.ai_presenti; $("#c-ai").value = c.ai; guidaAi();
  $("#c-msg").value = (c.messaggi || []).join("\n---\n"); $("#c-msg-r").value = c.messaggio_richiamo || "";
}
let aiPresenti = [];
function guidaAi() {
  const ai = $("#c-ai").value, passi = {
    claude: ["Claude Code", "Apri PowerShell, incolla <code>irm https://claude.ai/install.ps1 | iex</code> e premi Invio", "Scrivi <code>claude</code>, premi Invio e accedi con il tuo account (serve un piano a pagamento)"],
    chatgpt: ["Codex", "Installa <b>Node.js</b> da nodejs.org, apri PowerShell, incolla <code>npm install -g @openai/codex</code> e premi Invio", "Scrivi <code>codex</code>, premi Invio e scegli <b>Sign in with ChatGPT</b>"],
  }[ai];
  $("#prova-ai").disabled = !ai;
  $("#c-ai-guida").innerHTML = !passi ? "" : aiPresenti.includes(ai) ? `${passi[0]} è installato su questo PC: premi Prova per vedere se è collegato.`
    : `${passi[0]} non è ancora su questo PC. Una volta sola:<ol><li>${passi[1]}</li><li>${passi[2]}</li><li>Torna qui e premi Prova</li></ol>`;
}
$("#c-ai").onchange = async () => {
  $("#esito-ai").textContent = ""; guidaAi();
  try { await api("/api/config", { method: "POST", body: JSON.stringify({ ai: $("#c-ai").value }) }); await api("/api/risposte/smista", { method: "POST", body: "{}" }); }
  catch (e) { alertBox(e.message); }
};
$("#prova-ai").onclick = async () => {
  $("#prova-ai").disabled = true; $("#esito-ai").textContent = "Provo, può volerci mezzo minuto…";
  try { const r = await api("/api/ai/prova", { method: "POST", body: JSON.stringify({ ai: $("#c-ai").value }) }); $("#esito-ai").textContent = (r.ok ? "✅ " : "❌ ") + r.messaggio; }
  catch (e) { $("#esito-ai").textContent = "❌ " + e.message; }
  $("#prova-ai").disabled = false;
};
$("#salva-contesto").onclick = async () => {
  try { await api("/api/config", { method: "POST", body: JSON.stringify({ contesto_ai: $("#c-contesto").value }) }); $("#esito-contesto").textContent = "✅ Salvato. Vale per i prossimi consigli: per quelli già pronti premi Rifai."; }
  catch (e) { $("#esito-contesto").textContent = "❌ " + e.message; }
};
$("#salva-chiave").onclick = async () => {
  const k = $("#chiave").value.trim(); if (!k) return;
  await api("/api/config", { method: "POST", body: JSON.stringify({ google_api_key: k }) });
  $("#chiave").value = ""; await caricaConfig(); $("#test-chiave").click(); aggiorna();
};
$("#test-chiave").onclick = async () => {
  $("#esito-chiave").textContent = "Provo la chiave…";
  const r = await api("/api/config/test", { method: "POST", body: JSON.stringify({ google_api_key: $("#chiave").value }) });
  $("#esito-chiave").textContent = (r.ok ? "✅ " : "❌ ") + r.messaggio;
};
$("#salva-config").onclick = async () => {
  await api("/api/config", { method: "POST", body: JSON.stringify({
    gruppi_max_giorno: $("#c-ggiorno").value, gruppi_max_mese: $("#c-gmese").value,
    dettagli_max_giorno: $("#c-giorno").value, dettagli_max_mese: $("#c-mese").value,
    pagine_per_ricerca: $("#c-pagine").value, parole_chiave: $("#c-kw").value.split("\n"),
    telefono_da_maps: $("#c-telmaps").checked }) });
  $("#esito-config").textContent = "✅ Salvato."; caricaConfig(); aggiorna();
};
$("#file-import").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const r = await fetch("/api/importa", { method: "POST", headers: { "Content-Type": "text/csv" }, body: await f.text() }).then(x => x.json());
    $("#esito-import").textContent = r.errore ? "❌ " + r.errore : `✅ Importati ${r.importati} studi nuovi.`;
    caricaCitta(); aggiorna();
  } catch (err) { $("#esito-import").textContent = "❌ " + err.message; }
};
function alertBox(msg) { const b = $("#messaggio"); b.textContent = msg; b.classList.remove("hidden"); setTimeout(() => b.classList.add("hidden"), 6000); }
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
caricaCitta(); caricaConfig();

// --- step 3: messaggi
async function caricaMessaggi() {
  const d = await api("/api/messaggi");
  const sel = $("#m-citta"), cur = sel.value;
  sel.innerHTML = '<option value="">Nessuna città in particolare</option>' + d.citta.map(c => `<option>${esc(c)}</option>`).join("");
  sel.value = cur;
  const pieno = d.inviati_oggi >= d.max_giorno;
  const primi = d.coda.filter(r => r.tipo === "primo"), richiami = d.coda.filter(r => r.tipo === "richiamo");
  $("#m-kpi").innerHTML = `<div><span class="big">${d.inviati_oggi}</span> / ${d.max_giorno} messaggi inviati oggi</div>
    <div class="progress"><i style="width:${Math.min(100, d.inviati_oggi / Math.max(1, d.max_giorno) * 100)}%"></i></div>
    <div class="muted small">${primi.length} in lista · ${fmt(d.disponibili)} studi con Instagram ancora da contattare</div>
    ${pieno ? '<div class="banner" style="margin-top:8px">Limite di oggi raggiunto: riprendi domani.</div>' : ""}`;
  $("#m-esiti").innerHTML = Object.entries(d.nomi_esiti).map(([k, v]) => `<span class="chip">${v}: ${d.esiti[k] || 0}</span>`).join("");
  const studio = r => `<b>${esc(r.nome || "@" + r.handle)}</b> <span class="muted small">${esc(r.citta || "")}</span><br>
        <a href="${esc(r.link_profilo)}" target="_blank" rel="noopener">@${esc(r.handle)}</a> · <a href="${esc(r.link_maps)}" target="_blank" rel="noopener">Maps</a>`;
  const aperti = new Set($$("#m-coda details[open]").map(x => x.closest(".riga").dataset.id)); // l'elenco si ridisegna durante il giro
  $("#m-coda").innerHTML = primi.map(r => `<div class="riga" data-id="${esc(r.place_id)}">
      <div>${studio(r)}</div>
      <details ${aperti.has(r.place_id) ? "open" : ""}><summary>Leggi il messaggio</summary><p>${esc(r.messaggio)}</p></details>
      <button class="ghost m-scarta" aria-label="Scarta ${esc(r.nome || r.handle)}">Scarta</button></div>`).join("")
    || '<p class="muted">Lista vuota: si riempie da sola quando avvii il giro.</p>';
  $("#m-richiami-box").classList.toggle("hidden", !richiami.length && !d.richiami_fermi);
  $("#m-richiami-fermi").textContent = d.richiami_fermi ? `${d.richiami_fermi === 1 ? "1 richiamo aspetta" : `${d.richiami_fermi} richiami aspettano`} il controllo delle risposte di oggi: premi "Controlla solo le risposte".` : "";
  disegnaRisposte(d, studio);
  $("#m-richiami").innerHTML = richiami.map(r => `<div class="msg-card" data-id="${esc(r.place_id)}" data-handle="${esc(r.handle)}" data-nome="${esc(r.nome || "")}" data-citta="${esc(r.citta || "")}">
      <div>${studio(r)}</div>
      <textarea class="m-testo" aria-label="Messaggio di richiamo">${esc(r.messaggio)}</textarea>
      <div class="btns">
        <button class="primary m-avanti" ${pieno ? "disabled" : ""}>Apri chat e scrivi</button>
        <button class="ghost m-inviato" ${pieno ? "disabled" : ""}>Inviato ✓</button>
        <button class="ghost m-salta">Niente richiamo</button>
      </div></div>`).join("");
  $("#m-attesa").innerHTML = d.attesa.map(r => `<tr data-id="${esc(r.place_id)}">
      <td><a href="${esc(r.link_profilo)}" target="_blank" rel="noopener">${esc(r.nome || "@" + r.handle)}</a></td>
      <td>${esc(r.citta || "")}</td><td>${esc(r.data_invio || "")}</td><td>${esc(r.data_richiamo || "—")}</td>
      <td><select class="m-esito"><option value="">In attesa</option>${Object.entries(d.nomi_esiti).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></td></tr>`).join("")
    || '<tr><td colspan="5" class="muted">Nessun messaggio in attesa.</td></tr>';
}
function disegnaRisposte(d, studio) {
  clearTimeout(disegnaRisposte.t);
  const viva = r => ["interessato", "risposto"].includes(r.esito) && !["cliente", "perso"].includes(r.trattativa);
  const vive = d.risposte.filter(viva), altre = d.risposte.filter(r => !viva(r));
  const attendono = vive.filter(r => (r.trattativa || "da_rispondere") === "da_rispondere").length;
  $("#m-da-rispondere").innerHTML = attendono ? `<a href="#" data-goto="risposte">${attendono === 1 ? "1 studio aspetta" : `${attendono} studi aspettano`} una tua risposta</a>` : "";
  $("#m-ai").textContent = d.ai.attiva ? "L'AI sta leggendo le risposte e preparando i consigli…" : d.ai.errore ? `L'AI non è riuscita: ${d.ai.errore}` : "";
  if (!controlloAttivo && !$("#controllo-stato").textContent && d.ultimo_controllo) $("#controllo-stato").textContent = `Ultimo controllo: ${d.ultimo_controllo.replace("T", " alle ")}`;
  // non si ridisegna mentre la persona corregge un testo o aspetta un consiglio chiesto da lei
  if ($("#m-risposte").contains(document.activeElement) && document.activeElement.matches("textarea,input") || consigliInCorso) {
    disegnaRisposte.t = setTimeout(caricaMessaggi, 3000);
    return;
  }
  if (d.ai.attiva) disegnaRisposte.t = setTimeout(caricaMessaggi, 3000);

  const opzioni = (voci, scelta) => Object.entries(voci).map(([k, v]) => `<option value="${k}" ${k === scelta ? "selected" : ""}>${v}</option>`).join("");
  const gruppi = { ...d.nomi_esiti, risposto: "Da valutare", "": "Risposta automatica" };
  const testa = r => `<div>${studio(r)}<br><span class="muted small">${esc(r.data_risposta || "")}${r.smistata === "ai" ? " · smistata dall'AI" : ""}</span></div>`;
  const testo = r => r.risposta ? esc(r.risposta) : '<span class="muted">Segnata a mano: il testo è nella chat.</span>';
  const scelte = r => `<select class="r-gruppo" aria-label="Gruppo">${opzioni(gruppi, r.esito || "")}</select>
        ${["interessato", "risposto"].includes(r.esito) ? `<select class="r-trattativa" aria-label="A che punto siete">${opzioni(d.trattative, r.trattativa || "da_rispondere")}</select>` : ""}`;
  const chat = r => `<a class="button ghost" href="${esc(r.link_chat)}" target="_blank" rel="noopener">Apri chat</a>`;
  const vuoto = !d.ai.scelta ? "Scrivi qui la risposta, oppure scegli Claude o ChatGPT in Impostazioni per avere un consiglio."
    : d.ai.attiva ? "Il consiglio sta arrivando…" : "Scrivi qui la risposta o premi Consiglia.";
  const aperta = r => `<div class="riga risposta consiglio" data-id="${esc(r.place_id)}" data-handle="${esc(r.handle)}" data-nome="${esc(r.nome || "")}" data-citta="${esc(r.citta || "")}">
      ${testa(r)}
      <div class="scambio">
        <p><b class="small muted">Ha scritto</b><br>${testo(r)}</p>
        ${r.risposta_nostra ? `<p><b class="small muted">Gli hai risposto</b><br>${esc(r.risposta_nostra)}</p>` : ""}
        <textarea class="r-testo" rows="5" aria-label="Risposta per ${esc(r.nome || r.handle)}" placeholder="${vuoto}">${esc(r.consiglio || "")}</textarea>
        ${d.ai.scelta ? `<div class="rifai"><input class="r-indicazione" aria-label="Indicazione per l'AI" placeholder="Indicazione facoltativa, es. ha chiesto il prezzo: proponi una chiamata">
          <button class="ghost r-consiglia">${r.consiglio ? "Rifai" : "Consiglia"}</button></div>` : ""}
        <span class="r-stato small" role="status"></span>
      </div>
      <div class="btns">
        <button class="primary r-scrivi">Apri chat e scrivi</button>
        <button class="ghost r-inviata">Inviata ✓</button>
        ${chat(r)}${scelte(r)}
      </div></div>`;
  const chiusa = r => `<div class="riga risposta" data-id="${esc(r.place_id)}">${testa(r)}<p>${testo(r)}</p><div class="btns">${chat(r)}${scelte(r)}</div></div>`;
  const blocco = (titolo, righe) => righe.length ? `<h3>${titolo} (${righe.length})</h3>${righe.map(aperta).join("")}` : "";
  const nuove = vive.filter(r => r.trattativa !== "in_trattativa");
  $("#m-risposte").innerHTML = blocco("Interessati", nuove.filter(r => r.esito === "interessato")) + blocco("Da valutare", nuove.filter(r => r.esito === "risposto"))
    + blocco("In trattativa", vive.filter(r => r.trattativa === "in_trattativa")) || '<p class="muted">Nessuna risposta da gestire.</p>';
  $("#m-archivio-box").classList.toggle("hidden", !altre.length);
  $("#m-archivio-n").textContent = altre.length;
  $("#m-archivio").innerHTML = altre.map(chiusa).join("");
}
let consigliInCorso = 0, salvataggio = Promise.resolve(); // salvataggio del testo corretto: va finito prima di usarlo
const cambiaRisposta = async e => {
  const id = e.target.closest(".riga")?.dataset.id;
  if (e.target.classList.contains("r-indicazione")) return;
  try {
    if (e.target.classList.contains("r-testo")) return void await (salvataggio = azione(id, "consiglio", e.target.value));
    if (e.target.classList.contains("r-gruppo")) await azione(id, e.target.value || "annulla_esito");
    else if (e.target.classList.contains("r-trattativa")) await azione(id, "trattativa", e.target.value);
  } catch (err) { alertBox(err.message); }
  caricaMessaggi();
};
$("#m-risposte").addEventListener("change", cambiaRisposta);
$("#m-archivio").addEventListener("change", cambiaRisposta);
async function chiediConsiglio(riga) {
  const testo = $(".r-testo", riga), stato = $(".r-stato", riga), comandi = $$("button, textarea, input", riga);
  consigliInCorso++;
  comandi.forEach(x => x.disabled = true);
  stato.textContent = "Preparo il consiglio, può volerci mezzo minuto…";
  try {
    await salvataggio.catch(() => {});
    const r = await api("/api/risposte/consiglio", { method: "POST", body: JSON.stringify({ place_id: riga.dataset.id, indicazione: $(".r-indicazione", riga).value }) });
    testo.value = r.consiglio; $(".r-indicazione", riga).value = ""; $(".r-consiglia", riga).textContent = "Rifai"; stato.textContent = "";
  } catch (err) { stato.textContent = "❌ " + err.message; }
  comandi.forEach(x => x.disabled = false);
  consigliInCorso--;
}
$("#m-risposte").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.classList.contains("r-indicazione")) chiediConsiglio(e.target.closest(".riga"));
});
$("#m-risposte").addEventListener("click", async e => {
  const riga = e.target.closest(".riga"); if (!riga || !e.target.matches("button")) return;
  const { id, handle, nome, citta } = riga.dataset, messaggio = $(".r-testo", riga).value.trim();
  if (e.target.classList.contains("r-consiglia")) return chiediConsiglio(riga);
  try {
    if (e.target.classList.contains("r-scrivi")) {
      if (!messaggio) return alertBox("Il messaggio è vuoto: scrivilo o chiedi un consiglio.");
      if (ESTENSIONE) {
        await estensione({ tipo: "apri", contatto: { place_id: id, handle, nome, citta, messaggio } });
        e.target.textContent = "✓ Chat aperta";
      } else {
        await navigator.clipboard.writeText(messaggio);
        window.open("https://ig.me/m/" + encodeURIComponent(handle), "_blank", "noopener");
        e.target.textContent = "✓ Copiato: premi Ctrl+V";
      }
    }
    if (e.target.classList.contains("r-inviata")) { await salvataggio.catch(() => {}); await azione(id, "risposta_inviata", messaggio); caricaMessaggi(); }
  } catch (err) { alertBox(err.message); }
});
const azione = (id, a, messaggio) => api("/api/messaggi/" + encodeURIComponent(id), { method: "POST", body: JSON.stringify({ azione: a, messaggio }) });
$("#prepara-coda").onclick = async () => {
  const r = await api("/api/messaggi/prepara", { method: "POST", body: JSON.stringify({ citta: $("#m-citta").value }) });
  $("#esito-coda").textContent = r.messaggio || `✅ Aggiunti ${r.aggiunti} studi alla lista.`;
  caricaMessaggi();
};
$("#m-coda").addEventListener("click", async e => {
  if (!e.target.classList.contains("m-scarta")) return;
  try { await azione(e.target.closest(".riga").dataset.id, "scarta"); } catch (err) { alertBox(err.message); }
  caricaMessaggi();
});
$("#m-richiami").addEventListener("click", async e => {
  const card = e.target.closest(".msg-card"); if (!card) return;
  const { id, handle, nome, citta } = card.dataset, messaggio = $(".m-testo", card).value;
  try {
    if (e.target.classList.contains("m-avanti")) {
      if (ESTENSIONE) {
        await estensione({ tipo: "apri", contatto: { place_id: id, handle, nome, citta, tipo: "richiamo", messaggio } });
        e.target.textContent = "✓ Chat aperta";
      } else {
        await navigator.clipboard.writeText(messaggio);
        window.open("https://ig.me/m/" + encodeURIComponent(handle), "_blank", "noopener");
        e.target.textContent = "✓ Copiato: premi Ctrl+V nella chat";
      }
    }
    if (e.target.classList.contains("m-inviato")) { await azione(id, "richiamo_inviato", messaggio); caricaMessaggi(); }
    if (e.target.classList.contains("m-salta")) { await azione(id, "salta_richiamo"); caricaMessaggi(); }
  } catch (err) { alertBox(err.message); caricaMessaggi(); }
});
$("#m-attesa").addEventListener("change", async e => {
  if (!e.target.classList.contains("m-esito")) return;
  const id = e.target.closest("tr").dataset.id;
  await azione(id, e.target.value || "annulla_esito"); caricaMessaggi();
});
$("#salva-msg").onclick = async () => {
  await api("/api/config", { method: "POST", body: JSON.stringify({
    dm_max_giorno: $("#c-dm").value, richiamo_dopo_giorni: $("#c-richiamo").value, firma: $("#c-firma").value, chrome_profilo: $("#c-profilo").value, pausa_invio_secondi: $("#c-pausa").value,
    messaggi: $("#c-msg").value.split(/\n-{3,}\n/), messaggio_richiamo: $("#c-msg-r").value }) });
  $("#esito-msg").textContent = "✅ Messaggi salvati."; caricaConfig();
};

// --- invio automatico: l'interruttore vale subito, anche a giro in corso
function mostraInvio(acceso) {
  $("#c-auto").checked = acceso;
  $("#c-auto-stato").textContent = acceso ? "acceso" : "spento";
  $("#giro-modo").textContent = acceso ? "Invio automatico acceso" : "Invio a mano";
  $("#giro-modo").classList.toggle("attivo", acceso);
  $("#giro-spiega").innerHTML = acceso
    ? "L'estensione lo invia da sola, aspetta la pausa e nella stessa scheda apre la chat successiva. Puoi fermarla in ogni momento."
    : "Tu lo rileggi, premi <b>Invio</b> e nel riquadro in alto scegli <b>Inviato ✓, prossimo</b>: nella stessa scheda si apre la chat successiva.";
}
$("#c-auto").onchange = async e => {
  const acceso = e.target.checked;
  try { await api("/api/config", { method: "POST", body: JSON.stringify({ invio_automatico: acceso }) }); mostraInvio(acceso); }
  catch (err) { mostraInvio(!acceso); alertBox(err.message); }
};

// --- estensione Chrome: apre la chat, scrive il messaggio nel box e, se acceso, lo invia
const inAttesa = new Map();
let giroAttivo = false;
function estensione(richiesta) {
  return new Promise((ok, no) => {
    const id = crypto.randomUUID();
    const scaduta = setTimeout(() => { inAttesa.delete(id); no(new Error("L'estensione non risponde: ricarica la pagina (F5).")); }, 10000);
    inAttesa.set(id, r => { clearTimeout(scaduta); r.errore ? no(new Error(r.errore)) : ok(r); });
    window.postMessage({ canale: "axas-app", id, richiesta }, location.origin);
  });
}
let controlloAttivo = false;
function disegnaControllo(c) {
  if (!c) return;
  controlloAttivo = c.attivo;
  $("#controllo-btn").textContent = c.attivo ? "Ferma controllo" : "Controlla solo le risposte";
  $("#controllo-stato").textContent = c.messaggio || "";
}
$("#controllo-btn").onclick = async () => {
  try {
    const r = await estensione({ tipo: controlloAttivo ? "controllo_ferma" : "controllo_avvia" });
    if (r.fine) alertBox(r.fine);
  } catch (e) { alertBox(e.message); }
};
$("#controllo-btn").disabled = !ESTENSIONE;
function disegnaGiro(g) {
  giroAttivo = !!g?.attivo;
  $("#giro-btn").textContent = giroAttivo ? "⏹ Ferma giro" : "▶ Avvia giro";
  $("#giro-btn").classList.toggle("primary", !giroAttivo);
  $("#giro-stato").textContent = g ? `${g.messaggio} Scritti: ${g.scritti} · inviati: ${g.inviati} · saltati: ${g.saltati || 0}`.trim() : "";
}
window.addEventListener("message", e => {
  if (e.source !== window || e.data?.canale !== "axas-estensione") return;
  if (e.data.evento === "aggiornato") { disegnaGiro(e.data.giro); disegnaControllo(e.data.controllo); if (e.data.codaCambiata) { caricaMessaggi(); if ($("#tab-contatti").classList.contains("active") && !$("#tabella").contains(document.activeElement)) caricaStudi(); } return; }
  inAttesa.get(e.data.id)?.(e.data.risposta);
  inAttesa.delete(e.data.id);
});
$("#giro-btn").onclick = async () => {
  try {
    const r = await estensione(giroAttivo ? { tipo: "giro_ferma" } : { tipo: "giro_avvia", citta: $("#m-citta").value });
    if (r.fine) alertBox(r.fine);
  } catch (e) { alertBox(e.message); }
};
$("#copia-cartella").onclick = async e => {
  await navigator.clipboard.writeText($("#cartella-estensione").textContent);
  e.target.textContent = "✓ Percorso copiato";
};
$("#installa-estensione").classList.toggle("hidden", !!ESTENSIONE);
$("#giro-btn").disabled = !ESTENSIONE;
if (["1.0.0", "1.1.0"].includes(ESTENSIONE)) { // le versioni che non si aggiornano da sole
  $("#messaggio").textContent = "Ultimo aggiornamento a mano dell'estensione: in chrome://extensions premi ⟳ su Axas Tattoo Finder, poi ricarica questa pagina (F5).";
  $("#messaggio").classList.remove("hidden");
}
if (ESTENSIONE) estensione({ tipo: "stato" }).then(r => { disegnaGiro(r.giro); disegnaControllo(r.controllo); }).catch(e => alertBox(e.message));
// l'estensione coglie l'occasione per controllare se i suoi file sono cambiati
if (ESTENSIONE) setInterval(() => estensione({ tipo: "stato" }).catch(() => {}), 30000);
