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
  // Fret Zone Presets & Box Pitch Helpers (Selectable 0-12F Neck Positions)
  // =========================================================================
  const FRET_ZONES = [
    { id: 'auto', label: '標準（自動）',          range: null },
    { id: '0_4',  label: '0〜4F（ロー）',        range: [0, 4] },
    { id: '0_5',  label: '0〜5F（開放〜5F）',     range: [0, 5] },
    { id: '3_7',  label: '3〜7F（ロー〜ミドル）',  range: [3, 7] },
    { id: '5_9',  label: '5〜9F（ミドル）',       range: [5, 9] },
    { id: '7_12', label: '7〜12F（ハイ）',        range: [7, 12] },
    { id: '0_12', label: '0〜12F（全域・自動）',  range: null },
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

  // Rhythm step parser: positive number = note, negative = rest, { mute: dur } = ghost/muted bass note (×)
  function parseRhythmStep(raw) {
    if (raw && typeof raw === 'object' && raw.mute) {
      return { kind: 'mute', dur: raw.mute };
    }
    if (raw < 0) return { kind: 'rest', dur: Math.abs(raw) };
    return { kind: 'note', dur: raw };
  }

  // Sequential rhythm cycler so clicking "新譜" systematically walks [1111] -> [2222] -> [3333] -> [4444]...
  const rhythmCycleCursors = {};
  function nextCyclicItem(key, list) {
    const idx = rhythmCycleCursors[key] || 0;
    rhythmCycleCursors[key] = (idx + 1) % list.length;
    return { item: list[idx], num: idx + 1, total: list.length };
  }

  // Researched Essential Electric Bass Foundational Rhythms (Beginner [1111] library)
  // Notation legend: 1=sound, _=sustain, x=mute(ghost), 0=rest (8 eighth-note slots = 1 bar of 4/4)
  const BEGINNER_BASS_RHYTHMS = [
    { name: '4つ打ち (1_1_1_1_)',          beats: [1, 1, 1, 1],                fill: 'arch' },
    { name: '2ビート (1___1___)',           beats: [2, 2],                      fill: 'ab'   },
    { name: '定番8ビート (1__11___)',       beats: [1.5, 0.5, 2],               fill: 'arch' },
    { name: 'ミュート8ビート (1__x1___)',   beats: [1.5, { mute: 0.5 }, 2],     fill: 'ab'   },
    { name: '休符8ビート (1__01___)',       beats: [1.5, -0.5, 2],              fill: 'ab'   },
    { name: 'ポップス定番 (1___1_1_)',      beats: [2, 1, 1],                   fill: 'arch' },
    { name: 'バラード定番 (1__11_1_)',      beats: [1.5, 0.5, 1, 1],            fill: 'arch' },
    { name: 'ロック8ビート (1_1_111_)',     beats: [1, 1, 0.5, 0.5, 1],         fill: 'arch' },
    { name: '2拍目休符 (1_0_1_1_)',         beats: [1, -1, 1, 1],               fill: 'arch' },
    { name: '3拍目ミュート (1_1_x_1_)',     beats: [1, 1, { mute: 1 }, 1],      fill: 'arch' },
  ];

  // Purpose-Composed Seamless 2-Bar Call-and-Response Phrases (Intermediate [1212] library)
  // Designed from scratch as cohesive 8-beat musical units (never gluing 2 random 1-bar rhythms!)
  const TWO_BAR_PHRASES = [
    {
      name: '2小節王道8ビート (推進→着地)',
      bar1: [1.5, 0.5, 1, 1],
      bar2: [1.5, 0.5, 2],
      fill1: 'arch',
      fill2: 'arch',
    },
    {
      name: '2小節ミュート・グルーヴ',
      bar1: [1.5, { mute: 0.5 }, 1, 1],
      bar2: [1.5, { mute: 0.5 }, 2],
      fill1: 'arch',
      fill2: 'ab',
    },
    {
      name: '2小節2ビート→4分推進',
      bar1: [2, 2],
      bar2: [1, 1, 1, 1],
      fill1: 'ab',
      fill2: 'arch',
    },
    {
      name: '2小節8分ピックアップ接続',
      bar1: [2, 1, 0.5, 0.5],
      bar2: [1.5, 0.5, 2],
      fill1: 'arch',
      fill2: 'arch',
    },
    {
      name: '2小節ドライブ→ブレス着地',
      bar1: [1, 1, 1, 1],
      bar2: [1.5, 0.5, 1, -1],
      fill1: 'arch',
      fill2: 'arch',
    },
    {
      name: '2小節ロック8分→2分解決',
      bar1: [1, 0.5, 0.5, 1, 1],
      bar2: [1, 1, 2],
      fill1: 'arch',
      fill2: 'arch',
    },
  ];

  // Map a contour-preserving voiced cell onto a 4-beat rhythm (supporting notes, rests & ghost mutes ×)
  function applyCellToRhythm(voicedCell, rhythmBeats, fillStyle = 'arch') {
    const steps = rhythmBeats.map(parseRhythmStep);
    const noteCount = steps.filter(s => s.kind === 'note').length;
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
    let lastMidi = voicedCell[0];
    for (const st of steps) {
      if (st.kind === 'rest') {
        out.push({ offset: cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
      } else if (st.kind === 'mute') {
        out.push({ offset: cursor, duration: st.dur, isRest: false, isMute: true, midi: lastMidi });
      } else {
        const m = seq[ni++];
        lastMidi = m;
        out.push({ offset: cursor, duration: st.dur, isRest: false, isMute: false, midi: m });
      }
      cursor += st.dur;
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
    const difficulty = options.difficulty || 'beginner';
    const isBeginner = difficulty === 'beginner';
    const [boxLo, boxHi] = strictBox ? getZoneMidiBounds(fretRange, allowedStrings) : [28, 50];

    // Beginner: STRICTLY [11111111] or [11111111'] so player focuses on reading chord changes!
    // Intermediate: [11111111] / [11111111'] OR purpose-composed 2-bar phrases [12121212]!
    const form = isBeginner
      ? pickOne([
          { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
          { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
          { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
        ])
      : pickOne([
          { label: '11111111',  slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: false },
          { label: "11111111'", slots: [0, 0, 0, 0, 0, 0, 0, 0], endPrime: true  },
          { label: '12121212',  slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: false },
          { label: "12121212'", slots: [0, 1, 0, 1, 0, 1, 0, 1], endPrime: true  },
        ]);
    const use2BarPhrase = !isBeginner && form.slots[1] === 1;
    const twoBar = use2BarPhrase ? pickOne(TWO_BAR_PHRASES) : null;

    const getSlotInfo = (m) => {
      const barIn8 = m % 8;
      const isLastOf8 = (barIn8 === 7) || (m === totalBars - 1);
      const isPrime = form.endPrime && isLastOf8;
      return { slot: form.slots[barIn8], barIn8, isPrime };
    };

    // Lv.7 (2-note) & Lv.8 (3-note): Pitch-Order-First + Beginner Cyclic / Intermediate 2-Bar Phrase
    if (level === 7 || level === 8) {
      const cells = level === 7 ? JAZZ_CELLS_2 : JAZZ_CELLS_3;
      const cellA = pickOne(cells);
      const cellAInv = cellA.tones.slice().reverse();
      let rhythmLabel = '';
      let barBeatsA, barBeatsB, fillA = 'arch', fillB = 'arch';

      if (isBeginner) {
        const cyc = nextCyclicItem(`jazz_lv${level}_beg`, BEGINNER_BASS_RHYTHMS);
        barBeatsA = cyc.item.beats;
        barBeatsB = cyc.item.beats;
        fillA = cyc.item.fill;
        fillB = cyc.item.fill;
        rhythmLabel = `#${cyc.num}/${cyc.total} ${cyc.item.name}`;
      } else if (use2BarPhrase) {
        barBeatsA = twoBar.bar1;
        barBeatsB = twoBar.bar2;
        fillA = twoBar.fill1;
        fillB = twoBar.fill2;
        rhythmLabel = twoBar.name;
      } else {
        const rhythms = level === 7 ? JAZZ_RHYTHMS_2 : JAZZ_RHYTHMS_3;
        const pickedR = pickOne(rhythms);
        barBeatsA = pickedR.beats;
        barBeatsB = pickedR.beats;
        rhythmLabel = pickedR.name;
      }

      const primeRhythm = level === 7 ? [2, 2] : [1, 1, 2];
      let anchorMidi = Math.round((boxLo + boxHi) * 0.5);

      for (let m = 0; m < totalBars; m++) {
        const cur = parsed[m];
        const beatStart = m * 4;
        const { slot, isPrime } = getSlotInfo(m);
        let barTones = cellA.tones;
        let barBeats = slot === 0 ? barBeatsA : barBeatsB;
        let curFill = slot === 0 ? fillA : fillB;
        if (isPrime) {
          barTones = cellAInv;
          barBeats = primeRhythm;
          curFill = 'arch';
        }

        const voiced = realizeOrderedCell(cur, barTones, fretRange, allowedStrings, anchorMidi, false);
        const barEvents = applyCellToRhythm(voiced, barBeats, curFill);
        for (const be of barEvents) {
          events.push({
            startBeat: beatStart + be.offset,
            duration: be.duration,
            isRest: be.isRest,
            isMute: Boolean(be.isMute),
            midi: be.midi,
          });
        }
        anchorMidi = voiced[voiced.length - 1];
      }

      const diffTag = isBeginner ? '初級' : '中級';
      return {
        events,
        motifLabel: `${diffTag} ・ 音順[${cellA.label}]固定 ・ ${rhythmLabel} ・ 構造[${form.label}]`,
      };
    }

    // Helper: pick natural chromatic approach note + exact targetRoot octave leading into nextRoot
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

    // For Lv.1 & Lv.2: Beginner cycles sequentially through BEGINNER_BASS_RHYTHMS; Intermediate uses composed 2-bar phrases!
    let extraLabel = '';
    let lv1Bar1, lv1Bar2;
    let lv2Bar1, lv2Bar2;
    if (level === 1 || level === 2) {
      if (isBeginner) {
        const cyc = nextCyclicItem(`jazz_lv${level}_beg`, BEGINNER_BASS_RHYTHMS);
        lv1Bar1 = cyc.item.beats;
        lv1Bar2 = cyc.item.beats;
        lv2Bar1 = { tones: ['R', '5'], beats: cyc.item.beats, fill: cyc.item.fill };
        lv2Bar2 = lv2Bar1;
        extraLabel = `#${cyc.num}/${cyc.total} ${cyc.item.name}`;
      } else if (use2BarPhrase) {
        lv1Bar1 = twoBar.bar1;
        lv1Bar2 = twoBar.bar2;
        lv2Bar1 = { tones: ['R', '5'], beats: twoBar.bar1, fill: twoBar.fill1 };
        lv2Bar2 = { tones: ['R', '5'], beats: twoBar.bar2, fill: twoBar.fill2 };
        extraLabel = twoBar.name;
      } else {
        const cyc = nextCyclicItem(`jazz_lv${level}_int`, BEGINNER_BASS_RHYTHMS);
        lv1Bar1 = cyc.item.beats;
        lv1Bar2 = cyc.item.beats;
        lv2Bar1 = { tones: ['R', '5'], beats: cyc.item.beats, fill: cyc.item.fill };
        lv2Bar2 = lv2Bar1;
        extraLabel = cyc.item.name;
      }
    }

    const lv3Pats = shuffleCopy([
      { tones: ['R', '3', '5', '3'], beats: [1, 1, 1, 1] },
      { tones: ['R', '3', '5', '8'], beats: [1, 1, 1, 1] },
      { tones: ['R', '5', '3', '5'], beats: [1, 1, 1, 1] },
      { tones: ['R', '3', '5'],      beats: [1, 1, 1, -1] },
    ]);
    const lv4Pats = shuffleCopy([
      { tones: ['R', '3', '5', '7'],    beats: [1, 1, 1, 1] },
      { tones: ['R', '7L', '5L', '3L'], beats: [1, 1, 1, 1] },
      { tones: ['R', '5', '7', '5'],    beats: [1, 1, 1, 1] },
      { tones: ['R', '3', '7', '5'],    beats: [1, 1, 1, 1] },
    ]);
    const lv5Pats = shuffleCopy([
      ['R', '3', '5'],
      ['R', '2', '3'],
      ['R', '5', '3'],
      ['8', '7', '5'],
    ]);
    const lv6Pats = shuffleCopy([
      { style: 'penta_beat2_8th' },
      { style: 'penta_beat3_8th' },
      { style: 'penta_beat4_8th' },
      { style: 'penta_dotted_walk' },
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
          isMute: false,
          midi: clampBassRange(midi, boxLo, boxHi),
        });
      };
      const addMute = (offset, dur, midi) => {
        events.push({
          startBeat: beatStart + offset,
          duration: dur,
          isRest: false,
          isMute: true,
          midi: clampBassRange(midi, boxLo, boxHi),
        });
      };
      const addRest = (offset, dur) => {
        events.push({
          startBeat: beatStart + offset,
          duration: dur,
          isRest: true,
          isMute: false,
          midi: null,
        });
      };

      if (level === 1) {
        const beats = isPrime ? [2, 1, 1] : (slot === 0 ? lv1Bar1 : lv1Bar2);
        let cursor = 0;
        for (const raw of beats) {
          const st = parseRhythmStep(raw);
          if (st.kind === 'rest') addRest(cursor, st.dur);
          else if (st.kind === 'mute') addMute(cursor, st.dur, root);
          else addNote(cursor, st.dur, root);
          cursor += st.dur;
        }
        anchorMidi = root;
      } else if (level === 2) {
        const pat = slot === 0 ? lv2Bar1 : lv2Bar2;
        const voiced = realizeOrderedCell(cur, pat.tones, fretRange, allowedStrings, anchorMidi, !strictBox);
        if (isPrime) {
          addNote(0, 2, voiced[0]);
          addNote(2, 1, voiced[1]);
          addNote(3, 1, voiced[0]);
        } else {
          const barEvents = applyCellToRhythm(voiced, pat.beats, pat.fill || 'ab');
          for (const be of barEvents) {
            events.push({
              startBeat: beatStart + be.offset,
              duration: be.duration,
              isRest: be.isRest,
              isMute: Boolean(be.isMute),
              midi: be.midi,
            });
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
    const diffTag = isBeginner ? '初級' : '中級';
    const labelParts = [diffTag, lvInfo.label];
    if (extraLabel) labelParts.push(extraLabel);
    labelParts.push(`構造[${form.label}]`);
    return {
      events,
      motifLabel: labelParts.join(' ・ '),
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
  // 24 Selectable Keys & Scales (12 Major + 12 Natural Minor)
  // =========================================================================
  const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLAT_NAMES  = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

  const KEY_SCALES = [
    // 12 Major Keys (Circle of Fifths order)
    { id: 'C_maj',  pc: 0,  mode: 'major', keySig: 0,  preferFlat: false, label: 'Cメジャー',   sigText: '調号なし', scaleNotes: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] },
    { id: 'G_maj',  pc: 7,  mode: 'major', keySig: 1,  preferFlat: false, label: 'Gメジャー',   sigText: '♯1',      scaleNotes: ['G', 'A', 'B', 'C', 'D', 'E', 'F♯'] },
    { id: 'D_maj',  pc: 2,  mode: 'major', keySig: 2,  preferFlat: false, label: 'Dメジャー',   sigText: '♯2',      scaleNotes: ['D', 'E', 'F♯', 'G', 'A', 'B', 'C♯'] },
    { id: 'A_maj',  pc: 9,  mode: 'major', keySig: 3,  preferFlat: false, label: 'Aメジャー',   sigText: '♯3',      scaleNotes: ['A', 'B', 'C♯', 'D', 'E', 'F♯', 'G♯'] },
    { id: 'E_maj',  pc: 4,  mode: 'major', keySig: 4,  preferFlat: false, label: 'Eメジャー',   sigText: '♯4',      scaleNotes: ['E', 'F♯', 'G♯', 'A', 'B', 'C♯', 'D♯'] },
    { id: 'B_maj',  pc: 11, mode: 'major', keySig: 5,  preferFlat: false, label: 'Bメジャー',   sigText: '♯5',      scaleNotes: ['B', 'C♯', 'D♯', 'E', 'F♯', 'G♯', 'A♯'] },
    { id: 'Fs_maj', pc: 6,  mode: 'major', keySig: 6,  preferFlat: false, label: 'F♯メジャー',  sigText: '♯6',      scaleNotes: ['F♯', 'G♯', 'A♯', 'B', 'C♯', 'D♯', 'E♯'] },
    { id: 'F_maj',  pc: 5,  mode: 'major', keySig: -1, preferFlat: true,  label: 'Fメジャー',   sigText: '♭1',      scaleNotes: ['F', 'G', 'A', 'B♭', 'C', 'D', 'E'] },
    { id: 'Bb_maj', pc: 10, mode: 'major', keySig: -2, preferFlat: true,  label: 'B♭メジャー',  sigText: '♭2',      scaleNotes: ['B♭', 'C', 'D', 'E♭', 'F', 'G', 'A'] },
    { id: 'Eb_maj', pc: 3,  mode: 'major', keySig: -3, preferFlat: true,  label: 'E♭メジャー',  sigText: '♭3',      scaleNotes: ['E♭', 'F', 'G', 'A♭', 'B♭', 'C', 'D'] },
    { id: 'Ab_maj', pc: 8,  mode: 'major', keySig: -4, preferFlat: true,  label: 'A♭メジャー',  sigText: '♭4',      scaleNotes: ['A♭', 'B♭', 'C', 'D♭', 'E♭', 'F', 'G'] },
    { id: 'Db_maj', pc: 1,  mode: 'major', keySig: -5, preferFlat: true,  label: 'D♭メジャー',  sigText: '♭5',      scaleNotes: ['D♭', 'E♭', 'F', 'G♭', 'A♭', 'B♭', 'C'] },
    // 12 Natural Minor Keys (Relative Minor order)
    { id: 'A_min',  pc: 9,  mode: 'minor', keySig: 0,  preferFlat: false, label: 'Aマイナー',   sigText: '調号なし', scaleNotes: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] },
    { id: 'E_min',  pc: 4,  mode: 'minor', keySig: 1,  preferFlat: false, label: 'Eマイナー',   sigText: '♯1',      scaleNotes: ['E', 'F♯', 'G', 'A', 'B', 'C', 'D'] },
    { id: 'B_min',  pc: 11, mode: 'minor', keySig: 2,  preferFlat: false, label: 'Bマイナー',   sigText: '♯2',      scaleNotes: ['B', 'C♯', 'D', 'E', 'F♯', 'G', 'A'] },
    { id: 'Fs_min', pc: 6,  mode: 'minor', keySig: 3,  preferFlat: false, label: 'F♯マイナー',  sigText: '♯3',      scaleNotes: ['F♯', 'G♯', 'A', 'B', 'C♯', 'D', 'E'] },
    { id: 'Cs_min', pc: 1,  mode: 'minor', keySig: 4,  preferFlat: false, label: 'C♯マイナー',  sigText: '♯4',      scaleNotes: ['C♯', 'D♯', 'E', 'F♯', 'G♯', 'A', 'B'] },
    { id: 'Gs_min', pc: 8,  mode: 'minor', keySig: 5,  preferFlat: false, label: 'G♯マイナー',  sigText: '♯5',      scaleNotes: ['G♯', 'A♯', 'B', 'C♯', 'D♯', 'E', 'F♯'] },
    { id: 'D_min',  pc: 2,  mode: 'minor', keySig: -1, preferFlat: true,  label: 'Dマイナー',   sigText: '♭1',      scaleNotes: ['D', 'E', 'F', 'G', 'A', 'B♭', 'C'] },
    { id: 'G_min',  pc: 7,  mode: 'minor', keySig: -2, preferFlat: true,  label: 'Gマイナー',   sigText: '♭2',      scaleNotes: ['G', 'A', 'B♭', 'C', 'D', 'E♭', 'F'] },
    { id: 'C_min',  pc: 0,  mode: 'minor', keySig: -3, preferFlat: true,  label: 'Cマイナー',   sigText: '♭3',      scaleNotes: ['C', 'D', 'E♭', 'F', 'G', 'A♭', 'B♭'] },
    { id: 'F_min',  pc: 5,  mode: 'minor', keySig: -4, preferFlat: true,  label: 'Fマイナー',   sigText: '♭4',      scaleNotes: ['F', 'G', 'A♭', 'B♭', 'C', 'D♭', 'E♭'] },
    { id: 'Bb_min', pc: 10, mode: 'minor', keySig: -5, preferFlat: true,  label: 'B♭マイナー',  sigText: '♭5',      scaleNotes: ['B♭', 'C', 'D♭', 'E♭', 'F', 'G♭', 'A♭'] },
    { id: 'Eb_min', pc: 3,  mode: 'minor', keySig: -6, preferFlat: true,  label: 'E♭マイナー',  sigText: '♭6',      scaleNotes: ['E♭', 'F', 'G♭', 'A♭', 'B♭', 'C♭', 'D♭'] },
  ];

  function getKeyScaleById(id) {
    return KEY_SCALES.find(k => k.id === id) || KEY_SCALES[0];
  }

  function getKeyScaleBySig(keySig, isMinor = false) {
    const mode = isMinor ? 'minor' : 'major';
    return KEY_SCALES.find(k => k.keySig === keySig && k.mode === mode)
      || KEY_SCALES.find(k => k.keySig === keySig)
      || KEY_SCALES[0];
  }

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

  // Transpose any Jazz progression cleanly to the user's selected key/scale
  function resolveProgressionKey(item, keyScaleId = 'C_maj') {
    const ks = getKeyScaleById(keyScaleId);
    const basePc = item.basePc !== undefined ? item.basePc : 0;
    const shift = ((ks.pc - basePc) % 12 + 12) % 12;

    // For minor-key jazz progressions (e.g. Autumn Leaves in Gm -> target minor key),
    // or major-key progressions (II-V-I, F blues -> target major key), match signature cleanly.
    const isMinorSong = item.baseMode === 'minor';
    const targetKs = isMinorSong
      ? (KEY_SCALES.find(k => k.pc === ks.pc && k.mode === 'minor') || ks)
      : (KEY_SCALES.find(k => k.pc === ks.pc && k.mode === 'major') || ks);

    const chords = shift
      ? item.chords.map(c => transposeChordSymbol(c, shift, targetKs.preferFlat))
      : item.chords.slice();

    return {
      chords,
      keySig: targetKs.keySig,
      preferFlat: targetKs.preferFlat,
      keyScale: targetKs,
      keyLabel: targetKs.label,
      transposedTag: targetKs.label,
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

  // Musically coherent diatonic chord progressions: 4-bar / 8-bar / 12-bar (8+4) / 16-bar (8+8')
  const ROMAN_TEMPLATES = {
    major: {
      bar4: [
        { name: '1-5-6-4 王道',     romans: ['I', 'V', 'VIm', 'IV'] },
        { name: '1-6-4-5 循環',     romans: ['I', 'VIm', 'IV', 'V'] },
        { name: '2-5-1-6 ジャズ系', romans: ['IIm', 'V', 'I', 'VIm'] },
        { name: '4-5-3-6 J-POP定番', romans: ['IV', 'V', 'IIIm', 'VIm'] },
        { name: '1-4-5-1 基本終止', romans: ['I', 'IV', 'V', 'I'] },
        { name: '6-4-1-5 エモ系',   romans: ['VIm', 'IV', 'I', 'V'] },
        { name: '1-3-4-5 上行',     romans: ['I', 'IIIm', 'IV', 'V'] },
      ],
      bar8: [
        { name: 'カノン進行 (8小節)',       romans: ['I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V'] },
        { name: '王道ポップ (8小節)',       romans: ['I', 'V', 'VIm', 'IV', 'I', 'V', 'IV', 'V'] },
        { name: '循環 4+4 (8小節)',         romans: ['I', 'VIm', 'IIm', 'V', 'IIIm', 'VIm', 'IIm', 'V'] },
        { name: '4536→2511 (8小節)',        romans: ['IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'I'] },
        { name: '定番 4+4 (1564→2515)',     romans: ['I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'V'] },
        { name: '定番 4+4 (1645×2変奏)',    romans: ['I', 'VIm', 'IV', 'V', 'I', 'VIm', 'IIm', 'V'] },
      ],
      tail4: [
        { name: '4-5-1-1 終止',     romans: ['IV', 'V', 'I', 'I'] },
        { name: '2-5-1-5 折返し',   romans: ['IIm', 'V', 'I', 'V'] },
        { name: '4-5-3-6 展開',     romans: ['IV', 'V', 'IIIm', 'VIm'] },
        { name: '2-5-1-1 解決',     romans: ['IIm', 'V', 'I', 'I'] },
      ],
      bar16: [
        {
          name: "カノン進行 (8+8')",
          romans: [
            'I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V',
            'I', 'V', 'VIm', 'IIIm', 'IV', 'V', 'I', 'I',
          ],
        },
        {
          name: "王道ポップ (8+8')",
          romans: [
            'I', 'V', 'VIm', 'IV', 'I', 'V', 'IV', 'V',
            'I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: "循環スタンダード (8+8')",
          romans: [
            'I', 'VIm', 'IIm', 'V', 'IIIm', 'VIm', 'IIm', 'V',
            'I', 'VIm', 'IV', 'V', 'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: "J-POP王道 4536 (8+8')",
          romans: [
            'IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'V',
            'IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'I',
          ],
        },
      ],
    },
    minor: {
      bar4: [
        { name: '1m-♭6-♭3-♭7 王道',   romans: ['Im', '♭VI', '♭III', '♭VII'] },
        { name: '1m-4m-♭7-♭3 循環',   romans: ['Im', 'IVm', '♭VII', '♭III'] },
        { name: '1m-♭7-♭6-5m 下降',   romans: ['Im', '♭VII', '♭VI', 'Vm'] },
        { name: '1m-4m-5m-1m 基本',   romans: ['Im', 'IVm', 'Vm', 'Im'] },
        { name: '♭6-♭7-1m-1m 解決',   romans: ['♭VI', '♭VII', 'Im', 'Im'] },
        { name: '1m-♭7-♭6-♭7 往復',   romans: ['Im', '♭VII', '♭VI', '♭VII'] },
      ],
      bar8: [
        { name: '哀愁ポップ (8小節)',       romans: ['Im', '♭VI', '♭III', '♭VII', 'Im', '♭VI', '♭VII', 'Im'] },
        { name: 'マイナー循環 (8小節)',     romans: ['Im', 'IVm', '♭VII', '♭III', '♭VI', 'IVm', 'Vm', 'Im'] },
        { name: '下降ライン (8小節)',       romans: ['Im', '♭VII', '♭VI', '♭VII', 'Im', '♭VII', '♭VI', 'Vm'] },
        { name: 'マイナー 4+4 (8小節)',     romans: ['Im', 'IVm', 'Vm', 'Im', '♭VI', '♭VII', 'Im', 'Vm'] },
      ],
      tail4: [
        { name: '♭6-♭7-1m-1m 終止',   romans: ['♭VI', '♭VII', 'Im', 'Im'] },
        { name: '4m-5m-1m-5m 折返し', romans: ['IVm', 'Vm', 'Im', 'Vm'] },
        { name: '4m-♭7-♭3-♭7 展開',   romans: ['IVm', '♭VII', '♭III', '♭VII'] },
      ],
      bar16: [
        {
          name: "哀愁ポップ (8+8')",
          romans: [
            'Im', '♭VI', '♭III', '♭VII', 'Im', '♭VI', '♭VII', 'Vm',
            'Im', '♭VI', '♭III', '♭VII', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: "マイナー循環 (8+8')",
          romans: [
            'Im', 'IVm', '♭VII', '♭III', '♭VI', 'IVm', 'Vm', 'Vm',
            'Im', 'IVm', '♭VII', '♭III', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: "下降ライン (8+8')",
          romans: [
            'Im', '♭VII', '♭VI', '♭VII', 'Im', '♭VII', '♭VI', 'Vm',
            'Im', '♭VII', '♭VI', 'IVm', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
      ],
    },
  };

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

  function generateOpenStringDrill(item, difficulty = 'beginner') {
    const events = [];
    const isBeginner = difficulty === 'beginner';

    if (item.lockPerMeasure) {
      const poolR = isBeginner ? OPEN_BASIC_RHYTHMS.slice(0, 7) : OPEN_BASIC_RHYTHMS;
      const cyc = nextCyclicItem(`open_basic_${difficulty}`, poolR);
      const r = cyc.item;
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
          const st = parseRhythmStep(raw);
          if (st.kind === 'rest') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
          else if (st.kind === 'mute') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: true, midi });
          else events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: false, midi });
          cursor += st.dur;
        }
      }
      return {
        events,
        subtitle: `${isBeginner ? '初級' : '中級'} ・ #${cyc.num}/${cyc.total} ${r.name} [1111] ・ ${seq.label}`,
      };
    }

    const poolR = isBeginner ? OPEN_MOVE_RHYTHMS.slice(0, 6) : OPEN_MOVE_RHYTHMS;
    const cyc = nextCyclicItem(`open_move_${difficulty}`, poolR);
    const r = cyc.item;
    const rotPool = isBeginner ? OPEN_MOVE_ROTATIONS.slice(0, 5) : OPEN_MOVE_ROTATIONS;
    const rot = pickOne(rotPool);

    for (let m = 0; m < 4; m++) {
      const pair = rot.pairs[m];
      let cursor = 0;
      let noteSlot = 0;
      for (const raw of r.beats) {
        const st = parseRhythmStep(raw);
        if (st.kind === 'rest') {
          events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
        } else {
          const idx = r.slots[noteSlot % r.slots.length];
          events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: st.kind === 'mute', midi: pair[idx] });
          if (st.kind === 'note') noteSlot++;
        }
        cursor += st.dur;
      }
    }

    return {
      events,
      subtitle: `${isBeginner ? '初級' : '中級'} ・ #${cyc.num}/${cyc.total} ${r.name} [1111] ・ ${rot.label}`,
    };
  }

  // =========================================================================
  // Scale & Fretboard Position Mastery Engine (4 / 8 / 12 [8+4] / 16 [8+8'] Bars)
  // Always keeps the user's selected Key & Scale (7 diatonic notes, 0 stray accidentals)
  // and locks notes strictly inside the user's chosen fret position across 0..12F!
  // =========================================================================
  function generateScalePositionDrill(item, keyScaleId = 'C_maj', fretZoneId = '0_4', difficulty = 'beginner') {
    const ks = getKeyScaleById(keyScaleId);
    const isMinor = ks.mode === 'minor';
    const isBeginner = difficulty === 'beginner';
    const numMeasures = item.numMeasures || 4;

    // 1) Resolve User-Selected Fret Position (0-4F / 0-5F / 3-7F / 5-9F / 7-12F / 0-12F)
    const effectiveZoneId = fretZoneId === 'auto' ? (item.defaultFretZone || '0_4') : fretZoneId;
    const zone = getZoneById(effectiveZoneId);
    const isBoxLocked = zone.range !== null;
    const fretRange = isBoxLocked ? zone.range : [0, MAX_FRET];
    const allowedStrings = [0, 1, 2, 3];

    // Collect every playable diatonic note of the selected key inside the selected fret position
    const keyIntervals = isMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const keyScalePcs = new Set(keyIntervals.map(iv => (ks.pc + iv) % 12));
    const playableSet = new Set();
    for (const s of allowedStrings) {
      const open = OPEN_MIDIS[s];
      for (let f = fretRange[0]; f <= fretRange[1]; f++) {
        const m = open + f;
        if (keyScalePcs.has(((m % 12) + 12) % 12)) playableSet.add(m);
      }
    }
    const pool = [...playableSet].sort((a, b) => a - b);

    // 2) Select Musically Coherent Progression for 4 / 8 / 12 (8+4) / 16 (8+8') Bars
    const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
    let romanTemplate, progName;
    if (numMeasures === 4) {
      const p = nextCyclicItem(`prog4_${ks.mode}`, scaleGroup.bar4).item;
      romanTemplate = p.romans.slice();
      progName = p.name;
    } else if (numMeasures === 8) {
      const p = nextCyclicItem(`prog8_${ks.mode}`, scaleGroup.bar8).item;
      romanTemplate = p.romans.slice();
      progName = p.name;
    } else if (numMeasures === 12) {
      const p8 = nextCyclicItem(`prog12a_${ks.mode}`, scaleGroup.bar8).item;
      const p4 = pickOne(scaleGroup.tail4);
      romanTemplate = p8.romans.concat(p4.romans);
      progName = `${p8.name.replace(/ \(8小節\)/, '')} + ${p4.name}`;
    } else {
      const p16 = nextCyclicItem(`prog16_${ks.mode}`, scaleGroup.bar16).item;
      romanTemplate = p16.romans.slice();
      progName = p16.name;
    }

    const chords = romanTemplate.map(r => romanToChordSymbol(r, ks.pc, ks.preferFlat));
    const parsedChords = chords.map(parseChord);

    // 3) Pick Vocabulary & Unified Pitch-Order Motif (Priority #1: Contour Unity!)
    const vocabPool = isBeginner ? VOCABULARIES.slice(0, 2) : VOCABULARIES;
    const vocab = pickOne(vocabPool);
    const primaryMotif = pickOne(vocab.motifs);
    const invertedSeq = primaryMotif.seq.slice().reverse();

    // 4) Choose Rhythm Structure
    //    - Beginner: [1111...] cycling sequentially through BEGINNER_BASS_RHYTHMS (#1/10 -> #10/10)
    //    - Intermediate: Composed 2-bar phrases (TWO_BAR_PHRASES -> [1212...]) or [1111'...]
    let barBeatsList = [];
    let formLabel, rhythmLabel, endInvert = false;
    if (isBeginner) {
      const cyc = nextCyclicItem(`scale_${item.id}_beg`, BEGINNER_BASS_RHYTHMS);
      endInvert = (numMeasures >= 8) && (Math.random() < 0.30);
      formLabel = endInvert ? "1111'" : '1111';
      rhythmLabel = `#${cyc.num}/${cyc.total} ${cyc.item.name}`;
      for (let m = 0; m < numMeasures; m++) barBeatsList.push(cyc.item.beats);
    } else if (Math.random() < 0.68) {
      const twoBar = pickOne(TWO_BAR_PHRASES);
      formLabel = '1212';
      rhythmLabel = twoBar.name;
      for (let m = 0; m < numMeasures; m++) barBeatsList.push(m % 2 === 0 ? twoBar.bar1 : twoBar.bar2);
    } else {
      const cyc = nextCyclicItem(`scale_${item.id}_int`, BEGINNER_BASS_RHYTHMS);
      endInvert = true;
      formLabel = "1111'";
      rhythmLabel = cyc.item.name;
      for (let m = 0; m < numMeasures; m++) barBeatsList.push(cyc.item.beats);
    }

    // 5) Realize Notes strictly inside the selected Key (7 notes) & Fret Position!
    const events = [];
    for (let m = 0; m < numMeasures; m++) {
      const ch = parsedChords[m];
      const pat = barBeatsList[m];
      const isCadenceBar = endInvert && ((m + 1) % 4 === 0);
      const seq = isCadenceBar ? invertedSeq : primaryMotif.seq;
      const orderedNotes = getOrderedChordVocabNotes(ch, vocab.id, pool);
      const len = orderedNotes.length;

      let beatCursor = m * 4;
      let noteSlot = 0;
      let lastMidi = orderedNotes[0];

      for (const raw of pat) {
        const st = parseRhythmStep(raw);
        if (st.kind === 'rest') {
          events.push({ startBeat: beatCursor, duration: st.dur, isRest: true, isMute: false, midi: null });
        } else if (st.kind === 'mute') {
          events.push({ startBeat: beatCursor, duration: st.dur, isRest: false, isMute: true, midi: lastMidi });
        } else {
          const degreeIdx = seq[noteSlot % seq.length];
          const chosen = orderedNotes[degreeIdx % len];
          lastMidi = chosen;
          events.push({ startBeat: beatCursor, duration: st.dur, isRest: false, isMute: false, midi: chosen });
          noteSlot++;
        }
        beatCursor += st.dur;
      }
    }

    const diffTag = isBeginner ? '初級' : '中級';
    return {
      events,
      chords,
      keySig: ks.keySig,
      preferFlat: ks.preferFlat,
      keyScale: ks,
      fretRange,
      fingeringOptions: { allowedStrings, strictFretRange: isBoxLocked },
      subtitle: `${diffTag} ・ ${progName} ・ ${vocab.label}[${primaryMotif.label}] ・ ${rhythmLabel} [${formLabel}] ・ ${zone.label}`,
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

  function generateRootStudy(item, motifCount = 1, keyScaleId = 'C_maj', fretZoneId = 'auto', difficulty = 'beginner') {
    const isBlues = item.studyType === 'blues12';
    const isRootOnlyItem = Boolean(item.rootOnly);
    const effectiveMotif = isRootOnlyItem ? 1 : motifCount;
    const isBeginner = difficulty === 'beginner';
    const zone = getZoneById(fretZoneId);
    const isBoxLocked = zone.range !== null;
    const ks = getKeyScaleById(keyScaleId);

    // 1) User-Selected Key & Chord Progression (NO random key changes during 自動新譜×10!)
    let chords, keySig, preferFlat, keyLabel, romanStr, activeKeyScale;
    if (isBlues) {
      const bluesKs = KEY_SCALES.find(k => k.pc === ks.pc && k.mode === 'major') || ks;
      chords = buildBlues12Chords(bluesKs.pc, bluesKs.preferFlat);
      keySig = bluesKs.keySig;
      preferFlat = bluesKs.preferFlat;
      activeKeyScale = bluesKs;
      const rootName = (bluesKs.preferFlat ? FLAT_NAMES : SHARP_NAMES)[bluesKs.pc];
      keyLabel = `${rootName}7 ブルース`;
      romanStr = '[12小節ブルース]';
    } else {
      const isMinor = ks.mode === 'minor';
      keySig = ks.keySig;
      preferFlat = ks.preferFlat;
      activeKeyScale = ks;
      keyLabel = ks.label;
      const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
      const p = nextCyclicItem(`root4_${ks.mode}`, scaleGroup.bar4).item;
      chords = p.romans.map(rm => romanToChordSymbol(rm, ks.pc, ks.preferFlat));
      romanStr = p.name;
    }

    // 2) Fret Range & String Constraints
    let fretRange, allowedStrings, preferStrings, strictFretRange, zoneTag;
    if (isBoxLocked) {
      fretRange = zone.range;
      allowedStrings = [0, 1, 2, 3];
      preferStrings = null;
      strictFretRange = true;
      zoneTag = zone.label;
    } else if (fretZoneId === '0_12') {
      fretRange = [0, MAX_FRET];
      allowedStrings = [0, 1, 2, 3];
      preferStrings = null;
      strictFretRange = false;
      zoneTag = zone.label;
    } else if (effectiveMotif === 1) {
      fretRange = [0, 7];
      allowedStrings = [2, 3];
      preferStrings = [2, 3];
      strictFretRange = false;
      zoneTag = '3〜4弦限定';
    } else {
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
    const diffTag = isBeginner ? '初級' : '中級';

    // =====================================================================
    // Authentic 12-Bar Blues Generator (Beginner: [1111] unified; Intermediate: 2-bar boogie & turnaround!)
    // =====================================================================
    if (isBlues) {
      let anchorMidi = null;
      if (effectiveMotif === 1) {
        if (isBeginner) {
          const cyc = nextCyclicItem('blues1_beg', BEGINNER_BASS_RHYTHMS);
          for (let m = 0; m < totalBars; m++) {
            const root = isBoxLocked
              ? pickToneInBox(parsedChords[m], 'R', fretRange, allowedStrings, anchorMidi, true)
              : rootMidiForPc(parsedChords[m].pc, 28, 39);
            let cursor = 0;
            for (const raw of cyc.item.beats) {
              const st = parseRhythmStep(raw);
              if (st.kind === 'rest') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
              else if (st.kind === 'mute') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: true, midi: root });
              else events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: false, midi: root });
              cursor += st.dur;
            }
            anchorMidi = root;
          }
          motifDesc = `1音ブルース・#${cyc.num}/${cyc.total} ${cyc.item.name} [1111]`;
        } else {
          const twoBar = pickOne(TWO_BAR_PHRASES);
          for (let m = 0; m < totalBars; m++) {
            const root = isBoxLocked
              ? pickToneInBox(parsedChords[m], 'R', fretRange, allowedStrings, anchorMidi, true)
              : rootMidiForPc(parsedChords[m].pc, 28, 39);
            const pat = (m % 2 === 0) ? twoBar.bar1 : twoBar.bar2;
            let cursor = 0;
            for (const raw of pat) {
              const st = parseRhythmStep(raw);
              if (st.kind === 'rest') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
              else if (st.kind === 'mute') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: true, midi: root });
              else events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: false, midi: root });
              cursor += st.dur;
            }
            anchorMidi = root;
          }
          motifDesc = `1音ブルース・${twoBar.name} [1212]`;
        }
      } else if (effectiveMotif === 2) {
        const bp = pickOne(BLUES_2_PATTERNS);
        for (let m = 0; m < totalBars; m++) {
          const ch = parsedChords[m];
          const isTurnaround = !isBeginner && (m === totalBars - 1);
          const voiced = realizeOrderedCell(ch, bp.tones, fretRange, allowedStrings, anchorMidi, !isBoxLocked);
          const beats = isTurnaround ? [1, 1, 1, 1] : bp.beats;
          const fill = isTurnaround ? 'abab' : bp.fill;
          const barEvents = applyCellToRhythm(voiced, beats, fill);
          for (const be of barEvents) {
            events.push({ startBeat: m * 4 + be.offset, duration: be.duration, isRest: be.isRest, isMute: Boolean(be.isMute), midi: be.midi });
          }
          anchorMidi = voiced[0];
        }
        motifDesc = `2音ブルース・${bp.name} [1111]`;
      } else {
        const poolB = isBeginner
          ? BLUES_CLASSIC_PATTERNS.filter(p => !p.twoBarWhenSameChord)
          : BLUES_CLASSIC_PATTERNS;
        const bp = pickOne(poolB);
        for (let m = 0; m < totalBars; m++) {
          const ch = parsedChords[m];
          const prevSame = m > 0 && chords[m] === chords[m - 1];
          const isTurnaround = !isBeginner && (m === totalBars - 1);
          let stepDef = (bp.twoBarWhenSameChord && prevSame) ? bp.barB : bp.barA;
          if (isTurnaround) {
            stepDef = { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] };
          }
          const voiced = realizeOrderedCell(ch, stepDef.tones, fretRange, allowedStrings, anchorMidi, !isBoxLocked);
          const barEvents = applyCellToRhythm(voiced, stepDef.beats, 'land');
          for (const be of barEvents) {
            events.push({ startBeat: m * 4 + be.offset, duration: be.duration, isRest: be.isRest, isMute: Boolean(be.isMute), midi: be.midi });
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
        keyScale: activeKeyScale,
        fretRange,
        fingeringOptions: { allowedStrings, preferStrings, strictFretRange },
        subtitle: `${diffTag} ・ ${keyLabel} ${romanStr} ・ ${motifDesc} ・ ${zoneTag}`,
      };
    }

    // =====================================================================
    // 3. ルート音のみ (4-Bar Moving 4-Chord Progression in User's Selected Key)
    // =====================================================================
    let barBeatsList, formLabel, rhythmLabel;
    if (isBeginner) {
      const cyc = nextCyclicItem('root_only_beg', BEGINNER_BASS_RHYTHMS);
      formLabel = '1111';
      rhythmLabel = `#${cyc.num}/${cyc.total} ${cyc.item.name}`;
      barBeatsList = [cyc.item.beats, cyc.item.beats, cyc.item.beats, cyc.item.beats];
    } else if (Math.random() < 0.70) {
      const twoBar = pickOne(TWO_BAR_PHRASES);
      formLabel = '1212';
      rhythmLabel = twoBar.name;
      barBeatsList = [twoBar.bar1, twoBar.bar2, twoBar.bar1, twoBar.bar2];
    } else {
      const cyc = nextCyclicItem('root_only_int', BEGINNER_BASS_RHYTHMS);
      formLabel = '1111';
      rhythmLabel = cyc.item.name;
      barBeatsList = [cyc.item.beats, cyc.item.beats, cyc.item.beats, cyc.item.beats];
    }

    for (let m = 0; m < totalBars; m++) {
      const root = isBoxLocked
        ? pickToneInBox(parsedChords[m], 'R', fretRange, allowedStrings, null, true)
        : rootMidiForPc(parsedChords[m].pc, 28, 39);
      const pat = barBeatsList[m % 4];
      let cursor = 0;
      for (const raw of pat) {
        const st = parseRhythmStep(raw);
        if (st.kind === 'rest') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: true, isMute: false, midi: null });
        else if (st.kind === 'mute') events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: true, midi: root });
        else events.push({ startBeat: m * 4 + cursor, duration: st.dur, isRest: false, isMute: false, midi: root });
        cursor += st.dur;
      }
    }
    motifDesc = `${rhythmLabel} [${formLabel}]`;

    return {
      events,
      chords,
      keySig,
      preferFlat,
      keyScale: activeKeyScale,
      fretRange,
      fingeringOptions: { allowedStrings, preferStrings, strictFretRange },
      subtitle: `${diffTag} ・ ${romanStr} ・ ${motifDesc} ・ ${zoneTag}`,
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
          desc: '1小節1弦固定・定番リズム[1111]反復（Open Strings #1〜#3相当）',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: true,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'open_move',
          kind: 'drill',
          label: '2. 開放弦（移弦）',
          desc: '1小節2弦まで・定番リズム[1111]反復で移弦を習得',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: false,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'root_prog_4',
          kind: 'root_study',
          studyType: 'prog4',
          rootOnly: true,
          label: '3. ルート音のみ（4小節）',
          desc: '選んだキーの4小節4コード進行をルート音のみで弾く基礎練習（ポジション選択対応）',
          fretRange: [0, 7],
          defaultMotifCount: 1,
          defaultFretZone: 'auto',
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_4',
          kind: 'scale_drill',
          numMeasures: 4,
          label: '4. 4小節進行（×10連続）',
          desc: '選んだキーの7音を指板ポジション内で習得（自動新譜×10でキー固定ノンストップ連続に最適）',
          fretRange: [0, 4],
          defaultFretZone: '0_4',
          defaultBpm: 78,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_8',
          kind: 'scale_drill',
          numMeasures: 8,
          label: '5. 8小節進行（定番／4+4）',
          desc: 'カノン・王道ポップ・循環など筋の通った8小節進行で選んだキーの指板ポジションを定着',
          fretRange: [0, 4],
          defaultFretZone: '0_4',
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_12',
          kind: 'scale_drill',
          numMeasures: 12,
          label: '6. 12小節進行（8+4）',
          desc: '8小節テーマ＋4小節終止／折り返しの12小節構成で、キーの7音を長めの流れで習得',
          fretRange: [0, 4],
          defaultFretZone: '0_4',
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'blues_12',
          kind: 'root_study',
          studyType: 'blues12',
          label: '7. ブルース進行（12小節）',
          desc: '選んだキーの定番12小節ブルース（1音 / 2音 / ブルース定番＋0〜12Fポジション選択対応）',
          fretRange: [0, 9],
          defaultMotifCount: 3,
          defaultFretZone: 'auto',
          defaultBpm: 88,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_16',
          kind: 'scale_drill',
          numMeasures: 16,
          label: "8. 16小節進行（8+8'）",
          desc: "前半8小節＋展開・解決の後半8'小節の計16小節構成で、選んだキーの指板を実践的に習得",
          fretRange: [0, 4],
          defaultFretZone: '0_4',
          defaultBpm: 82,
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
          label: '枯葉進行（32小節）',
          desc: 'スタンダード定番の4度進行32小節（選んだキーに移調・8小節対称構造×Lv.1〜8）',
          chords: [
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Am7♭5', 'D7', 'Gm7', 'Gm7', 'Cm7', 'F7', 'B♭maj7', 'B♭maj7',
            'Am7♭5', 'D7', 'Gm7', 'C7', 'Am7♭5', 'D7', 'Gm7', 'G7',
          ],
          basePc: 7,
          baseMode: 'minor',
          fretRange: [0, 6],
          defaultFretZone: 'auto',
          defaultLevel: 7,
          defaultBpm: 96,
          keySig: -2,
          preferFlat: true,
        },
        {
          id: 'ii_v_i_16',
          kind: 'progression',
          label: 'II-V-I 循環スタンダード（16小節）',
          desc: 'ジャズの基礎 II-V-I とダイアトニック循環（選んだキーで生成・8小節対称構造×Lv.1〜8）',
          chords: [
            'Dm7', 'G7', 'Cmaj7', 'Cmaj7',
            'Dm7', 'G7', 'Cmaj7', 'Am7',
            'Dm7', 'G7', 'Em7', 'Am7',
            'Dm7', 'G7', 'Cmaj7', 'G7',
          ],
          basePc: 0,
          baseMode: 'major',
          fretRange: [0, 5],
          defaultFretZone: 'auto',
          defaultLevel: 4,
          defaultBpm: 96,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'blues_f',
          kind: 'progression',
          label: 'ジャズブルース（12小節・II-V入り）',
          desc: 'ジャズ定番ブルース進行（選んだキーに移調・II-Vターンアラウンド入り×Lv.1〜8）',
          chords: ['F7', 'B♭7', 'F7', 'F7', 'B♭7', 'B♭7', 'F7', 'D7', 'Gm7', 'C7', 'F7', 'C7'],
          basePc: 5,
          baseMode: 'major',
          fretRange: [0, 5],
          defaultFretZone: 'auto',
          defaultLevel: 4,
          defaultBpm: 92,
          keySig: -1,
          preferFlat: true,
        },
        {
          id: 'high_jazz_8',
          kind: 'progression',
          label: '枯葉進行（前半8小節・ポジション縛り）',
          desc: '3〜7F / 5〜9F / 7〜12F 縛りで8小節対称構造＆モチーフソロを集中的に練習',
          chords: ['Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7'],
          basePc: 7,
          baseMode: 'minor',
          fretRange: [5, 9],
          defaultFretZone: '5_9',
          defaultLevel: 7,
          defaultBpm: 88,
          keySig: -2,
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
    KEY_SCALES,
    getKeyScaleById,
    getKeyScaleBySig,
    THEORY_LEVELS,
    FRET_ZONES,
    getZoneById,
    parseChord,
    computeOptimalFingering,
    generateProgressionEvents,
    generateRootStudy,
    generateOpenStringDrill,
    generateScalePositionDrill,
    buildFixedEvents,
    transposeChordSymbol,
    transposeBars,
    resolveProgressionKey,
  };
})();
