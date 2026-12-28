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

  // Lowest playable root MIDI on a 4-string bass (E1=28 .. D#2=39)
  // E=28(4E0), F=29(4E1), F#=30(4E2), G=31(4E3), Ab=32(4E4),
  // A=33(3A0), Bb=34(3A1), B=35(3A2), C=36(3A3), Db=37(3A4), D=38(3A5), Eb=39(3A6)
  function lowestRootMidi(pc) {
    return 28 + (((pc - 4) % 12 + 12) % 12);
  }

  // Pick a comfortable bass root MIDI (prefer E1=28 .. D#2=39)
  function rootMidiForPc(pc, minMidi = 28, maxMidi = 41) {
    for (let oct = 1; oct <= 3; oct++) {
      const m = (oct + 1) * 12 + pc;
      if (m >= minMidi && m <= maxMidi) return m;
    }
    return lowestRootMidi(pc);
  }

  function clampBassRange(midi, minMidi = 28, maxMidi = 50) {
    let m = midi;
    while (m < minMidi) m += 12;
    while (m > maxMidi) m -= 12;
    return m;
  }

  // Split a measure's chord string into 1 or 2 chords (supports "Cmaj7 A7" or "Cmaj7 → A7")
  function splitMeasureChords(raw) {
    if (!raw) return [];
    return String(raw).trim().split(/(?:→|\s+)/).filter(Boolean);
  }

  // Home root position for a chord on 4-string bass (guitar-style compact chord form anchor)
  // When options.avoidOpenStrings is true (Jazz course), avoid 0F open strings whenever a 1F+ position exists
  // (e.g. A1 = 4th string 5F instead of 3rd string 0F; E1=28 has no 1F+ option so remains 4th string 0F).
  function getChordHomeRootPos(ch, options = {}) {
    const avoidOpen = Boolean(options && options.avoidOpenStrings);
    const rootMidi = lowestRootMidi(ch.pc);
    if (avoidOpen && rootMidi === 33) {
      // A1 on 4th string 5F (avoid 3rd string 0F open string)
      return { stringIdx: 3, fret: 5, rootMidi };
    }
    if (rootMidi <= 32) {
      // E..Ab on 4th string (0..4F)
      return { stringIdx: 3, fret: rootMidi - OPEN_MIDIS[3], rootMidi };
    }
    // A..Eb on 3rd string (0..6F)
    return { stringIdx: 2, fret: rootMidi - OPEN_MIDIS[2], rootMidi };
  }

  // Compute compact guitar-like chord form positions around the lowest root
  // PLUS the equivalent shifted form (+5 frets on the next lower string, where <= maxFret)
  function getChordFormPositions(ch, options = {}) {
    const avoidOpen = Boolean(options && options.avoidOpenStrings);
    const maxFret = (options && options.maxFret) ? options.maxFret : MAX_FRET;
    const home = getChordHomeRootPos(ch, { avoidOpenStrings: avoidOpen });
    const rMidi = home.rootMidi;
    const isSeventh = ch.quality === 'maj7' || ch.quality === 'm7' || ch.quality === '7' || ch.quality === 'm7b5';
    const [i1, i3, i5, i7] = ch.def.seventh;
    const toneSpecs = isSeventh
      ? [
          { off: i1, key: 'R' },
          { off: i3, key: '3' },
          { off: i5, key: '5' },
          { off: i7, key: '7' },
          { off: 12, key: '8' },
        ]
      : [
          { off: i1, key: 'R' },
          { off: i3, key: '3' },
          { off: i5, key: '5' },
          { off: 12, key: '8' },
        ];

    const boxMin = Math.max(avoidOpen ? 1 : 0, home.fret - 1);
    const boxMax = Math.min(maxFret, home.fret + 3);
    const primary = [];
    const seenPrimary = new Set();

    for (const { off, key } of toneSpecs) {
      const midi = rMidi + off;
      const allCands = [];
      for (let s = 0; s < OPEN_MIDIS.length; s++) {
        const f = midi - OPEN_MIDIS[s];
        if (f >= 0 && f <= maxFret) allCands.push({ s, f });
      }
      const frettedCands = avoidOpen ? allCands.filter(c => c.f >= 1) : allCands;
      const evalCands = frettedCands.length > 0 ? frettedCands : allCands;

      let best = null;
      let bestScore = Infinity;
      for (const { s, f } of evalCands) {
        let score = 0;
        if (off === 0 && s === home.stringIdx && f === home.fret) {
          score = -100;
        } else {
          if (f < boxMin) score += (boxMin - f) * 10;
          else if (f > boxMax) score += (f - boxMax) * 10;
          score += Math.abs(f - (home.fret + 1)) * 1.2;
          // Prefer staying on the home string or upper neighboring strings
          if (s > home.stringIdx) score += 6;
        }
        if (score < bestScore) {
          bestScore = score;
          best = {
            stringIdx: s,
            fret: f,
            midi,
            degreeKey: key,
            isRoot: key === 'R',
            isOctaveRoot: key === '8',
          };
        }
      }
      if (best) {
        const k = `${best.stringIdx}:${best.fret}`;
        if (!seenPrimary.has(k)) {
          seenPrimary.add(k);
          primary.push(best);
        }
      }
    }

    // Mirror each position to +5 frets on the next lower (thicker) string (stringIdx + 1, fret + 5)
    const mirror = [];
    const seenMirror = new Set();
    for (const p of primary) {
      const ms = p.stringIdx + 1;
      const mf = p.fret + 5;
      if (ms <= 3 && mf <= maxFret) {
        const k = `${ms}:${mf}`;
        if (!seenPrimary.has(k) && !seenMirror.has(k)) {
          seenMirror.add(k);
          mirror.push({
            stringIdx: ms,
            fret: mf,
            midi: p.midi,
            degreeKey: p.degreeKey,
            isRoot: p.isRoot,
            isOctaveRoot: p.isOctaveRoot,
          });
        }
      }
    }

    // Polygon vertices for geometric chord shape overlay:
    // Triad -> Triangle (R, 3, 5); 7th chord -> Quadrilateral (R, 3, 5, 7)
    const primaryPoly = primary.filter(p => p.degreeKey !== '8');
    const mirrorPoly = [];
    const seenMP = new Set();
    for (const p of primaryPoly) {
      const ms = p.stringIdx + 1;
      const mf = p.fret + 5;
      if (ms <= 3 && mf <= maxFret) {
        const k = `${ms}:${mf}`;
        if (!seenMP.has(k)) {
          seenMP.add(k);
          mirrorPoly.push({ stringIdx: ms, fret: mf, midi: p.midi, degreeKey: p.degreeKey });
        }
      }
    }

    return { home, isSeventh, primary, mirror, primaryPoly, mirrorPoly };
  }

  // Legacy zone helper kept internally for jazz progression bounds
  const FRET_ZONES = [
    { id: 'auto', label: '標準（自動）', range: null },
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

  // Persistent Shuffle-Bag pattern picker (Fisher-Yates + localStorage)
  // Ensures EVERY pattern in a pool (e.g. Beginner #1..14, Inter #15..28, Adv #29..36, Jazz)
  // appears evenly without duplicates before reshuffling, and remembers progress across reloads
  // so 10-round auto-stop never traps users on patterns #1..#10!
  const BAG_STORAGE_KEY = 'bass-roll-pattern-bags-v1';
  const patternBags = (() => {
    try {
      const raw = (typeof localStorage !== 'undefined') ? localStorage.getItem(BAG_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  })();

  function savePatternBags() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(patternBags));
      }
    } catch (_) {}
  }

  function makeShuffledOrder(len, avoidFirst = -1) {
    const arr = Array.from({ length: len }, (_, i) => i);
    for (let i = len - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (len > 1 && avoidFirst >= 0 && arr[0] === avoidFirst) {
      const swapWith = 1 + Math.floor(Math.random() * (len - 1));
      const tmp = arr[0];
      arr[0] = arr[swapWith];
      arr[swapWith] = tmp;
    }
    return arr;
  }

  function nextCyclicItem(key, list) {
    const len = list.length;
    if (len <= 1) return { item: list[0], num: 1, total: len };

    let bag = patternBags[key];
    const isValid = bag
      && Array.isArray(bag.order)
      && bag.order.length === len
      && typeof bag.pos === 'number'
      && bag.pos >= 0
      && bag.pos < len;

    if (!isValid) {
      const prevLast = (bag && typeof bag.lastIdx === 'number') ? bag.lastIdx : -1;
      bag = {
        order: makeShuffledOrder(len, prevLast),
        pos: 0,
        lastIdx: prevLast,
      };
      patternBags[key] = bag;
    }

    const idx = bag.order[bag.pos];
    bag.pos += 1;
    bag.lastIdx = idx;
    if (bag.pos >= len) {
      bag.order = makeShuffledOrder(len, idx);
      bag.pos = 0;
    }
    savePatternBags();
    return { item: list[idx], num: idx + 1, total: len };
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
  function getPositions(midi, maxFret = MAX_FRET) {
    const res = [];
    for (let s = 0; s < OPEN_MIDIS.length; s++) {
      const fret = midi - OPEN_MIDIS[s];
      if (fret >= 0 && fret <= maxFret) {
        res.push({ stringIdx: s, stringNum: s + 1, fret });
      }
    }
    return res;
  }

  function computeOptimalFingering(events, fretRange, options = {}) {
    const [zMin, zMax] = fretRange || [0, 5];
    const maxFret = Math.max(options.maxFret || MAX_FRET, zMax || MAX_FRET);
    const allowedStrings = options.allowedStrings || null;
    const preferStrings = options.preferStrings || null;
    const strictFretRange = Boolean(options.strictFretRange);
    const avoidOpenStrings = Boolean(options.avoidOpenStrings);
    const minDoubleStopFret = options.minDoubleStopFret || 0;
    const doubleStopStrings = options.doubleStopStrings || null;
    const outOfRangeWeight = strictFretRange ? 18.0 : 3.5;

    const noteIndices = [];
    const candLists = [];

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest) continue;
      let all = getPositions(ev.midi, maxFret);
      if (allowedStrings) {
        const filtered = all.filter(p => allowedStrings.includes(p.stringIdx));
        if (filtered.length > 0) all = filtered;
      }
      if (avoidOpenStrings) {
        const fretted = all.filter(p => p.fret >= 1);
        if (fretted.length > 0) all = fretted;
      }
      const primaryCands = all.length > 0 ? all : [{ stringIdx: 3, stringNum: 4, fret: 0 }];

      if (ev.extraNotes && ev.extraNotes.length > 0) {
        // Double-stop / Polyphony: build physically playable multi-string grip candidates!
        const ex = ev.extraNotes[0];
        let exAll = getPositions(ex.midi, maxFret);
        if (allowedStrings) {
          const ef = exAll.filter(p => allowedStrings.includes(p.stringIdx));
          if (ef.length > 0) exAll = ef;
        }
        if (avoidOpenStrings) {
          const efr = exAll.filter(p => p.fret >= 1);
          if (efr.length > 0) exAll = efr;
        }
        if (exAll.length === 0) exAll = [{ stringIdx: 3, stringNum: 4, fret: 0 }];

        const pairs = [];
        for (const pHi of primaryCands) {
          for (const pLo of exAll) {
            if (pHi.stringIdx === pLo.stringIdx) continue; // impossible on same string
            if (doubleStopStrings && (!doubleStopStrings.includes(pHi.stringIdx) || !doubleStopStrings.includes(pLo.stringIdx))) continue;
            const bothFretted = pHi.fret > 0 && pLo.fret > 0;
            const span = bothFretted ? Math.abs(pHi.fret - pLo.fret) : 0;
            if (bothFretted && span > 4) continue; // physically unreachable stretch
            if (minDoubleStopFret > 0 && (pHi.fret === 0 || pLo.fret === 0)) continue; // high-position double-stops never use open strings
            let gripCost = 0;
            if (pLo.stringIdx < pHi.stringIdx) gripCost += 4.5; // prefer lower pitch on thicker string
            if (minDoubleStopFret > 0) {
              if (pHi.fret < minDoubleStopFret) gripCost += (minDoubleStopFret - pHi.fret) * 9.0;
              if (pLo.fret < minDoubleStopFret) gripCost += (minDoubleStopFret - pLo.fret) * 9.0;
            }
            if (bothFretted) {
              gripCost += span * 0.9 + (span === 4 ? 2.5 : 0);
            } else if (pLo.fret === 0) {
              gripCost -= 1.2; // open-string pedal bass is super ergonomic & resonant!
            }
            const anchorFret = pHi.fret > 0 ? pHi.fret : pLo.fret;
            pairs.push({
              stringIdx: pHi.stringIdx,
              stringNum: pHi.stringNum,
              fret: pHi.fret,
              anchorFret,
              gripCost,
              extraPos: [pLo],
            });
          }
        }
        // Fallback if extreme edge case had no pair <= 4 frets
        if (pairs.length === 0) {
          for (const pHi of primaryCands) {
            for (const pLo of exAll) {
              if (pHi.stringIdx !== pLo.stringIdx) {
                pairs.push({
                  stringIdx: pHi.stringIdx,
                  stringNum: pHi.stringNum,
                  fret: pHi.fret,
                  anchorFret: pHi.fret > 0 ? pHi.fret : pLo.fret,
                  gripCost: 10 + Math.abs(pHi.fret - pLo.fret),
                  extraPos: [pLo],
                });
              }
            }
          }
        }
        noteIndices.push(i);
        candLists.push(pairs.length > 0 ? pairs : primaryCands);
      } else {
        noteIndices.push(i);
        candLists.push(primaryCands);
      }
    }
    if (noteIndices.length === 0) return;

    const N = noteIndices.length;
    const dp = Array.from({ length: N }, (_, i) => new Float64Array(candLists[i].length).fill(Infinity));
    const back = Array.from({ length: N }, (_, i) => new Int32Array(candLists[i].length).fill(-1));

    function posPenalty(p, ev) {
      let cost = p.gripCost || 0;
      if (ev && ev.homeFret !== undefined) {
        const boxMin = Math.max(avoidOpenStrings ? 1 : 0, ev.homeFret - 1);
        const boxMax = Math.min(maxFret, ev.homeFret + 3);
        if (ev.isHomeRoot && p.stringIdx === ev.homeStringIdx && p.fret === ev.homeFret) {
          cost -= 6.0;
        } else {
          if (p.fret < boxMin) cost += (boxMin - p.fret) * 4.5;
          else if (p.fret > boxMax) cost += (p.fret - boxMax) * 4.5;
          if (ev.homeStringIdx !== undefined && p.stringIdx > ev.homeStringIdx) {
            cost += 3.0;
          }
        }
      } else {
        if (p.fret < zMin) cost += (zMin - p.fret) * outOfRangeWeight;
        else if (p.fret > zMax) cost += (p.fret - zMax) * outOfRangeWeight;
      }
      if (preferStrings && !preferStrings.includes(p.stringIdx)) {
        cost += 2.4;
      }
      cost += p.fret * 0.08;
      if (p.extraPos) {
        for (const ep of p.extraPos) {
          if (ep.fret > zMax) cost += (ep.fret - zMax) * (outOfRangeWeight * 0.6);
          cost += ep.fret * 0.05;
        }
      }
      return cost;
    }

    const firstEv = events[noteIndices[0]];
    for (let c = 0; c < candLists[0].length; c++) {
      dp[0][c] = posPenalty(candLists[0][c], firstEv);
    }

    for (let i = 1; i < N; i++) {
      const prevCands = candLists[i - 1];
      const curCands = candLists[i];
      const curEv = events[noteIndices[i]];
      for (let c = 0; c < curCands.length; c++) {
        const cur = curCands[c];
        const curAnchor = cur.anchorFret !== undefined ? cur.anchorFret : cur.fret;
        const baseCost = posPenalty(cur, curEv);
        let best = Infinity;
        let bestPrev = 0;
        for (let p = 0; p < prevCands.length; p++) {
          const prev = prevCands[p];
          const prevAnchor = prev.anchorFret !== undefined ? prev.anchorFret : prev.fret;
          const fretDist = (curAnchor === 0 || prevAnchor === 0)
            ? Math.abs(curAnchor - prevAnchor) * 0.35
            : Math.abs(curAnchor - prevAnchor) * 1.25;
          const strDist = Math.abs(cur.stringIdx - prev.stringIdx) * 0.85;
          const shiftPenalty = (curAnchor > 0 && prevAnchor > 0 && Math.abs(curAnchor - prevAnchor) > 4) ? 2.5 : 0;
          // If melody is tied across double-stops, strongly keep the melody finger on the EXACT same string/fret!
          const tieMismatch = (curEv && (curEv.melodyTie || curEv.tieFromPrev) && (cur.stringIdx !== prev.stringIdx || cur.fret !== prev.fret)) ? 24.0 : 0;
          const total = dp[i - 1][p] + baseCost + fretDist + strDist + shiftPenalty + tieMismatch;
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
      if (ev.extraNotes && pos.extraPos) {
        for (let k = 0; k < ev.extraNotes.length && k < pos.extraPos.length; k++) {
          ev.extraNotes[k].stringIdx = pos.extraPos[k].stringIdx;
          ev.extraNotes[k].stringNum = pos.extraPos[k].stringNum;
          ev.extraNotes[k].fret = pos.extraPos[k].fret;
        }
      }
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
    // bars: array of measures, each measure is array of [midiOrArrayOrNull, duration, opts?]
    //   - Single note: [midi, dur, opts?]
    //   - Double-stop / Polyphony: [[lowMidi, highMidi], dur, opts?]
    //   - opts.tie = true ties the entire single note from immediately preceding same pitch
    //   - opts.melodyTie = true keeps upper melody singing seamlessly while bass/harmony note changes!
    const events = [];
    for (let m = 0; m < bars.length; m++) {
      let beat = m * 4;
      for (const entry of bars[m]) {
        const rawMidi = entry[0];
        const dur = entry[1];
        const opts = entry[2] || null;
        if (rawMidi === null) {
          events.push({ startBeat: beat, duration: dur, isRest: true, midi: null, tieFromPrev: false, melodyTie: false, isTriplet: false });
        } else if (Array.isArray(rawMidi)) {
          const sorted = rawMidi.map(v => {
            let s = v;
            while (s < 28) s += 12;
            return s;
          }).sort((a, b) => a - b);
          const highMidi = sorted[sorted.length - 1];
          const extraNotes = sorted.slice(0, -1).map(lm => ({
            midi: lm,
            sustainBeats: (opts && opts.bassSustain) ? opts.bassSustain : dur,
          }));
          const tieFromPrev = Boolean(opts && opts.tie);
          const melodyTie = Boolean(opts && opts.melodyTie);
          const isTriplet = Boolean(opts && opts.triplet);
          events.push({
            startBeat: beat,
            duration: dur,
            isRest: false,
            midi: highMidi,
            extraNotes,
            tieFromPrev,
            melodyTie,
            isTriplet,
          });
        } else {
          let safeMidi = rawMidi;
          while (safeMidi < 28) safeMidi += 12;
          const tieFromPrev = Boolean(opts && opts.tie);
          const melodyTie = Boolean(opts && opts.melodyTie);
          const isTriplet = Boolean(opts && opts.triplet);
          events.push({ startBeat: beat, duration: dur, isRest: false, midi: safeMidi, tieFromPrev, melodyTie, isTriplet });
        }
        beat += dur;
      }
    }
    // Precompute sustainBeats on each attack note by summing any immediately following tied melody notes
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest || ev.tieFromPrev || ev.melodyTie) continue;
      let totalSustain = ev.duration;
      let j = i + 1;
      while (j < events.length && !events[j].isRest && (events[j].tieFromPrev || events[j].melodyTie) && events[j].midi === ev.midi) {
        totalSustain += events[j].duration;
        j++;
      }
      ev.sustainBeats = totalSustain;
      if (ev.extraNotes && ev.extraNotes.length > 0) {
        for (const ex of ev.extraNotes) {
          let exSustain = ex.sustainBeats || ev.duration;
          let k = i + 1;
          while (
            k < events.length
            && !events[k].isRest
            && events[k].tieFromPrev
            && events[k].extraNotes
            && events[k].extraNotes.some(nex => nex.midi === ex.midi)
          ) {
            exSustain += events[k].duration;
            k++;
          }
          ex.sustainBeats = exSustain;
        }
      }
    }
    return events;
  }

  // Helper: convert array of 16 MIDI pitches into 16th-note bar tuples
  function bar16(midis) {
    return midis.map(m => [m, 0.25]);
  }

  // J.S. Bach — Cello Suite No.1 Prelude (BWV 1007) in Original G Major (True Cello Sounding Pitch)
  // Part 1 (Bars 1-21 common): Range D2(38)..E4(64) -> playable cleanly within 0-21F!
  const BACH_PRELUDE_PART1_BARS = [
    bar16([43, 50, 59, 57, 59, 50, 59, 50, 43, 50, 59, 57, 59, 50, 59, 50]), // Bar 1  (G)
    bar16([43, 52, 60, 59, 60, 52, 60, 52, 43, 52, 60, 59, 60, 52, 60, 52]), // Bar 2  (C/G)
    bar16([43, 54, 60, 59, 60, 54, 60, 54, 43, 54, 60, 59, 60, 54, 60, 54]), // Bar 3  (D7/G)
    bar16([43, 55, 59, 57, 59, 55, 59, 55, 43, 55, 59, 57, 59, 55, 59, 54]), // Bar 4  (G)
    bar16([43, 52, 59, 57, 59, 55, 54, 55, 52, 55, 54, 55, 47, 50, 49, 47]), // Bar 5  (Em)
    bar16([49, 55, 57, 55, 57, 55, 57, 55, 49, 55, 57, 55, 57, 55, 57, 55]), // Bar 6  (A7/C#)
    bar16([54, 57, 62, 61, 62, 57, 55, 57, 54, 57, 55, 57, 50, 54, 52, 50]), // Bar 7  (D)
    bar16([40, 47, 55, 54, 55, 47, 55, 47, 40, 47, 55, 54, 55, 47, 55, 47]), // Bar 8  (Em)
    bar16([40, 49, 50, 52, 50, 49, 47, 45, 55, 54, 52, 50, 49, 47, 45, 43]), // Bar 9  (A7)
    bar16([42, 50, 57, 55, 57, 50, 57, 50, 42, 50, 57, 55, 57, 50, 57, 50]), // Bar 10 (D/F#)
    bar16([44, 50, 53, 52, 53, 50, 44, 50, 47, 50, 53, 52, 53, 50, 44, 50]), // Bar 11 (E7/G#)
    bar16([45, 48, 52, 57, 60, 59, 57, 55, 54, 52, 51, 54, 57, 55, 54, 52]), // Bar 12 (Am)
    bar16([39, 47, 54, 52, 54, 47, 54, 47, 39, 47, 54, 52, 54, 47, 54, 47]), // Bar 13 (B7/D#)
    bar16([40, 47, 55, 54, 55, 52, 47, 43, 40, 43, 47, 52, 55, 54, 52, 50]), // Bar 14 (Em)
    bar16([49, 52, 57, 55, 54, 52, 50, 49, 47, 45, 43, 42, 40, 43, 47, 49]), // Bar 15 (A7)
    bar16([38, 45, 54, 52, 54, 45, 54, 45, 38, 45, 54, 52, 54, 45, 54, 45]), // Bar 16 (D)
    bar16([38, 47, 55, 54, 55, 47, 55, 47, 38, 47, 55, 54, 55, 47, 55, 47]), // Bar 17 (G/D)
    bar16([38, 49, 55, 54, 55, 49, 55, 49, 38, 49, 55, 54, 55, 49, 55, 49]), // Bar 18 (A7/D)
    bar16([38, 50, 54, 52, 54, 50, 57, 54, 50, 54, 57, 61, 62, 57, 54, 50]), // Bar 19 (D)
    bar16([38, 47, 52, 55, 59, 57, 55, 54, 52, 55, 59, 62, 61, 59, 57, 55]), // Bar 20 (Em7 → A7)
    bar16([45, 52, 55, 54, 55, 52, 57, 55, 54, 57, 61, 59, 61, 57, 64, 61]), // Bar 21 (A7, peak E4=21F)
  ];

  // ①-A: 22-Bar Edition — resolves cleanly on Dominant D Major at Bar 22 (max 21F!)
  const BACH_PRELUDE_22_BARS = [
    ...BACH_PRELUDE_PART1_BARS,
    [[50, 0.25], [54, 0.25], [57, 0.25], [62, 0.25], [57, 0.25], [54, 0.25], [50, 0.25], [45, 0.25], [38, 2]], // Bar 22 (D cadence)
  ];
  const BACH_PRELUDE_22_CHORDS = [
    'G', 'C/G', 'D7/G', 'G', 'Em', 'A7/C♯', 'D', 'Em',
    'A7', 'D/F♯', 'E7/G♯', 'Am', 'B7/D♯', 'Em', 'A7', 'D',
    'G/D', 'A7/D', 'D', 'Em7 → A7', 'A7', 'D',
  ];

  // ①-B: Full 42-Bar Prelude Edition (24F Bonus) — Bariolage + Chromatic Climax to G4 (67 = 1G 24F) + Final G!
  const BACH_PRELUDE_42_BARS = [
    ...BACH_PRELUDE_PART1_BARS,
    // Bar 22: Dominant D4 fermata arrival + descending scale lead-in to Part 2
    [[50, 0.25], [54, 0.25], [57, 0.25], [62, 0.25], [62, 1], [61, 0.25], [59, 0.25], [57, 0.25], [55, 0.25], [54, 0.25], [52, 0.25], [50, 0.25], [48, 0.25]],
    bar16([47, 50, 53, 55, 53, 52, 50, 48, 47, 43, 48, 52, 55, 53, 52, 50]), // Bar 23 (G7/B → C)
    bar16([36, 43, 52, 50, 52, 43, 52, 43, 36, 43, 52, 50, 52, 43, 52, 43]), // Bar 24 (C, low C2=3A 3F)
    bar16([36, 45, 52, 50, 52, 45, 48, 45, 36, 45, 54, 52, 54, 45, 48, 45]), // Bar 25 (Am/C → D7/C)
    bar16([47, 55, 62, 60, 62, 59, 55, 50, 47, 50, 55, 59, 62, 60, 59, 57]), // Bar 26 (G/B)
    bar16([55, 59, 64, 62, 64, 59, 55, 52, 47, 52, 55, 59, 64, 62, 60, 59]), // Bar 27 (Em)
    bar16([45, 52, 60, 59, 60, 57, 52, 48, 45, 48, 52, 57, 60, 59, 57, 55]), // Bar 28 (Am)
    bar16([54, 57, 62, 60, 59, 57, 55, 54, 52, 50, 48, 47, 45, 43, 42, 40]), // Bar 29 (D7)
    bar16([38, 42, 45, 48, 50, 54, 57, 60, 59, 57, 55, 54, 52, 50, 48, 45]), // Bar 30 (D7)
    bar16([38, 57, 54, 57, 55, 57, 52, 57, 54, 57, 50, 57, 52, 57, 48, 57]), // Bar 31 (D7 Bariolage)
    bar16([50, 57, 54, 57, 55, 57, 59, 57, 60, 57, 59, 57, 55, 57, 54, 57]), // Bar 32 (D7 Bariolage)
    bar16([52, 57, 55, 57, 54, 57, 55, 57, 57, 59, 60, 57, 59, 60, 62, 59]), // Bar 33 (D7 Bariolage)
    bar16([60, 57, 62, 57, 64, 57, 62, 57, 60, 57, 59, 57, 60, 57, 62, 57]), // Bar 34 (D7 Bariolage)
    bar16([64, 57, 62, 57, 60, 57, 59, 57, 55, 57, 54, 57, 52, 57, 50, 57]), // Bar 35 (D7 Bariolage)
    bar16([38, 54, 57, 60, 59, 57, 55, 54, 38, 55, 59, 62, 60, 59, 57, 55]), // Bar 36 (D7 → G/D)
    bar16([38, 57, 60, 59, 60, 57, 54, 57, 38, 58, 61, 59, 61, 58, 55, 58]), // Bar 37 (D7 Chromatic Ascent)
    bar16([38, 59, 62, 60, 62, 59, 55, 59, 38, 60, 63, 61, 63, 60, 57, 60]), // Bar 38 (G/D → D7)
    bar16([38, 59, 64, 62, 64, 59, 55, 59, 38, 60, 65, 64, 65, 60, 57, 60]), // Bar 39 (Em/D → F4=22F)
    bar16([38, 60, 66, 64, 66, 62, 60, 57, 38, 62, 66, 64, 66, 62, 60, 57]), // Bar 40 (D7 → F#4=23F)
    bar16([43, 50, 59, 67, 66, 64, 62, 60, 59, 57, 55, 54, 55, 59, 62, 67]), // Bar 41 (G Climax: G4=1G 24F!)
    [[43, 4]],                                                                // Bar 42 (G Final Resolution!)
  ];
  const BACH_PRELUDE_42_CHORDS = [
    ...BACH_PRELUDE_22_CHORDS,
    'G7/B → C', 'C', 'Am/C → D7/C', 'G/B', 'Em', 'Am', 'D7', 'D7',
    'D7', 'D7', 'D7', 'D7', 'D7', 'D7 → G/D', 'D7', 'G/D → D7',
    'Em/D → D7', 'D7', 'G', 'G',
  ];

  // J.S. Bach — Air on the G String (BWV 1068, Authentic 12-Bar Part 1 = 6 Original Bars × 2!)
  // Transposed to G Major (D2=38 .. E3=52 -> 0F-9F), with barline ties, full 2-bar phrasing & Bar 11 triplet cadence
  const BACH_AIR_BARS = [
    [[47, 4]],                                                                                                                                    // Bar 1  (G):       B2~~~~ (4 beats, tied to Bar 2!)
    [[47, 1, { tie: true }], [52, 0.5], [48, 0.5], [45, 0.5], [43, 0.5], [42, 0.5], [43, 0.5]],                                                   // Bar 2  (Em→A7):   (B2) E3 C3 A2 G2 F#2 G2
    [[42, 3], [42, 0.5, { tie: true }], [40, 0.5]],                                                                                               // Bar 3  (D→A7):    F#2~~~~ (3.5 beats tied) E2 (8th)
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
    [[30, 0.5], [28, 0.5], [26, 0.5], [28, 0.5], [30, 0.5], [31, 0.5], [33, 0.5], [35, 0.5]], // Bar 14 (D):   F#1 E1 D1(->C2 in Cmaj) E1 F#1 G1 A1 B1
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
      measure.map(([midi, dur, opts]) => {
        const shifted = midi === null
          ? null
          : (Array.isArray(midi) ? midi.map(v => v + semitones) : midi + semitones);
        return opts ? [shifted, dur, opts] : [shifted, dur];
      })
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
    'I':    { offset: 0,  qual: '',  qual7: 'maj7' },
    'IIm':  { offset: 2,  qual: 'm', qual7: 'm7' },
    'IIIm': { offset: 4,  qual: 'm', qual7: 'm7' },
    'IV':   { offset: 5,  qual: '',  qual7: 'maj7' },
    'V':    { offset: 7,  qual: '',  qual7: '7' },
    'V7':   { offset: 7,  qual: '7', qual7: '7' },
    'Vm':   { offset: 7,  qual: 'm', qual7: 'm7' },
    'VIm':  { offset: 9,  qual: 'm', qual7: 'm7' },
    'Im':   { offset: 0,  qual: 'm', qual7: 'm7' },
    'IVm':  { offset: 5,  qual: 'm', qual7: 'm7' },
    '♭III': { offset: 3,  qual: '',  qual7: 'maj7' },
    '♭VI':  { offset: 8,  qual: '',  qual7: 'maj7' },
    '♭VII': { offset: 10, qual: '',  qual7: '7' },
  };

  // Musically coherent diatonic chord progressions (ALL degree flows expressed in Roman numerals!)
  const ROMAN_TEMPLATES = {
    major: {
      bar4: [
        { name: 'I-V-VIm-IV 王道',       romans: ['I', 'V', 'VIm', 'IV'] },
        { name: 'I-VIm-IV-V 循環',       romans: ['I', 'VIm', 'IV', 'V'] },
        { name: 'IIm-V-I-VIm ジャズ系',  romans: ['IIm', 'V', 'I', 'VIm'] },
        { name: 'IV-V-IIIm-VIm J-POP定番', romans: ['IV', 'V', 'IIIm', 'VIm'] },
        { name: 'I-IV-V-I 基本終止',     romans: ['I', 'IV', 'V', 'I'] },
        { name: 'VIm-IV-I-V エモ系',     romans: ['VIm', 'IV', 'I', 'V'] },
        { name: 'I-IIIm-IV-V 上行',      romans: ['I', 'IIIm', 'IV', 'V'] },
      ],
      bar8: [
        { name: 'I-V-VIm-IIIm-IV-I-IV-V カノン進行',     romans: ['I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V'] },
        { name: 'I-V-VIm-IV → I-V-IV-V 王道ポップ',     romans: ['I', 'V', 'VIm', 'IV', 'I', 'V', 'IV', 'V'] },
        { name: 'I-VIm-IIm-V → IIIm-VIm-IIm-V 循環',    romans: ['I', 'VIm', 'IIm', 'V', 'IIIm', 'VIm', 'IIm', 'V'] },
        { name: 'IV-V-IIIm-VIm → IIm-V-I-I 展開',       romans: ['IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'I'] },
        { name: 'I-V-VIm-IV → IIm-V-I-V 問答4+4',       romans: ['I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'V'] },
        { name: 'I-VIm-IV-V → I-VIm-IIm-V 循環変奏',    romans: ['I', 'VIm', 'IV', 'V', 'I', 'VIm', 'IIm', 'V'] },
      ],
      bar12: [
        {
          name: 'I-V-VIm-IV → IV-V-I-I 起・承・結（王道ポップ）',
          romans: [
            'I', 'V', 'VIm', 'IV',
            'I', 'V', 'IV', 'V',
            'IV', 'V', 'I', 'I',
          ],
        },
        {
          name: 'IV-V-IIIm-VIm → IIm-V-I-I 起・承・結（J-POP）',
          romans: [
            'IV', 'V', 'IIIm', 'VIm',
            'IV', 'V', 'IIIm', 'VIm',
            'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: 'I-VIm-IIm-V → IV-V-I-I 起・承・結（循環展開）',
          romans: [
            'I', 'VIm', 'IIm', 'V',
            'IIIm', 'VIm', 'IIm', 'V',
            'IV', 'V', 'I', 'I',
          ],
        },
      ],
      tail4: [
        { name: 'IV-V-I-I 終止',      romans: ['IV', 'V', 'I', 'I'] },
        { name: 'IIm-V-I-V 折返し',   romans: ['IIm', 'V', 'I', 'V'] },
        { name: 'IV-V-IIIm-VIm 展開', romans: ['IV', 'V', 'IIIm', 'VIm'] },
        { name: 'IIm-V-I-I 解決',     romans: ['IIm', 'V', 'I', 'I'] },
      ],
      bar16: [
        {
          name: 'ABAC（I-V-VIm-IIIm カノン系）',
          romans: [
            'I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V',
            'I', 'V', 'VIm', 'IIIm', 'IV', 'V', 'I', 'I',
          ],
        },
        {
          name: 'ABAC（I-V-VIm-IV 王道ポップ）',
          romans: [
            'I', 'V', 'VIm', 'IV', 'I', 'V', 'IV', 'V',
            'I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: 'ABAC（I-VIm-IIm-V 循環スタンダード）',
          romans: [
            'I', 'VIm', 'IIm', 'V', 'IIIm', 'VIm', 'IIm', 'V',
            'I', 'VIm', 'IV', 'V', 'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: 'ABAC（IV-V-IIIm-VIm J-POP）',
          romans: [
            'IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'V',
            'IV', 'V', 'IIIm', 'VIm', 'IIm', 'V', 'I', 'I',
          ],
        },
      ],
      bar32: [
        {
          name: 'AABA（I-V-VIm-IV 王道ポップ）',
          romans: [
            'I', 'V', 'VIm', 'IV', 'I', 'V', 'IV', 'V',
            'I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'I',
            'IV', 'V', 'IIIm', 'VIm', 'IV', 'V', 'IIm', 'V',
            'I', 'V', 'VIm', 'IV', 'IIm', 'V', 'I', 'I',
          ],
        },
        {
          name: 'AABA（I-V-VIm-IIIm カノン系）',
          romans: [
            'I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V',
            'I', 'V', 'VIm', 'IIIm', 'IV', 'V', 'I', 'I',
            'VIm', 'IV', 'I', 'V', 'VIm', 'IV', 'IIm', 'V',
            'I', 'V', 'VIm', 'IIIm', 'IV', 'V', 'I', 'I',
          ],
        },
        {
          name: 'AABA（I-VIm-IIm-V 循環スタンダード）',
          romans: [
            'I', 'VIm', 'IIm', 'V', 'IIIm', 'VIm', 'IIm', 'V',
            'I', 'VIm', 'IIm', 'V', 'IIm', 'V', 'I', 'I',
            'IV', 'IV', 'IIIm', 'VIm', 'IIm', 'IIm', 'V', 'V',
            'I', 'VIm', 'IIm', 'V', 'IIm', 'V', 'I', 'I',
          ],
        },
      ],
    },
    minor: {
      bar4: [
        { name: 'Im-♭VI-♭III-♭VII 王道',   romans: ['Im', '♭VI', '♭III', '♭VII'] },
        { name: 'Im-IVm-♭VII-♭III 循環',   romans: ['Im', 'IVm', '♭VII', '♭III'] },
        { name: 'Im-♭VII-♭VI-Vm 下降',     romans: ['Im', '♭VII', '♭VI', 'Vm'] },
        { name: 'Im-IVm-Vm-Im 基本',       romans: ['Im', 'IVm', 'Vm', 'Im'] },
        { name: '♭VI-♭VII-Im-Im 解決',     romans: ['♭VI', '♭VII', 'Im', 'Im'] },
        { name: 'Im-♭VII-♭VI-♭VII 往復',   romans: ['Im', '♭VII', '♭VI', '♭VII'] },
      ],
      bar8: [
        { name: 'Im-♭VI-♭III-♭VII → Im-♭VI-♭VII-Im 哀愁ポップ', romans: ['Im', '♭VI', '♭III', '♭VII', 'Im', '♭VI', '♭VII', 'Im'] },
        { name: 'Im-IVm-♭VII-♭III → ♭VI-IVm-Vm-Im マイナー循環', romans: ['Im', 'IVm', '♭VII', '♭III', '♭VI', 'IVm', 'Vm', 'Im'] },
        { name: 'Im-♭VII-♭VI-♭VII → Im-♭VII-♭VI-Vm 下降ライン', romans: ['Im', '♭VII', '♭VI', '♭VII', 'Im', '♭VII', '♭VI', 'Vm'] },
        { name: 'Im-IVm-Vm-Im → ♭VI-♭VII-Im-Vm マイナー問答',   romans: ['Im', 'IVm', 'Vm', 'Im', '♭VI', '♭VII', 'Im', 'Vm'] },
      ],
      bar12: [
        {
          name: 'Im-♭VI-♭III-♭VII → ♭VI-♭VII-Im-Im 起・承・結（哀愁ポップ）',
          romans: [
            'Im', '♭VI', '♭III', '♭VII',
            'Im', '♭VI', '♭VII', 'Vm',
            '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: 'Im-IVm-♭VII-♭III → ♭VI-♭VII-Im-Im 起・承・結（マイナー循環）',
          romans: [
            'Im', 'IVm', '♭VII', '♭III',
            '♭VI', 'IVm', 'Vm', 'Vm',
            '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
      ],
      tail4: [
        { name: '♭VI-♭VII-Im-Im 終止',   romans: ['♭VI', '♭VII', 'Im', 'Im'] },
        { name: 'IVm-Vm-Im-Vm 折返し',   romans: ['IVm', 'Vm', 'Im', 'Vm'] },
        { name: 'IVm-♭VII-♭III-♭VII 展開', romans: ['IVm', '♭VII', '♭III', '♭VII'] },
      ],
      bar16: [
        {
          name: 'ABAC（Im-♭VI-♭III-♭VII 哀愁ポップ）',
          romans: [
            'Im', '♭VI', '♭III', '♭VII', 'Im', '♭VI', '♭VII', 'Vm',
            'Im', '♭VI', '♭III', '♭VII', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: 'ABAC（Im-IVm-♭VII-♭III マイナー循環）',
          romans: [
            'Im', 'IVm', '♭VII', '♭III', '♭VI', 'IVm', 'Vm', 'Vm',
            'Im', 'IVm', '♭VII', '♭III', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: 'ABAC（Im-♭VII-♭VI-Vm 下降ライン）',
          romans: [
            'Im', '♭VII', '♭VI', '♭VII', 'Im', '♭VII', '♭VI', 'Vm',
            'Im', '♭VII', '♭VI', 'IVm', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
      ],
      bar32: [
        {
          name: 'AABA（Im-♭VI-♭III-♭VII 哀愁ポップ）',
          romans: [
            'Im', '♭VI', '♭III', '♭VII', 'Im', '♭VI', '♭VII', 'Vm',
            'Im', '♭VI', '♭III', '♭VII', '♭VI', '♭VII', 'Im', 'Im',
            'IVm', 'IVm', 'Im', 'Im', '♭VI', '♭III', '♭VII', 'Vm',
            'Im', '♭VI', '♭III', '♭VII', '♭VI', '♭VII', 'Im', 'Im',
          ],
        },
        {
          name: 'AABA（Im-IVm-♭VII-♭III マイナー循環）',
          romans: [
            'Im', 'IVm', '♭VII', '♭III', '♭VI', 'IVm', 'Vm', 'Vm',
            'Im', 'IVm', '♭VII', '♭III', '♭VI', '♭VII', 'Im', 'Im',
            '♭VI', '♭VII', '♭III', '♭III', 'IVm', 'IVm', 'Vm', 'Vm',
            'Im', 'IVm', '♭VII', '♭III', '♭VI', '♭VII', 'Im', 'Im',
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

  function romanToChordSymbol(roman, keyPc, preferFlat, useSeventh = false) {
    const def = ROMAN_MAP[roman] || { offset: 0, qual: '', qual7: 'maj7' };
    const rootPc = (keyPc + def.offset) % 12;
    const rootName = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[rootPc];
    return rootName + (useSeventh ? (def.qual7 ?? def.qual) : def.qual);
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
        subtitle: `${r.name} [1111] ・ ${seq.label}`,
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
      subtitle: `${r.name} [1111] ・ ${rot.label}`,
    };
  }

  // =========================================================================
  // Classic 36 Electric Bass Patterns Database (from siyouhennkou.csv)
  //   - Beginner (初級):     No.1..14  (8-slot, ALWAYS starts on Beat 1 with lowest root R)
  //   - Intermediate (中級): No.15..28 (8/16-slot, rests, syncopation, ghost notes x, 16-beat)
  //   - Advanced (上級):     No.29..36 (16-slot, double ghosts xx, cross-rhythm, 7th/9th/passing p)
  // Degree symbols (1 char = 1 grid slot):
  //   R: lowest root, 8: octave root, 3/5/6/7/9: chord tones/tensions,
  //   p: passing note into next chord's lowest root, _: tie/sustain, 0: rest, x: ghost mute
  // =========================================================================
  const CLASSIC_BASS_PATTERNS = [
    // --- 【初級】No.1〜14 (8枠 / 1拍目頭で必ず最低音 R を発音) ---
    { no: 1,  level: 'beginner',     rhythm: '1_______',         desc: '全音符ルート維持',       variants: ['R_______'] },
    { no: 2,  level: 'beginner',     rhythm: '1___1___',         desc: '2ビート基本',           variants: ['R___R___', 'R___5___', 'R___8___'] },
    { no: 3,  level: 'beginner',     rhythm: '1_1_1_1_',         desc: '4つ打ち基本',           variants: ['R_R_R_R_', 'R_5_R_5_', 'R_3_5_3_'] },
    { no: 4,  level: 'beginner',     rhythm: '11111111',         desc: '8ビート王道',           variants: ['RRRRRRRR', 'RR553355', 'R8R8R8R8'] },
    { no: 5,  level: 'beginner',     rhythm: '1__11___',         desc: 'ポップス8ビート定番',    variants: ['R__RR___', 'R__55___', 'R__58___'] },
    { no: 6,  level: 'beginner',     rhythm: '1__11_1_',         desc: '歌う8ビート定番',       variants: ['R__RR_R_', 'R__55_R_', 'R__35_3_'] },
    { no: 7,  level: 'beginner',     rhythm: '1__1111_',         desc: '2拍裏ドライブ',         variants: ['R__RRRR_', 'R__R353_', 'R__8753_'] },
    { no: 8,  level: 'beginner',     rhythm: '1_1_1__1',         desc: '4拍目裏ピックアップ',    variants: ['R_R_R__R', 'R_5_R__5', 'R_3_5__p'] },
    { no: 9,  level: 'beginner',     rhythm: '111_111_',         desc: '2拍単位リフ反復',       variants: ['RRR_RRR_', 'RR5_RR5_', 'R35_R35_'] },
    { no: 10, level: 'beginner',     rhythm: '1_111_11',         desc: 'スネア裏跳ね感',        variants: ['R_RRR_RR', 'R_R5R_R5', 'R_358_53'] },
    { no: 11, level: 'beginner',     rhythm: '1__1__1_',         desc: '3-3-2王道8ビートシンコペ', variants: ['R__R__R_', 'R__5__5_', 'R__3__5_'] },
    { no: 12, level: 'beginner',     rhythm: '1__01___',         desc: '休符キレ8ビート',       variants: ['R__0R___', 'R__05___', 'R__08___'] },
    { no: 13, level: 'beginner',     rhythm: '1_0_1_0_',         desc: 'スタッカート4分',       variants: ['R_0_R_0_', 'R_0_5_0_', 'R_0_8_0_'] },
    { no: 14, level: 'beginner',     rhythm: '10101010',         desc: 'スタッカート8ビート',    variants: ['R0R0R0R0', 'R050R050', 'R080R080'] },

    // --- 【中級】No.15〜28 (頭休符・シンコペーション・ゴースト・16ビート導入) ---
    { no: 15, level: 'intermediate', rhythm: '1__x1___',         desc: 'ゴースト跳躍8ビート',    variants: ['R__xR___', 'R__x5___', 'R__x8___'] },
    { no: 16, level: 'intermediate', rhythm: '1_x11_x1',         desc: 'ソウル系ゴースト',      variants: ['R_xRR_xR', 'R_xR5_x5', 'R_x85_x3'] },
    { no: 17, level: 'intermediate', rhythm: '01010101',         desc: 'レゲエ／スカ裏打ち',     variants: ['0R0R0R0R', '0R050R05', '0R030503'] },
    { no: 18, level: 'intermediate', rhythm: '0_1_0_1_',         desc: '2・4拍バックビート',    variants: ['0_R_0_R_', '0_R_0_5_', '0_R_0_8_'] },
    { no: 19, level: 'intermediate', rhythm: '011_011_',         desc: '裏拍R&B／ポップス',     variants: ['0RR_0RR_', '0R5_0R5_', '0R3_053_'] },
    { no: 20, level: 'intermediate', rhythm: '___11__^',         desc: '4拍裏食い定番（2ビート系）', variants: ['___RR__^', '___R5__^', '___R8__^'] },
    { no: 21, level: 'intermediate', rhythm: '__01_1_^',         desc: '4拍裏食い＋裏拍シンコペ',   variants: ['__0R_5_^', '__05_3_^', '__0R_8_^'] },
    { no: 22, level: 'intermediate', rhythm: '1__1_11_',         desc: '3拍頭跨ぎシンコペ',     variants: ['R__R_RR_', 'R__5_3R_', 'R__8_75_'] },
    { no: 23, level: 'intermediate', rhythm: '1___1_1_1___1_1_', desc: '16ビート基本形',        variants: ['R___R_R_R___R_R_', 'R___R_5_R___R_5_', 'R___R_8_R___5_3_'] },
    { no: 24, level: 'intermediate', rhythm: '1__1__1_1__1__1_', desc: '3-3-2現代ポップス',     variants: ['R__R__R_R__R__R_', 'R__R__5_R__R__5_', 'R__5__8_R__5__3_'] },
    { no: 25, level: 'intermediate', rhythm: '1___1__1__1_1___', desc: 'ソウル定番16ビート食い', variants: ['R___R__R__R_R___', 'R___5__8__5_R___', 'R___R__5__3_5___'] },
    { no: 26, level: 'intermediate', rhythm: '1_x1__1_1_x1__1_', desc: 'ファンク定番ゴースト',   variants: ['R_xR__R_R_xR__R_', 'R_x8__5_R_x8__5_', 'R_xR__5_R_x3__5_'] },
    { no: 27, level: 'intermediate', rhythm: '10_1__1_10_1__1_', desc: 'タイト・ファンク',      variants: ['R0_R__R_R0_R__R_', 'R0_8__5_R0_8__5_', 'R0_R__5_R0_7__8_'] },
    { no: 28, level: 'intermediate', rhythm: '0_1_1_1_0_1_1_1_', desc: '1・3拍頭抜き16ビート',   variants: ['0_R_R_R_0_R_R_R_', '0_R_3_5_0_R_3_5_', '0_R_5_8_0_8_5_3_'] },

    // --- 【上級】No.29〜36 (すべて16枠 / 2連ゴースト・クロスリズム・7th/9th/経過音) ---
    { no: 29, level: 'advanced',     rhythm: '1_xx1_1_0_xx1_1_', desc: '2連ゴースト・スラップ系', variants: ['R_xx8_5_0_xx8_5_', 'R_xxR_7_0_xx8_7_', 'R_xx5_3_0_xx5_R_'] },
    { no: 30, level: 'advanced',     rhythm: '1___1_x1__1_1_1_', desc: '3拍頭食い込み16ビート',  variants: ['R___R_x5__R_5_3_', 'R___5_x8__7_5_3_', 'R___R_x8__5_7_8_'] },
    { no: 31, level: 'advanced',     rhythm: '1001_1001001_100', desc: '16分休符ブツ切りファンク', variants: ['R00R_500R008_500', 'R008_700R005_300', 'R00R_R005003_R00'] },
    { no: 32, level: 'advanced',     rhythm: '1_0_011_1_0_011_', desc: '16分裏ピックアップ・ファンク', variants: ['R_0_0R5_R_0_058_', 'R_0_0R3_R_0_053_', 'R_0_087_R_0_053_'] },
    { no: 33, level: 'advanced',     rhythm: '1__1__1__1__1_1_', desc: '3-3-3-3-2-2クロスリズム', variants: ['R__5__8__5__3_R_', 'R__R__5__5__7_8_', 'R__3__5__7__8_5_'] },
    { no: 34, level: 'advanced',     rhythm: '1_x1__x11_x1__x1', desc: 'ゴースト主導ファンク',    variants: ['R_xR__x5R_x8__x5', 'R_x5__x78_x5__x3', 'R_xR__x5R_x7__x8'] },
    { no: 35, level: 'advanced',     rhythm: '1_____1_0_1_1_1_', desc: 'ネオソウル／R&Bポケット', variants: ['R_____8_0_7_5_3_', 'R_____5_0_3_5_R_', 'R_____R_0_5_7_9_'] },
    { no: 36, level: 'advanced',     rhythm: '1_x11_0_1_x11_1_', desc: 'タイト・ゴースト・ファンク', variants: ['R_x58_0_R_x53_5_', 'R_x87_0_R_x75_3_', 'R_x35_0_R_x57_8_'] },
  ];

  // Split any duration (in beats) into clean standard notation durations (4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25)
  const STANDARD_DURS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
  function splitDurationToStandard(dur) {
    const out = [];
    let rem = Math.round(dur * 4) / 4;
    while (rem > 0.001) {
      let picked = 0.25;
      for (const sd of STANDARD_DURS) {
        if (sd <= rem + 0.001) {
          picked = sd;
          break;
        }
      }
      out.push(picked);
      rem = Math.round((rem - picked) * 4) / 4;
    }
    return out;
  }

  function patternUsesSeventh(patternStr) {
    return patternStr.includes('7') || patternStr.includes('9');
  }

  function resolveDegreeSymbolToMidi(sym, ch, nextCh, prevMidi) {
    const rMidi = lowestRootMidi(ch.pc);
    if (sym === 'R') return rMidi;
    if (sym === '8') return rMidi + 12;
    if (sym === '3') return rMidi + ch.def.triad[1];
    if (sym === '5') return rMidi + ch.def.triad[2];
    if (sym === '6') return rMidi + 9;
    if (sym === '7') return rMidi + ch.def.seventh[3];
    if (sym === '9') {
      // Respect chord scale's diatonic 2nd/9th: e.g. m7b5 (IIm7b5 in minor) uses diatonic b9 (+13, e.g. Eb on Dm7b5 in Cm)
      // instead of clashing natural 9 (+14, E natural), while maj7/m7/7 keep natural 9 (+14).
      const secondSemi = (ch.def && ch.def.scale && ch.def.scale[1] !== undefined) ? ch.def.scale[1] : 2;
      return Math.min(55, rMidi + 12 + secondSemi);
    }
    if (sym === 'p') {
      const nextR = nextCh ? lowestRootMidi(nextCh.pc) : rMidi;
      const ref = prevMidi !== null ? prevMidi : rMidi;
      if (ref < nextR - 1) return Math.max(28, nextR - 1);
      if (ref > nextR + 1) return Math.min(55, nextR + 1);
      return nextR > 28 ? nextR - 1 : nextR + 1;
    }
    return rMidi;
  }

  // Realize a Classic Bass Pattern string (8-slot or 16-slot) across a sequence of parsed chords
  // with exact lowest-root anchor, home chord-form metadata, and seamless barline anticipation ties!
  function realizeClassicPatternForChords(parsedChords, patternStr) {
    const slots = patternStr.length; // 8 or 16
    const stepDur = 4 / slots; // 0.5 or 0.25
    const totalBars = parsedChords.length;

    // 1) Parse raw grid tokens into per-bar raw items (preserving leading '_' length)
    const rawBars = [];
    for (let m = 0; m < totalBars; m++) {
      const ch = parsedChords[m];
      const nextCh = parsedChords[(m + 1) % totalBars];
      const home = getChordHomeRootPos(ch);
      const rMidi = home.rootMidi;
      const items = [];

      let i = 0;
      let prevMidi = rMidi;
      while (i < slots) {
        const chSym = patternStr[i];
        if (chSym === '_') {
          // Leading sustain/tie from previous bar
          let j = i + 1;
          while (j < slots && patternStr[j] === '_') j++;
          items.push({
            kind: 'leadTie',
            startOffset: i * stepDur,
            dur: (j - i) * stepDur,
            midi: rMidi,
            isHomeRoot: true,
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
          i = j;
        } else if (chSym === '0') {
          let j = i + 1;
          while (j < slots && (patternStr[j] === '0' || patternStr[j] === '_')) j++;
          items.push({
            kind: 'rest',
            startOffset: i * stepDur,
            dur: (j - i) * stepDur,
          });
          i = j;
        } else if (chSym === 'x') {
          items.push({
            kind: 'mute',
            startOffset: i * stepDur,
            dur: stepDur,
            midi: prevMidi,
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
          i += 1;
        } else if (chSym === '^') {
          // Explicit barline anticipation ("4拍裏食い"):
          // On bars before the final bar, anticipate the NEXT chord's lowest root R so it ties cleanly into Beat 1 of bar m+1!
          // On the final bar of the phrase, resolve cleanly on the current bar's chord tone (sustain previous note if possible)
          let j = i + 1;
          while (j < slots && patternStr[j] === '_') j++;
          const dur = (j - i) * stepDur;
          if (m < totalBars - 1) {
            const nextHome = getChordHomeRootPos(parsedChords[m + 1]);
            prevMidi = nextHome.rootMidi;
            items.push({
              kind: 'note',
              isAnticipation: true,
              startOffset: i * stepDur,
              dur,
              midi: nextHome.rootMidi,
              isHomeRoot: true,
              homeFret: nextHome.fret,
              homeStringIdx: nextHome.stringIdx,
            });
          } else if (items.length > 0 && items[items.length - 1].kind === 'note') {
            items[items.length - 1].dur = Math.round((items[items.length - 1].dur + dur) * 4) / 4;
          } else {
            items.push({
              kind: 'note',
              startOffset: i * stepDur,
              dur,
              midi: rMidi,
              isHomeRoot: true,
              homeFret: home.fret,
              homeStringIdx: home.stringIdx,
            });
          }
          i = j;
        } else {
          let j = i + 1;
          while (j < slots && patternStr[j] === '_') j++;
          const midi = resolveDegreeSymbolToMidi(chSym, ch, nextCh, prevMidi);
          prevMidi = midi;
          items.push({
            kind: 'note',
            startOffset: i * stepDur,
            dur: (j - i) * stepDur,
            midi,
            isHomeRoot: chSym === 'R',
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
          i = j;
        }
      }
      rawBars.push(items);
    }

    // 2) Connect leading '_' (barline anticipation) cleanly:
    //    - Bar 1 (m === 0) ALWAYS starts solidly on Beat 1 with Bar 1's own lowest root R (never an awkward leading rest!)
    //    - Bar 2+ (m >= 1) ties seamlessly from Bar m-1's anticipated nextR ('^' or split final slot)
    for (let m = 0; m < totalBars; m++) {
      const curItems = rawBars[m];
      if (curItems.length === 0 || curItems[0].kind !== 'leadTie') continue;
      const curHome = getChordHomeRootPos(parsedChords[m]);
      const nextR = curHome.rootMidi;
      if (m === 0) {
        // First bar of score: ALWAYS anchor solidly on Beat 1 with Bar 1's lowest root R!
        curItems[0] = {
          kind: 'note',
          startOffset: 0,
          dur: curItems[0].dur,
          midi: nextR,
          tieFromPrev: false,
          isHomeRoot: true,
          homeFret: curHome.fret,
          homeStringIdx: curHome.stringIdx,
        };
        continue;
      }
      const prevItems = rawBars[m - 1];
      const prevLast = prevItems[prevItems.length - 1];

      if (prevLast && prevLast.kind === 'note' && prevLast.isAnticipation) {
        // Clean textbook barline anticipation: previous bar's Beat 4& already played nextR -> tie directly!
        curItems[0].kind = 'note';
        curItems[0].midi = nextR;
        curItems[0].isHomeRoot = true;
        curItems[0].homeFret = curHome.fret;
        curItems[0].homeStringIdx = curHome.stringIdx;
        curItems[0].tieFromPrev = true;
      } else if (prevLast && prevLast.kind === 'note' && prevLast.dur >= stepDur * 2 - 0.001) {
        // Fallback: split final 1 slot of previous bar as an anticipated lowest root R tied into this bar
        prevLast.dur = Math.round((prevLast.dur - stepDur) * 4) / 4;
        prevItems.push({
          kind: 'note',
          startOffset: Math.round((4 - stepDur) * 4) / 4,
          dur: stepDur,
          midi: nextR,
          isHomeRoot: true,
          homeFret: curHome.fret,
          homeStringIdx: curHome.stringIdx,
        });
        curItems[0].kind = 'note';
        curItems[0].midi = nextR;
        curItems[0].tieFromPrev = true;
      } else {
        // Never tie a mismatched chord tone across a barline; attack current root cleanly on Beat 1
        curItems[0] = {
          kind: 'note',
          startOffset: 0,
          dur: curItems[0].dur,
          midi: nextR,
          tieFromPrev: false,
          isHomeRoot: true,
          homeFret: curHome.fret,
          homeStringIdx: curHome.stringIdx,
        };
      }
    }

    // 3) Emit standardized notation events with clean split durations & sustainBeats for ties
    const events = [];
    for (let m = 0; m < totalBars; m++) {
      const barStart = m * 4;
      for (const it of rawBars[m]) {
        const chunks = splitDurationToStandard(it.dur);
        let offset = it.startOffset;
        for (let ci = 0; ci < chunks.length; ci++) {
          const d = chunks[ci];
          if (it.kind === 'rest') {
            events.push({
              startBeat: barStart + offset,
              duration: d,
              isRest: true,
              isMute: false,
              midi: null,
            });
          } else if (it.kind === 'mute') {
            events.push({
              startBeat: barStart + offset,
              duration: d,
              isRest: false,
              isMute: true,
              midi: it.midi,
              homeFret: it.homeFret,
              homeStringIdx: it.homeStringIdx,
            });
          } else {
            events.push({
              startBeat: barStart + offset,
              duration: d,
              isRest: false,
              isMute: false,
              midi: it.midi,
              tieFromPrev: (ci > 0) || Boolean(it.tieFromPrev),
              isHomeRoot: Boolean(it.isHomeRoot),
              homeFret: it.homeFret,
              homeStringIdx: it.homeStringIdx,
            });
          }
          offset += d;
        }
      }
    }

    // Compute combined sustainBeats on the head of every tie chain for smooth Web Audio sustain
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest || ev.isMute || ev.tieFromPrev) continue;
      let totalSus = ev.duration;
      let j = i + 1;
      while (j < events.length && events[j].tieFromPrev && events[j].midi === ev.midi) {
        totalSus += events[j].duration;
        j++;
      }
      ev.sustainBeats = totalSus;
    }

    return events;
  }

  // Convert any classic pattern into a Root-Only version (for 3. ルート音のみ)
  function toRootOnlyPattern(patternStr) {
    return patternStr.replace(/[356789p]/g, 'R');
  }

  // =========================================================================
  // Jazz Walking Bass Engine (Curriculum-Aligned Single-Focus Architecture!)
  //   - Strict separation of concepts: NEVER mixes chromatic approaches with 9th/tensions
  //   - Supports 3 difficulty tiers x independent single-focus themes:
  //       Beginner:     beg_root / beg_r5 / beg_r58 / beg_ct
  //       Intermediate: int_arp / int_guide / int_chrom4 (4/4) / int_chrom8 (8/8 & Enclosures) / int_scale
  //       Advanced:     adv_tension9 / adv_locrian2 / adv_altered / adv_tritone / adv_dim / adv_motif
  //   - Weighted chromatic approach pools matching real-world jazz frequencies (★5..★3)
  //   - Enforces avoidOpenStrings: true (1F+ fretted positions preferred)
  // =========================================================================
  const JAZZ_FOCUS_THEMES = {
    beginner: [
      { id: 'beg_root', label: 'ルート弾き（4ビート／2フィール）' },
      { id: 'beg_r5',   label: 'ルート＋5度' },
      { id: 'beg_r58',  label: 'ルート＋5度＋オクターブ' },
      { id: 'beg_ct',   label: 'コードトーン基礎（1・3・5・7）' },
    ],
    intermediate: [
      { id: 'int_arp',    label: 'アルペジオ（1・3・5・7）' },
      { id: 'int_guide',  label: 'ガイドトーン（3rd・7th連結）' },
      { id: 'int_chrom4', label: 'クロマチック（4分音符 4/4）' },
      { id: 'int_chrom8', label: 'クロマチック＆囲い込み（8分音符 8/8）' },
      { id: 'int_scale',  label: 'コードスケール（Dorian/Mixolydian/Locrian）' },
    ],
    advanced: [
      { id: 'adv_tension9', label: 'テンション（ダイアトニック 9th）' },
      { id: 'adv_locrian2', label: 'ロクリアン♮2（m7♭5上で♮9th）' },
      { id: 'adv_altered',  label: 'オルタード（V7上で♭9・♯9・♭13）' },
      { id: 'adv_tritone',  label: 'トライトーンサブ（裏コード代理）' },
      { id: 'adv_dim',      label: 'ディミニッシュアプローチ' },
      { id: 'adv_motif',    label: 'モチーフ展開（音程動機の反復）' },
    ],
  };

  function getAllJazzFocusThemes() {
    return [
      ...JAZZ_FOCUS_THEMES.beginner,
      ...JAZZ_FOCUS_THEMES.intermediate,
      ...JAZZ_FOCUS_THEMES.advanced,
    ];
  }

  function resolveAnyJazzFocus(focusId = null, fallbackDifficulty = 'beginner') {
    const all = getAllJazzFocusThemes();
    if (focusId && all.some(t => t.id === focusId)) return focusId;
    return getDefaultJazzFocus(fallbackDifficulty);
  }

  function getDefaultJazzFocus(difficulty = 'beginner') {
    const list = JAZZ_FOCUS_THEMES[difficulty] || JAZZ_FOCUS_THEMES.beginner;
    return list[0].id;
  }

  function resolveJazzFocus(difficulty = 'beginner', focusId = null) {
    const all = getAllJazzFocusThemes();
    if (focusId && all.some(t => t.id === focusId)) return focusId;
    const list = JAZZ_FOCUS_THEMES[difficulty] || JAZZ_FOCUS_THEMES.beginner;
    return list[0].id;
  }

  // Backward-compatible pattern tables (pure single-focus per theme!)
  const JAZZ_WALKING_PATTERNS = {
    beginner: [
      { id: 'j_beg_1', name: '全音符ルート',        bar4: 'R_______', bar2: 'R___' },
      { id: 'j_beg_2', name: '2ビート (R-5)',       bar4: 'R___5___', bar2: 'R_5_' },
      { id: 'j_beg_3', name: '2ビート (R-3)',       bar4: 'R___3___', bar2: 'R_3_' },
      { id: 'j_beg_4', name: '4つ打ち (R-3-5-3)',   bar4: 'R_3_5_3_', bar2: 'R_3_' },
      { id: 'j_beg_5', name: '4つ打ち (R-5-3-5)',   bar4: 'R_5_3_5_', bar2: 'R_5_' },
    ],
    intermediate: [
      { id: 'j_int_1', name: 'アルペジオ (R-3-5-7)',   bar4: 'R_3_5_7_', bar2: 'R_3_' },
      { id: 'j_int_2', name: 'アルペジオ (R-5-8-7)',   bar4: 'R_5_8_7_', bar2: 'R_5_' },
      { id: 'j_int_3', name: 'アルペジオ (R-7-5-3)',   bar4: 'R_7_5_3_', bar2: 'R_7_' },
      { id: 'j_int_4', name: 'アルペジオ (R-8-7-5)',   bar4: 'R_8_7_5_', bar2: 'R_7_' },
      { id: 'j_int_5', name: 'アルペジオ (R-3-7-5)',   bar4: 'R_3_7_5_', bar2: 'R_3_' },
    ],
    advanced: [
      { id: 'j_adv_1', name: '9thウォーキング (R-9-3-5)', bar4: 'R_9_3_5_', bar2: 'R_9_' },
      { id: 'j_adv_2', name: '9thウォーキング (R-3-5-9)', bar4: 'R_3_5_9_', bar2: 'R_3_' },
      { id: 'j_adv_3', name: '9thウォーキング (R-9-8-5)', bar4: 'R_9_8_5_', bar2: 'R_9_' },
      { id: 'j_adv_4', name: '9thウォーキング (R-5-9-8)', bar4: 'R_5_9_8_', bar2: 'R_5_' },
    ],
  };

  const JAZZ_THEME_PATTERNS = {
    beg_root: [
      { id: 'br_1', name: '全音符ルート (4拍)',      bar4: 'R_______', bar2: 'R___' },
      { id: 'br_2', name: '2フィール・ルート (2+2)', bar4: 'R___R___', bar2: 'R___' },
      { id: 'br_3', name: '4ビート・ルート連打',     bar4: 'R_R_R_R_', bar2: 'R_R_' },
    ],
    beg_r5: [
      { id: 'br5_1', name: '2フィール (R-5)',       bar4: 'R___5___', bar2: 'R_5_' },
      { id: 'br5_2', name: '4ビート (R-5-R-5)',     bar4: 'R_5_R_5_', bar2: 'R_5_' },
      { id: 'br5_3', name: '4ビート (R-R-5-5)',     bar4: 'R_R_5_5_', bar2: 'R_5_' },
      { id: 'br5_4', name: '4ビート (R-5-5-5)',     bar4: 'R___R_5_', bar2: 'R_5_' },
    ],
    beg_r58: [
      { id: 'br58_1', name: 'R-5-8-5 上下',         bar4: 'R_5_8_5_', bar2: 'R_5_' },
      { id: 'br58_2', name: 'R-R-5-8 上行',         bar4: 'R___5_8_', bar2: 'R_8_' },
      { id: 'br58_3', name: 'R-8-5-8 オクターブ',   bar4: 'R_8_5_8_', bar2: 'R_8_' },
      { id: 'br58_4', name: 'R-5-R-8 展開',         bar4: 'R_5_R_8_', bar2: 'R_5_' },
    ],
    beg_ct: [
      { id: 'bct_1', name: '1-3-5-3 基本トライアド', bar4: 'R_3_5_3_', bar2: 'R_3_' },
      { id: 'bct_2', name: '1-5-3-5 入れ替え',       bar4: 'R_5_3_5_', bar2: 'R_5_' },
      { id: 'bct_3', name: '1-3-5-7 セブンス上行',   bar4: 'R_3_5_7_', bar2: 'R_3_' },
      { id: 'bct_4', name: '1-3-5-8 オクターブ到達', bar4: 'R_3_5_8_', bar2: 'R_5_' },
    ],
    int_arp: JAZZ_WALKING_PATTERNS.intermediate,
    int_guide: [
      { id: 'ig_1', name: 'ガイドトーン (R-3-7-3)', bar4: 'R_3_7_3_', bar2: 'R_3_' },
      { id: 'ig_2', name: 'ガイドトーン (R-7-3-7)', bar4: 'R_7_3_7_', bar2: 'R_7_' },
      { id: 'ig_3', name: 'ガイドトーン (R-3-5-7)', bar4: 'R_3_5_7_', bar2: 'R_3_' },
      { id: 'ig_4', name: 'ガイドトーン (R-7-5-3)', bar4: 'R_7_5_3_', bar2: 'R_7_' },
    ],
    adv_tension9: JAZZ_WALKING_PATTERNS.advanced,
    adv_motif: [
      { id: 'am_1', name: 'モチーフ (R-3-5-6 推進)',   bar4: 'R_3_5_6_', bar2: 'R_3_' },
      { id: 'am_2', name: 'モチーフ (R-5-3-7 跳躍)',   bar4: 'R_5_3_7_', bar2: 'R_5_' },
      { id: 'am_3', name: 'モチーフ (R-8-5-3 下降)',   bar4: 'R_8_5_3_', bar2: 'R_8_' },
      { id: 'am_4', name: 'モチーフ (R-6-5-3 歌心)',   bar4: 'R_6_5_3_', bar2: 'R_6_' },
    ],
  };

  // Weighted 4/4 Quarter-Note Chromatic Approaches (Exact user spec + star weights ★★★★★..★★★☆☆)
  const CHROMATIC_4_PATTERNS = [
    { id: 'c4_below',     weight: 5, stars: '★★★★★', name: '下から (B→C)',               kind: 'below' },
    { id: 'c4_above',     weight: 5, stars: '★★★★★', name: '上から (D♭→C)',              kind: 'above' },
    { id: 'c4_dbl_below', weight: 4, stars: '★★★★☆', name: 'ダブル・クロマチック下 (B♭→B→C)', kind: 'dbl_below' },
    { id: 'c4_dbl_above', weight: 4, stars: '★★★★☆', name: 'ダブル・クロマチック上 (D→D♭→C)',  kind: 'dbl_above' },
    { id: 'c4_asc',       weight: 3, stars: '★★★☆☆', name: '上昇クロマチック (A→B♭→B→C)',      kind: 'long_asc' },
    { id: 'c4_desc',      weight: 3, stars: '★★★☆☆', name: '下降クロマチック (E→E♭→D→D♭→C)',   kind: 'long_desc' },
  ];

  // Weighted 8/8 Eighth-Note Chromatic & Enclosure Approaches (Exact user spec + star weights)
  const CHROMATIC_8_PATTERNS = [
    { id: 'c8_below',     weight: 5, stars: '★★★★★', name: '8分・下から (B→C)',                   kind: 'below' },
    { id: 'c8_above',     weight: 5, stars: '★★★★★', name: '8分・上から (D♭→C)',                  kind: 'above' },
    { id: 'c8_dbl_below', weight: 4, stars: '★★★★☆', name: '8分・ダブル下 (B♭→B→C)',             kind: 'dbl_below' },
    { id: 'c8_dbl_above', weight: 4, stars: '★★★★☆', name: '8分・ダブル上 (D→D♭→C)',              kind: 'dbl_above' },
    { id: 'c8_enc1',      weight: 4, stars: '★★★★☆', name: 'エンクロージャー① 上→下→目標 (D♭→B→C)', kind: 'enc_above_below' },
    { id: 'c8_enc2',      weight: 3, stars: '★★★☆☆', name: 'エンクロージャー② 下→上→目標 (B→D♭→C)', kind: 'enc_below_above' },
    { id: 'c8_enc4',      weight: 3, stars: '★★★☆☆', name: '4音エンクロージャー (D→D♭→B→C)',     kind: 'enc4_bebop' },
    { id: 'c8_long_asc',  weight: 3, stars: '★★★☆☆', name: '長いクロマチック上昇 (A→B♭→B→C)',    kind: 'long_asc' },
    { id: 'c8_long_desc', weight: 3, stars: '★★★☆☆', name: '長いクロマチック下降 (E→E♭→D→D♭→C)', kind: 'long_desc' },
  ];

  function expandWeightedPool(items) {
    const out = [];
    for (const it of items) {
      const w = Math.max(1, it.weight || 1);
      for (let k = 0; k < w; k++) out.push(it);
    }
    return out;
  }

  const WEIGHTED_CHROMATIC_4_POOL = expandWeightedPool(CHROMATIC_4_PATTERNS);
  const WEIGHTED_CHROMATIC_8_POOL = expandWeightedPool(CHROMATIC_8_PATTERNS);

  // Pick a target octave for chromatic approach so EVERY approach note stays strictly within 29..55 (1F..12F)
  function safeChromaticTarget(nextRootMidi, minOffset, maxOffset) {
    let t = nextRootMidi;
    if (t + minOffset < 29) t += 12;
    if (t + maxOffset > 55 && t - 12 + minOffset >= 29) t -= 12;
    return t;
  }

  function resolveJazzDegreeToMidi(sym, ch, nextCh, prevMidi) {
    const rMidi = lowestRootMidi(ch.pc);
    if (sym === 'p') {
      const nextR = nextCh ? lowestRootMidi(nextCh.pc) : rMidi;
      const ref = prevMidi !== null ? prevMidi : rMidi;
      let cand;
      if (ref < nextR - 1) cand = nextR - 1;
      else if (ref > nextR + 1) cand = nextR + 1;
      else if (ref === nextR - 1) cand = nextR + 1;
      else if (ref === nextR + 1) cand = nextR - 1;
      else cand = nextR > 29 ? nextR - 1 : nextR + 1;
      if (cand <= 28) cand = nextR + 1;
      return Math.max(29, Math.min(55, cand));
    }
    return resolveDegreeSymbolToMidi(sym, ch, nextCh, prevMidi);
  }

  function pushJazzNote(events, startBeat, dur, midi, home, isHomeRoot = false) {
    const safeMidi = Math.max(28, Math.min(55, midi));
    const chunks = splitDurationToStandard(dur);
    let off = 0;
    for (let ci = 0; ci < chunks.length; ci++) {
      events.push({
        startBeat: startBeat + off,
        duration: chunks[ci],
        isRest: false,
        isMute: false,
        midi: safeMidi,
        tieFromPrev: ci > 0,
        isHomeRoot: Boolean(isHomeRoot && ci === 0),
        homeFret: home.fret,
        homeStringIdx: home.stringIdx,
      });
      off += chunks[ci];
    }
  }

  function generateJazzWalkingEvents(chords, difficulty = 'beginner', itemId = 'jazz', focusId = null) {
    const diffLevel = (difficulty === 'advanced' || difficulty === 'intermediate') ? difficulty : 'beginner';
    const focus = resolveAnyJazzFocus(focusId, diffLevel);
    const themeObj = getAllJazzFocusThemes().find(t => t.id === focus)
      || JAZZ_FOCUS_THEMES.beginner[0];

    // Expand measures into 4-beat or 2-beat chord segments (handles both "Dm7" and "Cmaj7 A7")
    const segments = [];
    for (let m = 0; m < chords.length; m++) {
      const parts = splitMeasureChords(chords[m]);
      if (parts.length >= 2) {
        segments.push({ ch: parseChord(parts[0]), startBeat: m * 4, beats: 2 });
        segments.push({ ch: parseChord(parts[1]), startBeat: m * 4 + 2, beats: 2 });
      } else {
        segments.push({ ch: parseChord(parts[0] || 'C'), startBeat: m * 4, beats: 4 });
      }
    }

    const events = [];
    let detailLabel = themeObj.label;
    let chosenPatternEntry = null;

    if (focus === 'int_chrom4') {
      // Strictly 4/4 Quarter-Note Chromatic Approaches ONLY (NO 9th / tensions!)
      const cyc = nextCyclicItem(`jazz_chrom4_${itemId}`, WEIGHTED_CHROMATIC_4_POOL);
      const cp = cyc.item;
      chosenPatternEntry = cp;
      detailLabel = `クロマチック(4分) ${cp.stars} ${cp.name}`;

      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        const nextSeg = segments[(si + 1) % segments.length];
        const ch = seg.ch;
        const nextCh = nextSeg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + ch.def.triad[1];
        const n5 = r + ch.def.triad[2];
        const nextR = lowestRootMidi(nextCh.pc);

        if (seg.beats === 2) {
          const isBelow = cp.kind === 'below' || cp.kind === 'dbl_below' || cp.kind === 'long_asc';
          const t = safeChromaticTarget(nextR, isBelow ? -1 : 1, isBelow ? -1 : 1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, isBelow ? t - 1 : t + 1, home, false);
        } else if (cp.kind === 'below') {
          const t = safeChromaticTarget(nextR, -1, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t - 1, home);
        } else if (cp.kind === 'above') {
          const t = safeChromaticTarget(nextR, 1, 1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t + 1, home);
        } else if (cp.kind === 'dbl_below') {
          const t = safeChromaticTarget(nextR, -2, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, t - 2, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t - 1, home);
        } else if (cp.kind === 'dbl_above') {
          const t = safeChromaticTarget(nextR, 1, 2);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 2, 1, t + 2, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t + 1, home);
        } else if (cp.kind === 'long_asc') {
          const t = safeChromaticTarget(nextR, -3, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, t - 3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, t - 2, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t - 1, home);
        } else {
          // long_desc: E -> Eb -> D -> Db -> C (4-step when repeating same chord, R + 3-step otherwise)
          const sameAsPrev = si > 0 && segments[si - 1].ch.symbol === ch.symbol;
          const t = safeChromaticTarget(nextR, 1, 4);
          pushJazzNote(events, seg.startBeat, 1, sameAsPrev ? t + 4 : r, home, !sameAsPrev);
          pushJazzNote(events, seg.startBeat + 1, 1, t + 3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, t + 2, home);
          pushJazzNote(events, seg.startBeat + 3, 1, t + 1, home);
        }
      }
    } else if (focus === 'int_chrom8') {
      // Strictly 8/8 Eighth-Note Chromatic & Enclosure Approaches ONLY (NO 9th / tensions!)
      const cyc = nextCyclicItem(`jazz_chrom8_${itemId}`, WEIGHTED_CHROMATIC_8_POOL);
      const cp = cyc.item;
      chosenPatternEntry = cp;
      detailLabel = `クロマチック(8分) ${cp.stars} ${cp.name}`;

      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        const nextSeg = segments[(si + 1) % segments.length];
        const ch = seg.ch;
        const nextCh = nextSeg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + ch.def.triad[1];
        const n5 = r + ch.def.triad[2];
        const n7 = r + ch.def.seventh[3];
        const nextR = lowestRootMidi(nextCh.pc);

        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          if (cp.kind === 'below') {
            const t = safeChromaticTarget(nextR, -1, -1);
            pushJazzNote(events, seg.startBeat + 1, 0.5, n3, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t - 1, home);
          } else if (cp.kind === 'above') {
            const t = safeChromaticTarget(nextR, 1, 1);
            pushJazzNote(events, seg.startBeat + 1, 0.5, n5, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t + 1, home);
          } else if (cp.kind === 'dbl_below' || cp.kind === 'long_asc') {
            const t = safeChromaticTarget(nextR, -2, -1);
            pushJazzNote(events, seg.startBeat + 1, 0.5, t - 2, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t - 1, home);
          } else if (cp.kind === 'dbl_above' || cp.kind === 'long_desc') {
            const t = safeChromaticTarget(nextR, 1, 2);
            pushJazzNote(events, seg.startBeat + 1, 0.5, t + 2, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t + 1, home);
          } else if (cp.kind === 'enc_below_above') {
            const t = safeChromaticTarget(nextR, -1, 1);
            pushJazzNote(events, seg.startBeat + 1, 0.5, t - 1, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t + 1, home);
          } else {
            // enc_above_below / enc4_bebop
            const t = safeChromaticTarget(nextR, -1, 1);
            pushJazzNote(events, seg.startBeat + 1, 0.5, t + 1, home);
            pushJazzNote(events, seg.startBeat + 1.5, 0.5, t - 1, home);
          }
        } else if (cp.kind === 'below') {
          const t = safeChromaticTarget(nextR, -1, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, n7, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t - 1, home);
        } else if (cp.kind === 'above') {
          const t = safeChromaticTarget(nextR, 1, 1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, n5, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t + 1, home);
        } else if (cp.kind === 'dbl_below') {
          const t = safeChromaticTarget(nextR, -2, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t - 2, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t - 1, home);
        } else if (cp.kind === 'dbl_above') {
          const t = safeChromaticTarget(nextR, 1, 2);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t + 2, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t + 1, home);
        } else if (cp.kind === 'enc_above_below') {
          const t = safeChromaticTarget(nextR, -1, 1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t + 1, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t - 1, home);
        } else if (cp.kind === 'enc_below_above') {
          const t = safeChromaticTarget(nextR, -1, 1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t - 1, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t + 1, home);
        } else if (cp.kind === 'enc4_bebop') {
          // 4-note bebop enclosure: D -> Db -> B -> (C)
          const t = safeChromaticTarget(nextR, -1, 2);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 0.5, n5, home);
          pushJazzNote(events, seg.startBeat + 2.5, 0.5, t + 2, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t + 1, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t - 1, home);
        } else if (cp.kind === 'long_asc') {
          // A -> Bb -> B -> (C)
          const t = safeChromaticTarget(nextR, -3, -1);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 0.5, n5, home);
          pushJazzNote(events, seg.startBeat + 2.5, 0.5, t - 3, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t - 2, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t - 1, home);
        } else {
          // long_desc: E -> Eb -> D -> Db -> (C)
          const t = safeChromaticTarget(nextR, 1, 4);
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n5, home);
          pushJazzNote(events, seg.startBeat + 2, 0.5, t + 4, home);
          pushJazzNote(events, seg.startBeat + 2.5, 0.5, t + 3, home);
          pushJazzNote(events, seg.startBeat + 3, 0.5, t + 2, home);
          pushJazzNote(events, seg.startBeat + 3.5, 0.5, t + 1, home);
        }
      }
    } else if (focus === 'int_scale') {
      // Strictly Chord Scale walking (Dorian / Mixolydian / Locrian / Ionian — NO chromatic!)
      const scaleShapes = [
        { id: 'sc_asc',  name: '上行ステップ (1-2-3-4)', idx: [0, 1, 2, 3] },
        { id: 'sc_skip', name: '跳躍＋順次 (1-3-4-5)',   idx: [0, 2, 3, 4] },
        { id: 'sc_desc', name: 'オクターブ下降 (8-7-6-5)', idx: [7, 6, 5, 4] },
        { id: 'sc_arch', name: 'アーチ進行 (1-2-3-5)',   idx: [0, 1, 2, 4] },
      ];
      const sp = nextCyclicItem(`jazz_scale_${itemId}`, scaleShapes).item;
      detailLabel = `コードスケール・${sp.name}`;
      for (const seg of segments) {
        const ch = seg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const sc = ch.def.scale || [0, 2, 4, 5, 7, 9, 11];
        const degMidi = (d) => d === 7 ? r + 12 : r + sc[d % sc.length];
        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, degMidi(2), home);
        } else {
          for (let b = 0; b < 4; b++) {
            const d = sp.idx[b];
            pushJazzNote(events, seg.startBeat + b, 1, degMidi(d), home, b === 0 && d === 0);
          }
        }
      }
    } else if (focus === 'adv_locrian2') {
      // Strictly Locrian Natural 2 (intentional natural 9th = +14 on m7b5 ONLY; clean chord tones elsewhere!)
      const locShapes = [
        { id: 'l2_1', name: 'R-♮9-♭3-♭5', mode: 'asc' },
        { id: 'l2_2', name: 'R-♭3-♭5-♮9', mode: 'high' },
      ];
      const lp = nextCyclicItem(`jazz_loc2_${itemId}`, locShapes).item;
      detailLabel = `ロクリアン♮2（m7♭5で♮9th運用・${lp.name}）`;
      for (const seg of segments) {
        const ch = seg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + ch.def.triad[1];
        const n5 = r + ch.def.triad[2];
        const n7 = r + ch.def.seventh[3];
        const isHalfDim = ch.quality === 'm7b5';
        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, isHalfDim ? Math.min(55, r + 14) : n3, home);
        } else if (isHalfDim) {
          const nat9 = Math.min(55, r + 14); // Intentional Melodic Minor mode Locrian natural 2!
          const seq = lp.mode === 'asc' ? [r, nat9, n3, n5] : [r, n3, n5, nat9];
          for (let b = 0; b < 4; b++) pushJazzNote(events, seg.startBeat + b, 1, seq[b], home, b === 0);
        } else {
          const seq = [r, n3, n5, n7];
          for (let b = 0; b < 4; b++) pushJazzNote(events, seg.startBeat + b, 1, seq[b], home, b === 0);
        }
      }
    } else if (focus === 'adv_altered') {
      // Strictly Altered Tensions on Dominant 7th (b9 / #9 / b13) ONLY; clean chord tones elsewhere!
      const altVariants = [
        { id: 'alt_b9',  name: 'V7上 ♭9運用 (R-3-♭9-♭7)',  semi: 13 },
        { id: 'alt_s9',  name: 'V7上 ♯9運用 (R-3-♯9-♭7)',  semi: 15 },
        { id: 'alt_b13', name: 'V7上 ♭13運用 (R-3-♭13-♭7)', semi: 8 },
      ];
      const av = nextCyclicItem(`jazz_alt_${itemId}`, altVariants).item;
      detailLabel = `オルタード・${av.name}`;
      for (const seg of segments) {
        const ch = seg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + ch.def.triad[1];
        const n5 = r + ch.def.triad[2];
        const n7 = r + ch.def.seventh[3];
        const isDom7 = ch.quality === '7';
        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, isDom7 ? Math.min(55, r + av.semi) : n3, home);
        } else if (isDom7) {
          const altTone = Math.min(55, r + av.semi);
          const seq = [r, n3, altTone, n7];
          for (let b = 0; b < 4; b++) pushJazzNote(events, seg.startBeat + b, 1, seq[b], home, b === 0);
        } else {
          const seq = [r, n3, n5, n7];
          for (let b = 0; b < 4; b++) pushJazzNote(events, seg.startBeat + b, 1, seq[b], home, b === 0);
        }
      }
    } else if (focus === 'adv_tritone') {
      // Strictly Tritone Substitution (substitute V7 with bII7 = root + 6 semitones!)
      detailLabel = 'トライトーンサブ（V7を裏コード♭II7で代理進行）';
      for (const seg of segments) {
        const ch = seg.ch;
        const isDom7 = ch.quality === '7';
        const effCh = isDom7
          ? { symbol: ch.symbol, pc: (ch.pc + 6) % 12, quality: '7', def: QUALITIES['7'] }
          : ch;
        const home = getChordHomeRootPos(effCh, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + effCh.def.triad[1];
        const n5 = r + effCh.def.triad[2];
        const n7 = r + effCh.def.seventh[3];
        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
        } else {
          const seq = isDom7 ? [r, n3, n5, n7] : [r, n3, n5, n7];
          for (let b = 0; b < 4; b++) pushJazzNote(events, seg.startBeat + b, 1, seq[b], home, b === 0);
        }
      }
    } else if (focus === 'adv_dim') {
      // Strictly Diminished Approach (passing dim7 tones leading into next chord root!)
      detailLabel = 'ディミニッシュアプローチ（パッシングdim7連結）';
      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        const nextSeg = segments[(si + 1) % segments.length];
        const ch = seg.ch;
        const nextCh = nextSeg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const r = home.rootMidi;
        const n3 = r + ch.def.triad[1];
        const nextR = lowestRootMidi(nextCh.pc);
        const t = safeChromaticTarget(nextR, -1, 5);
        // Diminished chord built a half-step below target: (t-1), (t+2), (t+5)
        const dimRoot = t - 1;
        const dimThird = t + 2;
        if (seg.beats === 2) {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, dimRoot, home);
        } else {
          pushJazzNote(events, seg.startBeat, 1, r, home, true);
          pushJazzNote(events, seg.startBeat + 1, 1, n3, home);
          pushJazzNote(events, seg.startBeat + 2, 1, dimThird, home);
          pushJazzNote(events, seg.startBeat + 3, 1, dimRoot, home);
        }
      }
    } else {
      // Pattern-based pure themes: beg_root, beg_r5, beg_r58, beg_ct, int_arp, int_guide, adv_tension9, adv_motif
      const pool = JAZZ_THEME_PATTERNS[focus] || JAZZ_WALKING_PATTERNS[diffLevel] || JAZZ_WALKING_PATTERNS.beginner;
      const cyc = nextCyclicItem(`jazz_walk_${itemId}_${focus}`, pool);
      const patEntry = cyc.item;
      chosenPatternEntry = patEntry;
      detailLabel = `${patEntry.name} [${patEntry.bar4}]`;

      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        const nextSeg = segments[(si + 1) % segments.length];
        const ch = seg.ch;
        const nextCh = nextSeg.ch;
        const home = getChordHomeRootPos(ch, { avoidOpenStrings: true });
        const patStr = seg.beats === 2 ? patEntry.bar2 : patEntry.bar4;
        const slots = patStr.length;
        const stepDur = seg.beats / slots;

        let i = 0;
        let prevMidi = home.rootMidi;
        while (i < slots) {
          const chSym = patStr[i];
          let j = i + 1;
          while (j < slots && patStr[j] === '_') j++;
          const rawDur = (j - i) * stepDur;
          const startOffset = i * stepDur;

          if (chSym === '0' || chSym === '_') {
            const chunks = splitDurationToStandard(rawDur);
            let off = startOffset;
            for (const d of chunks) {
              events.push({ startBeat: seg.startBeat + off, duration: d, isRest: true, isMute: false, midi: null });
              off += d;
            }
          } else {
            const midi = resolveJazzDegreeToMidi(chSym, ch, nextCh, prevMidi);
            prevMidi = midi;
            pushJazzNote(events, seg.startBeat + startOffset, rawDur, midi, home, chSym === 'R');
          }
          i = j;
        }
      }
    }

    // Compute sustainBeats on tie heads
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest || ev.isMute || ev.tieFromPrev) continue;
      let totalSus = ev.duration;
      let j = i + 1;
      while (j < events.length && events[j].tieFromPrev && events[j].midi === ev.midi) {
        totalSus += events[j].duration;
        j++;
      }
      ev.sustainBeats = totalSus;
    }

    return {
      events,
      focusId: focus,
      motifLabel: `${detailLabel} ・ 押弦ポジション`,
      patternEntry: chosenPatternEntry,
      fingeringOptions: {
        allowedStrings: [0, 1, 2, 3],
        avoidOpenStrings: true,
      },
    };
  }

  // =========================================================================
  // Scale & Chord-Form Mastery Engine (4 / 8 / 12 [8+4] / 16 [8+8'] Bars)
  //   - Always uses lowest playable root R on 4-string bass (positions abolished!)
  //   - Uses curated 36 Classic Bass Patterns (Beginner No.1-14 / Inter No.15-28 / Adv No.29-36)
  //   - Automatically displays 7th chord symbols whenever 7th/9th tones appear!
  // =========================================================================
  function generateScalePositionDrill(item, keyScaleId = 'C_maj', difficulty = 'beginner') {
    const ks = getKeyScaleById(keyScaleId);
    const isMinor = ks.mode === 'minor';
    const numMeasures = item.numMeasures || 4;
    const diffLevel = (difficulty === 'advanced' || difficulty === 'intermediate') ? difficulty : 'beginner';

    // 1) Pick Classic Pattern for current difficulty sequentially (#1 -> #2 -> ...)
    const levelPatterns = CLASSIC_BASS_PATTERNS.filter(p => p.level === diffLevel);
    const cyc = nextCyclicItem(`classic_${item.id}_${diffLevel}`, levelPatterns);
    const patEntry = cyc.item;

    // On 4..16 bar chord drills, prefer chord-tone variants (2 or 3) when available so harmony shines!
    const variantPool = patEntry.variants.length >= 2 ? patEntry.variants.slice(1) : patEntry.variants;
    const varIdx = Math.floor(Math.random() * variantPool.length);
    const chosenPattern = variantPool[varIdx];
    const useSeventh = patternUsesSeventh(chosenPattern);

    // 2) Select Musically Coherent Phrase Structure (4 / 4+4 / 4+4+4 Pop / 4+4+4+4' ABAC / 8+8+8+8 AABA)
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
      const p12 = nextCyclicItem(`prog12_${ks.mode}`, scaleGroup.bar12).item;
      romanTemplate = p12.romans.slice();
      progName = p12.name;
    } else if (numMeasures === 32) {
      const p32 = nextCyclicItem(`prog32_${ks.mode}`, scaleGroup.bar32).item;
      romanTemplate = p32.romans.slice();
      progName = p32.name;
    } else {
      const p16 = nextCyclicItem(`prog16_${ks.mode}`, scaleGroup.bar16).item;
      romanTemplate = p16.romans.slice();
      progName = p16.name;
    }

    // Automatically upgrade chord labels to 7th chords whenever pattern uses 7th/9th tones!
    const chords = romanTemplate.map(r => romanToChordSymbol(r, ks.pc, ks.preferFlat, useSeventh));
    const parsedChords = chords.map(parseChord);

    // 3) Realize Classic Pattern anchored to each chord's lowest root R & guitar-like chord form!
    const events = realizeClassicPatternForChords(parsedChords, chosenPattern);

    return {
      events,
      chords,
      keySig: ks.keySig,
      preferFlat: ks.preferFlat,
      keyScale: ks,
      fretRange: [0, MAX_FRET],
      fingeringOptions: { allowedStrings: [0, 1, 2, 3], strictFretRange: false },
      patternNo: patEntry.no,
      subtitle: `[${chosenPattern}] ・ ${patEntry.desc} ・ ${progName}`,
    };
  }

  // =========================================================================
  // Root-Only & Authentic 12-Bar Blues Study Engine (Lowest Root R Anchored)
  // =========================================================================
  const BLUES_2_PATTERNS = [
    { name: 'ブルースシャッフル (R-5)',   tones: ['R', '5'],  beats: [1.5, 0.5, 1.5, 0.5], fill: 'abab' },
    { name: 'ブルース4分 (R-R-5-5)',      tones: ['R', '5'],  beats: [1, 1, 1, 1],         fill: 'aabb' },
    { name: 'オルタネイト (R-5-R-5)',     tones: ['R', '5'],  beats: [1, 1, 1, 1],         fill: 'abab' },
    { name: 'ドミナント2音 (R-R-♭7-R)',  tones: ['R', 'b7'], beats: [1, 1, 1, 1],         fill: 'aaab' },
    { name: 'スローブルース (R-5-休-5)',  tones: ['R', '5'],  beats: [1.5, 0.5, -1, 1],    fill: 'abb'  },
    { name: 'ブギ2音 (R-6-R-6)',          tones: ['R', '6'],  beats: [1, 1, 1, 1],         fill: 'abab' },
  ];

  const BLUES_CLASSIC_PATTERNS = [
    {
      name: '王道ブギウギ往復 (R-3-5-6 | ♭7-6-5-3)',
      barA: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['b7', '6', '5', '3'], beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: true,
    },
    {
      name: '王道ブルースボックス (R→3→5→6)',
      barA: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '3', '5', '6'],  beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: false,
    },
    {
      name: 'ブルース7thウォーキング (R→3→5→♭7)',
      barA: { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] },
      twoBarWhenSameChord: false,
    },
    {
      name: 'R&Bシャッフル定番 (R→5→6→5)',
      barA: { tones: ['R', '5', '6', '5'],  beats: [1, 1, 1, 1] },
      barB: { tones: ['R', '5', '6', '5'],  beats: [1.5, 0.5, 1, 1] },
      twoBarWhenSameChord: true,
    },
    {
      name: 'ファンキー下降ブルース (R→♭7→6→5)',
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

  function buildBlues12Chords(keyPc, preferFlat) {
    const names = preferFlat ? FLAT_NAMES : SHARP_NAMES;
    const I  = names[keyPc] + '7';
    const IV = names[(keyPc + 5) % 12] + '7';
    const V  = names[(keyPc + 7) % 12] + '7';
    return [I, IV, I, I, IV, IV, I, I, V, IV, I, V];
  }

  function generateRootStudy(item, motifCount = 1, keyScaleId = 'C_maj', difficulty = 'beginner') {
    const isBlues = item.studyType === 'blues12';
    const isRootOnlyItem = Boolean(item.rootOnly);
    const effectiveMotif = isRootOnlyItem ? 1 : motifCount;
    const diffLevel = (difficulty === 'advanced' || difficulty === 'intermediate') ? difficulty : 'beginner';
    const diffLabel = diffLevel === 'beginner' ? '初級' : (diffLevel === 'intermediate' ? '中級' : '上級');
    const ks = getKeyScaleById(keyScaleId);

    // 1) User-Selected Key & Chord Progression
    if (isBlues) {
      const bluesKs = KEY_SCALES.find(k => k.pc === ks.pc && k.mode === 'major') || ks;
      const chords = buildBlues12Chords(bluesKs.pc, bluesKs.preferFlat);
      const parsedChords = chords.map(parseChord);
      const rootName = (bluesKs.preferFlat ? FLAT_NAMES : SHARP_NAMES)[bluesKs.pc];
      const keyLabel = `${rootName}7 ブルース`;
      let events = [];
      let motifDesc = '';

      if (effectiveMotif === 1) {
        const levelPatterns = CLASSIC_BASS_PATTERNS.filter(p => p.level === diffLevel);
        const cyc = nextCyclicItem(`blues1_${diffLevel}`, levelPatterns);
        const rootPat = toRootOnlyPattern(cyc.item.variants[0]);
        events = realizeClassicPatternForChords(parsedChords, rootPat);
        motifDesc = `[${rootPat}] ・ ${cyc.item.desc}`;
      } else if (effectiveMotif === 2) {
        const bp = pickOne(BLUES_2_PATTERNS);
        for (let m = 0; m < parsedChords.length; m++) {
          const ch = parsedChords[m];
          const home = getChordHomeRootPos(ch);
          const isTurnaround = diffLevel !== 'beginner' && (m === parsedChords.length - 1);
          const rMidi = home.rootMidi;
          const voiced = bp.tones.map(tok => {
            if (tok === 'R') return rMidi;
            if (tok === '5') return rMidi + 7;
            if (tok === '6') return rMidi + 9;
            if (tok === 'b7') return rMidi + 10;
            return rMidi;
          });
          const beats = isTurnaround ? [1, 1, 1, 1] : bp.beats;
          const fill = isTurnaround ? 'abab' : bp.fill;
          const barEvents = applyCellToRhythm(voiced, beats, fill);
          for (const be of barEvents) {
            events.push({
              startBeat: m * 4 + be.offset,
              duration: be.duration,
              isRest: be.isRest,
              isMute: Boolean(be.isMute),
              midi: be.midi,
              isHomeRoot: be.midi === rMidi,
              homeFret: home.fret,
              homeStringIdx: home.stringIdx,
            });
          }
        }
        motifDesc = `2音ブルース・${bp.name}`;
      } else {
        const poolB = diffLevel === 'beginner'
          ? BLUES_CLASSIC_PATTERNS.filter(p => !p.twoBarWhenSameChord)
          : BLUES_CLASSIC_PATTERNS;
        const bp = pickOne(poolB);
        for (let m = 0; m < parsedChords.length; m++) {
          const ch = parsedChords[m];
          const home = getChordHomeRootPos(ch);
          const rMidi = home.rootMidi;
          const prevSame = m > 0 && chords[m] === chords[m - 1];
          const isTurnaround = diffLevel !== 'beginner' && (m === parsedChords.length - 1);
          let stepDef = (bp.twoBarWhenSameChord && prevSame) ? bp.barB : bp.barA;
          if (isTurnaround) {
            stepDef = { tones: ['R', '3', '5', 'b7'], beats: [1, 1, 1, 1] };
          }
          const voiced = stepDef.tones.map(tok => {
            if (tok === 'R') return rMidi;
            if (tok === '3') return rMidi + ch.def.triad[1];
            if (tok === '5') return rMidi + ch.def.triad[2];
            if (tok === '6') return rMidi + 9;
            if (tok === 'b7') return rMidi + 10;
            return rMidi;
          });
          const barEvents = applyCellToRhythm(voiced, stepDef.beats, 'land');
          for (const be of barEvents) {
            events.push({
              startBeat: m * 4 + be.offset,
              duration: be.duration,
              isRest: be.isRest,
              isMute: Boolean(be.isMute),
              midi: be.midi,
              isHomeRoot: be.midi === rMidi,
              homeFret: home.fret,
              homeStringIdx: home.stringIdx,
            });
          }
        }
        motifDesc = `ブルース定番・${bp.name}`;
      }

      return {
        events,
        chords,
        keySig: bluesKs.keySig,
        preferFlat: bluesKs.preferFlat,
        keyScale: bluesKs,
        fretRange: [0, MAX_FRET],
        fingeringOptions: { allowedStrings: [0, 1, 2, 3], strictFretRange: false },
        subtitle: `${motifDesc} ・ I7-IV7-V7 12小節ブルース`,
      };
    }

    // =====================================================================
    // 4. ルート＋5度・オクターブ＆コードトーン基礎（4小節）
    // =====================================================================
    if (item.studyType === 'r5oct') {
      const isMinor = ks.mode === 'minor';
      const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
      const prog = nextCyclicItem(`r5oct4_${ks.mode}`, scaleGroup.bar4).item;
      const useSeventh = diffLevel === 'advanced';
      const chords = prog.romans.map(rm => romanToChordSymbol(rm, ks.pc, ks.preferFlat, useSeventh));
      const parsedChords = chords.map(parseChord);

      const poolByDiff = {
        beginner: [
          { pat: 'R___5___', desc: 'ルート＋5度（2ビート）' },
          { pat: 'R_5_R_5_', desc: 'ルート＋5度（4ビート）' },
          { pat: 'R_R_5_5_', desc: 'ルート＋5度（反復）' },
          { pat: 'R___R_5_', desc: 'ルート＋5度（ピックアップ）' },
        ],
        intermediate: [
          { pat: 'R_5_8_5_', desc: 'ルート＋5度＋オクターブ（上下）' },
          { pat: 'R___5_8_', desc: 'ルート＋5度＋オクターブ（上行）' },
          { pat: 'R_8_5_8_', desc: 'ルート＋オクターブ往復' },
          { pat: 'R_5_R_8_', desc: 'ルート＋5度＋8度展開' },
        ],
        advanced: [
          { pat: 'R_3_5_7_', desc: 'コードトーン (1-3-5-7) 上行' },
          { pat: 'R_3_5_8_', desc: 'コードトーン (1-3-5-8) オクターブ' },
          { pat: 'R_5_7_8_', desc: 'コードトーン (1-5-7-8) 跳躍' },
          { pat: 'R_7_5_3_', desc: 'コードトーン (1-7-5-3) 折返し' },
        ],
      };
      const picked = nextCyclicItem(`r5oct_pat_${diffLevel}`, poolByDiff[diffLevel] || poolByDiff.beginner).item;
      const events = realizeClassicPatternForChords(parsedChords, picked.pat);

      return {
        events,
        chords,
        keySig: ks.keySig,
        preferFlat: ks.preferFlat,
        keyScale: ks,
        fretRange: [0, MAX_FRET],
        fingeringOptions: { allowedStrings: [0, 1, 2, 3], strictFretRange: false },
        subtitle: `[${picked.pat}] ・ ${picked.desc} ・ ${prog.name}`,
      };
    }

    // =====================================================================
    // 3. ルート弾き（4小節） — Lowest Root R using Classic 36 Rhythms!
    // =====================================================================
    const isMinor = ks.mode === 'minor';
    const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
    const prog = nextCyclicItem(`root4_${ks.mode}`, scaleGroup.bar4).item;
    const chords = prog.romans.map(rm => romanToChordSymbol(rm, ks.pc, ks.preferFlat, false));
    const parsedChords = chords.map(parseChord);

    const levelPatterns = CLASSIC_BASS_PATTERNS.filter(p => p.level === diffLevel);
    const cyc = nextCyclicItem(`root_only_${diffLevel}`, levelPatterns);
    const rootPat = toRootOnlyPattern(cyc.item.variants[0]);
    const events = realizeClassicPatternForChords(parsedChords, rootPat);

    return {
      events,
      chords,
      keySig: ks.keySig,
      preferFlat: ks.preferFlat,
      keyScale: ks,
      fretRange: [0, MAX_FRET],
      fingeringOptions: { allowedStrings: [2, 3], preferStrings: [2, 3], strictFretRange: false },
      patternNo: cyc.item.no,
      subtitle: `[${rootPat}] ・ ${cyc.item.desc} ・ ${prog.name}`,
    };
  }

  // =========================================================================
  // Scale Practice Generator (Major & Natural Minor Scales across all 24 Keys)
  // =========================================================================
  function generateScalePractice(item, keyScaleId = 'C_maj', difficulty = 'beginner') {
    const ks = getKeyScaleById(keyScaleId);
    const diffLevel = (difficulty === 'advanced' || difficulty === 'intermediate') ? difficulty : 'beginner';
    const diffLabel = diffLevel === 'beginner' ? '初級' : (diffLevel === 'advanced' ? '上級' : '中級');
    const isMinor = ks.mode === 'minor';
    const intervals = isMinor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
    const rMidi = lowestRootMidi(ks.pc);
    const scaleNotes = intervals.map(iv => rMidi + iv);
    const tonicSym = romanToChordSymbol(isMinor ? 'Im' : 'I', ks.pc, ks.preferFlat, false);
    const tonicChord = parseChord(tonicSym);
    const home = getChordHomeRootPos(tonicChord);
    const chords = [tonicSym, tonicSym, tonicSym, tonicSym];

    const events = [];
    let styleDesc = '';
    if (diffLevel === 'beginner') {
      const seq = [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [7, 6, 5, 4],
        [3, 2, 1, 0],
      ];
      styleDesc = '1オクターブ上行→下行（4分音符）';
      for (let m = 0; m < 4; m++) {
        for (let b = 0; b < 4; b++) {
          const deg = seq[m][b];
          events.push({
            startBeat: m * 4 + b,
            duration: 1,
            isRest: false,
            isMute: false,
            midi: scaleNotes[deg],
            isHomeRoot: deg === 0,
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
        }
      }
    } else if (diffLevel === 'intermediate') {
      const patterns = [
        {
          desc: '3度跳躍シークエンス（上行→終止）',
          bars: [[0, 2, 1, 3], [2, 4, 3, 5], [4, 6, 5, 7], [6, 4, 2, 0]],
        },
        {
          desc: '3度跳躍シークエンス（下行折返し）',
          bars: [[0, 2, 4, 3], [5, 4, 6, 7], [7, 5, 6, 4], [5, 3, 2, 0]],
        },
      ];
      const p = nextCyclicItem(`scale_int_${ks.mode}`, patterns).item;
      styleDesc = p.desc;
      for (let m = 0; m < 4; m++) {
        for (let b = 0; b < 4; b++) {
          const deg = p.bars[m][b];
          events.push({
            startBeat: m * 4 + b,
            duration: 1,
            isRest: false,
            isMute: false,
            midi: scaleNotes[deg],
            isHomeRoot: deg === 0,
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
        }
      }
    } else {
      const patterns = [
        {
          desc: '8分音符スケール・ラン（往復）',
          bars: [
            [0, 1, 2, 3, 4, 5, 6, 7],
            [7, 6, 5, 4, 3, 2, 1, 0],
            [0, 2, 1, 3, 2, 4, 3, 5],
            [4, 6, 5, 7, 6, 4, 2, 0],
          ],
        },
        {
          desc: '8分音符ダイアトニック3連アルペジオ展開',
          bars: [
            [0, 2, 4, 2, 1, 3, 5, 3],
            [2, 4, 6, 4, 3, 5, 7, 5],
            [7, 5, 3, 5, 6, 4, 2, 4],
            [5, 3, 1, 2, 4, 2, 1, 0],
          ],
        },
      ];
      const p = nextCyclicItem(`scale_adv_${ks.mode}`, patterns).item;
      styleDesc = p.desc;
      for (let m = 0; m < 4; m++) {
        for (let k = 0; k < 8; k++) {
          const deg = p.bars[m][k];
          events.push({
            startBeat: m * 4 + k * 0.5,
            duration: 0.5,
            isRest: false,
            isMute: false,
            midi: scaleNotes[deg],
            isHomeRoot: deg === 0,
            homeFret: home.fret,
            homeStringIdx: home.stringIdx,
          });
        }
      }
    }

    return {
      events,
      chords,
      keySig: ks.keySig,
      preferFlat: ks.preferFlat,
      keyScale: ks,
      fretRange: [0, MAX_FRET],
      fingeringOptions: { allowedStrings: [0, 1, 2, 3], strictFretRange: false },
      subtitle: `${ks.label}スケール ・ ${styleDesc}`,
    };
  }

  // =========================================================================
  // 3 Courses Registry (Expanded Concrete Progressive Curriculum — Zero Abstract Beginner/Inter/Adv Buttons!)
  //   - 基本コース:       24 concrete steps across 4 stages
  //   - ジャズコース:     18 concrete steps across 4 stages (each pairs progression + single-focus theme)
  //   - クラシックコース:  5 fixed-key solo pieces across 2 stages (21F / 24F)
  // =========================================================================
  const COURSES = [
    {
      id: 'method',
      label: '基本コース',
      items: [
        // --- Stage 1: 入門・開放弦＆ルート基礎 ---
        {
          id: 'open_basic',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'drill',
          difficulty: 'beginner',
          label: '1. 開放弦（基本・4分／2分）',
          desc: '1小節1弦固定・定番リズム[1111]反復で右手の安定と読譜の基礎を習得',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: true,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'open_move',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'drill',
          difficulty: 'beginner',
          label: '2. 開放弦（移弦・2弦ローテ）',
          desc: '1小節2弦まで・定番リズム[1111]反復でスムーズな移弦を習得',
          fretRange: [0, 0],
          allowedMidis: [28, 33, 38, 43],
          lockPerMeasure: false,
          defaultBpm: 76,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'root_prog_4',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'root_study',
          studyType: 'prog4',
          rootOnly: true,
          difficulty: 'beginner',
          label: '3. ルート弾き・基礎ビート（4小節）',
          desc: '選んだキーの4小節進行を最低音ルート＋基礎リズム（1拍目頭ルート）で止まらずに弾く練習',
          fretRange: [0, 7],
          defaultMotifCount: 1,
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'root_5_4',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'root_study',
          studyType: 'r5oct',
          rootOnly: true,
          difficulty: 'beginner',
          label: '4. ルート＋5度（2ビート／4ビート・4小節）',
          desc: '最も実用的なRと5度の形を指板上で身につける4小節コード進行ドリル',
          fretRange: [0, 12],
          defaultMotifCount: 1,
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'root_5_oct_4',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'root_study',
          studyType: 'r5oct',
          rootOnly: true,
          difficulty: 'intermediate',
          label: '5. ルート＋5度＋オクターブ（4小節）',
          desc: '最低音R・5度・オクターブ8の縦横ボックスを4小節進行で定着させる練習',
          fretRange: [0, 12],
          defaultMotifCount: 1,
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'chord_tone_4',
          stage: 'Stage 1：入門・開放弦＆ルート基礎',
          kind: 'root_study',
          studyType: 'r5oct',
          rootOnly: true,
          difficulty: 'advanced',
          label: '6. コードトーン基礎 1・3・5・7（4小節）',
          desc: 'Maj7 / m7 / 7の4和音コードトーンを指板の四角形フォームで覚える練習',
          fretRange: [0, 12],
          defaultMotifCount: 1,
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },

        // --- Stage 2: スケール＆定番コード進行（基礎ビート） ---
        {
          id: 'scale_practice',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'scale_practice',
          difficulty: 'beginner',
          label: '7. スケール入門（1オクターブ上行・下行）',
          desc: '選んだ24キー（メジャー／ナチュラルマイナー）の7音を4分音符で確実に把握',
          fretRange: [0, 12],
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'scale_practice_int',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'scale_practice',
          difficulty: 'intermediate',
          label: '8. スケール応用（3度跳躍シークエンス）',
          desc: 'スケールを3度飛ばし（1-3-2-4…）で繋ぎ、メロディックな運指と指板把握を強化',
          fretRange: [0, 12],
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_4',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'scale_drill',
          numMeasures: 4,
          difficulty: 'beginner',
          label: '9. 4小節ループ・基礎ビート（4つ打ち／8ビート）',
          desc: '最小単位の4小節ワンループ（王道・循環・J-POP）×基礎14ビートでコード変化を習得',
          fretRange: [0, 12],
          defaultBpm: 78,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_8',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'scale_drill',
          numMeasures: 8,
          difficulty: 'beginner',
          label: "10. 4+4 A-A'問答型・基礎ビート（8小節）",
          desc: '前半4小節（問い）＋後半4小節（答え）の8小節ピリオド構成を基礎ビートで演奏',
          fretRange: [0, 12],
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'blues_12_root',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'root_study',
          studyType: 'blues12',
          rootOnly: true,
          difficulty: 'beginner',
          label: '11. ブルース12小節・ルート基礎（I7-IV7-V7）',
          desc: '世界標準の12小節ブルース形式（AAB：I×4→IV×2・I×2→V-IV-I-V）をまずルート音で把握',
          fretRange: [0, 12],
          defaultMotifCount: 1,
          defaultBpm: 86,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'blues_12',
          stage: 'Stage 2：スケール＆コード進行（基礎ビート）',
          kind: 'root_study',
          studyType: 'blues12',
          difficulty: 'intermediate',
          label: '12. ブルース12小節・定番ライン（R-3-5-6／♭7）',
          desc: 'ブギウギ往復・ブルースボックス・7thウォーキングなど定番の12小節ブルースラインを習得',
          fretRange: [0, 12],
          defaultMotifCount: 3,
          defaultBpm: 88,
          keySig: 0,
          preferFlat: false,
        },

        // --- Stage 3: シンコペ・ゴースト＆16ビート導入 ---
        {
          id: 'root_prog_4_int',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'root_study',
          studyType: 'prog4',
          rootOnly: true,
          difficulty: 'intermediate',
          label: '13. ルート弾き・ゴースト＆裏拍シンコペ（4小節）',
          desc: 'ミュート（×）・4拍裏食い・頭抜きなど中級リズムをルート音に絞って集中習得',
          fretRange: [0, 7],
          defaultMotifCount: 1,
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'scale_practice_adv',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'scale_practice',
          difficulty: 'advanced',
          label: '14. スケール実践（8分ラン＆3連アルペジオ）',
          desc: '8分音符の往復ランとダイアトニック3連アルペジオで実用的な指の独立性を養成',
          fretRange: [0, 12],
          defaultBpm: 84,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_4_int',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'scale_drill',
          numMeasures: 4,
          difficulty: 'intermediate',
          label: '15. 4小節ループ・シンコペ＆16ビート導入',
          desc: '4拍裏食い・裏拍R&B・ゴーストノート・16ビート基本形を4小節進行で体得',
          fretRange: [0, 12],
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_8_int',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'scale_drill',
          numMeasures: 8,
          difficulty: 'intermediate',
          label: "16. 4+4 A-A'問答型・シンコペ＆16ビート（8小節）",
          desc: 'カノン・王道ポップ・循環8小節をゴースト・裏拍・16ビートで歌わせる練習',
          fretRange: [0, 12],
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_12',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'scale_drill',
          numMeasures: 12,
          difficulty: 'beginner',
          label: '17. 4+4+4 起・承・結ポップス・基礎ビート（12小節）',
          desc: '起・承・結の3段展開12小節ポップス進行を安定した基礎ビートで通し演奏',
          fretRange: [0, 12],
          defaultBpm: 80,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_12_int',
          stage: 'Stage 3：シンコペ・ゴースト＆16ビート導入',
          kind: 'scale_drill',
          numMeasures: 12,
          difficulty: 'intermediate',
          label: '18. 4+4+4 起・承・結ポップス・16ビート（12小節）',
          desc: '12小節の起・承・結フォームをシンコペーション・ゴースト・16ビートで実践',
          fretRange: [0, 12],
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },

        // --- Stage 4: 長尺フォーム＆上級ファンク／ネオソウル ---
        {
          id: 'prog_16',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 16,
          difficulty: 'intermediate',
          label: "19. 4+4 + 4+4' ABAC・16ビート実践（16小節）",
          desc: '前半8小節（半終止）＋後半8小節（完全終止）の定番ABAC 16小節フォーム',
          fretRange: [0, 12],
          defaultBpm: 82,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_4_adv',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 4,
          difficulty: 'advanced',
          label: '20. 4小節ループ・2連ゴースト＆上級ファンク',
          desc: '2連ゴースト(xx)・16分休符ブツ切り・3-3-3-3-2-2クロスリズム・ネオソウルポケット',
          fretRange: [0, 12],
          defaultBpm: 84,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_8_adv',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 8,
          difficulty: 'advanced',
          label: "21. 4+4 A-A'問答型・上級ファンク（8小節）",
          desc: '8小節ピリオド進行を16分上級ファンク＆7th/9th入りポケットグルーヴで完奏',
          fretRange: [0, 12],
          defaultBpm: 84,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_16_adv',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 16,
          difficulty: 'advanced',
          label: "22. 4+4 + 4+4' ABAC・上級ファンク（16小節）",
          desc: '16小節ABAC構成を2連ゴースト・タイトファンク・ネオソウルで通し演奏',
          fretRange: [0, 12],
          defaultBpm: 86,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_32_aaba',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 32,
          difficulty: 'intermediate',
          label: '23. 8+8+8+8 AABA フルコーラス・中級（32小節）',
          desc: 'A→A→B（ブリッジ）→Aの王道32小節フルコーラスを中級グルーヴで完奏',
          fretRange: [0, 12],
          defaultBpm: 86,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'prog_32_aaba_adv',
          stage: 'Stage 4：長尺フォーム＆上級ファンク／ネオソウル',
          kind: 'scale_drill',
          numMeasures: 32,
          difficulty: 'advanced',
          label: '24. 8+8+8+8 AABA フルコーラス・上級（32小節）',
          desc: '基本コース総仕上げ：32小節AABAを16分ファンク＆7th/9thグルーヴで通し演奏',
          fretRange: [0, 12],
          defaultBpm: 88,
          keySig: 0,
          preferFlat: false,
        },
      ],
    },
    {
      id: 'jazz',
      label: 'ジャズコース',
      items: [
        // --- Stage 1: ルート＆コードトーン基礎 ---
        {
          id: 'jazz_maj_251',
          stage: 'Stage 1：ルート＆コードトーン基礎',
          kind: 'progression',
          difficulty: 'beginner',
          defaultFocusId: 'beg_root',
          label: '1. メジャー II-V-I（4小節）：ルート＆2フィール',
          shortLabel: 'メジャー II-V-I',
          desc: 'ジャズ最重要のメジャー II-V-I をまず開放弦回避のルート弾き・2フィールで把握',
          chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 88,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_maj_251_r5',
          stage: 'Stage 1：ルート＆コードトーン基礎',
          kind: 'progression',
          difficulty: 'beginner',
          defaultFocusId: 'beg_r5',
          label: '2. メジャー II-V-I（4小節）：ルート＋5度',
          shortLabel: 'メジャー II-V-I',
          desc: 'メジャー II-V-I 上でRと5度を滑らかに繋ぐ2フィール／4ビート基礎',
          chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 90,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_min_251',
          stage: 'Stage 1：ルート＆コードトーン基礎',
          kind: 'progression',
          difficulty: 'beginner',
          defaultFocusId: 'beg_ct',
          label: '3. マイナー II-V-I（4小節）：コードトーン基礎',
          shortLabel: 'マイナー II-V-I',
          desc: 'm7♭5（短3・減5・短7）を含むマイナー II-V-i のコードトーンを開放弦回避で習得',
          chords: ['Dm7♭5', 'G7', 'Cm7', 'Cm7'],
          basePc: 0,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 90,
          keySig: -3,
          preferFlat: true,
        },
        {
          id: 'jazz_turnaround',
          stage: 'Stage 1：ルート＆コードトーン基礎',
          kind: 'progression',
          difficulty: 'beginner',
          defaultFocusId: 'beg_r58',
          label: '4. 循環・逆循環（4小節）：ルート＋5度＋8度',
          shortLabel: 'I-VI-II-V 循環・逆循環',
          desc: '1小節2コード（2拍チェンジ）の循環・逆循環をR・5度・オクターブでスムーズに攻略',
          chords: ['Cmaj7 A7', 'Dm7 G7', 'Em7 A7', 'Dm7 G7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 92,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_autumn_a',
          stage: 'Stage 1：ルート＆コードトーン基礎',
          kind: 'progression',
          difficulty: 'beginner',
          defaultFocusId: 'beg_ct',
          label: '5. 枯葉A（8小節）：コードトーン基礎（1・3・5・7）',
          shortLabel: '枯葉 Aパート（IV-VII-III-VI → II-V-i）',
          desc: '枯葉前半8小節でメジャー＆マイナー II-V-I 連結をコードトーン主体で体得',
          chords: ['Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7'],
          basePc: 7,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 92,
          keySig: -2,
          preferFlat: true,
        },

        // --- Stage 2: アルペジオ・ガイドトーン・コードスケール ---
        {
          id: 'jazz_maj_251_arp',
          stage: 'Stage 2：アルペジオ・ガイドトーン・スケール',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_arp',
          label: '6. メジャー II-V-I（4小節）：4分アルペジオ',
          shortLabel: 'メジャー II-V-I',
          desc: '1・3・5・7・8の4分音符アルペジオでウォーキングベースの骨格を構築',
          chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 94,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_turnaround_guide',
          stage: 'Stage 2：アルペジオ・ガイドトーン・スケール',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_guide',
          label: '7. 循環・逆循環（4小節）：ガイドトーン連結',
          shortLabel: 'I-VI-II-V 循環・逆循環',
          desc: 'コードの響きを決める3rdと7th（ガイドトーン）を強調して横の繋がりを体感',
          chords: ['Cmaj7 A7', 'Dm7 G7', 'Em7 A7', 'Dm7 G7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 94,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_autumn_b',
          stage: 'Stage 2：アルペジオ・ガイドトーン・スケール',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_scale',
          label: '8. 枯葉B（8小節）：コードスケール進行',
          shortLabel: '枯葉 Bパート（II-V-i → II-V-I）',
          desc: 'Dorian・Mixolydian・Locrianを枯葉サビ8小節の順次進行ウォーキングで習得',
          chords: ['Am7♭5', 'D7', 'Gm7', 'Gm7', 'Cm7', 'F7', 'B♭maj7', 'B♭maj7'],
          basePc: 7,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 96,
          keySig: -2,
          preferFlat: true,
        },
        {
          id: 'jazz_ii_v_i_16',
          stage: 'Stage 2：アルペジオ・ガイドトーン・スケール',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_guide',
          label: '9. II-V-I 循環スタンダード（16小節）：ガイドトーン実践',
          shortLabel: 'II-V-I 循環スタンダード',
          desc: '転調なしの16小節II-V-I循環をガイドトーン＆アルペジオで滑らかに完奏',
          chords: [
            'Dm7', 'G7', 'Cmaj7', 'Cmaj7',
            'Dm7', 'G7', 'Cmaj7', 'Am7',
            'Dm7', 'G7', 'Em7', 'Am7',
            'Dm7', 'G7', 'Cmaj7', 'G7',
          ],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 98,
          keySig: 0,
          preferFlat: false,
        },

        // --- Stage 3: クロマチック＆囲い込みアプローチ ---
        {
          id: 'jazz_maj_251_c4',
          stage: 'Stage 3：クロマチック＆囲い込みアプローチ',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_chrom4',
          label: '10. メジャー II-V-I（4小節）：4分クロマチック',
          shortLabel: 'メジャー II-V-I',
          desc: '下から・上から・ダブル・上昇／下降の6種4分クロマチックで次コードへ推進',
          chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 96,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_blues_12',
          stage: 'Stage 3：クロマチック＆囲い込みアプローチ',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_chrom4',
          label: '11. ジャズブルース（12小節）：4分クロマチック実践',
          shortLabel: 'I7-IV7-I7-II-V ジャズブルース',
          desc: 'II-Vターンアラウンド入り12小節ジャズブルースを4分クロマチックでウォーキング',
          chords: ['F7', 'B♭7', 'F7', 'F7', 'B♭7', 'B♭7', 'F7', 'D7', 'Gm7', 'C7', 'F7', 'C7'],
          basePc: 5,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 96,
          keySig: -1,
          preferFlat: true,
        },
        {
          id: 'jazz_blue_bossa',
          stage: 'Stage 3：クロマチック＆囲い込みアプローチ',
          kind: 'progression',
          difficulty: 'intermediate',
          defaultFocusId: 'int_chrom8',
          label: '12. Blue Bossa（16小節）：8分クロマチック＆囲い込み',
          shortLabel: 'Blue Bossa（Im-IVm → ♭II転調）',
          desc: 'マイナーII-V-iと♭IIメジャー転調を含む名曲を8分アプローチ＆エンクロージャーで攻略',
          chords: [
            'Cm7', 'Cm7', 'Fm7', 'Fm7',
            'Dm7♭5', 'G7', 'Cm7', 'Cm7',
            'E♭m7', 'A♭7', 'D♭maj7', 'D♭maj7',
            'Dm7♭5', 'G7', 'Cm7', 'Dm7♭5 G7',
          ],
          basePc: 0,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 98,
          keySig: -3,
          preferFlat: true,
        },

        // --- Stage 4: テンション・代理コード・総仕上げ ---
        {
          id: 'jazz_maj_251_t9',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_tension9',
          label: '13. メジャー II-V-I（4小節）：ダイアトニック9th',
          shortLabel: 'メジャー II-V-I',
          desc: 'クロマチックと混ぜずに純粋な9thテンションの響きだけを1テーマ集中で習得',
          chords: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 98,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_min_251_loc2',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_locrian2',
          label: '14. マイナー II-V-I（4小節）：ロクリアン♮2',
          shortLabel: 'マイナー II-V-I',
          desc: 'm7♭5上でメロディックマイナー由来の♮9thを意図的に運用する上級ボイシング',
          chords: ['Dm7♭5', 'G7', 'Cm7', 'Cm7'],
          basePc: 0,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 98,
          keySig: -3,
          preferFlat: true,
        },
        {
          id: 'jazz_turnaround_alt',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_altered',
          label: '15. 循環・逆循環（4小節）：オルタード（V7上）',
          shortLabel: 'I-VI-II-V 循環・逆循環',
          desc: 'ドミナントV7上で♭9・♯9・♭13の緊張と解決を1種類ずつ体感する上級ライン',
          chords: ['Cmaj7 A7', 'Dm7 G7', 'Em7 A7', 'Dm7 G7'],
          basePc: 0,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 98,
          keySig: 0,
          preferFlat: false,
        },
        {
          id: 'jazz_blues_tritone',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_tritone',
          label: '16. ジャズブルース（12小節）：トライトーンサブ（裏コード）',
          shortLabel: 'I7-IV7-I7-II-V ジャズブルース',
          desc: 'V7を裏コード（♭II7）へ代理し、半音下行のモダンなウォーキングラインを構築',
          chords: ['F7', 'B♭7', 'F7', 'F7', 'B♭7', 'B♭7', 'F7', 'D7', 'Gm7', 'C7', 'F7', 'C7'],
          basePc: 5,
          baseMode: 'major',
          fretRange: [1, 12],
          defaultBpm: 100,
          keySig: -1,
          preferFlat: true,
        },
        {
          id: 'jazz_blue_bossa_dim',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_dim',
          label: '17. Blue Bossa（16小節）：ディミニッシュアプローチ',
          shortLabel: 'Blue Bossa（Im-IVm → ♭II転調）',
          desc: 'パッシングdim7構成音で次コードへスリリングに連結する16小節上級アプローチ',
          chords: [
            'Cm7', 'Cm7', 'Fm7', 'Fm7',
            'Dm7♭5', 'G7', 'Cm7', 'Cm7',
            'E♭m7', 'A♭7', 'D♭maj7', 'D♭maj7',
            'Dm7♭5', 'G7', 'Cm7', 'Dm7♭5 G7',
          ],
          basePc: 0,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 100,
          keySig: -3,
          preferFlat: true,
        },
        {
          id: 'jazz_autumn_32',
          stage: 'Stage 4：テンション・代理コード・総仕上げ',
          kind: 'progression',
          difficulty: 'advanced',
          defaultFocusId: 'adv_motif',
          label: '18. 枯葉（32小節・1コーラス通し）：モチーフ展開＆総仕上げ',
          shortLabel: '枯葉 32小節 1コーラス通し',
          desc: 'ジャズスタンダード総仕上げ・枯葉32小節（上のテーマ選択で全15技法を自由に適用可能）',
          chords: [
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Am7♭5', 'D7', 'Gm7', 'Gm7', 'Cm7', 'F7', 'B♭maj7', 'B♭maj7',
            'Am7♭5', 'D7', 'Gm7', 'C7', 'Am7♭5', 'D7', 'Gm7', 'G7',
          ],
          basePc: 7,
          baseMode: 'minor',
          fretRange: [1, 12],
          defaultBpm: 102,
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
          id: 'ode_to_joy',
          stage: 'Stage 1：入門〜中級デモ曲（21F対応）',
          kind: 'fixed',
          label: '1. ベートーヴェン：歓喜の歌（16小節）',
          shortLabel: 'ベートーヴェン：歓喜の歌',
          desc: '交響曲第9番 原曲キーDメジャー固定（4分音符主体・0〜5F開放D/A/G共鳴・21F対応）',
          fixedKeyId: 'D_maj',
          fixedKeyLabel: 'Dメジャー（原曲キー・固定）',
          maxFret: 21,
          fretRange: [0, 5],
          bars: ODE_TO_JOY_BARS,
          chords: ODE_TO_JOY_CHORDS,
          defaultBpm: 92,
          keySig: 2,
          fixedShift: 2,
          staffOctaveShift: 0,
          preferFlat: false,
        },
        {
          id: 'bach_air',
          stage: 'Stage 1：入門〜中級デモ曲（21F対応）',
          kind: 'fixed',
          label: '2. バッハ：G線上のアリア（12小節）',
          shortLabel: 'バッハ：G線上のアリア',
          desc: 'ウィルヘルミ独奏版Cメジャー固定・1弦開放とハイポジションが歌うAパート完結版（21F対応）',
          fixedKeyId: 'C_maj',
          fixedKeyLabel: 'Cメジャー（固定）',
          maxFret: 21,
          fretRange: [0, 21],
          bars: BACH_AIR_BARS,
          chords: BACH_AIR_CHORDS,
          defaultBpm: 72,
          keySig: 0,
          fixedShift: 5,
          staffOctaveShift: -12,
          preferFlat: false,
        },
        {
          id: 'pachelbel_canon',
          stage: 'Stage 1：入門〜中級デモ曲（21F対応）',
          kind: 'fixed',
          label: '3. パッヘルベル：カノン（25小節）',
          shortLabel: 'パッヘルベル：カノン',
          desc: '原曲キーDメジャー固定（1オクターブ下・開放D/A/G共鳴）・主題〜8分カスケード〜終止（21F対応）',
          fixedKeyId: 'D_maj',
          fixedKeyLabel: 'Dメジャー（原曲キー・固定）',
          maxFret: 21,
          fretRange: [0, 21],
          bars: CANON_BARS,
          chords: CANON_CHORDS,
          defaultBpm: 112,
          keySig: 2,
          fixedShift: 12,
          staffOctaveShift: -12,
          preferFlat: false,
        },
        {
          id: 'bach_prelude_22',
          stage: 'Stage 2：上級ソロ＆全曲チャレンジ（21F／24F）',
          kind: 'fixed',
          label: '4. バッハ：無伴奏チェロ組曲 第1番（22小節）',
          shortLabel: 'バッハ：無伴奏チェロ組曲 第1番（22小節）',
          desc: 'BWV 1007 原曲キーGメジャー固定・16分音符で属調Dへ解決する第1部デモ版（0〜21F対応）',
          fixedKeyId: 'G_maj',
          fixedKeyLabel: 'Gメジャー（原曲キー・固定）',
          maxFret: 21,
          fretRange: [0, 21],
          bars: BACH_PRELUDE_22_BARS,
          chords: BACH_PRELUDE_22_CHORDS,
          defaultBpm: 66,
          keySig: 1,
          fixedShift: 0,
          staffOctaveShift: -12,
          preferFlat: false,
        },
        {
          id: 'bach_prelude_42',
          stage: 'Stage 2：上級ソロ＆全曲チャレンジ（21F／24F）',
          kind: 'fixed',
          label: '5. バッハ：無伴奏チェロ組曲 全曲（42小節・24F）',
          shortLabel: 'バッハ：無伴奏チェロ組曲 第1番 全曲',
          desc: 'BWV 1007 プレリュード全42小節おまけ版・最高音G4（1弦24F）まで原曲通り完奏（0〜24F対応）',
          fixedKeyId: 'G_maj',
          fixedKeyLabel: 'Gメジャー（原曲キー・固定）',
          maxFret: 24,
          fretRange: [0, 24],
          bars: BACH_PRELUDE_42_BARS,
          chords: BACH_PRELUDE_42_CHORDS,
          defaultBpm: 66,
          keySig: 1,
          fixedShift: 0,
          staffOctaveShift: -12,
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
    CLASSIC_BASS_PATTERNS,
    JAZZ_WALKING_PATTERNS,
    JAZZ_FOCUS_THEMES,
    CHROMATIC_4_PATTERNS,
    CHROMATIC_8_PATTERNS,
    getAllJazzFocusThemes,
    resolveAnyJazzFocus,
    getDefaultJazzFocus,
    resolveJazzFocus,
    splitMeasureChords,
    lowestRootMidi,
    getChordFormPositions,
    THEORY_LEVELS,
    FRET_ZONES,
    getZoneById,
    parseChord,
    computeOptimalFingering,
    generateProgressionEvents,
    generateJazzWalkingEvents,
    generateRootStudy,
    generateScalePractice,
    generateOpenStringDrill,
    generateScalePositionDrill,
    buildFixedEvents,
    transposeChordSymbol,
    transposeBars,
    resolveProgressionKey,
  };
})();
