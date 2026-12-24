/**
 * Plays the score (score.ts) with the Web Audio API and nothing else: no files, no worklets, no network.
 *
 * Every instrument is one short recording worked out here by a formula, the first time it is needed. A note is then one
 * buffer source, at the speed that gives its pitch, and one gain, which is far less work for a phone than oscillators
 * and filters for every note. What costs a real guitarist a row of pedals (more strings, chorus, overdrive) is worked into
 * the recordings, so it is paid for once.
 *
 * The way through: players -> duck -> room and echo -> tape wobble -> the lid (a low-pass and a high-pass) -> level
 * -> fade -> limiter -> ceiling -> meter -> out. buildGraph works the same on a live and on an offline context.
 */
import { WORLDS, type World } from "@/laptop/worlds";
import { clamp01 } from "@/motion/progress";
import { LAYERS, PLAYER, TICK, chordFor, noteFor, notesAt, type Layer, type Mix, type Voice } from "./score";

export { mixAt } from "./score";

/** The recordings' sample rate: half the usual, so half the work and half the memory, and nothing here needs more than 12 kHz. */
export const RATE = 24000;
/** Notes are handed to the audio thread this many seconds early, so a busy page never makes the music stumble. */
const AHEAD = 0.4;
/** How often the scheduler looks for notes to hand over. */
const PUMP_MS = 100;
/** Time constant of every change of the mix, in seconds: quick enough to follow a scroll, slow enough never to click. */
const GLIDE = 0.12;
const FADE_IN = 0.35; // time constants: about a second in, 0.4 s out
const FADE_OUT = 0.08;
const STRUCK = 0.01; // a chord asked for by hand is there at once, also in the middle of the way in
const FADE_OUT_MS = 450;
/** Parts pushed in the same instant are strummed this far apart, in seconds; those that would wait longer than PATIENCE are dropped. */
const STRUM = 0.035;
const PATIENCE = 0.28;

const { sin, exp, tanh, PI, min, max, abs } = Math;
/** Noise, the same on every visit. */
const noise = (i: number) => {
  const a = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d);
  const b = Math.imul(a ^ (a >>> 12), 0x297a2d39);
  return (b ^ (b >>> 15)) / 2 ** 31;
};
const hz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** One turn of a wave, worked out once and then read as often as wanted: harmonic n is as loud as loud(n) says. */
const cycle = (harmonics: number, loud: (n: number) => number) => {
  const turn = new Float32Array(2048);
  for (let n = 1; n <= harmonics; n++) for (let i = 0, a = loud(n); i < 2048; i++) turn[i] += a * sin((n * i * PI) / 1024);
  return (turns: number) => turn[(turns * 2048) & 2047];
};
/** A string plucked at a fraction of its length: the harmonics that would stand still there are missing. dull: how soon the higher ones fade out. */
const plucked = (harmonics: number, where: number, dull: number) => cycle(harmonics, (n) => (sin(n * PI * where) * exp(-n / dull)) / n);

/** f(t, i) is the wave at t seconds, sample i, for a note at f0 turns a second. */
type Wave = (f0: number) => (t: number, i: number) => number;
/**
 * pitch: the note recorded, as a MIDI number. secs: how long. gain: its loudness beside the others. release: how fast it
 * is damped, a time constant in seconds. attack: how fast it comes, the same; rise: instead, it swells over its whole
 * length and stops, like a tape played backwards. bend: how far below its pitch it starts, in cents, as if the tremolo
 * arm were let go.
 */
type Sound = { pitch: number; secs: number; gain: number; release: number; wave: Wave; attack?: number; rise?: true; bend?: number; loop?: true };

export const SOUNDS: Record<Voice | "air", Sound> = {
  // the wall: five strings a few cents apart, already a little overdriven (the amplifier in buildGraph does the rest).
  // Each makes a whole number of turns in three seconds, so it loops without a seam
  wall: {
    pitch: 58, secs: 3, gain: 0.066, attack: 0.03, release: 0.14, bend: 60, loop: true,
    wave: () => {
      const string = plucked(20, 0.21, 11);
      const strings = [694, 697, 699, 701, 705].map((turns, k) => [turns / 3, k * 0.37]);
      return (t) => {
        let v = 0;
        for (const [f, from] of strings) v += string(f * t + from);
        return tanh(0.9 * v);
      };
    },
  },
  // the same strings far away and backwards: hardly any edge, wider apart
  swell: {
    pitch: 68, secs: 2, gain: 0.2, release: 0.06, rise: true, loop: true,
    wave: () => {
      const string = plucked(6, 0.3, 3);
      return (t, i) => string(411 * t) + string(415 * t + 0.3) + string(419.5 * t + 0.7) + 0.05 * noise(i);
    },
  },
  // somebody singing "oo" with more breath than voice
  breath: {
    pitch: 69, secs: 2, gain: 0.115, attack: 0.12, release: 0.16, bend: 70, loop: true,
    wave: () => {
      const throat = cycle(7, (n) => [1, 0.5, 0.1, 0.05, 0.05, 0.07, 0.03][n - 1]);
      return (t, i) => {
        const turns = 440 * t + 0.12 * sin(10 * PI * t);
        return throat(turns) + 0.6 * throat(turns * 1.00341 + 0.4) + (0.22 + 0.08 * sin(3 * PI * t)) * (noise(i) - noise(i - 3));
      };
    },
  },
  // a bass guitar and a pick: the edge goes first, the weight stays
  bass: {
    pitch: 36, secs: 1.8, gain: 0.125, release: 0.04,
    wave: (f0) => {
      const edge = plucked(24, 0.07, 14);
      const weight = plucked(4, 0.3, 2);
      return (t, i) => tanh(2.2 * weight(f0 * t) * exp(-t / 1.1) + 3 * edge(f0 * t) * exp(-t / 0.5)) + 0.12 * noise(i) * exp(-t / 0.004);
    },
  },
  // the same guitar at the other end of its neck, through a chorus: a copy a little sharp
  pick: {
    pitch: 61, secs: 1.4, gain: 0.18, release: 0.05,
    wave: (f0) => {
      const edge = plucked(18, 0.09, 14);
      const weight = plucked(4, 0.3, 2);
      return (t, i) => {
        const [a, b] = [f0 * 0.9975 * t, f0 * 1.0025 * t];
        return tanh((weight(a) + weight(b)) * exp(-t / 0.7) + 1.5 * (edge(a) + edge(b)) * exp(-t / 0.3)) + 0.1 * noise(i) * exp(-t / 0.003);
      };
    },
  },
  // two plucked strings, one a shade longer than the other: each a shaped wave going round and round, losing a little of its edge each time
  string: {
    pitch: 60, secs: 1.8, gain: 0.3, release: 0.12,
    wave: () => {
      const lines = [91, 92].map((n, k) => Float32Array.from({ length: n }, (_, i) => (i < n * 0.28 ? 1 : -0.39) + 0.2 * noise(i + k * 1000)));
      return (_, i) => {
        let sum = 0;
        for (const line of lines) {
          const at = i % line.length;
          const v = line[at];
          line[at] = (v + line[(i + 1) % line.length]) * 0.498;
          sum += v;
        }
        return sum;
      };
    },
  },
  // a cold machine: a hollow wave, its filter snapping shut
  pulse: {
    pitch: 72, secs: 0.6, gain: 0.23, release: 0.02,
    wave: (f0) => {
      const open = cycle(17, (n) => ((n % 2) * exp(-n / 14)) / n);
      const shut = cycle(3, (n) => (n % 2) / n);
      return (t) => (open(f0 * t) * exp(-t / 0.07) + 0.6 * shut(f0 * t)) * exp(-t / 0.2);
    },
  },
  glass: {
    pitch: 84, secs: 3, gain: 0.28, release: 0.25,
    wave: (f0) => {
      const w = 2 * PI * f0;
      return (t) => (sin(w * t) + 0.6 * sin(1.003 * w * t)) * exp(-t / 1.2) + 0.2 * sin(2.756 * w * t) * exp(-t / 0.35);
    },
  },
  // a pushed part: a string touched at its middle so that only the overtone rings, with the tick of a key in front of it
  cap: {
    pitch: 72, secs: 1.8, gain: 0.17, release: 0.3,
    wave: (f0) => {
      const w = 2 * PI * f0;
      return (t, i) => sin(w * t) * exp(-t / 0.6) + 0.5 * sin(1.004 * w * t) * exp(-t / 0.5) + 0.3 * sin(2 * w * t) * exp(-t / 0.15) + 0.2 * noise(i) * exp(-t / 0.002);
    },
  },
  kick: {
    pitch: 60, secs: 0.8, gain: 0.28, release: 0.1,
    wave: () => (t, i) => tanh(2 * sin(2 * PI * (46 * t + 2.8 * (1 - exp(-t / 0.028)))) * exp(-t / 0.18)) + 0.12 * noise(i) * exp(-t / 0.003),
  },
  // a drum and the hall behind it, which answers a moment later and dies slowly
  snare: {
    pitch: 60, secs: 1.4, gain: 0.27, release: 0.12,
    wave: () => {
      let far = 0;
      return (t, i) => {
        far += (noise(i) - far) * 0.35;
        return 0.6 * sin(2 * PI * (172 * t + 0.6 * (1 - exp(-t / 0.02)))) * exp(-t / 0.09) + 0.3 * noise(i) * exp(-t / 0.05) + 1.2 * far * (1 - exp(-t / 0.03)) * exp(-t / 0.36);
      };
    },
  },
  // a thin cymbal, all wash
  hat: {
    pitch: 60, secs: 1, gain: 0.1, release: 0.1,
    wave: () => (t, i) => (noise(i) - 1.6 * noise(i - 1) + 0.7 * noise(i - 2)) * (0.6 * exp(-t / 0.04) + 0.4 * exp(-t / 0.3)),
  },
  // the key bar: a small dry click with a little body under it
  click: {
    pitch: 60, secs: 0.06, gain: 0.1, release: 0.02,
    wave: () => (t, i) => noise(i) * exp(-t / 0.0015) + 0.6 * sin(2 * PI * 1700 * t) * exp(-t / 0.004) + 0.5 * sin(2 * PI * 380 * t) * exp(-t / 0.009),
  },
  // an amplifier left on: its hiss, and its hum, which is tuned to the G sharp that is in every chord
  air: {
    pitch: 60, secs: 4, gain: 0.012, release: 0.1, loop: true,
    wave: () => (t, i) => 0.5 * (noise(i) + noise(i - 1)) + 0.7 * sin(2 * PI * 52 * t) + 0.35 * sin(2 * PI * 104 * t) + 0.15 * sin(2 * PI * 312 * t),
  },
};

/** The side each player stands on while others play. It steps to the middle as it takes the stage. */
const SIDE: Record<World, number> = { forma: 0.8, takar: -0.8, arus: 0.8, siteos: -0.8, pixy: 0.8 };

/** The meter's four bands: [first bin, end bin, dB that shows as nothing, dB that shows as full]. Measured, so that each one moves over most of its height once the lid is open, and the upper two lie still while it is shut. */
const BANDS = [[0, 2, -50, -22], [2, 6, -50, -27], [6, 16, -62, -34], [16, 48, -76, -44]] as const;

export type TickKind = "down" | "up";

/** Builds the band and everything it plays through on ctx. Nothing sounds until pump has been called and fade has opened it. */
export function buildGraph(ctx: BaseAudioContext) {
  const gain = (value: number, ...to: (AudioNode | AudioParam)[]) => {
    const g = ctx.createGain();
    g.gain.value = value;
    to.forEach((n) => g.connect(n as AudioNode)); // connect takes either; its types want to know which
    return g;
  };
  const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    f.connect(to);
    return f;
  };

  /** Leaves what is quiet alone (tanh is straight near 0) and lets nothing past `top`. */
  const squeeze = (top: number, to: AudioNode) => {
    const s = ctx.createWaveShaper();
    s.curve = Float32Array.from({ length: 2049 }, (_, i) => top * tanh((i / 1024 - 1) / top));
    s.connect(to);
    return s;
  };

  // ---- from the way out back to the players
  const meter = ctx.createAnalyser();
  meter.fftSize = 256;
  meter.smoothingTimeConstant = 0.6;
  meter.connect(ctx.destination);
  // the ceiling: whatever comes in, nothing louder than -5 dB gets out
  const ceiling = squeeze(0.6, meter);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.18;
  limiter.connect(gain(0.7, ceiling)); // takes back the gain the compressor adds by itself
  const fader = gain(0, limiter);
  const level = gain(0, fader);
  const low = filter("highpass", 20, 0, level);
  const cutoff = filter("lowpass", 20000, 1, low); // the first mix sets it

  // a worn tape: the whole band drifts eight cents up and down
  const tape = ctx.createDelay(0.1);
  tape.delayTime.value = 0.02;
  tape.connect(cutoff);
  const drift = ctx.createOscillator();
  drift.frequency.value = 0.55;
  drift.connect(gain(0.0014, tape.delayTime));
  drift.start();

  // the room: noise dying away for 1.3 seconds, duller as it goes and without its deepest end, which would only boom. What
  // comes out goes round again, a moment later and softer, so it dies away over three seconds at the price of a short one
  const reverb = ctx.createConvolver();
  const tail = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
  const quieter = exp(-1 / (0.55 * ctx.sampleRate)); // the two decays, a sample at a time: exp for every sample would hold up the page
  const duller = exp(-1 / (0.3 * ctx.sampleRate));
  for (let c = 0; c < 2; c++) {
    const d = tail.getChannelData(c);
    for (let i = 0, v = 0, deep = 0, loud = 1, bright = 0.5; i < d.length; i++, loud *= quieter, bright *= duller) {
      v += (noise(i + c * 1e6) - v) * (0.1 + bright);
      deep += (v - deep) * 0.02;
      d[i] = (v - deep) * loud;
    }
  }
  reverb.buffer = tail;
  const room = gain(0, tape);
  reverb.connect(room);
  const again = ctx.createDelay(1);
  again.delayTime.value = 0.6;
  reverb.connect(gain(0.35, again));
  again.connect(reverb);

  const hall = gain(0.7, tape, gain(1.6, reverb)); // the drums, at its far end: more of the room than of themselves
  const floor = gain(1, tape, gain(0.1, reverb)); // the bass stays near and dry
  // a chorus: a wavering copy added on the left and taken away on the
  // right, so it is wide in stereo and gone without a trace in mono
  const sides = ctx.createChannelMerger(2);
  sides.connect(tape);
  const left = ctx.createGain();
  const right = ctx.createGain();
  left.connect(sides, 0, 0);
  right.connect(sides, 0, 1);
  const waver = ctx.createDelay(0.1);
  waver.delayTime.value = 0.013;
  drift.connect(gain(0.0025, waver.delayTime));
  waver.connect(left);
  waver.connect(right);
  const duck = gain(1, tape, reverb, waver); // everything else makes room for the kick
  // an echo three ticks later, for the five players and the pushed parts
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 3 * TICK;
  echo.connect(gain(0.35, echo, duck));
  const stage = gain(1, duck, gain(0.5, echo));

  const pans = {} as Record<World, StereoPannerNode>;
  const buses = {} as Record<Layer, GainNode>;
  for (const layer of LAYERS) {
    const world = WORLDS.find((w) => w === layer);
    if (world) (pans[world] = ctx.createStereoPanner()).connect(stage);
    buses[layer] = gain(0, world ? pans[world] : layer === "drums" ? hall : layer === "bass" ? floor : duck);
  }

  // the amplifier: all the strings of the wall push it at once, so a chord comes out as one sound and not as five
  const amp = squeeze(0.12, buses.wall);

  // ---- the recordings, each made the first time it is asked for
  const bank: Partial<Record<Voice | "air", AudioBuffer>> = {};
  const record = (voice: Voice | "air"): AudioBuffer => {
    const made = bank[voice];
    if (made) return made;
    const { pitch, secs, wave, loop } = SOUNDS[voice];
    const n = Math.round(secs * RATE);
    const buffer = ctx.createBuffer(1, n, RATE);
    const d = buffer.getChannelData(0);
    const f = wave(hz(pitch));
    let peak = 0;
    for (let i = 0; i < n; i++) {
      d[i] = f(i / RATE, i) * (loop ? 1 : min(1, i / 24, (n - i) / 480)); // a one-shot begins and ends at nothing: no clicks
      peak = max(peak, abs(d[i]));
    }
    for (let i = 0; i < n; i++) d[i] /= peak;
    return (bank[voice] = buffer);
  };

  /** Makes one recording that is still missing; false when there is none. Together they take a slow phone a quarter of a second, too long to do at once. */
  const rehearse = () => (Object.keys(SOUNDS) as (Voice | "air")[]).some((voice) => !bank[voice] && record(voice));

  /** One note: a recording at the speed of its pitch, let go after `secs`. It takes itself apart when it is over. */
  const play = (voice: Voice | "air", pitch: number, at: number, secs: number, vel: number, to: AudioNode) => {
    const s = SOUNDS[voice];
    const source = ctx.createBufferSource();
    source.buffer = record(voice);
    source.loop = !!s.loop;
    const speed = 2 ** ((pitch - s.pitch) / 12);
    source.playbackRate.value = speed * 2 ** (-(s.bend ?? 0) / 1200);
    if (s.bend) source.playbackRate.setTargetAtTime(speed, at, 0.18);
    const soft = s.attack || s.rise;
    const g = gain(soft ? 0 : vel * s.gain, to);
    if (s.attack) g.gain.setTargetAtTime(vel * s.gain, at, s.attack);
    if (s.rise) {
      g.gain.setValueAtTime(vel * s.gain * 0.01, at);
      g.gain.exponentialRampToValueAtTime(vel * s.gain, at + secs);
    }
    g.gain.setTargetAtTime(0, at + secs, s.release);
    source.connect(g);
    source.start(at);
    source.stop(at + secs + 5 * s.release);
    source.onended = () => g.disconnect();
  };

  // ---- the mix
  let mix: Mix | null = null;
  const aims = new Map<AudioParam, number>();
  const glide = (param: AudioParam, value: number) => {
    if (aims.get(param) === value) return;
    // the first mix is where the music starts, not somewhere it travels to
    if (mix) param.setTargetAtTime(value, ctx.currentTime, GLIDE);
    else param.setValueAtTime(value, ctx.currentTime);
    aims.set(param, value);
  };
  const set = (next: Mix) => {
    glide(cutoff.frequency, next.cutoff);
    glide(low.frequency, next.low);
    glide(room.gain, next.room);
    glide(level.gain, next.level);
    for (const layer of LAYERS) glide(buses[layer].gain, next.gain[layer]);
    // the smaller the speaker (it loses its low end), the closer together its two sides
    const width = 20 / next.low;
    glide(left.gain, 0.55 * width);
    glide(right.gain, -0.55 * width);
    for (const w of WORLDS) glide(pans[w].pan, SIDE[w] * (1 - next.gain[w]) * width);
    mix = next;
  };

  // ---- time
  let start = -1; // when tick 0 sounded, or would have
  let next = 0; // the first tick not handed over yet
  /** Hands over every note due in the next AHEAD seconds. */
  const pump = (now = ctx.currentTime) => {
    if (start < 0) {
      start = now + 0.08;
      play("air", 60, now, 1e6, 1, buses.air);
    }
    next = max(next, Math.ceil((now - start) / TICK)); // after a long hitch, carry on from now instead of playing what was missed
    for (; start + next * TICK < now + AHEAD; next++)
      for (const n of notesAt(next)) {
        if (!mix || mix.gain[n.layer] < 0.01) continue; // nobody would hear it
        const at = start + (next + n.at) * TICK;
        play(n.voice, n.pitch, at, n.len * TICK, n.vel, n.voice === "wall" ? amp : buses[n.layer]);
        if (n.voice === "kick") {
          duck.gain.setTargetAtTime(1 - 0.25 * mix.gain.drums, at, 0.01);
          duck.gain.setTargetAtTime(1, at + 0.08, 0.12);
        }
      }
  };

  /** The tick to take a pressed note's harmony from: a little ahead, so that one just before the chord changes already belongs to the next. */
  const soon = (at: number) => max(0, (at - start) / TICK + 2);
  let lastPart = 0;
  /** A pushed part of the machine: its note, on the chord of the moment. strength is 0 to 1. */
  const note = (index: number, count: number, strength: number) => {
    const now = ctx.currentTime;
    const at = max(now, lastPart + STRUM);
    if (at > now + PATIENCE) return;
    lastPart = at;
    play("cap", noteFor(index, count, soon(at)), at, 1, 0.25 + 0.75 * clamp01(strength), stage);
  };
  /** Number key n (1 to 5): the chord of the moment, rolled, by the player of the world it opens. */
  const chord = (n: number) => {
    const world = WORLDS[n - 1];
    const now = ctx.currentTime;
    fader.gain.setTargetAtTime(1, now, STRUCK);
    if (world) chordFor(world, soon(now)).forEach((pitch, i) => play(PLAYER[world], pitch, now + i * STRUM, 1, 0.55, stage));
  };

  /** The key bar's own click: past the lid and the level, because the bar is not inside the laptop. */
  const tick = (kind: TickKind) => play("click", kind === "down" ? 58 : 65, ctx.currentTime, 0.05, kind === "down" ? 1 : 0.6, fader);

  const bins = new Float32Array(meter.frequencyBinCount);
  /** How loud it is right now, 0 to 1: all of it, or one of four bands from low (0) to high (3). */
  const loud = (band?: number): number => {
    if (band === undefined) return BANDS.reduce((sum, _, b) => sum + loud(b), 0) / BANDS.length;
    const [from, to, silent, full] = BANDS[band];
    meter.getFloatFrequencyData(bins);
    let power = 0;
    for (let i = from; i < to; i++) power += 10 ** (bins[i] / 10);
    return clamp01((10 * Math.log10(power) - silent) / (full - silent));
  };

  return {
    set,
    rehearse,
    pump,
    note,
    chord,
    tick,
    level: loud,
    fade: (open: boolean) => fader.gain.setTargetAtTime(open ? 1 : 0, ctx.currentTime, open ? FADE_IN : FADE_OUT),
  };
}

export type LaptopSound = ReturnType<typeof createSound>;

/**
 * The laptop's sound, switched on and off. Pass the context made inside the press that asked for sound: an iPhone only
 * lets a context start there, and this file arrives a moment later.
 */
export function createSound(ctx: AudioContext = new AudioContext()) {
  const graph = buildGraph(ctx);
  let on = false;
  let pumping = 0;
  let later = 0; // the next step on the way in or out
  const begin = () => {
    if (graph.rehearse()) return void (later = window.setTimeout(begin)); // a task each, so the page keeps moving
    graph.pump();
    graph.fade(true);
    pumping ||= window.setInterval(graph.pump, PUMP_MS);
  };
  const wake = () => {
    clearTimeout(later);
    void ctx.resume();
    begin();
  };
  const sleep = () => {
    graph.fade(false);
    clearTimeout(later);
    later = window.setTimeout(() => {
      clearInterval(pumping);
      pumping = 0;
      void ctx.suspend(); // the clock stops with it: the music picks up where it left off
    }, FADE_OUT_MS);
  };
  const onVisible = () => (document.hidden ? sleep() : wake());
  return {
    start() {
      if (on) return;
      on = true;
      document.addEventListener("visibilitychange", onVisible);
      if (!document.hidden) wake();
    },
    stop() {
      if (!on) return;
      on = false;
      document.removeEventListener("visibilitychange", onVisible);
      sleep();
    },
    set: graph.set,
    note: graph.note,
    chord: graph.chord,
    tick: graph.tick,
    level: graph.level,
  };
}
