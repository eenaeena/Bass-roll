// =========================================================================
// Bass-roll Courses, Music Theory Engine & Optimal Fingering Solver
// =========================================================================

window.BASS_COURSES = (function () {
  // 4-String Bass open MIDI pitches (top-to-bottom: 1G -> 4E)
  const OPEN_MIDIS = [43, 38, 33, 28];
  const MAX_FRET = 12;

  // Pitch class map (C=0 .. B=11)
  const NOTE_PC = {
    'C': 0, 'C#': 1, 'Db': 1, 'D♭': 1,
    'D': 2, 'D#': 3, 'Eb': 3, 'E♭': 3,
    'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G♭': 6,
    'G': 7, 'G#': 8, 'Ab': 8, 'A♭': 8,
    'A': 9, 'A#': 10, 'Bb': 10, 'B♭': 10,
    'B': 11,
  };

  // Chord quality definitions
  const QUALITIES = {
    'maj7': {
      triad: [0, 4, 7],
      seventh: [0, 4, 7, 11],
      scale: [0, 2, 4, 5, 7, 9, 11],
      penta: [0, 2, 4, 7, 9],
      fifth: 7,
    },
    'm7': {
      triad: [0, 3, 7],
      seventh: [0, 3, 7, 10],
      scale: [0, 2, 3, 5, 7, 9, 10],
      penta: [0, 3, 5, 7, 10],
      fifth: 7,
    },
    '7': {
      triad: [0, 4, 7],
      seventh: [0, 4, 7, 10],
      scale: [0, 2, 4, 5, 7, 9, 10],
      penta: [0, 2, 4, 7, 10], // consonant Mixolydian / jazz dominant pentatonic
      fifth: 7,
    },
    '': {
      triad: [0, 4, 7],
      seventh: [0, 4, 7, 11],
      scale: [0, 2, 4, 5, 7, 9, 11],
      penta: [0, 2, 4, 7, 9],
      fifth: 7,
    },
    'm': {
      triad: [0, 3, 7],
      seventh: [0, 3, 7, 10],
      scale: [0, 2, 3, 5, 7, 8, 10],
      penta: [0, 3, 5, 7, 10],
      fifth: 7,
    },
    'm7b5': {
      triad: [0, 3, 6],
      seventh: [0, 3, 6, 10],
      scale: [0, 1, 3, 5, 6, 8, 10],
      penta: [0, 3, 5, 6, 10],
      fifth: 6,
    },
  };

  function parseChord(symbol) {
    const clean = String(symbol || '').split('/')[0].trim();
    const m = clean.match(/^([A-G](?:[#b♯♭])?)(maj7|m7b5|m7♭5|m7|m|7)?$/);
    if (!m) return { symbol, pc: 0, quality: '', def: QUALITIES[''] };
    const rawRoot = m[1].replace('♯', '#').replace('♭', 'b');
    const pc = NOTE_PC[rawRoot] ?? 0;
    const rawQual = (m[2] || '').replace('♭', 'b');
    const quality = QUALITIES[rawQual] ? rawQual : '';
    return { symbol, pc, quality, def: QUALITIES[quality] };
  }

  // Pick a comfortable bass root MIDI (prefer E1=28 .. D#2=39)
  function rootMidiForPc(pc, minMidi = 28, maxMidi = 41) {
    for (let oct = 1; oct <= 3; oct++) {
      const m = (oct + 1) * 12 + pc;
      if (m >= minMidi && m <= maxMidi) return m;
    }
    return 28 + ((pc - 4 + 12) % 12);
  }

  function clampBassRange(midi, minMidi = 28, maxMidi = 50) {
    let m = midi;
    while (m < minMidi) m += 12;
    while (m > maxMidi) m -= 12;
    return m;
  }

  // =========================================================================
  // Fret Zone Presets & Box Pitch Helpers (3-7F / 5-9F / 7-12F Exercises)
  // =========================================================================
  const FRET_ZONES = [
    { id: 'auto', label: '標準（自動）', range: null },
    { id: '0_4',  label: '0〜4F 縛り',   range: [0, 4] },
    { id: '3_7',  label: '3〜7F 縛り',   range: [3, 7] },
    { id: '5_9',  label: '5〜9F 縛り',   range: [5, 9] },
    { id: '7_12', label: '7〜12F 縛り',  range: [7, 12] },
  ];

  function getZoneById(zoneId) {
    return FRET_ZONES.find(z => z.id === zoneId) || FRET_ZONES[0];
  }

  function getPlayableMidisForPc(pc, fretRange, allowedStrings = [0, 1, 2, 3]) {
    const [zMin, zMax] = fretRange || [0, MAX_FRET];
    const seen = new Set();
    for (const s of allowedStrings) {
      const open = OPEN_MIDIS[s];
      for (let f = zMin; f <= zMax; f++) {
        const m = open + f;
        if (((m % 12) + 12) % 12 === pc) seen.add(m);
      }
    }
    return [...seen].sort((a, b) => a - b);
  }

  function getZoneMidiBounds(fretRange, allowedStrings = [0, 1, 2, 3]) {
    const [zMin, zMax] = fretRange || [0, MAX_FRET];
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of allowedStrings) {
      lo = Math.min(lo, OPEN_MIDIS[s] + zMin);
      hi = Math.max(hi, OPEN_MIDIS[s] + zMax);
    }
    return [lo, hi];
  }

  function pickToneInBox(ch, toneKey, fretRange, allowedStrings, prevMidi = null, preferLowRoot = false) {
    const [i1, i3, i5, i7] = ch.def.seventh;
    let interval = i1;
    if (toneKey === '3') interval = i3;
    else if (toneKey === '5') interval = i5;
    else if (toneKey === '7') interval = i7;

    const targetPc = ((ch.pc + interval) % 12 + 12) % 12;
    const cands = getPlayableMidisForPc(targetPc, fretRange, allowedStrings);
    if (cands.length === 0) {
      const [lo, hi] = getZoneMidiBounds(fretRange, allowedStrings);
      return clampBassRange(rootMidiForPc(targetPc, lo, hi), lo, hi);
    }
    if (preferLowRoot && toneKey === 'R') {
      return cands[0];
    }
    if (prevMidi !== null) {
      let best = cands[0];
      let bestDist = Math.abs(best - prevMidi);
      for (let i = 1; i < cands.length; i++) {
        const d = Math.abs(cands[i] - prevMidi);
        if (d < bestDist) {
          bestDist = d;
          best = cands[i];
        }
      }
      return best;
    }
    return cands[Math.min(cands.length - 1, Math.floor(cands.length / 2))];
  }

  // Contour-Preserving Ordered Pitch-Cell Realizer:
  // Guarantees exact pitch order & melodic direction (e.g. 1<3<5 ascending, 5>3>1 descending)
  // across every chord change and inside any locked fret box!
  function cellTonesToOffsets(ch, cellTones) {
    const [i1, i3, i5, i7] = ch.def.seventh;
    const i2 = ch.def.scale[1] ?? 2;
    const p = ch.def.penta || [0, i3, i5, i5, i7];
    return cellTones.map(tok => {
      if (tok === 'R' || tok === 'p1') return i1;
      if (tok === '2') return i2;
      if (tok === '3') return i3;
      if (tok === '5') return i5;
      if (tok === '6') return 9;
      if (tok === '7') return i7;
      if (tok === 'b7') return 10;
      if (tok === '8') return 12;
      if (tok === 'p2') return p[1];
      if (tok === 'p3') return p[2];
      if (tok === 'p4') return p[3];
      if (tok === 'p5') return p[4];
      if (tok === '7L') return i7 - 12;
      if (tok === '6L') return -3;
      if (tok === '5L') return i5 - 12;
      if (tok === '3L') return i3 - 12;
      return i1;
    });
  }

  function isMidiPlayableInBox(midi, fretRange, allowedStrings) {
    const [zMin, zMax] = fretRange || [0, MAX_FRET];
    for (const s of allowedStrings) {
      const f = midi - OPEN_MIDIS[s];
      if (f >= zMin && f <= zMax) return true;
    }
    return false;
  }

  function realizeOrderedCell(ch, cellTones, fretRange, allowedStrings, anchorMidi = null, preferLow = false) {
    const offsets = cellTonesToOffsets(ch, cellTones);
    const [boxLo, boxHi] = getZoneMidiBounds(fretRange, allowedStrings);
    const validVoicings = [];

    for (let oct = 0; oct <= 5; oct++) {
      const base = oct * 12 + ch.pc;
      const notes = offsets.map(o => base + o);
      if (notes.every(m => isMidiPlayableInBox(m, fretRange, allowedStrings))) {
        const avg = notes.reduce((a, b) => a + b, 0) / notes.length;
        validVoicings.push({ notes, avg, first: notes[0] });
      }
    }

    if (validVoicings.length > 0) {
      if (preferLow) {
        validVoicings.sort((a, b) => a.avg - b.avg);
        return validVoicings[0].notes;
      }
      const target = anchorMidi !== null ? anchorMidi : (boxLo + boxHi) * 0.5;
      validVoicings.sort((a, b) => Math.abs(a.avg - target) - Math.abs(b.avg - target));
      return validVoicings[0].notes;
    }

    // Fallback: preserve exact contour while minimizing overshoot outside [boxLo, boxHi]
    let bestNotes = null;
    let bestPenalty = Infinity;
    for (let oct = 1; oct <= 4; oct++) {
      const base = oct * 12 + ch.pc;
      const notes = offsets.map(o => base + o);
      let pen = 0;
      for (const m of notes) {
        if (m < boxLo) pen += (boxLo - m) * 5;
        else if (m > boxHi) pen += (m - boxHi) * 5;
        if (m < 28 || m > 55) pen += 100;
      }
      if (anchorMidi !== null) {
        const avg = notes.reduce((a, b) => a + b, 0) / notes.length;
        pen += Math.abs(avg - anchorMidi) * 0.25;
      }
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestNotes = notes;
      }
    }
    return bestNotes.map(m => clampBassRange(m, Math.max(28, boxLo), Math.min(55, boxHi)));
  }

  // Map a contour-preserving voiced cell onto a 4-beat rhythm, ALWAYS keeping exact pitch order!
  function applyCellToRhythm(voicedCell, rhythmBeats, fillStyle = 'arch') {
    const noteCount = rhythmBeats.filter(v => v > 0).length;
    const len = voicedCell.length;
    const seq = [];

    if (noteCount <= len) {
      for (let i = 0; i < noteCount; i++) seq.push(voicedCell[i]);
    } else if (len === 2) {
      if (noteCount === 3) {
        if (fillStyle === 'aabb') seq.push(voicedCell[0], voicedCell[0], voicedCell[1]);
        else seq.push(voicedCell[0], voicedCell[1], voicedCell[1]);
      } else if (noteCount === 4) {
        if (fillStyle === 'aaab') seq.push(voicedCell[0], voicedCell[0], voicedCell[0], voicedCell[1]);
        else if (fillStyle === 'aabb') seq.push(voicedCell[0], voicedCell[0], voicedCell[1], voicedCell[1]);
        else if (fillStyle === 'abbb') seq.push(voicedCell[0], voicedCell[1], voicedCell[1], voicedCell[1]);
        else seq.push(voicedCell[0], voicedCell[1], voicedCell[0], voicedCell[1]);
      } else {
        for (let i = 0; i < noteCount; i++) seq.push(voicedCell[i % 2]);
      }
    } else {
      for (let i = 0; i < len; i++) seq.push(voicedCell[i]);
      for (let i = len; i < noteCount; i++) {
        seq.push(fillStyle === 'land' ? voicedCell[len - 1] : voicedCell[Math.max(0, len - 2)]);
      }
    }

    const out = [];
    let cursor = 0;
    let ni = 0;
    for (const raw of rhythmBeats) {
      const dur = Math.abs(raw);
      if (raw < 0) {
        out.push({ offset: cursor, duration: dur, isRest: true, midi: null });
      } else {
        out.push({ offset: cursor, duration: dur, isRest: false, midi: seq[ni++] });
      }
      cursor += dur;
    }
    return out;
  }

  // =========================================================================
  // Optimal Ergonomic Fingering Solver (Dynamic Programming)
  // =========================================================================
  function getPositions(midi) {
    const res = [];
    for (let s = 0; s < OPEN_MIDIS.length; s++) {
      const fret = midi - OPEN_MIDIS[s];
      if (fret >= 0 && fret <= MAX_FRET) {
        res.push({ stringIdx: s, stringNum: s + 1, fret });
      }
    }
    return res;
  }

  function computeOptimalFingering(events, fretRange, options = {}) {
    const [zMin, zMax] = fretRange || [0, 5];
    const allowedStrings = options.allowedStrings || null;
    const preferStrings = options.preferStrings || null;
    const strictFretRange = Boolean(options.strictFretRange);
    const outOfRangeWeight = strictFretRange ? 18.0 : 3.5;

    const noteIndices = [];
    const candLists = [];

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest) continue;
      let all = getPositions(ev.midi);
      if (allowedStrings) {
        const filtered = all.filter(p => allowedStrings.includes(p.stringIdx));
        if (filtered.length > 0) all = filtered;
      }
      const cands = all.length > 0 ? all : [{ stringIdx: 3, stringNum: 4, fret: 0 }];
      noteIndices.push(i);
      candLists.push(cands);
    }
    if (noteIndices.length === 0) return;

    const N = noteIndices.length;
    const dp = Array.from({ length: N }, (_, i) => new Float64Array(candLists[i].length).fill(Infinity));
    const back = Array.from({ length: N }, (_, i) => new Int32Array(candLists[i].length).fill(-1));

    function posPenalty(p) {
      let cost = 0;
      if (p.fret < zMin) cost += (zMin - p.fret) * outOfRangeWeight;
      else if (p.fret > zMax) cost += (p.fret - zMax) * outOfRangeWeight;
      if (preferStrings && !preferStrings.includes(p.stringIdx)) {
        cost += 2.4;
      }
      cost += p.fret * 0.08;
      return cost;
    }

    for (let c = 0; c < candLists[0].length; c++) {
      dp[0][c] = posPenalty(candLists[0][c]);
    }

    for (let i = 1; i < N; i++) {
      const prevCands = candLists[i - 1];
      const curCands = candLists[i];
      for (let c = 0; c < curCands.length; c++) {
        const cur = curCands[c];
        const baseCost = posPenalty(cur);
        let best = Infinity;
        let bestPrev = 0;
        for (let p = 0; p < prevCands.length; p++) {
          const prev = prevCands[p];
          const fretDist = (cur.fret === 0 || prev.fret === 0)
            ? Math.abs(cur.fret - prev.fret) * 0.35
            : Math.abs(cur.fret - prev.fret) * 1.25;
          const strDist = Math.abs(cur.stringIdx - prev.stringIdx) * 0.85;
          const shiftPenalty = (cur.fret > 0 && prev.fret > 0 && Math.abs(cur.fret - prev.fret) > 4) ? 2.5 : 0;
          const total = dp[i - 1][p] + baseCost + fretDist + strDist + shiftPenalty;
          if (total < best) {
            best = total;
            bestPrev = p;
          }
        }
        dp[i][c] = best;
        back[i][c] = bestPrev;
      }
    }

    let bestLast = 0;
    for (let c = 1; c < candLists[N - 1].length; c++) {
      if (dp[N - 1][c] < dp[N - 1][bestLast]) bestLast = c;
    }

    const chosen = new Array(N);
    let idx = bestLast;
    for (let i = N - 1; i >= 0; i--) {
      chosen[i] = candLists[i][idx];
      idx = back[i][idx];
    }

    for (let i = 0; i < N; i++) {
      const ev = events[noteIndices[i]];
      const pos = chosen[i];
      ev.stringIdx = pos.stringIdx;
      ev.stringNum = pos.stringNum;
      ev.fret = pos.fret;
    }
  }

  // =========================================================================
  // Symmetrical 2/4/8-Bar Phrase Architecture (Hypermeter & Periodicity)
  // Balanced by Harmonic Rhythm:
  //   - Fast-changing chords -> lock rhythm/motif ([11111111] / [11111111'])
  //   - Static / slow chords -> vary rhythm/pattern ([12121212] / [12341234])
  // =========================================================================
  const PHRASE_FORMS_MOVING_8 = [
    { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
    { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
    { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
    { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
    { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
    { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
    { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
    { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
    { label: '12121212',  slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: false },
    { label: '11221122',  slots: [0, 0, 1, 1, 0, 0, 1, 1], endPrime: false },
  ];

  const PHRASE_FORMS_MEDIUM_8 = [
    { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
    { label: '12121212',  slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: false },
    { label: "12121212'", slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: true  },
    { label: '11221122',  slots: [0, 0, 1, 1, 0, 0, 1, 1], endPrime: false },
    { label: '11112222',  slots: [0, 0, 0, 0, 1, 1, 1, 1], endPrime: false },
  ];

  const PHRASE_FORMS_STATIC_8 = [
    { label: '12121212',  slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: false },
    { label: "12121212'", slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: true  },
    { label: '11221122',  slots: [0, 0, 1, 1, 0, 0, 1, 1], endPrime: false },
    { label: '12341234',  slots: [0, 1, 2, 3, 0, 1, 2, 3], endPrime: false },
    { label: "12341234'", slots: [0, 1, 2, 3, 0, 1, 2, 3], endPrime: true  },
    { label: '12311231',  slots: [0, 1, 2, 0, 0, 1, 2, 0], endPrime: false },
    { label: "12341122'", slots: [0, 1, 2, 3, 0, 0, 1, 1], endPrime: true  },
  ];

  // =========================================================================
  // Pitch-Order-First Jazz Motif Solo Library (Contour-Locked 2 & 3-Note Cells)
  // =========================================================================
  const JAZZ_CELLS_2 = [
    { label: '3→7', tones: ['3', '7'] },
    { label: '7→3', tones: ['7', '3'] },
    { label: '1→3', tones: ['R', '3'] },
    { label: '5→3', tones: ['5', '3'] },
    { label: '3→5', tones: ['3', '5'] },
    { label: '1→5', tones: ['R', '5'] },
  ];

  const JAZZ_RHYTHMS_2 = [
    { name: 'チャーストン',     beats: [1.5, 0.5, -2] },
    { name: '2ビート',         beats: [2, 2] },
    { name: '後打ちスペース',   beats: [-1, 1, 1, -1] },
    { name: '2拍目抜き',       beats: [1, -1, 2] },
    { name: 'スペース着地',     beats: [2, -1, 1] },
    { name: '8分ショート',      beats: [-1, 0.5, 0.5, -2] },
  ];

  const JAZZ_CELLS_3 = [
    { label: '1→3→5', tones: ['R', '3', '5'] },
    { label: '3→5→7', tones: ['3', '5', '7'] },
    { label: '7→5→3', tones: ['7', '5', '3'] },
    { label: '5→3→1', tones: ['5', '3', 'R'] },
    { label: '1→5→3', tones: ['R', '5', '3'] },
    { label: '3→1→5', tones: ['3', 'R', '5'] },
    { label: '7↓→1→3', tones: ['7L', 'R', '3'] },
  ];

  const JAZZ_RHYTHMS_3 = [
    { name: 'スペース3音',     beats: [1, 1, 1, -1] },
    { name: 'チャーストン着地', beats: [1.5, 0.5, 1, -1] },
    { name: '後打ち3音',       beats: [-1, 1, 1, 1] },
    { name: '8分フレーズ',     beats: [1, 0.5, 0.5, -2] },
    { name: 'シンコペ2分着地',  beats: [1.5, 0.5, 2] },
    { name: '後ノリ3音',       beats: [1, -1, 1, 1] },
    { name: '2分解決3音',      beats: [1, 1, 2] },
  ];

  // =========================================================================
  // Chord-Progression Walking Bass & Motif Solo Generator (Lv.1 .. Lv.8)
  // Structured strictly by Harmonic-Rhythm Balanced 8-Bar Forms
  // =========================================================================
  const THEORY_LEVELS = [
    { id: 1, label: 'Lv.1 ルート弾き',           desc: '8小節統一フォームでルート音を安定供給する初歩' },
    { id: 2, label: 'Lv.2 ルート＋5度',          desc: '8小節統一フォームでルートと5度を往復する2ビート' },
    { id: 3, label: 'Lv.3 トライアド (1-3-5)',   desc: '8小節統一フォームでトライアド音型を反復展開' },
    { id: 4, label: 'Lv.4 7thコードトーン',      desc: '8小節統一フォームで1-3-5-7コードトーンを構築' },
    { id: 5, label: 'Lv.5 経過音ウォーキング',   desc: '8小節統一フォーム＋半音アプローチの実践ウォーキング' },
    { id: 6, label: 'Lv.6 ペンタ・8分装飾',      desc: '8小節統一フォーム＋ペンタ・8分装飾ウォーキング' },
    { id: 7, label: 'Lv.7 モチーフソロ（2音）',  desc: '音順固定×8小節統一フォームの2音ジャズ・モチーフ展開' },
    { id: 8, label: 'Lv.8 モチーフソロ（3音）',  desc: '音順固定×8小節統一フォームの3音ジャズ・モチーフ展開' },
  ];

  function generateProgressionEvents(chords, level, options = {}) {
    const events = [];
    const totalBars = chords.length;
    const parsed = chords.map(parseChord);
    const fretRange = options.fretRange || [0, 6];
    const allowedStrings = options.allowedStrings || [0, 1, 2, 3];
    const strictBox = Boolean(options.strictFretRange);
    const [boxLo, boxHi] = strictBox ? getZoneMidiBounds(fretRange, allowedStrings) : [28, 50];

    // Measure harmonic density: chords changing almost every bar -> lock motif ([11111111] / [11111111'])
    let changeCount = 0;
    for (let m = 1; m < totalBars; m++) {
      if (chords[m] !== chords[m - 1]) changeCount++;
    }
    const chordChangeRate = totalBars > 1 ? changeCount / (totalBars - 1) : 0;
    const formPool = chordChangeRate >= 0.65
      ? PHRASE_FORMS_MOVING_8
      : (chordChangeRate >= 0.45 ? PHRASE_FORMS_MEDIUM_8 : PHRASE_FORMS_STATIC_8);
    const form = pickOne(formPool);

    const getSlotInfo = (m) => {
      const barIn8 = m % 8;
      const isLastOf8 = (barIn8 === 7) || (m === totalBars - 1);
      const isPrime = form.endPrime && isLastOf8;
      return { slot: form.slots[barIn8], barIn8, isPrime };
    };

    // Lv.7 (2-note) & Lv.8 (3-note): Pitch-Order-First + Harmonic-Balanced 8-Bar Form
    if (level === 7 || level === 8) {
      const cells = level === 7 ? JAZZ_CELLS_2 : JAZZ_CELLS_3;
      const rhythms = level === 7 ? JAZZ_RHYTHMS_2 : JAZZ_RHYTHMS_3;
      const cellA = pickOne(cells);
      const cellAInv = cellA.tones.slice().reverse();
      const shuffledR = shuffleCopy(rhythms);
      // 4 distinct bar patterns sharing Priority #1 Pitch-Order Unity
      const barPats = [
        { tones: cellA.tones, beats: shuffledR[0].beats },
        { tones: cellA.tones, beats: shuffledR[1 % shuffledR.length].beats },
        { tones: cellA.tones, beats: shuffledR[2 % shuffledR.length].beats },
        { tones: cellAInv,    beats: shuffledR[0].beats },
      ];
      const primeRhythm = level === 7 ? [2, 2] : [1, 1, 2];
      let anchorMidi = Math.round((boxLo + boxHi) * 0.5);

      for (let m = 0; m < totalBars; m++) {
        const cur = parsed[m];
        const beatStart = m * 4;
        const { slot, isPrime } = getSlotInfo(m);
        const pat = barPats[slot];
        let barTones = pat.tones;
        let barBeats = pat.beats;
        if (isPrime) {
          barTones = barTones.slice().reverse();
          barBeats = primeRhythm;
        }

        const voiced = realizeOrderedCell(cur, barTones, fretRange, allowedStrings, anchorMidi, false);
        const barEvents = applyCellToRhythm(voiced, barBeats, 'arch');
        for (const be of barEvents) {
          events.push({
            startBeat: beatStart + be.offset,
            duration: be.duration,
            isRest: be.isRest,
            midi: be.midi,
          });
        }
        anchorMidi = voiced.reduce((a, b) => a + b, 0) / voiced.length;
      }

      return {
        events,
        motifLabel: `音順[${cellA.label}]固定 ・ ${shuffledR[0].name} ・ 構造[${form.label}]`,
      };
    }

    // Helper: pick natural chromatic approach note + exact targetRoot octave leading into nextRoot
    // Returns { approach, targetRoot, dir } so double-approaches NEVER jump past targetRoot!
    const resolveApproach = (fromMidi, nextRoot, preferDown = false) => {
      const nextPc = ((nextRoot % 12) + 12) % 12;
      let best = null;
      let bestScore = Infinity;
      for (let oct = 1; oct <= 5; oct++) {
        const nr = oct * 12 + nextPc;
        for (const step of [-1, 1]) {
          const cand = nr + step;
          if (cand < boxLo || cand > boxHi) continue;
          const dist = Math.abs(cand - fromMidi);
          const jumpUpPenalty = (preferDown && cand > fromMidi) ? 16 : 0;
          const samePenalty = (cand === fromMidi) ? 10 : 0;
          const score = dist + jumpUpPenalty + samePenalty;
          if (score < bestScore) {
            bestScore = score;
            // dir = -1 means approaching from below (cand = nr - 1, pre = nr - 2)
            // dir = +1 means approaching from above (cand = nr + 1, pre = nr + 2)
            best = { approach: cand, targetRoot: nr, dir: step };
          }
        }
      }
      if (best) return best;
      const step = (fromMidi < nextRoot) ? -1 : 1;
      const clamped = clampBassRange(nextRoot + step, boxLo, boxHi);
      return { approach: clamped, targetRoot: nextRoot, dir: step };
    };

    // Helper for Lv.6: prefer a CONSONANT chord/scale tone of cur that resolves smoothly (by 1-2 semitones)
    // into nextRoot's pitch class; falls back cleanly to a single chromatic half-step!
    const pickWalkingResolution = (curChord, fromMidi, nextRoot, preferDown = false) => {
      const nextPc = ((nextRoot % 12) + 12) % 12;
      const curChordPcs = new Set(curChord.def.seventh.map(iv => (curChord.pc + iv) % 12));
      const curScalePcs = new Set(curChord.def.scale.map(iv => (curChord.pc + iv) % 12));

      let best = null;
      let bestScore = Infinity;
      for (let oct = 1; oct <= 5; oct++) {
        const nr = oct * 12 + nextPc;
        for (const step of [-2, -1, 1, 2]) {
          const cand = nr + step;
          if (cand < boxLo || cand > boxHi) continue;
          if (strictBox && !isMidiPlayableInBox(cand, fretRange, allowedStrings)) continue;
          const pc = ((cand % 12) + 12) % 12;
          const isChord = curChordPcs.has(pc);
          const isScale = curScalePcs.has(pc);
          // For 2-semitone step, require it to be strictly in-scale; for 1-semitone leading step, reward in-chord/in-scale!
          if (Math.abs(step) === 2 && !isScale) continue;
          const harmonyBonus = isChord ? -7 : (isScale ? -4 : 1);
          const dist = Math.abs(cand - fromMidi);
          const jumpUpPenalty = (preferDown && cand > fromMidi) ? 16 : 0;
          const samePenalty = (cand === fromMidi) ? 12 : 0;
          const score = dist + harmonyBonus + jumpUpPenalty + samePenalty;
          if (score < bestScore) {
            bestScore = score;
            best = { note: cand, targetRoot: nr, step };
          }
        }
      }
      if (best) return best;
      const ra = resolveApproach(fromMidi, nextRoot, preferDown);
      return { note: ra.approach, targetRoot: ra.targetRoot, step: ra.dir };
    };

    // Pre-pick 4 cohesive, natural bass pattern templates [0, 1, 2, 3] for the selected level
    // Note: ZERO awkward "3 notes down -> leap UP on beat 4" contours!
    const lv1Pats = shuffleCopy([
      [4],
      [2, 2],
      [1.5, 0.5, 2],
      [2, -1, 1],
    ]);
    const lv2Pats = shuffleCopy([
      { tones: ['R', '5'],  beats: [2, 2] },
      { tones: ['R', '5L'], beats: [2, 2] },
      { tones: ['R', '5'],  beats: [1.5, 0.5, 2] },
      { tones: ['R', '5'],  beats: [2, -1, 1] },
    ]);
    const lv3Pats = shuffleCopy([
      { tones: ['R', '3', '5', '3'], beats: [1, 1, 1, 1] },
      { tones: ['R', '3', '5', '8'], beats: [1, 1, 1, 1] },
      { tones: ['R', '5', '3', '5'], beats: [1, 1, 1, 1] },
      { tones: ['R', '3', '5'],      beats: [1, 1, 1, -1] },
    ]);
    const lv4Pats = shuffleCopy([
      { tones: ['R', '3', '5', '7'],    beats: [1, 1, 1, 1] }, // 1→3→5→7 (classic ascent)
      { tones: ['R', '7L', '5L', '3L'], beats: [1, 1, 1, 1] }, // 1→7↓→5↓→3↓ (smooth continuous descent)
      { tones: ['R', '5', '7', '5'],    beats: [1, 1, 1, 1] }, // 1→5→7→5 (natural arch)
      { tones: ['R', '3', '7', '5'],    beats: [1, 1, 1, 1] }, // 1→3→7→5 (ascent + smooth step down)
    ]);
    const lv5Pats = shuffleCopy([
      ['R', '3', '5'],   // Pattern 1: ascending triad -> approach
      ['R', '2', '3'],   // Pattern 2: stepwise scale -> approach
      ['R', '5', '3'],   // Pattern 3: leap to 5th & step back -> approach
      ['8', '7', '5'],   // Pattern 4: smooth octave-down walk -> downward approach
    ]);
    const lv6Pats = shuffleCopy([
      { style: 'penta_beat2_8th' },   // R -> p2-p3 (8ths) -> p4 -> consonant resolution
      { style: 'penta_beat3_8th' },   // R -> 3 -> 5-p5 (8ths) -> consonant resolution
      { style: 'penta_beat4_8th' },   // R -> p2 -> p4 -> p5-resolve (8th pickup)
      { style: 'penta_dotted_walk' }, // R. -> p2 (8th) -> p4 -> consonant resolution
    ]);

    let anchorMidi = strictBox ? Math.round((boxLo + boxHi) * 0.45) : 36;

    for (let m = 0; m < totalBars; m++) {
      const cur = parsed[m];
      const next = parsed[(m + 1) % totalBars];
      const beatStart = m * 4;
      const { slot, isPrime } = getSlotInfo(m);

      const root = strictBox
        ? pickToneInBox(cur, 'R', fretRange, allowedStrings, anchorMidi, true)
        : rootMidiForPc(cur.pc, 28, 40);
      const nextRoot = strictBox
        ? pickToneInBox(next, 'R', fretRange, allowedStrings, root, true)
        : rootMidiForPc(next.pc, 28, 40);

      const addNote = (offset, dur, midi) => {
        events.push({
          startBeat: beatStart + offset,
          duration: dur,
          isRest: false,
          midi: clampBassRange(midi, boxLo, boxHi),
        });
      };
      const addRest = (offset, dur) => {
        events.push({
          startBeat: beatStart + offset,
          duration: dur,
          isRest: true,
          midi: null,
        });
      };

      if (level === 1) {
        // Strictly Root only (no chromatic notes); isPrime adds rhythmic turnaround on root
        const beats = isPrime ? [2, 1, 1] : lv1Pats[slot];
        let cursor = 0;
        for (let i = 0; i < beats.length; i++) {
          const raw = beats[i];
          const dur = Math.abs(raw);
          if (raw < 0) addRest(cursor, dur);
          else addNote(cursor, dur, root);
          cursor += dur;
        }
        anchorMidi = root;
      } else if (level === 2) {
        // Strictly Root & 5th only (no chromatic notes); isPrime adds rhythmic 1-5-1 cadence
        const pat = lv2Pats[slot];
        const voiced = realizeOrderedCell(cur, pat.tones, fretRange, allowedStrings, anchorMidi, !strictBox);
        if (isPrime) {
          addNote(0, 2, voiced[0]);
          addNote(2, 1, voiced[1]);
          addNote(3, 1, voiced[0]);
        } else {
          const barEvents = applyCellToRhythm(voiced, pat.beats, 'ab');
          for (const be of barEvents) {
            events.push({ startBeat: beatStart + be.offset, duration: be.duration, isRest: be.isRest, midi: be.midi });
          }
        }
        anchorMidi = voiced[0];
      } else if (level === 3) {
        // Strictly Triad (R-3-5-8) only (no chromatic notes); isPrime uses cadential triad contour
        const pat = lv3Pats[slot];
        if (isPrime) {
          const primeTones = pat.tones[1] === '5' ? ['R', '3', '5', '8'] : ['R', '5', '3', 'R'];
          const voiced = realizeOrderedCell(cur, primeTones, fretRange, allowedStrings, anchorMidi, !strictBox);
          for (let b = 0; b < 4; b++) addNote(b, 1, voiced[b]);
          anchorMidi = voiced[0];
        } else {
          const voiced = realizeOrderedCell(cur, pat.tones, fretRange, allowedStrings, anchorMidi, !strictBox);
          const barEvents = applyCellToRhythm(voiced, pat.beats, 'arch');
          for (const be of barEvents) {
            events.push({ startBeat: beatStart + be.offset, duration: be.duration, isRest: be.isRest, midi: be.midi });
          }
          anchorMidi = voiced[0];
        }
      } else if (level === 4) {
        // Strictly 7th chord tones (R-3-5-7) only; smooth continuous ascent/descent (zero awkward leap-up)
        const pat = lv4Pats[slot];
        const barTones = isPrime
          ? (pat.tones[1] === '7L' ? ['R', '3', '5', '7'] : ['R', '7L', '5L', '3L'])
          : pat.tones;
        let voiced = realizeOrderedCell(cur, barTones, fretRange, allowedStrings, anchorMidi, !strictBox);
        if (voiced[0] > voiced[1] && voiced[1] > voiced[2] && voiced[3] > voiced[2]) {
          // Narrow fret-box boundary wrap (e.g. Cm7 in 0-4F): switch to unbroken descending 7→5→3→1 or 1→3→5→7
          const altDesc = realizeOrderedCell(cur, ['7', '5', '3', 'R'], fretRange, allowedStrings, anchorMidi, !strictBox);
          voiced = (altDesc[0] > altDesc[1] && altDesc[1] > altDesc[2] && altDesc[3] < altDesc[2])
            ? altDesc
            : realizeOrderedCell(cur, ['R', '3', '5', '7'], fretRange, allowedStrings, anchorMidi, !strictBox);
        }
        for (let b = 0; b < 4; b++) addNote(b, 1, voiced[b]);
        anchorMidi = voiced[0];
      } else if (level === 5) {
        const tones3 = lv5Pats[slot];
        const voiced = realizeOrderedCell(cur, tones3, fretRange, allowedStrings, anchorMidi, !strictBox);
        const isDescending3 = voiced[0] > voiced[1] && voiced[1] > voiced[2];
        const ra = resolveApproach(voiced[2], nextRoot, isDescending3);
        addNote(0, 1, voiced[0]);
        addNote(1, 1, voiced[1]);
        addNote(2, 1, voiced[2]);
        if (isPrime) {
          // End of 8-bar phrase: strictly monotonic 2-step approach into targetRoot (e.g. nr-2 -> nr-1 -> nr)
          const pre = ra.approach + ra.dir;
          if (pre >= boxLo && pre <= boxHi && (!strictBox || isMidiPlayableInBox(pre, fretRange, allowedStrings))) {
            addNote(3, 0.5, pre);
            addNote(3.5, 0.5, ra.approach);
          } else {
            addNote(3, 1, ra.approach);
          }
        } else {
          addNote(3, 1, ra.approach);
        }
        anchorMidi = voiced[0];
      } else {
        // Lv.6: Consonant Pentatonic Walking + Swinging 8th-Note Embellishments
        // Every bar uses true chord-pentatonic tones + smooth in-chord/in-scale resolution into nextRoot!
        const pat = lv6Pats[slot];
        const style = isPrime ? 'penta_beat4_8th' : pat.style;
        const pVoiced = realizeOrderedCell(cur, ['p1', 'p2', 'p3', 'p4', 'p5'], fretRange, allowedStrings, anchorMidi, !strictBox);
        const [p1, p2, p3, p4, p5] = pVoiced;

        if (style === 'penta_beat2_8th') {
          const res = pickWalkingResolution(cur, p4, nextRoot, false);
          addNote(0, 1, p1);
          addNote(1, 0.5, p2);
          addNote(1.5, 0.5, p3);
          addNote(2, 1, p4);
          addNote(3, 1, res.note);
        } else if (style === 'penta_beat3_8th') {
          const v3 = realizeOrderedCell(cur, ['R', '3', 'p4', 'p5'], fretRange, allowedStrings, anchorMidi, !strictBox);
          const res = pickWalkingResolution(cur, v3[3], nextRoot, false);
          addNote(0, 1, v3[0]);
          addNote(1, 1, v3[1]);
          addNote(2, 0.5, v3[2]);
          addNote(2.5, 0.5, v3[3]);
          addNote(3, 1, res.note);
        } else if (style === 'penta_beat4_8th') {
          const v4 = realizeOrderedCell(cur, ['R', '3', 'p4', 'p5'], fretRange, allowedStrings, anchorMidi, !strictBox);
          const res = pickWalkingResolution(cur, v4[3], nextRoot, false);
          addNote(0, 1, v4[0]);
          addNote(1, 1, v4[1]);
          addNote(2, 1, v4[2]);
          // Beat 4: consonant pentatonic p5 -> smooth step resolution into nextRoot
          const beat4a = (v4[3] !== res.note) ? v4[3] : v4[2];
          addNote(3, 0.5, beat4a);
          addNote(3.5, 0.5, res.note);
        } else {
          // penta_dotted_walk: R. -> p2 -> p4 -> consonant resolution
          const res = pickWalkingResolution(cur, p4, nextRoot, false);
          addNote(0, 1.5, p1);
          addNote(1.5, 0.5, p2);
          addNote(2, 1, p4);
          addNote(3, 1, res.note);
        }
        anchorMidi = p1;
      }
    }

    const lvInfo = THEORY_LEVELS.find(l => l.id === level) || THEORY_LEVELS[0];
    return {
      events,
      motifLabel: `${lvInfo.label} ・ 構造[${form.label}]`,
    };
  }

  // =========================================================================
  // Authentic Public-Domain Score Builders (Classical & Method Etudes)
  // =========================================================================
  function buildFixedEvents(bars) {
    // bars: array of measures, each measure is array of [midiOrNull, duration, opts?]
    // opts.tie = true ties this note seamlessly from the immediately preceding note of the same pitch
    const events = [];
    for (let m = 0; m < bars.length; m++) {
      let beat = m * 4;
      for (const entry of bars[m]) {
        const midi = entry[0];
        const dur = entry[1];
        const opts = entry[2] || null;
        if (midi === null) {
          events.push({ startBeat: beat, duration: dur, isRest: true, midi: null, tieFromPrev: false, isTriplet: false });
        } else {
          const tieFromPrev = Boolean(opts && opts.tie);
          const isTriplet = Boolean(opts && opts.triplet);
          events.push({ startBeat: beat, duration: dur, isRest: false, midi, tieFromPrev, isTriplet });
        }
        beat += dur;
      }
    }
    // Precompute sustainBeats on each attack note by summing any immediately following tied notes
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest || ev.tieFromPrev) continue;
      let totalSustain = ev.duration;
      let j = i + 1;
      while (j < events.length && !events[j].isRest && events[j].tieFromPrev && events[j].midi === ev.midi) {
        totalSustain += events[j].duration;
        j++;
      }
      ev.sustainBeats = totalSustain;
    }
    return events;
  }

  // J.S. Bach — Cello Suite No.1 Prelude (BWV 1007), iconic opening 8 bars verbatim (G Major, 0-5F)
  const BACH_PRELUDE_BARS = [
    [[31, 0.5], [38, 0.5], [47, 0.5], [45, 0.5], [47, 0.5], [38, 0.5], [47, 0.5], [38, 0.5]], // G
    [[31, 0.5], [38, 0.5], [47, 0.5], [45, 0.5], [47, 0.5], [38, 0.5], [47, 0.5], [38, 0.5]], // G
    [[31, 0.5], [40, 0.5], [48, 0.5], [47, 0.5], [48, 0.5], [40, 0.5], [48, 0.5], [40, 0.5]], // C/G
    [[31, 0.5], [40, 0.5], [48, 0.5], [47, 0.5], [48, 0.5], [40, 0.5], [48, 0.5], [40, 0.5]], // C/G
    [[31, 0.5], [42, 0.5], [48, 0.5], [47, 0.5], [48, 0.5], [42, 0.5], [48, 0.5], [42, 0.5]], // D7/G
    [[31, 0.5], [42, 0.5], [48, 0.5], [47, 0.5], [48, 0.5], [42, 0.5], [48, 0.5], [42, 0.5]], // D7/G
    [[31, 0.5], [43, 0.5], [47, 0.5], [45, 0.5], [47, 0.5], [43, 0.5], [47, 0.5], [43, 0.5]], // G
    [[31, 0.5], [43, 0.5], [47, 0.5], [45, 0.5], [47, 0.5], [43, 0.5], [47, 0.5], [42, 0.5]], // G -> lead back
  ];
  const BACH_PRELUDE_CHORDS = ['G', 'G', 'C/G', 'C/G', 'D7/G', 'D7/G', 'G', 'G'];

  // J.S. Bach — Air on the G String (BWV 1068, Authentic 12-Bar Part 1 = 6 Original Bars × 2!)
  // Transposed to G Major (D2=38 .. E3=52 -> 0F-9F), with barline ties, full 2-bar phrasing & Bar 11 triplet cadence
  const BACH_AIR_BARS = [
    [[47, 4]],                                                                                                                                    // Bar 1  (G):       B2~~~~ (4 beats, tied to Bar 2!)
    [[47, 1, { tie: true }], [52, 0.5], [48, 0.5], [45, 0.5], [43, 0.5], [42, 0.5], [43, 0.5]],                                                   // Bar 2  (Em→A7):   (B2) E3 C3 A2 G2 F#2 G2
    [[42, 3], [40, 1]],                                                                                                                           // Bar 3  (D→A7):    F#2~~~ (3 beats) E2
    [[38, 4]],                                                                                                                                    // Bar 4  (D):       D2~~~~ (full 2nd bar sustain before leap!)
    [[50, 4]],                                                                                                                                    // Bar 5  (D7/F#):   D3~~~~ (4 beats, tied to Bar 6!)
    [[50, 0.5, { tie: true }], [47, 0.5], [41, 0.5], [40, 0.5], [45, 0.5], [44, 0.5], [50, 0.5], [48, 0.5]],                                      // Bar 6  (B7):      (D3) B2 F2 E2 A2 G#2 D3 C3
    [[48, 4]],                                                                                                                                    // Bar 7  (Em):      C3~~~~ (4 beats, tied to Bar 8!)
    [[48, 0.5, { tie: true }], [45, 0.5], [40, 0.5], [38, 0.5], [43, 0.5], [42, 0.5], [48, 0.5], [47, 0.5]],                                      // Bar 8  (A7):      (C3) A2 E2 D2 G2 F#2 C3 B2
    [[47, 3], [49, 0.5], [50, 0.5]],                                                                                                              // Bar 9  (G→E7):    B2~~~ (3 beats) C#3 D3
    [[43, 1], [43, 0.5], [45, 0.5], [47, 1], [45, 0.5], [43, 0.5]],                                                                               // Bar 10 (A7):      G2 G2 A2 B2 A2 G2
    [[42, 0.5], [40, 0.5], [40, 1 / 3, { triplet: true }], [42, 1 / 3, { triplet: true }], [43, 1 / 3, { triplet: true }], [42, 1], [40, 1]],     // Bar 11 (D/A→A7):  F#2 E2 [E2 F#2 G2 3連符] F#2 E2
    [[38, 4]],                                                                                                                                    // Bar 12 (D):       D2~~~~ (full 4-beat Part 1 whole-note ending!)
  ];
  const BACH_AIR_CHORDS = [
    'G', 'Em → A7', 'D → A7', 'D',
    'D7/F♯', 'B7', 'Em', 'A7',
    'G → E7', 'A7', 'D/A → A7', 'D',
  ];

  // Johann Pachelbel — Canon in D (Complete 25-Bar Bass Solo Arrangement!)
  // Section 1 (Bars 1-8):  Iconic Singing Opening Theme (F# - E - D - C# - B - A - B - C#)
  // Section 2 (Bars 9-16): Iconic Cascading 16th-Note Violin I Melody (readable 8th-note notation)
  // Section 3 (Bars 17-24): Iconic Soaring High-Register Sequence Climax
  // Bar 25:                 Grand Sustained Tonic Resolution (D)
  const CANON_BARS = [
    // --- Section 1: Iconic Singing Theme (Bars 1-8) ---
    [[42, 4]],                                                                                // Bar 1 (D):   F#2~~~~
    [[40, 4]],                                                                                // Bar 2 (A):   E2~~~~
    [[38, 4]],                                                                                // Bar 3 (Bm):  D2~~~~
    [[37, 4]],                                                                                // Bar 4 (F#m): C#2~~~~
    [[35, 4]],                                                                                // Bar 5 (G):   B1~~~~
    [[33, 4]],                                                                                // Bar 6 (D):   A1~~~~
    [[35, 4]],                                                                                // Bar 7 (G):   B1~~~~
    [[37, 4]],                                                                                // Bar 8 (A):   C#2~~~~ (whole note)

    // --- Section 2: Iconic Cascading 16th-Note Melody (Bars 9-16, 8th-note notation) ---
    [[45, 1], [42, 0.5], [43, 0.5], [45, 1], [42, 0.5], [43, 0.5]],                           // Bar 9  (D):   A2 - F#2 G2 - A2 - F#2 G2
    [[45, 0.5], [33, 0.5], [35, 0.5], [37, 0.5], [38, 0.5], [40, 0.5], [42, 0.5], [43, 0.5]], // Bar 10 (A):   A2 A1 B1 C#2 D2 E2 F#2 G2
    [[42, 1], [38, 0.5], [40, 0.5], [42, 1], [30, 0.5], [31, 0.5]],                           // Bar 11 (Bm):  F#2 - D2 E2 - F#2 - F#1 G1
    [[33, 0.5], [35, 0.5], [33, 0.5], [31, 0.5], [33, 0.5], [30, 0.5], [31, 0.5], [33, 0.5]], // Bar 12 (F#m): A1 B1 A1 G1 A1 F#1 G1 A1
    [[31, 1], [35, 0.5], [33, 0.5], [31, 1], [30, 0.5], [28, 0.5]],                           // Bar 13 (G):   G1 - B1 A1 - G1 - F#1 E1 (down 1 oct)
    [[30, 0.5], [28, 0.5], [28, 0.5], [28, 0.5], [30, 0.5], [31, 0.5], [33, 0.5], [35, 0.5]], // Bar 14 (D):   F#1 E1 E1 E1 F#1 G1 A1 B1 (D->E1 playable!)
    [[31, 1], [35, 0.5], [33, 0.5], [35, 1], [37, 0.5], [38, 0.5]],                           // Bar 15 (G):   G1 - B1 A1 - B1 - C#2 D2
    [[33, 0.5], [35, 0.5], [37, 0.5], [38, 0.5], [40, 0.5], [38, 0.5], [37, 0.5], [40, 0.5]], // Bar 16 (A):   A1 B1 C#2 D2 E2 D2 C#2 E2

    // --- Section 3: Iconic Sequence Climax (Bars 17-24, down 1 octave for comfortable 0-5F playability) ---
    [[42, 1], [38, 0.5], [40, 0.5], [42, 1], [38, 0.5], [40, 0.5]],                           // Bar 17 (D):   F#2 - D2 E2 - F#2 - D2 E2
    [[40, 1], [37, 0.5], [38, 0.5], [40, 1], [37, 0.5], [38, 0.5]],                           // Bar 18 (A):   E2 - C#2 D2 - E2 - C#2 D2
    [[38, 1], [35, 0.5], [37, 0.5], [38, 1], [35, 0.5], [37, 0.5]],                           // Bar 19 (Bm):  D2 - B1 C#2 - D2 - B1 C#2
    [[37, 1], [33, 0.5], [35, 0.5], [37, 1], [33, 0.5], [35, 0.5]],                           // Bar 20 (F#m): C#2 - A1 B1 - C#2 - A1 B1
    [[35, 1], [31, 0.5], [33, 0.5], [35, 1], [31, 0.5], [33, 0.5]],                           // Bar 21 (G):   B1 - G1 A1 - B1 - G1 A1
    [[33, 1], [30, 0.5], [31, 0.5], [33, 1], [30, 0.5], [31, 0.5]],                           // Bar 22 (D):   A1 - F#1 G1 - A1 - F#1 G1
    [[35, 1], [31, 0.5], [33, 0.5], [35, 1], [37, 0.5], [38, 0.5]],                           // Bar 23 (G):   B1 - G1 A1 - B1 - C#2 D2
    [[33, 0.5], [35, 0.5], [37, 0.5], [38, 0.5], [35, 0.5], [37, 0.5], [38, 0.5], [40, 0.5]], // Bar 24 (A):   A1 B1 C#2 D2 B1 C#2 D2 E2

    // --- Finale: Grand Tonic Resolution (Bar 25) ---
    [[38, 4]],                                                                                // Bar 25 (D):   D2~~~~ (full 4-beat tonic resolution!)
  ];
  const CANON_CHORDS = [
    'D', 'A', 'Bm', 'F♯m', 'G', 'D', 'G', 'A',
    'D', 'A', 'Bm', 'F♯m', 'G', 'D', 'G', 'A',
    'D', 'A', 'Bm', 'F♯m', 'G', 'D', 'G', 'A',
    'D',
  ];

  // Beethoven — Ode to Joy (Symphony No.9 Complete 16-Bar Solo Melody in C Major, 0-3F!)
  const ODE_TO_JOY_BARS = [
    [[40, 1], [40, 1], [41, 1], [43, 1]],                     // E E F G
    [[43, 1], [41, 1], [40, 1], [38, 1]],                     // G F E D
    [[36, 1], [36, 1], [38, 1], [40, 1]],                     // C C D E
    [[40, 1.5], [38, 0.5], [38, 2]],                          // E. D D-
    [[40, 1], [40, 1], [41, 1], [43, 1]],                     // E E F G
    [[43, 1], [41, 1], [40, 1], [38, 1]],                     // G F E D
    [[36, 1], [36, 1], [38, 1], [40, 1]],                     // C C D E
    [[38, 1.5], [36, 0.5], [36, 2]],                          // D. C C-
    [[38, 1], [38, 1], [40, 1], [36, 1]],                     // D D E C
    [[38, 1], [40, 0.5], [41, 0.5], [40, 1], [36, 1]],        // D E F E C
    [[38, 1], [40, 0.5], [41, 0.5], [40, 1], [38, 1]],        // D E F E D
    [[36, 1], [38, 1], [31, 1], [40, 1]],                     // C D G E (syncopation into Bar 13!)
    [[40, 2], [41, 1], [43, 1]],                              // E- F G
    [[43, 1], [41, 1], [40, 1], [38, 1]],                     // G F E D
    [[36, 1], [36, 1], [38, 1], [40, 1]],                     // C C D E
    [[38, 1.5], [36, 0.5], [36, 2]],                          // D. C C-
  ];
  const ODE_TO_JOY_CHORDS = [
    'C', 'G7', 'C', 'G7',
    'C', 'G7', 'C → G7', 'C',
    'G7 → C', 'G7 → C', 'G7', 'C → G7',
    'C', 'G7', 'C → G7', 'C',
  ];

  // =========================================================================
  // Algorithmic Simandl-Style Method Etude Generator (Infinite Fresh Studies!)
  // =========================================================================
  const SIMANDL_KEYS = [
    { name: 'Cメジャー',  root: 36, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: 0,  preferFlat: false },
    { name: 'Gメジャー',  root: 31, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: 1,  preferFlat: false },
    { name: 'Fメジャー',  root: 29, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: -1, preferFlat: true  },
    { name: 'Dメジャー',  root: 38, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: 2,  preferFlat: false },
    { name: 'B♭メジャー', root: 34, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: -2, preferFlat: true  },
    { name: 'Aメジャー',  root: 33, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: 3,  preferFlat: false },
    { name: 'E♭メジャー', root: 39, intervals: [0, 2, 4, 5, 7, 9, 11], keySig: -3, preferFlat: true  },
    { name: 'Aマイナー',  root: 33, intervals: [0, 2, 3, 5, 7, 8, 10], keySig: 0,  preferFlat: false },
    { name: 'Eマイナー',  root: 28, intervals: [0, 2, 3, 5, 7, 8, 10], keySig: 1,  preferFlat: false },
    { name: 'Dマイナー',  root: 38, intervals: [0, 2, 3, 5, 7, 8, 10], keySig: -1, preferFlat: true  },
    { name: 'Gマイナー',  root: 31, intervals: [0, 2, 3, 5, 7, 8, 10], keySig: -2, preferFlat: true  },
  ];

  function buildScaleDegrees(key, minMidi, maxMidi) {
    const notes = [];
    for (let oct = -1; oct <= 2; oct++) {
      for (const iv of key.intervals) {
        const m = key.root + oct * 12 + iv;
        if (m >= minMidi && m <= maxMidi) notes.push(m);
      }
    }
    return notes;
  }

  function generateSimandlEtude(item, mixRests, keyMode = 'random') {
    const isShift = item.simandlMode === 'shift';
    let key;
    if (keyMode === 'c_major') {
      key = SIMANDL_KEYS[0]; // Cメジャー (keySig = 0)
    } else {
      const keyPool = isShift
        ? SIMANDL_KEYS.filter(k => k.root <= 38)
        : SIMANDL_KEYS;
      key = keyPool[Math.floor(Math.random() * keyPool.length)];
    }
    const minMidi = 28;
    const maxMidi = isShift ? 52 : 48;
    const scale = buildScaleDegrees(key, minMidi, maxMidi);
    const rootIdx = Math.max(0, scale.indexOf(key.root));

    const bars = [];
    let motifLabel = '';

    const pickDegree = (idx) => scale[Math.max(0, Math.min(scale.length - 1, idx))];

    if (!isShift) {
      // Simandl 1st Position Study: Scale + Broken Interval Motif + Arpeggio + Cadence (8 bars)
      const motifs = [
        { skip: 2, label: '3度跳躍' },
        { skip: 3, label: '4度跳躍' },
        { skip: 4, label: '5度跳躍' },
      ];
      const motif = motifs[Math.floor(Math.random() * motifs.length)];
      motifLabel = `${key.name}・${motif.label}（0〜5F）`;

      const startIdx = Math.min(rootIdx, Math.max(0, scale.length - 8));
      const asc = Math.random() < 0.7;

      // Bars 1-2: Diatonic scale flow
      const dir = asc ? 1 : -1;
      const base1 = asc ? startIdx : Math.min(scale.length - 1, startIdx + 7);
      bars.push([
        [pickDegree(base1), 1],
        [pickDegree(base1 + dir * 1), 1],
        [pickDegree(base1 + dir * 2), 1],
        [pickDegree(base1 + dir * 3), 1],
      ]);
      bars.push([
        [pickDegree(base1 + dir * 4), 1],
        [pickDegree(base1 + dir * 5), 1],
        [pickDegree(base1 + dir * 6), 1],
        mixRests && Math.random() < 0.35 ? [null, 1] : [pickDegree(base1 + dir * 7), 1],
      ]);

      // Bars 3-4: Broken interval sequence (1-3-2-4-3-5-4-6 style)
      const s = motif.skip;
      const seqStart = Math.min(startIdx, Math.max(0, scale.length - s - 4));
      bars.push([
        [pickDegree(seqStart), 1],
        [pickDegree(seqStart + s), 1],
        [pickDegree(seqStart + 1), 1],
        [pickDegree(seqStart + 1 + s), 1],
      ]);
      bars.push([
        [pickDegree(seqStart + 2), 1],
        [pickDegree(seqStart + 2 + s), 1],
        [pickDegree(seqStart + 3), 1],
        mixRests && Math.random() < 0.35 ? [null, 1] : [pickDegree(seqStart + 3 + s), 1],
      ]);

      // Bars 5-6: Descending sequence & Triad arpeggio (I -> IV -> V)
      const peak = Math.min(scale.length - 1, startIdx + 7);
      bars.push([
        [pickDegree(peak), 1],
        [pickDegree(peak - s), 1],
        [pickDegree(peak - 1), 1],
        [pickDegree(peak - 1 - s), 1],
      ]);
      bars.push([
        [pickDegree(startIdx + 3), 1], // IV
        [pickDegree(startIdx + 5), 1],
        [pickDegree(startIdx + 4), 1], // V
        [pickDegree(startIdx + 6), 1],
      ]);

      // Bars 7-8: Classical stepwise cadence to tonic
      bars.push([
        [pickDegree(startIdx + 4), 1],
        [pickDegree(startIdx + 3), 1],
        [pickDegree(startIdx + 2), 1],
        [pickDegree(startIdx + 1), 1],
      ]);
      bars.push(mixRests ? [[pickDegree(startIdx), 2], [null, 2]] : [[pickDegree(startIdx), 4]]);
    } else {
      // Simandl Position-Shift Study: Low (0-4F) -> High (5-9F) -> Return (8 bars)
      const shiftStyle = Math.random() < 0.5 ? '音階クライム' : 'アルペジオ移動';
      motifLabel = `${key.name}・${shiftStyle}（0〜9F移動）`;

      const low = Math.max(0, Math.min(rootIdx, scale.length - 11));
      const high = Math.min(scale.length - 1, low + 10);

      if (shiftStyle === '音階クライム') {
        bars.push([[pickDegree(low), 1], [pickDegree(low + 1), 1], [pickDegree(low + 2), 1], [pickDegree(low + 3), 1]]);
        bars.push([[pickDegree(low + 4), 1], [pickDegree(low + 5), 1], [pickDegree(low + 6), 1], [pickDegree(low + 7), 1]]);
        bars.push([[pickDegree(low + 8), 1], [pickDegree(low + 9), 1], [pickDegree(high), 2]]);
        bars.push([[pickDegree(high), 1], [pickDegree(high - 1), 1], [pickDegree(high - 2), 1], mixRests ? [null, 1] : [pickDegree(high - 3), 1]]);
        bars.push([[pickDegree(high - 2), 1], [pickDegree(high - 4), 1], [pickDegree(high - 3), 1], [pickDegree(high - 5), 1]]);
        bars.push([[pickDegree(low + 5), 1], [pickDegree(low + 4), 1], [pickDegree(low + 3), 1], [pickDegree(low + 2), 1]]);
        bars.push([[pickDegree(low + 4), 1], [pickDegree(low + 2), 1], [pickDegree(low + 1), 1], [pickDegree(low + 4), 1]]);
        bars.push(mixRests ? [[pickDegree(low), 2], [null, 2]] : [[pickDegree(low), 4]]);
      } else {
        // Broken octave & triad climb across neck positions
        bars.push([[pickDegree(low), 1], [pickDegree(low + 2), 1], [pickDegree(low + 4), 1], [pickDegree(low + 7), 1]]);
        bars.push([[pickDegree(low + 4), 1], [pickDegree(low + 7), 1], [pickDegree(low + 9), 1], [pickDegree(high), 1]]);
        bars.push([[pickDegree(high), 2], [pickDegree(high - 1), 1], [pickDegree(high - 2), 1]]);
        bars.push([[pickDegree(high - 3), 1], [pickDegree(high - 1), 1], [pickDegree(high - 2), 1], mixRests ? [null, 1] : [pickDegree(high - 4), 1]]);
        bars.push([[pickDegree(low + 7), 1], [pickDegree(low + 5), 1], [pickDegree(low + 4), 1], [pickDegree(low + 2), 1]]);
        bars.push([[pickDegree(low + 3), 1], [pickDegree(low + 5), 1], [pickDegree(low + 7), 1], [pickDegree(low + 5), 1]]);
        bars.push([[pickDegree(low + 4), 1], [pickDegree(low + 2), 1], [pickDegree(low + 1), 1], [pickDegree(low - 1 >= 0 ? low - 1 : low + 1), 1]]);
        bars.push(mixRests ? [[pickDegree(low), 2], [null, 2]] : [[pickDegree(low), 4]]);
      }
    }

    return {
      events: buildFixedEvents(bars),
      subtitle: `シマンドル式・${motifLabel}`,
      keySig: key.keySig,
      preferFlat: key.preferFlat,
    };
  }

  // =========================================================================
  // 12-Key Musical Drill Generator (Harmony × Rhythm × Motif Balance Engine)
  // =========================================================================
  const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLAT_NAMES  = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

  const ALL_12_KEYS = [
    { pc: 0,  majorSig: 0,  minorSig: -3, majorFlat: false, minorFlat: true  }, // C  / Cm
    { pc: 1,  majorSig: -5, minorSig: 4,  majorFlat: true,  minorFlat: false }, // Db / C#m
    { pc: 2,  majorSig: 2,  minorSig: -1, majorFlat: false, minorFlat: true  }, // D  / Dm
    { pc: 3,  majorSig: -3, minorSig: -6, majorFlat: true,  minorFlat: true  }, // Eb / Ebm
    { pc: 4,  majorSig: 4,  minorSig: 1,  majorFlat: false, minorFlat: false }, // E  / Em
    { pc: 5,  majorSig: -1, minorSig: -4, majorFlat: true,  minorFlat: true  }, // F  / Fm
    { pc: 6,  majorSig: 6,  minorSig: 3,  majorFlat: false, minorFlat: false }, // F# / F#m
    { pc: 7,  majorSig: 1,  minorSig: -2, majorFlat: false, minorFlat: true  }, // G  / Gm
    { pc: 8,  majorSig: -4, minorSig: 5,  majorFlat: true,  minorFlat: false }, // Ab / G#m
    { pc: 9,  majorSig: 3,  minorSig: 0,  majorFlat: false, minorFlat: false }, // A  / Am
    { pc: 10, majorSig: -2, minorSig: -5, majorFlat: true,  minorFlat: true  }, // Bb / Bbm
    { pc: 11, majorSig: 5,  minorSig: 2,  majorFlat: false, minorFlat: false }, // B  / Bm
  ];

  function transposeChordSymbol(symbol, semitones, preferFlat = false) {
    if (!symbol || !semitones) return symbol;
    const names = preferFlat ? FLAT_NAMES : SHARP_NAMES;
    return symbol.replace(/([A-G][#b♯♭]?)/g, (tok) => {
      const norm = tok.replace('♯', '#').replace('♭', 'b');
      const pc = NOTE_PC[norm];
      if (pc === undefined) return tok;
      const nextPc = ((pc + semitones) % 12 + 12) % 12;
      return names[nextPc];
    });
  }

  function transposeBars(bars, semitones) {
    if (!semitones) return bars;
    return bars.map(measure =>
      measure.map(([midi, dur, opts]) =>
        opts ? [midi === null ? null : midi + semitones, dur, opts] : [midi === null ? null : midi + semitones, dur]
      )
    );
  }

  function resolveProgressionKey(item, keyMode = 'random') {
    const isCMajorMode = keyMode === 'c_major';
    if (item.randomMajorKey) {
      if (isCMajorMode) {
        return {
          chords: item.chords.slice(),
          keySig: 0,
          preferFlat: false,
          keyLabel: 'Cメジャー',
          transposedTag: 'Cメジャー',
        };
      }
      const k = pickOne(ALL_12_KEYS);
      const shift = k.pc;
      const preferFlat = k.majorFlat;
      const rootName = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[k.pc];
      const chords = shift
        ? item.chords.map(c => transposeChordSymbol(c, shift, preferFlat))
        : item.chords.slice();
      return {
        chords,
        keySig: k.majorSig,
        preferFlat,
        keyLabel: `${rootName}メジャー`,
        transposedTag: `${rootName}メジャー`,
      };
    }

    const shift = (isCMajorMode && item.cMajorShift) ? item.cMajorShift : 0;
    const chords = shift
      ? item.chords.map(c => transposeChordSymbol(c, shift, false))
      : item.chords.slice();
    return {
      chords,
      keySig: shift ? 0 : (item.keySig || 0),
      preferFlat: shift ? false : Boolean(item.preferFlat),
      keyLabel: shift ? 'Cメジャー移調' : '',
      transposedTag: shift ? 'Cメジャー移調' : '',
    };
  }

  const ROMAN_MAP = {
    'I':    { offset: 0,  qual: '' },
    'IIm':  { offset: 2,  qual: 'm' },
    'IIIm': { offset: 4,  qual: 'm' },
    'IV':   { offset: 5,  qual: '' },
    'V':    { offset: 7,  qual: '' },
    'V7':   { offset: 7,  qual: '7' },
    'Vm':   { offset: 7,  qual: 'm' },
    'VIm':  { offset: 9,  qual: 'm' },
    'Im':   { offset: 0,  qual: 'm' },
    'IVm':  { offset: 5,  qual: 'm' },
    '♭III': { offset: 3,  qual: '' },
    '♭VI':  { offset: 8,  qual: '' },
    '♭VII': { offset: 10, qual: '' },
  };

  const ROMAN_TEMPLATES = {
    major: {
      bar4: [
        ['I', 'V', 'VIm', 'IV'],
        ['I', 'VIm', 'IV', 'V'],
        ['IIm', 'V', 'I', 'VIm'],
        ['I', 'IV', 'V', 'I'],
        ['IV', 'V', 'IIIm', 'VIm'],
      ],
      bar2: [
        ['I', 'I', 'V', 'V'],
        ['I', 'I', 'IV', 'IV'],
        ['IIm', 'IIm', 'V', 'V'],
        ['I', 'I', 'VIm', 'VIm'],
      ],
      one: [
        ['I', 'I', 'I', 'I'],
        ['VIm', 'VIm', 'VIm', 'VIm'],
      ],
    },
    minor: {
      bar4: [
        ['Im', '♭VI', '♭III', '♭VII'],
        ['Im', 'IVm', '♭VII', '♭III'],
        ['Im', '♭VII', '♭VI', 'Vm'],
        ['Im', 'IVm', 'Vm', 'Im'],
      ],
      bar2: [
        ['Im', 'Im', 'IVm', 'IVm'],
        ['Im', 'Im', '♭VII', '♭VII'],
        ['Im', 'Im', '♭VI', '♭VI'],
      ],
      one: [
        ['Im', 'Im', 'Im', 'Im'],
      ],
    },
  };

  // Curated accompaniment rhythm pool spanning whole..8th notes + tasteful rests (always 4 beats)
  const MUSICAL_ACCOMP_RHYTHMS = [
    { name: '4分基本',          beats: [1, 1, 1, 1] },
    { name: '2ビート',          beats: [2, 2] },
    { name: '2分＋4分×2',       beats: [2, 1, 1] },
    { name: '4分×2＋2分',       beats: [1, 1, 2] },
    { name: 'シンコペ2ビート',   beats: [1.5, 0.5, 2] },
    { name: '付点4分＋8分＋4分', beats: [1.5, 0.5, 1, 1] },
    { name: '2拍目8分アクセント', beats: [1, 0.5, 0.5, 1, 1] },
    { name: '3拍目8分アクセント', beats: [1, 1, 0.5, 0.5, 1] },
    { name: '4拍目抜き',        beats: [1, 1, 1, -1] },
    { name: '2拍目抜き',        beats: [1, -1, 1, 1] },
    { name: 'スペース着地',     beats: [2, -1, 1] },
    { name: 'チャーストン',     beats: [1.5, 0.5, -2] },
    { name: '全音符',           beats: [4] },
  ];

  // Rhythms with >=3 sounding notes for 3/4-note pitch cells so full melodic contour always shines
  const MELODIC_ACCOMP_RHYTHMS = [
    { name: '4分基本',          beats: [1, 1, 1, 1] },
    { name: '4拍目抜き3音',     beats: [1, 1, 1, -1] },
    { name: '2拍目抜き3音',     beats: [1, -1, 1, 1] },
    { name: '2分着地3音',       beats: [1, 1, 2] },
    { name: '2分＋4分×2',       beats: [2, 1, 1] },
    { name: '付点＋8分＋4分',    beats: [1.5, 0.5, 1, 1] },
    { name: 'チャーストン着地',  beats: [1.5, 0.5, 1, -1] },
    { name: 'シンコペ2分着地',   beats: [1.5, 0.5, 2] },
    { name: '2拍目8分フレーズ',  beats: [1, 0.5, 0.5, 1, 1] },
    { name: '8分3音スペース',    beats: [1, 0.5, 0.5, -2] },
    { name: '後打ち3音',        beats: [-1, 1, 1, 1] },
  ];

  const VOCABULARIES = [
    {
      id: 'triad',
      label: 'トライアド',
      motifs: [
        { label: '1→3→5', seq: [0, 1, 2, 1] },
        { label: '1→5→3', seq: [0, 2, 1, 2] },
        { label: '5→3→1', seq: [2, 1, 0, 1] },
        { label: '1→3→5(着地)', seq: [0, 1, 2, 2] },
      ],
    },
    {
      id: 'seventh',
      label: '7th',
      motifs: [
        { label: '1→3→5→7', seq: [0, 1, 2, 3] },
        { label: '1→5→3→7', seq: [0, 2, 1, 3] },
        { label: '7→5→3→1', seq: [3, 2, 1, 0] },
        { label: '1→3→7→5', seq: [0, 1, 3, 2] },
      ],
    },
    {
      id: 'penta',
      label: 'ペンタ',
      motifs: [
        { label: '1→2→3→5', seq: [0, 1, 2, 3] },
        { label: '1→3→5→3', seq: [0, 2, 3, 2] },
        { label: '5→3→2→1', seq: [3, 2, 1, 0] },
        { label: '1→2→5→6', seq: [0, 1, 3, 4] },
      ],
    },
    {
      id: 'scale',
      label: 'スケール',
      motifs: [
        { label: '1→2→3→4', seq: [0, 1, 2, 3] },
        { label: '1→3→2→4', seq: [0, 2, 1, 3] },
        { label: '1→2→3→5', seq: [0, 1, 2, 4] },
        { label: '5→4→3→2', seq: [4, 3, 2, 1] },
      ],
    },
  ];

  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffleCopy(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function romanToChordSymbol(roman, keyPc, preferFlat) {
    const def = ROMAN_MAP[roman] || { offset: 0, qual: '' };
    const rootPc = (keyPc + def.offset) % 12;
    const rootName = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[rootPc];
    return rootName + def.qual;
  }

  function getOrderedChordVocabNotes(ch, vocabId, pool) {
    let intervals;
    if (vocabId === 'triad') intervals = ch.def.triad;
    else if (vocabId === 'seventh') intervals = ch.def.seventh;
    else if (vocabId === 'penta') intervals = ch.def.penta;
    else intervals = ch.def.scale;

    const matching = pool.filter(n => intervals.includes(((n - ch.pc) % 12 + 12) % 12));
    const roots = pool.filter(n => ((n % 12) + 12) % 12 === ch.pc);
    if (matching.length === 0) return pool.slice();

    const anchorRoot = roots.length > 0 ? roots[0] : matching[0];
    const above = matching.filter(n => n >= anchorRoot).sort((a, b) => a - b);
    const below = matching.filter(n => n < anchorRoot).sort((a, b) => b - a);
    return above.concat(below);
  }

  // Open-String Foundational Rhythms — ALWAYS repeated [1111] across 4 bars so the player internalizes core grooves
  const OPEN_BASIC_RHYTHMS = [
    { name: '全音符 (4)',          beats: [4] },
    { name: '2分音符 (2-2)',       beats: [2, 2] },
    { name: '4分連打 (1-1-1-1)',   beats: [1, 1, 1, 1] },
    { name: '2分＋4分×2',          beats: [2, 1, 1] },
    { name: '4分×2＋2分',          beats: [1, 1, 2] },
    { name: '2拍目休み (1-休-1-1)', beats: [1, -1, 1, 1] },
    { name: '4拍目休み (1-1-1-休)', beats: [1, 1, 1, -1] },
    { name: '2分＋休＋4分',         beats: [2, -1, 1] },
    { name: '4拍目8分 (1-1-1-88)', beats: [1, 1, 1, 0.5, 0.5] },
  ];

  // Open-String Crossing Rhythms — strictly max 2 strings per bar, repeated cleanly [1111] across all 4 bars
  const OPEN_MOVE_RHYTHMS = [
    { name: '2分交互 (A-B)',       beats: [2, 2],          slots: [0, 1] },
    { name: '4分交互 (A-B-A-B)',   beats: [1, 1, 1, 1],    slots: [0, 1, 0, 1] },
    { name: '2拍ずつ (A-A-B-B)',   beats: [1, 1, 1, 1],    slots: [0, 0, 1, 1] },
    { name: '2分＋4分交互',         beats: [2, 1, 1],       slots: [0, 1, 0] },
    { name: '4分×2＋2分',          beats: [1, 1, 2],       slots: [0, 0, 1] },
    { name: '休符交互 (A-休-B-休)', beats: [1, -1, 1, -1],  slots: [0, 1] },
    { name: '4拍目抜き (A-B-A-休)', beats: [1, 1, 1, -1],   slots: [0, 1, 0] },
    { name: '3拍目休み (A-A-休-B)', beats: [1, 1, -1, 1],   slots: [0, 0, 1] },
  ];

  // Clean 2-string-per-bar rotations (neighboring strings, no forced 4-string jumps!)
  // MIDI: 28=4E, 33=3A, 38=2D, 43=1G
  const OPEN_MOVE_ROTATIONS = [
    { label: '2弦集中 (E↔A)',         pairs: [[28, 33], [28, 33], [28, 33], [28, 33]] },
    { label: '2弦集中 (A↔D)',         pairs: [[33, 38], [33, 38], [33, 38], [33, 38]] },
    { label: '2弦集中 (D↔G)',         pairs: [[38, 43], [38, 43], [38, 43], [38, 43]] },
    { label: '3弦ローテ (E↔A / A↔D)', pairs: [[28, 33], [33, 38], [28, 33], [33, 38]] },
    { label: '3弦ローテ (A↔D / D↔G)', pairs: [[33, 38], [38, 43], [33, 38], [38, 43]] },
    { label: '4弦上行ローテ (2音/小節)', pairs: [[28, 33], [33, 38], [38, 43], [33, 38]] },
    { label: '4弦下行ローテ (2音/小節)', pairs: [[43, 38], [38, 33], [33, 28], [38, 33]] },
  ];

  function generateOpenStringDrill(item) {
    const events = [];

    if (item.lockPerMeasure) {
      // 1. 開放弦（基本）: 1 string per bar + ONE classic rhythm repeated [1111]
      const r = pickOne(OPEN_BASIC_RHYTHMS);
      const seqChoices = [
        { label: 'E→A→D→G', notes: [28, 33, 38, 43] },
        { label: 'G→D→A→E', notes: [43, 38, 33, 28] },
        { label: 'E→A→E→A', notes: [28, 33, 28, 33] },
        { label: 'A→D→A→D', notes: [33, 38, 33, 38] },
        { label: 'E→A→D→A', notes: [28, 33, 38, 33] },
      ];
      const seq = pickOne(seqChoices);

      for (let m = 0; m < 4; m++) {
        const midi = seq.notes[m];
        let cursor = 0;
        for (const raw of r.beats) {
          const dur = Math.abs(raw);
          if (raw < 0) events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: true, midi: null });
          else events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: false, midi });
          cursor += dur;
        }
      }
      return {
        events,
        subtitle: `${item.label} ・ ${r.name} [1111] ・ ${seq.label}`,
      };
    }

    // 2. 開放弦（移弦）: Max 2 strings per bar + ONE classic rhythm repeated [1111]
    const r = pickOne(OPEN_MOVE_RHYTHMS);
    const rot = pickOne(OPEN_MOVE_ROTATIONS);

    for (let m = 0; m < 4; m++) {
      const pair = rot.pairs[m];
      let cursor = 0;
      let noteSlot = 0;
      for (const raw of r.beats) {
        const dur = Math.abs(raw);
        if (raw < 0) {
          events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: true, midi: null });
        } else {
          const idx = r.slots[noteSlot % r.slots.length];
          events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: false, midi: pair[idx] });
          noteSlot++;
        }
        cursor += dur;
      }
    }

    return {
      events,
      subtitle: `${item.label} ・ ${r.name} [1111] ・ ${rot.label}`,
    };
  }

  // Coherent 4-Bar Musical Drill (0-3F / 0-4F) — Always 4 bars, whole..8th + rests automatically balanced!
  function generateMusicalDrill(item, keyMode = 'random') {
    const numMeasures = 4;
    const isCOnly = item.musicalDrill === 'c_nat';
    const forceCMajor = keyMode === 'c_major';

    // 1) Pick Key & Scale
    let keyPc, isMinor, preferFlat, keySig, keyLabel;
    if (forceCMajor) {
      isMinor = false;
      keyPc = 0;
      keySig = 0;
      preferFlat = false;
      keyLabel = 'Cメジャー';
    } else if (isCOnly) {
      isMinor = Math.random() < 0.35;
      keyPc = isMinor ? 9 : 0;
      keySig = 0;
      preferFlat = false;
      keyLabel = isMinor ? 'Aマイナー' : 'Cメジャー';
    } else {
      const k = pickOne(ALL_12_KEYS);
      isMinor = Math.random() < 0.42;
      keyPc = k.pc;
      keySig = isMinor ? k.minorSig : k.majorSig;
      preferFlat = isMinor ? k.minorFlat : k.majorFlat;
      const rootName = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[keyPc];
      keyLabel = `${rootName}${isMinor ? 'マイナー' : 'メジャー'}`;
    }

    // Filter note pool strictly to the active key's diatonic scale (zero stray accidentals!)
    const keyIntervals = isMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const keyScalePcs = new Set(keyIntervals.map(iv => (keyPc + iv) % 12));
    const diatonicPool = item.allowedMidis.filter(n => keyScalePcs.has(((n % 12) + 12) % 12));
    const pool = diatonicPool.length > 0 ? diatonicPool : item.allowedMidis;

    // 2) Pick Harmonic Rhythm Form (4-bar / 2-bar / 1-chord) & Roman Template
    const chordForm = pickOne(['bar4', 'bar4', 'bar2', 'one']);
    const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
    const romanTemplate = pickOne(scaleGroup[chordForm]).slice(0, numMeasures);
    const chords = romanTemplate.map(r => romanToChordSymbol(r, keyPc, preferFlat));
    const parsedChords = chords.map(parseChord);

    // 3) Pick Vocabulary & ONE Primary Pitch-Order Cell (Priority #1 Unity!)
    const vocab = pickOne(VOCABULARIES);
    const primaryMotif = pickOne(vocab.motifs);
    const invertedSeq = primaryMotif.seq.slice().reverse();

    // 4) Choose Harmonic-Balanced 4-Bar Accompaniment Form:
    //    - Moving chords (bar4): lock ONE rhythm [1111] / [1111'] so player focuses on chord changes
    //    - Paired chords (bar2): [1212] / [1122] / [1111]
    //    - Static chord (one):   NEVER [1111] — always vary rhythm ([1212] / [1122] / [1234] / [1213])!
    const shuffledR = shuffleCopy(MELODIC_ACCOMP_RHYTHMS);
    const rSlots = [
      shuffledR[0],
      shuffledR[1 % shuffledR.length],
      shuffledR[2 % shuffledR.length],
      shuffledR[3 % shuffledR.length],
    ];

    let form4, devLaw;
    if (chordForm === 'bar4') {
      devLaw = pickOne(['sequence', 'sequence', 'sequence', 'rule_of_3']);
      form4 = { label: devLaw === 'rule_of_3' ? "1111'" : '1111', slots: [0, 0, 0, 0] };
    } else if (chordForm === 'bar2') {
      form4 = pickOne([
        { label: '1212', slots: [0, 1, 0, 1] },
        { label: '1122', slots: [0, 0, 1, 1] },
        { label: '1111', slots: [0, 0, 0, 0] },
      ]);
      devLaw = 'sequence';
    } else {
      form4 = pickOne([
        { label: '1212', slots: [0, 1, 0, 1] },
        { label: '1122', slots: [0, 0, 1, 1] },
        { label: '1234', slots: [0, 1, 2, 3] },
        { label: '1213', slots: [0, 1, 0, 2] },
      ]);
      devLaw = 'rhythm_var';
    }

    // 5) Realize Notes — Strictly honoring Pitch Order Unity First!
    const events = [];
    for (let m = 0; m < numMeasures; m++) {
      const ch = parsedChords[m];
      const pat = rSlots[form4.slots[m]].beats;
      const seq = (devLaw === 'rule_of_3' && m === 3) ? invertedSeq : primaryMotif.seq;
      const orderedNotes = getOrderedChordVocabNotes(ch, vocab.id, pool);
      const len = orderedNotes.length;

      let beatCursor = m * 4;
      let noteSlot = 0;

      for (let i = 0; i < pat.length; i++) {
        const raw = pat[i];
        const isRest = raw < 0;
        const dur = Math.abs(raw);
        if (isRest) {
          events.push({ startBeat: beatCursor, duration: dur, isRest: true, midi: null });
        } else {
          const degreeIdx = seq[noteSlot % seq.length];
          const chosen = orderedNotes[degreeIdx % len];
          events.push({ startBeat: beatCursor, duration: dur, isRest: false, midi: chosen });
          noteSlot++;
        }
        beatCursor += dur;
      }
    }

    const romanStr = chordForm === 'one'
      ? `[${romanTemplate[0]}×4]`
      : `[${romanTemplate.join('-')}]`;

    return {
      events,
      chords,
      keySig,
      preferFlat,
      subtitle: `${keyLabel} ${romanStr} ・ ${vocab.label} 音順[${primaryMotif.label}] ・ ${rSlots[0].name} [${form4.label}]`,
    };
  }

  // =========================================================================
  // Root & Progression / Authentic 12-Bar Blues Study Engine
  // =========================================================================
  const ROOT_1_RHYTHMS = [
    { name: '4分連打 (1-1-1-1)',       beats: [1, 1, 1, 1] },
    { name: '2拍目抜き (1-休-1-1)',     beats: [1, -1, 1, 1] },
    { name: '3拍目抜き (1-1-休-1)',     beats: [1, 1, -1, 1] },
    { name: '4拍目抜き (1-1-1-休)',     beats: [1, 1, 1, -1] },
    { name: '2ビート (2-2)',            beats: [2, 2] },
    { name: 'シンコペ2ビート',          beats: [1.5, 0.5, 2] },
    { name: 'チャーストン',             beats: [1.5, 0.5, -2] },
    { name: 'スペース着地 (2-休-1)',    beats: [2, -1, 1] },
    { name: '8分ドライブ',              beats: [1, 0.5, 0.5, 1, 1] },
    { name: '全音符',                   beats: [4] },
  ];

  // 2-Note Ordered Pitch Cells (Priority #1: Contour Locked!)
  const ROOT_CELLS_2 = [
    { label: '1→5', tones: ['R', '5'] },
    { label: '1→5', tones: ['R', '5'] },
    { label: '1→3', tones: ['R', '3'] },
    { label: '5→1', tones: ['5', 'R'] },
    { label: '3→1', tones: ['3', 'R'] },
  ];

  const ROOT_RHYTHMS_2 = [
    { name: '1-休-5-休 (1050)',    beats: [1, -1, 1, -1],  fill: 'ab' },
    { name: '2ビート (2-2)',       beats: [2, 2],          fill: 'ab' },
    { name: 'チャーストン',         beats: [1.5, 0.5, -2],  fill: 'ab' },
    { name: 'スペース着地 (2-休-1)', beats: [2, -1, 1],     fill: 'ab' },
    { name: '1-休-5-5 (1055)',     beats: [1, -1, 1, 1],   fill: 'abb' },
    { name: '1155 (2拍ずつ)',       beats: [1, 1, 1, 1],    fill: 'aabb' },
    { name: '1515 (交互4分)',       beats: [1, 1, 1, 1],    fill: 'abab' },
    { name: '1115 (4拍目跳躍)',     beats: [1, 1, 1, 1],    fill: 'aaab' },
    { name: '1555 (ドライブ)',      beats: [1, 1, 1, 1],    fill: 'abbb' },
  ];

  // 3-Note Ordered Triad Pitch Cells (Priority #1: Contour Locked!)
  const ROOT_CELLS_3 = [
    { label: '1→3→5', tones: ['R', '3', '5'] },
    { label: '1→3→5', tones: ['R', '3', '5'] },
    { label: '5→3→1', tones: ['5', '3', 'R'] },
    { label: '1→5→3', tones: ['R', '5', '3'] },
    { label: '3→1→5', tones: ['3', 'R', '5'] },
    { label: '3→5→8', tones: ['3', '5', '8'] },
  ];

  const ROOT_RHYTHMS_3 = [
    { name: 'スペース3音 (1-1-1-休)', beats: [1, 1, 1, -1],     fill: 'arch' },
    { name: '2分着地 (1-1-2)',       beats: [1, 1, 2],         fill: 'arch' },
    { name: '後ノリ3音 (1-休-1-1)',   beats: [1, -1, 1, 1],     fill: 'arch' },
    { name: 'チャーストン着地',       beats: [1.5, 0.5, 1, -1], fill: 'arch' },
    { name: 'シンコペ2分着地',        beats: [1.5, 0.5, 2],     fill: 'arch' },
    { name: '後打ち3音 (休-1-1-1)',   beats: [-1, 1, 1, 1],     fill: 'arch' },
    { name: '8分3音フレーズ',         beats: [1, 0.5, 0.5, -2], fill: 'arch' },
    { name: '4分往復 (1-3-5-3)',      beats: [1, 1, 1, 1],      fill: 'arch' },
    { name: '4分着地 (1-3-5-5)',      beats: [1, 1, 1, 1],      fill: 'land' },
  ];

  // Authentic Classic Blues Bassline Idioms (for 6. ブルース進行 12小節!)
  const BLUES_1_RHYTHMS = [
    { name: 'シャッフル付点 (1.5-0.5×2)', beats: [1.5, 0.5, 1.5, 0.5] },
    { name: 'ブルース・ドライブ',         beats: [1.5, 0.5, 1, 1] },
    { name: '4分ウォーキング脈拍',        beats: [1, 1, 1, 1] },
    { name: '2ビート＆8分ピックアップ',   beats: [2, 1, 0.5, 0.5] },
    { name: 'スローブルース (2-休-1)',    beats: [2, -1, 1] },
  ];

  const BLUES_2_PATTERNS = [
    { name: 'ブルースシャッフル (R-5)',   tones: ['R', '5'],  beats: [1.5, 0.5, 1.5, 0.5], fill: 'abab' },
    { name: 'ブルース4分 (R-R-5-5)',      tones: ['R', '5'],  beats: [1, 1, 1, 1],         fill: 'aabb' },
    { name: 'オルタネイト (R-5-R-5)',     tones: ['R', '5'],  beats: [1, 1, 1, 1],         fill: 'abab' },
    { name: 'ドミナント2音 (R-R-♭7-R)',  tones: ['R', 'b7'], beats: [1, 1, 1, 1],         fill: 'aaab' },
    { name: 'スローブルース (R-5-休-5)',  tones: ['R', '5'],  beats: [1.5, 0.5, -1, 1],    fill: 'abb'  },
    { name: 'ブギ2音 (R-6-R-6)',          tones: ['R', '6'],  beats: [1, 1, 1, 1],         fill: 'abab' },
  ];

  // Iconic foundational Blues bass patterns every bassist learns first!
  const BLUES_CLASSIC_PATTERNS = [
    {
      name: '王道ブギウギ往復 (1-3-5-6 | ♭7-6-5-3)',
      barA: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['b7', '6', '5', '3'], beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: true,
    },
    {
      name: '王道ブルースボックス (1→3→5→6)',
      barA: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: false,
    },
    {
      name: 'ブルース7thウォーキング (1→3→5→♭7)',
      barA: { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: false,
    },
    {
      name: 'R&Bシャッフル定番 (1→5→6→5)',
      barA: { tones: ['R', '5', '6', '5'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '5', '6', '5'],  beats: [1.5, 0.5, 1, 1] },
      twoBarWhenSameChord: true,
    },
    {
      name: 'ファンキー下降ブルース (1→♭7→6→5)',
      barA: { tones: ['R', 'b7', '6', '5'], beats: [1, 1, 1, 1] },
      barB: { tones: ['R', 'b7', '6', '5'], beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: false,
    },
    {
      name: 'シンコペ・ブルースボックス (1.5-0.5-1-1)',
      barA: { tones: ['R', '3', '5', '6'],  beats: [1.5, 0.5, 1, 1] },
      barB: { tones: ['R', '3', '5', '6'],  beats: [1.5, 0.5, 1, 1] },
      twoBarWhenSameChord: false,
    },
  ];

  const BLUES_12_KEYS = [
    { pc: 9,  keySig: 3,  preferFlat: false, label: 'A7 ブルース' },
    { pc: 4,  keySig: 4,  preferFlat: false, label: 'E7 ブルース' },
    { pc: 7,  keySig: 1,  preferFlat: false, label: 'G7 ブルース' },
    { pc: 5,  keySig: -1, preferFlat: true,  label: 'F7 ブルース' },
    { pc: 10, keySig: -2, preferFlat: true,  label: 'B♭7 ブルース' },
    { pc: 2,  keySig: 2,  preferFlat: false, label: 'D7 ブルース' },
    { pc: 0,  keySig: 0,  preferFlat: false, label: 'C7 ブルース' },
  ];

  function buildBlues12Chords(keyPc, preferFlat) {
    const names = preferFlat ? FLAT_NAMES : SHARP_NAMES;
    const I  = names[keyPc] + '7';
    const IV = names[(keyPc + 5) % 12] + '7';
    const V  = names[(keyPc + 7) % 12] + '7';
    return [I, IV, I, I, IV, IV, I, I, V, IV, I, V];
  }

  function generateRootStudy(item, motifCount = 1, keyMode = 'random', fretZoneId = 'auto') {
    const isBlues = item.studyType === 'blues12';
    const zone = getZoneById(fretZoneId);
    const isBoxLocked = zone.range !== null;

    // 1) Key & Chord Progression
    let chords, keySig, preferFlat, keyLabel, chordForm, romanStr;
    if (isBlues) {
      const bk = keyMode === 'c_major'
        ? BLUES_12_KEYS[BLUES_12_KEYS.length - 1]
        : pickOne(BLUES_12_KEYS);
      chords = buildBlues12Chords(bk.pc, bk.preferFlat);
      keySig = bk.keySig;
      preferFlat = bk.preferFlat;
      keyLabel = bk.label;
      chordForm = 'bar4';
      romanStr = '[12小節ブルース]';
    } else {
      let keyPc, isMinor;
      if (keyMode === 'c_major') {
        keyPc = 0;
        isMinor = false;
        keySig = 0;
        preferFlat = false;
        keyLabel = 'Cメジャー';
      } else {
        const k = pickOne(ALL_12_KEYS);
        isMinor = Math.random() < 0.35;
        keyPc = k.pc;
        keySig = isMinor ? k.minorSig : k.majorSig;
        preferFlat = isMinor ? k.minorFlat : k.majorFlat;
        const rootName = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[keyPc];
        keyLabel = `${rootName}${isMinor ? 'マイナー' : 'メジャー'}`;
      }
      const r = Math.random();
      chordForm = r < 0.52 ? 'bar4' : (r < 0.78 ? 'bar2' : 'one');
      const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
      const romanTemplate = pickOne(scaleGroup[chordForm]);
      chords = romanTemplate.map(rm => romanToChordSymbol(rm, keyPc, preferFlat));
      romanStr = chordForm === 'one'
        ? `[${romanTemplate[0]}×4]`
        : `[${romanTemplate.join('-')}]`;
    }

    // 2) Fret Range & String Constraints
    let fretRange, allowedStrings, preferStrings, strictFretRange, zoneTag;
    if (isBoxLocked) {
      fretRange = zone.range;
      allowedStrings = [0, 1, 2, 3];
      preferStrings = null;
      strictFretRange = true;
      zoneTag = zone.label;
    } else if (motifCount === 1) {
      fretRange = [0, 7];
      allowedStrings = [2, 3];
      preferStrings = [2, 3];
      strictFretRange = false;
      zoneTag = '3〜4弦限定';
    } else {
      // Allow up to 9F on 2nd string so iconic Blues 1-3-5-6 / b7 boxes stay completely unbroken on strings 2-4!
      fretRange = isBlues ? [0, 9] : [0, 8];
      allowedStrings = [1, 2, 3];
      preferStrings = [2, 3];
      strictFretRange = false;
      zoneTag = '3〜4弦中心(+2弦)';
    }

    const parsedChords = chords.map(parseChord);
    const totalBars = chords.length;
    const events = [];
    let motifDesc = '';

    // =====================================================================
    // Authentic 12-Bar Blues Generator (Blues-idiomatic patterns + bar-12 turnaround!)
    // =====================================================================
    if (isBlues) {
      let anchorMidi = null;
      if (motifCount === 1) {
        const shuffled = shuffleCopy(BLUES_1_RHYTHMS);
        const rA = shuffled[0];
        const rB = shuffled[1];
        const form4 = pickOne([
          { label: '1111', slots: [0, 0, 0, 0] },
          { label: '1212', slots: [0, 1, 0, 1] },
          { label: '1112', slots: [0, 0, 0, 1] },
        ]);
        for (let m = 0; m < totalBars; m++) {
          const root = isBoxLocked
            ? pickToneInBox(parsedChords[m], 'R', fretRange, allowedStrings, anchorMidi, true)
            : rootMidiForPc(parsedChords[m].pc, 28, 39);
          const pat = form4.slots[m % 4] === 0 ? rA.beats : rB.beats;
          let cursor = 0;
          for (const raw of pat) {
            const dur = Math.abs(raw);
            if (raw < 0) events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: true, midi: null });
            else events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: false, midi: root });
            cursor += dur;
          }
          anchorMidi = root;
        }
        motifDesc = `1音ブルース・${rA.name} [${form4.label}]`;
      } else if (motifCount === 2) {
        const bp = pickOne(BLUES_2_PATTERNS);
        for (let m = 0; m < totalBars; m++) {
          const ch = parsedChords[m];
          const isTurnaround = (m === totalBars - 1);
          const voiced = realizeOrderedCell(ch, bp.tones, fretRange, allowedStrings, anchorMidi, !isBoxLocked);
          const beats = isTurnaround ? [1, 1, 1, 1] : bp.beats;
          const fill = isTurnaround ? 'abab' : bp.fill;
          const barEvents = applyCellToRhythm(voiced, beats, fill);
          for (const be of barEvents) {
            events.push({ startBeat: m * 4 + be.offset, duration: be.duration, isRest: be.isRest, midi: be.midi });
          }
          anchorMidi = voiced[0];
        }
        motifDesc = `2音ブルース・${bp.name}`;
      } else {
        // Classic iconic Blues basslines (1-3-5-6 boogie box, 1-3-5-b7 walk, 1-5-6-5 shuffle, etc.)
        const bp = pickOne(BLUES_CLASSIC_PATTERNS);
        for (let m = 0; m < totalBars; m++) {
          const ch = parsedChords[m];
          const prevSame = m > 0 && chords[m] === chords[m - 1];
          const isTurnaround = (m === totalBars - 1);
          // Classic 2-bar boogie uses barB on the 2nd consecutive bar of the same chord (bars 4, 6, 8)!
          let stepDef = (bp.twoBarWhenSameChord && prevSame) ? bp.barB : bp.barA;
          if (isTurnaround) {
            // Bar 12 (V7) turnaround: strong 4-beat drive back into Bar 1 (I7)
            stepDef = { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] };
          }
          const voiced = realizeOrderedCell(ch, stepDef.tones, fretRange, allowedStrings, anchorMidi, !isBoxLocked);
          const barEvents = applyCellToRhythm(voiced, stepDef.beats, 'land');
          for (const be of barEvents) {
            events.push({ startBeat: m * 4 + be.offset, duration: be.duration, isRest: be.isRest, midi: be.midi });
          }
          anchorMidi = voiced[0];
        }
        motifDesc = `ブルース定番・${bp.name}`;
      }

      return {
        events,
        chords,
        keySig,
        preferFlat,
        fretRange,
        fingeringOptions: { allowedStrings, preferStrings, strictFretRange },
        subtitle: `${keyLabel} ${romanStr} ・ ${motifDesc} ・ ${zoneTag}`,
      };
    }

    // =====================================================================
    // Standard 4-Bar Root & Progression Study (1 / 2 / 3-Note Motifs)
    // Balanced by Harmonic Rhythm:
    //   - Moving chords (bar4): lock rhythm ([1111] / [1111'])
    //   - Paired chords (bar2): [1212] / [1122] / [1111]
    //   - Static chord (one):   NEVER [1111] — always vary rhythm ([1212] / [1122] / [1234])!
    // =====================================================================
    if (motifCount === 1) {
      const shuffled = shuffleCopy(ROOT_1_RHYTHMS);
      const rSlots = [
        shuffled[0],
        shuffled[1 % shuffled.length],
        shuffled[2 % shuffled.length],
        shuffled[3 % shuffled.length],
      ];
      const form4 = chordForm === 'bar4'
        ? pickOne([
            { label: '1111', slots: [0, 0, 0, 0] },
            { label: '1111', slots: [0, 0, 0, 0] },
            { label: '1111', slots: [0, 0, 0, 0] },
            { label: '1212', slots: [0, 1, 0, 1] },
          ])
        : (chordForm === 'bar2'
          ? pickOne([
              { label: '1212', slots: [0, 1, 0, 1] },
              { label: '1122', slots: [0, 0, 1, 1] },
              { label: '1111', slots: [0, 0, 0, 0] },
            ])
          : pickOne([
              { label: '1212', slots: [0, 1, 0, 1] },
              { label: '1122', slots: [0, 0, 1, 1] },
              { label: '1234', slots: [0, 1, 2, 3] },
              { label: '1213', slots: [0, 1, 0, 2] },
            ]));

      for (let m = 0; m < totalBars; m++) {
        const root = isBoxLocked
          ? pickToneInBox(parsedChords[m], 'R', fretRange, allowedStrings, null, true)
          : rootMidiForPc(parsedChords[m].pc, 28, 39);
        const pat = rSlots[form4.slots[m % 4]];
        let cursor = 0;
        for (const raw of pat.beats) {
          const dur = Math.abs(raw);
          if (raw < 0) events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: true, midi: null });
          else events.push({ startBeat: m * 4 + cursor, duration: dur, isRest: false, midi: root });
          cursor += dur;
        }
      }
      motifDesc = `1音ルート・${rSlots[0].name} [${form4.label}]`;
    } else {
      const cells = motifCount === 2 ? ROOT_CELLS_2 : ROOT_CELLS_3;
      const rhythms = motifCount === 2 ? ROOT_RHYTHMS_2 : ROOT_RHYTHMS_3;
      const cellA = pickOne(cells);
      const cellAInv = cellA.tones.slice().reverse();
      const shuffledR = shuffleCopy(rhythms);
      const rSlots = [
        shuffledR[0],
        shuffledR[1 % shuffledR.length],
        shuffledR[2 % shuffledR.length],
        shuffledR[3 % shuffledR.length],
      ];

      let form4, endInvert = false;
      if (chordForm === 'bar4') {
        endInvert = Math.random() < 0.30;
        form4 = { label: endInvert ? "1111'" : '1111', slots: [0, 0, 0, 0] };
      } else if (chordForm === 'bar2') {
        form4 = pickOne([
          { label: '1212', slots: [0, 1, 0, 1] },
          { label: '1122', slots: [0, 0, 1, 1] },
          { label: '1111', slots: [0, 0, 0, 0] },
        ]);
      } else {
        form4 = pickOne([
          { label: '1212', slots: [0, 1, 0, 1] },
          { label: '1122', slots: [0, 0, 1, 1] },
          { label: '1234', slots: [0, 1, 2, 3] },
        ]);
      }

      let anchorMidi = null;

      for (let m = 0; m < totalBars; m++) {
        const ch = parsedChords[m];
        const barIn4 = m % 4;
        const barTones = (endInvert && barIn4 === 3)
          ? cellAInv
          : cellA.tones;
        const curRhythm = rSlots[form4.slots[barIn4]];

        const voiced = realizeOrderedCell(
          ch,
          barTones,
          fretRange,
          allowedStrings,
          anchorMidi,
          !isBoxLocked
        );
        const barEvents = applyCellToRhythm(voiced, curRhythm.beats, curRhythm.fill);
        for (const be of barEvents) {
          events.push({
            startBeat: m * 4 + be.offset,
            duration: be.duration,
            isRest: be.isRest,
            midi: be.midi,
          });
        }
        anchorMidi = voiced.reduce((a, b) => a + b, 0) / voiced.length;
      }

      const modeTag = motifCount === 2 ? '2音' : '3音';
      motifDesc = `${modeTag} 音順[${cellA.label}]固定・${rSlots[0].name} [${form4.label}]`;
    }

    return {
      events,
      chords,
      keySig,
      preferFlat,
      fretRange,
      fingeringOptions: { allowedStrings, preferStrings, strictFretRange },
      subtitle: `${keyLabel} ${romanStr} ・ ${motifDesc} ・ ${zoneTag}`,
    };
  }

  // =========================================================================
  // 3 Courses Registry (基本コース / ジャズコース / クラシックコース)
  // =========================================================================
  const COURSES = [
    {
      id: 'method',
      label: '基本コース',
      items: [
        {
          id: 'open_basic',
          kind: 'drill',
          label: '1. 開放弦（基本）',
          desc: '1小節1弦固定・開放弦4音（Open Strings #1〜#3相当）',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: true,
          defaultRhythm: 'quarter',
          defaultMeasures: 4,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'open_move',
          kind: 'drill',
          label: '2. 開放弦（移弦）',
          desc: '小節内で開放弦を移弦（Open Strings #4〜#6相当）',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: false,
          defaultRhythm: 'quarter',
          defaultMeasures: 4,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'nat_0_3',
          kind: 'drill',
          musicalDrill: 'c_nat',
          label: '3. 0〜3F（Cメジャー）',
          desc: '開放〜3Fのナチュラル音（定番コード進行×リズム構造で自動生成）',
          fretRange: [0, 3],
          allowedMidis: [28, 29, 31, 33, 35, 36, 38, 40, 41, 43, 45],
          lockPerMeasure: false,
          stepwiseBias: 0.72,
          defaultRhythm: 'quarter',
          defaultMeasures: 4,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'zone_0_4',
          kind: 'drill',
          musicalDrill: 'all_0_4',
          label: '4. 0〜4F 全音域',
          desc: '重複ゼロの1対1ゾーン（定番コード進行×リズム構造・♯/♭込み）',
          fretRange: [0, 4],
          allowedMidis: Array.from({ length: 20 }, (_, i) => 28 + i),
          lockPerMeasure: false,
          stepwiseBias: 0.65,
          defaultRhythm: 'quarter',
          defaultMeasures: 4,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'root_prog_4',
          kind: 'root_study',
          studyType: 'prog4',
          label: '5. ルート＆進行（3〜4弦・4小節）',
          desc: '3〜4弦中心でルート音と定番コード進行を習得（1音ルート / 2音 / 3音トライアド切替）',
          fretRange: [0, 7],
          defaultMotifCount: 1,
          defaultFretZone: 'auto',
          defaultBpm: 84,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'blues_12',
          kind: 'root_study',
          studyType: 'blues12',
          label: '6. ブルース進行（12小節・3〜4弦）',
          desc: '定番12小節ブルースを3〜4弦中心で習得（1音 / 2音 / ブルース定番パターン＋指板枠縛り対応）',
          fretRange: [0, 9],
          defaultMotifCount: 3,
          defaultFretZone: 'auto',
          defaultBpm: 88,
          keySig: 3,
          preferFlat: false,
        },
        {
          id: 'simandl_1',
          kind: 'simandl',
          simandlMode: 'intervals',
          label: '7. シマンドル式 音階＆跳躍（8小節）',
          desc: 'コントラバス教本スタイル・調と跳躍度数を変えて無限生成（↻ 新譜対応）',
          fretRange: [0, 5],
          defaultBpm: 78,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'simandl_2',
          kind: 'simandl',
          simandlMode: 'shift',
          label: '8. シマンドル式 ポジション移動（8小節）',
          desc: 'コントラバス教本スタイル・0〜9F移動エチュードを無限生成（↻ 新譜対応）',
          fretRange: [0, 9],
          defaultBpm: 74,
          keySig: 0,
          preferFlat: false,
        },
      ],
    },
    {
      id: 'jazz',
      label: 'ジャズコース',
      items: [
        {
          id: 'autumn_32',
          kind: 'progression',
          label: '枯葉進行（32小節・Gm）',
          desc: 'スタンダード定番の4度進行32小節（8小節対称構造×Lv.1〜8）',
          chords: [
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Am7♭5', 'D7', 'Gm7', 'Gm7', 'Cm7', 'F7', 'B♭maj7', 'B♭maj7',
            'Am7♭5', 'D7', 'Gm7', 'C7', 'Am7♭5', 'D7', 'Gm7', 'G7',
          ],
          fretRange: [0, 6],
          defaultFretZone: 'auto',
          defaultLevel: 7,
          defaultBpm: 96,
          keySig: -2,
          cMajorShift: 2,
          preferFlat: true,
        },
        {
          id: 'ii_v_i_16',
          kind: 'progression',
          label: 'II-V-I 循環スタンダード（16小節）',
          desc: 'ジャズの基礎 II-V-I とダイアトニック循環（12キーランダム／Cメジャー対応・8小節対称構造×Lv.1〜8）',
          chords: [
            'Dm7', 'G7', 'Cmaj7', 'Cmaj7',
            'Dm7', 'G7', 'Cmaj7', 'Am7',
            'Dm7', 'G7', 'Em7', 'Am7',
            'Dm7', 'G7', 'Cmaj7', 'G7',
          ],
          fretRange: [0, 5],
          defaultFretZone: 'auto',
          defaultLevel: 4,
          defaultBpm: 96,
          keySig: 0,
          cMajorShift: 0,
          randomMajorKey: true,
          preferFlat: false,
        },
        {
          id: 'blues_f',
          kind: 'progression',
          label: 'F7 ジャズブルース（12小節・II-V入り）',
          desc: 'ジャズ定番Fブルース進行（II-Vターンアラウンド入り・8小節対称構造×Lv.1〜8）',
          chords: ['F7', 'B♭7', 'F7', 'F7', 'B♭7', 'B♭7', 'F7', 'D7', 'Gm7', 'C7', 'F7', 'C7'],
          fretRange: [0, 5],
          defaultFretZone: 'auto',
          defaultLevel: 4,
          defaultBpm: 92,
          keySig: -1,
          cMajorShift: -5,
          preferFlat: true,
        },
        {
          id: 'high_jazz_8',
          kind: 'progression',
          label: '枯葉進行（前半8小節・ポジション縛り）',
          desc: '3〜7F / 5〜9F / 7〜12F 縛りで8小節対称構造＆モチーフソロを集中的に練習',
          chords: ['Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7'],
          fretRange: [5, 9],
          defaultFretZone: '5_9',
          defaultLevel: 7,
          defaultBpm: 88,
          keySig: -2,
          cMajorShift: 2,
          preferFlat: true,
        },
      ],
    },
    {
      id: 'classical',
      label: 'クラシックコース',
      items: [
        {
          id: 'bach_prelude',
          kind: 'fixed',
          label: 'バッハ：無伴奏チェロ組曲 第1番（8小節）',
          desc: 'BWV 1007 プレリュード冒頭4小節原曲（4弦ベース 0〜5F ソロ）',
          fretRange: [0, 5],
          cMajorFretRange: [0, 10],
          bars: BACH_PRELUDE_BARS,
          chords: BACH_PRELUDE_CHORDS,
          defaultBpm: 72,
          keySig: 1,
          cMajorShift: 5,
          preferFlat: false,
        },
        {
          id: 'pachelbel_canon',
          kind: 'fixed',
          label: 'パッヘルベル：カノン ベースソロ（25小節）',
          desc: '原調Dメジャー（0〜5F）・主題〜有名な16分音符カスケード〜終止までの完全ソロ版',
          fretRange: [0, 5],
          cMajorFretRange: [0, 12],
          bars: CANON_BARS,
          chords: CANON_CHORDS,
          defaultBpm: 112,
          keySig: 2,
          cMajorShift: 10,
          preferFlat: false,
        },
        {
          id: 'bach_air',
          kind: 'fixed',
          label: 'バッハ：G線上のアリア 主旋律ソロ（12小節）',
          desc: 'BWV 1068 バイオリン1原曲主旋律・小節またぎタイ＆ロングトーン完全版（Gメジャー・0〜9F）',
          fretRange: [0, 9],
          cMajorFretRange: [0, 5],
          bars: BACH_AIR_BARS,
          chords: BACH_AIR_CHORDS,
          defaultBpm: 72,
          keySig: 1,
          cMajorShift: -7,
          preferFlat: false,
        },
        {
          id: 'ode_to_joy',
          kind: 'fixed',
          label: 'ベートーヴェン：歓喜の歌 ベースソロ（16小節）',
          desc: '交響曲第9番の主旋律16小節完全版（Cメジャー・0〜3Fで弾ける！）',
          fretRange: [0, 3],
          bars: ODE_TO_JOY_BARS,
          chords: ODE_TO_JOY_CHORDS,
          defaultBpm: 92,
          keySig: 0,
          cMajorShift: 0,
          preferFlat: false,
        },
      ],
    },
  ];

  return {
    COURSES,
    THEORY_LEVELS,
    FRET_ZONES,
    getZoneById,
    parseChord,
    computeOptimalFingering,
    generateProgressionEvents,
    generateRootStudy,
    generateSimandlEtude,
    generateOpenStringDrill,
    generateMusicalDrill,
    buildFixedEvents,
    transposeChordSymbol,
    transposeBars,
    resolveProgressionKey,
  };
})();
