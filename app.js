// =========================================================================
// 1. Musical Data & 4-String Bass Geometry
// =========================================================================
// Top-to-bottom on fretboard: String 1 (G) -> String 4 (E)
const STRINGS = [
  { num: 1, name: 'G', openMidi: 43, color: '#38bdf8', lightText: '#0284c7', gauge: 1.8 }, // G2 (written G3)
  { num: 2, name: 'D', openMidi: 38, color: '#34d399', lightText: '#059669', gauge: 2.6 }, // D2 (written D3)
  { num: 3, name: 'A', openMidi: 33, color: '#fbbf24', lightText: '#b45309', gauge: 3.6 }, // A1 (written A2)
  { num: 4, name: 'E', openMidi: 28, color: '#fb7185', lightText: '#e11d48', gauge: 4.8 }, // E1 (written E2)
];

const MAX_FRET = 12;

const DIATONIC_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NAT_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER_DIATONIC = [3, 0, 4, 1, 5, 2, 6]; // F, C, G, D, A, E, B
const FLAT_ORDER_DIATONIC  = [6, 2, 5, 1, 4, 0, 3]; // B, E, A, D, G, C, F
// Textbook Bass Clef staffStep positions for Key Signatures (Line 1 G2 = 0)
const BASS_SHARP_STEPS = [6, 3, 7, 4, 1, 5, 2];     // F#, C#, G#, D#, A#, E#, B#
const BASS_FLAT_STEPS  = [2, 5, 1, 4, 0, 3, -1];    // Bb, Eb, Ab, Db, Gb, Cb, Fb

const PITCH_SPELLING_SHARP = [
  { letter: 'C', acc: '',  alt: 0, diatonic: 0 },
  { letter: 'C', acc: '♯', alt: 1, diatonic: 0 },
  { letter: 'D', acc: '',  alt: 0, diatonic: 1 },
  { letter: 'D', acc: '♯', alt: 1, diatonic: 1 },
  { letter: 'E', acc: '',  alt: 0, diatonic: 2 },
  { letter: 'F', acc: '',  alt: 0, diatonic: 3 },
  { letter: 'F', acc: '♯', alt: 1, diatonic: 3 },
  { letter: 'G', acc: '',  alt: 0, diatonic: 4 },
  { letter: 'G', acc: '♯', alt: 1, diatonic: 4 },
  { letter: 'A', acc: '',  alt: 0, diatonic: 5 },
  { letter: 'A', acc: '♯', alt: 1, diatonic: 5 },
  { letter: 'B', acc: '',  alt: 0, diatonic: 6 },
];

const PITCH_SPELLING_FLAT = [
  { letter: 'C', acc: '',  alt: 0,  diatonic: 0 },
  { letter: 'D', acc: '♭', alt: -1, diatonic: 1 },
  { letter: 'D', acc: '',  alt: 0,  diatonic: 1 },
  { letter: 'E', acc: '♭', alt: -1, diatonic: 2 },
  { letter: 'E', acc: '',  alt: 0,  diatonic: 2 },
  { letter: 'F', acc: '',  alt: 0,  diatonic: 3 },
  { letter: 'G', acc: '♭', alt: -1, diatonic: 4 },
  { letter: 'G', acc: '',  alt: 0,  diatonic: 4 },
  { letter: 'A', acc: '♭', alt: -1, diatonic: 5 },
  { letter: 'A', acc: '',  alt: 0,  diatonic: 5 },
  { letter: 'B', acc: '♭', alt: -1, diatonic: 6 },
  { letter: 'B', acc: '',  alt: 0,  diatonic: 6 },
];

function getKeyAltMap(keySig = 0) {
  const alts = [0, 0, 0, 0, 0, 0, 0];
  if (keySig > 0) {
    const n = Math.min(7, keySig);
    for (let i = 0; i < n; i++) alts[SHARP_ORDER_DIATONIC[i]] = 1;
  } else if (keySig < 0) {
    const n = Math.min(7, -keySig);
    for (let i = 0; i < n; i++) alts[FLAT_ORDER_DIATONIC[i]] = -1;
  }
  return alts;
}

function getKeyScalePcs(keySig = 0) {
  const alts = getKeyAltMap(keySig);
  const pcs = new Set();
  for (let d = 0; d < 7; d++) {
    pcs.add(((NAT_PC[d] + alts[d]) % 12 + 12) % 12);
  }
  return pcs;
}

function midiToInfo(soundingMidi, keySig = 0, preferFlat = false, staffOctaveShift = 0) {
  const writtenMidi = soundingMidi + 12 + (staffOctaveShift || 0);
  const pc = ((writtenMidi % 12) + 12) % 12;
  const keyAlts = getKeyAltMap(keySig);

  // 1) Prefer diatonic spelling belonging to the active key signature
  for (let d = 0; d < 7; d++) {
    const alt = keyAlts[d];
    if (((NAT_PC[d] + alt) % 12 + 12) % 12 === pc) {
      const oct = Math.round((writtenMidi - NAT_PC[d] - alt) / 12) - 1;
      const soundingOct = Math.round((soundingMidi - NAT_PC[d] - alt) / 12) - 1;
      const letter = DIATONIC_LETTERS[d];
      const acc = alt === 1 ? '♯' : (alt === -1 ? '♭' : '');
      const absDiatonic = oct * 7 + d;
      const staffStep = absDiatonic - 18; // G2 = 2 * 7 + 4 = 18
      return {
        midi: soundingMidi,
        pc,
        letter,
        alt,
        acc,
        name: letter + acc,
        fullName: letter + acc + soundingOct,
        diatonic: d,
        absDiatonic,
        staffStep,
      };
    }
  }

  // 2) Chromatic / non-diatonic tone:
  //    If pitch class is a natural white key (e.g. F natural in G major), spell as natural (triggers ♮)
  const octave = Math.floor(writtenMidi / 12) - 1;
  const soundingOct = Math.floor(soundingMidi / 12) - 1;
  const natIdx = NAT_PC.indexOf(pc);
  let sp;
  if (natIdx !== -1) {
    sp = { letter: DIATONIC_LETTERS[natIdx], acc: '', alt: 0, diatonic: natIdx };
  } else if (keySig < 0 || preferFlat) {
    sp = PITCH_SPELLING_FLAT[pc];
  } else if (keySig > 0) {
    sp = PITCH_SPELLING_SHARP[pc];
  } else {
    sp = (pc === 10 || pc === 3) ? PITCH_SPELLING_FLAT[pc] : PITCH_SPELLING_SHARP[pc];
  }

  const absDiatonic = octave * 7 + sp.diatonic;
  const staffStep = absDiatonic - 18;
  return {
    midi: soundingMidi,
    pc,
    letter: sp.letter,
    alt: sp.alt,
    acc: sp.acc,
    name: sp.letter + sp.acc,
    fullName: sp.letter + sp.acc + soundingOct,
    diatonic: sp.diatonic,
    absDiatonic,
    staffStep,
  };
}

function assignDisplayAccidentals(events, keySig = 0) {
  const keyAlts = getKeyAltMap(keySig);
  let currentMeasure = -1;
  let measureState = {};

  const applyAcc = (noteObj) => {
    if (!noteObj || !noteObj.info) {
      if (noteObj) noteObj.displayAcc = '';
      return;
    }
    const key = noteObj.info.absDiatonic;
    const expectedAlt = (key in measureState) ? measureState[key] : keyAlts[noteObj.info.diatonic];
    if (noteObj.info.alt !== expectedAlt) {
      noteObj.displayAcc = noteObj.info.alt === 1 ? '♯' : (noteObj.info.alt === -1 ? '♭' : '♮');
      measureState[key] = noteObj.info.alt;
    } else {
      noteObj.displayAcc = '';
    }
  };

  for (const ev of events) {
    if (ev.isRest || ev.isMute || !ev.info) {
      ev.displayAcc = '';
      continue;
    }
    const m = Math.floor(ev.startBeat / 4);
    if (m !== currentMeasure) {
      currentMeasure = m;
      measureState = {};
    }
    if (ev.extraNotes && ev.extraNotes.length > 0) {
      for (const ex of ev.extraNotes) applyAcc(ex);
    }
    applyAcc(ev);
  }
}

function getAllPositionsForMidi(midi, maxFret = MAX_FRET) {
  const res = [];
  for (let s = 0; s < STRINGS.length; s++) {
    const fret = midi - STRINGS[s].openMidi;
    if (fret >= 0 && fret <= maxFret) {
      res.push({ stringIdx: s, stringNum: STRINGS[s].num, fret });
    }
  }
  return res;
}

// =========================================================================
// 2. Application State
// =========================================================================
const {
  COURSES,
  KEY_SCALES,
  getKeyScaleById,
  getKeyScaleBySig,
  CLASSIC_BASS_PATTERNS,
  JAZZ_FOCUS_THEMES,
  getAllJazzFocusThemes,
  resolveAnyJazzFocus,
  getDefaultJazzFocus,
  resolveJazzFocus,
  splitMeasureChords,
  lowestRootMidi,
  getChordFormPositions,
  parseChord,
  computeOptimalFingering,
  generateJazzWalkingEvents,
  generateRootStudy,
  generateScalePractice,
  generateOpenStringDrill,
  generateScalePositionDrill,
  buildFixedEvents,
  transposeChordSymbol,
  transposeBars,
  resolveProgressionKey,
} = window.BASS_COURSES;

const DEGREE_LABELS = ['R', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'];

const STEP_PRACTICE_SEQUENCES = {
  off: null,
  '3step': ['read', 'fret', 'audio'], // 譜面ー指板ガイドー演奏
  '2fret': ['fret', 'audio'],         // 指板ガイドー演奏
  '2read': ['read', 'audio'],         // 譜面ー演奏
};

const STEP_PHASE_META = {
  read:  { badge: '譜面のみ',   short: '譜面',       showFret: false, playAudio: false, cls: 'phase-read',  tint: 'rgba(251, 191, 36, 0.14)', border: '#fbbf24' },
  fret:  { badge: '指板ガイド', short: '指板ガイド', showFret: true,  playAudio: false, cls: 'phase-fret',  tint: 'rgba(56, 189, 248, 0.14)', border: '#38bdf8' },
  audio: { badge: '演奏',       short: '演奏',       showFret: true,  playAudio: true,  cls: 'phase-audio', tint: 'rgba(52, 211, 153, 0.14)', border: '#34d399' },
};

const STEP_REPEAT_CHOICES = [1, 2, 3, 5, 10];

const PROGRESS_STORAGE_KEY = 'bass-roll-progress-v1';
const COMPLETED_STORAGE_KEY = 'bass-roll-completed-v1';

const state = {
  courseId: 'method',
  itemId: 'open_basic',
  lastItemByCourse: {}, // Remembers last-selected item per course so progress is preserved across sessions!
  completedItems: new Set(), // Independently checked-off curriculum items persisted in localStorage!
  checklistCourseId: 'method',
  difficulty: 'beginner', // Driven by selected curriculum item (beginner | intermediate | advanced)
  jazzFocusId: 'beg_root', // Single-focus Jazz practice theme (auto-set by curriculum, freely overridable)
  keyScaleId: 'C_maj', // User-selected Key & Scale from 24 KEY_SCALES (stays fixed during 新譜ループ!)
  rootMotifCount: 1, // 1 (Root) | 2 (2-note) | 3 (Blues Classic)
  showFretNote: true, // Fretboard Note Name display (C, D, E...) — combinable with showFretDegree!
  showFretDegree: false, // Fretboard Chord Degree display (R, 3, 5, ♭7, 8...) — combinable with showFretNote!
  fretLabelMode: 'note', // Derived alias: 'note' | 'degree' | 'both' | 'none'
  bpm: 78,
  loopMode: 'same', // 'none' (ループOFF) | 'same' (ループON) | 'regen' (ループON＋新譜ON)
  loopRegenPref: false, // Remembers user's 新譜 toggle when toggling ループ OFF/ON
  loopMax: 8,       // Safety stop: 8 rounds by default; 4 rounds for 12+ bar 新譜ループ
  loopCount: 1,
  loopCompleted: false,
  metronome: true,
  metroMode: 'all', // Legacy alias synced to clickBeats
  clickBeats: [true, true, true, true], // Per-beat customizable click ON/OFF for Beats 1..4!
  activeIndicatorBeat: -1, // 0..3 during playback, -1 when stopped
  indicatorCountNum: 0,    // 1..4 during 4-beat count-in, 0 otherwise
  stepEnabled: false,    // Step Practice master ON/OFF switch
  stepCount: 3,          // 1..5 steps; final column audio is ALWAYS fixed ON!
  stepMatrix: [
    { score: true, fret: false, audio: false }, // Step 1 default: 譜読みのみ
    { score: true, fret: true,  audio: false }, // Step 2 default: 譜読み＋指板
    { score: true, fret: true,  audio: false }, // Step 3 (auto audio ON when 3段!)
    { score: true, fret: true,  audio: false }, // Step 4 (auto audio ON when 4段!)
    { score: true, fret: true,  audio: true  }, // Step 5 (auto audio ON when 5段!)
  ],
  stepPattern: '3step',  // Legacy preset alias ('3step' | '2fret' | '2read')
  stepScope: 'single',   // 'single' (単小節練習) | 'full' (通し練習) — strictly mutually exclusive!
  stepSingleBar: 0,      // Target 0-based measure index in 'single' mode
  stepSingleRepeat: 3,   // Repeat sets in 'single' mode: 1 | 2 | 3 | 5 | 10
  stepFullBars: 1,       // Measures per chunk in 'full' mode: 1 | 2 | 4
  stepFullRepeat: 1,     // Repeat sets per chunk in 'full' mode: 1 | 2 | 3 | 5 | 10
  stepStartMeasure: 0,   // Active block start measure index (0-based)
  stepPhaseIdx: 0,       // Current phase index within active sequence
  stepSetCount: 1,       // Current set count (1..repeatTarget)
  showLookahead: true,   // Unified "次を表示" (3 selectable animations: comet | circle | arrow)
  lookaheadStyle: 'comet', // 'comet' (箒星の尾) | 'circle' (円の移動) | 'arrow' (矢印)
  showAllNotes: true,    // Chord Tones (Triangle/Quad polygon + +5F thicker-string mirror)
  showScaleTones: true,  // Subtle background Scale Tones (7 notes of active key)
  showTrail: false,      // Legacy flag (merged into showLookahead "次を表示")

  events: [],
  chords: null,
  keySig: 0,
  activePreferFlat: false,
  activeKeyScale: null,
  activeFretRange: [0, 12],
  activeMaxFret: 12,
  activeStaffOctaveShift: 0,
  activeScalePcs: new Set([0, 2, 4, 5, 7, 9, 11]),
  dynamicSubtitle: '',
  keyScaleBadgeText: 'Cメジャー : C D E F G A B',
  lastNeonRawText: '',
  unitMeasures: 4,
  appendedRounds: 1,
  roundSubtitles: [],
  totalMeasures: 4,
  totalBeats: 16,
  viewStartMeasure: 0, // smoothly animated left edge of sliding window

  isPlaying: false,
  inStandby: true,
  isCountingIn: false,
  countInStartAudioTime: 0,
  countInOffsetBeats: 0,
  countInBeat: 0,
  lastCountInClick: -1,
  countInTargetBeat: 0,
  countInIsNextScore: false,
  playStartAudioTime: 0,
  playOffsetBeats: 0,
  currentBeat: 0,
  lastTriggeredIndex: -1,
  lastClickBeat: -1,
  lastProgressMeasure: -1,

  dot: {
    visible: false,
    x: 0, y: 0,
    fromX: 0, fromY: 0,
    toX: 0, toY: 0,
    animStart: 0,
    animDur: 130,
    color: '#38bdf8',
    stringIdx: 0,
    fret: 0,
    midi: null,
    name: '',
    alts: [],
    attackTime: 0,
    isRest: false,
    isMute: false,
  },
  extraDots: [],
  trailBlobs: [],
  visitedHistory: [],
  ripples: [],
  stringVib: [0, 0, 0, 0],
  previewNote: null,
};

function getCurrentCourse() {
  return COURSES.find(c => c.id === state.courseId) || COURSES[0];
}

function getCurrentItem() {
  const course = getCurrentCourse();
  return course.items.find(it => it.id === state.itemId) || course.items[0];
}

function getActiveMaxFret() {
  const item = getCurrentItem();
  return (item && item.maxFret) ? item.maxFret : MAX_FRET;
}

const MAX_STEP_COUNT = 5;

function clampStepCount(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(MAX_STEP_COUNT, n));
}

function ensureStepMatrixLength() {
  const defaults = [
    { score: true, fret: false, audio: false },
    { score: true, fret: true,  audio: false },
    { score: true, fret: true,  audio: false },
    { score: true, fret: true,  audio: false },
    { score: true, fret: true,  audio: true  },
  ];
  if (!Array.isArray(state.stepMatrix)) {
    state.stepMatrix = defaults.map(c => ({ ...c }));
    return;
  }
  while (state.stepMatrix.length < MAX_STEP_COUNT) {
    state.stepMatrix.push({ ...defaults[state.stepMatrix.length] });
  }
}

function isStepPracticeActive() {
  return Boolean(state.stepEnabled);
}

function getEffectiveStepCell(colIdx) {
  ensureStepMatrixLength();
  const count = clampStepCount(state.stepCount);
  const clamped = Math.max(0, Math.min(count - 1, colIdx));
  const raw = state.stepMatrix[clamped] || { score: true, fret: true, audio: true };
  const isFinal = clamped === count - 1;
  return {
    idx: clamped,
    score: Boolean(raw.score),
    fret: Boolean(raw.fret),
    audio: isFinal ? true : Boolean(raw.audio),
    isFinal,
  };
}

function getStepSequence() {
  if (!state.stepEnabled) return [{ idx: 0, score: true, fret: true, audio: true, isFinal: true }];
  const count = clampStepCount(state.stepCount);
  const seq = [];
  for (let i = 0; i < count; i++) {
    seq.push(getEffectiveStepCell(i));
  }
  return seq;
}

function getActiveStepPhase() {
  if (!isStepPracticeActive()) {
    return { showScore: true, showFret: true, playAudio: true, tint: 'rgba(52, 211, 153, 0.14)', border: '#34d399', badge: '演奏', short: '演奏' };
  }
  const seq = getStepSequence();
  const cell = seq[Math.max(0, Math.min(seq.length - 1, state.stepPhaseIdx))] || seq[0];
  const parts = [];
  if (cell.score) parts.push('譜');
  if (cell.fret) parts.push('指');
  if (cell.audio) parts.push('音');
  const label = parts.length > 0 ? parts.join('+') : '無';
  let tint = 'rgba(251, 191, 36, 0.14)';
  let border = '#fbbf24';
  if (cell.audio) {
    tint = 'rgba(52, 211, 153, 0.14)';
    border = '#34d399';
  } else if (cell.fret) {
    tint = 'rgba(56, 189, 248, 0.14)';
    border = '#38bdf8';
  }
  return {
    showScore: cell.score,
    showFret: cell.fret,
    playAudio: cell.audio,
    tint,
    border,
    badge: label,
    short: label,
  };
}

function getStepBlockBounds() {
  const totalM = Math.max(1, state.totalMeasures || 1);
  if (state.stepScope === 'single') {
    const startM = Math.max(0, Math.min(totalM - 1, state.stepSingleBar || 0));
    const endM = Math.min(totalM, startM + 1);
    return {
      startM,
      endM,
      startBeat: startM * 4,
      endBeat: endM * 4,
      barCount: endM - startM,
    };
  }
  const startM = Math.max(0, Math.min(totalM - 1, state.stepStartMeasure || 0));
  const bars = Math.max(1, state.stepFullBars || 1);
  const endM = Math.min(totalM, startM + bars);
  return {
    startM,
    endM,
    startBeat: startM * 4,
    endBeat: endM * 4,
    barCount: endM - startM,
  };
}

function shouldShowStepStaff() {
  if (!isStepPracticeActive()) return true;
  return getActiveStepPhase().showScore;
}

function shouldShowStepFretboard() {
  if (!isStepPracticeActive()) return true;
  return getActiveStepPhase().showFret;
}

function shouldPlayStepAudio() {
  if (!isStepPracticeActive()) return true;
  return getActiveStepPhase().playAudio;
}

function populateStepSingleBarSelect() {
  const totalM = Math.max(1, state.totalMeasures || 1);
  state.stepSingleBar = Math.max(0, Math.min(totalM - 1, state.stepSingleBar || 0));
  for (const id of ['stepSingleBarSelect', 'indStepSingleBarSelect']) {
    const sel = document.getElementById(id);
    if (!sel) continue;
    sel.innerHTML = '';
    for (let m = 0; m < totalM; m++) {
      const opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = String(m + 1);
      if (m === state.stepSingleBar) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.value = String(state.stepSingleBar);
  }
}

function updateStepPracticeUI() {
  ensureStepMatrixLength();
  const active = isStepPracticeActive();
  const isSingle = state.stepScope === 'single';
  const totalM = Math.max(1, state.totalMeasures || 1);
  state.stepSingleBar = Math.max(0, Math.min(totalM - 1, state.stepSingleBar || 0));
  const stepCount = clampStepCount(state.stepCount);
  state.stepCount = stepCount;

  // Master ON/OFF toggle button (lit/dim state)
  const btnToggle = document.getElementById('btnStepToggle');
  if (btnToggle) {
    btnToggle.classList.toggle('is-on', active);
    btnToggle.setAttribute('aria-pressed', String(active));
  }

  const body = document.getElementById('stepSettingsBody');
  if (body) body.classList.toggle('is-inactive', !active);

  // 1..5段 toggle buttons
  for (let n = 1; n <= MAX_STEP_COUNT; n++) {
    const btnN = document.getElementById(`btnStepCount${n}`);
    if (btnN) {
      btnN.classList.toggle('active', stepCount === n);
      btnN.disabled = !active;
    }
  }

  // Show / hide columns 0..4 in Settings Matrix Table & Performance Mini-Dot Grid
  const rows = ['score', 'fret', 'audio'];
  const summarySteps = [];
  for (let col = 0; col < MAX_STEP_COUNT; col++) {
    const hiddenCol = col >= stepCount;
    const headEl = document.getElementById(`stepColHead${col}`);
    if (headEl) headEl.classList.toggle('is-hidden-col', hiddenCol);
    for (const r of rows) {
      const tdEl = document.getElementById(`stepTd_${r}_${col}`);
      if (tdEl) tdEl.classList.toggle('is-hidden-col', hiddenCol);
    }
    const miniCol = document.getElementById(`indStepCol${col}`);
    if (miniCol) {
      miniCol.classList.toggle('is-hidden-col', hiddenCol);
      miniCol.classList.toggle('is-active-col', active && !hiddenCol && col === Math.min(stepCount - 1, state.stepPhaseIdx));
    }

    const isFinal = col === stepCount - 1;
    const raw = state.stepMatrix[col] || { score: true, fret: true, audio: false };
    const colParts = [];
    for (const row of rows) {
      const isLockedAudio = (row === 'audio' && isFinal);
      const isOn = isLockedAudio ? true : Boolean(raw[row]);
      if (!hiddenCol && isOn) {
        colParts.push(row === 'score' ? '譜' : (row === 'fret' ? '指' : '音'));
      }
      const cellBtn = document.getElementById(`stepCell_${row}_${col}`);
      if (cellBtn) {
        cellBtn.classList.toggle('is-on', isOn);
        cellBtn.classList.toggle('is-locked', isLockedAudio);
        cellBtn.disabled = !active || hiddenCol || isLockedAudio;
        cellBtn.setAttribute('aria-pressed', String(isOn));
        cellBtn.textContent = isLockedAudio ? '◉' : (isOn ? '●' : '○');
      }
      const miniDot = document.getElementById(`indStepDot_${row}_${col}`);
      if (miniDot) {
        miniDot.classList.toggle('is-on', isOn);
      }
    }
    if (!hiddenCol) {
      summarySteps.push(`${col + 1}[${colParts.length ? colParts.join('+') : '無'}]`);
    }
  }

  // Performance-Stage 3x1..3x5 Mini-Dot Indicator & Switch
  const miniSwitch = document.getElementById('indStepMatrix');
  if (miniSwitch) {
    miniSwitch.classList.toggle('is-on', active);
    miniSwitch.setAttribute('aria-pressed', String(active));
    miniSwitch.title = active
      ? `ステップ練習 ON（${stepCount}段：${summarySteps.join(' → ')}）クリックでOFF`
      : `ステップ練習 OFF（${stepCount}段：${summarySteps.join(' → ')}）クリックでON`;
  }
  const miniGrid = document.getElementById('stepMiniGrid');
  if (miniGrid) {
    for (let n = 1; n <= MAX_STEP_COUNT; n++) {
      miniGrid.classList.toggle(`cols-${n}`, stepCount === n);
    }
  }
  const stepCountNumEl = document.getElementById('stepCountNum');
  if (stepCountNumEl) {
    stepCountNumEl.classList.toggle('hidden', !active);
    stepCountNumEl.classList.toggle('is-done', active && Boolean(state.loopCompleted));
    if (active) {
      const target = isSingle ? state.stepSingleRepeat : state.stepFullRepeat;
      const rem = state.loopCompleted ? 0 : Math.max(1, target - state.stepSetCount + 1);
      stepCountNumEl.textContent = String(rem);
    }
  }

  // Performance-Stage Step Scope Indicator & Toggle: 単|[bar]×[rep]回  <->  通|[1,2,4]×[rep]回
  const scopeInd = document.getElementById('stepScopeIndicator');
  if (scopeInd) {
    scopeInd.classList.toggle('is-on', active);
    scopeInd.classList.toggle('is-off', !active);
  }
  const btnIndScope = document.getElementById('btnIndStepScope');
  if (btnIndScope) {
    btnIndScope.textContent = isSingle ? '単' : '通';
    btnIndScope.disabled = !active;
    btnIndScope.classList.toggle('is-on', active);
    btnIndScope.classList.toggle('is-single', isSingle);
    btnIndScope.classList.toggle('is-full', !isSingle);
    btnIndScope.setAttribute('aria-pressed', String(active));
    btnIndScope.title = active
      ? (isSingle ? '現在：単小節練習（クリックで『通：×通し練習』へ切替）' : '現在：×通し練習（クリックで『単：単小節練習』へ切替）')
      : 'ステップ練習をONにすると『単（単小節練習）』⇔『通（×通し練習）』を切り替えられます';
  }
  const indSingleWrap = document.getElementById('indStepSingleWrap');
  const indFullWrap = document.getElementById('indStepFullWrap');
  if (indSingleWrap) indSingleWrap.classList.toggle('hidden', !isSingle);
  if (indFullWrap) indFullWrap.classList.toggle('hidden', isSingle);

  const indSingleBarSel = document.getElementById('indStepSingleBarSelect');
  const indSingleRepSel = document.getElementById('indStepSingleRepeatSelect');
  if (indSingleBarSel) {
    if (indSingleBarSel.children.length !== totalM) populateStepSingleBarSelect();
    indSingleBarSel.value = String(state.stepSingleBar);
    indSingleBarSel.disabled = !active || !isSingle;
  }
  if (indSingleRepSel) {
    indSingleRepSel.value = String(state.stepSingleRepeat);
    indSingleRepSel.disabled = !active || !isSingle;
  }
  const indFullBarsSel = document.getElementById('indStepFullBarsSelect');
  const indFullRepSel = document.getElementById('indStepFullRepeatSelect');
  if (indFullBarsSel) {
    indFullBarsSel.value = String(state.stepFullBars);
    indFullBarsSel.disabled = !active || isSingle;
  }
  if (indFullRepSel) {
    indFullRepSel.value = String(state.stepFullRepeat);
    indFullRepSel.disabled = !active || isSingle;
  }

  // Mutually exclusive scope radios & sub-controls
  const radSingle = document.getElementById('radStepScopeSingle');
  const radFull = document.getElementById('radStepScopeFull');
  if (radSingle) { radSingle.checked = isSingle; radSingle.disabled = !active; }
  if (radFull) { radFull.checked = !isSingle; radFull.disabled = !active; }

  const singleBox = document.getElementById('stepScopeSingleBox');
  const fullBox = document.getElementById('stepScopeFullBox');
  if (singleBox) {
    singleBox.classList.toggle('is-active-scope', active && isSingle);
    singleBox.classList.toggle('is-scope-disabled', !active || !isSingle);
  }
  if (fullBox) {
    fullBox.classList.toggle('is-active-scope', active && !isSingle);
    fullBox.classList.toggle('is-scope-disabled', !active || isSingle);
  }

  // Single-bar controls (enabled ONLY when Step ON && scope === 'single')
  const singleEnabled = active && isSingle;
  const singleBarSel = document.getElementById('stepSingleBarSelect');
  const singleRepSel = document.getElementById('stepSingleRepeatSelect');
  if (singleBarSel) {
    if (singleBarSel.children.length !== totalM) populateStepSingleBarSelect();
    singleBarSel.value = String(state.stepSingleBar);
    singleBarSel.disabled = !singleEnabled;
  }
  if (singleRepSel) {
    singleRepSel.value = String(state.stepSingleRepeat);
    singleRepSel.disabled = !singleEnabled;
  }

  // Full-song controls (enabled ONLY when Step ON && scope === 'full')
  const fullEnabled = active && !isSingle;
  const fullBarsSel = document.getElementById('stepFullBarsSelect');
  const fullRepSel = document.getElementById('stepFullRepeatSelect');
  if (fullBarsSel) {
    fullBarsSel.value = String(state.stepFullBars);
    fullBarsSel.disabled = !fullEnabled;
  }
  if (fullRepSel) {
    fullRepSel.value = String(state.stepFullRepeat);
    fullRepSel.disabled = !fullEnabled;
  }

  const loopGrp = document.getElementById('loopGroup');
  if (loopGrp) loopGrp.classList.toggle('is-step-overridden', active);

  // Neon Bar stays pure musical practice content (no step phase pill inside Neon Bar!)
  syncNeonRightCluster();
  updateLoopStatusBadge();
  updateSettingsSummaryBar();
}

function isRegenLoopActive() {
  if (isStepPracticeActive()) return false;
  return Boolean(state.loopMode === 'regen' && getCurrentItem().kind !== 'fixed');
}

function getEffectiveLoopMax(unitMeasures = state.unitMeasures) {
  return (isRegenLoopActive() && (unitMeasures || 4) >= 12) ? 4 : 8;
}

function getVisibleBarCount(canvasW) {
  let w = canvasW;
  if (!w && typeof staffCanvas !== 'undefined' && staffCanvas && staffCanvas.getBoundingClientRect) {
    w = staffCanvas.getBoundingClientRect().width;
  }
  const hasSixteenths = Array.isArray(state.events) && state.events.some(ev => ev.duration <= 0.26);
  const item = getCurrentItem();
  const isDenseSolo = Boolean(item && item.kind === 'fixed' && hasSixteenths);
  let maxBars = isDenseSolo ? 2 : 4;
  if (w && w < 540) {
    maxBars = 2;
  } else if (w && w < 900 && hasSixteenths) {
    maxBars = 2;
  } else if (w && w < 760) {
    maxBars = Math.min(maxBars, 3);
  }
  return Math.min(maxBars, Math.max(1, state.totalMeasures));
}

function getTargetViewStartMeasure(beat) {
  const visible = getVisibleBarCount();
  if (state.totalMeasures <= visible) return 0;
  if (isStepPracticeActive()) {
    const bounds = getStepBlockBounds();
    return Math.max(0, Math.min(state.totalMeasures - visible, bounds.startM));
  }
  const curM = Math.max(0, Math.floor(Math.max(0, beat) / 4));
  if (visible <= 2) {
    // On narrow mobile (2-bar view), keep current bar on left so the upcoming bar is always visible on the right
    return Math.max(0, Math.min(state.totalMeasures - visible, curM));
  }
  return Math.max(0, Math.min(state.totalMeasures - visible, curM - 1));
}

function saveUserProgress() {
  try {
    const payload = {
      courseId: state.courseId,
      itemId: state.itemId,
      lastItemByCourse: state.lastItemByCourse || {},
      difficulty: state.difficulty,
      keyScaleId: state.keyScaleId,
      jazzFocusId: state.jazzFocusId,
      clickBeats: Array.isArray(state.clickBeats) ? state.clickBeats.slice(0, 4).map(Boolean) : [true, true, true, true],
      showFretNote: Boolean(state.showFretNote),
      showFretDegree: Boolean(state.showFretDegree),
      lookaheadStyle: (state.lookaheadStyle === 'circle' || state.lookaheadStyle === 'arrow') ? state.lookaheadStyle : 'comet',
      stepCount: clampStepCount(state.stepCount),
      stepMatrix: Array.isArray(state.stepMatrix)
        ? state.stepMatrix.slice(0, MAX_STEP_COUNT).map(c => ({ score: Boolean(c.score), fret: Boolean(c.fret), audio: Boolean(c.audio) }))
        : undefined,
    };
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {}
}

function loadUserProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;
    if (saved.lastItemByCourse && typeof saved.lastItemByCourse === 'object') {
      const cleaned = {};
      for (const c of COURSES) {
        const sid = saved.lastItemByCourse[c.id];
        if (sid && c.items.some(it => it.id === sid)) cleaned[c.id] = sid;
      }
      state.lastItemByCourse = cleaned;
    }
    let restoredItem = null;
    const course = COURSES.find(c => c.id === saved.courseId);
    if (course) {
      state.courseId = course.id;
      state.checklistCourseId = course.id;
      const it = course.items.find(x => x.id === saved.itemId)
        || course.items.find(x => x.id === state.lastItemByCourse[course.id])
        || course.items[0];
      if (it) {
        restoredItem = it;
        state.itemId = it.id;
        state.lastItemByCourse[course.id] = it.id;
        if (it.defaultBpm) state.bpm = it.defaultBpm;
        if (it.difficulty) state.difficulty = it.difficulty;
        if (it.defaultFocusId) state.jazzFocusId = it.defaultFocusId;
        if (it.kind === 'root_study') {
          state.rootMotifCount = it.rootOnly ? 1 : (it.defaultMotifCount || 1);
        }
      }
    }
    if (!restoredItem && (saved.difficulty === 'beginner' || saved.difficulty === 'intermediate' || saved.difficulty === 'advanced')) {
      state.difficulty = saved.difficulty;
    }
    if (saved.keyScaleId && KEY_SCALES.some(k => k.id === saved.keyScaleId)) {
      state.keyScaleId = saved.keyScaleId;
    }
    if (saved.jazzFocusId) {
      state.jazzFocusId = resolveAnyJazzFocus(saved.jazzFocusId, state.difficulty);
    }
    if (typeof saved.showFretNote === 'boolean') {
      state.showFretNote = saved.showFretNote;
    }
    if (typeof saved.showFretDegree === 'boolean') {
      state.showFretDegree = saved.showFretDegree;
    }
    if (saved.lookaheadStyle === 'comet' || saved.lookaheadStyle === 'circle' || saved.lookaheadStyle === 'arrow') {
      state.lookaheadStyle = saved.lookaheadStyle;
    }
    if (typeof saved.stepCount === 'number' && saved.stepCount >= 1 && saved.stepCount <= MAX_STEP_COUNT) {
      state.stepCount = clampStepCount(saved.stepCount);
    }
    if (Array.isArray(saved.stepMatrix) && saved.stepMatrix.length >= 1) {
      state.stepMatrix = saved.stepMatrix.slice(0, MAX_STEP_COUNT).map(c => ({
        score: Boolean(c && c.score),
        fret: Boolean(c && c.fret),
        audio: Boolean(c && c.audio),
      }));
      ensureStepMatrixLength();
    }
    syncFretLabelModeFromFlags();
    if (Array.isArray(saved.clickBeats) && saved.clickBeats.length === 4) {
      state.clickBeats = saved.clickBeats.map(Boolean);
      syncLegacyMetroFromClickBeats();
    }
  } catch (_) {}
}

function saveCompletedItems() {
  try {
    const arr = Array.from(state.completedItems || []);
    localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(arr));
  } catch (_) {}
}

function loadCompletedItems() {
  try {
    const raw = localStorage.getItem(COMPLETED_STORAGE_KEY);
    if (!raw) {
      state.completedItems = new Set();
      return;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const validIds = new Set();
      for (const c of COURSES) {
        for (const it of c.items) validIds.add(it.id);
      }
      state.completedItems = new Set(parsed.filter(id => validIds.has(id)));
    }
  } catch (_) {
    state.completedItems = new Set();
  }
}

function isItemCompleted(itemId) {
  return Boolean(state.completedItems && state.completedItems.has(itemId));
}

function getCourseCompletionCounts(course) {
  const total = course.items.length;
  let done = 0;
  for (const it of course.items) {
    if (isItemCompleted(it.id)) done++;
  }
  return { done, total };
}

function getTotalCompletionCounts() {
  let done = 0;
  let total = 0;
  for (const c of COURSES) {
    const r = getCourseCompletionCounts(c);
    done += r.done;
    total += r.total;
  }
  return { done, total };
}

function setItemCompleted(itemId, completed) {
  if (!state.completedItems) state.completedItems = new Set();
  if (completed) state.completedItems.add(itemId);
  else state.completedItems.delete(itemId);
  saveCompletedItems();
  updateCompletionHeaderUI();
  renderItemControls();
  const modal = document.getElementById('checklistModal');
  if (modal && !modal.classList.contains('hidden')) {
    renderChecklistModal();
  }
}

function toggleCurrentItemCompleted() {
  const item = getCurrentItem();
  if (!item) return;
  setItemCompleted(item.id, !isItemCompleted(item.id));
}

function updateCompletionHeaderUI() {
  const item = getCurrentItem();
  const course = getCurrentCourse();
  const doneNow = item ? isItemCompleted(item.id) : false;
  const btnDone = document.getElementById('btnToggleDone');
  if (btnDone) {
    btnDone.classList.toggle('is-completed', doneNow);
    btnDone.textContent = doneNow ? '✓ 履修済' : '☐ 履修';
    btnDone.setAttribute('aria-pressed', String(doneNow));
  }
  const lbl = document.getElementById('checklistProgressLabel');
  if (lbl && course) {
    const counts = getCourseCompletionCounts(course);
    lbl.textContent = `${counts.done}/${counts.total}`;
  }
}

function renderChecklistModal() {
  const overallEl = document.getElementById('checklistOverallSummary');
  const tabsEl = document.getElementById('checklistCourseTabs');
  const fillEl = document.getElementById('checklistProgressFill');
  const textEl = document.getElementById('checklistProgressText');
  const listEl = document.getElementById('checklistItemsContainer');
  if (!tabsEl || !listEl) return;

  const overall = getTotalCompletionCounts();
  const overallPct = overall.total > 0 ? Math.round((overall.done / overall.total) * 100) : 0;
  if (overallEl) {
    overallEl.textContent = `全コース進捗：${overall.done} / ${overall.total}（${overallPct}%）`;
  }

  const activeCourse = COURSES.find(c => c.id === state.checklistCourseId) || getCurrentCourse();
  state.checklistCourseId = activeCourse.id;

  tabsEl.innerHTML = '';
  for (const c of COURSES) {
    const cnt = getCourseCompletionCounts(c);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = c.id === activeCourse.id ? 'checklist-course-tab active' : 'checklist-course-tab';
    btn.textContent = `${c.label} (${cnt.done}/${cnt.total})`;
    btn.addEventListener('click', () => {
      state.checklistCourseId = c.id;
      renderChecklistModal();
    });
    tabsEl.appendChild(btn);
  }

  const cCnt = getCourseCompletionCounts(activeCourse);
  const cPct = cCnt.total > 0 ? Math.round((cCnt.done / cCnt.total) * 100) : 0;
  if (fillEl && fillEl.style) fillEl.style.width = `${cPct}%`;
  if (textEl) textEl.textContent = `${cCnt.done} / ${cCnt.total}（${cPct}%）`;

  // Group items by stage
  const stageOrder = [];
  const stageMap = new Map();
  for (const it of activeCourse.items) {
    const st = it.stage || activeCourse.label;
    if (!stageMap.has(st)) {
      stageMap.set(st, []);
      stageOrder.push(st);
    }
    stageMap.get(st).push(it);
  }

  listEl.innerHTML = '';
  for (const stName of stageOrder) {
    const items = stageMap.get(stName);
    const stDone = items.filter(it => isItemCompleted(it.id)).length;
    const block = document.createElement('div');
    block.className = 'checklist-stage-block';

    const hdr = document.createElement('div');
    hdr.className = 'checklist-stage-header';
    const hdrTitle = document.createElement('span');
    hdrTitle.textContent = stName;
    const hdrCount = document.createElement('span');
    hdrCount.className = 'checklist-stage-count';
    hdrCount.textContent = `${stDone} / ${items.length}`;
    hdr.appendChild(hdrTitle);
    hdr.appendChild(hdrCount);
    block.appendChild(hdr);

    for (const it of items) {
      const done = isItemCompleted(it.id);
      const isCur = it.id === state.itemId;
      const row = document.createElement('div');
      row.className = 'checklist-item-row' + (done ? ' is-done' : '') + (isCur ? ' is-current' : '');

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'checklist-checkbox';
      chk.checked = done;
      chk.setAttribute('aria-label', `${it.label} を履修済みにする`);
      chk.addEventListener('change', (e) => {
        setItemCompleted(it.id, Boolean(e.target.checked));
      });

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'checklist-item-btn';
      jumpBtn.textContent = it.label;
      jumpBtn.title = it.desc || '';
      jumpBtn.addEventListener('click', () => {
        selectItem(it.id);
        closeChecklistModal();
      });

      row.appendChild(chk);
      row.appendChild(jumpBtn);
      if (isCur) {
        const tag = document.createElement('span');
        tag.className = 'checklist-current-tag';
        tag.textContent = '選択中';
        row.appendChild(tag);
      }
      block.appendChild(row);
    }
    listEl.appendChild(block);
  }
}

function openChecklistModal() {
  state.checklistCourseId = state.courseId;
  renderChecklistModal();
  const modal = document.getElementById('checklistModal');
  if (modal) modal.classList.remove('hidden');
}

function closeChecklistModal() {
  const modal = document.getElementById('checklistModal');
  if (modal) modal.classList.add('hidden');
}

function setSettingsDrawerOpen(open) {
  state.settingsDrawerOpen = Boolean(open);
  const drawer = document.getElementById('settingsDrawer');
  const btn = document.getElementById('btnToggleSettings');
  const chev = document.getElementById('summaryChevron');
  if (drawer) drawer.classList.toggle('hidden', !state.settingsDrawerOpen);
  if (btn) btn.setAttribute('aria-expanded', String(state.settingsDrawerOpen));
  if (chev) chev.textContent = state.settingsDrawerOpen ? '▲ 閉じる' : '⚙ ▼';
}

function toggleSettingsDrawer() {
  setSettingsDrawerOpen(!state.settingsDrawerOpen);
}

function updateSettingsSummaryBar() {
  const item = getCurrentItem();
  const textEl = document.getElementById('summaryText');
  const stepChip = document.getElementById('summaryStepChip');
  if (textEl) {
    textEl.textContent = item ? item.label : '';
  }
  const courseSel = document.getElementById('courseSelect');
  if (courseSel && courseSel.value !== state.courseId) {
    courseSel.value = state.courseId;
  }
  if (stepChip) {
    const active = isStepPracticeActive();
    stepChip.classList.toggle('hidden', !active);
    if (active) {
      stepChip.textContent = state.stepScope === 'single'
        ? `ステップON：${state.stepSingleBar + 1}小節目×${state.stepSingleRepeat}回`
        : `ステップON：通し ${state.stepFullBars}小節×${state.stepFullRepeat}回`;
    }
  }
}

function updateMobileStatusBar() {
  updateSettingsSummaryBar();
}

// =========================================================================
// 3. Score Generation, Seamless Lookahead Append & Reset
// =========================================================================
function enrichEvents(rawEvents, fretRange, keySig = 0, preferFlat = false, fingeringOptions = {}, staffOctaveShift = 0) {
  const maxFret = (fingeringOptions && fingeringOptions.maxFret) ? fingeringOptions.maxFret : getActiveMaxFret();
  computeOptimalFingering(rawEvents, fretRange, { ...fingeringOptions, maxFret });
  for (const ev of rawEvents) {
    if (ev.isRest) continue;
    ev.info = midiToInfo(ev.midi, keySig, preferFlat, staffOctaveShift);
    ev.alts = getAllPositionsForMidi(ev.midi, maxFret);
    if (ev.extraNotes && ev.extraNotes.length > 0) {
      for (const ex of ev.extraNotes) {
        ex.info = midiToInfo(ex.midi, keySig, preferFlat, staffOctaveShift);
        ex.alts = getAllPositionsForMidi(ex.midi, maxFret);
      }
    }
  }
  assignDisplayAccidentals(rawEvents, keySig);
  return rawEvents;
}

function resetToStart(options = {}) {
  const { keepStepMeasure = false } = options;
  state.inStandby = true;
  if (!keepStepMeasure) {
    state.stepStartMeasure = 0;
  } else {
    state.stepStartMeasure = Math.max(0, Math.min(Math.max(0, state.totalMeasures - 1), state.stepStartMeasure || 0));
  }
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;

  const stepActive = isStepPracticeActive();
  const bounds = getStepBlockBounds();
  state.viewStartMeasure = stepActive ? getTargetViewStartMeasure(bounds.startBeat) : 0;
  const sb = (stepActive && bounds.startM > 0) ? bounds.startBeat : getCurrentStandbyBeat();
  state.currentBeat = sb;
  state.playOffsetBeats = sb;
  state.lastTriggeredIndex = -1;
  state.lastClickBeat = -1;
  state.trailBlobs = [];
  state.visitedHistory = [];
  state.ripples = [];
  state.previewNote = null;
  state.extraDots = [];

  const firstEvent = stepActive
    ? (state.events.find(e => e.startBeat >= bounds.startBeat - 0.001) || state.events[0])
    : state.events[0];
  const firstNote = stepActive
    ? (state.events.find(e => !e.isRest && e.startBeat >= bounds.startBeat - 0.001) || state.events.find(e => !e.isRest))
    : state.events.find(e => !e.isRest);
  if (firstNote) {
    const pt = getFretXY(firstNote.stringIdx, firstNote.fret);
    state.dot.visible = true;
    state.dot.x = pt.x;
    state.dot.y = pt.y;
    state.dot.fromX = pt.x;
    state.dot.fromY = pt.y;
    state.dot.toX = pt.x;
    state.dot.toY = pt.y;
    state.dot.stringIdx = firstNote.stringIdx;
    state.dot.fret = firstNote.fret;
    state.dot.midi = firstNote.midi;
    state.dot.name = firstNote.info ? firstNote.info.name : '';
    state.dot.alts = firstNote.alts;
    state.dot.color = STRINGS[firstNote.stringIdx].color;
    state.dot.isRest = Boolean(firstEvent && firstEvent.isRest);
    state.dot.isMute = Boolean(firstEvent && firstEvent.isMute);
    if (firstNote.extraNotes && firstNote.extraNotes.length > 0 && !state.dot.isRest) {
      state.extraDots = firstNote.extraNotes.map(ex => {
        const ept = getFretXY(ex.stringIdx, ex.fret);
        return {
          x: ept.x, y: ept.y,
          fromX: ept.x, fromY: ept.y,
          toX: ept.x, toY: ept.y,
          animStart: 0, animDur: 130, attackTime: 0,
          stringIdx: ex.stringIdx,
          fret: ex.fret,
          midi: ex.midi,
          name: ex.info ? ex.info.name : '',
          color: STRINGS[ex.stringIdx].color,
        };
      });
    }
  }
  updateStepPracticeUI();
  updateBeatIndicator(stepActive ? bounds.startBeat : 0);
  updateMeasureProgressUI(stepActive ? bounds.startM : 0, true);
}

function updateKeyScaleBadge(item, activeKeyScale) {
  let text = '';
  if (item.id === 'open_basic' || item.id === 'open_move') {
    text = '開放弦 : E A D G';
  } else {
    const ks = activeKeyScale || getKeyScaleById(state.keyScaleId);
    if (item.kind === 'fixed') {
      const mf = item.maxFret || 21;
      text = `${ks.label}（固定・${mf}F） : ${ks.scaleNotes.join(' ')}`;
    } else if (item.studyType === 'blues12') {
      const rootName = ks.scaleNotes[0];
      text = `${rootName}7 ブルース : ${ks.scaleNotes.join(' ')}`;
    } else {
      text = `${ks.label} : ${ks.scaleNotes.join(' ')}`;
    }
  }
  state.keyScaleBadgeText = text;
  const badge = document.getElementById('keyScaleBadge');
  if (badge) badge.textContent = text;
}

function buildSingleScoreChunk(item) {
  const isBeginner = state.difficulty === 'beginner';
  let rawEvents;
  let chords = null;
  let totalMeasures = 4;
  let keySig = item.keySig || 0;
  let preferFlat = Boolean(item.preferFlat);
  let maxFret = item.maxFret || MAX_FRET;
  let staffOctaveShift = item.staffOctaveShift || 0;
  let fretRange = item.fretRange || [0, maxFret];
  let fingeringOptions = { maxFret };
  let activeKeyScale = getKeyScaleById(state.keyScaleId);
  let dynamicSubtitle = '';

  if (item.kind === 'drill') {
    totalMeasures = 4;
    const res = generateOpenStringDrill(item, state.difficulty);
    chords = null;
    dynamicSubtitle = res.subtitle;
    keySig = 0;
    preferFlat = false;
    activeKeyScale = getKeyScaleById('C_maj');
    rawEvents = res.events;
  } else if (item.kind === 'scale_drill') {
    const res = generateScalePositionDrill(item, state.keyScaleId, state.difficulty);
    totalMeasures = res.chords.length;
    chords = res.chords.slice();
    dynamicSubtitle = res.subtitle;
    keySig = res.keySig;
    preferFlat = res.preferFlat;
    activeKeyScale = res.keyScale;
    fretRange = res.fretRange;
    fingeringOptions = { ...(res.fingeringOptions || {}), maxFret };
    rawEvents = res.events;
  } else if (item.kind === 'scale_practice') {
    const res = generateScalePractice(item, state.keyScaleId, state.difficulty);
    totalMeasures = res.chords.length;
    chords = res.chords.slice();
    dynamicSubtitle = res.subtitle;
    keySig = res.keySig;
    preferFlat = res.preferFlat;
    activeKeyScale = res.keyScale;
    fretRange = res.fretRange;
    fingeringOptions = { ...(res.fingeringOptions || {}), maxFret };
    rawEvents = res.events;
  } else if (item.kind === 'root_study') {
    const res = generateRootStudy(item, state.rootMotifCount, state.keyScaleId, state.difficulty);
    totalMeasures = res.chords.length;
    chords = res.chords.slice();
    dynamicSubtitle = res.subtitle;
    keySig = res.keySig;
    preferFlat = res.preferFlat;
    activeKeyScale = res.keyScale;
    fretRange = res.fretRange;
    fingeringOptions = { ...(res.fingeringOptions || {}), maxFret };
    rawEvents = res.events;
  } else if (item.kind === 'progression') {
    const resolved = resolveProgressionKey(item, state.keyScaleId);
    const activeChords = resolved.chords;
    totalMeasures = activeChords.length;
    chords = activeChords.slice();
    keySig = resolved.keySig;
    preferFlat = resolved.preferFlat;
    activeKeyScale = resolved.keyScale;
    state.jazzFocusId = resolveAnyJazzFocus(state.jazzFocusId, state.difficulty);
    const res = generateJazzWalkingEvents(activeChords, state.difficulty, item.id, state.jazzFocusId);
    rawEvents = res.events;
    fingeringOptions = { ...(res.fingeringOptions || { allowedStrings: [0, 1, 2, 3], avoidOpenStrings: true }), maxFret };
    // Avoid duplicating the lesson title already shown in the top summary bar — show only the pattern/technique meaning!
    dynamicSubtitle = res.motifLabel || '';
  } else {
    // Classical Course: Always use each piece's optimal Fixed Key & extended 21F/24F fretboard (ignore keySelect & difficulty!)
    totalMeasures = item.bars.length;
    const shift = item.fixedShift || 0;
    keySig = item.keySig || 0;
    preferFlat = Boolean(item.preferFlat);
    activeKeyScale = item.fixedKeyId
      ? getKeyScaleById(item.fixedKeyId)
      : getKeyScaleBySig(keySig, false);
    fretRange = item.fretRange || [0, maxFret];
    fingeringOptions = {
      maxFret,
      minDoubleStopFret: item.minDoubleStopFret || 0,
      doubleStopStrings: item.doubleStopStrings || null,
    };
    chords = item.chords
      ? (shift ? item.chords.map(c => transposeChordSymbol(c, shift, preferFlat)) : item.chords.slice())
      : null;
    // Piece title is already shown in the top summary bar -> Neon Bar shows key/scale + musical description without duplicating title!
    dynamicSubtitle = item.desc || '';
    rawEvents = buildFixedEvents(shift ? transposeBars(item.bars, shift) : item.bars);
  }

  return {
    rawEvents,
    chords,
    totalMeasures,
    keySig,
    preferFlat,
    activeKeyScale,
    fretRange,
    maxFret,
    staffOctaveShift,
    fingeringOptions,
    dynamicSubtitle,
  };
}

// Append the next freshly generated score onto the end of the current timeline
// so 新譜ループ scrolls smoothly forward and the player can always sight-read upcoming bars in advance!
function appendNextScoreChunk() {
  if (!isRegenLoopActive()) return false;
  if (state.appendedRounds >= state.loopMax) return false;

  const item = getCurrentItem();
  const chunk = buildSingleScoreChunk(item);
  const enriched = enrichEvents(chunk.rawEvents, chunk.fretRange, chunk.keySig, chunk.preferFlat, chunk.fingeringOptions, chunk.staffOctaveShift);
  const beatOffset = state.totalMeasures * 4;
  for (const ev of enriched) {
    ev.startBeat += beatOffset;
  }

  state.events.push(...enriched);
  if (state.chords && chunk.chords) {
    state.chords.push(...chunk.chords);
  }
  state.totalMeasures += chunk.totalMeasures;
  state.totalBeats = state.totalMeasures * 4;
  state.appendedRounds += 1;
  state.roundSubtitles.push(chunk.dynamicSubtitle || item.desc);

  if (state.activeScalePcs) {
    for (const ev of enriched) {
      if (!ev.isRest && ev.info) state.activeScalePcs.add(ev.info.pc);
    }
  }
  buildMeasureProgressUI();
  const activeM = Math.max(0, Math.min(state.totalMeasures - 1, Math.floor(Math.max(0, state.currentBeat) / 4)));
  updateMeasureProgressUI(activeM, true);
  return true;
}

function trimToSingleRound() {
  if (state.appendedRounds <= 1) return;
  const unitM = Math.max(1, state.unitMeasures || 4);
  const unitBeats = unitM * 4;
  state.events = state.events.filter(ev => ev.startBeat < unitBeats - 0.001);
  if (state.chords) {
    state.chords = state.chords.slice(0, unitM);
  }
  state.totalMeasures = unitM;
  state.totalBeats = unitBeats;
  state.appendedRounds = 1;
  state.roundSubtitles = state.roundSubtitles.slice(0, 1);
  if (state.currentBeat >= unitBeats) {
    state.currentBeat = state.currentBeat % unitBeats;
    state.playOffsetBeats = state.currentBeat;
    state.playStartAudioTime = getClockSec();
    state.lastTriggeredIndex = -1;
    state.lastClickBeat = -1;
  }
  state.viewStartMeasure = getTargetViewStartMeasure(Math.max(0, state.currentBeat));
  buildMeasureProgressUI();
  updateMeasureProgressUI(Math.floor(Math.max(0, state.currentBeat) / 4), true);
}

let neonFlashTimer = null;

// Performance-Stage Loop Indicator & Switch: 数 | R | 新 (countdown number ONLY + clickable R/新 switches!)
function updateLoopStatusBadge() {
  const item = getCurrentItem();
  const isFixed = item && item.kind === 'fixed';
  const stepActive = isStepPracticeActive();
  const isLoopOn = state.loopMode !== 'none';
  const canRegen = isLoopOn && !isFixed;
  const isRegenOn = canRegen && state.loopMode === 'regen';

  const grp = document.getElementById('loopIndicators');
  if (grp) grp.classList.toggle('is-step-overridden', stepActive);

  const numEl = document.getElementById('loopCountNum');
  if (numEl) {
    numEl.classList.remove('is-off', 'is-regen', 'is-done');
    if (!isLoopOn) {
      numEl.classList.add('is-off');
      numEl.textContent = '-';
    } else {
      const remaining = state.loopCompleted ? 0 : Math.max(1, state.loopMax - state.loopCount + 1);
      numEl.textContent = String(remaining);
      if (state.loopCompleted) numEl.classList.add('is-done');
      else if (isRegenOn) numEl.classList.add('is-regen');
    }
  }

  const btnR = document.getElementById('indLoopR');
  if (btnR) {
    btnR.classList.toggle('is-on', isLoopOn);
    btnR.setAttribute('aria-pressed', String(isLoopOn));
  }

  const btnNew = document.getElementById('indLoopNew');
  if (btnNew) {
    btnNew.disabled = !canRegen;
    btnNew.classList.toggle('is-on', isRegenOn);
    btnNew.setAttribute('aria-pressed', String(isRegenOn));
    btnNew.title = isFixed
      ? '原曲固定スコアでは新譜ループは使用できません'
      : (!isLoopOn ? '「ル」（ループ）をONにすると有効になります' : '新譜ループ ON/OFF（1周ごとに同じキーで新譜へ更新）');
  }
}

// Neon Bar displays ONLY what the player is practicing (Key/Scale, Rhythm/Degree code, Groove/Theme, Roman-Numeral Progression / Piece Title).
// NO bar/beat location, NO loop counter, NO abstract difficulty/No.XX numbers!
function buildNeonSegments(rawText) {
  const segs = [];
  if (state.keyScaleBadgeText) {
    segs.push({ cls: 'nt-key', text: state.keyScaleBadgeText });
  }

  const trimmed = String(rawText || '').trim();
  if (trimmed) {
    const parts = trimmed.split(' ・ ').map(s => s.trim()).filter(Boolean);
    const totalParts = parts.length;
    for (let idx = 0; idx < totalParts; idx++) {
      let part = parts[idx];
      // Strip any non-musical level/index prefixes ("初級 No.10", "No.15", "#3/7")
      part = part
        .replace(/^(?:初級|中級|上級)(?:\s*No\.\d+)?\s*/g, '')
        .replace(/^No\.\d+\s*/g, '')
        .replace(/^#\d+\/\d+\s*/g, '')
        .trim();
      if (!part) continue;

      // Extract any bracketed rhythm/degree code "[R__x8___]"
      const codeMatch = part.match(/^(.*?)(\[[^\]]+\])(.*)$/);
      if (codeMatch) {
        const before = codeMatch[1].trim();
        const code = codeMatch[2].trim();
        const after = codeMatch[3].trim();
        if (before) segs.push({ cls: 'nt-desc', text: before });
        segs.push({ cls: 'nt-code', text: code });
        if (after) segs.push({ cls: 'nt-desc', text: after });
        continue;
      }
      // Classify remaining segment: final progression/piece title -> pink (nt-prog); groove/theme -> white (nt-desc)
      if (totalParts >= 2 && idx === totalParts - 1) {
        segs.push({ cls: 'nt-prog', text: part });
      } else {
        segs.push({ cls: 'nt-desc', text: part });
      }
    }
  }

  return segs;
}

function renderNeonSegmentsInto(container, segs) {
  if (!container) return;
  container.innerHTML = '';
  for (let i = 0; i < segs.length; i++) {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'nt-sep';
      sep.textContent = '・';
      container.appendChild(sep);
    }
    const sp = document.createElement('span');
    sp.className = segs[i].cls;
    sp.textContent = segs[i].text;
    container.appendChild(sp);
  }
}

function updateNeonTickerMarquee(segsArg) {
  const bar = document.getElementById('neonStatusBar');
  const viewport = document.getElementById('neonTickerViewport');
  const track = document.getElementById('neonTickerTrack');
  const mainEl = document.getElementById('lessonBadge');
  const cloneEl = document.getElementById('lessonBadgeClone');
  if (!bar || !viewport || !track || !mainEl) return;

  const segs = segsArg || buildNeonSegments(state.lastNeonRawText);

  // Temporarily remove marquee to measure natural single-copy width accurately
  bar.classList.remove('is-marquee');
  if (cloneEl) {
    cloneEl.innerHTML = '';
  }

  const plainText = segs.map(s => s.text).join(' ・ ');
  const vpW = viewport.clientWidth || (viewport.getBoundingClientRect ? viewport.getBoundingClientRect().width : 0);
  const txtW = mainEl.scrollWidth || (mainEl.getBoundingClientRect ? mainEl.getBoundingClientRect().width : 0);

  if (plainText && vpW > 40 && txtW > vpW - 6) {
    if (cloneEl) {
      renderNeonSegmentsInto(cloneEl, segs);
    }
    // Smooth, steady reading speed (~52px/sec) regardless of string length
    const durSec = Math.max(8, Math.min(36, (txtW + 32) / 52));
    if (track.style && typeof track.style.setProperty === 'function') {
      track.style.setProperty('--marquee-dur', `${durSec.toFixed(1)}s`);
    }
    bar.classList.add('is-marquee');
  }
}

function setLessonBanner(text, options = {}) {
  const mainEl = document.getElementById('lessonBadge');
  const bar = document.getElementById('neonStatusBar');
  state.lastNeonRawText = text || '';
  const segs = buildNeonSegments(state.lastNeonRawText);
  if (mainEl) {
    renderNeonSegmentsInto(mainEl, segs);
  }
  updateNeonTickerMarquee(segs);
  if (options && options.flash && bar) {
    bar.classList.remove('is-flash');
    if (neonFlashTimer && typeof clearTimeout === 'function') clearTimeout(neonFlashTimer);
    bar.classList.add('is-flash');
    if (typeof setTimeout === 'function') {
      neonFlashTimer = setTimeout(() => {
        bar.classList.remove('is-flash');
        neonFlashTimer = null;
      }, 520);
    }
  }
}

function refreshNeonLoopStatus(flash = false) {
  updateLoopStatusBadge();
  if (flash) {
    setLessonBanner(state.lastNeonRawText || state.dynamicSubtitle || '', { flash: true });
  }
}

function generateScore() {
  const item = getCurrentItem();
  const chunk = buildSingleScoreChunk(item);

  state.unitMeasures = chunk.totalMeasures;
  state.loopMax = getEffectiveLoopMax(chunk.totalMeasures);
  state.appendedRounds = 1;
  state.totalMeasures = chunk.totalMeasures;
  state.chords = chunk.chords;
  state.keySig = chunk.keySig;
  state.activePreferFlat = chunk.preferFlat;
  state.activeKeyScale = chunk.activeKeyScale;
  state.activeFretRange = chunk.fretRange;
  state.activeMaxFret = chunk.maxFret || MAX_FRET;
  state.activeStaffOctaveShift = chunk.staffOctaveShift || 0;
  state.dynamicSubtitle = chunk.dynamicSubtitle;
  state.roundSubtitles = [chunk.dynamicSubtitle || item.desc];
  state.events = enrichEvents(chunk.rawEvents, chunk.fretRange, chunk.keySig, chunk.preferFlat, chunk.fingeringOptions, chunk.staffOctaveShift);
  state.totalBeats = state.totalMeasures * 4;

  // Update prominent fixed-height Key & 7-Note Scale badge above staff
  updateKeyScaleBadge(item, chunk.activeKeyScale);

  // Build scale pitch-class set
  if (item.id === 'open_basic' || item.id === 'open_move') {
    state.activeScalePcs = new Set(item.allowedMidis.map(m => ((m % 12) + 12) % 12));
  } else {
    const pcs = getKeyScalePcs(chunk.keySig);
    for (const ev of state.events) {
      if (!ev.isRest && ev.info) pcs.add(ev.info.pc);
    }
    state.activeScalePcs = pcs;
  }

  setLessonBanner(state.dynamicSubtitle || item.desc);

  // In 新譜ループ mode, pre-append round #2 right away so the player can sight-read
  // the incoming new score smoothly as bars scroll forward!
  if (isRegenLoopActive()) {
    appendNextScoreChunk();
  } else {
    buildMeasureProgressUI();
  }

  // Rebuild single-bar dropdown to match new score's total measure count
  populateStepSingleBarSelect();

  updateMobileStatusBar(0);
  resetToStart({ keepStepMeasure: isStepPracticeActive() && state.stepScope === 'single' });
}

// =========================================================================
// 4. Web Audio Bass Synthesizer (90% True Note Sustain) + Ghost Mute + Metronome
// =========================================================================
let audioCtx = null;
let activeBassVoice = null;
let activeBassVoices = [];

// Monotonic high-precision clock (seconds) — never freezes even on Windows PCs
// where AudioContext.currentTime stays at 0 (no audio output device, WASAPI suspend, etc.)
function getClockSec() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() / 1000;
  }
  return Date.now() / 1000;
}

function ensureAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      const p = audioCtx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    return audioCtx;
  } catch (_) {
    return null;
  }
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function stopActiveBassVoice(roleFilter = null) {
  if (!audioCtx) {
    if (!roleFilter) { activeBassVoices = []; activeBassVoice = null; }
    return;
  }
  const toStop = roleFilter
    ? activeBassVoices.filter(v => v.role === roleFilter)
    : activeBassVoices.slice();
  activeBassVoices = roleFilter
    ? activeBassVoices.filter(v => v.role !== roleFilter)
    : [];
  activeBassVoice = activeBassVoices.length > 0 ? activeBassVoices[0] : null;
  if (toStop.length === 0) return;

  try {
    const now = audioCtx.currentTime;
    for (const v of toStop) {
      const { amp, oscs } = v;
      amp.gain.cancelScheduledValues(now);
      amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), now);
      amp.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);
      for (const o of oscs) {
        o.stop(now + 0.03);
      }
    }
  } catch (_) {}
}

function playBassNote(midi, fullDurationSec = 0.5, options = {}) {
  const { keepExisting = false, gainScale = 1.0, role = 'melody', isChordVoice = false } = options;
  const ctx = ensureAudio();
  if (!ctx || ctx.state === 'closed') return;
  if (!keepExisting) {
    stopActiveBassVoice();
  }

  try {
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    const fullDur = Math.max(0.12, Math.min(fullDurationSec, 12.0));
    const isLongNote = fullDur >= 1.2;
    const gateDur = fullDur * (isLongNote ? 0.97 : 0.91);
    const releaseSec = Math.min(0.06, Math.max(0.02, fullDur * 0.05));
    const decayEnd = Math.min(isLongNote ? 0.16 : 0.12, gateDur * 0.35);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, now);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(freq * 2, now);

    // For 2-note chord voices, tame sawtooth overtones slightly so high-position harmonies sing clearly without buzz
    const g1 = ctx.createGain();
    g1.gain.value = isChordVoice ? 0.72 : 0.65;
    const g2 = ctx.createGain();
    g2.gain.value = isChordVoice ? 0.16 : 0.26;
    const gSub = ctx.createGain();
    gSub.gain.value = isChordVoice ? 0.12 : 0.14;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = isChordVoice ? 0.9 : 1.5;
    filter.frequency.setValueAtTime(Math.min(isChordVoice ? 2200 : 1800, freq * (isChordVoice ? 12 : 14)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * (isChordVoice ? 4.6 : 4.2)), now + Math.min(0.18, gateDur));
    if (gateDur > 0.20) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(200, freq * (isLongNote ? 3.4 : 3.0)), now + gateDur);
    }

    const gs = Math.max(0.25, Math.min(1.0, gainScale));
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(0.58 * gs, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.43 * gs, now + decayEnd);
    if (gateDur > decayEnd + 0.01) {
      amp.gain.exponentialRampToValueAtTime((isLongNote ? 0.35 : 0.30) * gs, now + gateDur);
    }
    amp.gain.exponentialRampToValueAtTime(0.0006, now + gateDur + releaseSec);

    osc1.connect(g1).connect(filter);
    osc2.connect(g2).connect(filter);
    oscSub.connect(gSub).connect(filter);
    if (isChordVoice && typeof ctx.createBiquadFilter === 'function') {
      // Gentle highpass to prevent low-mid mud when two strings resonate together
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(110, now);
      filter.connect(hp).connect(amp).connect(ctx.destination);
    } else {
      filter.connect(amp).connect(ctx.destination);
    }

    osc1.start(now);
    osc2.start(now);
    oscSub.start(now);
    const stopAt = now + gateDur + releaseSec + 0.02;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    oscSub.stop(stopAt);

    const voice = { amp, oscs: [osc1, osc2, oscSub], role, midi };
    activeBassVoices.push(voice);
    activeBassVoice = voice;
    osc1.onended = () => {
      activeBassVoices = activeBassVoices.filter(v => v !== voice);
      activeBassVoice = activeBassVoices.length > 0 ? activeBassVoices[0] : null;
    };
  } catch (_) {}
}

function playEventAudio(ev, beatsPerSec, { isSequentialTie = false } = {}) {
  const hasExtra = Boolean(ev.extraNotes && ev.extraNotes.length > 0);
  if (!hasExtra) {
    if (ev.tieFromPrev && isSequentialTie && activeBassVoice) return;
    // If a pedal bass note is ringing smoothly underneath a single-note melody step, only replace the melody voice!
    const hasRingingBass = activeBassVoices.some(v => v.role === 'bass');
    const fullNoteSec = (ev.sustainBeats || ev.duration) / beatsPerSec;
    if (hasRingingBass) {
      stopActiveBassVoice('melody');
      playBassNote(ev.midi, fullNoteSec, { keepExisting: true, gainScale: 0.78, role: 'melody' });
    } else {
      playBassNote(ev.midi, fullNoteSec, { keepExisting: false, gainScale: 1.0, role: 'melody' });
    }
    return;
  }

  // Double-stop / Polyphony (2 simultaneous notes: high-position harmony + upper melody)
  const melodyKeep = Boolean(ev.melodyTie && isSequentialTie && activeBassVoices.some(v => v.role === 'melody'));
  if (melodyKeep) {
    // Keep upper melody ringing seamlessly while plucking ONLY the moving harmony/bass note!
    stopActiveBassVoice('bass');
    for (const ex of ev.extraNotes) {
      const exSec = (ex.sustainBeats || ev.duration) / beatsPerSec;
      playBassNote(ex.midi, exSec, { keepExisting: true, gainScale: 0.66, role: 'bass', isChordVoice: true });
    }
  } else {
    stopActiveBassVoice();
    const melSec = (ev.sustainBeats || ev.duration) / beatsPerSec;
    playBassNote(ev.midi, melSec, { keepExisting: true, gainScale: 0.78, role: 'melody', isChordVoice: true });
    for (const ex of ev.extraNotes) {
      const exSec = (ex.sustainBeats || ev.duration) / beatsPerSec;
      playBassNote(ex.midi, exSec, { keepExisting: true, gainScale: 0.66, role: 'bass', isChordVoice: true });
    }
  }
}

// Percussive electric bass ghost/muted note ("×" thump)
function playBassMute() {
  const ctx = ensureAudio();
  if (!ctx || ctx.state === 'closed') return;
  stopActiveBassVoice();
  try {
    const now = ctx.currentTime;

    // Low damped string thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.38, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch (_) {}
}

function playClick(isAccent, force = false) {
  if (!force && !state.metronome) return;
  const ctx = ensureAudio();
  if (!ctx || ctx.state === 'closed') return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isAccent ? 1150 : 760, now);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 600 : 420, now + 0.035);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(isAccent ? 0.18 : 0.10, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  } catch (_) {}
}

// =========================================================================
// 5. Theme Helper for Canvas
// =========================================================================
function getThemeColors() {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const cs = getComputedStyle(document.documentElement);
  const fg = cs.getPropertyValue('--fg').trim() || (isLight ? '#111827' : '#f3f4f6');
  const muted = cs.getPropertyValue('--muted').trim() || (isLight ? '#6b7280' : '#9ca3af');
  const primary = cs.getPropertyValue('--primary').trim() || '#3b82f6';
  const amber = cs.getPropertyValue('--accent-amber').trim() || '#f59e0b';
  return {
    isLight,
    fg,
    muted,
    primary,
    amber,
    staffLine: isLight ? 'rgba(17,24,39,0.28)' : 'rgba(243,244,246,0.28)',
    barLine: isLight ? 'rgba(17,24,39,0.45)' : 'rgba(243,244,246,0.45)',
    beatGrid: isLight ? 'rgba(17,24,39,0.055)' : 'rgba(243,244,246,0.055)',
    focusMeasureBg: isLight ? 'rgba(37,99,235,0.075)' : 'rgba(59,130,246,0.10)',
    woodBg: isLight ? '#f4ede4' : '#1c1917',
    woodBgAlt: isLight ? '#ece2d4' : '#26211e',
    fretWire: isLight ? 'rgba(100,85,70,0.42)' : 'rgba(231,222,210,0.26)',
    inlay: isLight ? 'rgba(120,100,80,0.24)' : 'rgba(255,255,255,0.16)',
    stringMetal: isLight ? 'rgba(60,55,50,0.58)' : 'rgba(220,215,210,0.50)',
    zoneFill: isLight ? 'rgba(37,99,235,0.07)' : 'rgba(96,165,250,0.09)',
    zoneStroke: isLight ? 'rgba(37,99,235,0.35)' : 'rgba(96,165,250,0.38)',
    playhead: '#ef4444',
  };
}

function hexAlpha(color, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  if (!color) return `rgba(128,128,128,${a.toFixed(3)})`;
  if (color.startsWith('#') && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a.toFixed(3)})`;
  }
  const rgbMatch = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]},${rgbMatch[2]},${rgbMatch[3]},${a.toFixed(3)})`;
  }
  const pct = (a * 100).toFixed(1);
  return `color-mix(in srgb, ${color} ${pct}%, transparent)`;
}

// =========================================================================
// 6. Staff Canvas Renderer (Bass Clef + 4-Bar Sliding Window + Chords)
// =========================================================================
const staffCanvas = document.getElementById('staffCanvas');
const staffCtx = staffCanvas.getContext('2d');

function getStaffLayout(w, h) {
  const visibleBars = getVisibleBarCount(w);
  const isCompactH = h < 150;
  const isNarrow = w < 540;
  const hasHighLedger = Array.isArray(state.events) && state.events.some(ev => !ev.isRest && ev.info && ev.info.staffStep >= 11);
  const hasVeryHighAndLow = Array.isArray(state.events)
    && state.events.some(ev => !ev.isRest && ev.info && ev.info.staffStep >= 13)
    && state.events.some(ev => !ev.isRest && ev.extraNotes && ev.extraNotes.some(ex => ex.info && ex.info.staffStep <= 0));
  const lineGap = hasVeryHighAndLow
    ? (isCompactH ? 7.8 : 9.4)
    : (hasHighLedger ? (isCompactH ? 8.6 : 10.8) : (isCompactH ? 10.2 : 12.5));
  const topLineY = hasVeryHighAndLow
    ? Math.round(h * (isCompactH ? 0.43 : 0.43))
    : (hasHighLedger ? Math.round(h * (isCompactH ? 0.41 : 0.42)) : Math.round(h * (isCompactH ? 0.30 : 0.32)));
  const bottomLineY = topLineY + lineGap * 4;
  // Standard music engraving order: Bass Clef (x=24..55) -> Key Signature -> Time Signature (4/4)
  const keySigCount = Math.abs(state.keySig || 0);
  const keySigStartX = isNarrow ? 54 : 63;
  const keySigStepX = isNarrow ? 8.5 : 10;
  const keySigWidth = keySigCount > 0 ? (keySigCount * keySigStepX + 5) : 0;
  const timeSigX = keySigCount > 0 ? Math.round(keySigStartX + keySigWidth + (isNarrow ? 9 : 11)) : (isNarrow ? 64 : 74);
  const musicStartX = Math.max(timeSigX + (isNarrow ? 24 : 32), Math.round(w * (isNarrow ? 0.14 : 0.105)));
  const rightPad = isNarrow ? 10 : 24;
  const gridW = Math.max(160, w - musicStartX - rightPad);
  const measureW = gridW / visibleBars;
  const measurePadL = Math.min(22, Math.max(13, Math.round(measureW * 0.085)));
  const measurePadR = isNarrow ? 5 : 8;
  const innerW = Math.max(48, measureW - measurePadL - measurePadR);
  const innerBeatPx = innerW / 4;
  const firstBeatX = musicStartX + measurePadL;
  const standbyX = Math.round(((timeSigX + 8) + (firstBeatX - 10)) * 0.5);
  const standbyBeat = -(firstBeatX - standbyX) / innerBeatPx;
  return {
    visibleBars,
    lineGap, topLineY, bottomLineY,
    keySigStartX, keySigStepX, timeSigX,
    musicStartX, firstBeatX, gridW, measureW,
    measurePadL, measurePadR, innerW, innerBeatPx,
    standbyX, standbyBeat,
  };
}

function beatToX(globalBeat, layout) {
  const { musicStartX, measureW, measurePadL, innerW, innerBeatPx } = layout;
  const viewOrigin = state.viewStartMeasure;

  if (globalBeat < 0) {
    const bar0Left = musicStartX - viewOrigin * measureW;
    return bar0Left + measurePadL + globalBeat * innerBeatPx;
  }
  if (globalBeat >= state.totalBeats) {
    return musicStartX + (state.totalMeasures - viewOrigin) * measureW;
  }

  const m = Math.floor(globalBeat / 4);
  const b = globalBeat - m * 4;
  const barLeft = musicStartX + (m - viewOrigin) * measureW;

  if (b <= 3.75) {
    return barLeft + measurePadL + (b / 4) * innerW;
  }
  const x375 = barLeft + measurePadL + (3.75 / 4) * innerW;
  const xEnd = (m < state.totalMeasures - 1)
    ? (musicStartX + (m + 1 - viewOrigin) * measureW + measurePadL)
    : (musicStartX + (state.totalMeasures - viewOrigin) * measureW);
  const t = (b - 3.75) / 0.25;
  return x375 + (xEnd - x375) * t;
}

function xToBeat(x, layout) {
  const { musicStartX, measureW, measurePadL, innerW, visibleBars } = layout;
  const maxX = musicStartX + visibleBars * measureW - 0.1;
  const clampedX = Math.max(musicStartX, Math.min(maxX, x));
  const relM = Math.floor((clampedX - musicStartX) / measureW);
  const m = Math.max(0, Math.min(state.totalMeasures - 1, Math.round(state.viewStartMeasure) + relM));
  const localX = clampedX - (musicStartX + relM * measureW) - measurePadL;
  const b = Math.max(0, Math.min(3.99, (localX / innerW) * 4));
  return m * 4 + b;
}

function getCurrentStandbyBeat() {
  const rect = staffCanvas.getBoundingClientRect();
  const layout = getStaffLayout(rect.width || 800, rect.height || 172);
  return layout.standbyBeat;
}

function stepToY(step, layout) {
  return layout.bottomLineY - step * (layout.lineGap / 2);
}

function drawBassClef(ctx, x, layout, color) {
  const g = layout.lineGap;
  const fLineY = layout.topLineY + g;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.arc(x + 6, fLineY, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(x + 4, fLineY);
  ctx.bezierCurveTo(
    x - 1, fLineY - g * 1.15,
    x + g * 1.75, fLineY - g * 1.35,
    x + g * 1.65, fLineY + g * 0.25
  );
  ctx.bezierCurveTo(
    x + g * 1.55, fLineY + g * 1.55,
    x + g * 0.45, fLineY + g * 2.45,
    x - 2, fLineY + g * 2.85
  );
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + g * 2.25, fLineY - g * 0.48, 2.5, 0, Math.PI * 2);
  ctx.arc(x + g * 2.25, fLineY + g * 0.48, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKeySignature(ctx, keySig, layout, color) {
  if (!keySig) return;
  const isSharp = keySig > 0;
  const count = Math.min(7, Math.abs(keySig));
  const steps = isSharp ? BASS_SHARP_STEPS : BASS_FLAT_STEPS;
  const glyph = isSharp ? '♯' : '♭';
  const yOffset = isSharp ? 0.5 : -2.2;

  ctx.save();
  ctx.fillStyle = color;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i++) {
    const gx = layout.keySigStartX + i * layout.keySigStepX + 4;
    const gy = stepToY(steps[i], layout) + yOffset;
    ctx.fillText(glyph, gx, gy);
  }
  ctx.restore();
}

function drawTimeSignature(ctx, x, layout, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = 'bold 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('4', x, layout.topLineY + layout.lineGap * 1.05);
  ctx.fillText('4', x, layout.topLineY + layout.lineGap * 3.05);
  ctx.restore();
}

function drawRest(ctx, x, dur, layout, color, scale = 1) {
  const g = layout.lineGap;
  const sc = Math.max(0.62, Math.min(1, scale || 1));
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const isDottedRest = Math.abs(dur - 3) < 0.01 || Math.abs(dur - 1.5) < 0.01 || Math.abs(dur - 0.75) < 0.01;
  const cy = layout.topLineY + g * 2;
  ctx.translate(x, cy);
  ctx.scale(sc, sc);
  if (dur >= 4) {
    ctx.fillRect(-6.5, -g, 13, g * 0.46);
  } else if (dur >= 2) {
    ctx.fillRect(-6.5, -g * 0.46, 13, g * 0.46);
  } else if (dur >= 1) {
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.8, -g * 0.96);
    ctx.lineTo(3.6, -g * 0.28);
    ctx.lineTo(-3.6, g * 0.24);
    ctx.lineTo(2.8, g * 0.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-0.9, g * 0.82, 3.7, Math.PI * 0.4, Math.PI * 1.45);
    ctx.stroke();
  } else if (dur >= 0.49) {
    // 8th rest (0.5) or dotted 8th rest (0.75)
    ctx.beginPath();
    ctx.arc(-2.6, -2.8, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-0.8, -1.8);
    ctx.quadraticCurveTo(3.4, -0.8, 4.4, -4.5);
    ctx.lineTo(-1.8, 11);
    ctx.stroke();
  } else {
    // 16th rest (0.25) — double flag!
    ctx.beginPath();
    ctx.arc(-1.8, -5.5, 2.2, 0, Math.PI * 2);
    ctx.arc(-3.5, 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.quadraticCurveTo(3.8, -3.5, 4.8, -7.2);
    ctx.lineTo(-2.2, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1.8, 1.8);
    ctx.quadraticCurveTo(1.8, 2.8, 2.8, -0.8);
    ctx.stroke();
  }
  if (isDottedRest) {
    ctx.beginPath();
    ctx.arc(8.2, -g * 0.45, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderStaff() {
  const dpr = window.devicePixelRatio || 1;
  const rect = staffCanvas.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  if (staffCanvas.width !== Math.round(w * dpr) || staffCanvas.height !== Math.round(h * dpr)) {
    staffCanvas.width = Math.round(w * dpr);
    staffCanvas.height = Math.round(h * dpr);
  }
  staffCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  staffCtx.clearRect(0, 0, w, h);

  // Smoothly animate 4-bar sliding window for long pieces
  const targetStart = getTargetViewStartMeasure(state.currentBeat);
  const diff = targetStart - state.viewStartMeasure;
  if (Math.abs(diff) > 1.8 || Math.abs(diff) < 0.002) {
    state.viewStartMeasure = targetStart;
  } else {
    state.viewStartMeasure += diff * 0.16;
  }

  const theme = getThemeColors();
  const layout = getStaffLayout(w, h);
  const { visibleBars, lineGap, topLineY, bottomLineY, musicStartX, firstBeatX, measureW, measurePadL } = layout;

  // 5 Continuous Staff Lines (always full width)
  staffCtx.strokeStyle = theme.staffLine;
  staffCtx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    const y = topLineY + i * lineGap;
    staffCtx.beginPath();
    staffCtx.moveTo(16, y);
    staffCtx.lineTo(w - 14, y);
    staffCtx.stroke();
  }

  // Static Bass Clef, Key Signature & 4/4 Time Signature on Left
  drawBassClef(staffCtx, 24, layout, theme.fg);
  if (state.activeStaffOctaveShift === -12) {
    staffCtx.save();
    staffCtx.fillStyle = theme.primary;
    staffCtx.font = 'italic 800 11px Georgia, serif';
    staffCtx.textAlign = 'center';
    staffCtx.textBaseline = 'bottom';
    staffCtx.fillText('8va', 34, layout.topLineY - 7);
    staffCtx.restore();
  }
  drawKeySignature(staffCtx, state.keySig, layout, theme.fg);
  drawTimeSignature(staffCtx, layout.timeSigX, layout, theme.fg);

  // Clipped Sliding Musical Window
  staffCtx.save();
  staffCtx.beginPath();
  staffCtx.rect(musicStartX - 2, 0, w - musicStartX + 2, h);
  staffCtx.clip();

  const mMin = Math.max(0, Math.floor(state.viewStartMeasure) - 1);
  const mMax = Math.min(state.totalMeasures - 1, Math.ceil(state.viewStartMeasure) + visibleBars);
  const activeMeasure = Math.max(0, Math.min(state.totalMeasures - 1, Math.floor(Math.max(0, state.currentBeat) / 4)));

  // Measure shading, focus tint, beat ticks, barlines, numbers & chord symbols
  const stepActive = isStepPracticeActive();
  const stepBounds = stepActive ? getStepBlockBounds() : null;
  const stepPhase = stepActive ? getActiveStepPhase() : null;
  const showStepStaff = shouldShowStepStaff();
  for (let m = mMin; m <= mMax; m++) {
    const mLeft = musicStartX + (m - state.viewStartMeasure) * measureW;
    const inStepBlock = Boolean(stepActive && m >= stepBounds.startM && m < stepBounds.endM);
    const isFocus = state.totalMeasures > 4 && m === activeMeasure;

    if (inStepBlock) {
      staffCtx.fillStyle = stepPhase.tint;
      staffCtx.fillRect(mLeft, topLineY - 22, measureW, lineGap * 4 + 44);
      // Crisp top accent stripe along active step practice measures
      staffCtx.fillStyle = stepPhase.border;
      staffCtx.fillRect(mLeft, topLineY - 23, measureW, 3);
    } else if (isFocus) {
      staffCtx.fillStyle = theme.focusMeasureBg;
      staffCtx.fillRect(mLeft, topLineY - 22, measureW, lineGap * 4 + 44);
    } else if (m % 2 === 1) {
      staffCtx.fillStyle = theme.beatGrid;
      staffCtx.fillRect(mLeft, topLineY - 18, measureW, lineGap * 4 + 36);
    }

    // Subtle beat lines
    for (let b = 0; b < 4; b++) {
      const bx = beatToX(m * 4 + b, layout);
      staffCtx.strokeStyle = theme.beatGrid;
      staffCtx.lineWidth = 1;
      staffCtx.beginPath();
      staffCtx.moveTo(bx, topLineY - 14);
      staffCtx.lineTo(bx, bottomLineY + 18);
      staffCtx.stroke();
    }

    const isNewRoundStart = isRegenLoopActive() && m > 0 && state.unitMeasures > 0 && (m % state.unitMeasures === 0);

    // Left barline for measures > 0 (double barline at each incoming new-score boundary!)
    if (m > 0) {
      if (isNewRoundStart) {
        staffCtx.strokeStyle = theme.primary;
        staffCtx.lineWidth = 1.6;
        staffCtx.beginPath();
        staffCtx.moveTo(mLeft - 2.5, topLineY);
        staffCtx.lineTo(mLeft - 2.5, bottomLineY);
        staffCtx.moveTo(mLeft + 1.5, topLineY);
        staffCtx.lineTo(mLeft + 1.5, bottomLineY);
        staffCtx.stroke();
      } else {
        staffCtx.strokeStyle = theme.barLine;
        staffCtx.lineWidth = 1.4;
        staffCtx.beginPath();
        staffCtx.moveTo(mLeft, topLineY);
        staffCtx.lineTo(mLeft, bottomLineY);
        staffCtx.stroke();
      }
    }

    // Measure number (or round boundary marker #2, #3... in 新譜ループ)
    staffCtx.fillStyle = (isFocus || isNewRoundStart) ? theme.primary : theme.muted;
    staffCtx.font = isNewRoundStart ? '800 11.5px system-ui, sans-serif' : '600 12px system-ui, sans-serif';
    staffCtx.textAlign = 'left';
    staffCtx.textBaseline = 'alphabetic';
    const barLabel = isNewRoundStart
      ? `#${Math.floor(m / state.unitMeasures) + 1}`
      : String(isRegenLoopActive() && state.unitMeasures > 0 ? ((m % state.unitMeasures) + 1) : (m + 1));
    staffCtx.fillText(barLabel, mLeft + 5, 16);

    // Chord symbol(s) (softly veiled when 譜読み=OFF during Step Practice!)
    if (state.chords && state.chords[m]) {
      staffCtx.save();
      if (!showStepStaff) staffCtx.globalAlpha = 0.08;
      const barChords = splitMeasureChords(state.chords[m]);
      staffCtx.fillStyle = isFocus ? theme.amber : hexAlpha(theme.amber, 0.85);
      staffCtx.font = barChords.length >= 2
        ? '800 12.5px system-ui, sans-serif'
        : '800 13px system-ui, sans-serif';
      staffCtx.textAlign = 'left';
      if (barChords.length >= 2) {
        staffCtx.fillText(barChords[0], mLeft + Math.max(24, measurePadL - 2), 17);
        const secondX = Math.max(mLeft + measureW * 0.5, beatToX(m * 4 + 2, layout) - 6);
        staffCtx.fillText(barChords[1], secondX, 17);
      } else if (barChords.length === 1) {
        staffCtx.fillText(barChords[0], mLeft + Math.max(26, measurePadL - 2), 17);
      }
      staffCtx.restore();
    }

    // Final double barline at end of last measure
    if (m === state.totalMeasures - 1) {
      const endX = mLeft + measureW;
      staffCtx.strokeStyle = theme.barLine;
      staffCtx.lineWidth = 1.5;
      staffCtx.beginPath();
      staffCtx.moveTo(endX, topLineY);
      staffCtx.lineTo(endX, bottomLineY);
      staffCtx.stroke();
      staffCtx.lineWidth = 4;
      staffCtx.beginPath();
      staffCtx.moveTo(endX + 6, topLineY);
      staffCtx.lineTo(endX + 6, bottomLineY);
      staffCtx.stroke();
    }
  }

  // Draw Visible Notes & Rests (softly veiled when 譜読み=OFF for memory / ear-check mode!)
  staffCtx.save();
  if (!showStepStaff) staffCtx.globalAlpha = 0.07;
  const minBeat = mMin * 4;
  const maxBeat = (mMax + 1) * 4;
  const activeIdx = findEventIndexAtBeat(state.currentBeat);
  const eighthBeamGroups = [];
  let curGroup = [];
  const deferredNoteLabels = []; // Progressive note names drawn right below/above each notehead as playback advances!

  // Measure tightest horizontal spacing among visible notes/rests so noteheads & rests
  // ALWAYS keep a crisp breathing gap and never collide or stick together!
  let minGapPx = layout.innerBeatPx;
  let prevVisibleX = null;
  for (let i = 0; i < state.events.length; i++) {
    const ev = state.events[i];
    if (ev.startBeat + ev.duration <= minBeat || ev.startBeat >= maxBeat) continue;
    const vx = beatToX(ev.startBeat, layout);
    if (prevVisibleX !== null) {
      const gap = vx - prevVisibleX;
      if (gap > 1 && gap < minGapPx) minGapPx = gap;
    }
    prevVisibleX = vx;
  }

  const baseRx = h < 150 ? 5.6 : 6.2;
  const baseRy = h < 150 ? 4.2 : 4.6;
  const noteRx = Math.min(baseRx, Math.max(3.5, minGapPx * 0.28));
  const noteScale = noteRx / baseRx;
  const noteRy = Math.max(2.7, baseRy * noteScale);
  const wholeRx = Math.min(baseRx + 0.9, noteRx * 1.15);
  const stemOffX = Math.max(3.0, noteRx - 0.5);
  const stemLen = Math.round((h < 150 ? 27 : 32) * Math.max(0.84, noteScale));

  for (let i = 0; i < state.events.length; i++) {
    const ev = state.events[i];
    if (ev.startBeat + ev.duration <= minBeat || ev.startBeat >= maxBeat) continue;

    const x = beatToX(ev.startBeat, layout);
    const isCurrent = (i === activeIdx) && (state.isPlaying || state.lastTriggeredIndex === i);
    const isPast = state.isPlaying && (ev.startBeat + ev.duration <= state.currentBeat);

    if (ev.isRest) {
      if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
      drawRest(staffCtx, x, ev.duration, layout, isCurrent ? theme.primary : theme.muted, noteScale);
      continue;
    }

    // Build full simultaneous note list (single note, or sorted low-to-high double-stop chord)
    const isPoly = Boolean(ev.extraNotes && ev.extraNotes.length > 0);
    const allNotes = isPoly
      ? [
          ...ev.extraNotes.map(ex => ({
            info: ex.info,
            stringIdx: ex.stringIdx,
            displayAcc: ex.displayAcc,
            isPrimary: false,
            isMelodyTied: false,
          })),
          {
            info: ev.info,
            stringIdx: ev.stringIdx,
            displayAcc: ev.displayAcc,
            isPrimary: true,
            isMelodyTied: Boolean(ev.melodyTie),
          },
        ].sort((a, b) => a.info.staffStep - b.info.staffStep)
      : [{
          info: ev.info,
          stringIdx: ev.stringIdx,
          displayAcc: ev.displayAcc,
          isPrimary: true,
          isMelodyTied: false,
        }];

    const y = stepToY(ev.info.staffStep, layout);
    const strObj = STRINGS[ev.stringIdx];
    const strColor = strObj.color;
    const strTextColor = theme.isLight ? strObj.lightText : strColor;
    const noteColor = isCurrent ? strColor : (isPast ? theme.muted : theme.fg);

    const isHollow = ev.duration >= 2 && !ev.isMute;
    const isWhole = ev.duration >= 4 && !ev.isMute;
    const isDotted = ev.duration === 3 || ev.duration === 1.5 || ev.duration === 0.75;

    // Determine stem direction from midpoint of chord (standard music engraving)
    const minStep = allNotes[0].info.staffStep;
    const maxStep = allNotes[allNotes.length - 1].info.staffStep;
    const midStep = (minStep + maxStep) * 0.5;
    const stemDown = midStep >= 4;
    const topY = stepToY(maxStep, layout);
    const botY = stepToY(minStep, layout);
    const stemX = stemDown ? x - stemOffX : x + stemOffX;
    const stemStartY = stemDown ? topY : botY;
    const stemEndY = stemDown ? botY + stemLen : topY - stemLen;

    // Render each simultaneous notehead (1 for normal, 2+ for double-stops)
    const ledgerHalf = Math.max(7.5, noteRx + 3.4);
    for (let ni = 0; ni < allNotes.length; ni++) {
      const nItem = allNotes[ni];
      const ny = stepToY(nItem.info.staffStep, layout);
      // Avoid 2nd-interval notehead collision if two simultaneous notes are 1 step apart
      const isSecondCollision = ni > 0 && (nItem.info.staffStep - allNotes[ni - 1].info.staffStep) === 1;
      const nx = isSecondCollision ? (stemDown ? x - noteRx * 1.7 : x + noteRx * 1.7) : x;
      const nStrObj = STRINGS[nItem.stringIdx];
      const nStrColor = nStrObj.color;
      const nNoteColor = isCurrent ? nStrColor : (isPast ? theme.muted : theme.fg);

      if (isCurrent) {
        staffCtx.save();
        staffCtx.globalAlpha = showStepStaff ? 0.22 : 0.02;
        staffCtx.beginPath();
        staffCtx.arc(nx, ny, Math.max(11, noteRx * 2.3), 0, Math.PI * 2);
        staffCtx.fillStyle = nStrColor;
        staffCtx.fill();
        staffCtx.restore();
      }

      // Ledger lines
      staffCtx.save();
      staffCtx.strokeStyle = theme.barLine;
      staffCtx.lineWidth = 1.35;
      if (nItem.info.staffStep <= -2) {
        for (let s = -2; s >= nItem.info.staffStep; s -= 2) {
          const ly = stepToY(s, layout);
          staffCtx.beginPath();
          staffCtx.moveTo(nx - ledgerHalf, ly);
          staffCtx.lineTo(nx + ledgerHalf, ly);
          staffCtx.stroke();
        }
      }
      if (nItem.info.staffStep >= 10) {
        for (let s = 10; s <= nItem.info.staffStep; s += 2) {
          const ly = stepToY(s, layout);
          staffCtx.beginPath();
          staffCtx.moveTo(nx - ledgerHalf, ly);
          staffCtx.lineTo(nx + ledgerHalf, ly);
          staffCtx.stroke();
        }
      }
      staffCtx.restore();

      // Measure-local Accidental (♯ / ♭ / ♮ only when differing from Key Signature)
      if (nItem.displayAcc) {
        staffCtx.save();
        staffCtx.fillStyle = nNoteColor;
        const accFontPx = Math.round(10.5 + 3.5 * noteScale);
        staffCtx.font = `bold ${accFontPx}px system-ui, sans-serif`;
        staffCtx.textAlign = 'right';
        staffCtx.textBaseline = 'middle';
        const accYOffset = nItem.displayAcc === '♭' ? -1.4 : 0.7;
        const accExtraX = (ni > 0 && allNotes[ni - 1].displayAcc && Math.abs(nItem.info.staffStep - allNotes[ni - 1].info.staffStep) <= 4) ? 9 : 0;
        staffCtx.fillText(nItem.displayAcc, nx - (noteRx + 2.0 + accExtraX), ny + accYOffset);
        staffCtx.restore();
      }

      // Notehead (or "×" ghost/mute notehead)
      staffCtx.save();
      staffCtx.translate(nx, ny);
      if (ev.isMute && nItem.isPrimary) {
        const s = Math.max(3.6, noteRx * 0.78);
        staffCtx.strokeStyle = isCurrent ? nStrColor : (isPast ? theme.muted : theme.fg);
        staffCtx.lineWidth = isCurrent ? Math.max(2.0, 2.5 * noteScale) : Math.max(1.6, 2.0 * noteScale);
        staffCtx.lineCap = 'round';
        staffCtx.beginPath();
        staffCtx.moveTo(-s, -s);
        staffCtx.lineTo(s, s);
        staffCtx.moveTo(s, -s);
        staffCtx.lineTo(-s, s);
        staffCtx.stroke();
      } else {
        staffCtx.rotate(isWhole ? 0 : -0.30);
        staffCtx.beginPath();
        staffCtx.ellipse(0, 0, isWhole ? wholeRx : noteRx, noteRy, 0, 0, Math.PI * 2);
        if (isHollow) {
          staffCtx.lineWidth = isCurrent ? Math.max(2.0, 2.5 * noteScale) : Math.max(1.5, 1.9 * noteScale);
          staffCtx.strokeStyle = nNoteColor;
          staffCtx.stroke();
          if (!isCurrent) {
            staffCtx.save();
            staffCtx.globalAlpha = showStepStaff ? 0.16 : 0.02;
            staffCtx.fillStyle = nStrColor;
            staffCtx.fill();
            staffCtx.restore();
          }
        } else {
          staffCtx.fillStyle = isCurrent ? nStrColor : nNoteColor;
          staffCtx.fill();
          if (!isCurrent && !isPast) {
            staffCtx.lineWidth = Math.max(1.1, 1.5 * noteScale);
            staffCtx.strokeStyle = nStrColor;
            staffCtx.stroke();
          }
        }
      }
      staffCtx.restore();

      // Augmentation dot (付点音符)
      if (isDotted) {
        const onLine = (nItem.info.staffStep % 2 === 0);
        const dotY = onLine ? ny - 3.0 : ny;
        staffCtx.save();
        staffCtx.fillStyle = nNoteColor;
        staffCtx.beginPath();
        staffCtx.arc(nx + noteRx + Math.max(2.6, 3.6 * noteScale), dotY, Math.max(1.7, 2.1 * noteScale), 0, Math.PI * 2);
        staffCtx.fill();
        staffCtx.restore();
      }
    }

    // Tie slur arc (タイ) connecting previous notehead(s) seamlessly (supports single-note tie, melodyTie, and full double-stop tie!)
    if ((ev.tieFromPrev || ev.melodyTie) && i > 0 && !state.events[i - 1].isRest) {
      const prevEv = state.events[i - 1];
      const prevX = beatToX(prevEv.startBeat, layout);
      const startX = prevX + noteRx + 1.2;
      const endX = x - noteRx - 1.2;
      const midX = (startX + endX) * 0.5;
      const arcDrop = Math.min(16, Math.max(8, (endX - startX) * 0.16));

      const drawTieArc = (ny, curveDir, col) => {
        const baseY = ny + curveDir * (noteRy + 2.2);
        const ctrlY = baseY + curveDir * arcDrop;
        staffCtx.save();
        staffCtx.strokeStyle = col;
        staffCtx.lineWidth = 1.8;
        staffCtx.lineCap = 'round';
        staffCtx.beginPath();
        staffCtx.moveTo(startX, baseY);
        staffCtx.quadraticCurveTo(midX, ctrlY, endX, baseY);
        staffCtx.stroke();
        staffCtx.restore();
      };

      const upperDir = isPoly ? -1 : (ev.info.staffStep >= 4 ? -1 : 1);
      drawTieArc(y, upperDir, noteColor);

      // If entire double-stop is tied (tieFromPrev on polyphony), also draw lower tie arc curving downward!
      if (isPoly && ev.tieFromPrev && prevEv.extraNotes) {
        for (const ex of ev.extraNotes) {
          if (prevEv.extraNotes.some(pex => pex.midi === ex.midi)) {
            const exY = stepToY(ex.info.staffStep, layout);
            const exCol = isCurrent ? STRINGS[ex.stringIdx].color : (isPast ? theme.muted : theme.fg);
            drawTieArc(exY, 1, exCol);
          }
        }
      }
    }

    // Progressive Note Name Label directly below (or above when stem points down) each notehead as reading advances!
    // Keeps future unreached notes unlabeled so the player genuinely reads the staff first,
    // then reveals each note name right on the notehead as the playhead arrives!
    const inActiveStepScope = !stepActive || (ev.startBeat >= stepBounds.startBeat - 0.001 && ev.startBeat < stepBounds.endBeat - 0.001);
    const isReachedForLabel = showStepStaff
      && inActiveStepScope
      && !state.isCountingIn
      && (
        (state.isPlaying && ev.startBeat <= state.currentBeat + 0.015)
        || (!state.isPlaying && !state.inStandby && (isCurrent || ev.startBeat < state.currentBeat - 0.001))
      );

    if (isReachedForLabel && !ev.tieFromPrev) {
      const isUltraDense = minGapPx < 15;
      const isDense = ev.duration <= 0.26 || minGapPx < 21;
      const preferBelow = isWhole ? true : !stemDown;
      const belowY = botY + noteRy + 10.5;
      const aboveY = topY - noteRy - 10.5;
      let labelY = preferBelow ? belowY : aboveY;
      if (preferBelow && belowY > h - 9) labelY = Math.max(25, aboveY);
      else if (!preferBelow && aboveY < 25) labelY = Math.min(h - 9, belowY);
      labelY = Math.max(24, Math.min(h - 9, labelY));

      if (isPoly) {
        const bassNote = ev.extraNotes[0];
        const bStrObj = STRINGS[bassNote.stringIdx];
        const bTextColor = theme.isLight ? bStrObj.lightText : bStrObj.color;
        const melLabel = ev.melodyTie ? `(${ev.info.name})` : ev.info.name;
        const bassLabel = bassNote.info ? bassNote.info.name : '';
        deferredNoteLabels.push({
          isPoly: true,
          isCurrent,
          isPast,
          x,
          y: Math.max(28, Math.min(h - 14, labelY)),
          melLabel,
          bassLabel,
          strColor,
          strTextColor,
          bTextColor,
          melodyTie: Boolean(ev.melodyTie),
          fPx: isUltraDense ? 8.2 : 9.2,
        });
      } else {
        const labelText = ev.isMute ? '×' : ev.info.name;
        deferredNoteLabels.push({
          isPoly: false,
          isCurrent,
          isPast,
          isMute: Boolean(ev.isMute),
          x,
          y: labelY,
          labelText,
          strColor,
          strTextColor,
          isUltraDense,
          isDense,
          fontPx: isCurrent
            ? (isUltraDense ? 9.5 : (isDense ? 10.6 : 11.6))
            : (isUltraDense ? 8.4 : (isDense ? 9.4 : 10.4)),
        });
      }
    }

    // Stem & 8th/16th-note beaming (spans full vertical chord height for double-stops!)
    if (!isWhole) {
      const isSixteenth = ev.duration <= 0.26;
      const isBeamable = isSixteenth || Math.abs(ev.duration - 0.5) < 0.02 || Math.abs(ev.duration - 0.75) < 0.02 || Boolean(ev.isTriplet);
      if (isBeamable) {
        const isTrip = Boolean(ev.isTriplet);
        const beatGroupId = Math.floor(ev.startBeat + 1e-4); // clean 1-beat beam grouping for 8ths & 16ths!
        const maxLen = isTrip ? 3 : 4;
        if (curGroup.length > 0) {
          const prevTrip = Boolean(curGroup[0].ev.isTriplet);
          const prevGroupId = Math.floor(curGroup[0].ev.startBeat + 1e-4);
          if (prevTrip !== isTrip || prevGroupId !== beatGroupId || curGroup.length >= maxLen) {
            eighthBeamGroups.push(curGroup);
            curGroup = [];
          }
        }
        curGroup.push({ ev, x, y, topY, botY, stemX, stemDown, stemStartY, stemEndY, noteColor, isSixteenth });
      } else {
        if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
        staffCtx.save();
        staffCtx.strokeStyle = noteColor;
        staffCtx.lineWidth = Math.max(1.3, 1.65 * noteScale);
        staffCtx.beginPath();
        staffCtx.moveTo(stemX, stemStartY);
        staffCtx.lineTo(stemX, stemEndY);
        staffCtx.stroke();
        staffCtx.restore();
      }
    } else {
      if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
    }
  }
  if (curGroup.length > 0) eighthBeamGroups.push(curGroup);

  const stubLen = Math.min(8.5, Math.max(5.0, minGapPx * 0.44));
  for (const grp of eighthBeamGroups) {
    if (grp.length === 1) {
      const n = grp[0];
      staffCtx.save();
      staffCtx.strokeStyle = n.noteColor;
      staffCtx.lineWidth = Math.max(1.3, 1.65 * noteScale);
      staffCtx.beginPath();
      staffCtx.moveTo(n.stemX, n.stemStartY);
      staffCtx.lineTo(n.stemX, n.stemEndY);
      staffCtx.stroke();
      const dir = n.stemDown ? -1 : 1;
      const flagW = Math.min(8.5, Math.max(5.5, minGapPx * 0.42));
      // 1st flag (8th / dotted-8th / 16th)
      staffCtx.beginPath();
      staffCtx.moveTo(n.stemX, n.stemEndY);
      staffCtx.quadraticCurveTo(n.stemX + flagW, n.stemEndY + dir * 6.5, n.stemX + flagW * 0.78, n.stemEndY + dir * 13.5);
      staffCtx.stroke();
      // 2nd flag for isolated 16th note (0.25)
      if (n.isSixteenth) {
        const y2 = n.stemEndY + dir * 6.0;
        staffCtx.beginPath();
        staffCtx.moveTo(n.stemX, y2);
        staffCtx.quadraticCurveTo(n.stemX + flagW, y2 + dir * 6.5, n.stemX + flagW * 0.78, y2 + dir * 13);
        staffCtx.stroke();
      }
      staffCtx.restore();
    } else {
      const avgStep = grp.reduce((acc, g) => acc + g.ev.info.staffStep, 0) / grp.length;
      const stemDown = avgStep >= 4;
      const beamDrop = Math.round((h < 150 ? 25 : 29) * Math.max(0.84, noteScale));
      const beamY = stemDown
        ? Math.max(...grp.map(g => g.botY)) + beamDrop
        : Math.min(...grp.map(g => g.topY)) - beamDrop;
      const dir = stemDown ? -1 : 1; // direction inward toward noteheads

      staffCtx.save();
      for (const g of grp) {
        const sx = stemDown ? g.x - stemOffX : g.x + stemOffX;
        g._sx = sx;
        staffCtx.strokeStyle = g.noteColor;
        staffCtx.lineWidth = Math.max(1.3, 1.65 * noteScale);
        staffCtx.beginPath();
        staffCtx.moveTo(sx, stemDown ? g.topY : g.botY);
        staffCtx.lineTo(sx, beamY);
        staffCtx.stroke();
      }
      const firstX = grp[0]._sx;
      const lastX = grp[grp.length - 1]._sx;
      // Primary beam (8th level)
      staffCtx.strokeStyle = theme.fg;
      staffCtx.lineWidth = Math.max(2.8, 3.6 * noteScale);
      staffCtx.lineCap = 'butt';
      staffCtx.beginPath();
      staffCtx.moveTo(firstX, beamY);
      staffCtx.lineTo(lastX, beamY);
      staffCtx.stroke();

      // Secondary beam for 16th notes (0.25) — spans consecutive 16ths or draws crisp stub beam!
      const beamY2 = beamY + dir * Math.max(4.8, 5.8 * noteScale);
      staffCtx.lineWidth = Math.max(2.4, 3.0 * noteScale);
      let idx = 0;
      while (idx < grp.length) {
        if (!grp[idx].isSixteenth) { idx++; continue; }
        let endIdx = idx;
        while (endIdx + 1 < grp.length && grp[endIdx + 1].isSixteenth) endIdx++;
        staffCtx.beginPath();
        if (endIdx > idx) {
          staffCtx.moveTo(grp[idx]._sx, beamY2);
          staffCtx.lineTo(grp[endIdx]._sx, beamY2);
        } else {
          // Single 16th paired with dotted-8th or 8th -> stub pointing toward neighbor
          const sx = grp[idx]._sx;
          const towardRight = idx === 0;
          staffCtx.moveTo(sx, beamY2);
          staffCtx.lineTo(sx + (towardRight ? stubLen : -stubLen), beamY2);
        }
        staffCtx.stroke();
        idx = endIdx + 1;
      }

      // Triplet numeral "3" centered on the beam
      if (grp[0].ev.isTriplet) {
        staffCtx.fillStyle = theme.fg;
        staffCtx.font = 'italic 800 11.5px Georgia, serif';
        staffCtx.textAlign = 'center';
        staffCtx.textBaseline = 'middle';
        staffCtx.fillText('3', (firstX + lastX) * 0.5, beamY + (stemDown ? 10 : -9));
      }
      staffCtx.restore();
    }
  }

  // Draw progressive notehead labels on top of stems & beams (past notes first, active current note always crisp on top!)
  if (deferredNoteLabels.length > 0) {
    const orderedLabels = deferredNoteLabels.filter(l => !l.isCurrent).concat(deferredNoteLabels.filter(l => l.isCurrent));
    const pillBaseBg = theme.isLight ? 'rgba(255, 255, 255, 0.90)' : 'rgba(15, 23, 42, 0.88)';
    for (const lbl of orderedLabels) {
      staffCtx.save();
      staffCtx.textAlign = 'center';
      staffCtx.textBaseline = 'middle';
      if (lbl.isPoly) {
        const pillW = Math.max(lbl.melLabel.length, lbl.bassLabel.length) >= 2 ? 22 : 17;
        const pillH = 21;
        staffCtx.fillStyle = pillBaseBg;
        staffCtx.beginPath();
        if (staffCtx.roundRect) staffCtx.roundRect(lbl.x - pillW / 2, lbl.y - pillH / 2, pillW, pillH, 4);
        else staffCtx.rect(lbl.x - pillW / 2, lbl.y - pillH / 2, pillW, pillH);
        staffCtx.fill();
        if (lbl.isCurrent) {
          staffCtx.fillStyle = hexAlpha(lbl.strColor, theme.isLight ? 0.22 : 0.28);
          staffCtx.fill();
          staffCtx.strokeStyle = hexAlpha(lbl.strColor, 0.85);
          staffCtx.lineWidth = 1.1;
          staffCtx.stroke();
        }
        staffCtx.font = `${lbl.isCurrent ? '800' : '700'} ${lbl.fPx}px system-ui, sans-serif`;
        staffCtx.fillStyle = lbl.isCurrent ? lbl.strTextColor : (lbl.melodyTie ? hexAlpha(lbl.strTextColor, 0.65) : hexAlpha(lbl.strTextColor, 0.82));
        staffCtx.fillText(lbl.melLabel, lbl.x, lbl.y - 5);
        staffCtx.fillStyle = lbl.isCurrent ? lbl.bTextColor : hexAlpha(lbl.bTextColor, 0.82);
        staffCtx.fillText(lbl.bassLabel, lbl.x, lbl.y + 5);
      } else {
        const pillW = lbl.labelText.length >= 2
          ? (lbl.isUltraDense ? 16 : (lbl.isDense ? 19 : 23))
          : (lbl.isUltraDense ? 12 : (lbl.isDense ? 14 : 17));
        const pillH = lbl.isCurrent ? 15 : 13.5;
        staffCtx.fillStyle = pillBaseBg;
        staffCtx.beginPath();
        if (staffCtx.roundRect) staffCtx.roundRect(lbl.x - pillW / 2, lbl.y - pillH / 2, pillW, pillH, 4);
        else staffCtx.rect(lbl.x - pillW / 2, lbl.y - pillH / 2, pillW, pillH);
        staffCtx.fill();
        if (lbl.isCurrent) {
          staffCtx.fillStyle = hexAlpha(lbl.strColor, theme.isLight ? 0.24 : 0.30);
          staffCtx.fill();
          staffCtx.strokeStyle = hexAlpha(lbl.strColor, 0.88);
          staffCtx.lineWidth = 1.2;
          staffCtx.stroke();
          staffCtx.fillStyle = lbl.strTextColor;
          staffCtx.font = `800 ${lbl.fontPx}px system-ui, sans-serif`;
        } else {
          staffCtx.fillStyle = lbl.isMute ? hexAlpha(theme.muted, 0.85) : hexAlpha(lbl.strTextColor, 0.82);
          staffCtx.font = `700 ${lbl.fontPx}px system-ui, sans-serif`;
        }
        staffCtx.fillText(lbl.labelText, lbl.x, lbl.y + 0.5);
      }
      staffCtx.restore();
    }
  }

  staffCtx.restore(); // End notes/beams veil alpha
  staffCtx.restore(); // End musical window clip

  // Preview dot when user taps fretboard while stopped
  if (!state.isPlaying && state.previewNote) {
    const py = stepToY(state.previewNote.info.staffStep, layout);
    const px = firstBeatX - 14;
    const pcol = STRINGS[state.previewNote.stringIdx].color;
    staffCtx.save();
    staffCtx.beginPath();
    staffCtx.arc(px, py, 8.5, 0, Math.PI * 2);
    staffCtx.fillStyle = pcol;
    staffCtx.fill();
    staffCtx.restore();
  }

  // DTM Vertical Playhead (unclipped so standby line between 4/4 and Bar 1 is always clear)
  const stepStandbyActive = isStepPracticeActive() && getStepBlockBounds().startM > 0;
  const isAtBar0Standby = ((!state.isPlaying && state.inStandby && !stepStandbyActive) || (state.isCountingIn && state.countInTargetBeat <= 0));
  const playX = isAtBar0Standby
    ? layout.standbyX
    : (state.isCountingIn
      ? Math.max(layout.musicStartX, beatToX(state.countInTargetBeat, layout) - 8)
      : beatToX(state.currentBeat, layout));
  staffCtx.save();
  const grad = staffCtx.createLinearGradient(playX - 18, 0, playX + 6, 0);
  grad.addColorStop(0, 'rgba(239,68,68,0)');
  grad.addColorStop(0.75, 'rgba(239,68,68,0.18)');
  grad.addColorStop(1, 'rgba(239,68,68,0)');
  staffCtx.fillStyle = grad;
  staffCtx.fillRect(playX - 18, 6, 24, h - 12);

  staffCtx.strokeStyle = theme.playhead;
  staffCtx.lineWidth = 2.4;
  staffCtx.beginPath();
  staffCtx.moveTo(playX, 10);
  staffCtx.lineTo(playX, h - 10);
  staffCtx.stroke();

  staffCtx.fillStyle = theme.playhead;
  staffCtx.beginPath();
  staffCtx.moveTo(playX - 6, 6);
  staffCtx.lineTo(playX + 6, 6);
  staffCtx.lineTo(playX, 15);
  staffCtx.closePath();
  staffCtx.fill();
  staffCtx.restore();
}

// =========================================================================
// 7. Fretboard Canvas Renderer
// =========================================================================
const fretCanvas = document.getElementById('fretCanvas');
const fretCtx = fretCanvas.getContext('2d');

function getFretLayout(w, h, maxFretArg) {
  const maxFret = maxFretArg || getActiveMaxFret();
  const isExtended = maxFret > 12;
  const isNarrow = w < 540;
  const isCompactH = h < 160;
  const leftLabelW = isNarrow ? (isExtended ? 28 : 34) : (isExtended ? 46 : 54);
  const openColW = isNarrow ? (isExtended ? 20 : 28) : (isExtended ? 36 : 54);
  const rightPad = isNarrow ? 6 : (isExtended ? 12 : 16);
  const topPad = isCompactH ? 6 : 8;
  const bottomPad = isCompactH ? 12 : 14;
  const neckLeft = leftLabelW + openColW;
  const neckW = Math.max(160, w - neckLeft - rightPad);
  const neckH = h - topPad - bottomPad;

  const fretXs = [neckLeft];
  const taper = isExtended ? 0.976 : 0.955;
  let totalWeight = 0;
  const weights = [];
  for (let f = 1; f <= maxFret; f++) {
    const wt = Math.pow(taper, f - 1);
    weights.push(wt);
    totalWeight += wt;
  }
  let acc = neckLeft;
  for (let f = 0; f < maxFret; f++) {
    acc += (weights[f] / totalWeight) * neckW;
    fretXs.push(acc);
  }

  const stringYs = STRINGS.map((_, idx) => {
    const t = (idx + 0.5) / STRINGS.length;
    return topPad + t * neckH;
  });

  const avgFretW = neckW / maxFret;
  return { maxFret, isExtended, avgFretW, leftLabelW, openColW, neckLeft, neckW, neckH, topPad, bottomPad, fretXs, stringYs };
}

function getFretXY(stringIdx, fret) {
  const rect = fretCanvas.getBoundingClientRect();
  const layout = getFretLayout(rect.width || 800, rect.height || 186);
  const clampedFret = Math.max(0, Math.min(layout.maxFret, fret));
  const y = layout.stringYs[stringIdx];
  const x = clampedFret === 0
    ? layout.leftLabelW + layout.openColW * 0.5
    : (layout.fretXs[clampedFret - 1] + layout.fretXs[clampedFret]) * 0.5;
  return { x, y };
}

function drawFretNoteText(ctx, text, x, y, baseSize = 13, weight = '800') {
  const size = text.length >= 2 ? Math.max(8.0, baseSize - 1.6) : baseSize;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

// Draws Note Name, Degree, stacked 2-line (Note top + Degree bottom), or blank when both are OFF!
function drawFretCircleLabel(ctx, noteText, degreeText, x, y, circleR, baseSize = 13, weight = '800', opts = {}) {
  const showNote = Boolean(state.showFretNote);
  const showDeg = Boolean(state.showFretDegree);
  if (!showNote && !showDeg) return;

  if (showNote && !showDeg) {
    if (opts.noteColor) ctx.fillStyle = opts.noteColor;
    drawFretNoteText(ctx, noteText, x, y, baseSize, weight);
    return;
  }
  if (!showNote && showDeg) {
    if (opts.noteColor) ctx.fillStyle = opts.noteColor;
    drawFretNoteText(ctx, degreeText, x, y, baseSize, weight);
    return;
  }

  // Both ON: bold, oversized 2-line stack (Top = Note Name, Bottom = Chord Degree)
  // Intentionally prioritizes instant readability from playing distance, even if characters slightly overhang the circle edge!
  const topBase = Math.max(11.5, baseSize * 1.18);
  const topSize = noteText.length >= 2 ? Math.max(10.5, topBase - 1.0) : topBase;
  const botBase = Math.max(10.4, baseSize * 1.04);
  const botSize = degreeText.length >= 2 ? Math.max(9.5, botBase - 0.9) : botBase;
  const gapY = Math.max(circleR * 0.42, (topSize + botSize) * 0.255);
  const topY = y - gapY;
  const botY = y + gapY + 0.8;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const haloColor = opts.haloColor || null;

  if (opts.noteColor) ctx.fillStyle = opts.noteColor;
  ctx.font = `${weight === '400' ? '700' : '800'} ${topSize}px system-ui, sans-serif`;
  if (haloColor) {
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 2.6;
    ctx.strokeText(noteText, x, topY);
  }
  ctx.fillText(noteText, x, topY);

  if (opts.degreeColor) {
    ctx.fillStyle = opts.degreeColor;
  } else {
    ctx.globalAlpha = (ctx.globalAlpha || 1) * 0.92;
  }
  const botWeight = weight === '400' ? '700' : '800';
  ctx.font = `${botWeight} ${botSize}px system-ui, sans-serif`;
  if (haloColor) {
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 2.4;
    ctx.strokeText(degreeText, x, botY);
  }
  ctx.fillText(degreeText, x, botY);
  ctx.restore();
}

function triggerDotMove(stringIdx, fret, midi, alts, isRest, noteName = '', isMute = false, extraNotes = null) {
  const now = performance.now();
  const prevVisible = state.dot.visible && !state.dot.isRest;
  const prevX = state.dot.x;
  const prevY = state.dot.y;
  const prevColor = state.dot.color;

  if (isRest) {
    state.dot.isRest = true;
    state.dot.isMute = false;
    state.extraDots = [];
    return;
  }

  const target = getFretXY(stringIdx, fret);
  const color = STRINGS[stringIdx].color;

  if (prevVisible && !isMute) {
    state.visitedHistory.push({
      fromX: prevX,
      fromY: prevY,
      toX: target.x,
      toY: target.y,
      color: prevColor,
      nextColor: color,
      createdAt: now,
      ttl: 1350,
    });
    if (state.visitedHistory.length > 5) state.visitedHistory.shift();
  }

  const beatMs = (60 / state.bpm) * 1000;
  // When "次を表示" is ON, the flying afterimage already carried the eye to target -> lock immediately on beat!
  const animDur = state.showLookahead
    ? 28
    : Math.max(65, Math.min(150, beatMs * 0.24));

  state.dot.visible = true;
  state.dot.isRest = false;
  state.dot.isMute = Boolean(isMute);
  state.dot.fromX = prevVisible ? prevX : target.x;
  state.dot.fromY = prevVisible ? prevY : target.y;
  state.dot.toX = target.x;
  state.dot.toY = target.y;
  state.dot.animStart = now;
  state.dot.animDur = animDur;
  state.dot.attackTime = now;
  state.dot.stringIdx = stringIdx;
  state.dot.fret = fret;
  state.dot.midi = midi;
  state.dot.name = isMute ? '×' : (noteName || (midi !== null ? midiToInfo(midi, state.keySig, state.activePreferFlat).name : ''));
  state.dot.alts = alts || [];
  state.dot.color = color;

  state.ripples.push({
    x: target.x,
    y: target.y,
    color,
    createdAt: now,
    ttl: isMute ? 280 : 520,
  });

  state.stringVib[stringIdx] = isMute ? 0.45 : 1.0;

  // Simultaneous double-stop / polyphony companion dots
  if (extraNotes && extraNotes.length > 0 && !isMute) {
    const prevExtras = state.extraDots || [];
    state.extraDots = extraNotes.map((ex, k) => {
      const eTarget = getFretXY(ex.stringIdx, ex.fret);
      const eCol = STRINGS[ex.stringIdx].color;
      const pe = prevExtras[k];
      state.ripples.push({
        x: eTarget.x,
        y: eTarget.y,
        color: eCol,
        createdAt: now,
        ttl: 520,
      });
      state.stringVib[ex.stringIdx] = 0.92;
      return {
        x: pe ? pe.x : eTarget.x,
        y: pe ? pe.y : eTarget.y,
        fromX: pe ? pe.x : eTarget.x,
        fromY: pe ? pe.y : eTarget.y,
        toX: eTarget.x,
        toY: eTarget.y,
        animStart: now,
        animDur,
        attackTime: now,
        stringIdx: ex.stringIdx,
        fret: ex.fret,
        midi: ex.midi,
        name: ex.info ? ex.info.name : midiToInfo(ex.midi, state.keySig, state.activePreferFlat).name,
        color: eCol,
      };
    });
  } else {
    state.extraDots = [];
  }
}

function renderFretboard(now) {
  const dpr = window.devicePixelRatio || 1;
  const rect = fretCanvas.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  if (fretCanvas.width !== Math.round(w * dpr) || fretCanvas.height !== Math.round(h * dpr)) {
    fretCanvas.width = Math.round(w * dpr);
    fretCanvas.height = Math.round(h * dpr);
    if (state.dot.visible) {
      const p = getFretXY(state.dot.stringIdx, state.dot.fret);
      state.dot.x = p.x; state.dot.y = p.y;
      state.dot.toX = p.x; state.dot.toY = p.y;
    }
    if (state.extraDots && state.extraDots.length > 0) {
      for (const ed of state.extraDots) {
        const ep = getFretXY(ed.stringIdx, ed.fret);
        ed.x = ep.x; ed.y = ep.y;
        ed.toX = ep.x; ed.toY = ep.y;
      }
    }
  }

  fretCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fretCtx.clearRect(0, 0, w, h);

  const theme = getThemeColors();
  const layout = getFretLayout(w, h);
  const { maxFret, isExtended, avgFretW, leftLabelW, openColW, neckLeft, neckW, neckH, topPad, fretXs, stringYs } = layout;
  const fretScale = isExtended ? Math.max(0.56, Math.min(0.88, avgFretW / 32)) : 1.0;

  fretCtx.fillStyle = theme.woodBgAlt;
  fretCtx.fillRect(leftLabelW, topPad, openColW, neckH);

  fretCtx.fillStyle = theme.woodBg;
  fretCtx.fillRect(neckLeft, topPad, neckW, neckH);

  // Position Window Highlight (only for narrow fixed ranges like 0F open strings or low-position solo pieces)
  const [zMin, zMax] = state.activeFretRange || [0, maxFret];
  if (zMin > 0 || zMax < maxFret) {
    const zoneLeft = zMin === 0 ? leftLabelW : fretXs[zMin - 1];
    const zoneRight = zMax === 0 ? neckLeft : fretXs[Math.min(maxFret, zMax)];
    fretCtx.save();
    fretCtx.fillStyle = theme.zoneFill;
    fretCtx.fillRect(zoneLeft, topPad, zoneRight - zoneLeft, neckH);
    fretCtx.strokeStyle = theme.zoneStroke;
    fretCtx.lineWidth = 1.6;
    fretCtx.setLineDash([5, 4]);
    fretCtx.strokeRect(zoneLeft + 1, topPad + 1, zoneRight - zoneLeft - 2, neckH - 2);
    fretCtx.restore();
  }

  // Fretboard surface kept clean (position markers are drawn below the neck as side-position black dots)

  // Fret wires (1F..maxFret)
  for (let f = 1; f <= maxFret; f++) {
    const fx = fretXs[f];
    fretCtx.strokeStyle = theme.fretWire;
    fretCtx.lineWidth = isExtended ? 1.25 : 1.6;
    fretCtx.beginPath();
    fretCtx.moveTo(fx, topPad);
    fretCtx.lineTo(fx, topPad + neckH);
    fretCtx.stroke();
  }

  // Nut line between Open Strings (0F) and Fret 1 (~2x fret wire thickness)
  {
    const nutX = fretXs[0];
    fretCtx.save();
    fretCtx.strokeStyle = theme.isLight ? '#4b4237' : '#e7dcc6';
    fretCtx.lineWidth = 3.2;
    fretCtx.beginPath();
    fretCtx.moveTo(nutX, topPad - 1);
    fretCtx.lineTo(nutX, topPad + neckH + 1);
    fretCtx.stroke();
    fretCtx.restore();
  }

  // Slim Bottom Side-Position Marks (Dark mode: dark strip + small white dots; Light mode: light strip + small black dots)
  {
    const stripY = topPad + neckH;
    const stripH = Math.max(9, layout.bottomPad - 2);
    const dotY = stripY + stripH * 0.52;
    const singleR = isExtended ? Math.max(1.9, 2.7 * fretScale) : 2.9;
    const doubleR = isExtended ? Math.max(1.7, 2.4 * fretScale) : 2.6;
    const doubleOff = isExtended ? Math.max(2.8, 3.9 * fretScale) : 4.8;

    fretCtx.save();
    // Slim subtle edge strip harmonized with the active theme (no jarring bright bar in dark mode!)
    fretCtx.fillStyle = theme.isLight ? '#ece8df' : '#12151e';
    fretCtx.fillRect(neckLeft, stripY, neckW, stripH);
    fretCtx.strokeStyle = theme.isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.14)';
    fretCtx.lineWidth = 1;
    fretCtx.beginPath();
    fretCtx.moveTo(neckLeft, stripY);
    fretCtx.lineTo(neckLeft + neckW, stripY);
    fretCtx.stroke();

    // Subtle open-string label below 0F column
    fretCtx.fillStyle = theme.muted;
    fretCtx.font = isExtended && avgFretW < 18 ? '600 8.5px system-ui, sans-serif' : '600 9.5px system-ui, sans-serif';
    fretCtx.textAlign = 'center';
    fretCtx.textBaseline = 'middle';
    fretCtx.fillText(isExtended && avgFretW < 18 ? '0' : '開放', leftLabelW + openColW * 0.5, dotY);

    // Side-position dots: white dots on dark theme, black dots on light theme (3,5,7,9,15,17,19,21 single; 12,24 double)
    fretCtx.fillStyle = theme.isLight ? '#111827' : '#e5e7eb';
    for (const f of [3, 5, 7, 9, 15, 17, 19, 21]) {
      if (f > maxFret) continue;
      const cx = (fretXs[f - 1] + fretXs[f]) * 0.5;
      fretCtx.beginPath();
      fretCtx.arc(cx, dotY, singleR, 0, Math.PI * 2);
      fretCtx.fill();
    }
    for (const df of [12, 24]) {
      if (df > maxFret) continue;
      const cx = (fretXs[df - 1] + fretXs[df]) * 0.5;
      fretCtx.beginPath();
      fretCtx.arc(cx - doubleOff, dotY, doubleR, 0, Math.PI * 2);
      fretCtx.arc(cx + doubleOff, dotY, doubleR, 0, Math.PI * 2);
      fretCtx.fill();
    }
    fretCtx.restore();
  }

  // Strings & vibration (string colors permanently ON)
  for (let s = 0; s < STRINGS.length; s++) {
    const str = STRINGS[s];
    const sy = stringYs[s];

    if (state.stringVib[s] > 0.005) state.stringVib[s] *= 0.91;
    else state.stringVib[s] = 0;

    fretCtx.fillStyle = theme.isLight ? str.lightText : str.color;
    fretCtx.font = (isExtended && w < 540) ? 'bold 10.5px system-ui, sans-serif' : 'bold 13px system-ui, sans-serif';
    fretCtx.textAlign = 'right';
    fretCtx.textBaseline = 'middle';
    const strLbl = (isExtended && w < 540) ? `${str.num}${str.name}` : `${str.num}弦 ${str.name}`;
    fretCtx.fillText(strLbl, leftLabelW - 6, sy);

    fretCtx.save();
    fretCtx.strokeStyle = state.stringVib[s] > 0.08 ? str.color : theme.stringMetal;
    fretCtx.lineWidth = str.gauge;
    fretCtx.beginPath();
    const vib = state.stringVib[s];
    if (vib > 0.01) {
      const startX = leftLabelW;
      const endX = fretXs[maxFret];
      const phase = now * 0.095;
      const amp = vib * 3.8;
      const steps = 36;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const px = startX + t * (endX - startX);
        const env = Math.sin(t * Math.PI);
        const py = sy + Math.sin(phase + t * 5) * amp * env;
        if (k === 0) fretCtx.moveTo(px, py);
        else fretCtx.lineTo(px, py);
      }
    } else {
      fretCtx.moveTo(leftLabelW, sy);
      fretCtx.lineTo(fretXs[maxFret], sy);
    }
    fretCtx.stroke();
    fretCtx.restore();
  }

  const isDualLabel = Boolean(state.showFretNote && state.showFretDegree);
  const activeChordObj = getActiveMeasureChord();
  const getFretLabels = (midi, fallbackName) => {
    const noteText = fallbackName || '';
    if (midi === null || midi === undefined) {
      return { note: noteText, degree: noteText, isRoot: false, isChordTone: false };
    }
    const degInfo = midiToChordDegreeInfo(midi, activeChordObj);
    return {
      note: noteText,
      degree: degInfo.label,
      isRoot: degInfo.isRoot,
      isChordTone: degInfo.isChordTone,
    };
  };

  // 0) Fretboard Harmonic Map:
  //    Layer A: Scale Tones (subtle background dots for all 7 notes of active key)
  //    Layer B: Chord Tone Polygons (Triad = Triangle, 7th = Quad) + "+5F thicker-string mirror"
  //    Layer C: Chord Tone Circles (Mirror first, then Primary crisp on top)
  const primaryMap = new Map(); // key "s:f" -> { s, f, midi, isRoot, isOctaveRoot }
  const mirrorMap = new Map();
  let activeChordForm = null;
  const hasChords = Boolean(state.chords && state.chords.length > 0);
  const avoidOpen = state.courseId === 'jazz';

  if (state.showAllNotes && state.events.length > 0) {
    const addPrimaryAndMirror = (s, f, midi, isRoot, isOctaveRoot = false, includeMirror = true) => {
      if (s < 0 || s > 3 || f < 0 || f > maxFret) return;
      const pk = `${s}:${f}`;
      const existing = primaryMap.get(pk);
      primaryMap.set(pk, {
        s, f, midi,
        isRoot: Boolean(isRoot || (existing && existing.isRoot)),
        isOctaveRoot: Boolean(isOctaveRoot || (existing && existing.isOctaveRoot)),
      });
      if (includeMirror) {
        const ms = s + 1;
        const mf = f + 5;
        if (ms <= 3 && mf <= maxFret) {
          const mk = `${ms}:${mf}`;
          const exM = mirrorMap.get(mk);
          mirrorMap.set(mk, {
            s: ms, f: mf, midi,
            isRoot: Boolean(isRoot || (exM && exM.isRoot)),
            isOctaveRoot: Boolean(isOctaveRoot || (exM && exM.isOctaveRoot)),
          });
        }
      }
    };

    if (hasChords) {
      // 1) Compact lowest-root chord tones (Triad R-3-5 or 7th R-3-5-7, plus 8) & +5F mirror
      activeChordForm = getChordFormPositions(activeChordObj, { avoidOpenStrings: avoidOpen, maxFret });
      for (const p of activeChordForm.primary) {
        addPrimaryAndMirror(p.stringIdx, p.fret, p.midi, p.isRoot, p.isOctaveRoot, true);
      }
      // 2) Also include scheduled notes played in the active chord segment (whole bar or half-bar for 2 chords/bar)
      const beat = Math.max(0, state.currentBeat || 0);
      const activeM = Math.max(0, Math.min(state.totalMeasures - 1, Math.floor(beat / 4)));
      const barChords = splitMeasureChords(state.chords[activeM]);
      const isTwoChordBar = barChords.length >= 2;
      const segStart = isTwoChordBar
        ? (activeM * 4 + ((beat % 4) >= 2 ? 2 : 0))
        : (activeM * 4);
      const segEnd = segStart + (isTwoChordBar ? 2 : 4);
      const lowRoot = lowestRootMidi(activeChordObj.pc);
      for (const ev of state.events) {
        if (ev.isRest || ev.isMute || !ev.info) continue;
        if (ev.startBeat < segStart - 0.001 || ev.startBeat >= segEnd - 0.001) continue;
        const semi = (((ev.midi - activeChordObj.pc) % 12) + 12) % 12;
        const isLowR = semi === 0 && ev.midi < lowRoot + 12;
        const isOctR = semi === 0 && ev.midi >= lowRoot + 12;
        addPrimaryAndMirror(ev.stringIdx, ev.fret, ev.midi, isLowR, isOctR, true);
        if (ev.extraNotes && ev.extraNotes.length > 0) {
          for (const ex of ev.extraNotes) {
            const eSemi = (((ex.midi - activeChordObj.pc) % 12) + 12) % 12;
            addPrimaryAndMirror(ex.stringIdx, ex.fret, ex.midi, eSemi === 0 && ex.midi < lowRoot + 12, eSemi === 0 && ex.midi >= lowRoot + 12, false);
          }
        }
      }
    } else {
      // Open strings (no chord progression): highlight scheduled open strings cleanly
      const winStartBeat = Math.floor(state.viewStartMeasure) * 4;
      const winEndBeat = (Math.floor(state.viewStartMeasure) + getVisibleBarCount()) * 4;
      for (const ev of state.events) {
        if (ev.isRest || ev.isMute || !ev.info) continue;
        if (ev.startBeat < winStartBeat || ev.startBeat >= winEndBeat) continue;
        addPrimaryAndMirror(ev.stringIdx, ev.fret, ev.midi, false, false, zMax > 0);
      }
    }

    // Remove any mirror entries that overlap a primary entry
    for (const pk of primaryMap.keys()) mirrorMap.delete(pk);
  }

  // Layer A: Subtle Scale Tones (much quieter neutral tone than Chord Tones)
  const stepActiveFret = isStepPracticeActive();
  const showFretGuide = shouldShowStepFretboard();
  if (!showFretGuide) {
    state.stringVib[0] = 0; state.stringVib[1] = 0; state.stringVib[2] = 0; state.stringVib[3] = 0;
  }
  // Pre-compute upcoming lookahead note so Chord/Scale tones can dim non-active, non-upcoming notes
  // whenever 「次を表示」 is ON, putting a clear spotlight on Current Note + Next Note + Animation!
  const lookaheadBeats = 0.85;
  const lookaheadLive = Boolean(showFretGuide && state.showLookahead && state.isPlaying && !state.isCountingIn && state.events.length > 0);
  let upcoming = null;
  let upcomingIdx = -1;
  let beatsUntil = Infinity;
  let wrappedFromEnd = false;
  if (lookaheadLive) {
    const sbLook = stepActiveFret ? getStepBlockBounds() : null;
    for (let ei = 0; ei < state.events.length; ei++) {
      const ev = state.events[ei];
      if (ev.isRest || ev.tieFromPrev || ev.isMute) continue;
      if (sbLook && (ev.startBeat < sbLook.startBeat - 0.001 || ev.startBeat >= sbLook.endBeat - 0.001)) continue;
      const diff = ev.startBeat - state.currentBeat;
      if (diff > 0.015 && diff < beatsUntil) {
        beatsUntil = diff;
        upcoming = ev;
        upcomingIdx = ei;
      }
    }
    if ((!upcoming || beatsUntil > lookaheadBeats) && !stepActiveFret && state.loopMode === 'same') {
      const firstIdx = state.events.findIndex(e => !e.isRest && !e.tieFromPrev && !e.isMute);
      if (firstIdx !== -1) {
        const firstNote = state.events[firstIdx];
        const wrapDiff = (state.totalBeats - state.currentBeat) + firstNote.startBeat;
        if (wrapDiff > 0.015 && wrapDiff < beatsUntil) {
          beatsUntil = wrapDiff;
          upcoming = firstNote;
          upcomingIdx = firstIdx;
          wrappedFromEnd = true;
        }
      }
    }
  }
  const hasActiveUpcoming = Boolean(upcoming && beatsUntil <= lookaheadBeats);
  const upcomingPosKeys = new Set();
  if (hasActiveUpcoming) {
    upcomingPosKeys.add(`${upcoming.stringIdx}:${upcoming.fret}`);
    if (upcoming.extraNotes && upcoming.extraNotes.length > 0) {
      for (const ex of upcoming.extraNotes) upcomingPosKeys.add(`${ex.stringIdx}:${ex.fret}`);
    }
  }
  const currentPosKeys = new Set();
  if (showFretGuide && state.dot.visible && !state.dot.isRest) {
    currentPosKeys.add(`${state.dot.stringIdx}:${state.dot.fret}`);
    if (state.extraDots && state.extraDots.length > 0) {
      for (const ed of state.extraDots) currentPosKeys.add(`${ed.stringIdx}:${ed.fret}`);
    }
  }

  // When Step Practice is in 指板OFF (譜面のみ) phase:
  // Active bright guide (dot / lookahead / ripples / trail) is OFF, while Scale Tones & Chord Tones
  // remain softly/faintly visible according to their checkboxes.
  // When 「次を表示」 is ON: sink non-playing / non-upcoming Chord & Scale tones so Current + Next + Animation pop!
  const bgToneAlpha = showFretGuide ? 1.0 : 0.36;
  const lookaheadDimFactor = (showFretGuide && state.showLookahead)
    ? (lookaheadLive ? 0.30 : 0.56)
    : 1.0;

  if (state.showScaleTones) {
    const curItem = getCurrentItem();
    const isOpenOnly = curItem && (curItem.id === 'open_basic' || curItem.id === 'open_move');
    const scalePcs = isOpenOnly
      ? new Set([4, 9, 2, 7])
      : getKeyScalePcs(state.keySig || 0);
    const maxF = isOpenOnly ? 0 : maxFret;
    const minF = (avoidOpen && !isOpenOnly) ? 1 : 0;
    const scaleDotR = Math.max(6.4, (isDualLabel ? 12.6 : 9.4) * fretScale);
    const scaleFontPx = Math.max(7.2, 10.0 * fretScale);

    fretCtx.save();
    fretCtx.globalAlpha = bgToneAlpha * (lookaheadLive ? 0.38 : (state.showLookahead && showFretGuide ? 0.65 : 1.0));
    for (let s = 0; s < STRINGS.length; s++) {
      for (let f = minF; f <= maxF; f++) {
        const key = `${s}:${f}`;
        if (primaryMap.has(key) || mirrorMap.has(key)) continue;
        const midi = STRINGS[s].openMidi + f;
        const pc = ((midi % 12) + 12) % 12;
        if (!scalePcs.has(pc)) continue;

        const pt = getFretXY(s, f);
        const info = midiToInfo(midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift);
        const lbl = getFretLabels(midi, info.name);

        fretCtx.save();
        fretCtx.beginPath();
        fretCtx.arc(pt.x, pt.y, scaleDotR, 0, Math.PI * 2);
        fretCtx.fillStyle = theme.isLight ? 'rgba(71, 85, 105, 0.16)' : 'rgba(148, 163, 184, 0.22)';
        fretCtx.fill();
        fretCtx.strokeStyle = theme.isLight ? 'rgba(71, 85, 105, 0.48)' : 'rgba(148, 163, 184, 0.52)';
        fretCtx.lineWidth = isExtended ? 0.9 : 1.1;
        fretCtx.stroke();
        fretCtx.fillStyle = theme.isLight ? 'rgba(30, 41, 59, 0.78)' : 'rgba(226, 232, 240, 0.80)';
        if (scaleDotR >= 6.4) {
          drawFretCircleLabel(fretCtx, lbl.note, lbl.degree, pt.x, pt.y, scaleDotR, scaleFontPx, '400', {
            degreeColor: theme.isLight ? 'rgba(79, 70, 229, 0.88)' : 'rgba(196, 181, 253, 0.92)',
            haloColor: theme.isLight ? 'rgba(248, 250, 252, 0.82)' : 'rgba(15, 23, 42, 0.82)',
          });
        }
        fretCtx.restore();
      }
    }
    fretCtx.restore();
  }

  // Layer B: Geometric Chord Polygons (Triad = Triangle, 7th = Quadrilateral) + "+5F Mirror"
  const drawChordPolygon = (vertices, { fillStyle, strokeStyle, lineWidth, dashed }) => {
    if (!vertices || vertices.length < 2) return;
    const pts = vertices.map(v => getFretXY(v.stringIdx, v.fret));
    if (pts.length >= 3) {
      // Order vertices radially around centroid so triangles & quadrilaterals never self-intersect
      let cx = 0;
      let cy = 0;
      for (const p of pts) { cx += p.x; cy += p.y; }
      cx /= pts.length;
      cy /= pts.length;
      pts.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    }

    fretCtx.save();
    fretCtx.globalAlpha = bgToneAlpha * lookaheadDimFactor;
    fretCtx.beginPath();
    fretCtx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      fretCtx.lineTo(pts[i].x, pts[i].y);
    }
    if (pts.length >= 3) {
      fretCtx.closePath();
      fretCtx.fillStyle = fillStyle;
      fretCtx.fill();
    }
    fretCtx.strokeStyle = strokeStyle;
    fretCtx.lineWidth = lineWidth;
    fretCtx.lineJoin = 'round';
    if (dashed) fretCtx.setLineDash([4.5, 3]);
    fretCtx.stroke();
    fretCtx.setLineDash([]);
    fretCtx.restore();
  };

  if (state.showAllNotes && activeChordForm) {
    // Mirror (+5F thicker string) polygon first
    drawChordPolygon(activeChordForm.mirrorPoly, {
      fillStyle: theme.isLight ? 'rgba(2, 132, 199, 0.13)' : 'rgba(56, 189, 248, 0.14)',
      strokeStyle: theme.isLight ? 'rgba(2, 132, 199, 0.72)' : 'rgba(56, 189, 248, 0.72)',
      lineWidth: 1.6,
      dashed: true,
    });
    // Primary chord polygon (Triad triangle or 7th quadrilateral) on top
    drawChordPolygon(activeChordForm.primaryPoly, {
      fillStyle: theme.isLight ? 'rgba(217, 119, 6, 0.18)' : 'rgba(251, 191, 36, 0.20)',
      strokeStyle: theme.isLight ? 'rgba(217, 119, 6, 0.88)' : 'rgba(251, 191, 36, 0.88)',
      lineWidth: 2.0,
      dashed: false,
    });
  }

  // Layer C: Chord Tone Circles (Mirror first, then Primary crisp on top — dimmed when 指板OFF or when 「次を表示」 spotlights current/next!)
  if (state.showAllNotes && state.events.length > 0) {
    fretCtx.save();
    // Draw Mirror (+5F lower-string equivalent form) first so Primary stays crisp on top
    for (const mPos of mirrorMap.values()) {
      const mKey = `${mPos.s}:${mPos.f}`;
      const isSpotlight = currentPosKeys.has(mKey) || upcomingPosKeys.has(mKey);
      const col = STRINGS[mPos.s].color;
      const pt = getFretXY(mPos.s, mPos.f);
      const info = midiToInfo(mPos.midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift);
      const lbl = getFretLabels(mPos.midi, info.name);
      const isRoot = mPos.isRoot || lbl.isRoot;
      const mr = Math.max(7.6, ((isRoot ? 12.8 : 11.8) + (isDualLabel ? 2.6 : 0)) * fretScale);
      const mFont = Math.max(7.8, 11.2 * fretScale);

      fretCtx.save();
      fretCtx.globalAlpha = bgToneAlpha * (isSpotlight ? 1.0 : lookaheadDimFactor);
      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, mr, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(col, isRoot ? (theme.isLight ? 0.32 : 0.30) : (theme.isLight ? 0.24 : 0.22));
      fretCtx.fill();
      fretCtx.strokeStyle = hexAlpha(col, isRoot ? 0.92 : (theme.isLight ? 0.76 : 0.72));
      fretCtx.lineWidth = isRoot ? 2.1 : 1.6;
      fretCtx.setLineDash([4, 2.5]);
      fretCtx.stroke();
      fretCtx.setLineDash([]);
      fretCtx.fillStyle = theme.isLight ? hexAlpha('#0f172a', isRoot ? 0.95 : 0.86) : hexAlpha('#ffffff', isRoot ? 0.96 : 0.86);
      drawFretCircleLabel(fretCtx, lbl.note, lbl.degree, pt.x, pt.y, mr, mFont, isRoot ? '800' : '700', {
        degreeColor: theme.isLight ? 'rgba(67, 56, 202, 0.95)' : 'rgba(221, 214, 254, 0.96)',
        haloColor: theme.isLight ? 'rgba(248, 250, 252, 0.82)' : 'rgba(15, 23, 42, 0.84)',
      });
      fretCtx.restore();
    }

    // Draw Primary Chord Form (lowest-root guitar-style block)
    for (const pPos of primaryMap.values()) {
      const pKey = `${pPos.s}:${pPos.f}`;
      const isSpotlight = currentPosKeys.has(pKey) || upcomingPosKeys.has(pKey);
      const col = STRINGS[pPos.s].color;
      const pt = getFretXY(pPos.s, pPos.f);
      const info = midiToInfo(pPos.midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift);
      const lbl = getFretLabels(pPos.midi, info.name);
      const isRoot = pPos.isRoot || lbl.isRoot;
      const pr = Math.max(8.4, ((isRoot ? 14.0 : 12.8) + (isDualLabel ? 2.6 : 0)) * fretScale);
      const pFont = Math.max(8.2, (isRoot ? 12.6 : 12.0) * fretScale);

      fretCtx.save();
      fretCtx.globalAlpha = bgToneAlpha * (isSpotlight ? 1.0 : lookaheadDimFactor);
      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, pr, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(col, isRoot ? (theme.isLight ? 0.52 : 0.50) : (theme.isLight ? 0.40 : 0.38));
      fretCtx.fill();
      fretCtx.strokeStyle = hexAlpha(col, isRoot ? 1.0 : (theme.isLight ? 0.92 : 0.90));
      fretCtx.lineWidth = isRoot ? 2.6 : 2.0;
      fretCtx.stroke();
      fretCtx.fillStyle = theme.isLight ? '#0f172a' : '#ffffff';
      drawFretCircleLabel(fretCtx, lbl.note, lbl.degree, pt.x, pt.y, pr, pFont, '800', {
        degreeColor: theme.isLight ? '#3730a3' : '#f3e8ff',
        haloColor: theme.isLight ? 'rgba(248, 250, 252, 0.84)' : 'rgba(15, 23, 42, 0.86)',
      });
      fretCtx.restore();
    }
    fretCtx.restore();
  }

  // Dot glide & trail emission
  if (state.dot.visible && !state.dot.isRest) {
    const elapsed = now - state.dot.animStart;
    const tRaw = Math.min(1, Math.max(0, elapsed / state.dot.animDur));
    const ease = 1 - Math.pow(1 - tRaw, 3);
    const prevX = state.dot.x;
    const prevY = state.dot.y;
    state.dot.x = state.dot.fromX + (state.dot.toX - state.dot.fromX) * ease;
    state.dot.y = state.dot.fromY + (state.dot.toY - state.dot.fromY) * ease;

    if (state.showTrail && tRaw < 0.96) {
      const dist = Math.hypot(state.dot.x - prevX, state.dot.y - prevY);
      if (dist > 2) {
        state.trailBlobs.push({
          x: state.dot.x,
          y: state.dot.y,
          color: state.dot.color,
          createdAt: now,
          ttl: 340,
        });
      }
    }
    if (state.extraDots && state.extraDots.length > 0) {
      for (const ed of state.extraDots) {
        const eElap = now - ed.animStart;
        const eTRaw = Math.min(1, Math.max(0, eElap / ed.animDur));
        const eEase = 1 - Math.pow(1 - eTRaw, 3);
        ed.x = ed.fromX + (ed.toX - ed.fromX) * eEase;
        ed.y = ed.fromY + (ed.toY - ed.fromY) * eEase;
      }
    }
  }

  // 1) Unified 「次を表示」: Spotlighted Upcoming Note + Selectable Animation (箒星の尾 / 円の移動 / 矢印)
  const activeDotLabels = getFretLabels(state.dot.midi, state.dot.name);
  if (hasActiveUpcoming) {
    {
      // Determine launch origin (current sounded note position) & exact synchronized flight window
      let prevEv = null;
      if (wrappedFromEnd) {
        for (let pi = state.events.length - 1; pi >= 0; pi--) {
          const cand = state.events[pi];
          if (!cand.isRest && !cand.tieFromPrev && !cand.isMute) { prevEv = cand; break; }
        }
      } else if (upcomingIdx > 0) {
        for (let pi = upcomingIdx - 1; pi >= 0; pi--) {
          const cand = state.events[pi];
          if (!cand.isRest && !cand.tieFromPrev && !cand.isMute) { prevEv = cand; break; }
        }
      }

      const gapBeats = prevEv
        ? Math.max(0.18, wrappedFromEnd
            ? (state.totalBeats - prevEv.startBeat) + upcoming.startBeat
            : (upcoming.startBeat - prevEv.startBeat))
        : lookaheadBeats;
      const flightWindow = Math.min(lookaheadBeats, gapBeats);
      const progress = Math.max(0, Math.min(1, 1 - (beatsUntil / flightWindow)));
      const closeness = Math.max(0, Math.min(1, 1 - (beatsUntil / lookaheadBeats)));

      const pt = getFretXY(upcoming.stringIdx, upcoming.fret);
      const col = STRINGS[upcoming.stringIdx].color;
      const fromPt = prevEv
        ? getFretXY(prevEv.stringIdx, prevEv.fret)
        : (state.dot.visible ? { x: state.dot.x, y: state.dot.y } : pt);
      const fromCol = prevEv ? STRINGS[prevEv.stringIdx].color : (state.dot.color || col);

      // (a) Selectable 「次を表示」 Animation (3 experimental modes: comet / circle / arrow):
      //     All modes use a calm silver-white / slate-blue palette so they stay crisp over chord shapes
      //     without stealing focus from the bright colored active current note.
      const styleMode = (state.lookaheadStyle === 'circle' || state.lookaheadStyle === 'arrow') ? state.lookaheadStyle : 'comet';
      const cometOuter = theme.isLight ? '#334155' : '#e0f2fe';
      const cometCore = theme.isLight ? '#0284c7' : '#ffffff';

      const drawCometTailInto = (targetPt, originPt) => {
        const remain = Math.max(0, Math.min(1, 1 - Math.pow(progress, 1.45)));
        if (remain <= 0.03) return;

        const rawDx = originPt.x - targetPt.x;
        const rawDy = originPt.y - targetPt.y;
        const rawDist = Math.hypot(rawDx, rawDy);

        let ux;
        let uy;
        let fullLen;
        if (rawDist > 10) {
          ux = rawDx / rawDist;
          uy = rawDy / rawDist;
          fullLen = Math.max(78, Math.min(rawDist * 0.82, 118));
        } else {
          const toRight = targetPt.x < (neckLeft + neckW * 0.72);
          ux = toRight ? 1 : -1;
          uy = 0;
          fullLen = 78;
        }

        const curLen = Math.max(10, fullLen * remain);
        const tailX = targetPt.x + ux * curLen;
        const tailY = targetPt.y + uy * curLen;
        const nx = -uy;
        const ny = ux;

        const baseHalfW = 10.5 * (0.30 + 0.70 * remain);
        const peakAlpha = (theme.isLight ? 0.56 : 0.68) * (0.35 + 0.65 * remain);

        const tailGrad = fretCtx.createLinearGradient(targetPt.x, targetPt.y, tailX, tailY);
        tailGrad.addColorStop(0, hexAlpha(cometOuter, peakAlpha));
        tailGrad.addColorStop(0.52, hexAlpha(cometOuter, peakAlpha * 0.56));
        tailGrad.addColorStop(0.86, hexAlpha(cometOuter, peakAlpha * 0.18));
        tailGrad.addColorStop(1, hexAlpha(cometOuter, 0.0));

        fretCtx.save();
        fretCtx.beginPath();
        fretCtx.moveTo(targetPt.x + nx * baseHalfW, targetPt.y + ny * baseHalfW);
        fretCtx.lineTo(tailX, tailY);
        fretCtx.lineTo(targetPt.x - nx * baseHalfW, targetPt.y - ny * baseHalfW);
        fretCtx.closePath();
        fretCtx.fillStyle = tailGrad;
        fretCtx.fill();

        const spineGrad = fretCtx.createLinearGradient(targetPt.x, targetPt.y, tailX, tailY);
        spineGrad.addColorStop(0, hexAlpha(cometCore, Math.min(0.85, peakAlpha + 0.15)));
        spineGrad.addColorStop(0.62, hexAlpha(cometCore, peakAlpha * 0.42));
        spineGrad.addColorStop(1, hexAlpha(cometCore, 0.0));
        fretCtx.strokeStyle = spineGrad;
        fretCtx.lineWidth = Math.max(1.4, 2.8 * remain);
        fretCtx.lineCap = 'round';
        fretCtx.beginPath();
        fretCtx.moveTo(targetPt.x, targetPt.y);
        fretCtx.lineTo(tailX, tailY);
        fretCtx.stroke();
        fretCtx.restore();
      };

      // Mode 2: 「円の移動」 — models the left-hand finger moving ahead of the right-hand pluck
      // Arrives cleanly on the upcoming fret slightly before the beat (~80% progress) and stands by!
      const drawMovingCircleInto = (targetPt, originPt, targetCol) => {
        const rawDx = targetPt.x - originPt.x;
        const rawDy = targetPt.y - originPt.y;
        const rawDist = Math.hypot(rawDx, rawDy);
        const moveRaw = Math.min(1, progress / 0.80);
        const eased = 1 - Math.pow(1 - moveRaw, 3); // brisk start, crisp early arrival on target fret!

        fretCtx.save();
        if (rawDist > 10) {
          const cx = originPt.x + rawDx * eased;
          const cy = originPt.y + rawDy * eased;

          // Subtle straight guide track behind the moving finger circle
          const trackGrad = fretCtx.createLinearGradient(originPt.x, originPt.y, cx, cy);
          trackGrad.addColorStop(0, hexAlpha(cometOuter, 0.0));
          trackGrad.addColorStop(1, hexAlpha(cometOuter, 0.30));
          fretCtx.strokeStyle = trackGrad;
          fretCtx.lineWidth = 2.0;
          fretCtx.lineCap = 'round';
          fretCtx.beginPath();
          fretCtx.moveTo(originPt.x, originPt.y);
          fretCtx.lineTo(cx, cy);
          fretCtx.stroke();

          // Calm translucent moving circle representing the pre-positioning left-hand finger
          const settled = moveRaw >= 0.99;
          const cR = settled ? (12.2 - (progress - 0.80) * 6.0) : (10.6 + eased * 1.6);
          fretCtx.beginPath();
          fretCtx.arc(cx, cy, Math.max(9.5, cR), 0, Math.PI * 2);
          fretCtx.fillStyle = hexAlpha(cometOuter, settled ? 0.34 : 0.24);
          fretCtx.fill();
          fretCtx.lineWidth = settled ? 2.4 : 2.0;
          fretCtx.strokeStyle = hexAlpha(settled ? targetCol : cometCore, settled ? 0.86 : 0.78);
          fretCtx.stroke();
        } else {
          // Same-fret repeat: subtle finger re-press converging circle on the fret
          const cR = 19.5 - eased * 7.5;
          fretCtx.beginPath();
          fretCtx.arc(targetPt.x, targetPt.y, Math.max(10, cR), 0, Math.PI * 2);
          fretCtx.fillStyle = hexAlpha(cometOuter, 0.14 + eased * 0.16);
          fretCtx.fill();
          fretCtx.lineWidth = 2.0;
          fretCtx.strokeStyle = hexAlpha(cometCore, 0.48 + eased * 0.34);
          fretCtx.stroke();
        }
        fretCtx.restore();
      };

      // Mode 3: 「矢印」 — crisp straight directional arrow from current note -> upcoming note
      const drawArrowInto = (targetPt, originPt) => {
        const remain = Math.max(0, Math.min(1, 1 - Math.pow(progress, 1.8)));
        if (remain <= 0.04) return;

        const rawDx = targetPt.x - originPt.x;
        const rawDy = targetPt.y - originPt.y;
        const rawDist = Math.hypot(rawDx, rawDy);
        const alpha = (theme.isLight ? 0.68 : 0.78) * (0.45 + 0.55 * remain);

        fretCtx.save();
        if (rawDist > 26) {
          const ux = rawDx / rawDist;
          const uy = rawDy / rawDist;
          const nx = -uy;
          const ny = ux;
          const startPad = 17;
          const endPad = 15;
          // Start point pulls smoothly forward toward the target as the beat approaches
          const usableLen = Math.max(14, rawDist - startPad - endPad);
          const curStartOff = startPad + usableLen * (1 - remain) * 0.55;
          const sx = originPt.x + ux * curStartOff;
          const sy = originPt.y + uy * curStartOff;
          const ex = targetPt.x - ux * endPad;
          const ey = targetPt.y - uy * endPad;

          const headLen = Math.min(13, Math.max(8, Math.hypot(ex - sx, ey - sy) * 0.42));
          const headHalfW = headLen * 0.52;
          const shaftEndX = ex - ux * (headLen * 0.78);
          const shaftEndY = ey - uy * (headLen * 0.78);

          const shaftGrad = fretCtx.createLinearGradient(sx, sy, ex, ey);
          shaftGrad.addColorStop(0, hexAlpha(cometOuter, alpha * 0.25));
          shaftGrad.addColorStop(1, hexAlpha(cometCore, alpha));

          fretCtx.strokeStyle = shaftGrad;
          fretCtx.lineWidth = 3.0;
          fretCtx.lineCap = 'round';
          fretCtx.beginPath();
          fretCtx.moveTo(sx, sy);
          fretCtx.lineTo(shaftEndX, shaftEndY);
          fretCtx.stroke();

          // Clean triangular arrowhead pointing directly into targetPt
          fretCtx.beginPath();
          fretCtx.moveTo(ex, ey);
          fretCtx.lineTo(ex - ux * headLen + nx * headHalfW, ey - uy * headLen + ny * headHalfW);
          fretCtx.lineTo(ex - ux * headLen - nx * headHalfW, ey - uy * headLen - ny * headHalfW);
          fretCtx.closePath();
          fretCtx.fillStyle = hexAlpha(cometCore, alpha);
          fretCtx.fill();
        } else {
          // Same-fret repeat (or very adjacent): short crisp downward/inward pointer arrow toward targetPt
          const fromAbove = targetPt.y >= (topPad + neckH * 0.32);
          const dirY = fromAbove ? 1 : -1;
          const tipY = targetPt.y - dirY * 14;
          const tailY = tipY - dirY * (14 + 10 * remain);
          fretCtx.strokeStyle = hexAlpha(cometCore, alpha);
          fretCtx.lineWidth = 2.6;
          fretCtx.lineCap = 'round';
          fretCtx.beginPath();
          fretCtx.moveTo(targetPt.x, tailY);
          fretCtx.lineTo(targetPt.x, tipY - dirY * 5);
          fretCtx.stroke();

          fretCtx.beginPath();
          fretCtx.moveTo(targetPt.x, tipY);
          fretCtx.lineTo(targetPt.x - 5.5, tipY - dirY * 8);
          fretCtx.lineTo(targetPt.x + 5.5, tipY - dirY * 8);
          fretCtx.closePath();
          fretCtx.fillStyle = hexAlpha(cometCore, alpha);
          fretCtx.fill();
        }
        fretCtx.restore();
      };

      const drawLookaheadMotion = (targetPt, originPt, targetCol) => {
        if (styleMode === 'circle') drawMovingCircleInto(targetPt, originPt, targetCol);
        else if (styleMode === 'arrow') drawArrowInto(targetPt, originPt);
        else drawCometTailInto(targetPt, originPt);
      };

      drawLookaheadMotion(pt, fromPt, col);

      // (b) Spotlighted Upcoming Note Target (stays crisp even when the next note is a passing/next-bar note not in current Chord Tones!)
      const ringR = 17.5 - closeness * 3.5;
      const drawLookaheadTarget = (tPt, tCol, tMidi, tName, tKey) => {
        const alreadyBrightChord = state.showAllNotes && (primaryMap.has(tKey) || mirrorMap.has(tKey));
        fretCtx.save();
        if (!alreadyBrightChord) {
          const ur = Math.max(8.4, (12.8 + (isDualLabel ? 2.4 : 0)) * fretScale);
          const uFont = Math.max(8.2, 11.8 * fretScale);
          const uLbl = getFretLabels(tMidi, tName);
          fretCtx.beginPath();
          fretCtx.arc(tPt.x, tPt.y, ur, 0, Math.PI * 2);
          fretCtx.fillStyle = hexAlpha(tCol, theme.isLight ? 0.34 : 0.36);
          fretCtx.fill();
          fretCtx.strokeStyle = hexAlpha(tCol, 0.92);
          fretCtx.lineWidth = 2.0;
          fretCtx.stroke();
          fretCtx.fillStyle = theme.isLight ? '#0f172a' : '#ffffff';
          drawFretCircleLabel(fretCtx, uLbl.note, uLbl.degree, tPt.x, tPt.y, ur, uFont, '800', {
            degreeColor: theme.isLight ? '#3730a3' : '#f3e8ff',
            haloColor: theme.isLight ? 'rgba(248, 250, 252, 0.84)' : 'rgba(15, 23, 42, 0.86)',
          });
        } else {
          fretCtx.beginPath();
          fretCtx.arc(tPt.x, tPt.y, 13.5, 0, Math.PI * 2);
          fretCtx.fillStyle = hexAlpha(tCol, 0.14 + closeness * 0.14);
          fretCtx.fill();
        }

        fretCtx.beginPath();
        fretCtx.arc(tPt.x, tPt.y, ringR, 0, Math.PI * 2);
        fretCtx.strokeStyle = hexAlpha(tCol, 0.42 + closeness * 0.38);
        fretCtx.lineWidth = 1.8;
        fretCtx.setLineDash([3.5, 3]);
        fretCtx.stroke();
        fretCtx.setLineDash([]);
        fretCtx.restore();
      };

      // If upcoming is a double-stop, draw motion & spotlight target for companion note too!
      if (upcoming.extraNotes && upcoming.extraNotes.length > 0) {
        for (const ex of upcoming.extraNotes) {
          const ePt = getFretXY(ex.stringIdx, ex.fret);
          const eCol = STRINGS[ex.stringIdx].color;
          drawLookaheadMotion(ePt, fromPt, eCol);
          fretCtx.save();
          fretCtx.strokeStyle = hexAlpha('#f59e0b', 0.38 + closeness * 0.4);
          fretCtx.lineWidth = 2.0;
          fretCtx.setLineDash([4, 3]);
          fretCtx.beginPath();
          fretCtx.moveTo(pt.x, pt.y);
          fretCtx.lineTo(ePt.x, ePt.y);
          fretCtx.stroke();
          fretCtx.setLineDash([]);
          fretCtx.restore();
          const eName = ex.info ? ex.info.name : midiToInfo(ex.midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift).name;
          drawLookaheadTarget(ePt, eCol, ex.midi, eName, `${ex.stringIdx}:${ex.fret}`);
        }
      }
      const upName = upcoming.info ? upcoming.info.name : midiToInfo(upcoming.midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift).name;
      drawLookaheadTarget(pt, col, upcoming.midi, upName, `${upcoming.stringIdx}:${upcoming.fret}`);
    }
  }

  // 4) Attack ripples (hidden during Step Phase ① 譜面のみ)
  state.ripples = state.ripples.filter(r => now - r.createdAt < r.ttl);
  if (showFretGuide) {
    for (const r of state.ripples) {
      const progress = (now - r.createdAt) / r.ttl;
      const radius = 14 + progress * 24;
      const alpha = (1 - progress) * 0.7;
      fretCtx.save();
      fretCtx.beginPath();
      fretCtx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      fretCtx.strokeStyle = hexAlpha(r.color, alpha);
      fretCtx.lineWidth = 2.5 * (1 - progress) + 0.5;
      fretCtx.stroke();
      fretCtx.restore();
    }
  }

  // 5) Main Moving Dot (● — hidden during Step Phase ① 譜面のみ!)
  if (showFretGuide && state.dot.visible) {
    const attackElapsed = now - state.dot.attackTime;
    const bounce = attackElapsed < 140 ? 1 + 0.22 * Math.sin((attackElapsed / 140) * Math.PI) : 1;
    const dotBaseR = Math.max(10.8, (isDualLabel ? 18.6 : 14.5) * Math.max(0.76, fretScale));
    const dotFontPx = Math.max(9.2, 13.2 * Math.max(0.74, fretScale));
    const r = dotBaseR * bounce;
    const dotColor = STRINGS[state.dot.stringIdx].color;

    // 5a) Double-stop / Polyphony simultaneous companion dots & grip connector line
    if (!state.dot.isRest && !state.dot.isMute && state.extraDots && state.extraDots.length > 0) {
      for (const ed of state.extraDots) {
        const eCol = STRINGS[ed.stringIdx].color;
        const eElap = now - ed.attackTime;
        const eBounce = eElap < 140 ? 1 + 0.20 * Math.sin((eElap / 140) * Math.PI) : 1;
        const er = dotBaseR * eBounce;
        const eLabels = getFretLabels(ed.midi, ed.name);

        // Glowing double-stop grip connector linking melody dot & bass/chord-tone dot
        fretCtx.save();
        const connGrad = fretCtx.createLinearGradient(state.dot.x, state.dot.y, ed.x, ed.y);
        connGrad.addColorStop(0, hexAlpha(dotColor, 0.85));
        connGrad.addColorStop(1, hexAlpha(eCol, 0.85));
        fretCtx.strokeStyle = connGrad;
        fretCtx.lineWidth = 3.2;
        fretCtx.lineCap = 'round';
        fretCtx.beginPath();
        fretCtx.moveTo(state.dot.x, state.dot.y);
        fretCtx.lineTo(ed.x, ed.y);
        fretCtx.stroke();

        // Companion dot halo + solid circle + label
        fretCtx.beginPath();
        fretCtx.arc(ed.x, ed.y, er + 5, 0, Math.PI * 2);
        fretCtx.fillStyle = hexAlpha(eCol, 0.28);
        fretCtx.fill();

        fretCtx.beginPath();
        fretCtx.arc(ed.x, ed.y, er, 0, Math.PI * 2);
        fretCtx.fillStyle = eCol;
        fretCtx.fill();
        fretCtx.lineWidth = 2.2;
        fretCtx.strokeStyle = theme.isLight ? '#ffffff' : '#0b0f19';
        fretCtx.stroke();

        fretCtx.fillStyle = '#0b0f19';
        drawFretCircleLabel(fretCtx, eLabels.note, eLabels.degree, ed.x, ed.y, er, dotFontPx, '800', {
          noteColor: '#0b0f19',
          degreeColor: 'rgba(15, 23, 42, 0.88)',
          haloColor: hexAlpha(eCol, 0.72),
        });
        fretCtx.restore();
      }
    }

    fretCtx.save();
    if (state.dot.isRest) {
      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, Math.max(8, 12 * fretScale), 0, Math.PI * 2);
      fretCtx.strokeStyle = theme.muted;
      fretCtx.lineWidth = 2;
      fretCtx.setLineDash([3, 3]);
      fretCtx.stroke();
    } else if (state.dot.isMute) {
      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, r * 0.92, 0, Math.PI * 2);
      fretCtx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(17,24,39,0.90)';
      fretCtx.fill();
      fretCtx.lineWidth = 2.6;
      fretCtx.strokeStyle = dotColor;
      fretCtx.setLineDash([4, 2.5]);
      fretCtx.stroke();
      fretCtx.setLineDash([]);

      fretCtx.fillStyle = theme.isLight ? '#111827' : '#f9fafb';
      drawFretNoteText(fretCtx, '×', state.dot.x, state.dot.y, dotFontPx + 1.5, '800');
    } else {
      // Luminous landing flash on attack arrival!
      const glowLife = attackElapsed < 240 ? Math.max(0, 1 - attackElapsed / 240) : 0;
      if (glowLife > 0) {
        fretCtx.beginPath();
        fretCtx.arc(state.dot.x, state.dot.y, r + 6 + (1 - glowLife) * 8, 0, Math.PI * 2);
        fretCtx.fillStyle = hexAlpha('#ffffff', glowLife * 0.42);
        fretCtx.fill();
      }

      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, r + 5, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(dotColor, 0.28 + glowLife * 0.35);
      fretCtx.fill();

      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, r, 0, Math.PI * 2);
      fretCtx.fillStyle = dotColor;
      fretCtx.fill();
      fretCtx.lineWidth = glowLife > 0 ? 2.8 : 2.2;
      fretCtx.strokeStyle = glowLife > 0.25 ? '#ffffff' : (theme.isLight ? '#ffffff' : '#0b0f19');
      fretCtx.stroke();

      fretCtx.fillStyle = '#0b0f19';
      drawFretCircleLabel(fretCtx, activeDotLabels.note, activeDotLabels.degree, state.dot.x, state.dot.y, r, dotFontPx, '800', {
        noteColor: '#0b0f19',
        degreeColor: 'rgba(15, 23, 42, 0.88)',
        haloColor: hexAlpha(dotColor, 0.72),
      });
    }
    fretCtx.restore();
  }

  // 6) Clean unobstructed fretboard during Step Practice (no giant center pill covering strings!)
  // During 指板OFF (譜面のみ), active guide dot/lookahead/ripples are off while Chord/Scale tones dim softly if checked.
}

function getActiveMeasureChord() {
  const beat = Math.max(0, state.currentBeat || 0);
  const activeM = Math.max(0, Math.min(state.totalMeasures - 1, Math.floor(beat / 4)));
  if (state.chords && state.chords[activeM]) {
    const parts = splitMeasureChords(state.chords[activeM]);
    const sym = (parts.length >= 2 && (beat % 4) >= 2) ? parts[1] : parts[0];
    return parseChord(sym);
  }
  const tonicPc = (((state.keySig || 0) * 7) % 12 + 12) % 12;
  return { symbol: '', pc: tonicPc, quality: '', def: { triad: [0, 4, 7], seventh: [0, 4, 7, 11] } };
}

function midiToChordDegreeInfo(midi, chordObj) {
  const lowRoot = lowestRootMidi(chordObj.pc);
  const semi = (((midi - chordObj.pc) % 12) + 12) % 12;
  const chordTones = chordObj && chordObj.def && chordObj.def.seventh ? chordObj.def.seventh : [0, 4, 7];
  const isOctaveRoot = semi === 0 && midi >= lowRoot + 12;
  const isLowRoot = semi === 0 && !isOctaveRoot;
  return {
    label: semi === 0 ? (isOctaveRoot ? '8' : 'R') : DEGREE_LABELS[semi],
    isRoot: isLowRoot,
    isOctaveRoot,
    isChordTone: chordTones.includes(semi),
  };
}

// =========================================================================
// 8. Playback Clock, Measure Progress Strip & Event Synchronization
// =========================================================================
function findEventIndexAtBeat(beat) {
  for (let i = 0; i < state.events.length; i++) {
    const ev = state.events[i];
    if (beat >= ev.startBeat - 0.001 && beat < ev.startBeat + ev.duration - 0.001) {
      return i;
    }
  }
  return -1;
}

function resetLoopProgress() {
  state.loopMax = getEffectiveLoopMax();
  state.loopCount = 1;
  state.loopCompleted = false;
  updateLoopStatusBadge();
}

function startPlayback(options = {}) {
  const { useCountIn = true, isNextScore = false, initialCountOffset = 0 } = options;
  ensureAudio();
  const clockNow = getClockSec();
  const wasCompletedRegen = state.loopCompleted && isRegenLoopActive();
  if (!isNextScore && (state.loopCompleted || state.inStandby)) {
    resetLoopProgress();
  }
  if (wasCompletedRegen) {
    generateScore();
  }

  const stepActive = isStepPracticeActive();
  const bounds = stepActive ? getStepBlockBounds() : null;
  let targetBeat;
  if (stepActive) {
    if (state.inStandby || state.currentBeat < bounds.startBeat - 0.05 || state.currentBeat >= bounds.endBeat - 0.05) {
      state.stepPhaseIdx = 0;
      if (state.loopCompleted || state.inStandby) state.stepSetCount = 1;
      targetBeat = bounds.startBeat;
    } else {
      targetBeat = state.currentBeat;
    }
    updateStepPracticeUI();
  } else {
    targetBeat = (state.inStandby || state.currentBeat >= state.totalBeats - 0.05)
      ? 0
      : state.currentBeat;
  }

  state.isPlaying = true;
  state.previewNote = null;

  if (useCountIn) {
    state.isCountingIn = true;
    state.countInStartAudioTime = clockNow;
    state.countInOffsetBeats = initialCountOffset;
    state.countInBeat = initialCountOffset;
    state.lastCountInClick = -1;
    state.countInTargetBeat = targetBeat;
    state.countInIsNextScore = Boolean(isNextScore);
    state.lastTriggeredIndex = -1;
    state.lastClickBeat = -1;
    updateCountInIndicator(1);
  } else {
    state.isCountingIn = false;
    state.countInIsNextScore = false;
    updateCountInUI(false);
    state.playStartAudioTime = clockNow;
    if (state.inStandby) {
      const sb = stepActive ? targetBeat : getCurrentStandbyBeat();
      state.inStandby = false;
      state.currentBeat = sb;
      state.playOffsetBeats = sb;
      state.lastTriggeredIndex = -1;
      state.lastClickBeat = -1;
    } else {
      state.playOffsetBeats = targetBeat;
      const curIdx = findEventIndexAtBeat(state.playOffsetBeats);
      if (curIdx !== -1 && (state.playOffsetBeats - state.events[curIdx].startBeat) > 0.06) {
        state.lastTriggeredIndex = curIdx;
      } else {
        state.lastTriggeredIndex = -1;
      }
      state.lastClickBeat = (state.playOffsetBeats - Math.floor(state.playOffsetBeats)) > 0.06
        ? Math.floor(state.playOffsetBeats)
        : -1;
    }
  }
  updatePlayButton();
}

function syncNeonRightCluster() {
  // Neon Bar now stays 100% full-width pure musical meaning (Count-In uses the 4-beat Click Indicator below!).
}

function updateCountInUI(active, countNum = 1) {
  state.indicatorCountNum = active ? Math.max(1, Math.min(4, countNum)) : 0;
  if (active) state.activeIndicatorBeat = -1;
  updateClickIndicatorUI();
}

function pausePlayback() {
  state.isPlaying = false;
  if (state.isCountingIn) {
    state.isCountingIn = false;
    state.countInIsNextScore = false;
  } else {
    state.playOffsetBeats = state.currentBeat;
  }
  state.activeIndicatorBeat = -1;
  updateCountInUI(false);
  stopActiveBassVoice();
  updatePlayButton();
  updateBeatIndicator(Math.max(0, state.currentBeat));
}

function stopPlayback(options = {}) {
  const { keepCompletedBanner = false, keepStepMeasure = false } = options;
  state.isPlaying = false;
  state.isCountingIn = false;
  state.countInIsNextScore = false;
  state.activeIndicatorBeat = -1;
  updateCountInUI(false);
  if (!keepCompletedBanner) {
    state.loopCompleted = false;
  }
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure });
  updatePlayButton();
  refreshNeonLoopStatus(Boolean(keepCompletedBanner));
}

function rewindToStart() {
  const wasPlaying = state.isPlaying;
  resetLoopProgress();
  state.stepStartMeasure = 0;
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.isCountingIn = false;
  state.countInIsNextScore = false;
  updateCountInUI(false);
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: false });
  if (wasPlaying) {
    startPlayback({ useCountIn: true });
  }
}

function playOnly() {
  if (state.isPlaying) return;
  if (state.settingsDrawerOpen) {
    setSettingsDrawerOpen(false);
  }
  const stepEnd = isStepPracticeActive() ? getStepBlockBounds().endBeat : state.totalBeats;
  const isFreshStart = state.inStandby || state.currentBeat >= stepEnd - 0.05;
  startPlayback({ useCountIn: isFreshStart });
}

function handleStopButtonClick() {
  if (state.isPlaying) {
    if (state.isCountingIn) {
      stopPlayback({ keepStepMeasure: isStepPracticeActive() && state.stepScope === 'single' });
    } else {
      pausePlayback();
    }
  } else {
    stopPlayback({ keepStepMeasure: isStepPracticeActive() && state.stepScope === 'single' });
  }
}

function togglePlayback() {
  if (state.isPlaying) {
    pausePlayback();
  } else {
    playOnly();
  }
}

function jumpToMeasure(m) {
  const clampedM = Math.max(0, Math.min(state.totalMeasures - 1, m));
  const targetBeat = clampedM * 4;
  if (isStepPracticeActive()) {
    state.stepStartMeasure = clampedM;
    state.stepPhaseIdx = 0;
    state.stepSetCount = 1;
    updateStepPracticeUI();
  }
  state.inStandby = false;
  state.isCountingIn = false;
  state.countInIsNextScore = false;
  state.loopCompleted = false;
  updateCountInUI(false);
  state.currentBeat = targetBeat;
  state.playOffsetBeats = targetBeat;
  state.viewStartMeasure = getTargetViewStartMeasure(targetBeat);
  if (state.isPlaying) {
    state.playStartAudioTime = getClockSec();
    state.lastTriggeredIndex = -1;
    state.lastClickBeat = -1;
  } else {
    updateBeatIndicator(targetBeat);
    updateMeasureProgressUI(clampedM, true);
    const idx = findEventIndexAtBeat(targetBeat);
    if (idx !== -1) {
      const ev = state.events[idx];
      state.lastTriggeredIndex = idx;
      if (ev.isRest) {
        stopActiveBassVoice();
        triggerDotMove(0, 0, null, [], true);
      } else if (ev.isMute) {
        playBassMute();
        triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, '×', true);
      } else {
        playEventAudio(ev, state.bpm / 60, { isSequentialTie: false });
        triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, ev.info ? ev.info.name : '', false, ev.extraNotes);
      }
    }
  }
}

function updatePlayButton() {
  const btn = document.getElementById('btnPlay');
  // Play button stays strictly "▶ 再生" (never morphs into Pause; Stop button handles stopping!)
  document.getElementById('playIcon').textContent = '▶';
  document.getElementById('playLabel').textContent = '再生';
  btn.setAttribute('aria-pressed', String(state.isPlaying));
}

function updateCountInIndicator(countNum) {
  updateCountInUI(true, countNum);
  if (state.loopMode === 'none') {
    document.getElementById('beatIndicator').textContent = `カウント ${countNum} / 4`;
  } else {
    const modeLabel = isRegenLoopActive() ? '新譜' : 'ループ';
    document.getElementById('beatIndicator').textContent = `${modeLabel} ${state.loopCount}/${state.loopMax} ・ カウント ${countNum} / 4`;
  }
}

function updateBeatIndicator(beat) {
  const clamped = Math.max(0, Math.min(state.totalBeats - 0.001, beat));
  const absM = Math.floor(clamped / 4);
  const b = Math.floor(clamped % 4) + 1;
  if (state.loopMode === 'none') {
    document.getElementById('beatIndicator').textContent = `小節 ${absM + 1} / ${state.totalMeasures} ・ 拍 ${b}`;
    return;
  }
  const modeLabel = isRegenLoopActive() ? '新譜' : 'ループ';
  if (state.loopCompleted) {
    document.getElementById('beatIndicator').textContent = `${modeLabel} ${state.loopMax} / ${state.loopMax} 完了！`;
    return;
  }
  if (isRegenLoopActive()) {
    const unitM = Math.max(1, state.unitMeasures || 4);
    const curRound = Math.min(state.loopMax, Math.floor(absM / unitM) + 1);
    const inRoundM = (absM % unitM) + 1;
    document.getElementById('beatIndicator').textContent = `${modeLabel} ${curRound}/${state.loopMax} ・ 小節 ${inRoundM} / ${unitM} ・ 拍 ${b}`;
  } else {
    document.getElementById('beatIndicator').textContent = `${modeLabel} ${state.loopCount}/${state.loopMax} ・ 小節 ${absM + 1} / ${state.totalMeasures} ・ 拍 ${b}`;
  }
}

function buildMeasureProgressUI() {
  // Measure progress strip removed from Neon Bar (measure numbers are already shown directly on the staff).
  syncNeonRightCluster();
}

function updateMeasureProgressUI(activeMeasure) {
  state.lastProgressMeasure = activeMeasure;
}

function tick(now) {
  requestAnimationFrame(tick);

  if (state.isPlaying) {
    const beatsPerSec = state.bpm / 60;
    const clockNow = getClockSec();

    // Phase 1: 4-Beat Count-In before starting
    if (state.isCountingIn) {
      const cElapsed = state.countInOffsetBeats + (clockNow - state.countInStartAudioTime) * beatsPerSec;
      if (cElapsed < 4) {
        state.countInBeat = cElapsed;
        const cInt = Math.floor(cElapsed);
        if (cInt >= 0 && cInt < 4 && cInt !== state.lastCountInClick) {
          state.lastCountInClick = cInt;
          playClick(cInt === 0, true);
          updateCountInIndicator(cInt + 1);
        }
      } else {
        // Phase-locked handoff from Beat 4 of count-in to exact targetBeat
        const overshoot = cElapsed - 4;
        const startBeat = state.countInTargetBeat;
        state.isCountingIn = false;
        state.countInIsNextScore = false;
        updateCountInUI(false);
        state.inStandby = false;
        state.playOffsetBeats = startBeat + overshoot;
        state.playStartAudioTime = clockNow;
        if (startBeat > 0) {
          const curIdx = findEventIndexAtBeat(state.playOffsetBeats);
          if (curIdx !== -1 && (state.playOffsetBeats - state.events[curIdx].startBeat) > 0.06) {
            state.lastTriggeredIndex = curIdx;
          } else {
            state.lastTriggeredIndex = -1;
          }
          state.lastClickBeat = (state.playOffsetBeats - Math.floor(state.playOffsetBeats)) > 0.06
            ? Math.floor(state.playOffsetBeats)
            : -1;
        } else {
          state.lastTriggeredIndex = -1;
          state.lastClickBeat = -1;
        }
      }
    }

    // Phase 2: Active Score Playback
    if (state.isPlaying && !state.isCountingIn) {
      const elapsedSec = clockNow - state.playStartAudioTime;
      let beat = state.playOffsetBeats + elapsedSec * beatsPerSec;

      // In 新譜ループ mode, proactively append the next freshly generated score
      // ahead of the playhead so bars scroll forward smoothly without sudden jumps!
      if (isRegenLoopActive() && state.appendedRounds < state.loopMax) {
        const curAbsM = Math.floor(Math.max(0, beat) / 4);
        const lookaheadMargin = Math.max(4, state.unitMeasures || 4);
        while (state.appendedRounds < state.loopMax && curAbsM >= state.totalMeasures - lookaheadMargin) {
          if (!appendNextScoreChunk()) break;
        }
      }

      // Step Practice Block Boundary Engine (譜面ー指板ガイドー演奏 / 指板ガイドー演奏 / 譜面ー演奏)
      if (isStepPracticeActive()) {
        const bounds = getStepBlockBounds();
        if (beat >= bounds.endBeat) {
          stopActiveBassVoice();
          const overshoot = Math.max(0, beat - bounds.endBeat);
          const seq = getStepSequence();
          if (state.stepPhaseIdx + 1 < seq.length) {
            // Advance seamlessly to next phase within the same measure block
            state.stepPhaseIdx += 1;
            beat = bounds.startBeat + overshoot;
            state.playStartAudioTime = clockNow;
            state.playOffsetBeats = beat;
            state.lastTriggeredIndex = -1;
            state.lastClickBeat = -1;
            state.extraDots = [];
            updateStepPracticeUI();
          } else if (state.stepScope === 'single') {
            // 単小節練習: Round 1 walks Step 1..N; Round 2..repeat repeats ONLY the final step (seq.length - 1)!
            if (state.stepSetCount < state.stepSingleRepeat) {
              state.stepSetCount += 1;
              state.stepPhaseIdx = seq.length - 1;
              beat = bounds.startBeat + overshoot;
              state.playStartAudioTime = clockNow;
              state.playOffsetBeats = beat;
              state.lastTriggeredIndex = -1;
              state.lastClickBeat = -1;
              state.extraDots = [];
              updateStepPracticeUI();
            } else {
              state.loopCompleted = true;
              stopPlayback({ keepCompletedBanner: true, keepStepMeasure: true });
            }
          } else {
            // ×通し練習: Within each chunk, Round 1 walks Step 1..N; Round 2..repeat repeats ONLY the final step!
            // When advancing to the next new bar chunk, resets back to Step 1 (phase 0) for fresh sight-reading!
            if (state.stepSetCount < state.stepFullRepeat) {
              state.stepSetCount += 1;
              state.stepPhaseIdx = seq.length - 1;
              beat = bounds.startBeat + overshoot;
              state.playStartAudioTime = clockNow;
              state.playOffsetBeats = beat;
              state.lastTriggeredIndex = -1;
              state.lastClickBeat = -1;
              state.extraDots = [];
              updateStepPracticeUI();
            } else if (bounds.endM < state.totalMeasures) {
              state.stepStartMeasure = bounds.endM;
              state.stepPhaseIdx = 0;
              state.stepSetCount = 1;
              const nextBounds = getStepBlockBounds();
              beat = nextBounds.startBeat + overshoot;
              state.playStartAudioTime = clockNow;
              state.playOffsetBeats = beat;
              state.lastTriggeredIndex = -1;
              state.lastClickBeat = -1;
              state.extraDots = [];
              updateStepPracticeUI();
            } else {
              state.loopCompleted = true;
              stopPlayback({ keepCompletedBanner: true, keepStepMeasure: false });
            }
          }
        }
      } else if (beat >= state.totalBeats) {
        if (state.loopMode === 'none') {
          stopPlayback();
        } else if (isRegenLoopActive()) {
          if (state.appendedRounds < state.loopMax && appendNextScoreChunk()) {
            // Seamlessly continue forward into newly appended score
          } else {
            // Safety stop: all 10 rounds of 新譜ループ completed!
            state.loopCompleted = true;
            stopPlayback({ keepCompletedBanner: true });
          }
        } else if (state.loopCount < state.loopMax) {
          state.loopCount += 1;
          beat = beat % state.totalBeats;
          state.playStartAudioTime = clockNow;
          state.playOffsetBeats = beat;
          state.lastTriggeredIndex = -1;
          state.lastClickBeat = -1;
          refreshNeonLoopStatus(false);
        } else {
          // Safety stop: always stop automatically after 10 rounds in both loop modes
          state.loopCompleted = true;
          stopPlayback({ keepCompletedBanner: true });
        }
      }

      if (state.isPlaying && !state.isCountingIn) {
        state.currentBeat = beat;
        const activeM = Math.max(0, Math.min(state.totalMeasures - 1, Math.floor(Math.max(0, beat) / 4)));
        if (isRegenLoopActive()) {
          const unitM = Math.max(1, state.unitMeasures || 4);
          const roundIdx = Math.min(state.loopMax - 1, Math.floor(activeM / unitM));
          if (state.loopCount !== roundIdx + 1) {
            state.loopCount = roundIdx + 1;
            updateLoopStatusBadge();
            const sub = state.roundSubtitles[roundIdx];
            if (sub) {
              state.dynamicSubtitle = sub;
              setLessonBanner(sub, { flash: true });
            }
          }
        }
        updateBeatIndicator(beat);
        updateMeasureProgressUI(activeM, false);

        const intBeat = Math.floor(beat);
        if (intBeat >= 0 && intBeat !== state.lastClickBeat && intBeat < state.totalBeats) {
          state.lastClickBeat = intBeat;
          const beatInBar = intBeat % 4;
          state.activeIndicatorBeat = beatInBar;
          updateClickIndicatorUI();
          if (Array.isArray(state.clickBeats) && state.clickBeats[beatInBar]) {
            const isBackbeatOnly = !state.clickBeats[0] && !state.clickBeats[2];
            playClick(beatInBar === 0 || isBackbeatOnly, true);
          }
        }

        const evIdx = findEventIndexAtBeat(beat);
        if (evIdx !== -1 && evIdx !== state.lastTriggeredIndex) {
          const prevTriggered = state.lastTriggeredIndex;
          state.lastTriggeredIndex = evIdx;
          const ev = state.events[evIdx];
          const allowFret = shouldShowStepFretboard();
          const allowAudio = shouldPlayStepAudio();
          if (ev.isRest) {
            stopActiveBassVoice();
            if (allowFret) triggerDotMove(0, 0, null, [], true);
            else state.extraDots = [];
          } else if (ev.isMute) {
            if (allowAudio) playBassMute();
            else stopActiveBassVoice();
            if (allowFret) triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, '×', true);
            else state.extraDots = [];
          } else if (ev.tieFromPrev && prevTriggered === evIdx - 1 && (activeBassVoice || !allowAudio)) {
            // Seamless tie: keep melody ringing without re-plucking; release companion dot if lower note ended
            if (!ev.extraNotes || ev.extraNotes.length === 0) {
              state.extraDots = [];
            }
          } else {
            if (allowAudio) playEventAudio(ev, beatsPerSec, { isSequentialTie: prevTriggered === evIdx - 1 });
            else stopActiveBassVoice();
            if (allowFret) triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, ev.info ? ev.info.name : '', false, ev.extraNotes);
            else state.extraDots = [];
          }
        }
      }
    }
  }

  renderStaff();
  renderFretboard(now);
}

// =========================================================================
// 9. UI Controls (3 Courses, Items, 24-Key Select, Positions & Input)
// =========================================================================
function syncBpmUI(newBpm) {
  state.bpm = newBpm;
  document.getElementById('bpmSlider').value = String(newBpm);
  document.getElementById('bpmValue').textContent = String(newBpm);
}

function updateContextControlsUI() {
  const item = getCurrentItem();
  const isOpenDrill = item.kind === 'drill';
  const isFixed = item.kind === 'fixed';

  // Show Jazz Single-Focus Practice Theme selector ONLY in Jazz course (lists all 15 themes grouped cleanly)
  const isJazzProg = item.kind === 'progression';
  const jazzFocusGroup = document.getElementById('jazzFocusGroup');
  if (jazzFocusGroup) {
    jazzFocusGroup.classList.toggle('hidden', !isJazzProg);
  }
  if (isJazzProg) {
    populateJazzFocusSelect();
  }

  // Hide Key dropdown group completely in Classical course (Fixed Key is already shown in the Neon Bar!)
  const keyGroup = document.getElementById('keyScaleGroup');
  const keySel = document.getElementById('keySelect');
  if (keyGroup) {
    keyGroup.classList.toggle('hidden', isFixed);
  }
  if (keySel) {
    keySel.disabled = isOpenDrill || isFixed;
  }

  const btnRegen = document.getElementById('btnRegen');
  btnRegen.disabled = isFixed;
  btnRegen.title = isFixed ? '原曲固定スコアのため再生成はありません' : '現在の条件で新しいフレーズを自動生成';

  updateLoopControlsUI();
  updateCompletionHeaderUI();
  updateLoopStatusBadge();
  updateSettingsSummaryBar();
  setLessonBanner(state.dynamicSubtitle || item.desc);
}

function updateLoopControlsUI() {
  const item = getCurrentItem();
  const isFixed = item && item.kind === 'fixed';
  const chkLoopEnabled = document.getElementById('chkLoopEnabled');
  const chkLoopRegen = document.getElementById('chkLoopRegen');
  const loopRegenLabel = document.getElementById('loopRegenLabel');
  if (!chkLoopEnabled || !chkLoopRegen || !loopRegenLabel) return;

  const isLoopOn = state.loopMode !== 'none';
  if (isLoopOn && isFixed && state.loopMode === 'regen') {
    state.loopMode = 'same';
  }
  const canRegen = isLoopOn && !isFixed;
  chkLoopEnabled.checked = isLoopOn;
  chkLoopRegen.disabled = !canRegen;
  chkLoopRegen.checked = canRegen && state.loopMode === 'regen';
  loopRegenLabel.classList.toggle('is-disabled', !canRegen);
  if (isFixed) {
    loopRegenLabel.title = '原曲固定スコアでは新譜ループは使用できません（通常ループが適用されます）';
  } else if (!isLoopOn) {
    loopRegenLabel.title = '「ループ」をONにすると選択できます';
  } else {
    loopRegenLabel.title = '同じキーのまま1周ごとに新譜へ更新してノンストップ連続再生します（安全機能：4〜8小節は8回、12小節以上は4回で自動停止）';
  }
}

function selectCourse(courseId) {
  const course = COURSES.find(c => c.id === courseId) || COURSES[0];
  state.courseId = course.id;
  const savedItemId = state.lastItemByCourse && state.lastItemByCourse[course.id];
  const targetItem = (savedItemId && course.items.find(it => it.id === savedItemId)) || course.items[0];
  selectItem(targetItem.id);
}

function selectItem(itemId) {
  for (const c of COURSES) {
    const found = c.items.find(it => it.id === itemId);
    if (found) {
      state.courseId = c.id;
      state.itemId = found.id;
      if (!state.lastItemByCourse) state.lastItemByCourse = {};
      state.lastItemByCourse[c.id] = found.id;
      if (found.difficulty) {
        state.difficulty = found.difficulty;
      }
      if (found.defaultFocusId) {
        state.jazzFocusId = found.defaultFocusId;
      }
      if (found.kind === 'root_study') {
        state.rootMotifCount = found.rootOnly ? 1 : (found.defaultMotifCount || 1);
      }
      if (found.defaultBpm) {
        syncBpmUI(found.defaultBpm);
      }
      break;
    }
  }

  saveUserProgress();
  resetLoopProgress();
  stopActiveBassVoice();
  renderCourseTabs();
  renderItemControls();
  updateContextControlsUI();
  generateScore();
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function renderCourseTabs() {
  const selectEl = document.getElementById('courseSelect');
  if (!selectEl) return;
  if (selectEl.children.length !== COURSES.length) {
    selectEl.innerHTML = '';
    for (const c of COURSES) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.label;
      if (c.id === state.courseId) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }
  selectEl.value = state.courseId;
}

function renderItemControls() {
  const course = getCurrentCourse();
  const selectEl = document.getElementById('presetSelect');
  if (!selectEl) return;
  selectEl.innerHTML = '';

  // Group active course's items by stage in ascending progressive order; prefix completed items with ✓
  const hasStages = course.items.some(it => Boolean(it.stage));
  if (hasStages) {
    const stageOrder = [];
    const stageMap = new Map();
    for (const it of course.items) {
      const st = it.stage || course.label;
      if (!stageMap.has(st)) {
        stageMap.set(st, []);
        stageOrder.push(st);
      }
      stageMap.get(st).push(it);
    }
    for (const stName of stageOrder) {
      const og = document.createElement('optgroup');
      og.label = stName;
      for (const it of stageMap.get(stName)) {
        const opt = document.createElement('option');
        opt.value = it.id;
        opt.textContent = (isItemCompleted(it.id) ? '✓ ' : '') + it.label;
        if (it.id === state.itemId) opt.selected = true;
        og.appendChild(opt);
      }
      selectEl.appendChild(og);
    }
  } else {
    for (const it of course.items) {
      const opt = document.createElement('option');
      opt.value = it.id;
      opt.textContent = (isItemCompleted(it.id) ? '✓ ' : '') + it.label;
      if (it.id === state.itemId) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }
  selectEl.value = state.itemId;
}

function populateKeySelect() {
  const sel = document.getElementById('keySelect');
  if (!sel) return;
  sel.innerHTML = '';
  const groups = [
    { label: 'メジャー（12キー）', mode: 'major' },
    { label: 'マイナー（12キー）', mode: 'minor' },
  ];
  for (const g of groups) {
    const og = document.createElement('optgroup');
    og.label = g.label;
    for (const k of KEY_SCALES.filter(item => item.mode === g.mode)) {
      const opt = document.createElement('option');
      opt.value = k.id;
      opt.textContent = `${k.label}（${k.sigText}）`;
      if (k.id === state.keyScaleId) opt.selected = true;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }
  sel.value = state.keyScaleId;
}

function populateJazzFocusSelect() {
  const sel = document.getElementById('jazzFocusSelect');
  if (!sel) return;
  state.jazzFocusId = resolveAnyJazzFocus(state.jazzFocusId, state.difficulty);
  sel.innerHTML = '';
  const groups = [
    { label: '基礎：ルート＆コードトーン', list: JAZZ_FOCUS_THEMES.beginner },
    { label: '中核：ウォーキング＆クロマチック', list: JAZZ_FOCUS_THEMES.intermediate },
    { label: '応用：テンション＆代理コード', list: JAZZ_FOCUS_THEMES.advanced },
  ];
  for (const g of groups) {
    const og = document.createElement('optgroup');
    og.label = g.label;
    for (const t of g.list) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.label;
      if (t.id === state.jazzFocusId) opt.selected = true;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }
  sel.value = state.jazzFocusId;
}

function syncLegacyMetroFromClickBeats() {
  const cb = Array.isArray(state.clickBeats) && state.clickBeats.length === 4
    ? state.clickBeats
    : [true, true, true, true];
  state.clickBeats = cb.map(Boolean);
  const anyOn = state.clickBeats.some(Boolean);
  state.metronome = anyOn;
  const sig = state.clickBeats.map(b => (b ? '1' : '0')).join('');
  if (sig === '1010') state.metroMode = '13';
  else if (sig === '0101') state.metroMode = '24';
  else state.metroMode = 'all';
}

function updateClickIndicatorUI() {
  syncLegacyMetroFromClickBeats();
  const group = document.getElementById('clickBeatIndicator');
  const inCount = state.indicatorCountNum > 0;
  if (group) group.classList.toggle('is-countin', inCount);

  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`btnClickBeat${i}`);
    if (!btn) continue;
    const isOn = Boolean(state.clickBeats[i]);
    const isBeatNow = !inCount && state.isPlaying && state.activeIndicatorBeat === i;
    const isCountFilled = inCount && (i + 1) <= state.indicatorCountNum;
    const isCountCur = inCount && (i + 1) === state.indicatorCountNum;

    btn.textContent = isOn ? '●' : '○';
    btn.setAttribute('aria-pressed', String(isOn));
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-off', !isOn);
    btn.classList.toggle('is-beat-now', isBeatNow);
    btn.classList.toggle('is-accent', i === 0);
    btn.classList.toggle('is-countin-filled', isCountFilled);
    btn.classList.toggle('is-countin-current', isCountCur);
  }

  // Sync 4-beat individual ON/OFF switches inside Settings Drawer
  for (let i = 0; i < 4; i++) {
    const dBtn = document.getElementById(`btnDrawerClickBeat${i}`);
    if (!dBtn) continue;
    const isOn = Boolean(state.clickBeats[i]);
    dBtn.textContent = `${i + 1} ${isOn ? '●' : '○'}`;
    dBtn.setAttribute('aria-pressed', String(isOn));
    dBtn.classList.toggle('is-on', isOn);
    dBtn.classList.toggle('is-off', !isOn);
  }
}

function updateMetroRadioUI() {
  updateClickIndicatorUI();
}

function toggleClickBeat(beatIdx) {
  const i = Number(beatIdx);
  if (i < 0 || i > 3) return;
  if (!Array.isArray(state.clickBeats) || state.clickBeats.length !== 4) {
    state.clickBeats = [true, true, true, true];
  }
  state.clickBeats[i] = !state.clickBeats[i];
  syncLegacyMetroFromClickBeats();
  saveUserProgress();
  updateClickIndicatorUI();
}

function handleMetroChoice(choice) {
  if (choice === 'off') {
    state.clickBeats = [false, false, false, false];
  } else if (choice === '13') {
    state.clickBeats = [true, false, true, false];
  } else if (choice === '24') {
    state.clickBeats = [false, true, false, true];
  } else {
    state.clickBeats = [true, true, true, true];
  }
  syncLegacyMetroFromClickBeats();
  saveUserProgress();
  updateClickIndicatorUI();
}

function updateGuideIndicatorsUI() {
  const syncPair = (lampId, chkId, active) => {
    const lamp = document.getElementById(lampId);
    if (lamp) {
      lamp.classList.toggle('is-on', Boolean(active));
      lamp.setAttribute('aria-pressed', String(Boolean(active)));
    }
    const chk = document.getElementById(chkId);
    if (chk) chk.checked = Boolean(active);
  };
  syncPair('indNote', 'chkFretNote', state.showFretNote);
  syncPair('indDegree', 'chkFretDegree', state.showFretDegree);
  syncPair('indNext', 'chkLookahead', state.showLookahead);
  syncPair('indChord', 'chkAllNotes', state.showAllNotes);
  syncPair('indScale', 'chkScaleTones', state.showScaleTones);
  const styleSel = document.getElementById('lookaheadStyleSelect');
  if (styleSel) {
    styleSel.value = (state.lookaheadStyle === 'circle' || state.lookaheadStyle === 'arrow') ? state.lookaheadStyle : 'comet';
    styleSel.disabled = !state.showLookahead;
  }
}

function setLookaheadStyle(style) {
  state.lookaheadStyle = (style === 'circle' || style === 'arrow') ? style : 'comet';
  saveUserProgress();
  updateGuideIndicatorsUI();
}

function setShowLookahead(enabled) {
  state.showLookahead = Boolean(enabled);
  updateGuideIndicatorsUI();
}

function setShowAllNotes(enabled) {
  state.showAllNotes = Boolean(enabled);
  updateGuideIndicatorsUI();
}

function setShowScaleTones(enabled) {
  state.showScaleTones = Boolean(enabled);
  updateGuideIndicatorsUI();
}

function updateMotifButtons() {
  document.querySelectorAll('.motif-btn').forEach(btn => {
    const cnt = Number(btn.dataset.motif);
    btn.classList.toggle('active', cnt === state.rootMotifCount);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('btnTheme');
  btn.textContent = theme === 'dark' ? '☀' : '☾';
  btn.title = theme === 'dark' ? 'ライトモードに切替' : 'ダークモードに切替';
  try { localStorage.setItem('bass-roll-theme', theme); } catch (_) {}
}

// Help modal controls + Interactive Mouseover / Focus / Tap Term Glossary
const helpModal = document.getElementById('helpModal');
function showHelpTermDetail(termEl) {
  const titleEl = document.getElementById('helpDetailTitle');
  const bodyEl = document.getElementById('helpDetailBody');
  if (!titleEl || !bodyEl || !termEl) return;
  document.querySelectorAll('.help-term.is-active').forEach(el => el.classList.remove('is-active'));
  termEl.classList.add('is-active');
  titleEl.textContent = `💡 ${termEl.dataset.term || termEl.textContent}`;
  bodyEl.textContent = termEl.dataset.tip || '';
}
function openHelpModal() { helpModal.classList.remove('hidden'); }
function closeHelpModal() { helpModal.classList.add('hidden'); }

document.getElementById('btnHelp').addEventListener('click', openHelpModal);
document.getElementById('btnCloseHelp').addEventListener('click', closeHelpModal);
document.getElementById('btnOkHelp').addEventListener('click', closeHelpModal);
helpModal.addEventListener('click', (e) => { if (e.target === helpModal) closeHelpModal(); });
document.querySelectorAll('.help-term').forEach(termEl => {
  termEl.addEventListener('mouseenter', () => showHelpTermDetail(termEl));
  termEl.addEventListener('focus', () => showHelpTermDetail(termEl));
  termEl.addEventListener('click', () => showHelpTermDetail(termEl));
});

// Course Dropdown (auto-opens Settings Drawer on course change!) + Summary Trigger (toggle anytime)
const courseSelectEl = document.getElementById('courseSelect');
if (courseSelectEl) {
  courseSelectEl.addEventListener('change', (e) => {
    selectCourse(e.target.value);
    setSettingsDrawerOpen(true);
  });
}
const btnToggleSettingsEl = document.getElementById('btnToggleSettings');
if (btnToggleSettingsEl) btnToggleSettingsEl.addEventListener('click', toggleSettingsDrawer);
const btnCloseSettingsDrawerEl = document.getElementById('btnCloseSettingsDrawer');
if (btnCloseSettingsDrawerEl) btnCloseSettingsDrawerEl.addEventListener('click', () => setSettingsDrawerOpen(false));

// Completion Checklist Modal controls
const checklistModal = document.getElementById('checklistModal');
const btnToggleDone = document.getElementById('btnToggleDone');
if (btnToggleDone) btnToggleDone.addEventListener('click', toggleCurrentItemCompleted);
const btnChecklist = document.getElementById('btnChecklist');
if (btnChecklist) btnChecklist.addEventListener('click', openChecklistModal);
const btnCloseChecklist = document.getElementById('btnCloseChecklist');
if (btnCloseChecklist) btnCloseChecklist.addEventListener('click', closeChecklistModal);
const btnOkChecklist = document.getElementById('btnOkChecklist');
if (btnOkChecklist) btnOkChecklist.addEventListener('click', closeChecklistModal);
if (checklistModal) {
  checklistModal.addEventListener('click', (e) => { if (e.target === checklistModal) closeChecklistModal(); });
}

document.getElementById('presetSelect').addEventListener('change', (e) => selectItem(e.target.value));

// Click on Staff to seek / audition
staffCanvas.addEventListener('click', (e) => {
  const rect = staffCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const layout = getStaffLayout(rect.width, rect.height);
  const targetBeat = xToBeat(x, layout);
  const idx = findEventIndexAtBeat(targetBeat);
  if (idx !== -1) {
    const ev = state.events[idx];
    const m = Math.floor(ev.startBeat / 4);
    if (isStepPracticeActive()) {
      if (state.stepScope === 'single') {
        state.stepSingleBar = m;
      } else {
        state.stepStartMeasure = m;
      }
      state.stepPhaseIdx = 0;
      state.stepSetCount = 1;
      updateStepPracticeUI();
    }
    state.inStandby = false;
    state.isCountingIn = false;
    state.countInIsNextScore = false;
    state.loopCompleted = false;
    updateCountInUI(false);
    state.currentBeat = ev.startBeat;
    state.playOffsetBeats = ev.startBeat;
    if (state.isPlaying) {
      state.playStartAudioTime = getClockSec();
      state.lastTriggeredIndex = -1;
      state.lastClickBeat = -1;
    } else {
      updateBeatIndicator(ev.startBeat);
      updateMeasureProgressUI(m, true);
      state.lastTriggeredIndex = idx;
      if (ev.isRest) {
        stopActiveBassVoice();
        triggerDotMove(0, 0, null, [], true);
      } else if (ev.isMute) {
        playBassMute();
        triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, '×', true);
      } else {
        playEventAudio(ev, state.bpm / 60, { isSequentialTie: false });
        triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false, ev.info ? ev.info.name : '', false, ev.extraNotes);
      }
    }
  }
});

// Click on Fretboard to audition any position
fretCanvas.addEventListener('click', (e) => {
  const rect = fretCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const layout = getFretLayout(rect.width, rect.height);

  let bestS = 0;
  let bestDist = Infinity;
  for (let s = 0; s < layout.stringYs.length; s++) {
    const d = Math.abs(y - layout.stringYs[s]);
    if (d < bestDist) { bestDist = d; bestS = s; }
  }
  if (bestDist > 36) return;

  let fret = -1;
  if (x >= layout.leftLabelW && x <= layout.neckLeft) {
    fret = 0;
  } else {
    for (let f = 1; f <= layout.maxFret; f++) {
      if (x >= layout.fretXs[f - 1] && x <= layout.fretXs[f]) {
        fret = f;
        break;
      }
    }
  }
  if (fret < 0) return;

  const midi = STRINGS[bestS].openMidi + fret;
  const info = midiToInfo(midi, state.keySig, state.activePreferFlat, state.activeStaffOctaveShift);
  const alts = getAllPositionsForMidi(midi, layout.maxFret);
  playBassNote(midi, 0.75);
  triggerDotMove(bestS, fret, midi, alts, false, info.name);
  state.previewNote = { stringIdx: bestS, stringNum: STRINGS[bestS].num, fret, midi, info, alts, isRest: false };
});

document.getElementById('btnTheme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

document.getElementById('btnPlay').addEventListener('click', playOnly);
const btnStopEl = document.getElementById('btnStop');
if (btnStopEl) {
  btnStopEl.addEventListener('click', handleStopButtonClick);
}
document.getElementById('btnRewind').addEventListener('click', rewindToStart);
document.getElementById('btnRegen').addEventListener('click', () => {
  if (getCurrentItem().kind === 'fixed') return;
  resetLoopProgress();
  stopActiveBassVoice();
  generateScore();
  if (state.isPlaying) startPlayback({ useCountIn: true });
});

function updateDifficultyButtons() {
  // Abstract Beginner/Intermediate/Advanced buttons replaced by expanded stage-based curriculum!
}

const jazzFocusSelectEl = document.getElementById('jazzFocusSelect');
if (jazzFocusSelectEl) {
  jazzFocusSelectEl.addEventListener('change', (e) => {
    const nextFocus = e.target.value;
    if (nextFocus === state.jazzFocusId) return;
    state.jazzFocusId = nextFocus;
    saveUserProgress();
    resetLoopProgress();
    stopActiveBassVoice();
    generateScore();
    if (state.isPlaying) startPlayback({ useCountIn: true });
  });
}

// 4-Beat Click & Count-In Indicator direct toggles (Performance Strip + Settings Drawer)
for (let i = 0; i < 4; i++) {
  const btn = document.getElementById(`btnClickBeat${i}`);
  if (btn) btn.addEventListener('click', () => toggleClickBeat(i));
  const dBtn = document.getElementById(`btnDrawerClickBeat${i}`);
  if (dBtn) dBtn.addEventListener('click', () => toggleClickBeat(i));
}

document.getElementById('keySelect').addEventListener('change', (e) => {
  const nextKey = e.target.value;
  if (nextKey === state.keyScaleId) return;
  state.keyScaleId = nextKey;
  saveUserProgress();
  resetLoopProgress();
  stopActiveBassVoice();
  generateScore();
  if (state.isPlaying) startPlayback({ useCountIn: true });
});

document.querySelectorAll('.motif-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const nextCnt = Number(btn.dataset.motif);
    state.rootMotifCount = nextCnt;
    updateMotifButtons();
    resetLoopProgress();
    stopActiveBassVoice();
    generateScore();
    if (state.isPlaying) startPlayback({ useCountIn: true });
  });
});

function syncFretLabelModeFromFlags() {
  if (state.showFretNote && state.showFretDegree) state.fretLabelMode = 'both';
  else if (state.showFretDegree) state.fretLabelMode = 'degree';
  else if (state.showFretNote) state.fretLabelMode = 'note';
  else state.fretLabelMode = 'none';
}

function updateFretLabelUI() {
  syncFretLabelModeFromFlags();
  updateGuideIndicatorsUI();
}

function updateFretLabelRadioUI() {
  updateFretLabelUI();
}

function setShowFretNote(enabled) {
  state.showFretNote = Boolean(enabled);
  syncFretLabelModeFromFlags();
  saveUserProgress();
  updateFretLabelUI();
}

function setShowFretDegree(enabled) {
  state.showFretDegree = Boolean(enabled);
  syncFretLabelModeFromFlags();
  saveUserProgress();
  updateFretLabelUI();
}

function handleFretLabelChange(mode) {
  if (mode === 'both') {
    state.showFretNote = true;
    state.showFretDegree = true;
  } else if (mode === 'degree') {
    state.showFretNote = false;
    state.showFretDegree = true;
  } else if (mode === 'none') {
    state.showFretNote = false;
    state.showFretDegree = false;
  } else {
    state.showFretNote = true;
    state.showFretDegree = false;
  }
  syncFretLabelModeFromFlags();
  saveUserProgress();
  updateFretLabelUI();
}

const chkFretNoteEl = document.getElementById('chkFretNote');
if (chkFretNoteEl) chkFretNoteEl.addEventListener('change', (e) => setShowFretNote(e.target.checked));
const chkFretDegreeEl = document.getElementById('chkFretDegree');
if (chkFretDegreeEl) chkFretDegreeEl.addEventListener('change', (e) => setShowFretDegree(e.target.checked));
const indNoteEl = document.getElementById('indNote');
if (indNoteEl) indNoteEl.addEventListener('click', () => setShowFretNote(!state.showFretNote));
const indDegreeEl = document.getElementById('indDegree');
if (indDegreeEl) indDegreeEl.addEventListener('click', () => setShowFretDegree(!state.showFretDegree));

document.getElementById('bpmSlider').addEventListener('input', (e) => {
  const newBpm = Number(e.target.value);
  if (state.isPlaying) {
    const clockNow = getClockSec();
    if (state.isCountingIn) {
      state.countInOffsetBeats = state.countInBeat;
      state.countInStartAudioTime = clockNow;
    } else {
      state.playOffsetBeats = state.currentBeat;
      state.playStartAudioTime = clockNow;
    }
  }
  state.bpm = newBpm;
  document.getElementById('bpmValue').textContent = String(newBpm);
});

function handleLoopModeChange(mode) {
  const item = getCurrentItem();
  const isFixed = item && item.kind === 'fixed';
  if (mode === 'regen') {
    state.loopRegenPref = true;
    state.loopMode = isFixed ? 'same' : 'regen';
  } else if (mode === 'same') {
    state.loopRegenPref = false;
    state.loopMode = 'same';
  } else {
    state.loopMode = 'none';
  }
  resetLoopProgress();
  if (isRegenLoopActive()) {
    if (state.appendedRounds < 2) appendNextScoreChunk();
  } else {
    trimToSingleRound();
  }
  updateLoopControlsUI();
  updateLoopStatusBadge();
  updateMobileStatusBar(0);
  refreshNeonLoopStatus(false);
  if (!state.isCountingIn) updateBeatIndicator(Math.max(0, state.currentBeat));
}

const chkLoopEnabledEl = document.getElementById('chkLoopEnabled');
if (chkLoopEnabledEl) {
  chkLoopEnabledEl.addEventListener('change', (e) => {
    if (e.target.checked) {
      const isFixed = getCurrentItem().kind === 'fixed';
      handleLoopModeChange((state.loopRegenPref && !isFixed) ? 'regen' : 'same');
    } else {
      handleLoopModeChange('none');
    }
  });
}

const chkLoopRegenEl = document.getElementById('chkLoopRegen');
if (chkLoopRegenEl) {
  chkLoopRegenEl.addEventListener('change', (e) => {
    state.loopRegenPref = Boolean(e.target.checked);
    if (state.loopMode !== 'none') {
      handleLoopModeChange(e.target.checked ? 'regen' : 'same');
    } else {
      updateLoopControlsUI();
      updateLoopStatusBadge();
    }
  });
}

// Performance-Stage Loop Switches: R (Loop ON/OFF) & 新 (New Score ON/OFF, enabled only when R is ON!)
const indLoopREl = document.getElementById('indLoopR');
if (indLoopREl) {
  indLoopREl.addEventListener('click', () => {
    if (state.loopMode === 'none') {
      const isFixed = getCurrentItem().kind === 'fixed';
      handleLoopModeChange((state.loopRegenPref && !isFixed) ? 'regen' : 'same');
    } else {
      handleLoopModeChange('none');
    }
  });
}

const indLoopNewEl = document.getElementById('indLoopNew');
if (indLoopNewEl) {
  indLoopNewEl.addEventListener('click', () => {
    if (state.loopMode === 'none' || getCurrentItem().kind === 'fixed') return;
    const nextRegen = state.loopMode !== 'regen';
    state.loopRegenPref = nextRegen;
    handleLoopModeChange(nextRegen ? 'regen' : 'same');
  });
}

// Unified Step Practice Controls (ON/OFF -> 2段/3段 3x3 Matrix -> mutually exclusive Single-Bar vs Full-Song!)
function sanitizeStepRepeat(val, fallback = 1) {
  const n = Number(val);
  return STEP_REPEAT_CHOICES.includes(n) ? n : fallback;
}

function handleStepEnabledChange(enabled) {
  state.stepEnabled = Boolean(enabled);
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  if (isStepPracticeActive()) {
    trimToSingleRound();
    populateStepSingleBarSelect();
  } else if (isRegenLoopActive() && state.appendedRounds < 2) {
    appendNextScoreChunk();
  }
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: isStepPracticeActive() && state.stepScope === 'single' });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function setStepCount(count) {
  state.stepCount = clampStepCount(count);
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  saveUserProgress();
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: state.stepScope === 'single' });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function toggleStepMatrixCell(row, col) {
  ensureStepMatrixLength();
  const c = Number(col);
  const count = clampStepCount(state.stepCount);
  if (c < 0 || c >= count) return;
  if (row !== 'score' && row !== 'fret' && row !== 'audio') return;
  // Final step audio is strictly locked ON!
  if (row === 'audio' && c === count - 1) return;
  state.stepMatrix[c][row] = !state.stepMatrix[c][row];
  saveUserProgress();
  updateStepPracticeUI();
}

function handleStepPatternChange(pattern) {
  state.stepPattern = (pattern === '2fret' || pattern === '2read') ? pattern : '3step';
  if (state.stepPattern === '2fret') {
    state.stepCount = 2;
    state.stepMatrix[0] = { score: true, fret: true, audio: false };
    state.stepMatrix[1] = { score: true, fret: true, audio: true };
  } else if (state.stepPattern === '2read') {
    state.stepCount = 2;
    state.stepMatrix[0] = { score: true, fret: false, audio: false };
    state.stepMatrix[1] = { score: true, fret: true, audio: true };
  } else {
    state.stepCount = 3;
    state.stepMatrix[0] = { score: true, fret: false, audio: false };
    state.stepMatrix[1] = { score: true, fret: true, audio: false };
    state.stepMatrix[2] = { score: true, fret: true, audio: true };
  }
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  saveUserProgress();
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: state.stepScope === 'single' });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function handleStepScopeChange(scope) {
  state.stepScope = (scope === 'full') ? 'full' : 'single';
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  if (state.stepScope === 'full') {
    state.stepStartMeasure = 0;
  }
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: state.stepScope === 'single' });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function handleStepSingleBarChange(barIndex0) {
  const maxIdx = Math.max(0, (state.totalMeasures || 1) - 1);
  state.stepSingleBar = Math.max(0, Math.min(maxIdx, Number(barIndex0) || 0));
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: true });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function handleStepSingleRepeatChange(count) {
  state.stepSingleRepeat = sanitizeStepRepeat(count, 3);
  state.stepSetCount = 1;
  state.loopCompleted = false;
  updateStepPracticeUI();
}

function handleStepFullBarsChange(bars) {
  const n = Number(bars);
  state.stepFullBars = (n === 2 || n === 4) ? n : 1;
  state.stepStartMeasure = 0;
  state.stepPhaseIdx = 0;
  state.stepSetCount = 1;
  state.loopCompleted = false;
  stopActiveBassVoice();
  resetToStart({ keepStepMeasure: false });
  if (state.isPlaying) startPlayback({ useCountIn: true });
}

function handleStepFullRepeatChange(count) {
  state.stepFullRepeat = sanitizeStepRepeat(count, 1);
  state.stepSetCount = 1;
  state.loopCompleted = false;
  updateStepPracticeUI();
}

function stepMoveSingleBar(delta) {
  if (!isStepPracticeActive() || state.stepScope !== 'single') return;
  const maxIdx = Math.max(0, (state.totalMeasures || 1) - 1);
  const nextIdx = Math.max(0, Math.min(maxIdx, state.stepSingleBar + delta));
  if (nextIdx === state.stepSingleBar) return;
  handleStepSingleBarChange(nextIdx);
}

const btnStepToggleEl = document.getElementById('btnStepToggle');
if (btnStepToggleEl) {
  btnStepToggleEl.addEventListener('click', () => handleStepEnabledChange(!state.stepEnabled));
}

const indStepMatrixEl = document.getElementById('indStepMatrix');
if (indStepMatrixEl) {
  indStepMatrixEl.addEventListener('click', () => handleStepEnabledChange(!state.stepEnabled));
}

for (let n = 1; n <= MAX_STEP_COUNT; n++) {
  const btnN = document.getElementById(`btnStepCount${n}`);
  if (btnN) btnN.addEventListener('click', () => setStepCount(n));
}

for (const row of ['score', 'fret', 'audio']) {
  for (let col = 0; col < MAX_STEP_COUNT; col++) {
    const cellBtn = document.getElementById(`stepCell_${row}_${col}`);
    if (cellBtn) {
      cellBtn.addEventListener('click', () => toggleStepMatrixCell(row, col));
    }
  }
}

const radStepScopeSingleEl = document.getElementById('radStepScopeSingle');
if (radStepScopeSingleEl) {
  radStepScopeSingleEl.addEventListener('change', (e) => { if (e.target.checked) handleStepScopeChange('single'); });
}
const radStepScopeFullEl = document.getElementById('radStepScopeFull');
if (radStepScopeFullEl) {
  radStepScopeFullEl.addEventListener('change', (e) => { if (e.target.checked) handleStepScopeChange('full'); });
}

const stepSingleBarSelEl = document.getElementById('stepSingleBarSelect');
if (stepSingleBarSelEl) {
  stepSingleBarSelEl.addEventListener('change', (e) => handleStepSingleBarChange(e.target.value));
}
const stepSingleRepSelEl = document.getElementById('stepSingleRepeatSelect');
if (stepSingleRepSelEl) {
  stepSingleRepSelEl.addEventListener('change', (e) => handleStepSingleRepeatChange(e.target.value));
}

const stepFullBarsSelEl = document.getElementById('stepFullBarsSelect');
if (stepFullBarsSelEl) {
  stepFullBarsSelEl.addEventListener('change', (e) => handleStepFullBarsChange(e.target.value));
}
const stepFullRepSelEl = document.getElementById('stepFullRepeatSelect');
if (stepFullRepSelEl) {
  stepFullRepSelEl.addEventListener('change', (e) => handleStepFullRepeatChange(e.target.value));
}

// Performance-Stage Step Scope Indicator & Toggle (単 ⇔ 通 + inline bar/repeat selects!)
const btnIndStepScopeEl = document.getElementById('btnIndStepScope');
if (btnIndStepScopeEl) {
  btnIndStepScopeEl.addEventListener('click', () => {
    if (!isStepPracticeActive()) return;
    handleStepScopeChange(state.stepScope === 'single' ? 'full' : 'single');
  });
}
const indStepSingleBarSelEl = document.getElementById('indStepSingleBarSelect');
if (indStepSingleBarSelEl) {
  indStepSingleBarSelEl.addEventListener('change', (e) => handleStepSingleBarChange(e.target.value));
}
const indStepSingleRepSelEl = document.getElementById('indStepSingleRepeatSelect');
if (indStepSingleRepSelEl) {
  indStepSingleRepSelEl.addEventListener('change', (e) => handleStepSingleRepeatChange(e.target.value));
}
const indStepFullBarsSelEl = document.getElementById('indStepFullBarsSelect');
if (indStepFullBarsSelEl) {
  indStepFullBarsSelEl.addEventListener('change', (e) => handleStepFullBarsChange(e.target.value));
}
const indStepFullRepSelEl = document.getElementById('indStepFullRepeatSelect');
if (indStepFullRepSelEl) {
  indStepFullRepSelEl.addEventListener('change', (e) => handleStepFullRepeatChange(e.target.value));
}

document.getElementById('chkLookahead').addEventListener('change', e => setShowLookahead(e.target.checked));
const lookaheadStyleSelEl = document.getElementById('lookaheadStyleSelect');
if (lookaheadStyleSelEl) lookaheadStyleSelEl.addEventListener('change', e => setLookaheadStyle(e.target.value));
document.getElementById('chkAllNotes').addEventListener('change', e => setShowAllNotes(e.target.checked));
document.getElementById('chkScaleTones').addEventListener('change', e => setShowScaleTones(e.target.checked));

const indNextEl = document.getElementById('indNext');
if (indNextEl) indNextEl.addEventListener('click', () => setShowLookahead(!state.showLookahead));
const indChordEl = document.getElementById('indChord');
if (indChordEl) indChordEl.addEventListener('click', () => setShowAllNotes(!state.showAllNotes));
const indScaleEl = document.getElementById('indScale');
if (indScaleEl) indScaleEl.addEventListener('click', () => setShowScaleTones(!state.showScaleTones));

window.addEventListener('resize', () => {
  updateNeonTickerMarquee();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (checklistModal && !checklistModal.classList.contains('hidden')) {
      closeChecklistModal();
      return;
    }
    if (!helpModal.classList.contains('hidden')) {
      closeHelpModal();
      return;
    }
    if (state.settingsDrawerOpen) {
      setSettingsDrawerOpen(false);
      return;
    }
  }
  if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') {
    e.preventDefault();
    togglePlayback();
  }
});

// Boot (restore saved theme + saved course/lesson progress + independent completion checklist!)
const savedTheme = (() => { try { return localStorage.getItem('bass-roll-theme'); } catch (_) { return null; } })();
applyTheme(savedTheme || 'dark');
state.settingsDrawerOpen = false;
setSettingsDrawerOpen(false);
loadCompletedItems();
loadUserProgress();
syncBpmUI(state.bpm);
populateKeySelect();
populateJazzFocusSelect();
renderCourseTabs();
renderItemControls();
updateMetroRadioUI();
updateFretLabelRadioUI();
updateGuideIndicatorsUI();
updateStepPracticeUI();
updateContextControlsUI();
generateScore();
updateSettingsSummaryBar();
if (typeof setTimeout === 'function') setTimeout(updateNeonTickerMarquee, 80);
requestAnimationFrame(tick);
