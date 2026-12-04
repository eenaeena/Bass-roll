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
      penta: [0, 3, 5, 7, 10], // blues/minor-penta flavor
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
    const m = symbol.match(/^([A-G](?:[#b♯♭])?)(maj7|m7b5|m7♭5|m7|7)?$/);
    if (!m) return { symbol, pc: 0, quality: '7', def: QUALITIES['7'] };
    const rawRoot = m[1].replace('♯', '#').replace('♭', 'b');
    const pc = NOTE_PC[rawRoot] ?? 0;
    const rawQual = (m[2] || '7').replace('♭', 'b');
    const quality = QUALITIES[rawQual] ? rawQual : '7';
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

  function computeOptimalFingering(events, fretRange) {
    const [zMin, zMax] = fretRange || [0, 5];
    const noteIndices = [];
    const candLists = [];

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.isRest) continue;
      const all = getPositions(ev.midi);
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
      if (p.fret < zMin) cost += (zMin - p.fret) * 3.5;
      else if (p.fret > zMax) cost += (p.fret - zMax) * 3.5;
      // Slight preference for lower/mid positions when otherwise tied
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
          // Open strings don't require left-hand shift penalty as heavily
          const fretDist = (cur.fret === 0 || prev.fret === 0)
            ? Math.abs(cur.fret - prev.fret) * 0.35
            : Math.abs(cur.fret - prev.fret) * 1.25;
          const strDist = Math.abs(cur.stringIdx - prev.stringIdx) * 0.85;
          // Extra penalty for jumping more than 4 frets (hand shift)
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
  // Chord-Progression Walking Bass / Level Generator (Lv.1 .. Lv.6)
  // =========================================================================
  const THEORY_LEVELS = [
    { id: 1, label: 'Lv.1 ルート弾き', desc: '全音符・2分音符でコードのルートだけを追う初歩' },
    { id: 2, label: 'Lv.2 ルート＋5度', desc: '2ビート感覚でルートと5度を往復' },
    { id: 3, label: 'Lv.3 トライアド (1-3-5)', desc: '4分音符でコードの3和音を弾く基礎' },
    { id: 4, label: 'Lv.4 7thコードトーン', desc: '1-3-5-7 の4音でコード感を出すウォーキング基礎' },
    { id: 5, label: 'Lv.5 経過音ウォーキング', desc: '次のルートへ半音アプローチで繋ぐ実践ウォーキング' },
    { id: 6, label: 'Lv.6 ペンタ・8分装飾', desc: 'ペンタ・テンション・8分経過音を交えた応用ライン' },
  ];

  function generateProgressionEvents(chords, level, mixRests) {
    const events = [];
    const totalBars = chords.length;
    const parsed = chords.map(parseChord);

    for (let m = 0; m < totalBars; m++) {
      const cur = parsed[m];
      const next = parsed[(m + 1) % totalBars];
      const root = rootMidiForPc(cur.pc, 28, 41);
      const nextRoot = rootMidiForPc(next.pc, 28, 41);
      const beatStart = m * 4;

      const addNote = (offset, dur, midi) => {
        events.push({
          startBeat: beatStart + offset,
          duration: dur,
          isRest: false,
          midi: clampBassRange(midi, 28, 50),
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
        // Lv.1: Root only (whole note or half notes)
        if (Math.random() < 0.45) {
          addNote(0, 4, root);
        } else {
          addNote(0, 2, root);
          if (mixRests && m > 0 && Math.random() < 0.22) addRest(2, 2);
          else addNote(2, 2, root);
        }
      } else if (level === 2) {
        // Lv.2: Root + 5th (2-beat feel)
        const fifthUp = root + cur.def.fifth;
        const fifthDown = root + cur.def.fifth - 12;
        const fifth = (fifthDown >= 28 && Math.random() < 0.35) ? fifthDown : fifthUp;
        addNote(0, 2, root);
        if (mixRests && m > 0 && Math.random() < 0.16) addRest(2, 2);
        else addNote(2, 2, fifth);
      } else if (level === 3) {
        // Lv.3: Triad (1 - 3 - 5 - 3/8)
        const [i1, i3, i5] = cur.def.triad;
        const asc = Math.random() < 0.7;
        const seq = asc
          ? [root + i1, root + i3, root + i5, root + (Math.random() < 0.5 ? i3 : 12)]
          : [root + i1, root + i5, root + i3, root + i5];
        for (let b = 0; b < 4; b++) {
          if (mixRests && !(m === 0 && b === 0) && b === 3 && Math.random() < 0.16) {
            addRest(b, 1);
          } else {
            addNote(b, 1, seq[b]);
          }
        }
      } else if (level === 4) {
        // Lv.4: 7th chord tones (1 - 3 - 5 - 7)
        const [i1, i3, i5, i7] = cur.def.seventh;
        const desc = (root >= 36 && Math.random() < 0.45);
        const seq = desc
          ? [root + i1, root + i7 - 12, root + i5 - 12, root + i3]
          : [root + i1, root + i3, root + i5, root + i7];
        for (let b = 0; b < 4; b++) {
          if (mixRests && b === 3 && Math.random() < 0.14) addRest(b, 1);
          else addNote(b, 1, seq[b]);
        }
      } else if (level === 5) {
        // Lv.5: Chromatic / Diatonic Approach Walking Bass
        const [i1, i3, i5, i7] = cur.def.seventh;
        const b1 = root + i1;
        const b2 = root + (Math.random() < 0.7 ? i3 : cur.def.scale[1]);
        const b3Choices = [root + i5, root + i7, root + i3];
        // Pick b3 nearest to nextRoot
        b3Choices.sort((a, b) => Math.abs(a - nextRoot) - Math.abs(b - nextRoot));
        const b3 = b3Choices[Math.random() < 0.7 ? 0 : 1];
        // Beat 4: half-step below or half-step above nextRoot!
        const approach = (b3 < nextRoot) ? (nextRoot - 1) : (nextRoot + 1);
        const seq = [b1, b2, b3, approach];
        for (let b = 0; b < 4; b++) {
          if (mixRests && b === 2 && Math.random() < 0.10) addRest(b, 1);
          else addNote(b, 1, seq[b]);
        }
      } else {
        // Lv.6: Pentatonic, Tensions & 8th-note Passing Embellishments
        const penta = cur.def.penta;
        const scale = cur.def.scale;
        const b1 = root;
        const b2 = root + penta[1 + Math.floor(Math.random() * (penta.length - 1))];
        const b3 = root + scale[2 + Math.floor(Math.random() * 4)];
        const approach = (b3 < nextRoot) ? (nextRoot - 1) : (nextRoot + 1);

        // Choose a groovy 8th-note embellishment slot
        const style = Math.floor(Math.random() * 3);
        if (style === 0) {
          // Beat 2 has 8th-note pair
          addNote(0, 1, b1);
          addNote(1, 0.5, b2);
          addNote(1.5, 0.5, root + penta[Math.min(penta.length - 1, 2)]);
          if (mixRests && Math.random() < 0.14) addRest(2, 1);
          else addNote(2, 1, b3);
          addNote(3, 1, approach);
        } else if (style === 1) {
          // Beat 4 has 8th-note chromatic approach pickup
          addNote(0, 1, b1);
          addNote(1, 1, b2);
          addNote(2, 1, b3);
          addNote(3, 0.5, approach + (approach < nextRoot ? -1 : 1));
          addNote(3.5, 0.5, approach);
        } else {
          // Syncopated-feel beat 3 8th-note run
          addNote(0, 1, b1);
          if (mixRests && Math.random() < 0.15) addRest(1, 1);
          else addNote(1, 1, b2);
          addNote(2, 0.5, b3);
          addNote(2.5, 0.5, b3 + 2);
          addNote(3, 1, approach);
        }
      }
    }

    return events;
  }

  // =========================================================================
  // Authentic Public-Domain Score Builders (Classical & Method Etudes)
  // =========================================================================
  function buildFixedEvents(bars) {
    // bars: array of measures, each measure is array of [midiOrNull, duration]
    const events = [];
    for (let m = 0; m < bars.length; m++) {
      let beat = m * 4;
      for (const [midi, dur] of bars[m]) {
        if (midi === null) {
          events.push({ startBeat: beat, duration: dur, isRest: true, midi: null });
        } else {
          events.push({ startBeat: beat, duration: dur, isRest: false, midi });
        }
        beat += dur;
      }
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

  // J.S. Bach — Air on the G String (Solo Melody Arrangement in G Major, 8 bars, 2F-9F)
  const BACH_AIR_BARS = [
    [[47, 4]],                                                // B2 (long iconic singing opening note)
    [[47, 1.5], [48, 0.5], [47, 1], [45, 1]],                 // B - C - B - A
    [[52, 2], [49, 1], [45, 1]],                              // E3 - C#3 - A2 (iconic upward leap)
    [[50, 1.5], [48, 0.5], [47, 1], [45, 1]],                 // D3 - C3 - B2 - A2
    [[48, 2], [45, 1], [42, 1]],                              // C3 - A2 - F#2
    [[47, 1.5], [45, 0.5], [43, 1], [42, 1]],                 // B2 - A2 - G2 - F#2
    [[45, 1], [43, 0.5], [42, 0.5], [40, 1], [42, 1]],        // A2 - G2 - F#2 - E2 - F#2
    [[43, 3], [null, 1]],                                     // G2 resolve
  ];
  const BACH_AIR_CHORDS = ['G', 'Em → D', 'C → C♯dim', 'D7 → B7', 'Em → A7', 'D7', 'Am7 → D7', 'G'];

  // Pachelbel — Canon Famous Melody Solo Arrangement in G Major (8 bars: theme + 8th variation)
  const CANON_BARS = [
    [[47, 2], [45, 2]],                                       // B2 - A2
    [[43, 2], [42, 2]],                                       // G2 - F#2
    [[40, 2], [38, 2]],                                       // E2 - D2
    [[40, 2], [42, 2]],                                       // E2 - F#2
    [[43, 0.5], [47, 0.5], [50, 0.5], [48, 0.5], [47, 0.5], [43, 0.5], [47, 0.5], [45, 0.5]],
    [[43, 0.5], [40, 0.5], [43, 0.5], [50, 0.5], [48, 0.5], [52, 0.5], [50, 0.5], [48, 0.5]],
    [[47, 0.5], [43, 0.5], [45, 0.5], [47, 0.5], [48, 0.5], [47, 0.5], [45, 0.5], [43, 0.5]],
    [[45, 0.5], [43, 0.5], [42, 0.5], [45, 0.5], [43, 2]],
  ];
  const CANON_CHORDS = ['G → D', 'Em → Bm', 'C → G', 'C → D', 'G → D', 'Em → Bm', 'C → G', 'C → D → G'];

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
    [[36, 1], [38, 1], [31, 2]],                              // C D G-
    [[40, 1], [40, 1], [41, 1], [43, 1]],                     // E E F G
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

  // Simandl-style Double Bass Method Etude #1: 1st Position C Major Scale & Thirds (8 bars)
  const SIMANDL_1_BARS = [
    [[36, 1], [38, 1], [40, 1], [41, 1]], // C D E F
    [[43, 1], [45, 1], [47, 1], [48, 1]], // G A B C
    [[48, 1], [47, 1], [45, 1], [43, 1]], // C B A G
    [[41, 1], [40, 1], [38, 1], [36, 1]], // F E D C
    [[36, 1], [40, 1], [38, 1], [41, 1]], // C E D F (thirds)
    [[40, 1], [43, 1], [41, 1], [45, 1]], // E G F A
    [[43, 1], [40, 1], [38, 1], [35, 1]], // G E D B
    [[36, 2], [null, 2]],                 // C half + rest
  ];

  // Simandl-style Method Etude #2: Low-to-Mid Position Shift (0-4F -> 5-8F, 8 bars)
  const SIMANDL_2_BARS = [
    [[28, 1], [31, 1], [33, 1], [35, 1]], // E G A B (0-3F)
    [[36, 1], [38, 1], [40, 1], [43, 1]], // C D E G
    [[45, 1], [47, 1], [48, 1], [50, 1]], // A B C D (shift up)
    [[52, 2], [50, 1], [48, 1]],          // E D C
    [[47, 1], [45, 1], [43, 1], [40, 1]], // B A G E
    [[38, 1], [36, 1], [33, 1], [31, 1]], // D C A G
    [[28, 1], [31, 1], [33, 1], [35, 1]], // E G A B
    [[33, 2], [null, 2]],                 // A resolve
  ];

  // =========================================================================
  // 4 Courses Registry
  // =========================================================================
  const COURSES = [
    {
      id: 'method',
      label: '教本コース',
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
          preferFlat: false,
        },
        {
          id: 'nat_0_3',
          kind: 'drill',
          label: '3. 0〜3F（Cメジャー）',
          desc: '開放〜3Fのナチュラル音（♯/♭なし）',
          fretRange: [0, 3],
          allowedMidis: [28, 29, 31, 33, 35, 36, 38, 40, 41, 43, 45],
          lockPerMeasure: false,
          stepwiseBias: 0.72,
          defaultRhythm: 'quarter',
          defaultMeasures: 4,
          defaultBpm: 76,
          preferFlat: false,
        },
        {
          id: 'zone_0_4',
          kind: 'drill',
          label: '4. 0〜4F 全音域',
          desc: '重複ゼロの1対1ゾーン（半音あり）',
          fretRange: [0, 4],
          allowedMidis: Array.from({ length: 20 }, (_, i) => 28 + i),
          lockPerMeasure: false,
          stepwiseBias: 0.65,
          defaultRhythm: 'with_rests',
          defaultMeasures: 4,
          defaultBpm: 76,
          preferFlat: false,
        },
        {
          id: 'simandl_1',
          kind: 'fixed',
          label: '5. シマンドル式 C音階＆3度（8小節）',
          desc: 'コントラバス教本スタイル・1stポジション順次進行＆3度跳躍',
          fretRange: [0, 5],
          bars: SIMANDL_1_BARS,
          chords: null,
          defaultBpm: 78,
          preferFlat: false,
        },
        {
          id: 'simandl_2',
          kind: 'fixed',
          label: '6. シマンドル式 ポジション移動（8小節）',
          desc: 'コントラバス教本スタイル・ロー〜ハイポジション移動練習',
          fretRange: [0, 9],
          bars: SIMANDL_2_BARS,
          chords: null,
          defaultBpm: 74,
          preferFlat: false,
        },
      ],
    },
    {
      id: 'blues',
      label: 'ブルースコース',
      items: [
        {
          id: 'blues_a',
          kind: 'progression',
          label: 'A7 ブルース（12小節）',
          desc: '定番12小節ブルース進行 in A（レベル別ウォーキング自動生成）',
          chords: ['A7', 'D7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'],
          fretRange: [0, 5],
          defaultLevel: 3,
          defaultBpm: 88,
          preferFlat: false,
        },
        {
          id: 'blues_f',
          kind: 'progression',
          label: 'F7 ジャズブルース（12小節）',
          desc: 'ジャズ定番Fブルース進行（II-Vターンアラウンド入り・12小節）',
          chords: ['F7', 'B♭7', 'F7', 'F7', 'B♭7', 'B♭7', 'F7', 'D7', 'Gm7', 'C7', 'F7', 'C7'],
          fretRange: [0, 5],
          defaultLevel: 4,
          defaultBpm: 92,
          preferFlat: true,
        },
        {
          id: 'blues_e',
          kind: 'progression',
          label: 'E7 ブルース（12小節・開放活用）',
          desc: '開放弦E/A/Dをフル活用できるEブルース進行（12小節）',
          chords: ['E7', 'A7', 'E7', 'E7', 'A7', 'A7', 'E7', 'E7', 'B7', 'A7', 'E7', 'B7'],
          fretRange: [0, 4],
          defaultLevel: 2,
          defaultBpm: 84,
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
          desc: 'スタンダード定番の4度進行32小節（ルート→トライアド→7th→経過音→装飾）',
          chords: [
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7',
            'Am7♭5', 'D7', 'Gm7', 'Gm7', 'Cm7', 'F7', 'B♭maj7', 'B♭maj7',
            'Am7♭5', 'D7', 'Gm7', 'C7', 'Am7♭5', 'D7', 'Gm7', 'G7',
          ],
          fretRange: [0, 6],
          defaultLevel: 1,
          defaultBpm: 96,
          preferFlat: true,
        },
        {
          id: 'ii_v_i_16',
          kind: 'progression',
          label: 'II-V-I 循環スタンダード（16小節・C）',
          desc: 'ジャズの基礎 II-V-I とターンアラウンドを反復習得（16小節）',
          chords: [
            'Dm7', 'G7', 'Cmaj7', 'Cmaj7',
            'Dm7', 'G7', 'Cmaj7', 'A7',
            'Dm7', 'G7', 'Em7', 'A7',
            'Dm7', 'G7', 'Cmaj7', 'G7',
          ],
          fretRange: [0, 5],
          defaultLevel: 4,
          defaultBpm: 96,
          preferFlat: false,
        },
        {
          id: 'high_jazz_8',
          kind: 'progression',
          label: '枯葉進行（前半8小節・5〜9F枠）',
          desc: 'ハイポジション枠（5〜9F）で同音異弦を体感しながら練習',
          chords: ['Cm7', 'F7', 'B♭maj7', 'E♭maj7', 'Am7♭5', 'D7', 'Gm7', 'Gm7'],
          fretRange: [5, 9],
          defaultLevel: 3,
          defaultBpm: 88,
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
          bars: BACH_PRELUDE_BARS,
          chords: BACH_PRELUDE_CHORDS,
          defaultBpm: 72,
          preferFlat: false,
        },
        {
          id: 'pachelbel_canon',
          kind: 'fixed',
          label: 'パッヘルベル：カノン メロディーソロ（8小節）',
          desc: '定番メロディー＆8分音符変奏を4弦ベースソロ用に編曲（Gメジャー）',
          fretRange: [0, 9],
          bars: CANON_BARS,
          chords: CANON_CHORDS,
          defaultBpm: 68,
          preferFlat: false,
        },
        {
          id: 'bach_air',
          kind: 'fixed',
          label: 'バッハ：G線上のアリア メロディーソロ（8小節）',
          desc: '誰もが知る美しい主旋律をベースソロ用に編曲（Gメジャー）',
          fretRange: [2, 9],
          bars: BACH_AIR_BARS,
          chords: BACH_AIR_CHORDS,
          defaultBpm: 58,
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
          preferFlat: false,
        },
      ],
    },
  ];

  return {
    COURSES,
    THEORY_LEVELS,
    computeOptimalFingering,
    generateProgressionEvents,
    buildFixedEvents,
  };
})();
