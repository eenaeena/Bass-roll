// =========================================================================
// 1. Musical Data & 4-String Bass Geometry
// =========================================================================
// Top-to-bottom on fretboard: String 1 (G) -> String 4 (E)
const STRINGS = [
  { num: 1, name: 'G', openMidi: 43, color: '#38bdf8', gauge: 1.8 }, // G2 (written G3)
  { num: 2, name: 'D', openMidi: 38, color: '#34d399', gauge: 2.6 }, // D2 (written D3)
  { num: 3, name: 'A', openMidi: 33, color: '#fbbf24', gauge: 3.6 }, // A1 (written A2)
  { num: 4, name: 'E', openMidi: 28, color: '#fb7185', gauge: 4.8 }, // E1 (written E2)
];

const MAX_FRET = 12;

// Written pitch mapping for Bass Clef (bass sounds 1 octave lower than written)
// staffStep: 0 = Bottom Line (G2), +1 = Space 1 (A2), ..., +4 = Middle Line (D3),
// +7 = Space 4 (G3), +8 = Top Line (A3), -2 = 1st ledger line below (E2)
const PITCH_SPELLING_SHARP = [
  { letter: 'C', acc: '', diatonic: 0 },
  { letter: 'C', acc: '♯', diatonic: 0 },
  { letter: 'D', acc: '', diatonic: 1 },
  { letter: 'D', acc: '♯', diatonic: 1 },
  { letter: 'E', acc: '', diatonic: 2 },
  { letter: 'F', acc: '', diatonic: 3 },
  { letter: 'F', acc: '♯', diatonic: 3 },
  { letter: 'G', acc: '', diatonic: 4 },
  { letter: 'G', acc: '♯', diatonic: 4 },
  { letter: 'A', acc: '', diatonic: 5 },
  { letter: 'A', acc: '♯', diatonic: 5 },
  { letter: 'B', acc: '', diatonic: 6 },
];

const PITCH_SPELLING_FLAT = [
  { letter: 'C', acc: '', diatonic: 0 },
  { letter: 'D', acc: '♭', diatonic: 1 },
  { letter: 'D', acc: '', diatonic: 1 },
  { letter: 'E', acc: '♭', diatonic: 2 },
  { letter: 'E', acc: '', diatonic: 2 },
  { letter: 'F', acc: '', diatonic: 3 },
  { letter: 'G', acc: '♭', diatonic: 4 },
  { letter: 'G', acc: '', diatonic: 4 },
  { letter: 'A', acc: '♭', diatonic: 5 },
  { letter: 'A', acc: '', diatonic: 5 },
  { letter: 'B', acc: '♭', diatonic: 6 },
  { letter: 'B', acc: '', diatonic: 6 },
];

function midiToInfo(soundingMidi, preferFlat = false) {
  const writtenMidi = soundingMidi + 12;
  const pc = ((writtenMidi % 12) + 12) % 12;
  const octave = Math.floor(writtenMidi / 12) - 1;
  let sp;
  if (preferFlat) {
    sp = PITCH_SPELLING_FLAT[pc];
  } else {
    if (pc === 10 || pc === 3) sp = PITCH_SPELLING_FLAT[pc];
    else sp = PITCH_SPELLING_SHARP[pc];
  }
  const absDiatonic = octave * 7 + sp.diatonic;
  const staffStep = absDiatonic - 18; // G2 = 2 * 7 + 4 = 18
  return {
    midi: soundingMidi,
    name: sp.letter + sp.acc,
    fullName: sp.letter + sp.acc + (octave - 1),
    acc: sp.acc,
    staffStep,
  };
}

function getAllPositionsForMidi(midi) {
  const res = [];
  for (let s = 0; s < STRINGS.length; s++) {
    const fret = midi - STRINGS[s].openMidi;
    if (fret >= 0 && fret <= MAX_FRET) {
      res.push({ stringIdx: s, stringNum: STRINGS[s].num, fret });
    }
  }
  return res;
}

function pickBestPosition(midi, fretRange, prevPos) {
  const all = getAllPositionsForMidi(midi);
  const inRange = all.filter(p => p.fret >= fretRange[0] && p.fret <= fretRange[1]);
  const candidates = inRange.length > 0 ? inRange : all;
  if (candidates.length === 0) return { stringIdx: 3, stringNum: 4, fret: 0 };
  if (!prevPos || candidates.length === 1) return candidates[0];
  candidates.sort((a, b) => {
    const da = Math.abs(a.fret - prevPos.fret) + Math.abs(a.stringIdx - prevPos.stringIdx) * 1.4;
    const db = Math.abs(b.fret - prevPos.fret) + Math.abs(b.stringIdx - prevPos.stringIdx) * 1.4;
    return da - db;
  });
  return candidates[0];
}

// =========================================================================
// 2. Lesson Presets & Progressive Score Generator
// =========================================================================
const PRESETS = [
  {
    id: 'open_basic',
    label: 'Step 1: 開放弦（基本）',
    desc: '1小節1弦固定・開放弦4音（Open Strings #1〜#3相当）',
    fretRange: [0, 0],
    allowedMidis: [28, 33, 38, 43],
    lockPerMeasure: true,
    defaultRhythm: 'quarter',
    defaultMeasures: 4,
  },
  {
    id: 'open_move',
    label: 'Step 2: 開放弦（移弦あり）',
    desc: '小節内で開放弦を移弦（Open Strings #4〜#6相当）',
    fretRange: [0, 0],
    allowedMidis: [28, 33, 38, 43],
    lockPerMeasure: false,
    defaultRhythm: 'quarter',
    defaultMeasures: 4,
  },
  {
    id: 'nat_0_3',
    label: 'Step 3: 0〜3F（Cメジャー）',
    desc: '開放〜3Fのナチュラル音（♯/♭なし）',
    fretRange: [0, 3],
    allowedMidis: [28, 29, 31, 33, 35, 36, 38, 40, 41, 43, 45],
    lockPerMeasure: false,
    stepwiseBias: 0.72,
    defaultRhythm: 'quarter',
    defaultMeasures: 4,
  },
  {
    id: 'zone_0_4',
    label: 'Step 4: 0〜4F 全音域',
    desc: '重複ゼロの1対1ゾーン（半音あり）',
    fretRange: [0, 4],
    allowedMidis: Array.from({ length: 20 }, (_, i) => 28 + i),
    lockPerMeasure: false,
    stepwiseBias: 0.65,
    defaultRhythm: 'with_rests',
    defaultMeasures: 4,
  },
  {
    id: 'penta_a',
    label: 'Step 5: Aマイナーペンタ',
    desc: 'ベースライン頻出のペンタトニック（5〜8F枠）',
    fretRange: [5, 8],
    allowedMidis: [33, 36, 38, 40, 43, 45, 48, 50],
    lockPerMeasure: false,
    stepwiseBias: 0.78,
    defaultRhythm: 'eighth',
    defaultMeasures: 2,
  },
  {
    id: 'high_5_9',
    label: 'Step 6: 5〜9F（同音異弦）',
    desc: 'ハイポジション枠＋開放側ゴースト比較',
    fretRange: [5, 9],
    allowedMidis: [33, 35, 36, 38, 40, 41, 43, 45, 47, 48, 50, 52],
    lockPerMeasure: false,
    stepwiseBias: 0.72,
    defaultRhythm: 'quarter',
    defaultMeasures: 2,
  },
];

const RHYTHM_PATTERNS = {
  whole_half: [[4], [2, 2], [2, 2]],
  quarter: [
    [2, 2],
    [1, 1, 1, 1],
    [2, 1, 1],
    [1, 1, 2],
    [1, 2, 1],
  ],
  with_rests: [
    [1, 1, -1, 1],
    [2, -1, 1],
    [1, -1, 1, 1],
    [1, 1, 1, -1],
    [2, 1, -1],
    [-1, 1, 2],
  ],
  eighth: [
    [1, 0.5, 0.5, 1, 1],
    [0.5, 0.5, 1, 0.5, 0.5, 1],
    [1, 1, 0.5, 0.5, 1],
    [0.5, 0.5, 1, -1, 1],
    [2, 0.5, 0.5, 1],
  ],
};

// =========================================================================
// 3. Application State
// =========================================================================
const state = {
  presetId: 'nat_0_3',
  numMeasures: 4,
  rhythmMode: 'quarter',
  randomRests: true,
  bpm: 76,
  loop: true,
  metronome: true,
  showLookahead: true,
  showAllNotes: true,
  showTrail: true,
  showGhost: true,
  showStringColor: true,
  showCallout: true,

  events: [],
  totalBeats: 16,

  isPlaying: false,
  inStandby: true,
  playStartAudioTime: 0,
  playOffsetBeats: 0,
  currentBeat: 0,
  lastTriggeredIndex: -1,
  lastClickBeat: -1,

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
    alts: [],
    attackTime: 0,
    isRest: false,
  },
  trailBlobs: [],
  visitedHistory: [],
  ripples: [],
  stringVib: [0, 0, 0, 0],
  previewNote: null,
};

function getCurrentPreset() {
  return PRESETS.find(p => p.id === state.presetId) || PRESETS[0];
}

function resetToStart() {
  state.inStandby = true;
  const sb = getCurrentStandbyBeat();
  state.currentBeat = sb;
  state.playOffsetBeats = sb;
  state.lastTriggeredIndex = -1;
  state.lastClickBeat = -1;
  state.trailBlobs = [];
  state.visitedHistory = [];
  state.ripples = [];
  state.previewNote = null;

  const firstEvent = state.events[0];
  const firstNote = state.events.find(e => !e.isRest);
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
    state.dot.alts = firstNote.alts;
    state.dot.color = STRINGS[firstNote.stringIdx].color;
    state.dot.isRest = Boolean(firstEvent && firstEvent.isRest);
    updateCallout(firstEvent || firstNote, findNextNote(0), false);
  }
  updateBeatIndicator(0);
}

function generateScore() {
  const preset = getCurrentPreset();
  const patterns = RHYTHM_PATTERNS[state.rhythmMode] || RHYTHM_PATTERNS.quarter;
  const pool = preset.allowedMidis;
  const events = [];
  let prevMidiIdx = Math.floor(pool.length / 2);
  let prevPos = null;

  for (let m = 0; m < state.numMeasures; m++) {
    const basePat = patterns[Math.floor(Math.random() * patterns.length)];
    // Optionally inject musical random rests (never on Measure 1 Beat 1, no back-to-back rests, keep >= half notes)
    const pat = basePat.slice();
    const shouldMixRests = state.randomRests || state.rhythmMode === 'with_rests';
    if (shouldMixRests && pat.length >= 2) {
      const hasExistingRest = pat.some(v => v < 0);
      let restCount = pat.filter(v => v < 0).length;
      const maxRests = pat.length >= 4 ? 2 : 1;
      for (let i = 0; i < pat.length; i++) {
        if (pat[i] < 0) continue;
        if (restCount >= maxRests) break;
        // Keep Measure 1 beat 1 solid; lower chance on beat 1 of later measures
        if (m === 0 && i === 0) continue;
        // Avoid consecutive rests
        if (i > 0 && pat[i - 1] < 0) continue;
        // Don't silence a whole note
        if (Math.abs(pat[i]) >= 4) continue;
        const prob = hasExistingRest ? 0.08 : (i === 0 ? 0.08 : 0.22);
        if (Math.random() < prob) {
          pat[i] = -Math.abs(pat[i]);
          restCount++;
        }
      }
    }

    let beatCursor = m * 4;

    let lockedMidi = pool[Math.floor(Math.random() * pool.length)];
    if (m > 0 && events.length > 0) {
      const lastNonRest = [...events].reverse().find(e => !e.isRest);
      if (lastNonRest && lockedMidi === lastNonRest.midi && pool.length > 1) {
        const altPool = pool.filter(x => x !== lastNonRest.midi);
        lockedMidi = altPool[Math.floor(Math.random() * altPool.length)];
      }
    }

    for (let i = 0; i < pat.length; i++) {
      const raw = pat[i];
      const isRest = raw < 0;
      const dur = Math.abs(raw);

      if (isRest) {
        events.push({
          startBeat: beatCursor,
          duration: dur,
          isRest: true,
          midi: null,
        });
      } else {
        let midi;
        if (preset.lockPerMeasure) {
          midi = lockedMidi;
        } else {
          const bias = preset.stepwiseBias || 0.4;
          if (Math.random() < bias && pool.length > 2) {
            const stepChoices = [-2, -1, 1, 2];
            const delta = stepChoices[Math.floor(Math.random() * stepChoices.length)];
            prevMidiIdx = Math.max(0, Math.min(pool.length - 1, prevMidiIdx + delta));
            midi = pool[prevMidiIdx];
          } else {
            prevMidiIdx = Math.floor(Math.random() * pool.length);
            midi = pool[prevMidiIdx];
          }
        }

        const pos = pickBestPosition(midi, preset.fretRange, prevPos);
        prevPos = pos;
        const info = midiToInfo(midi, false);
        const alts = getAllPositionsForMidi(midi);

        events.push({
          startBeat: beatCursor,
          duration: dur,
          isRest: false,
          midi,
          stringIdx: pos.stringIdx,
          stringNum: pos.stringNum,
          fret: pos.fret,
          info,
          alts,
        });
      }
      beatCursor += dur;
    }
  }

  state.events = events;
  state.totalBeats = state.numMeasures * 4;
  resetToStart();
}

function findNextNote(fromIdx) {
  for (let i = fromIdx + 1; i < state.events.length; i++) {
    if (!state.events[i].isRest) return state.events[i];
  }
  if (state.loop) {
    return state.events.find(e => !e.isRest) || null;
  }
  return null;
}

// =========================================================================
// 4. Web Audio Bass Synthesizer + Metronome
// =========================================================================
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

let activeBassVoice = null;

function stopActiveBassVoice() {
  if (!activeBassVoice || !audioCtx) return;
  const { amp, oscs } = activeBassVoice;
  activeBassVoice = null;
  const now = audioCtx.currentTime;
  try {
    amp.gain.cancelScheduledValues(now);
    amp.gain.setValueAtTime(Math.max(0.0001, amp.gain.value), now);
    amp.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);
    for (const o of oscs) {
      o.stop(now + 0.03);
    }
  } catch (_) {}
}

function playBassNote(midi, fullDurationSec = 0.75) {
  const ctx = ensureAudio();
  stopActiveBassVoice();

  const now = ctx.currentTime;
  const freq = midiToFreq(midi);
  // True rhythmic duration up to 8s (supports whole notes even at slow BPM)
  const fullDur = Math.max(0.12, Math.min(fullDurationSec, 8.0));
  // Sustain clearly for 90% of the note's rhythmic value, then crisp finger-mute release
  const gateDur = fullDur * 0.90;
  const releaseSec = Math.min(0.042, Math.max(0.02, fullDur * 0.06));
  const decayEnd = Math.min(0.12, gateDur * 0.35);

  const osc1 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, now);

  const osc2 = ctx.createOscillator();
  osc2.type = 'sawtooth';
  osc2.frequency.setValueAtTime(freq, now);

  const oscSub = ctx.createOscillator();
  oscSub.type = 'sine';
  oscSub.frequency.setValueAtTime(freq * 2, now);

  const g1 = ctx.createGain();
  g1.gain.value = 0.65;
  const g2 = ctx.createGain();
  g2.gain.value = 0.26;
  const gSub = ctx.createGain();
  gSub.gain.value = 0.14;

  // Finger-pluck attack transitioning into a warm, full bass sustain
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.5;
  filter.frequency.setValueAtTime(Math.min(1800, freq * 14), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 4.2), now + Math.min(0.18, gateDur));
  if (gateDur > 0.20) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(190, freq * 3.0), now + gateDur);
  }

  // ADSR envelope: crisp pluck -> audible 90%-duration bass sustain -> clean mute at 90%
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(0.58, now + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.42, now + decayEnd);
  if (gateDur > decayEnd + 0.01) {
    // Gentle, natural string sustain throughout the full 90% note length
    amp.gain.exponentialRampToValueAtTime(0.30, now + gateDur);
  }
  // Clean muted release right after the 90% gate point
  amp.gain.exponentialRampToValueAtTime(0.0006, now + gateDur + releaseSec);

  osc1.connect(g1).connect(filter);
  osc2.connect(g2).connect(filter);
  oscSub.connect(gSub).connect(filter);
  filter.connect(amp).connect(ctx.destination);

  osc1.start(now);
  osc2.start(now);
  oscSub.start(now);
  const stopAt = now + gateDur + releaseSec + 0.02;
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  oscSub.stop(stopAt);

  const voice = { amp, oscs: [osc1, osc2, oscSub] };
  activeBassVoice = voice;
  osc1.onended = () => {
    if (activeBassVoice === voice) activeBassVoice = null;
  };
}

function playClick(isAccent) {
  if (!state.metronome) return;
  const ctx = ensureAudio();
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
  return {
    isLight,
    fg,
    muted,
    primary,
    staffLine: isLight ? 'rgba(17,24,39,0.28)' : 'rgba(243,244,246,0.28)',
    barLine: isLight ? 'rgba(17,24,39,0.45)' : 'rgba(243,244,246,0.45)',
    beatGrid: isLight ? 'rgba(17,24,39,0.06)' : 'rgba(243,244,246,0.06)',
    woodBg: isLight ? '#f4ede4' : '#1c1917',
    woodBgAlt: isLight ? '#ece2d4' : '#26211e',
    nutBg: isLight ? '#d6c7b2' : '#3b332d',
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
// 6. Staff Canvas Renderer (Bass Clef + DTM Playhead)
// =========================================================================
const staffCanvas = document.getElementById('staffCanvas');
const staffCtx = staffCanvas.getContext('2d');

function getStaffLayout(w, h) {
  const lineGap = 12.5;
  const topLineY = Math.round(h * 0.32);
  const bottomLineY = topLineY + lineGap * 4;
  const musicStartX = Math.max(106, Math.round(w * 0.105));
  const rightPad = 24;
  const gridW = Math.max(220, w - musicStartX - rightPad);
  const measureW = gridW / state.numMeasures;
  // Generous leading padding after every barline so first notes/rests/accidentals never crowd barlines
  const measurePadL = Math.min(34, Math.max(24, Math.round(measureW * 0.14)));
  const measurePadR = 10;
  const innerW = Math.max(40, measureW - measurePadL - measurePadR);
  const innerBeatPx = innerW / 4;
  const firstBeatX = musicStartX + measurePadL;
  // Standby playhead sits cleanly in the open gap between 4/4 time signature (~x=82) and first notehead
  const standbyX = Math.round((82 + (firstBeatX - 16)) * 0.5);
  const standbyBeat = -(firstBeatX - standbyX) / innerBeatPx;
  return {
    lineGap, topLineY, bottomLineY,
    musicStartX, firstBeatX, gridW, measureW,
    measurePadL, measurePadR, innerW, innerBeatPx,
    standbyX, standbyBeat,
  };
}

function beatToX(globalBeat, layout) {
  const { musicStartX, firstBeatX, measureW, measurePadL, innerW, innerBeatPx } = layout;
  if (globalBeat < 0) {
    return firstBeatX + globalBeat * innerBeatPx;
  }
  if (globalBeat >= state.totalBeats) {
    return musicStartX + state.numMeasures * measureW;
  }
  const m = Math.floor(globalBeat / 4);
  const b = globalBeat - m * 4;
  const barLeft = musicStartX + m * measureW;
  if (b <= 3.5) {
    return barLeft + measurePadL + (b / 4) * innerW;
  }
  const x35 = barLeft + measurePadL + (3.5 / 4) * innerW;
  const xEnd = (m < state.numMeasures - 1)
    ? (musicStartX + (m + 1) * measureW + measurePadL)
    : (musicStartX + state.numMeasures * measureW);
  const t = (b - 3.5) / 0.5;
  return x35 + (xEnd - x35) * t;
}

function xToBeat(x, layout) {
  const { musicStartX, measureW, measurePadL, innerW } = layout;
  const maxX = musicStartX + state.numMeasures * measureW - 0.1;
  const clampedX = Math.max(musicStartX, Math.min(maxX, x));
  const m = Math.min(state.numMeasures - 1, Math.floor((clampedX - musicStartX) / measureW));
  const localX = clampedX - (musicStartX + m * measureW) - measurePadL;
  const b = Math.max(0, Math.min(3.99, (localX / innerW) * 4));
  return m * 4 + b;
}

function getCurrentStandbyBeat() {
  const rect = staffCanvas.getBoundingClientRect();
  const layout = getStaffLayout(rect.width || 800, rect.height || 152);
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

function drawRest(ctx, x, dur, layout, color) {
  const g = layout.lineGap;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (dur >= 4) {
    ctx.fillRect(x - 7, layout.topLineY + g, 14, g * 0.48);
  } else if (dur >= 2) {
    ctx.fillRect(x - 7, layout.topLineY + g * 2 - g * 0.48, 14, g * 0.48);
  } else if (dur >= 1) {
    const cy = layout.topLineY + g * 2;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 3, cy - g * 1.0);
    ctx.lineTo(x + 4, cy - g * 0.3);
    ctx.lineTo(x - 4, cy + g * 0.25);
    ctx.lineTo(x + 3, cy + g * 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - 1, cy + g * 0.85, 4, Math.PI * 0.4, Math.PI * 1.45);
    ctx.stroke();
  } else {
    const cy = layout.topLineY + g * 2;
    ctx.beginPath();
    ctx.arc(x - 3, cy - 3, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 1, cy - 2);
    ctx.quadraticCurveTo(x + 4, cy - 1, x + 5, cy - 5);
    ctx.lineTo(x - 2, cy + 12);
    ctx.stroke();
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

  const theme = getThemeColors();
  const layout = getStaffLayout(w, h);
  const { lineGap, topLineY, bottomLineY, musicStartX, firstBeatX, measureW } = layout;

  // Measure alternating shading & subtle beat grid
  for (let m = 0; m < state.numMeasures; m++) {
    const mLeft = musicStartX + m * measureW;
    if (m % 2 === 1) {
      staffCtx.fillStyle = theme.beatGrid;
      staffCtx.fillRect(mLeft, topLineY - 18, measureW, lineGap * 4 + 36);
    }
    for (let b = 0; b < 4; b++) {
      const bx = beatToX(m * 4 + b, layout);
      staffCtx.strokeStyle = theme.beatGrid;
      staffCtx.lineWidth = 1;
      staffCtx.beginPath();
      staffCtx.moveTo(bx, topLineY - 14);
      staffCtx.lineTo(bx, bottomLineY + 18);
      staffCtx.stroke();
    }
  }

  // 5 Staff Lines
  staffCtx.strokeStyle = theme.staffLine;
  staffCtx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    const y = topLineY + i * lineGap;
    staffCtx.beginPath();
    staffCtx.moveTo(16, y);
    staffCtx.lineTo(w - 16, y);
    staffCtx.stroke();
  }

  // Measure barlines & numbers
  staffCtx.strokeStyle = theme.barLine;
  staffCtx.fillStyle = theme.muted;
  staffCtx.font = '600 12px system-ui, sans-serif';
  staffCtx.textAlign = 'left';
  for (let m = 0; m <= state.numMeasures; m++) {
    if (m === 0) {
      staffCtx.fillText('1', firstBeatX - 4, 15);
      continue;
    }
    const x = musicStartX + m * measureW;

    staffCtx.lineWidth = m === state.numMeasures ? 1.5 : 1.4;
    staffCtx.beginPath();
    staffCtx.moveTo(x, topLineY);
    staffCtx.lineTo(x, bottomLineY);
    staffCtx.stroke();

    if (m === state.numMeasures) {
      staffCtx.lineWidth = 4;
      staffCtx.beginPath();
      staffCtx.moveTo(x + 6, topLineY);
      staffCtx.lineTo(x + 6, bottomLineY);
      staffCtx.stroke();
    } else {
      staffCtx.fillText(String(m + 1), x + 6, 15);
    }
  }

  drawBassClef(staffCtx, 24, layout, theme.fg);
  drawTimeSignature(staffCtx, 74, layout, theme.fg);

  // Notes & Rests
  const activeIdx = findEventIndexAtBeat(state.currentBeat);
  const eighthBeamGroups = [];
  let curGroup = [];

  for (let i = 0; i < state.events.length; i++) {
    const ev = state.events[i];
    const x = beatToX(ev.startBeat, layout);
    const isCurrent = (i === activeIdx) && (state.isPlaying || state.lastTriggeredIndex === i);
    const isPast = state.isPlaying && (ev.startBeat + ev.duration <= state.currentBeat);

    if (ev.isRest) {
      if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
      drawRest(staffCtx, x, ev.duration, layout, isCurrent ? theme.primary : theme.muted);
      continue;
    }

    const y = stepToY(ev.info.staffStep, layout);
    const strColor = state.showStringColor ? STRINGS[ev.stringIdx].color : theme.primary;
    const noteColor = isCurrent ? strColor : (isPast ? theme.muted : theme.fg);

    if (isCurrent) {
      staffCtx.save();
      staffCtx.globalAlpha = 0.22;
      staffCtx.beginPath();
      staffCtx.arc(x, y, 16, 0, Math.PI * 2);
      staffCtx.fillStyle = strColor;
      staffCtx.fill();
      staffCtx.restore();
    }

    // Ledger lines
    staffCtx.save();
    staffCtx.strokeStyle = theme.barLine;
    staffCtx.lineWidth = 1.4;
    if (ev.info.staffStep <= -2) {
      for (let s = -2; s >= ev.info.staffStep; s -= 2) {
        const ly = stepToY(s, layout);
        staffCtx.beginPath();
        staffCtx.moveTo(x - 12, ly);
        staffCtx.lineTo(x + 12, ly);
        staffCtx.stroke();
      }
    }
    if (ev.info.staffStep >= 10) {
      for (let s = 10; s <= ev.info.staffStep; s += 2) {
        const ly = stepToY(s, layout);
        staffCtx.beginPath();
        staffCtx.moveTo(x - 12, ly);
        staffCtx.lineTo(x + 12, ly);
        staffCtx.stroke();
      }
    }
    staffCtx.restore();

    // Accidental
    if (ev.info.acc) {
      staffCtx.save();
      staffCtx.fillStyle = noteColor;
      staffCtx.font = 'bold 16px system-ui, sans-serif';
      staffCtx.textAlign = 'right';
      staffCtx.textBaseline = 'middle';
      staffCtx.fillText(ev.info.acc, x - 10, y + 1);
      staffCtx.restore();
    }

    // Notehead
    const isHollow = ev.duration >= 2;
    const isWhole = ev.duration >= 4;
    staffCtx.save();
    staffCtx.translate(x, y);
    staffCtx.rotate(isWhole ? 0 : -0.30);
    staffCtx.beginPath();
    staffCtx.ellipse(0, 0, isWhole ? 8.2 : 7.4, 5.4, 0, 0, Math.PI * 2);
    if (isHollow) {
      staffCtx.lineWidth = isCurrent ? 2.8 : 2.2;
      staffCtx.strokeStyle = noteColor;
      staffCtx.stroke();
      if (state.showStringColor && !isCurrent) {
        staffCtx.save();
        staffCtx.globalAlpha = 0.16;
        staffCtx.fillStyle = strColor;
        staffCtx.fill();
        staffCtx.restore();
      }
    } else {
      staffCtx.fillStyle = isCurrent ? strColor : noteColor;
      staffCtx.fill();
      if (state.showStringColor && !isCurrent && !isPast) {
        staffCtx.lineWidth = 2;
        staffCtx.strokeStyle = strColor;
        staffCtx.stroke();
      }
    }
    staffCtx.restore();

    // Stem & 8th-note beaming
    const stemDown = ev.info.staffStep >= 4;
    const stemLen = 36;
    const stemX = stemDown ? x - 6.6 : x + 6.6;
    const stemEndY = stemDown ? y + stemLen : y - stemLen;

    if (!isWhole) {
      if (ev.duration === 0.5) {
        const beatFloor = Math.floor(ev.startBeat);
        if (curGroup.length > 0 && Math.floor(curGroup[0].ev.startBeat) !== beatFloor) {
          eighthBeamGroups.push(curGroup);
          curGroup = [];
        }
        curGroup.push({ ev, x, y, stemX, stemDown, stemEndY, noteColor });
      } else {
        if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
        staffCtx.save();
        staffCtx.strokeStyle = noteColor;
        staffCtx.lineWidth = 1.8;
        staffCtx.beginPath();
        staffCtx.moveTo(stemX, y);
        staffCtx.lineTo(stemX, stemEndY);
        staffCtx.stroke();
        staffCtx.restore();
      }
    } else {
      if (curGroup.length > 0) { eighthBeamGroups.push(curGroup); curGroup = []; }
    }
  }
  if (curGroup.length > 0) eighthBeamGroups.push(curGroup);

  for (const grp of eighthBeamGroups) {
    if (grp.length === 1) {
      const n = grp[0];
      staffCtx.save();
      staffCtx.strokeStyle = n.noteColor;
      staffCtx.lineWidth = 1.8;
      staffCtx.beginPath();
      staffCtx.moveTo(n.stemX, n.y);
      staffCtx.lineTo(n.stemX, n.stemEndY);
      staffCtx.stroke();
      staffCtx.beginPath();
      staffCtx.moveTo(n.stemX, n.stemEndY);
      const dir = n.stemDown ? -1 : 1;
      staffCtx.quadraticCurveTo(n.stemX + 10, n.stemEndY + dir * 7, n.stemX + 8, n.stemEndY + dir * 16);
      staffCtx.stroke();
      staffCtx.restore();
    } else {
      const avgStep = grp.reduce((acc, g) => acc + g.ev.info.staffStep, 0) / grp.length;
      const stemDown = avgStep >= 4;
      const beamY = stemDown
        ? Math.max(...grp.map(g => g.y)) + 34
        : Math.min(...grp.map(g => g.y)) - 34;

      staffCtx.save();
      for (const g of grp) {
        const sx = stemDown ? g.x - 6.6 : g.x + 6.6;
        staffCtx.strokeStyle = g.noteColor;
        staffCtx.lineWidth = 1.8;
        staffCtx.beginPath();
        staffCtx.moveTo(sx, g.y);
        staffCtx.lineTo(sx, beamY);
        staffCtx.stroke();
      }
      const firstX = stemDown ? grp[0].x - 6.6 : grp[0].x + 6.6;
      const lastX = stemDown ? grp[grp.length - 1].x - 6.6 : grp[grp.length - 1].x + 6.6;
      staffCtx.strokeStyle = theme.fg;
      staffCtx.lineWidth = 4.2;
      staffCtx.lineCap = 'butt';
      staffCtx.beginPath();
      staffCtx.moveTo(firstX, beamY);
      staffCtx.lineTo(lastX, beamY);
      staffCtx.stroke();
      staffCtx.restore();
    }
  }

  if (!state.isPlaying && state.previewNote) {
    const py = stepToY(state.previewNote.info.staffStep, layout);
    const px = firstBeatX - 14;
    const pcol = STRINGS[state.previewNote.stringIdx].color;
    staffCtx.save();
    staffCtx.beginPath();
    staffCtx.arc(px, py, 9, 0, Math.PI * 2);
    staffCtx.fillStyle = pcol;
    staffCtx.fill();
    staffCtx.restore();
  }

  // DTM Vertical Playhead
  const playX = (!state.isPlaying && state.inStandby)
    ? layout.standbyX
    : beatToX(state.currentBeat, layout);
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
// 7. Fretboard Canvas Renderer (Animated ● + Afterimages + String Vibration)
// =========================================================================
const fretCanvas = document.getElementById('fretCanvas');
const fretCtx = fretCanvas.getContext('2d');

function getFretLayout(w, h) {
  const leftLabelW = 54;
  const openColW = 54;
  const rightPad = 16;
  const topPad = 26;
  const bottomPad = 14;
  const neckLeft = leftLabelW + openColW;
  const neckW = Math.max(240, w - neckLeft - rightPad);
  const neckH = h - topPad - bottomPad;

  const fretXs = [neckLeft];
  let totalWeight = 0;
  const weights = [];
  for (let f = 1; f <= MAX_FRET; f++) {
    const wt = Math.pow(0.955, f - 1);
    weights.push(wt);
    totalWeight += wt;
  }
  let acc = neckLeft;
  for (let f = 0; f < MAX_FRET; f++) {
    acc += (weights[f] / totalWeight) * neckW;
    fretXs.push(acc);
  }

  const stringYs = STRINGS.map((_, idx) => {
    const t = (idx + 0.5) / STRINGS.length;
    return topPad + t * neckH;
  });

  return { leftLabelW, openColW, neckLeft, neckW, neckH, topPad, bottomPad, fretXs, stringYs };
}

function getFretXY(stringIdx, fret) {
  const rect = fretCanvas.getBoundingClientRect();
  const layout = getFretLayout(rect.width || 800, rect.height || 188);
  const y = layout.stringYs[stringIdx];
  const x = fret === 0
    ? layout.leftLabelW + layout.openColW * 0.5
    : (layout.fretXs[fret - 1] + layout.fretXs[fret]) * 0.5;
  return { x, y };
}

function triggerDotMove(stringIdx, fret, midi, alts, isRest) {
  const now = performance.now();
  const prevVisible = state.dot.visible && !state.dot.isRest;
  const prevX = state.dot.x;
  const prevY = state.dot.y;
  const prevColor = state.dot.color;
  const prevLabel = `${state.dot.stringIdx + 1}弦${state.dot.fret}F`;

  if (isRest) {
    state.dot.isRest = true;
    return;
  }

  const target = getFretXY(stringIdx, fret);
  const color = state.showStringColor ? STRINGS[stringIdx].color : getThemeColors().fg;

  if (prevVisible) {
    state.visitedHistory.push({
      fromX: prevX,
      fromY: prevY,
      toX: target.x,
      toY: target.y,
      color: prevColor,
      nextColor: color,
      label: prevLabel,
      createdAt: now,
      ttl: 1350,
    });
    if (state.visitedHistory.length > 5) state.visitedHistory.shift();
  }

  const beatMs = (60 / state.bpm) * 1000;
  const animDur = Math.max(70, Math.min(155, beatMs * 0.24));

  state.dot.visible = true;
  state.dot.isRest = false;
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
  state.dot.alts = alts || [];
  state.dot.color = color;

  state.ripples.push({
    x: target.x,
    y: target.y,
    color,
    createdAt: now,
    ttl: 520,
  });

  state.stringVib[stringIdx] = 1.0;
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
  }

  fretCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fretCtx.clearRect(0, 0, w, h);

  const theme = getThemeColors();
  const layout = getFretLayout(w, h);
  const { leftLabelW, openColW, neckLeft, neckW, neckH, topPad, fretXs, stringYs } = layout;

  fretCtx.fillStyle = theme.woodBgAlt;
  fretCtx.fillRect(leftLabelW, topPad, openColW, neckH);

  fretCtx.fillStyle = theme.woodBg;
  fretCtx.fillRect(neckLeft, topPad, neckW, neckH);

  // Position Window Highlight
  const preset = getCurrentPreset();
  const [zMin, zMax] = preset.fretRange;
  const zoneLeft = zMin === 0 ? leftLabelW : fretXs[zMin - 1];
  const zoneRight = zMax === 0 ? neckLeft : fretXs[zMax];
  fretCtx.save();
  fretCtx.fillStyle = theme.zoneFill;
  fretCtx.fillRect(zoneLeft, topPad, zoneRight - zoneLeft, neckH);
  fretCtx.strokeStyle = theme.zoneStroke;
  fretCtx.lineWidth = 1.6;
  fretCtx.setLineDash([5, 4]);
  fretCtx.strokeRect(zoneLeft + 1, topPad + 1, zoneRight - zoneLeft - 2, neckH - 2);
  fretCtx.restore();

  // Inlays
  fretCtx.fillStyle = theme.inlay;
  for (const f of [3, 5, 7, 9]) {
    const cx = (fretXs[f - 1] + fretXs[f]) * 0.5;
    const cy = topPad + neckH * 0.5;
    fretCtx.beginPath();
    fretCtx.arc(cx, cy, 6, 0, Math.PI * 2);
    fretCtx.fill();
  }
  const cx12 = (fretXs[11] + fretXs[12]) * 0.5;
  fretCtx.beginPath();
  fretCtx.arc(cx12, topPad + neckH * 0.28, 5.5, 0, Math.PI * 2);
  fretCtx.arc(cx12, topPad + neckH * 0.72, 5.5, 0, Math.PI * 2);
  fretCtx.fill();

  // Fret wires (1F..12F)
  for (let f = 1; f <= MAX_FRET; f++) {
    const fx = fretXs[f];
    fretCtx.strokeStyle = theme.fretWire;
    fretCtx.lineWidth = 1.6;
    fretCtx.beginPath();
    fretCtx.moveTo(fx, topPad);
    fretCtx.lineTo(fx, topPad + neckH);
    fretCtx.stroke();
  }

  // Nut line between Open Strings (0F) and Fret 1 (~2x thicker than fret wire)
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

  // Fret numbers
  fretCtx.fillStyle = theme.muted;
  fretCtx.font = '600 12px system-ui, sans-serif';
  fretCtx.textAlign = 'center';
  fretCtx.textBaseline = 'middle';
  fretCtx.fillText('開放', leftLabelW + openColW * 0.5, topPad - 14);
  for (let f = 1; f <= MAX_FRET; f++) {
    const cx = (fretXs[f - 1] + fretXs[f]) * 0.5;
    const isMarker = [3, 5, 7, 9, 12].includes(f);
    fretCtx.fillStyle = isMarker ? theme.fg : theme.muted;
    fretCtx.fillText(String(f), cx, topPad - 14);
  }

  // Strings & vibration
  for (let s = 0; s < STRINGS.length; s++) {
    const str = STRINGS[s];
    const sy = stringYs[s];

    if (state.stringVib[s] > 0.005) state.stringVib[s] *= 0.91;
    else state.stringVib[s] = 0;

    fretCtx.fillStyle = state.showStringColor ? str.color : theme.fg;
    fretCtx.font = 'bold 13px system-ui, sans-serif';
    fretCtx.textAlign = 'right';
    fretCtx.textBaseline = 'middle';
    fretCtx.fillText(`${str.num}弦 ${str.name}`, leftLabelW - 8, sy);

    fretCtx.save();
    fretCtx.strokeStyle = state.stringVib[s] > 0.08 && state.showStringColor
      ? str.color
      : theme.stringMetal;
    fretCtx.lineWidth = str.gauge;
    fretCtx.beginPath();
    const vib = state.stringVib[s];
    if (vib > 0.01) {
      const startX = leftLabelW;
      const endX = fretXs[MAX_FRET];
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
      fretCtx.lineTo(fretXs[MAX_FRET], sy);
    }
    fretCtx.stroke();
    fretCtx.restore();
  }

  // 0) All Notes in Current Score (超初心者向け・全音薄表示)
  if (state.showAllNotes && state.events.length > 0) {
    const seen = new Set();
    for (const ev of state.events) {
      if (ev.isRest) continue;
      const key = `${ev.stringIdx}:${ev.fret}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const pt = getFretXY(ev.stringIdx, ev.fret);
      const col = state.showStringColor ? STRINGS[ev.stringIdx].color : theme.muted;
      fretCtx.save();
      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, 12.5, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(col, theme.isLight ? 0.22 : 0.18);
      fretCtx.fill();
      fretCtx.strokeStyle = hexAlpha(col, theme.isLight ? 0.55 : 0.45);
      fretCtx.lineWidth = 1.4;
      fretCtx.stroke();
      fretCtx.fillStyle = hexAlpha(theme.fg, 0.65);
      fretCtx.font = '600 12px system-ui, sans-serif';
      fretCtx.textAlign = 'center';
      fretCtx.textBaseline = 'middle';
      fretCtx.fillText(String(ev.fret), pt.x, pt.y + 0.5);
      fretCtx.restore();
    }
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
  }

  // 1) Visited history arcs & fading rings
  if (state.showTrail) {
    state.visitedHistory = state.visitedHistory.filter(v => now - v.createdAt < v.ttl);
    for (const v of state.visitedHistory) {
      const life = 1 - (now - v.createdAt) / v.ttl;
      fretCtx.save();
      const grad = fretCtx.createLinearGradient(v.fromX, v.fromY, v.toX, v.toY);
      grad.addColorStop(0, hexAlpha(v.color, life * 0.12));
      grad.addColorStop(1, hexAlpha(v.nextColor, life * 0.55));
      fretCtx.strokeStyle = grad;
      fretCtx.lineWidth = 3.2 * life + 1;
      fretCtx.lineCap = 'round';
      fretCtx.beginPath();
      const midX = (v.fromX + v.toX) * 0.5;
      const midY = (v.fromY + v.toY) * 0.5 - 10;
      fretCtx.moveTo(v.fromX, v.fromY);
      fretCtx.quadraticCurveTo(midX, midY, v.toX, v.toY);
      fretCtx.stroke();

      fretCtx.beginPath();
      fretCtx.arc(v.fromX, v.fromY, 10 + (1 - life) * 2, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(v.color, life * 0.28);
      fretCtx.fill();
      fretCtx.lineWidth = 1.6;
      fretCtx.strokeStyle = hexAlpha(v.color, life * 0.55);
      fretCtx.stroke();
      fretCtx.restore();
    }

    // 2) Glide afterimage blobs
    state.trailBlobs = state.trailBlobs.filter(b => now - b.createdAt < b.ttl);
    for (const b of state.trailBlobs) {
      const life = 1 - (now - b.createdAt) / b.ttl;
      fretCtx.save();
      fretCtx.beginPath();
      fretCtx.arc(b.x, b.y, 6 + life * 7, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(b.color, life * 0.42);
      fretCtx.fill();
      fretCtx.restore();
    }
  }

  // 3) Same-pitch ghost positions (同音異弦 ○)
  if (state.showGhost && state.dot.visible && !state.dot.isRest && state.dot.alts.length > 1) {
    for (const alt of state.dot.alts) {
      if (alt.stringIdx === state.dot.stringIdx && alt.fret === state.dot.fret) continue;
      const pt = getFretXY(alt.stringIdx, alt.fret);
      const col = state.showStringColor ? STRINGS[alt.stringIdx].color : theme.muted;
      fretCtx.save();
      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(col, 0.14);
      fretCtx.fill();
      fretCtx.strokeStyle = hexAlpha(col, 0.78);
      fretCtx.lineWidth = 2;
      fretCtx.setLineDash([4, 3]);
      fretCtx.stroke();
      fretCtx.setLineDash([]);
      fretCtx.fillStyle = theme.fg;
      fretCtx.font = 'bold 12px system-ui, sans-serif';
      fretCtx.textAlign = 'center';
      fretCtx.textBaseline = 'middle';
      fretCtx.fillText(String(alt.fret), pt.x, pt.y + 0.5);
      fretCtx.restore();
    }
  }

  // 3.5) Lookahead Next-Note Cue (初心者向け・ちょい前先読み)
  if (state.showLookahead && state.isPlaying && state.events.length > 0) {
    const lookaheadBeats = 0.85;
    let upcoming = null;
    let beatsUntil = Infinity;
    for (const ev of state.events) {
      if (ev.isRest) continue;
      const diff = ev.startBeat - state.currentBeat;
      if (diff > 0.02 && diff < beatsUntil) {
        beatsUntil = diff;
        upcoming = ev;
      }
    }
    if ((!upcoming || beatsUntil > lookaheadBeats) && state.loop) {
      const firstNote = state.events.find(e => !e.isRest);
      if (firstNote) {
        const wrapDiff = (state.totalBeats - state.currentBeat) + firstNote.startBeat;
        if (wrapDiff > 0.02 && wrapDiff < beatsUntil) {
          beatsUntil = wrapDiff;
          upcoming = firstNote;
        }
      }
    }

    if (upcoming && beatsUntil <= lookaheadBeats) {
      const closeness = 1 - (beatsUntil / lookaheadBeats);
      const pt = getFretXY(upcoming.stringIdx, upcoming.fret);
      const col = state.showStringColor ? STRINGS[upcoming.stringIdx].color : theme.primary;
      const ringR = 25 - closeness * 10;

      fretCtx.save();
      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, 13.5, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(col, 0.16 + closeness * 0.28);
      fretCtx.fill();

      fretCtx.beginPath();
      fretCtx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
      fretCtx.strokeStyle = hexAlpha(col, 0.45 + closeness * 0.5);
      fretCtx.lineWidth = 2.2;
      fretCtx.stroke();

      const tagY = Math.max(topPad + 9, pt.y - 19);
      fretCtx.fillStyle = theme.isLight ? '#111827' : '#f9fafb';
      fretCtx.font = '700 12px system-ui, sans-serif';
      fretCtx.textAlign = 'center';
      fretCtx.textBaseline = 'middle';
      fretCtx.fillText('次', pt.x, tagY);
      fretCtx.restore();
    }
  }

  // 4) Attack ripples
  state.ripples = state.ripples.filter(r => now - r.createdAt < r.ttl);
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

  // 5) Main Moving Dot (●)
  if (state.dot.visible) {
    const attackElapsed = now - state.dot.attackTime;
    const bounce = attackElapsed < 140 ? 1 + 0.22 * Math.sin((attackElapsed / 140) * Math.PI) : 1;
    const r = 14.5 * bounce;
    const dotColor = state.showStringColor ? STRINGS[state.dot.stringIdx].color : theme.fg;

    fretCtx.save();
    if (state.dot.isRest) {
      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, 12, 0, Math.PI * 2);
      fretCtx.strokeStyle = theme.muted;
      fretCtx.lineWidth = 2;
      fretCtx.setLineDash([3, 3]);
      fretCtx.stroke();
    } else {
      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, r + 6, 0, Math.PI * 2);
      fretCtx.fillStyle = hexAlpha(dotColor, 0.26);
      fretCtx.fill();

      fretCtx.beginPath();
      fretCtx.arc(state.dot.x, state.dot.y, r, 0, Math.PI * 2);
      fretCtx.fillStyle = dotColor;
      fretCtx.fill();
      fretCtx.lineWidth = 2.4;
      fretCtx.strokeStyle = theme.isLight ? '#ffffff' : '#0b0f19';
      fretCtx.stroke();

      fretCtx.fillStyle = (!state.showStringColor && theme.isLight) ? '#ffffff' : '#0b0f19';
      fretCtx.font = '800 13px system-ui, sans-serif';
      fretCtx.textAlign = 'center';
      fretCtx.textBaseline = 'middle';
      fretCtx.fillText(String(state.dot.fret), state.dot.x, state.dot.y + 0.5);
    }
    fretCtx.restore();
  }
}

// =========================================================================
// 8. Playback Clock & Event Synchronization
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

function startPlayback() {
  const ctx = ensureAudio();
  state.isPlaying = true;
  state.previewNote = null;
  state.playStartAudioTime = ctx.currentTime;
  if (state.inStandby) {
    const sb = getCurrentStandbyBeat();
    state.inStandby = false;
    state.currentBeat = sb;
    state.playOffsetBeats = sb;
  } else {
    state.playOffsetBeats = state.currentBeat >= state.totalBeats - 0.05 ? 0 : state.currentBeat;
  }
  state.lastTriggeredIndex = -1;
  state.lastClickBeat = -1;
  updatePlayButton();
}

function stopPlayback() {
  state.isPlaying = false;
  stopActiveBassVoice();
  resetToStart();
  updatePlayButton();
}

function rewindToStart() {
  const wasPlaying = state.isPlaying;
  stopActiveBassVoice();
  resetToStart();
  if (wasPlaying) {
    startPlayback();
  }
}

function togglePlayback() {
  if (state.isPlaying) stopPlayback();
  else startPlayback();
}

function updatePlayButton() {
  const btn = document.getElementById('btnPlay');
  document.getElementById('playIcon').textContent = state.isPlaying ? '■' : '▶';
  document.getElementById('playLabel').textContent = state.isPlaying ? '停止' : '再生';
  btn.setAttribute('aria-pressed', String(state.isPlaying));
}

function updateBeatIndicator(beat) {
  const clamped = Math.max(0, Math.min(state.totalBeats - 0.001, beat));
  const m = Math.floor(clamped / 4) + 1;
  const b = Math.floor(clamped % 4) + 1;
  document.getElementById('beatIndicator').textContent = `小節 ${m} / 拍 ${b}`;
}

function updateCallout(ev, nextEv, animate = true) {
  const mainEl = document.getElementById('calloutMain');
  const dotEl = document.getElementById('calloutDot');
  const openTag = document.getElementById('openTag');
  const nextEl = document.getElementById('nextCallout');
  const altEl = document.getElementById('altCount');

  if (!ev || ev.isRest) {
    mainEl.textContent = '休符 (REST)';
    dotEl.style.backgroundColor = 'transparent';
    openTag.classList.add('hidden');
    altEl.textContent = '—';
  } else {
    const strCol = state.showStringColor ? STRINGS[ev.stringIdx].color : 'var(--fg)';
    mainEl.textContent = `${ev.stringNum}弦 ${ev.fret}F - ${ev.info.name}`;
    dotEl.style.backgroundColor = strCol;
    if (ev.fret === 0) openTag.classList.remove('hidden');
    else openTag.classList.add('hidden');
    altEl.textContent = `${ev.alts.length} 箇所`;
  }

  if (nextEv && !nextEv.isRest) {
    nextEl.textContent = `${nextEv.stringNum}弦 ${nextEv.fret}F - ${nextEv.info.name}`;
  } else {
    nextEl.textContent = '—';
  }

  if (animate) {
    mainEl.classList.remove('callout-pop');
    void mainEl.offsetWidth;
    mainEl.classList.add('callout-pop');
  }
}

function tick(now) {
  if (state.isPlaying && audioCtx) {
    const elapsedSec = audioCtx.currentTime - state.playStartAudioTime;
    const beatsPerSec = state.bpm / 60;
    let beat = state.playOffsetBeats + elapsedSec * beatsPerSec;

    if (beat >= state.totalBeats) {
      if (state.loop) {
        beat = beat % state.totalBeats;
        state.playStartAudioTime = audioCtx.currentTime;
        state.playOffsetBeats = beat;
        state.lastTriggeredIndex = -1;
        state.lastClickBeat = -1;
      } else {
        state.currentBeat = 0;
        stopPlayback();
      }
    }

    if (state.isPlaying) {
      state.currentBeat = beat;
      updateBeatIndicator(beat);

      const intBeat = Math.floor(beat);
      if (intBeat >= 0 && intBeat !== state.lastClickBeat && intBeat < state.totalBeats) {
        state.lastClickBeat = intBeat;
        playClick(intBeat % 4 === 0);
      }

      const evIdx = findEventIndexAtBeat(beat);
      if (evIdx !== -1 && evIdx !== state.lastTriggeredIndex) {
        state.lastTriggeredIndex = evIdx;
        const ev = state.events[evIdx];
        const nextEv = findNextNote(evIdx);
        if (ev.isRest) {
          stopActiveBassVoice();
          triggerDotMove(0, 0, null, [], true);
          updateCallout(ev, nextEv, true);
        } else {
          const fullNoteSec = ev.duration / beatsPerSec;
          playBassNote(ev.midi, fullNoteSec);
          triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false);
          updateCallout(ev, nextEv, true);
        }
      }
    }
  }

  renderStaff();
  renderFretboard(now);
  requestAnimationFrame(tick);
}

// =========================================================================
// 9. UI Controls & Direct Canvas Interactions
// =========================================================================
function selectPreset(presetId) {
  const p = PRESETS.find(item => item.id === presetId) || PRESETS[0];
  state.presetId = p.id;
  state.rhythmMode = p.defaultRhythm;
  state.numMeasures = p.defaultMeasures;
  document.getElementById('rhythmSelect').value = state.rhythmMode;
  document.getElementById('lessonBadge').textContent = p.desc;
  renderPresetButtons();
  updateMeasureButtons();
  generateScore();
  if (state.isPlaying) startPlayback();
}

function renderPresetButtons() {
  const container = document.getElementById('presetButtons');
  const selectEl = document.getElementById('presetSelect');
  container.innerHTML = '';
  selectEl.innerHTML = '';

  for (const p of PRESETS) {
    const btn = document.createElement('button');
    btn.textContent = p.label;
    btn.title = p.desc;
    btn.className = p.id === state.presetId ? 'preset-btn active' : 'preset-btn';
    btn.addEventListener('click', () => selectPreset(p.id));
    container.appendChild(btn);

    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label;
    if (p.id === state.presetId) opt.selected = true;
    selectEl.appendChild(opt);
  }
  document.getElementById('lessonBadge').textContent = getCurrentPreset().desc;
}

function updateMeasureButtons() {
  document.querySelectorAll('.measure-btn').forEach(btn => {
    const m = Number(btn.dataset.measures);
    btn.classList.toggle('active', m === state.numMeasures);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('btnTheme');
  btn.textContent = theme === 'dark' ? '☀' : '☾';
  btn.title = theme === 'dark' ? 'ライトモードに切替' : 'ダークモードに切替';
  try { localStorage.setItem('bass-roll-theme', theme); } catch (_) {}
}

// Help modal controls
const helpModal = document.getElementById('helpModal');
function openHelpModal() {
  helpModal.classList.remove('hidden');
}
function closeHelpModal() {
  helpModal.classList.add('hidden');
}

document.getElementById('btnHelp').addEventListener('click', openHelpModal);
document.getElementById('btnCloseHelp').addEventListener('click', closeHelpModal);
document.getElementById('btnOkHelp').addEventListener('click', closeHelpModal);
helpModal.addEventListener('click', (e) => {
  if (e.target === helpModal) closeHelpModal();
});

document.getElementById('presetSelect').addEventListener('change', (e) => {
  selectPreset(e.target.value);
});

staffCanvas.addEventListener('click', (e) => {
  const rect = staffCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const layout = getStaffLayout(rect.width, rect.height);
  const targetBeat = xToBeat(x, layout);
  const idx = findEventIndexAtBeat(targetBeat);
  if (idx !== -1) {
    const ev = state.events[idx];
    state.inStandby = false;
    state.currentBeat = ev.startBeat;
    state.playOffsetBeats = ev.startBeat;
    if (state.isPlaying && audioCtx) {
      state.playStartAudioTime = audioCtx.currentTime;
      state.lastTriggeredIndex = -1;
      state.lastClickBeat = -1;
    } else {
      updateBeatIndicator(ev.startBeat);
      state.lastTriggeredIndex = idx;
      if (!ev.isRest) {
        playBassNote(ev.midi, ev.duration / (state.bpm / 60));
        triggerDotMove(ev.stringIdx, ev.fret, ev.midi, ev.alts, false);
      } else {
        stopActiveBassVoice();
        triggerDotMove(0, 0, null, [], true);
      }
      updateCallout(ev, findNextNote(idx), true);
    }
  }
});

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
    for (let f = 1; f <= MAX_FRET; f++) {
      if (x >= layout.fretXs[f - 1] && x <= layout.fretXs[f]) {
        fret = f;
        break;
      }
    }
  }
  if (fret < 0) return;

  const midi = STRINGS[bestS].openMidi + fret;
  const info = midiToInfo(midi, false);
  const alts = getAllPositionsForMidi(midi);
  playBassNote(midi, 0.65);
  triggerDotMove(bestS, fret, midi, alts, false);
  const fakeEv = { stringIdx: bestS, stringNum: STRINGS[bestS].num, fret, midi, info, alts, isRest: false };
  state.previewNote = fakeEv;
  updateCallout(fakeEv, null, true);
});

document.getElementById('btnTheme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

document.getElementById('btnPlay').addEventListener('click', togglePlayback);
document.getElementById('btnRewind').addEventListener('click', rewindToStart);
document.getElementById('btnRegen').addEventListener('click', () => {
  generateScore();
  if (state.isPlaying) startPlayback();
});

document.querySelectorAll('.measure-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.numMeasures = Number(btn.dataset.measures);
    updateMeasureButtons();
    generateScore();
    if (state.isPlaying) startPlayback();
  });
});

document.getElementById('rhythmSelect').addEventListener('change', (e) => {
  state.rhythmMode = e.target.value;
  if (state.rhythmMode === 'with_rests') {
    state.randomRests = true;
    document.getElementById('chkRandomRest').checked = true;
  }
  generateScore();
  if (state.isPlaying) startPlayback();
});

document.getElementById('chkRandomRest').addEventListener('change', (e) => {
  state.randomRests = e.target.checked;
  generateScore();
  if (state.isPlaying) startPlayback();
});

document.getElementById('bpmSlider').addEventListener('input', (e) => {
  const newBpm = Number(e.target.value);
  if (state.isPlaying && audioCtx) {
    state.playOffsetBeats = state.currentBeat;
    state.playStartAudioTime = audioCtx.currentTime;
  }
  state.bpm = newBpm;
  document.getElementById('bpmValue').textContent = String(newBpm);
});

document.getElementById('chkLoop').addEventListener('change', e => state.loop = e.target.checked);
document.getElementById('chkMetro').addEventListener('change', e => state.metronome = e.target.checked);
document.getElementById('chkLookahead').addEventListener('change', e => state.showLookahead = e.target.checked);
document.getElementById('chkAllNotes').addEventListener('change', e => state.showAllNotes = e.target.checked);
document.getElementById('chkTrail').addEventListener('change', e => {
  state.showTrail = e.target.checked;
  if (!state.showTrail) { state.trailBlobs = []; state.visitedHistory = []; }
});
document.getElementById('chkGhost').addEventListener('change', e => state.showGhost = e.target.checked);
document.getElementById('chkStringColor').addEventListener('change', e => state.showStringColor = e.target.checked);
document.getElementById('chkCallout').addEventListener('change', e => {
  state.showCallout = e.target.checked;
  document.getElementById('calloutCard').classList.toggle('hidden', !state.showCallout);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !helpModal.classList.contains('hidden')) {
    closeHelpModal();
    return;
  }
  if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') {
    e.preventDefault();
    togglePlayback();
  }
});

// Boot
const savedTheme = (() => { try { return localStorage.getItem('bass-roll-theme'); } catch (_) { return null; } })();
applyTheme(savedTheme || 'dark');
renderPresetButtons();
updateMeasureButtons();
generateScore();
requestAnimationFrame(tick);
