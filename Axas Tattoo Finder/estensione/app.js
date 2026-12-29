// Ponte tra la pagina dell'app (127.0.0.1:8767) e l'estensione.
document.documentElement.dataset.axasEstensione = chrome.runtime.getManifest().version;

const allaPagina = dati => window.postMessage({ canale: "axas-estensione", ...dati }, location.origin);

window.addEventListener("message", async e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.canale !== "axas-app") return;
  const { id, richiesta } = e.data;
  let risposta;
  try {
    risposta = await chrome.runtime.sendMessage(richiesta) || { errore: "Richiesta non riconosciuta dall'estensione." };
  } catch {
    risposta = { errore: "L'estensione è stata aggiornata: ricarica questa pagina (F5)." };
  }
  allaPagina({ id, risposta });
});

chrome.runtime.onMessage.addListener(m => {
  if (m?.tipo === "aggiornato") allaPagina({ evento: "aggiornato", giro: m.giro, controllo: m.controllo, codaCambiata: m.codaCambiata });
});
