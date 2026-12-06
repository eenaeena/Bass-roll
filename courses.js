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
    const m = symbol.match(/^([A-G](?:[#b♯♭])?)(maj7|m7b5|m7♭5|m7|m|7)?$/);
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

  // J.S. Bach — Air on the G String (BWV 1068, Verbatim Violin I / Solo Melody from Bach-Gesellschaft)
  // Transposed to G Major (D2=38 .. E3=52 -> 0F-9F), 16ths written as clean 8th notes at Adagio pulse
  const BACH_AIR_BARS = [
    [[47, 4]],                                                                                // Bar 1: B2 whole
    [[47, 1], [52, 0.5], [48, 0.5], [45, 0.5], [43, 0.5], [42, 0.5], [43, 0.5]],              // Bar 2: B2 E3 C3 A2 G2 F#2 G2
    [[42, 2], [38, 2]],                                                                       // Bar 3: F#2 - D2
    [[50, 4]],                                                                                // Bar 4: D3 whole
    [[50, 0.5], [47, 0.5], [41, 0.5], [40, 0.5], [45, 0.5], [44, 0.5], [50, 0.5], [48, 0.5]], // Bar 5: D3 B2 F2 E2 A2 G#2 D3 C3
    [[48, 4]],                                                                                // Bar 6: C3 whole
    [[48, 0.5], [45, 0.5], [40, 0.5], [38, 0.5], [43, 0.5], [42, 0.5], [48, 0.5], [47, 0.5]], // Bar 7: C3 A2 E2 D2 G2 F#2 C3 B2
    [[47, 3], [49, 0.5], [50, 0.5]],                                                          // Bar 8: B2. C#3 D3
    [[43, 1], [43, 0.5], [45, 0.5], [47, 1], [45, 0.5], [43, 0.5]],                           // Bar 9: G2 G2 A2 B2 A2 G2
    [[42, 0.5], [40, 0.5], [43, 1.5], [42, 0.5], [40, 1]],                                    // Bar 10: F#2 E2 G2. F#2 E2
    [[38, 3], [null, 1]],                                                                     // Bar 11: D2. (Part 1 cadence)
  ];
  const BACH_AIR_CHORDS = [
    'G', 'Em → A7', 'D', 'D7/F♯', 'B7',
    'Em', 'A7', 'G → E7', 'Am → D7', 'D7', 'D',
  ];

  // Johann Pachelbel — Canon in D (The Iconic Cascading 16th-Note Violin I Melody!)
  // Written as super-readable 8th notes (1 chord per bar, 8 bars total, D Major, F#1=30 .. G3=55)
  const CANON_BARS = [
    [[38, 1], [42, 0.5], [43, 0.5], [45, 1], [42, 0.5], [43, 0.5]],                           // Bar 1 (D):  D2 - F#2 G2 - A2 - F#2 G2
    [[45, 0.5], [33, 0.5], [35, 0.5], [37, 0.5], [38, 0.5], [40, 0.5], [42, 0.5], [43, 0.5]], // Bar 2 (A):  A2 A1 B1 C#2 D2 E2 F#2 G2
    [[42, 1], [38, 0.5], [40, 0.5], [42, 1], [30, 0.5], [31, 0.5]],                           // Bar 3 (Bm): F#2 - D2 E2 - F#2 - F#1 G1
    [[33, 0.5], [35, 0.5], [33, 0.5], [31, 0.5], [33, 0.5], [30, 0.5], [31, 0.5], [33, 0.5]], // Bar 4 (F#m): A1 B1 A1 G1 A1 F#1 G1 A1
    [[50, 1], [47, 0.5], [45, 0.5], [43, 1], [42, 0.5], [40, 0.5]],                           // Bar 5 (G):  D3 - B2 A2 - G2 - F#2 E2
    [[42, 0.5], [40, 0.5], [38, 0.5], [40, 0.5], [42, 0.5], [43, 0.5], [45, 0.5], [47, 0.5]], // Bar 6 (D):  F#2 E2 D2 E2 F#2 G2 A2 B2
    [[50, 1], [47, 0.5], [45, 0.5], [47, 1], [52, 0.5], [50, 0.5]],                           // Bar 7 (G):  D3 - B2 A2 - B2 - E3 D3
    [[49, 0.5], [47, 0.5], [49, 0.5], [50, 0.5], [52, 0.5], [54, 0.5], [55, 0.5], [52, 0.5]], // Bar 8 (A):  C#3 B2 C#3 D3 E3 F#3 G3 E3
  ];
  const CANON_CHORDS = ['D', 'A', 'Bm', 'F♯m', 'G', 'D', 'G', 'A'];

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
      measure.map(([midi, dur]) => [midi === null ? null : midi + semitones, dur])
    );
  }

  const ROMAN_MAP = {
    'I':    { offset: 0,  qual: '' },
    'IIm':  { offset: 2,  qual: 'm' },
    'IIIm': { offset: 4,  qual: 'm' },
    'IV':   { offset: 5,  qual: '' },
    'V':    { offset: 7,  qual: '' },
    'V7':   { offset: 7,  qual: '7' },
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
        ['Im', '♭VII', '♭VI', 'V7'],
        ['Im', 'IVm', 'V7', 'Im'],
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

  // Mostly whole..quarter notes, with occasional tasteful 8th-note patterns when rhythm moves
  const DRILL_RHYTHMS_CORE = {
    whole_half: [[4], [2, 2], [3, 1], [2, 1, 1]],
    quarter:    [[1, 1, 1, 1], [2, 2], [2, 1, 1], [1, 1, 2], [1, 2, 1], [3, 1]],
    with_rests: [[1, 1, -1, 1], [2, -1, 1], [1, -1, 1, 1], [1, 1, 1, -1], [2, 1, -1]],
    eighth:     [[1, 1, 1, 1], [1, 0.5, 0.5, 1, 1], [1, 1, 0.5, 0.5, 1], [2, 0.5, 0.5, 1], [1.5, 0.5, 1, 1]],
  };

  const LIGHT_EIGHTH_ACCENTS = [
    [1, 0.5, 0.5, 1, 1],
    [1, 1, 0.5, 0.5, 1],
    [2, 0.5, 0.5, 1],
  ];

  const VOCABULARIES = [
    {
      id: 'triad',
      label: 'トライアド',
      motifs: [[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 2, 0], [0, 2, 0, 1]],
    },
    {
      id: 'seventh',
      label: '7th',
      motifs: [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 2, 1], [0, 1, 3, 2]],
    },
    {
      id: 'penta',
      label: 'ペンタ',
      motifs: [[0, 1, 2, 3], [0, 2, 3, 2], [0, 1, 3, 4], [0, 3, 2, 1]],
    },
    {
      id: 'scale',
      label: 'スケール',
      motifs: [[0, 1, 2, 3], [0, 2, 1, 3], [0, 1, 2, 4], [0, 4, 3, 2]],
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

    // Anchor index 0 on the lowest playable root, ascending through matching tones then wrapping cleanly
    const anchorRoot = roots.length > 0 ? roots[0] : matching[0];
    const above = matching.filter(n => n >= anchorRoot).sort((a, b) => a - b);
    const below = matching.filter(n => n < anchorRoot).sort((a, b) => b - a);
    return above.concat(below);
  }

  function generateMusicalDrill(item, numMeasures, rhythmMode, mixRests, keyMode = 'random') {
    const isCOnly = item.musicalDrill === 'c_nat';
    const forceCMajor = keyMode === 'c_major';
    const C_MAJOR_PCS = [0, 2, 4, 5, 7, 9, 11];
    const pool = forceCMajor
      ? item.allowedMidis.filter(n => C_MAJOR_PCS.includes(((n % 12) + 12) % 12))
      : item.allowedMidis;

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
      keyPc = isMinor ? 9 : 0; // A Minor or C Major (both 100% white keys!)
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

    // 2) Pick Harmonic Rhythm Form (4-bar / 2-bar / 1-chord) & Roman Template
    let chordForm;
    if (numMeasures === 1) {
      chordForm = 'one';
    } else if (numMeasures === 2) {
      chordForm = Math.random() < 0.55 ? 'bar4' : 'one';
    } else {
      chordForm = pickOne(['bar4', 'bar2', 'one']);
    }

    const scaleGroup = isMinor ? ROMAN_TEMPLATES.minor : ROMAN_TEMPLATES.major;
    const romanTemplate = pickOne(scaleGroup[chordForm]).slice(0, numMeasures);
    const chords = romanTemplate.map(r => romanToChordSymbol(r, keyPc, preferFlat));
    const parsedChords = chords.map(parseChord);

    // 3) Pick Vocabulary randomly (トライアド / 7th / ペンタ / スケール)
    const vocab = pickOne(VOCABULARIES);

    // 4) Golden Balance Law:
    //    - Frequent chord changes (bar4) -> steady rhythm & consistent motif!
    //    - Moderate changes (bar2)       -> 2-bar paired rhythm & paired motif!
    //    - Static harmony (one chord)    -> active varied rhythm & varied motif (+ subtle 8th accents)!
    let rPool = (DRILL_RHYTHMS_CORE[rhythmMode] || DRILL_RHYTHMS_CORE.quarter).slice();
    if (chordForm === 'one' && rhythmMode !== 'whole_half' && rhythmMode !== 'eighth') {
      rPool = rPool.concat([pickOne(LIGHT_EIGHTH_ACCENTS)]);
    }
    const shuffledR = shuffleCopy(rPool);

    let rhythmForm, motifMode;
    if (numMeasures === 1) {
      rhythmForm = 'same';
      motifMode = 'fixed';
    } else if (chordForm === 'bar4') {
      rhythmForm = Math.random() < 0.82 ? 'same' : 'repeat2';
      motifMode = 'fixed';
    } else if (chordForm === 'bar2') {
      rhythmForm = Math.random() < 0.72 ? 'repeat2' : 'same';
      motifMode = 'paired';
    } else {
      rhythmForm = numMeasures === 2 ? 'diff' : (Math.random() < 0.75 ? 'diff' : 'repeat2');
      motifMode = 'varied';
    }

    const barRhythms = [];
    if (rhythmForm === 'same') {
      const p0 = shuffledR[0];
      for (let m = 0; m < numMeasures; m++) barRhythms.push(p0.slice());
    } else if (rhythmForm === 'repeat2') {
      const p0 = shuffledR[0];
      const p1 = shuffledR[1 % shuffledR.length];
      const seq = Math.random() < 0.65 ? [p0, p1, p0, p1] : [p0, p0, p1, p1];
      for (let m = 0; m < numMeasures; m++) barRhythms.push(seq[m].slice());
    } else {
      for (let m = 0; m < numMeasures; m++) {
        barRhythms.push(shuffledR[m % shuffledR.length].slice());
      }
    }

    // Apply optional rests cleanly (preserving beat-1 root & rhythm unity)
    const shouldMixRests = mixRests || rhythmMode === 'with_rests';
    if (shouldMixRests) {
      if (rhythmForm === 'same' && barRhythms[0].length >= 2) {
        const pat0 = barRhythms[0];
        if (!pat0.some(v => v < 0) && Math.random() < 0.45) {
          const restSlot = 1 + Math.floor(Math.random() * (pat0.length - 1));
          if (Math.abs(pat0[restSlot]) < 4) {
            for (let m = 0; m < numMeasures; m++) {
              barRhythms[m][restSlot] = -Math.abs(barRhythms[m][restSlot]);
            }
          }
        }
      } else {
        for (let m = 0; m < numMeasures; m++) {
          const pat = barRhythms[m];
          if (pat.length < 2) continue;
          let restCount = pat.filter(v => v < 0).length;
          const maxRests = pat.length >= 4 ? 2 : 1;
          for (let i = 1; i < pat.length; i++) {
            if (pat[i] < 0 || restCount >= maxRests) continue;
            if (pat[i - 1] < 0 || Math.abs(pat[i]) >= 4) continue;
            if (Math.random() < 0.16) {
              pat[i] = -Math.abs(pat[i]);
              restCount++;
            }
          }
        }
      }
    }

    // 5) Build Notes using Balanced Motif Mode (fixed / paired / varied) strictly inside `pool`
    const shuffledMotifs = shuffleCopy(vocab.motifs);
    const barMotifs = [];
    if (motifMode === 'fixed') {
      for (let m = 0; m < numMeasures; m++) barMotifs.push(shuffledMotifs[0]);
    } else if (motifMode === 'paired') {
      const m0 = shuffledMotifs[0];
      const m1 = shuffledMotifs[1 % shuffledMotifs.length];
      for (let m = 0; m < numMeasures; m++) barMotifs.push(m % 2 === 0 ? m0 : m1);
    } else {
      for (let m = 0; m < numMeasures; m++) barMotifs.push(shuffledMotifs[m % shuffledMotifs.length]);
    }

    const events = [];
    for (let m = 0; m < numMeasures; m++) {
      const ch = parsedChords[m];
      const pat = barRhythms[m];
      const motif = barMotifs[m];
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
          let degreeIdx;
          if (noteSlot === 0) {
            degreeIdx = 0; // Root on beat 1
          } else if (motifMode === 'varied' && m > 0 && Math.random() < 0.35) {
            degreeIdx = Math.floor(Math.random() * Math.min(len, 5));
          } else {
            degreeIdx = motif[noteSlot % motif.length];
          }
          const chosen = orderedNotes[degreeIdx % len];
          events.push({ startBeat: beatCursor, duration: dur, isRest: false, midi: chosen });
          noteSlot++;
        }
        beatCursor += dur;
      }
    }

    const romanStr = chordForm === 'one'
      ? `[${romanTemplate[0]}×${numMeasures}]`
      : `[${romanTemplate.join('-')}]`;
    const balanceTag = motifMode === 'fixed'
      ? '一定リズム＆統一音型'
      : (motifMode === 'paired' ? '2小節ペア構成' : '変化リズム＆自由音型');

    return {
      events,
      chords,
      keySig,
      preferFlat,
      subtitle: `${keyLabel} ${romanStr} ・ ${vocab.label} ・ ${balanceTag}`,
    };
  }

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
          id: 'simandl_1',
          kind: 'simandl',
          simandlMode: 'intervals',
          label: '5. シマンドル式 音階＆跳躍（8小節・新譜生成）',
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
          label: '6. シマンドル式 ポジション移動（8小節・新譜生成）',
          desc: 'コントラバス教本スタイル・0〜9F移動エチュードを無限生成（↻ 新譜対応）',
          fretRange: [0, 9],
          defaultBpm: 74,
          keySig: 0,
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
          keySig: 3,
          cMajorShift: 3,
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
          keySig: -1,
          cMajorShift: -5,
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
          keySig: 4,
          cMajorShift: -4,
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
          keySig: -2,
          cMajorShift: 2,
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
          keySig: 0,
          cMajorShift: 0,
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
          label: 'パッヘルベル：カノン 16分音符主旋律（8小節）',
          desc: '原調Dメジャー・有名な16分音符が連なる主旋律パート（見やすい倍テンポ8分表記）',
          fretRange: [0, 12],
          bars: CANON_BARS,
          chords: CANON_CHORDS,
          defaultBpm: 114,
          keySig: 2,
          cMajorShift: -2,
          preferFlat: false,
        },
        {
          id: 'bach_air',
          kind: 'fixed',
          label: 'バッハ：G線上のアリア 主旋律ソロ（11小節）',
          desc: 'BWV 1068 バイオリン1原曲主旋律（Gメジャー移調・0〜9Fで弾けるソロ版）',
          fretRange: [0, 9],
          cMajorFretRange: [0, 5],
          bars: BACH_AIR_BARS,
          chords: BACH_AIR_CHORDS,
          defaultBpm: 96,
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
    computeOptimalFingering,
    generateProgressionEvents,
    generateSimandlEtude,
    generateMusicalDrill,
    buildFixedEvents,
    transposeChordSymbol,
    transposeBars,
  };
})();
