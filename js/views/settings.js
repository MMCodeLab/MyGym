// Script classico (non un modulo ES): espone tutto su window.MyGym.views.settings.
(function () {

const { store, icon, escapeHtml, showToast, openModal } = window.MyGym;

// Il guscio comune tiene la data dell'ultimo backup: se per qualche motivo non
// e' stato caricato, la riga mostra semplicemente il testo predefinito.
const shell = window.PwaShell || {
  backupInfo: () => ({ never: true, overdue: false }),
  backupLabel: () => 'Non hai mai esportato un backup',
  markBackupDone: () => {},
};
const backupInfo = () => shell.backupInfo();
const backupLabel = () => shell.backupLabel();

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xykgbzya';
const INSTAGRAM_URL = 'https://www.instagram.com/myproject_pwa?igsi=aTNwM3dpdWw1ZjU%3D&utm_source=qr';
const GITHUB_URL = 'https://github.com/MMCodeLab';

function openContactModal() {
  openModal({
    title: 'Contattaci',
    bodyHtml: `
      <p class="text-secondary" style="margin-top:0">Hai trovato un bug, hai un'idea o vuoi solo salutare? Scrivi un messaggio e ti risponderò appena possibile.</p>
      <form id="contact-form">
        <input type="hidden" name="_subject" value="Nuovo messaggio da MyGym" />
        <div class="field">
          <label for="contact-email-input">La tua email</label>
          <input type="email" class="input" id="contact-email-input" name="email" placeholder="La tua email" required />
        </div>
        <div class="field">
          <label for="contact-message-input">Il tuo messaggio</label>
          <textarea class="textarea" id="contact-message-input" name="message" rows="4" placeholder="Il tuo messaggio" required></textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block" id="contact-submit-btn">Invia</button>
        <p id="contact-status" class="form-error" style="display:none"></p>
      </form>
      <div class="social-row">
        <a href="${INSTAGRAM_URL}" target="_blank" rel="noopener noreferrer" class="btn btn-glass social-btn">${icon('instagram')} Instagram</a>
        <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer" class="btn btn-glass social-btn">${icon('github')} GitHub</a>
      </div>
    `,
    onMount: (body) => {
      const form = body.querySelector('#contact-form');
      const statusEl = body.querySelector('#contact-status');
      const submitBtn = body.querySelector('#contact-submit-btn');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        statusEl.style.display = 'none';
        statusEl.classList.remove('form-success');
        statusEl.classList.add('form-error');

        submitBtn.disabled = true;
        submitBtn.textContent = 'Invio in corso…';

        try {
          const res = await fetch(FORMSPREE_ENDPOINT, {
            method: 'POST',
            headers: { Accept: 'application/json' },
            body: new FormData(form),
          });
          if (res.ok) {
            statusEl.textContent = 'Messaggio inviato, grazie!';
            statusEl.classList.remove('form-error');
            statusEl.classList.add('form-success');
            statusEl.style.display = 'block';
            form.reset();
          } else {
            statusEl.textContent = 'Qualcosa è andato storto. Riprova.';
            statusEl.style.display = 'block';
          }
        } catch (err) {
          statusEl.textContent = 'Errore di rete. Riprova.';
          statusEl.style.display = 'block';
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Invia';
        }
      });
    },
  });
}

const REST_DURATION_PRESETS = [30, 60, 90, 120, 180, 300];

function formatRestPresetLabel(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}:${String(s).padStart(2, '0')}` : `${m} min`;
}

function restNotifStatus() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

const REST_NOTIF_COPY = {
  unsupported: { title: 'Non disponibili', desc: 'Il tuo browser non supporta le notifiche.' },
  denied: { title: 'Bloccate dal browser', desc: 'Hai bloccato le notifiche per questo sito: riattivale dalle impostazioni del browser per usarle anche a schermo spento.' },
  granted: { title: 'Attive', desc: 'Quando il timer di recupero finisce ricevi una notifica con vibrazione, anche se cambi app.' },
  default: { title: 'Da attivare', desc: 'Tocca per attivarle: ti avvisano anche se sei uscito dall\'app mentre il timer è in corso.' },
};

function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function render(container) {
  const { theme, restTimerSeconds, sex, goals } = store.get();
  const activeIndex = theme === 'dark' ? 0 : 1;
  const avatar = store.get().avatar;

  // 1,8 g di proteine per kg e' la quantita' su cui si trova d'accordo quasi
  // tutta la letteratura per chi fa pesi: e' un punto di partenza, non un
  // dogma, quindi si propone e non si impone. Senza un peso registrato non
  // c'e' niente su cui calcolarla e il suggerimento sparisce.
  const peso = store.latestMeasurementValue('peso');
  const proteineSuggerite = peso ? Math.round(peso.value * 1.8) : null;

  container.innerHTML = `
        <div class="profile-card glass">
      <button type="button" class="profile-avatar" id="avatar-btn" aria-label="Cambia foto profilo">
        ${avatar ? `<img src="${avatar}" alt="" />` : `<span id="avatar-letter">?</span>`}
        <i class="profile-avatar-edit">${icon('fotocamera')}</i>
      </button>
      <div class="profile-info">
        <div class="profile-name" id="profile-name">Account</div>
        <div class="profile-email" id="profile-email"></div>
      </div>
      <input type="file" id="avatar-input" accept="image/*" hidden />
    </div>

    <div class="settings-section">
      <h3>Aspetto</h3>
      <div class="settings-row glass">
        <div class="settings-row-text">
          <div class="settings-row-title">Tema</div>
          <div class="settings-row-desc">Scuro di default, oppure passa al tema chiaro.</div>
        </div>
      </div>
      <div class="segmented" id="theme-segmented" data-active="${activeIndex}">
        <span class="segmented-thumb"></span>
        <span class="segmented-opt ${theme === 'dark' ? 'active' : ''}" data-theme-opt="dark">${icon('moon')} Scuro</span>
        <span class="segmented-opt ${theme === 'light' ? 'active' : ''}" data-theme-opt="light">${icon('sun')} Chiaro</span>
      </div>
    </div>

    <div class="settings-section">
      <h3>Corpo</h3>
      <div class="settings-row glass">
        <div class="settings-row-text">
          <div class="settings-row-title">Sesso</div>
          <div class="settings-row-desc">Sceglie la figura della mappa dei muscoli in "Progressi" e i traguardi delle medaglie, che per uomo e donna sono diversi.</div>
        </div>
      </div>
      <div class="chip-row" id="sex-chips">
        ${[['maschio', 'Maschio'], ['femmina', 'Femmina']].map(([key, label]) => `
          <span class="chip ${sex === key ? 'selected' : ''}" data-sex="${key}" ${sex === key ? 'style="background:var(--accent-gradient);border-color:transparent"' : ''}>${label}</span>
        `).join('')}
      </div>
    </div>

    <div class="settings-section">
      <h3>Obiettivi giornalieri</h3>
      <div class="settings-row glass">
        <div class="settings-row-text">
          <div class="settings-row-title">Calorie e proteine</div>
          <div class="settings-row-desc">Il diario del Cibo mostra quanto manca per arrivarci. Lascia il campo vuoto per non avere un obiettivo.</div>
        </div>
      </div>
      <div class="goal-fields">
        <div class="field">
          <label for="goal-kcal">Calorie al giorno (kcal)</label>
          <input type="text" inputmode="numeric" class="input" id="goal-kcal" value="${goals.kcal ?? ''}" placeholder="es. 2200" />
        </div>
        <div class="field">
          <label for="goal-protein">Proteine al giorno (g)</label>
          <input type="text" inputmode="numeric" class="input" id="goal-protein" value="${goals.protein ?? ''}" placeholder="es. 130" />
        </div>
      </div>
      ${proteineSuggerite ? `
        <p class="settings-section-hint goal-hint">
          Con i tuoi ${Number(peso.value).toLocaleString('it-IT', { maximumFractionDigits: 1 })} kg sono circa <strong>${proteineSuggerite} g</strong> di proteine al giorno (1,8 g per kg di peso).
          <button class="chip" id="goal-protein-hint">Usa questo valore</button>
        </p>` : ''}
    </div>

    <div class="settings-section">
      <h3>Timer di recupero</h3>
      <div class="settings-row glass">
        <div class="settings-row-text">
          <div class="settings-row-title">Durata predefinita</div>
          <div class="settings-row-desc">Usata dal pulsante col cronometro nella barra dell'allenamento.</div>
        </div>
      </div>
      <div class="chip-row" id="rest-duration-chips">
        ${REST_DURATION_PRESETS.map((s) => `
          <span class="chip ${s === restTimerSeconds ? 'selected' : ''}" data-rest-seconds="${s}" ${s === restTimerSeconds ? 'style="background:var(--accent-gradient);border-color:transparent"' : ''}>${formatRestPresetLabel(s)}</span>
        `).join('')}
      </div>
      <div class="settings-row glass notif-row notif-${restNotifStatus()}" id="rest-notif-row" ${restNotifStatus() === 'default' ? 'style="cursor:pointer"' : ''}>        <div class="settings-row-text">
          <div class="settings-row-title">Notifiche a fine recupero — <span class="notif-status">${REST_NOTIF_COPY[restNotifStatus()].title}</span></div>          <div class="settings-row-desc">${REST_NOTIF_COPY[restNotifStatus()].desc}</div>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <h3>Dati</h3>
      <div class="settings-row glass" id="export-row" style="cursor:pointer">
        <div class="settings-row-text">
          <div class="settings-row-title">Esporta backup</div>
          <div class="settings-row-desc">Scarica un file JSON con giorni ed esercizi.</div>
          <div class="settings-row-desc"${backupInfo().overdue ? ' style="color:var(--warning);font-weight:600"' : ''}>${escapeHtml(backupLabel())}</div>
        </div>
      </div>
      <div class="settings-row glass" id="import-row" style="cursor:pointer">
        <div class="settings-row-text">
          <div class="settings-row-title">Importa backup</div>
          <div class="settings-row-desc">Ripristina i dati da un file JSON esportato in precedenza.</div>
        </div>
      </div>
      <input type="file" id="import-file" accept="application/json" style="display:none" />
    </div>

    <div class="settings-section">
      <h3>Informazioni</h3>
      <div class="settings-row settings-info">
        <div class="settings-row-text">
          <div class="settings-row-title">Immagini esercizi</div>
          <div class="settings-row-desc">Le foto suggerite provengono dal dataset open-source "free-exercise-db", nessuna registrazione richiesta.</div>
        </div>
      </div>
      <div class="settings-row settings-info">
        <div class="settings-row-text">
          <div class="settings-row-title">MyGym</div>
          <div class="settings-row-desc">Versione 0.1.0 — i tuoi dati restano su questo dispositivo. Fanno eccezione le richieste al Virtual PT e le foto della sezione Cibo, che vengono inviate all'AI per essere elaborate e non vengono conservate.</div>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <h3>Contattaci</h3>
      <div class="settings-row glass" id="contact-row" style="cursor:pointer">
        <div class="settings-row-text">
          <div class="settings-row-title">Scrivici un messaggio</div>
          <div class="settings-row-desc">Bug, idee o solo per salutare: siamo su un modulo di contatto, Instagram e GitHub.</div>
        </div>
      </div>
    </div>
    <div class="settings-section">
      <h3>Account</h3>
      <div class="settings-row glass">
        <div class="settings-row-text">
          <div class="settings-row-title" id="account-title">Account</div>
          <div class="settings-row-desc" id="account-desc">Controllo in corso…</div>
        </div>
      </div>
      <div class="settings-row glass" id="sync-row" style="cursor:pointer;display:none">
        <div class="settings-row-text">
          <div class="settings-row-title">Sincronizza ora</div>
          <div class="settings-row-desc">Aggiorna i dati con quelli degli altri tuoi dispositivi.</div>
        </div>
      </div>
      <div class="settings-row glass" id="logout-row" style="cursor:pointer;display:none">
        <div class="settings-row-text">
          <div class="settings-row-title" style="color:var(--danger)">Esci dall'account</div>
          <div class="settings-row-desc">I dati restano su questo dispositivo. Per rientrare servono mail e password.</div>
        </div>
      </div>
    </div>
    <p class="text-center text-secondary" style="font-size:0.75rem;margin-top:8px">© ${new Date().getFullYear()} Matteo Minniti. Tutti i diritti riservati.</p>
  `;

  container.querySelector('#contact-row').addEventListener('click', openContactModal);

  const segmented = container.querySelector('#theme-segmented');
  segmented.querySelectorAll('[data-theme-opt]').forEach((opt) => {
    opt.addEventListener('click', () => {
      const newTheme = opt.dataset.themeOpt;
      store.setTheme(newTheme);
      render(container);
    });
  });

  container.querySelectorAll('[data-sex]').forEach((chip) => {
    chip.addEventListener('click', () => {
      store.setSex(chip.dataset.sex);
      render(container);
    });
  });

  // Si salva senza ridisegnare: il "change" scatta quando il campo perde il
  // fuoco, e rifare la pagina proprio in quel momento si mangerebbe il tocco
  // con cui si sta passando all'altro campo. Il valore si riscrive normalizzato
  // cosi' quello che resta a schermo e' davvero quello salvato.
  [['#goal-kcal', 'kcal'], ['#goal-protein', 'protein']].forEach(([selector, key]) => {
    const input = container.querySelector(selector);
    input.addEventListener('change', () => {
      store.setGoals({ [key]: input.value.trim().replace(',', '.') });
      input.value = store.get().goals[key] ?? '';
    });
  });

  const goalHintBtn = container.querySelector('#goal-protein-hint');
  if (goalHintBtn) {
    goalHintBtn.addEventListener('click', () => {
      store.setGoals({ protein: proteineSuggerite });
      showToast(`Obiettivo proteine: ${proteineSuggerite} g al giorno`);
      render(container);
    });
  }

  container.querySelectorAll('[data-rest-seconds]').forEach((chip) => {
    chip.addEventListener('click', () => {
      store.setRestTimerSeconds(Number(chip.dataset.restSeconds));
      render(container);
    });
  });

  container.querySelector('#rest-notif-row').addEventListener('click', async () => {
    if (restNotifStatus() !== 'default') return;
    await Notification.requestPermission();
    render(container);
  });

  container.querySelector('#export-row').addEventListener('click', () => {
    const json = store.exportData();
    const date = new Date().toISOString().slice(0, 10);
    download(`mygym-backup-${date}.json`, json);
    shell.markBackupDone();
    showToast('Backup scaricato');
    render(container);
  });

  const fileInput = container.querySelector('#import-file');
  container.querySelector('#import-row').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        store.importData(reader.result);
        showToast('Dati importati con successo');
        render(container);
      } catch (e) {
        showToast('File non valido');
      }
    };
    reader.readAsText(file);
    fileInput.value = '';
  });
    // ---- Account (cloud) ----
  const cloud = window.MyGym.cloud;
  const accountTitle = container.querySelector('#account-title');
  const accountDesc = container.querySelector('#account-desc');
  const syncRow = container.querySelector('#sync-row');
  const logoutRow = container.querySelector('#logout-row');

  if (!cloud) {
    accountDesc.textContent = 'Account non disponibile su questo dispositivo.';
  } else {
    cloud.getSession().then((session) => {
      if (!session) {
        accountTitle.textContent = 'Non hai effettuato l\'accesso';
        accountDesc.textContent = 'Riapri l\'app per accedere.';
        return;
      }
      const user = session.user;
      accountTitle.textContent = (user.user_metadata || {}).nickname || 'Account';
      accountDesc.textContent = `${user.email} — dati sincronizzati tra i tuoi dispositivi.`;
      syncRow.style.display = '';
      logoutRow.style.display = '';
    }).catch(() => {
      accountDesc.textContent = 'Impossibile leggere l\'account.';
    });

    syncRow.addEventListener('click', async () => {
      showToast('Sincronizzazione…');
      const r = await cloud.sync();
      if (r.status === 'downloaded') { location.reload(); return; }
      showToast(r.status === 'error' || r.status === 'offline' ? 'Sincronizzazione non riuscita' : 'Dati sincronizzati');
    });

    logoutRow.addEventListener('click', async () => {
      const ok = window.confirm('Vuoi uscire dall\'account?\n\nI dati restano su questo dispositivo. Per rientrare servono mail e password.');
      if (!ok) return;
      try { await cloud.push(); } catch (e) { /* offline: si esce lo stesso */ }
      await cloud.signOut();
      location.reload();
    });
  }

    // ---- Profilo in cima ----
  const nameEl = container.querySelector('#profile-name');
  const emailEl = container.querySelector('#profile-email');
  const avatarInput = container.querySelector('#avatar-input');

  if (cloud) {
    cloud.getSession().then((s) => {
      if (!s) { nameEl.textContent = 'Non hai effettuato l\'accesso'; return; }
      const n = (s.user.user_metadata || {}).nickname || 'Account';
      nameEl.textContent = n;
      emailEl.textContent = s.user.email;
      const l = container.querySelector('#avatar-letter');
      if (l) l.textContent = n.charAt(0).toUpperCase();
    }).catch(() => {});
  }

  container.querySelector('#avatar-btn').addEventListener('click', () => avatarInput.click());
  avatarInput.addEventListener('change', () => {
    const file = avatarInput.files && avatarInput.files[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url);
      store.setAvatar(c.toDataURL('image/jpeg', 0.8));
      render(container);
    };
    img.src = url;
  });

}

window.MyGym = window.MyGym || {};
window.MyGym.views = window.MyGym.views || {};
window.MyGym.views.settings = { render };

})();
