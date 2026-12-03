// Vis kursliste ved oppstart
lastKursliste();

// Faget i den aktive fanen (null utenfor et fag) – styrer om nynorsk vises.
// Et fag kjennes igjen på adresse + nummer («opphav|nummer»): beta er en kopi av
// live, så samme fagnummer finnes begge steder (se background.js).
let aktivNøkkel = null;
const opphavAv = (u) => { try { return new URL(u).origin; } catch (e) { return ''; } };
const fagNøkkel = (k) => opphavAv(k.url) + '|' + k.kursId;
// Miljøet malsiden ligger i: 'test', 'beta' eller '' (live). Vises som merke foran
// fagnavnet, siden test, beta og live kan ha samme fag med samme navn.
const miljø = (u) => {
  let vert = '';
  try { vert = new URL(u).hostname; } catch (e) { /* ugyldig adresse */ }
  return vert.match(/\.(test|beta)\.instructure\.com$/)?.[1] || '';
};

// Viser lista med en gang fra lagringen, og på nytt når bakgrunnsdelen har
// avgjort nynorsk-valget for fag lagret før 2.4 (leser malsiden via Canvas-fanen).
async function lastKursliste() {
  const data = await chrome.storage.local.get('kurs');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const id = tab?.url?.match(/\/courses\/(\d+)/)?.[1];
  aktivNøkkel = id ? opphavAv(tab.url) + '|' + id : null;
  visKursliste(data.kurs || []);
  const r = await chrome.runtime.sendMessage({ action: 'nn-status' }).catch(() => null);
  if (r?.kurs) visKursliste(r.kurs);
}

// ─── NYNORSK PER FAG (2.4) ───────────────────────────────────────────────────
// nn: true = på, false = av, mangler = fag fra før 2.4 som ikke er avgjort ennå
// (vises som på, slik utvidelsen virket før). Nynorsk-knappen, personvernboksen
// og Nynorsk-seksjonen vises når faget i den aktive fanen har nynorsk på – eller,
// utenfor et lagret fag, når minst ett fag har det.
const nnPå = (k) => k.nn !== false;

function visNynorskDelar(kurs) {
  const aktivt = kurs.find(k => fagNøkkel(k) === aktivNøkkel);
  const vis = aktivt ? nnPå(aktivt) : kurs.some(nnPå);
  document.querySelectorAll('.nn-del').forEach(e => { e.style.display = vis ? 'block' : 'none'; });
}

async function byttNynorsk(k) {
  const el = document.getElementById('malside-status');
  if (nnPå(k)) {
    await chrome.runtime.sendMessage({ action: 'nn-sett', nøkkel: fagNøkkel(k), verdi: false });
    el.style.color = '#555';
    el.textContent = `Nynorsk er slått av for «${k.namn}». Nynorsk-kolonnen på malsiden blir stående urørt.`;
  } else {
    const ja = await spør(`Slå på nynorsk for «${k.namn}»?\n\n` +
      'Utvidelsen oversetter malene med Microsoft 365 Copilot (skolekontoen din). Bare malteksten sendes, aldri elevnavn.\n\n' +
      'Malsiden åpnes. Mangler den Nynorsk-kolonnen, trykker du «Legg til Nynorsk-kolonnen og oversett» øverst på siden.',
      'Slå på og åpne malsiden');
    if (!ja) return;
    await chrome.runtime.sendMessage({ action: 'nn-sett', nøkkel: fagNøkkel(k), verdi: true });
    chrome.tabs.create({ url: k.url });
  }
  const data = await chrome.storage.local.get('kurs');
  visKursliste(data.kurs || []);
}

function visKursliste(kurs) {
  const liste = document.getElementById('kursliste');
  liste.innerHTML = '';
  visNynorskDelar(kurs);

  if (kurs.length === 0) {
    liste.innerHTML = '<div class="ingen-kurs">Ingen fag lagret ennå.</div>';
    return;
  }

  // Hvert kurs vises med navn og hele URL-en under. URL-en er en lenke
  // (åpner malsiden i ny fane), kan merkes med musa og har egen kopier-knapp.
  // Bygges med DOM i stedet for innerHTML, så URL-en aldri tolkes som HTML.
  kurs.forEach((k, idx) => {
    const rad = document.createElement('div');
    rad.className = 'kurs-rad';

    const tekst = document.createElement('div');
    tekst.className = 'kurs-tekst';
    const namn = document.createElement('div');
    namn.className = 'kurs-namn';
    namn.textContent = '📄 ' + k.namn;
    const m = miljø(k.url);
    if (m) {
      const b = document.createElement('span');
      b.className = 'kurs-miljo kurs-miljo-' + m;
      b.textContent = m.toUpperCase();
      namn.prepend(b);
    }
    const lenke = document.createElement('a');
    lenke.className = 'kurs-url';
    lenke.href = k.url;
    lenke.target = '_blank';
    lenke.textContent = k.url;
    // Brikke: «🈁 Nynorsk» med bryteren rett ved siden av. Bryteren settes tilbake
    // med en gang; lista tegnes på nytt med riktig stilling når valget er lagret
    // (å slå på krever bekreftelse – Avbryt skal ikke etterlate bryteren på).
    const nn = document.createElement('label');
    nn.className = 'kurs-nn' + (nnPå(k) ? ' pa' : '');
    nn.title = nnPå(k) ? 'Nynorsk er på for dette faget' : 'Nynorsk er av for dette faget';
    const nnTekst = document.createElement('span');
    nnTekst.textContent = '🈁 Nynorsk';
    const nnBoks = document.createElement('input');
    nnBoks.type = 'checkbox';
    nnBoks.setAttribute('role', 'switch');
    nnBoks.checked = nnPå(k);
    nnBoks.setAttribute('aria-label', `Nynorsk for ${k.namn}`);
    const spor = document.createElement('span');
    spor.className = 'bryter';
    nnBoks.addEventListener('change', () => { nnBoks.checked = nnPå(k); byttNynorsk(k); });
    nn.append(nnTekst, nnBoks, spor);
    tekst.append(namn, lenke, nn);

    const kopier = document.createElement('button');
    kopier.className = 'kurs-kopier';
    kopier.title = 'Kopier URL';
    kopier.textContent = '📋';
    kopier.addEventListener('click', () => kopierUrl(k.url, kopier));

    // Malsiden er arbeidsstedet for nynorsken: åpne den i ny fane
    const opne = document.createElement('button');
    opne.className = 'kurs-kopier';
    opne.title = 'Åpne malsiden';
    opne.textContent = '↗';
    opne.addEventListener('click', () => chrome.tabs.create({ url: k.url }));

    const slett = document.createElement('button');
    slett.className = 'kurs-slett';
    slett.dataset.idx = idx;
    slett.title = 'Slett';
    slett.textContent = '✕';

    rad.append(tekst, kopier, opne, slett);
    liste.appendChild(rad);
  });

  liste.querySelectorAll('.kurs-slett').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = parseInt(btn.dataset.idx);
      const data = await chrome.storage.local.get('kurs');
      const kurs = data.kurs || [];
      kurs.splice(idx, 1);
      await chrome.storage.local.set({ kurs });
      visKursliste(kurs);
    });
  });
}

// Kopier URL til utklippstavla; gir kort bekreftelse på knappen
async function kopierUrl(url, knapp) {
  try {
    await navigator.clipboard.writeText(url);
  } catch (e) {
    // Reserve: merk teksten i et skjult felt og kopier
    const felt = document.createElement('textarea');
    felt.value = url;
    document.body.appendChild(felt);
    felt.select();
    document.execCommand('copy');
    felt.remove();
  }
  const før = knapp.textContent;
  knapp.textContent = '✓';
  setTimeout(() => { knapp.textContent = før; }, 1200);
}

// ─── BEKREFTELSE I POPUPEN ───────────────────────────────────────────────────
// Erstatter confirm(): nettleserens egen dialog vises ikke alltid i en utvidelses-
// popup (sett i Chrome 26.10.2026 – malsiden ble laget uten spørsmål). Boksen står
// under «Lagrede fag» og venter på «Ja» eller «Avbryt».
// valg (2.12.2026): avkrysninger i boksen – [{ id, tekst, hint, på, avHvis }].
// avHvis = id til et annet valg som, når det er krysset av, gjør dette valget
// utilgjengelig. Med valg svarer spør() med { id: true/false, … } eller false.
function spør(tekst, jaTekst, valg = []) {
  const boks = document.getElementById('bekreft');
  const ja = document.getElementById('bekreft-ja');
  const nei = document.getElementById('bekreft-nei');
  document.getElementById('bekreft-tekst').textContent = tekst;
  const valgBoks = document.getElementById('bekreft-valg');
  valgBoks.textContent = '';
  const bokser = {};
  for (const v of valg) {
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!v.på;
    bokser[v.id] = cb;
    const tekstEl = document.createElement('span');
    tekstEl.textContent = v.tekst;
    if (v.hint) {
      const h = document.createElement('span');
      h.className = 'hint';
      h.textContent = v.hint;
      tekstEl.appendChild(h);
    }
    lab.append(cb, tekstEl);
    valgBoks.appendChild(lab);
  }
  const oppdaterAv = () => valg.filter(v => v.avHvis && bokser[v.avHvis]).forEach((v) => {
    const av = bokser[v.avHvis].checked;
    bokser[v.id].disabled = av;
    if (av) bokser[v.id].checked = false;
    bokser[v.id].parentElement.classList.toggle('av', av);
  });
  Object.values(bokser).forEach(cb => cb.addEventListener('change', oppdaterAv));
  oppdaterAv();
  ja.textContent = jaTekst;
  boks.style.display = 'block';
  boks.scrollIntoView({ block: 'nearest' });
  nei.focus();
  return new Promise((svar) => {
    const ferdig = (v) => { boks.style.display = 'none'; ja.onclick = nei.onclick = null; svar(v); };
    ja.onclick = () => ferdig(valg.length
      ? Object.fromEntries(Object.entries(bokser).map(([id, cb]) => [id, cb.checked]))
      : true);
    nei.onclick = () => ferdig(false);
  });
}

// ─── LAG MALSIDE FRÅ MODULANE ────────────────────────────────────────────────
// Faget i den aktive fanen. Ny malside, eller påfyll av innleveringer som
// mangler i en eksisterende malside. Viser først hva som vil skje.
document.getElementById('lag-malside').addEventListener('click', async () => {
  const el = document.getElementById('malside-status');
  el.style.color = '#555';
  el.innerHTML = '<span class="spinner"></span>Leser modulene…';
  const r = await chrome.runtime.sendMessage({ action: 'malside-plan' });
  if (!r?.plan) { el.style.color = 'red'; el.textContent = '⚠ ' + (r?.feil || 'Ukjent feil'); return; }
  const p = r.plan;
  let spørsmål;
  const valg = [];
  // Selvrettende quizer (2.12.2026): av som standard, huskes per fag
  const quizValg = (på, n) => ({
    id: 'medQuiz', tekst: 'Ta med selvrettende quizer', på,
    hint: n ? `${n} quizer har bare flervalg o.l. og trenger sjelden tilbakemelding. Quizer med åpne spørsmål får alltid rad.`
      : 'Quizer med åpne spørsmål får alltid rad.'
  });
  if (p.ny) {
    spørsmål = `Lage ny malside «${p.tittel}» med ${p.antal - p.sr} innleveringer fra modulene` +
      (p.sr ? ` (+ ${p.sr} selvrettende quizer hvis du krysser av)?` : '?') +
      '\n\nSiden blir upublisert (bare lærere ser den) og legges til i utvidelsen.';
    valg.push({ id: 'nn', tekst: 'Nynorsk-kolonne', på: false,
      hint: 'For trinn som får tilbakemelding på nynorsk. Kan slås på senere med bryteren ved faget.' });
    if (p.sr) valg.push(quizValg(false, p.sr));
  } else if (p.endringar === undefined || p.tal?.høgder === undefined) {
    // Svar fra en eldre bakgrunnsdel (Chrome har ikke lastet utvidelsen helt på nytt)
    el.style.color = 'red';
    el.textContent = '⚠ Utvidelsen er ikke lastet helt på nytt – klikk ↻ på utvidelsen i chrome://extensions og prøv igjen.';
    return;
  } else {
    const t = p.tal;
    const linjer = [
      t.nye && `· ${t.nye} nye innleveringer legges til på riktig plass`,
      t.nyeSr && `· ${t.nyeSr} selvrettende quizer har ingen rad – legges til bare hvis du krysser av under`,
      t.omdøypt && `· ${t.omdøypt} oppgaver har fått nytt navn – tittelen oppdateres`,
      t.kopla && `· ${t.kopla} rader kobles til oppgaven sin (lenke)`,
      t.borte && `· ${t.borte} oppgaver er ikke i leksjonsmodulene (de 15 første modulene) – raden merkes ⚠ (slettes ikke)`,
      t.tilbake && `· ${t.tilbake} oppgaver er tilbake i modulene – ⚠-merket fjernes`,
      t.høgder && `· Fast høyde fjernes i ${t.høgder} rader – radene blir like høye som innholdet`,
      t.justert && `· Innholdet justeres øverst til venstre i ${t.justert} rader`
    ].filter(Boolean);
    if (!linjer.length && !t.tommeSr && !t.tommeUtanfor && !t.ustokka) {
      el.style.color = 'green';
      el.textContent = `✓ Malsiden for «${p.namn}» er i takt med modulene (${p.antal} innleveringer).`;
      return;
    }
    spørsmål = `Oppdatere malsiden for «${p.namn}» fra modulene?\n\n` +
      (linjer.length ? linjer.join('\n') : '· Ingen nye innleveringer') +
      '\n\nBokmål og nynorsk røres ikke.';
    if (t.nyeSr || p.medQuiz || t.tommeSr) valg.push(quizValg(p.medQuiz, 0));
    if (t.tommeSr) valg.push({ id: 'ryddQuiz', tekst: `Fjern ${t.tommeSr} tomme rader for selvrettende quizer`, på: false,
      hint: 'Bare rader uten tekst i noen kolonne. Kan angres i sidens versjonshistorikk i Canvas.', avHvis: 'medQuiz' });
    // 3.12.2026: rader utenfor de 15 leksjonsmodulene og rekkefølge
    if (t.tommeUtanfor) valg.push({ id: 'ryddUtanfor', tekst: `Fjern ${t.tommeUtanfor} tomme rader som ikke hører til leksjonsmodulene`, på: false,
      hint: 'Oppgaver i moduler etter de 15 første (f.eks. testmoduler) eller som er slettet. Rader med tekst røres aldri.' });
    if (t.ustokka) valg.push({ id: 'sorter', tekst: 'Sorter radene i samme rekkefølge som modulene', på: false,
      hint: `${t.ustokka} rader står i feil rekkefølge. Rader du har laget selv, følger raden over seg. Ingen tekst endres.` });
  }
  el.textContent = '';
  const svar = await spør(spørsmål, p.ny ? 'Lag siden' : 'Oppdater', valg);
  if (!svar) { el.textContent = 'Avbrutt – ingenting er endret.'; return; }
  el.innerHTML = '<span class="spinner"></span>' + (p.ny ? 'Lager malsiden…' : 'Oppdaterer malsiden…');
  const res = await chrome.runtime.sendMessage({ action: 'malside-lag', valg: svar === true ? {} : svar });
  if (!res?.ok) { el.style.color = 'red'; el.textContent = '⚠ ' + (res?.feil || 'Ukjent feil'); return; }
  el.style.color = 'green';
  if (res.ny) el.textContent = `✓ Malsiden er laget med ${res.antal} innleveringer og åpnet i fanen.`;
  else if (!res.endringar) el.textContent = '✓ Ingenting å endre – malsiden er uendret.';
  else {
    const t = res.tal || {};
    el.textContent = '✓ Malsiden er oppdatert fra modulene' +
      (t.fjerna ? ` – ${t.fjerna} tomme quiz-rader fjernet` : '') +
      (t.fjernaUtanfor ? ` – ${t.fjernaUtanfor} tomme rader utenfor leksjonsmodulene fjernet` : '') + '.';
  }
  lastKursliste();
});

// Legg til ny URL
document.getElementById('lagre').addEventListener('click', async () => {
  const urlInput = document.getElementById('url');
  const status = document.getElementById('legg-til-status');
  const url = urlInput.value.trim();

  if (!url) {
    status.style.color = 'orange';
    status.textContent = '⚠ Lim inn en URL først.';
    return;
  }

  const match = url.match(/\/courses\/(\d+)\//);
  if (!match) {
    status.style.color = 'orange';
    status.textContent = '⚠ URL-en ser ikke ut som en Canvas-side.';
    return;
  }

  const kursId = match[1];

  // Sjekk duplikat
  const eksisterande = await chrome.storage.local.get('kurs');
  const kursliste = eksisterande.kurs || [];
  if (kursliste.some(k => fagNøkkel(k) === opphavAv(url) + '|' + kursId)) {
    status.style.color = 'orange';
    status.textContent = '⚠ Dette faget er allerede lagret.';
    return;
  }

  status.innerHTML = '<span class="spinner"></span>Henter fagnavn…';
  status.style.color = '#555';

  const result = await chrome.runtime.sendMessage({ action: 'hent-kursnamn', kursId });

  if (!result?.namn) {
    status.style.color = 'red';
    status.textContent = '⚠ ' + (result?.feil || 'Kunne ikke hente fagnavn.');
    return;
  }

  kursliste.push({ kursId, url, namn: result.namn, nn: false });  // nynorsk av som standard (2.4)
  await chrome.storage.local.set({ kurs: kursliste });

  urlInput.value = '';
  status.style.color = 'green';
  status.textContent = `✓ «${result.namn}» lagret!`;
  visKursliste(kursliste);
});

// Set inn mal
document.getElementById('btn').addEventListener('click', async () => {
  const statusEl = document.getElementById('status');
  statusEl.innerHTML = '<span class="spinner"></span>Henter mal…';
  statusEl.style.color = '#555';
  const result = await chrome.runtime.sendMessage({ action: 'sett-inn-mal' });
  statusEl.style.color = result?.ok ? 'green' : 'red';
  statusEl.textContent = result?.ok ? '✓ Mal sett inn!' : ('⚠ ' + (result?.feil || 'Ukjent feil'));
});

// Set inn mal omsett til nynorsk via Copilot
document.getElementById('btn-nynorsk').addEventListener('click', async () => {
  const statusEl = document.getElementById('status');
  statusEl.innerHTML = '<span class="spinner"></span>Henter nynorsk mal…';
  statusEl.style.color = '#555';
  const result = await chrome.runtime.sendMessage({ action: 'sett-inn-mal-nynorsk' });
  statusEl.style.color = result?.ok ? 'green' : 'red';
  statusEl.textContent = result?.ok ? '✓ Nynorsk-mal sett inn!' : ('⚠ ' + (result?.feil || 'Ukjent feil'));
  if (result?.reserve) visReserve();
});

// ─── RESERVE: FULLFØR FOR HÅND ───────────────────────────────────────────────
// Vises når automatikken mot Copilot feilet (ikke innlogget, endret side,
// @fornavn endret). Teksten til Copilot ligger i chrome.storage.session.

async function visReserve() {
  const { ventande } = await chrome.storage.session.get('ventande');
  const boks = document.getElementById('reserve');
  if (!ventande) { boks.style.display = 'none'; return; }
  boks.style.display = 'block';
  document.getElementById('reserve-grunn').textContent =
    `Oppgave: «${ventande.tittel}». Grunn: ${ventande.grunn || 'ukjent'}`;
}
visReserve();

document.getElementById('reserve-kopier').addEventListener('click', async () => {
  const { ventande } = await chrome.storage.session.get('ventande');
  if (!ventande) return;
  await kopierUrl(ventande.prompt, document.getElementById('reserve-kopier'));
  document.getElementById('reserve-status').textContent = '✓ Kopiert – lim inn i Copilot (⌘V) og trykk Send.';
});

document.getElementById('reserve-set-inn').addEventListener('click', async () => {
  const statusEl = document.getElementById('reserve-status');
  statusEl.style.color = '#b3261e';  // feil vises tydelig i rødt
  const tekst = document.getElementById('reserve-svar').value;
  if (!tekst.trim()) { statusEl.textContent = '⚠ Lim inn svaret fra Copilot først.'; return; }
  // Svaret («[1] …»-linjene) bygges inn i original-malen med samme merke-metode
  // som automatikken, så bilder, film og formatering blir med.
  const { ventande } = await chrome.storage.session.get('ventande');
  if (!ventande) { statusEl.textContent = '⚠ Ingen oversettelse venter.'; return; }
  const bygd = delOgBygg(ventande.mal, tekst);
  if (bygd.avvik) {
    statusEl.textContent = '⚠ Svaret passer ikke til malen: ' + bygd.avvik.slice(0, 2).join('; ') +
      '. Kopier hele svaret fra Copilot, med [1], [2] … og merkene.';
    return;
  }
  statusEl.style.color = '#555';
  statusEl.innerHTML = '<span class="spinner"></span>Setter inn…';
  const result = await chrome.runtime.sendMessage({ action: 'sett-inn-manuell', html: bygd.html });
  if (result?.ok) {
    statusEl.textContent = '';
    document.getElementById('reserve-svar').value = '';
    document.getElementById('status').style.color = 'green';
    document.getElementById('status').textContent = '✓ Nynorsk-mal sett inn!';
    visReserve();
  } else {
    statusEl.style.color = '#b3261e';
    statusEl.textContent = '⚠ ' + (result?.feil || 'Ukjent feil');
  }
});

document.getElementById('reserve-avbryt').addEventListener('click', async () => {
  await chrome.storage.session.remove('ventande');
  visReserve();
});
