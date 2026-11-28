// Central state store, persisted to localStorage. No build step, no framework.
// Script classico (non un modulo ES): espone tutto su window.MyGym, cosi'
// funziona anche aperto come file locale (file://), dove Chrome blocca
// il caricamento dei moduli ES per motivi di CORS.
(function () {

const STORAGE_KEY = 'mygym.data.v1';
// Ultima posizione nell'app (rotta + scroll), tenuta in una chiave separata:
// si riscrive di continuo mentre si scorre e non ha senso che finisca nei
// backup di exportData(), che contengono i dati veri dell'utente.
const UI_KEY = 'mygym.ui.v1';

const MUSCLE_GROUPS = [
  { key: 'petto', label: 'Petto', color: 'var(--mg-petto)' },
  { key: 'schiena', label: 'Schiena', color: 'var(--mg-schiena)' },
  { key: 'trapezio', label: 'Trapezio', color: 'var(--mg-trapezio)' },
  { key: 'gambe', label: 'Gambe', color: 'var(--mg-gambe)' },
  { key: 'spalle', label: 'Spalle', color: 'var(--mg-spalle)' },
  { key: 'bicipiti', label: 'Bicipiti', color: 'var(--mg-bicipiti)' },
  { key: 'tricipiti', label: 'Tricipiti', color: 'var(--mg-tricipiti)' },
  { key: 'addominali', label: 'Addominali', color: 'var(--mg-addominali)' },
  { key: 'glutei', label: 'Glutei', color: 'var(--mg-glutei)' },
  { key: 'polpacci', label: 'Polpacci', color: 'var(--mg-polpacci)' },
  { key: 'avambracci', label: 'Avambracci', color: 'var(--mg-avambracci)' },
  { key: 'cardio', label: 'Cardio', color: 'var(--mg-cardio)' },
  { key: 'altro', label: 'Altro', color: 'var(--mg-altro)' },
];

// Le misure del corpo che si segnano in palestra. L'ordine e' quello del
// modulo di inserimento: prima le due che si aggiornano piu' spesso, poi le
// circonferenze dall'alto verso il basso, come si prendono col metro.
const BODY_METRICS = [
  { key: 'peso',        label: 'Peso',         unit: 'kg', step: '0.1' },
  { key: 'altezza',     label: 'Altezza',      unit: 'cm', step: '0.5' },
  { key: 'massaGrassa', label: 'Massa grassa', unit: '%',  step: '0.1' },
  { key: 'collo',       label: 'Collo',        unit: 'cm', step: '0.5' },
  { key: 'spalle',      label: 'Spalle',       unit: 'cm', step: '0.5' },
  { key: 'torace',      label: 'Torace',       unit: 'cm', step: '0.5' },
  { key: 'braccio',     label: 'Braccio',      unit: 'cm', step: '0.5' },
  { key: 'avambraccio', label: 'Avambraccio',  unit: 'cm', step: '0.5' },
  { key: 'vita',        label: 'Vita',         unit: 'cm', step: '0.5' },
  { key: 'fianchi',     label: 'Fianchi',      unit: 'cm', step: '0.5' },
  { key: 'coscia',      label: 'Coscia',       unit: 'cm', step: '0.5' },
  { key: 'polpaccio',   label: 'Polpaccio',    unit: 'cm', step: '0.5' },
];

function bodyMetric(key) {
  return BODY_METRICS.find((m) => m.key === key) || null;
}

function muscleGroup(key) {
  return MUSCLE_GROUPS.find((m) => m.key === key) || MUSCLE_GROUPS[MUSCLE_GROUPS.length - 1];
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Stima del massimale (formula di Epley): permette di confrontare serie con
// combinazioni diverse di peso/reps sulla stessa scala per capire qual e' la piu' forte.
function estimated1RM(weight, reps) {
  if (!weight || !reps) return 0;
  return weight * (1 + reps / 30);
}

// Le serie "libere" (senza esercizio in libreria) vengono confrontate per nome,
// cosi' un record personale funziona anche senza aver salvato l'esercizio.
function recordKey(exerciseId, name) {
  return exerciseId || `free:${(name || '').trim().toLowerCase()}`;
}

// Un esercizio e' "forza" (ripetizioni x carico) oppure "cardio" (tempo e
// velocita' media): sul tapis roulant chiedere i chili non ha senso.
const EXERCISE_KINDS = ['forza', 'cardio', 'corpo'];
const BODY_MODES = ['puro', 'zavorra', 'assist'];
// Parole che indicano quasi sempre un attrezzo cardio. Servono a indovinare il
// tipo di un esercizio scritto a mano durante l'allenamento e a migrare la
// libreria di chi ha gia' i suoi esercizi salvati, senza chiedergli di
// ripassarli uno per uno.
const CARDIO_NAME_HINTS = [
  'tapis', 'treadmill', 'corsa', 'corri', 'running', 'jogging', 'camminat',
  // "biciclett" e non "bici": altrimenti "Curl bicipiti" passerebbe per cardio.
  'cyclette', 'biciclett', 'bici ', 'bike', 'spinning', 'ellittic', 'vogatore', 'rower',
  'remoergometro', 'stepper', 'scala mobile', 'stairmaster', 'nuoto', 'cardio',
];

// Esercizi che si fanno col peso del proprio corpo, e come: puro, con zavorra
// o assistiti da elastico/macchina. Null se non sembra un esercizio a corpo libero.
function guessBodyMode(name) {
  const n = (name || '').toLowerCase();
  const isBody = /muscle[ -]?up|trazion|pull[ -]?up|chin[ -]?up|\bdips?\b|flession|push[ -]?up|piegament|burpee|australian|handstand/.test(n);
  if (!isBody) return null;
  if (/zavorr|weighted/.test(n)) return 'zavorra';
  if (/assist|elastic/.test(n)) return 'assist';
  return 'puro';
}

function guessExerciseKind({ name, muscleGroups }) {
  if ((muscleGroups || []).includes('cardio')) return 'cardio';
  const n = (name || '').toLowerCase();
  if (CARDIO_NAME_HINTS.some((hint) => n.includes(hint))) return 'cardio';
  return guessBodyMode(name) ? 'corpo' : 'forza';
}

function resolveExerciseKind(kind, source) {
  return EXERCISE_KINDS.includes(kind) ? kind : guessExerciseKind(source || {});
}

// Una serie nasce con i campi del suo tipo. Passando da un tipo all'altro i
// valori gia' scritti non si toccano: restano nell'oggetto e si ritrovano se
// si torna indietro.
function emptySet(kind, mode) {
  if (kind === 'cardio') return { minutes: null, speed: null };
  if (kind === 'corpo') {
    if (mode === 'zavorra') return { reps: null, added: null };
    if (mode === 'assist') return { reps: null, assist: null };
    return { reps: null };
  }
  return { reps: null, weight: null };
}

// Una serie a corpo libero si salva con il carico reale (peso corporeo + zavorra
// - assistenza) in "weight": cosi' record e medaglie la leggono come le altre.
function bodySet(s, mode, bodyWeight) {
  const added = mode === 'zavorra' ? (s.added || 0) : 0;
  const assist = mode === 'assist' ? (s.assist || 0) : 0;
  const bw = bodyWeight || 0;
  return { reps: s.reps || 0, weight: Math.max(0, bw + added - assist), bw, added, assist };
}

function defaultState() {
  // sexChosen distingue "non l'ha ancora detto" da "ha scelto maschio": senza,
  // il valore di partenza si confonde con una risposta e la domanda della prima
  // apertura non saprebbe quando farsi viva. I dati gia' salvati non hanno la
  // chiave, quindi la domanda arriva una volta anche a chi usa l'app da prima.
  // streakMilestone e' l'ultimo traguardo della streak gia' festeggiato (vedi
  // js/streak.js): sta nello stato, e quindi nel backup, perche' dopo un
  // ripristino la festa dei 10 giorni non ricominci da capo.
  return { theme: 'dark', exercises: [], days: [], workouts: [], measurements: [], activeWorkout: null, restTimerSeconds: 90, sex: 'maschio', sexChosen: false, meals: [], goals: { kcal: null, protein: null }, streakMilestone: null };
}

// Un obiettivo o e' un numero positivo o non c'e' affatto: lo zero e le cose
// scritte storte valgono come "non impostato", cosi' le barre del diario non
// devono difendersi da una divisione per zero.
function normalizeGoal(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

const MAX_MUSCLE_GROUPS_PER_EXERCISE = 3;

// Migra gli esercizi salvati prima dell'introduzione dei gruppi muscolari
// multipli (campo singolare "muscleGroup") al nuovo campo array "muscleGroups"
// e prima della distinzione forza/cardio (campo "kind", dedotto dal gruppo
// muscolare o dal nome).
function migrateExercise(ex) {
  let migrated = ex;
  if (!migrated.muscleGroups) {
    const { muscleGroup, ...rest } = migrated;
    migrated = { ...rest, muscleGroups: muscleGroup ? [muscleGroup] : [] };
  }
  if (!EXERCISE_KINDS.includes(migrated.kind)) {
    migrated = { ...migrated, kind: guessExerciseKind(migrated) };
  }
    // Una sola volta: "Dip", "Trazioni" ecc. gia' salvati come forza diventano corpo libero.
  if (!migrated.bodyChecked) {
    migrated = { ...migrated, bodyChecked: true };
    if (migrated.kind === 'forza' && guessBodyMode(migrated.name)) migrated.kind = 'corpo';
  }
  return migrated;
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const merged = { ...defaultState(), ...parsed };
    merged.exercises = (merged.exercises || []).map(migrateExercise);
    // I backup fatti prima delle misure non hanno il campo: senza questa riga
    // resterebbe undefined e addMeasurement fallirebbe.
    merged.measurements = merged.measurements || [];
    merged.meals = merged.meals || [];
    // I backup precedenti agli obiettivi non hanno il campo, e uno salvato a
    // meta' potrebbe avere una sola delle due chiavi.
    merged.goals = { ...defaultState().goals, ...(merged.goals || {}) };
    return merged;
  } catch (e) {
    console.warn('Impossibile leggere i dati salvati, riparto da zero.', e);
    return defaultState();
  }
}

let state = load();
const listeners = new Set();

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Impossibile salvare i dati (storage pieno?).', e);
  }
  listeners.forEach((fn) => fn(state));
}

function clearUiPosition() {
  try {
    localStorage.removeItem(UI_KEY);
  } catch (e) {
    // niente da fare: al massimo l'app si riapre su una schermata vuota
  }
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const meta = document.getElementById('theme-color-meta');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0b0e1a' : '#eef1f8');
}

const store = {
  get() {
    return state;
  },
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  // ---- Theme ----
  setTheme(theme) {
    state.theme = theme;
    save();
    applyTheme();
  },

  // ---- Sesso (figura e traguardi della mappa dei muscoli) ----
  setSex(sex) {
    state.sex = sex === 'femmina' ? 'femmina' : 'maschio';
    state.sexChosen = true;
    save();
  },

    // ---- Foto profilo (già ridotta a 256px, pochi KB) ----
  setAvatar(dataUrl) {
    state.avatar = dataUrl;
    save();
  },
  // ---- Obiettivi giornalieri (diario del Cibo) ----
  // Si passa un oggetto parziale: cambiare le calorie non deve costringere a
  // riscrivere anche le proteine.
  setGoals(patch) {
    const goals = { ...state.goals };
    if ('kcal' in patch) goals.kcal = normalizeGoal(patch.kcal);
    if ('protein' in patch) goals.protein = normalizeGoal(patch.protein);
    state.goals = goals;
    save();
  },

  // ---- Streak: l'ultimo traguardo festeggiato ----
  // { start: 'AAAA-MM-GG', value: 10 }: il primo giorno della streak serve a
  // riconoscerla, cosi' quando ne nasce un'altra il suo 10 si festeggia di
  // nuovo.
  setStreakMilestone(milestone) {
    state.streakMilestone = milestone;
    save();
  },

  // ---- Timer di recupero ----
  setRestTimerSeconds(seconds) {
    state.restTimerSeconds = seconds;
    save();
  },
  // Salva solo l'orario di fine (non un countdown che ticchetta): cosi' il
  // tempo rimasto si ricalcola sempre dall'orologio reale, anche se l'app
  // e' rimasta in background e i timer del browser sono stati rallentati.
  startRestTimer(seconds) {
    if (!state.activeWorkout) return null;
    state.activeWorkout.restTimer = { endTime: Date.now() + seconds * 1000 };
    save();
    return state.activeWorkout.restTimer;
  },
  clearRestTimer() {
    if (!state.activeWorkout) return;
    state.activeWorkout.restTimer = null;
    save();
  },

  // ---- Exercises (global library) ----
  addExercise({ name, muscleGroups, imageUrl, description, kind }) {
    const groups = (muscleGroups || []).slice(0, MAX_MUSCLE_GROUPS_PER_EXERCISE);
    const ex = {
      id: uid(),
      name: name.trim(),
      muscleGroups: groups,
      kind: resolveExerciseKind(kind, { name, muscleGroups: groups }),
      imageUrl: imageUrl || null,
      description: description || null,
      createdAt: Date.now(),
    };
    state.exercises.push(ex);
    save();
    return ex;
  },
  updateExercise(id, patch) {
    const ex = state.exercises.find((e) => e.id === id);
    if (!ex) return;
    if (patch.muscleGroups) patch = { ...patch, muscleGroups: patch.muscleGroups.slice(0, MAX_MUSCLE_GROUPS_PER_EXERCISE) };
    if ('kind' in patch) patch = { ...patch, kind: resolveExerciseKind(patch.kind, { ...ex, ...patch }) };
    Object.assign(ex, patch);
    save();
  },
  deleteExercise(id) {
    state.exercises = state.exercises.filter((e) => e.id !== id);
    state.days.forEach((d) => {
      d.entries = d.entries.filter((entry) => entry.exerciseId !== id);
    });
    save();
  },
  getExercise(id) {
    return state.exercises.find((e) => e.id === id) || null;
  },
  // Dall'id oppure, per un esercizio scritto a mano in allenamento, dal nome:
  // "panca piana" digitato in palestra e' la "Panca piana" della libreria.
  findExercise(id, name) {
    const nameKey = (name || '').trim().toLowerCase();
    return (id && state.exercises.find((e) => e.id === id))
      || state.exercises.find((e) => e.name.trim().toLowerCase() === nameKey)
      || null;
  },

  // ---- Days ----
  addDay(name) {
    const day = {
      id: uid(),
      name: name.trim(),
      createdAt: Date.now(),
      entries: [], // { exerciseId, sets, reps }
    };
    state.days.push(day);
    save();
    return day;
  },
  updateDay(id, patch) {
    const day = state.days.find((d) => d.id === id);
    if (!day) return;
    Object.assign(day, patch);
    save();
  },
  deleteDay(id) {
    state.days = state.days.filter((d) => d.id !== id);
    save();
  },
  getDay(id) {
    return state.days.find((d) => d.id === id) || null;
  },

  addExerciseToDay(dayId, exerciseId, { sets = 3, reps = 10 } = {}) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return;
    if (day.entries.some((e) => e.exerciseId === exerciseId)) return;
    day.entries.push({ exerciseId, sets, reps });
    save();
  },
  removeExerciseFromDay(dayId, exerciseId) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return;
    day.entries = day.entries.filter((e) => e.exerciseId !== exerciseId);
    save();
  },
  updateDayEntry(dayId, exerciseId, patch) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return;
    const entry = day.entries.find((e) => e.exerciseId === exerciseId);
    if (!entry) return;
    Object.assign(entry, patch);
    save();
  },
  // Un esercizio fatto in piu' durante l'allenamento che entra nella scheda
  // del giorno. La scheda contiene solo esercizi della libreria: uno scritto a
  // mano si cerca per nome (potrebbe esserci gia') e altrimenti si crea. Poi
  // si collega all'allenamento appena salvato, cosi' la volta dopo, partendo
  // dalla scheda, il suggerimento del carico ritrova "l'ultima volta".
  addWorkoutExerciseToDay(dayId, workoutId, { exerciseId, name, muscles, kind, sets, reps }) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return null;
    const nameKey = (name || '').trim().toLowerCase();
    let ex = store.findExercise(exerciseId, name);
    if (!ex) {
      // Come per le schede del Virtual PT: senza almeno una parte del corpo
      // l'esercizio non si potrebbe piu' risalvare dalla libreria.
      const groups = (muscles || []).length ? muscles : [kind === 'cardio' ? 'cardio' : 'altro'];
      ex = store.addExercise({ name, muscleGroups: groups, kind });
    }
    const workout = state.workouts.find((w) => w.id === workoutId);
    if (workout) {
      workout.exercises.forEach((e) => {
        if (!e.exerciseId && e.name.trim().toLowerCase() === nameKey) e.exerciseId = ex.id;
      });
    }
    if (!day.entries.some((e) => e.exerciseId === ex.id)) day.entries.push({ exerciseId: ex.id, sets, reps });
    save();
    return ex;
  },
  // ---- Allenamento in corso (sopravvive a un refresh, finche' non termini) ----
  getActiveWorkout() {
    return state.activeWorkout;
  },
  startActiveWorkout(dayId) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return null;
    const workout = {
      dayId: day.id,
      weekday: day.name,
      startedAt: Date.now(),
      elapsedMs: 0,
      running: true,
      exercises: [], // { id, exerciseId, name, muscles: [], sets: [{ reps, weight }] }
      restTimer: null, // { endTime } quando il timer di recupero e' attivo
    };
    state.activeWorkout = workout;
    save();
    // La posizione salvata era di un altro allenamento: questo comincia
    // dall'alto.
    clearUiPosition();
    return workout;
  },
  updateActiveWorkout(patch) {
    if (!state.activeWorkout) return;
    Object.assign(state.activeWorkout, patch);
    save();
  },
  addActiveWorkoutExercise({ exerciseId, name, muscles, kind, bodyMode }) {
    if (!state.activeWorkout) return null;
        const resolvedKind = resolveExerciseKind(kind, { name, muscleGroups: muscles });
    const lib = store.findExercise(exerciseId, name);
    const mode = resolvedKind === 'corpo'
      ? (BODY_MODES.includes(bodyMode) ? bodyMode : (lib && lib.bodyMode) || guessBodyMode(name) || 'puro')
      : null;
    const peso = store.latestMeasurementValue('peso');
    const entry = {
      id: uid(),
      exerciseId: exerciseId || null,
      name: name.trim(),
      muscles: muscles || [],
      kind: resolvedKind,
      bodyMode: mode,
      bodyWeight: peso ? peso.value : null,
      sets: [emptySet(resolvedKind, mode)],
    };
    state.activeWorkout.exercises.push(entry);
    save();
    return entry;
  },
  updateActiveWorkoutExercise(entryId, patch) {
    if (!state.activeWorkout) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry) return;
    Object.assign(entry, patch);
    save();
  },
  removeActiveWorkoutExercise(entryId) {
    if (!state.activeWorkout) return;
    state.activeWorkout.exercises = state.activeWorkout.exercises.filter((e) => e.id !== entryId);
    save();
  },
  addActiveWorkoutSet(entryId) {
    if (!state.activeWorkout) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry) return;
    entry.sets.push(emptySet(entry.kind, entry.bodyMode));    save();
  },
  // Cambia il tipo di un esercizio mentre lo si sta compilando (es. si e'
  // aggiunto "Tapis roulant" a mano e chiede ripetizioni). I valori dell'altro
  // tipo restano nelle serie: tornando indietro si ritrovano.
  setActiveWorkoutExerciseKind(entryId, kind) {
    if (!state.activeWorkout || !EXERCISE_KINDS.includes(kind)) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry || entry.kind === kind) return;
        entry.kind = kind;
    if (kind === 'corpo') {
      if (!entry.bodyMode) entry.bodyMode = guessBodyMode(entry.name) || 'puro';
      if (entry.bodyWeight == null) {
        const peso = store.latestMeasurementValue('peso');
        entry.bodyWeight = peso ? peso.value : null;
      }
    }
    entry.sets = entry.sets.map((set) => ({ ...emptySet(kind, entry.bodyMode), ...set }));
    save();
  },
  // Passa un esercizio a corpo libero tra puro, zavorra e assistito.
  setActiveWorkoutExerciseBodyMode(entryId, mode) {
    if (!state.activeWorkout || !BODY_MODES.includes(mode)) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry || entry.kind !== 'corpo' || entry.bodyMode === mode) return;
    entry.bodyMode = mode;
    entry.sets = entry.sets.map((set) => ({ ...emptySet('corpo', mode), ...set }));
    if (entry.exerciseId) store.updateExercise(entry.exerciseId, { bodyMode: mode }); // ricorda la scelta
    save();
  },

  removeActiveWorkoutSet(entryId, setIndex) {
    if (!state.activeWorkout) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry || entry.sets.length <= 1) return;
    entry.sets.splice(setIndex, 1);
    save();
  },
  updateActiveWorkoutSet(entryId, setIndex, patch) {
    if (!state.activeWorkout) return;
    const entry = state.activeWorkout.exercises.find((e) => e.id === entryId);
    if (!entry || !entry.sets[setIndex]) return;
    Object.assign(entry.sets[setIndex], patch);
    save();
  },
  discardActiveWorkout() {
    state.activeWorkout = null;
    save();
    clearUiPosition();
  },

  // ---- Record personali ----
  // Cerca, in tutto lo storico salvato, la serie con la stima di massimale piu' alta
  // per lo stesso esercizio (o lo stesso nome, per gli esercizi liberi).
  bestHistoricalSet(exerciseId, name) {
    const key = recordKey(exerciseId, name);
    let best = null;
    state.workouts.forEach((w) => {
      w.exercises.forEach((e) => {
        if (e.kind === 'cardio') return; // niente massimale su tempo e velocita'
        if (recordKey(e.exerciseId, e.name) !== key) return;
        e.sets.forEach((s) => {
          const oneRM = estimated1RM(s.weight, s.reps);
          if (oneRM > 0 && (!best || oneRM > best.oneRM)) {
            best = { weight: s.weight, reps: s.reps, oneRM };
          }
        });
      });
    });
    return best;
  },
  // L'ultima volta che questo esercizio e' stato fatto: e' quello che serve al
  // suggerimento del carico durante l'allenamento. Non e' il record di sempre
  // ma la serie migliore dell'allenamento piu' recente, perche' il confronto
  // utile e' "rispetto all'ultima volta" e non "rispetto al giorno buono di
  // marzo", che scoraggerebbe invece di guidare.
  lastPerformance(exerciseId, name) {
    const key = recordKey(exerciseId, name);
    const recenti = [...state.workouts].sort((a, b) => new Date(b.date) - new Date(a.date));
    for (const w of recenti) {
      let best = null;
      w.exercises.forEach((e) => {
        if (e.kind === 'cardio') return; // tempo e velocita' non si progrediscono a dischi
        if (recordKey(e.exerciseId, e.name) !== key) return;
        e.sets.forEach((s) => {
          const oneRM = estimated1RM(s.weight, s.reps);
          if (oneRM > 0 && (!best || oneRM > best.oneRM)) {
            best = { weight: s.weight, reps: s.reps, oneRM };
          }
        });
      });
      if (best) return { ...best, date: w.date };
    }
    return null;
  },
  // Ritorna null se non c'e' ancora abbastanza storico per un confronto
  // (niente peso/reps, oppure prima volta in assoluto per questo esercizio).
  // Tutti i record personali ricostruiti dallo storico: per ogni esercizio la
  // serie migliore di sempre e la sequenza delle volte in cui il record e'
  // stato battuto. Si ricalcola al volo invece di essere salvata, cosi' resta
  // coerente anche se un allenamento viene cancellato dallo storico.
  // Per ogni gruppo muscolare la serie piu' forte di sempre, presa dallo
  // storico: e' quello che la mappa dei muscoli confronta con i traguardi delle
  // medaglie. Il cardio non entra, non avendo carichi.
  // Si puo' restringere a un pezzo di storico: il resoconto mensile chiede i
  // migliori "prima del mese" per capire quali medaglie sono arrivate dentro.
  getMuscleBests(workouts) {
    const best = {};
    (workouts || state.workouts).forEach((w) => {
      w.exercises.forEach((e) => {
        if (e.kind === 'cardio') return;
        const muscles = e.muscles || [];
        if (!muscles.length) return;
        e.sets.forEach((set) => {
          const oneRM = estimated1RM(set.weight, set.reps);
          if (!oneRM) return;
          muscles.forEach((key) => {
            if (!best[key] || oneRM > best[key].oneRM) {
              best[key] = { oneRM, name: e.name, weight: set.weight, reps: set.reps, date: w.date };
            }
          });
        });
      });
    });
    return best;
  },
  getPersonalRecords() {
    const byKey = new Map();

    [...state.workouts]
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .forEach((w) => {
        // Prima la serie migliore per esercizio dentro questo allenamento: lo
        // storico registra un solo orario per allenamento, quindi due record
        // nella stessa sessione avrebbero data e ora identiche. Conta il
        // migliore, cioe' quello con cui il record e' rimasto.
        const bestOfWorkout = new Map();
        w.exercises.forEach((e) => {
          if (e.kind === 'cardio') return; // i record sono sui carichi
          const key = recordKey(e.exerciseId, e.name);
          let acc = bestOfWorkout.get(key);
          if (!acc) {
            acc = { key, exerciseId: e.exerciseId || null, name: e.name, best: null };
            bestOfWorkout.set(key, acc);
          }
          acc.name = e.name;
          e.sets.forEach((set) => {
            const oneRM = estimated1RM(set.weight, set.reps);
            if (!oneRM) return;
            if (!acc.best || oneRM > acc.best.oneRM) {
              acc.best = { weight: set.weight, reps: set.reps, oneRM };
            }
          });
        });

        bestOfWorkout.forEach((acc, key) => {
          let entry = byKey.get(key);
          if (!entry) {
            entry = { key, exerciseId: acc.exerciseId, name: acc.name, history: [] };
            byKey.set(key, entry);
          }
          entry.name = acc.name; // il nome piu' recente e' quello che l'utente riconosce
          if (!acc.best) return;

          const previous = entry.history[entry.history.length - 1];
          if (previous && acc.best.oneRM <= previous.oneRM) return;
          entry.history.push({
            date: w.date,
            workoutId: w.id,
            weekday: w.weekday,
            weight: acc.best.weight,
            reps: acc.best.reps,
            oneRM: acc.best.oneRM,
          });
        });
      });

    return [...byKey.values()]
      .filter((entry) => entry.history.length)
      .map((entry) => ({ ...entry, best: entry.history[entry.history.length - 1] }))
      .sort((a, b) => new Date(b.best.date) - new Date(a.best.date));
  },
  checkPersonalRecord({ exerciseId, name, weight, reps }) {
    const oneRM = estimated1RM(weight, reps);
    if (!oneRM) return null;
    const best = store.bestHistoricalSet(exerciseId, name);
    if (!best) return null;
    return { isRecord: oneRM > best.oneRM, previousBest: best, oneRM };
  },

  // ---- Storico allenamenti ----
  finishActiveWorkout() {
    if (!state.activeWorkout) return null;
    const w = state.activeWorkout;
    const elapsedMs = w.elapsedMs + (w.running ? Date.now() - w.startedAt : 0);
    const muscles = [...new Set(w.exercises.flatMap((e) => e.muscles))];
    const record = {
      id: uid(),
      dayId: w.dayId || null,
      weekday: w.weekday,
      date: new Date().toISOString(),
      durationSeconds: Math.round(elapsedMs / 1000),
      exercises: w.exercises.map((e) => {
                const kind = e.kind === 'cardio' ? 'cardio' : e.kind === 'corpo' ? 'corpo' : 'forza';
        return {
          exerciseId: e.exerciseId,
          name: e.name,
          muscles: e.muscles,
          kind,
          ...(kind === 'corpo' ? { bodyMode: e.bodyMode || 'puro' } : {}),
          sets: e.sets.map((s) => {
            if (kind === 'cardio') return { minutes: s.minutes || 0, speed: s.speed || 0 };
            if (kind === 'corpo') return bodySet(s, e.bodyMode, e.bodyWeight);
            return { reps: s.reps || 0, weight: s.weight || 0 };
          }),
        };
      }),
      muscles,
    };
    state.workouts.push(record);
    state.activeWorkout = null;
    save();
    clearUiPosition();
    return record;
  },
  getWorkouts() {
    return [...state.workouts].sort((a, b) => new Date(b.date) - new Date(a.date));
  },
  getWorkout(id) {
    return state.workouts.find((w) => w.id === id) || null;
  },
  deleteWorkout(id) {
    state.workouts = state.workouts.filter((w) => w.id !== id);
    save();
  },

  // ---- Misure del corpo ----
  // Ogni misurazione porta la data e l'ora del momento in cui e' stata
  // salvata: non c'e' un campo data da compilare a mano, e' l'app a
  // registrarlo. I valori sono un oggetto con le sole misure compilate,
  // cosi' chi segna solo il peso non si porta dietro dieci zeri.
  addMeasurement(values) {
    const clean = {};
    BODY_METRICS.forEach((m) => {
      const n = Number(values[m.key]);
      if (Number.isFinite(n) && n > 0) clean[m.key] = n;
    });
    if (!Object.keys(clean).length) return null;

    const entry = { id: uid(), date: new Date().toISOString(), values: clean };
    state.measurements.push(entry);
    save();
    return entry;
  },
  getMeasurements() {
    return [...state.measurements].sort((a, b) => new Date(b.date) - new Date(a.date));
  },
  deleteMeasurement(id) {
    state.measurements = state.measurements.filter((m) => m.id !== id);
    save();
  },
  // L'ultimo valore noto di una misura, anche se non e' nella misurazione
  // piu' recente: l'altezza si segna una volta e resta buona per sempre.
  latestMeasurementValue(key) {
    const found = this.getMeasurements().find((m) => m.values[key] != null);
    return found ? { value: found.values[key], date: found.date } : null;
  },

  // ---- Ultima posizione nell'app (per riaprirla dov'era) ----
  getLastPosition() {
    try {
      const raw = localStorage.getItem(UI_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  },
  setLastPosition(position) {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(position));
    } catch (e) {
      // storage pieno o non disponibile: si perde solo il ripristino
    }
  },
  clearLastPosition: clearUiPosition,

  // ---- Pasti (sezione Cibo) ----
  // Della foto non si tiene niente: solo gli alimenti con i grammi confermati e
  // i valori calcolati. Una foto in localStorage riempirebbe lo spazio in
  // pochi pasti, e per rivedere il piatto basta la galleria del telefono.
  addMeal({ name, items, totals }) {
    const meal = {
      id: uid(),
      date: new Date().toISOString(),
      name: (name || 'Pasto').trim(),
      items: (items || []).map((i) => ({ nome: i.nome, grammi: i.grammi })),
      totals: totals || {},
    };
    state.meals.push(meal);
    save();
    return meal;
  },
  deleteMeal(id) {
    state.meals = state.meals.filter((m) => m.id !== id);
    save();
  },
  // Pasti di un giorno (chiave "AAAA-MM-GG"), dal piu' recente
  getMealsByDay(dayKey) {
    return state.meals
      .filter((m) => m.date.slice(0, 10) === dayKey)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  },
  getMealDays() {
    return [...new Set(state.meals.map((m) => m.date.slice(0, 10)))].sort().reverse();
  },

  // ---- Backup ----
  exportData() {
    return JSON.stringify(state, null, 2);
  },
  importData(json) {
    const parsed = JSON.parse(json);
    state = { ...defaultState(), ...parsed };
    save();
    applyTheme();
    // I dati sono altri: la vecchia posizione punterebbe a schermate che
    // potrebbero non esistere piu'.
    clearUiPosition();
  },
  clearAll() {
    state = defaultState();
    save();
    clearUiPosition();
  },
};

window.MyGym = window.MyGym || {};
Object.assign(window.MyGym, { store, MUSCLE_GROUPS, muscleGroup, BODY_METRICS, bodyMetric, uid, BODY_MODES, guessBodyMode, applyTheme, MAX_MUSCLE_GROUPS_PER_EXERCISE, EXERCISE_KINDS, guessExerciseKind });

})();