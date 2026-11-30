/* gira. — Local, offline, zero dependencies. */
(() => {
  'use strict';
  const C = window.WheelCore;
  const $ = id => document.getElementById(id);
  const elements = Object.fromEntries(['entries', 'entry-count', 'wheel', 'wheel-stage', 'spin-button', 'spin-label', 'hub-button', 'wheel-status', 'probability', 'validation', 'file-input', 'drop-zone', 'import-button', 'shuffle-button', 'export-button', 'clear-button', 'deduplicate-button', 'remove-winner', 'duration', 'sound-button', 'fullscreen-button', 'history-list', 'history-count', 'clear-history', 'result-dialog', 'result-title', 'result-detail', 'close-result', 'again-button', 'remove-result', 'copy-result', 'confirm-dialog', 'confirm-description', 'cancel-confirm', 'accept-confirm', 'confetti', 'toast', 'pointer'].map(id => [id, $(id)]));
  const demo = 'Sofia\nLuca\nGiulia\nMatteo\nAlice\nDavide\nEmma\nLorenzo';
  const palette = [
    { bg: '#d5f55c', fg: '#252820' }, { bg: '#bec3ed', fg: '#2c2d40' },
    { bg: '#fb916e', fg: '#4c2b21' }, { bg: '#f1f0e5', fg: '#3b3d31' },
    { bg: '#292c26', fg: '#f5f4e8' }, { bg: '#d9e7ae', fg: '#303c1e' },
    { bg: '#e5c4de', fg: '#4a2b42' }, { bg: '#a9ccd1', fg: '#243c40' }
  ];
  const STORAGE = 'gira.studio.v1';
  let entries = [], rotation = 0, spinning = false, history = [], winner = null;
  let sound = true, audioContext, toastTimer, pendingConfirmation, fileRequest = 0;
  let confettiFrame = 0, lastAnnouncement = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function notify(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove('visible'), 3500);
  }
  function persist() {
    try { localStorage.setItem(STORAGE, JSON.stringify({ text: elements.entries.value, history, removeWinner: elements['remove-winner'].checked, duration: elements.duration.value, sound })); }
    catch { /* The app remains usable when persistence is unavailable. */ }
  }
  function restore() {
    elements.entries.value = demo;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE));
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.text === 'string' && saved.text.length <= 1_000_000) elements.entries.value = saved.text;
      if (Array.isArray(saved.history)) history = saved.history.filter(item => item && typeof item.label === 'string' && item.label.length <= C.MAX_LABEL && Number.isFinite(item.at)).slice(0, 50);
      elements['remove-winner'].checked = saved.removeWinner === true;
      if (['4', '7'].includes(saved.duration)) elements.duration.value = saved.duration;
      sound = saved.sound !== false;
    } catch { /* A damaged or blocked saved session uses a fresh list. */ }
  }
  function setSoundUI() {
    const button = elements['sound-button'];
    button.setAttribute('aria-pressed', String(sound));
    button.setAttribute('aria-label', sound ? 'Disattiva suoni' : 'Attiva suoni');
    button.title = sound ? 'Disattiva suoni' : 'Attiva suoni';
    button.querySelector('use').setAttribute('href', sound ? '#i-volume' : '#i-muted');
  }
  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop();
    return chars.join('') + '…';
  }
  function drawWheel() {
    const canvas = elements.wheel, size = 1200, center = size / 2, radius = center - 3;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    const visibleEntries = entries.length && !C.validateEntries(entries) ? entries : ['La tua prossima idea', 'Tutto è possibile', 'Comincia da una lista', 'Fai spazio al caso'];
    const count = visibleEntries.length, step = C.TAU / count;
    for (let i = 0; i < count; i++) {
      const start = -Math.PI / 2 + i * step, end = start + step;
      const color = palette[i % palette.length];
      ctx.beginPath(); ctx.moveTo(center, center); ctx.arc(center, center, radius, start, end); ctx.closePath();
      ctx.fillStyle = entries.length ? color.bg : ['#eff1e8', '#e3e7d8', '#f7f8f3', '#dce4c7'][i % 4]; ctx.fill();
      ctx.strokeStyle = '#ffffff88'; ctx.lineWidth = count > 100 ? .7 : 2; ctx.stroke();
      const labelStride = count > 70 ? Math.ceil(count / 60) : 1;
      if (i % labelStride !== 0) continue;
      const middle = start + step / 2;
      ctx.save(); ctx.translate(center, center); ctx.rotate(middle);
      const fontSize = Math.min(46, Math.max(13, step * radius * .65 * labelStride * .68));
      ctx.font = `500 ${fontSize}px Arial, sans-serif`;
      ctx.fillStyle = entries.length ? color.fg : '#737b62';
      ctx.textBaseline = 'middle';
      if (count === 1) {
        ctx.rotate(Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(fitText(ctx, visibleEntries[i], 620), 0, -320);
      } else {
        const label = fitText(ctx, visibleEntries[i], radius * .62);
        const distance = radius * .65;
        ctx.translate(distance, 0);
        if (Math.cos(middle) < 0) ctx.rotate(Math.PI);
        ctx.textAlign = 'center'; ctx.fillText(label, 0, 0);
      }
      ctx.restore();
    }
    const sheen = ctx.createLinearGradient(0, 0, size, size);
    sheen.addColorStop(0, '#ffffff15'); sheen.addColorStop(.5, '#ffffff00'); sheen.addColorStop(1, '#00000007');
    ctx.fillStyle = sheen; ctx.beginPath(); ctx.arc(center, center, radius, 0, C.TAU); ctx.fill();
    canvas.style.transform = `rotate(${rotation}rad)`;
    canvas.setAttribute('aria-label', entries.length ? `Ruota con ${entries.length} voci. Le voci complete sono nella lista.` : 'Ruota vuota: inserisci almeno due voci nella lista.');
  }
  function renderHistory() {
    const container = elements['history-list']; container.replaceChildren();
    elements['history-count'].textContent = history.length;
    elements['clear-history'].hidden = !history.length;
    if (!history.length) {
      const p = document.createElement('p'); p.className = 'history-empty'; p.textContent = 'Il primo nome potrebbe essere il tuo. Fai un giro.'; container.append(p); return;
    }
    history.forEach((entry, i) => {
      const item = document.createElement('div'); item.className = 'history-chip';
      const number = document.createElement('b'); number.textContent = String(history.length - i).padStart(2, '0');
      const text = document.createElement('span'); text.textContent = entry.label; text.title = entry.label;
      const time = document.createElement('small'); time.textContent = new Date(entry.at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); time.title = new Date(entry.at).toLocaleString('it-IT');
      item.append(number, text, time); container.append(item);
    });
  }
  function refresh({ resetRotation = true, save = true } = {}) {
    entries = C.parseEntries(elements.entries.value);
    const error = C.validateEntries(entries);
    elements['entry-count'].textContent = entries.length;
    elements.validation.hidden = !error; elements.validation.textContent = error;
    elements.entries.setAttribute('aria-invalid', String(Boolean(error)));
    elements['spin-button'].disabled = spinning || entries.length < 2 || Boolean(error);
    elements['hub-button'].disabled = elements['spin-button'].disabled;
    elements['shuffle-button'].disabled = spinning || entries.length < 2 || Boolean(error);
    elements['export-button'].disabled = spinning || !entries.length || Boolean(error);
    elements['clear-button'].disabled = spinning || !elements.entries.value.length;
    const duplicates = entries.length - new Set(entries).size;
    elements['deduplicate-button'].hidden = !duplicates || Boolean(error);
    elements['deduplicate-button'].textContent = `${duplicates} ${duplicates === 1 ? 'riga ripetuta' : 'righe ripetute'}: più righe, più possibilità. Rimuovi doppioni`;
    elements.probability.textContent = entries.length > 1 ? `${entries.length} voci, stesse possibilità.` : entries.length === 1 ? 'Aggiungi almeno un’altra voce.' : 'La prossima sorpresa inizia da qui.';
    if (duplicates) elements.probability.textContent = `${entries.length} sezioni, una per riga.`;
    if (!spinning) elements['wheel-status'].textContent = error ? 'Controlla la tua lista' : entries.length < 2 ? 'In attesa delle possibilità' : 'Tutto può succedere';
    if (resetRotation) rotation = 0;
    drawWheel();
    if (save) persist();
  }
  function confirmAction(description, action) {
    if (spinning) return;
    pendingConfirmation = action;
    elements['confirm-description'].textContent = description;
    elements['confirm-dialog'].showModal();
  }
  function downloadText(text, filename) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importFile(file) {
    if (!file || spinning) return;
    const request = ++fileRequest;
    if (!/\.txt$/i.test(file.name)) { notify('Scegli un file .txt, con una voce per riga.'); return; }
    if (file.size > 1_000_000) { notify('Il file è troppo grande. Usa un .txt fino a 1 MB.'); return; }
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let encoding = 'utf-8';
      if (bytes[0] === 255 && bytes[1] === 254) encoding = 'utf-16le';
      else if (bytes[0] === 254 && bytes[1] === 255) encoding = 'utf-16be';
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      if (spinning || request !== fileRequest) return;
      const parsed = C.parseEntries(text), error = C.validateEntries(parsed);
      if (error) { notify(error); return; }
      if (!parsed.length) { notify('Questo file è vuoto. Aggiungi una voce per riga e riprova.'); return; }
      if (text.includes('\0')) { notify('Il file non sembra un elenco di testo. Salvalo come .txt UTF-8.'); return; }
      const apply = () => {
        elements.entries.value = parsed.join('\n'); winner = null; refresh();
        notify(`${file.name}: ${parsed.length} ${parsed.length === 1 ? 'voce importata' : 'voci importate'}.`);
      };
      if (elements.entries.value.trim() && elements.entries.value !== demo) confirmAction(`La lista attuale verrà sostituita dalle ${parsed.length} voci di “${file.name}”. La cronologia resta disponibile.`, apply);
      else apply();
    } catch { notify('Non riesco a leggere il file. Salvalo come testo UTF-8 e riprova.'); }
    finally { elements['file-input'].value = ''; }
  }
  function initAudio() {
    if (!sound) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audioContext ??= new Audio();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    } catch { /* Sound is optional; the extraction still runs. */ }
  }
  function tone(frequency, length = .035, level = .025, delay = 0, type = 'sine') {
    if (!sound || !audioContext || audioContext.state !== 'running') return;
    try {
      const osc = audioContext.createOscillator(), gain = audioContext.createGain(), start = audioContext.currentTime + delay;
      osc.type = type; osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(level, start + .004); gain.gain.exponentialRampToValueAtTime(.0001, start + length);
      osc.connect(gain); gain.connect(audioContext.destination); osc.start(start); osc.stop(start + length + .01);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    } catch { /* Audio availability never changes the chosen result. */ }
  }
  function setBusy(busy) {
    spinning = busy;
    elements.entries.disabled = busy;
    ['import-button', 'shuffle-button', 'clear-button', 'export-button', 'deduplicate-button', 'remove-winner', 'duration'].forEach(id => elements[id].disabled = busy);
    elements['spin-button'].disabled = busy; elements['hub-button'].disabled = busy;
    elements['wheel-stage'].classList.toggle('spinning', busy);
    document.body.classList.toggle('is-spinning', busy);
    elements['spin-label'].textContent = busy ? 'Il caso si sta muovendo…' : 'Fai girare la ruota';
    elements['spin-button'].setAttribute('aria-busy', String(busy));
  }
  // Smooth acceleration for the first 10%, then a long, theatrical coast.
  function spinEase(t) {
    const acceleration = .10, power = 3;
    const velocity = 1 / (acceleration / 2 + (1 - acceleration) / (power + 1));
    if (t <= acceleration) return velocity * t * t / (2 * acceleration);
    const u = (t - acceleration) / (1 - acceleration);
    return velocity * acceleration / 2 + velocity * (1 - acceleration) * (1 - (1 - u) ** (power + 1)) / (power + 1);
  }
  function spin() {
    if (spinning || elements['result-dialog'].open || elements['confirm-dialog'].open) return;
    if (entries.length < 2 || C.validateEntries(entries)) { notify('Metti almeno due voci nella lista per iniziare.'); return; }
    let index, offset;
    try { index = C.randomIndex(entries.length); offset = .2 + C.randomUnit() * .6; }
    catch (error) { notify(error.message); return; }
    ++fileRequest; // Ignore an import still being read when a spin starts.
    initAudio();
    winner = { label: entries[index], index, count: entries.length, removed: false };
    const startRotation = C.normalize(rotation), target = C.targetRotation(startRotation, index, entries.length, offset, Number(elements.duration.value) === 4 ? 5 : 8);
    rotation = startRotation;
    const duration = reducedMotion.matches ? 250 : Number(elements.duration.value) * 1000;
    const start = performance.now(), step = C.TAU / entries.length;
    let lastSection = Math.floor(startRotation / step), lastTick = 0;
    lastAnnouncement = 0;
    setBusy(true); elements['wheel-status'].textContent = 'Mescoliamo il destino…';
    const frame = now => {
      const progress = Math.min(1, (now - start) / duration);
      elements['spin-button'].style.setProperty('--spin-progress', progress);
      rotation = startRotation + (target - startRotation) * spinEase(progress);
      elements.wheel.style.transform = `rotate(${rotation}rad)`;
      const section = Math.floor(rotation / step);
      if (section !== lastSection && now - lastTick > 45 && !reducedMotion.matches) {
        tone(progress > .8 ? 850 : 620, .027, .018, 0, 'triangle');
        elements.pointer.classList.remove('tick'); void elements.pointer.offsetWidth; elements.pointer.classList.add('tick');
        lastTick = now; lastSection = section;
      }
      if (now - lastAnnouncement > 800) {
        elements['wheel-status'].textContent = progress < .4 ? 'Mescoliamo il destino…' : progress < .8 ? 'La suspense è parte del gioco' : 'Ci siamo quasi…';
        lastAnnouncement = now;
      }
      if (progress < 1) requestAnimationFrame(frame);
      else finishSpin(target);
    };
    requestAnimationFrame(frame);
  }
  function finishSpin(target) {
    rotation = C.normalize(target); elements.wheel.style.transform = `rotate(${rotation}rad)`;
    setBusy(false);
    history.unshift({ label: winner.label, at: Date.now() }); history = history.slice(0, 50);
    if (elements['remove-winner'].checked) removeWinner();
    else refresh({ resetRotation: false });
    renderHistory(); persist();
    elements['wheel-status'].textContent = `È uscito: ${winner.label}`;
    elements['result-title'].textContent = winner.label;
    updateResult(); elements['result-dialog'].showModal();
    tone(523.25, .6, .055); tone(659.25, .6, .045, .12); tone(783.99, .9, .04, .24); tone(1046.5, 1, .035, .36);
    celebrate();
  }
  function updateResult() {
    const remaining = entries.length;
    elements['result-detail'].textContent = winner.removed ? `Voce esclusa dai prossimi giri. ${remaining} ${remaining === 1 ? 'possibilità rimasta' : 'possibilità rimaste'}.` : `Una possibilità su ${winner.count}. Questo giro è tutto suo.`;
    elements['remove-result'].hidden = winner.removed;
    elements['again-button'].disabled = remaining < 2;
    elements['again-button'].lastChild.textContent = remaining < 2 ? 'Aggiungi altre voci alla lista' : 'Ancora un giro';
  }
  function removeWinner() {
    if (!winner || winner.removed) return;
    entries.splice(winner.index, 1); winner.removed = true;
    elements.entries.value = entries.join('\n'); refresh();
  }
  function celebrate() {
    cancelAnimationFrame(confettiFrame);
    const canvas = elements.confetti, ctx = canvas.getContext('2d');
    const width = window.innerWidth, height = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr; canvas.height = height * dpr; ctx.scale(dpr, dpr);
    if (reducedMotion.matches) return;
    canvas.showPopover?.();
    const particles = Array.from({ length: 110 }, (_, i) => ({
      x: width * (i % 2 ? .1 : .9), y: height * .38,
      vx: (i % 2 ? 1 : -1) * (2 + Math.random() * 9), vy: -5 - Math.random() * 12,
      size: 4 + Math.random() * 6, color: palette[i % palette.length].bg, angle: Math.random() * C.TAU,
      angular: (Math.random() - .5) * .2, shape: i % 4
    }));
    const start = performance.now(); let previous = start;
    function frame(now) {
      const dt = Math.min(2, (now - previous) / 16.67); previous = now;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = Math.min(1, (3800 - (now - start)) / 800);
      particles.forEach(p => {
        p.vy += .16 * dt; p.vx *= .994 ** dt; p.x += p.vx * dt; p.y += p.vy * dt; p.angle += p.angular * dt;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle); ctx.fillStyle = p.color;
        if (p.shape === 0) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, C.TAU); ctx.fill(); }
        else ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * .6 * Math.cos(p.angle));
        ctx.restore();
      });
      if (now - start < 3800) confettiFrame = requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, width, height); canvas.hidePopover?.(); }
    }
    confettiFrame = requestAnimationFrame(frame);
  }

  elements.entries.addEventListener('input', () => { winner = null; refresh(); });
  elements['spin-button'].addEventListener('click', spin);
  elements['hub-button'].addEventListener('click', spin);
  elements['import-button'].addEventListener('click', () => elements['file-input'].click());
  elements['file-input'].addEventListener('change', event => importFile(event.target.files[0]));
  elements['export-button'].addEventListener('click', () => downloadText(entries.join('\n') + '\n', 'gira-lista.txt'));
  elements['shuffle-button'].addEventListener('click', () => {
    if (spinning) return;
    try { elements.entries.value = C.shuffled(entries).join('\n'); refresh(); notify('Lista mescolata. La fortuna cambia posto.'); }
    catch { notify('Impossibile mescolare: prova un browser aggiornato.'); }
  });
  elements['clear-button'].addEventListener('click', () => confirmAction('La lista verrà svuotata. Puoi prima salvarla come .txt con il pulsante di download.', () => { elements.entries.value = ''; winner = null; refresh(); elements.entries.focus(); }));
  elements['deduplicate-button'].addEventListener('click', () => { elements.entries.value = [...new Set(entries)].join('\n'); winner = null; refresh(); notify('Doppioni rimossi. Una voce, una possibilità.'); });
  elements['remove-winner'].addEventListener('change', persist); elements.duration.addEventListener('change', persist);
  elements['sound-button'].addEventListener('click', () => { sound = !sound; if (sound) { initAudio(); tone(700, .12, .03); } setSoundUI(); persist(); });
  elements['fullscreen-button'].addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else notify('Lo schermo intero non è disponibile in questo browser.');
    } catch { notify('Lo schermo intero non è disponibile qui. Prova ad aprire la pagina in una scheda del browser.'); }
  });
  document.addEventListener('fullscreenchange', () => { elements['fullscreen-button'].setAttribute('aria-label', document.fullscreenElement ? 'Esci da schermo intero' : 'Schermo intero'); });
  elements['clear-history'].addEventListener('click', () => confirmAction('Tutti i risultati della cronologia verranno cancellati. La lista attuale resta disponibile.', () => { history = []; renderHistory(); persist(); }));
  elements['cancel-confirm'].addEventListener('click', () => elements['confirm-dialog'].close());
  elements['accept-confirm'].addEventListener('click', () => { const action = pendingConfirmation; elements['confirm-dialog'].close(); pendingConfirmation = null; action?.(); });
  elements['confirm-dialog'].addEventListener('close', () => pendingConfirmation = null);
  elements['close-result'].addEventListener('click', () => elements['result-dialog'].close());
  elements['result-dialog'].addEventListener('close', () => { cancelAnimationFrame(confettiFrame); elements.confetti.getContext('2d').clearRect(0, 0, elements.confetti.width, elements.confetti.height); elements.confetti.hidePopover?.(); elements['spin-button'].focus(); });
  elements['again-button'].addEventListener('click', () => { elements['result-dialog'].close(); spin(); });
  elements['remove-result'].addEventListener('click', () => { removeWinner(); updateResult(); });
  elements['copy-result'].addEventListener('click', async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(winner.label);
      else {
        const field = document.createElement('textarea'); field.value = winner.label; field.style.position = 'fixed'; field.style.opacity = '0';
        elements['result-dialog'].append(field); field.select();
        const copied = document.execCommand('copy'); field.remove(); if (!copied) throw new Error('copy');
      }
      elements['copy-result'].textContent = 'Copiato!'; setTimeout(() => elements['copy-result'].textContent = 'Copia risultato', 2000);
    } catch { elements['copy-result'].textContent = 'Seleziona il nome per copiarlo'; }
  });
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || elements['result-dialog'].open || elements['confirm-dialog'].open) return;
    if (event.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
    event.preventDefault(); spin();
  });
  let dragDepth = 0;
  document.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
  const dropZone = elements['drop-zone'];
  dropZone.addEventListener('dragenter', event => { if (!spinning && [...event.dataTransfer.types].includes('Files')) { event.preventDefault(); dragDepth++; dropZone.classList.add('dragging'); } });
  dropZone.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dropZone.classList.remove('dragging'); } });
  dropZone.addEventListener('dragover', event => event.preventDefault());
  dropZone.addEventListener('drop', event => { event.preventDefault(); dragDepth = 0; dropZone.classList.remove('dragging'); importFile(event.dataTransfer.files[0]); });
  window.addEventListener('pagehide', persist);

  const listToggle = $('list-toggle');
  listToggle.addEventListener('click', () => {
    const collapsed = $('workspace').classList.toggle('list-collapsed');
    listToggle.setAttribute('aria-expanded', String(!collapsed));
    $('list-toggle-label').textContent = collapsed ? 'Mostra lista' : 'Nascondi lista';
    $('list-drawer').inert = collapsed;
  });

  restore(); setSoundUI(); refresh({ save: false }); renderHistory();
})();
