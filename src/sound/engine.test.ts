import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEATS } from "@/laptop/beats";
import { WORLDS } from "@/laptop/worlds";
import { buildGraph, createSound, mixAt, RATE, SOUNDS } from "./engine";
import { chordFor, LOOP, notesAt, PLAYER, TICK, type Layer, type Mix, type Note } from "./score";

type Source = { buffer: { data: Float32Array }; at: number; until: number; loop: boolean; playbackRate: { value: number }; onended: () => void; out: { gone?: true } };

/** A context that writes down what it is asked for instead of making a sound. Its nodes are not mocks: the band makes thousands. */
function fakeContext() {
  const sources: Source[] = [];
  const buffers: Float32Array[] = [];
  const count = { nodes: 0 };
  const nothing = () => {};
  const PARAMS = ["gain", "frequency", "Q", "delayTime", "pan", "threshold", "knee", "ratio", "attack", "release", "playbackRate"];
  const node = () => (count.nodes++, {
    ...Object.fromEntries(PARAMS.map((k) => [k, { value: 0, setTargetAtTime: nothing, setValueAtTime: nothing, exponentialRampToValueAtTime: nothing }])),
    stop(this: { until?: number }, until: number) {
      this.until = until;
    },
    start(this: { at?: number }, at: number) {
      this.at = at;
    },
    disconnect(this: { gone?: true }) {
      this.gone = true;
    },
    frequencyBinCount: 128,
    getFloatFrequencyData: (a: Float32Array) => a.fill(-60),
    connect(this: { out?: unknown }, to: unknown) {
      this.out = to;
    },
  });
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
    createBuffer: (_: number, length: number) => {
      const data = new Float32Array(length);
      buffers.push(data);
      return { data, getChannelData: () => data };
    },
    createBufferSource: () => {
      const made = node() as unknown as Source;
      sources.push(made);
      return made;
    },
    ...Object.fromEntries(["Gain", "BiquadFilter", "Delay", "Convolver", "StereoPanner", "ChannelMerger", "Oscillator", "Analyser", "WaveShaper", "DynamicsCompressor"].map((k) => [`create${k}`, node])),
  };
  return { ctx: ctx as unknown as AudioContext & { currentTime: number }, sources, buffers, count };
}

/** How strongly f sounds in the first 0.4 s of a recording. */
const strength = (data: Float32Array, f: number) => {
  let re = 0;
  let im = 0;
  for (let i = 0; i < RATE * 0.4; i++) {
    re += data[i] * Math.cos((2 * Math.PI * f * i) / RATE);
    im += data[i] * Math.sin((2 * Math.PI * f * i) / RATE);
  }
  return Math.hypot(re, im);
};

describe("the band", () => {
  it("hands over every note that can be heard, once, and none that cannot", () => {
    for (const beat of [BEATS.desk, BEATS.bang, BEATS.arus]) {
      const { ctx, sources } = fakeContext();
      const mix = mixAt(beat, "film");
      const graph = buildGraph(ctx);
      graph.set(mix);
      for (; ctx.currentTime < LOOP * TICK; (ctx as { currentTime: number }).currentTime += 0.1) graph.pump();
      const due = Array.from({ length: LOOP * 2 }, (_, t) => t).flatMap((t) => notesAt(t).filter((n) => mix.gain[n.layer] >= 0.01).map((n) => t + n.at));
      const starts = sources.map((x) => x.at);
      const last = Math.max(...starts);
      expect(starts.length - 1).toBe(due.filter((t) => t * TICK + 0.08 <= last + 1e-6).length); // the one more is the amplifier's hiss
      expect(last).toBeGreaterThan(LOOP * TICK);
    }
  });

  it("carries on from now after a long hitch, instead of playing what was missed", () => {
    const { ctx, sources } = fakeContext();
    const graph = buildGraph(ctx);
    graph.set(mixAt(BEATS.desk, "film"));
    graph.pump();
    (ctx as { currentTime: number }).currentTime = 10;
    const before = sources.length;
    graph.pump();
    for (const x of sources.slice(before)) expect(x.at).toBeGreaterThanOrEqual(10);
  });

  it("takes a note apart when it is over", () => {
    const { ctx, sources } = fakeContext();
    const graph = buildGraph(ctx);
    graph.note(0, 5, 1);
    graph.chord(1);
    graph.chord(0); // there is no such key
    graph.tick("down");
    expect(sources).toHaveLength(1 + 4 + 1);
    for (const x of sources) {
      x.onended();
      expect(x.out.gone).toBe(true);
    }
  });

  it("answers every reply of the talk in About, which can have more of them than the film has worlds", () => {
    const { ctx, sources } = fakeContext();
    const graph = buildGraph(ctx);
    for (let n = 1; n <= WORLDS.length + 1; n++) graph.chord(n);
    expect(sources).toHaveLength(4 * (WORLDS.length + 1));
  });

  it("lets a chord through at once, also while the sound is still fading in", () => {
    const { ctx } = fakeContext();
    const moves: number[][] = [];
    const make = ctx.createGain.bind(ctx);
    ctx.createGain = () => {
      const node = make();
      node.gain.setTargetAtTime = (...move) => (moves.push(move), node.gain);
      return node;
    };
    const graph = buildGraph(ctx);
    graph.fade(true);
    const [slow] = moves.splice(0).map((move) => move[2]);
    graph.chord(1);
    expect(slow).toBeGreaterThan(0.2);
    expect(moves[0]).toEqual([1, 0, 0.01]);
  });

  it("strums the parts pushed in one instant, and drops those that would come too late", () => {
    const { ctx, sources } = fakeContext();
    const graph = buildGraph(ctx);
    for (let i = 0; i < 60; i++) graph.note(i, 60, 1);
    const starts = sources.map((x) => x.at);
    expect(starts.length).toBeLessThan(12);
    expect(new Set(starts).size).toBe(starts.length);
  });
});

describe("the recordings", () => {
  it("are sound, begin and end at nothing, and are in tune", () => {
    const { ctx, sources } = fakeContext();
    const graph = buildGraph(ctx);
    const all = mixAt(BEATS.fold, "film");
    graph.set(all);
    for (; ctx.currentTime < 6; (ctx as { currentTime: number }).currentTime += 0.1) graph.pump();
    graph.note(0, 5, 1);
    graph.tick("down");
    const buffers = Array.from(new Set(sources.map((x) => x.buffer.data)));
    expect(buffers).toHaveLength(Object.keys(SOUNDS).length);
    for (const data of buffers) {
      expect(data.every((v) => Math.abs(v) <= 1.0001)).toBe(true); // which also says that none is NaN
      expect(Math.max(...Array.from(data.slice(0, 4800), (v) => Math.abs(v)))).toBeGreaterThan(0.05);
    }
    for (const voice of ["bass", "pick", "string", "glass", "cap"] as const) {
      const { pitch, secs } = SOUNDS[voice];
      const data = buffers.find((b) => b.length === Math.round(secs * RATE) && Math.abs(b[0]) < 1e-9 && tuned(b, pitch));
      expect(data, `${voice} is in tune`).toBeTruthy();
      expect(Math.abs(data![data!.length - 1])).toBeLessThan(0.01);
    }
  });
  /** The strongest pitch within half a semitone is the one it says it is, give or take 8 hundredths. */
  const tuned = (data: Float32Array, pitch: number) => {
    const cents = Array.from({ length: 26 }, (_, i) => i * 4 - 50);
    const heard = cents.map((c) => strength(data, 440 * 2 ** ((pitch - 69 + c / 100) / 12)));
    return Math.abs(cents[heard.indexOf(Math.max(...heard))]) <= 8;
  };
});

describe("the budget", () => {
  it("keeps the recordings within 26 s and the room at 1.3 s: a longer one costs a phone half as much work again", () => {
    const { ctx, buffers } = fakeContext();
    const graph = buildGraph(ctx);
    while (graph.rehearse());
    expect(buffers[0].length).toBeLessThanOrEqual(1.3 * 48000);
    expect(buffers.slice(1).reduce((sum, b) => sum + b.length, 0)).toBeLessThanOrEqual(26 * RATE);
  });

  it("never has more than 42 notes in the air, nor more than 44 nodes standing", () => {
    const { ctx, sources, count } = fakeContext();
    const graph = buildGraph(ctx);
    expect(count.nodes).toBeLessThanOrEqual(44); // two for each world: its loudness and its side
    graph.set(mixAt(BEATS.fold, "film"));
    for (; ctx.currentTime < LOOP * TICK; (ctx as { currentTime: number }).currentTime += 0.1) graph.pump();
    const over = (x: Source) => (x.loop ? x.until : Math.min(x.until, x.at + x.buffer.data.length / RATE / x.playbackRate.value));
    const alive = sources.map(({ at }) => sources.filter((x) => x.at <= at && over(x) > at).length);
    expect(Math.max(...alive)).toBeLessThanOrEqual(42);
  });
});

describe("the room", () => {
  it("can go round through itself without building up: at no pitch does it come out much louder than it went in", () => {
    const { ctx, buffers } = fakeContext();
    buildGraph(ctx);
    const tail = buffers[0]; // the browser evens it out to this loudness
    const even = (0.00125 * 44100) / 48000 / Math.sqrt(tail.reduce((sum, v) => sum + v * v, 0) / tail.length);
    const heard = (f: number) => {
      let re = 0;
      let im = 0;
      for (let i = 0; i < tail.length; i++) {
        re += tail[i] * Math.cos((2 * Math.PI * f * i) / 48000);
        im += tail[i] * Math.sin((2 * Math.PI * f * i) / 48000);
      }
      return even * Math.hypot(re, im);
    };
    const loudest = Math.max(...Array.from({ length: 60 }, (_, i) => heard(30 * 2 ** (i / 8))));
    expect(loudest).toBeGreaterThan(0.1);
    expect(loudest).toBeLessThan(2); // of which a third goes round again
  });
});

describe("the loudness", () => {
  const { ctx, buffers } = fakeContext();
  const graph = buildGraph(ctx);
  while (graph.rehearse());
  const names = Object.keys(SOUNDS) as (keyof typeof SOUNDS)[];
  const recording = (voice: keyof typeof SOUNDS) => buffers[1 + names.indexOf(voice)];

  it("comes from recordings that lie around zero, and loops that close without a click", () => {
    for (const voice of names) {
      const d = recording(voice);
      expect(Math.abs(d.reduce((sum, v) => sum + v, 0) / d.length), voice).toBeLessThan(0.01);
      if (!SOUNDS[voice].loop) continue;
      const steps = Array.from(d, (v, i) => Math.abs(v - d[(i || d.length) - 1]));
      expect(steps[0], voice).toBeLessThanOrEqual(Math.max(...steps.slice(1)));
    }
  });

  /** The energy of one note at full loudness, before the room, the lid and the limiter. */
  const known = new Map<string, number>();
  const energy = ({ voice, pitch, len }: Note) => {
    const id = `${voice} ${pitch} ${len}`;
    if (!known.has(id)) {
      const { pitch: own, gain, loop, rise } = SOUNDS[voice];
      const d = recording(voice);
      const speed = 2 ** ((pitch - own) / 12);
      const heard = loop ? d : d.subarray(0, len * TICK * RATE * speed);
      const secs = loop ? len * TICK : heard.length / RATE / speed;
      known.set(id, (heard.reduce((sum, v) => sum + v * v, 0) / heard.length) * secs * gain ** 2 * (rise ? 0.1 : 1));
    }
    return known.get(id)!;
  };
  /** How strong the band is with a mix, in dB: every note of the loop, or those of some layers. */
  const strong = (mix: Mix, plays: (layer: Layer) => boolean = () => true) => {
    const all = Array.from({ length: LOOP * 2 }, (_, t) => notesAt(t)).flat().filter((n) => plays(n.layer));
    return 10 * Math.log10(all.reduce((sum, n) => sum + energy(n) * (n.vel * mix.gain[n.layer] * mix.level) ** 2, 0) / (2 * LOOP * TICK));
  };

  it("is least behind the lid and most when everything folds together, with the worlds in between, none far from the others", () => {
    const [shut, end, desk, fold, ...worlds] = (["shut", "end", "desk", "fold", ...WORLDS] as const).map((beat) => strong(mixAt(BEATS[beat], "film")));
    const rest = strong(mixAt(1, "rest"));
    expect(Math.max(shut, end)).toBeLessThan(Math.min(desk, rest) - 3);
    expect(Math.max(...worlds)).toBeLessThan(desk);
    expect(rest).toBeLessThan(desk);
    expect(fold).toBeGreaterThan(desk + 0.5);
    expect(Math.max(...worlds) - Math.min(...worlds)).toBeLessThan(5);
  });

  it("is led in every world by its own player, who is stronger than all the others there together", () => {
    for (const w of WORLDS) {
      const mix = mixAt(BEATS[w], "film");
      expect(strong(mix, (layer) => layer === w), w).toBeGreaterThan(strong(mix, (layer) => layer !== w));
    }
  });

  it("is much the same for every number key", () => {
    const keys = WORLDS.map((w) => 10 * Math.log10(chordFor(w, 0).reduce((sum, pitch) => sum + energy({ layer: w, voice: PLAYER[w], pitch, at: 0, len: 1 / TICK, vel: 1 }), 0)));
    expect(Math.max(...keys) - Math.min(...keys)).toBeLessThan(5);
  });
});

describe("the switch", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const hide = (hidden: boolean) => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("lets the context rest once the music has faded out, and not while it plays", () => {
    const { ctx } = fakeContext();
    const sound = createSound(ctx);
    sound.set(mixAt(0, "film"));
    sound.start();
    vi.advanceTimersByTime(5000);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.suspend).not.toHaveBeenCalled();
    sound.stop();
    expect(ctx.suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(sound.level()).toBeGreaterThanOrEqual(0);
  });

  it("rests while the tab is hidden, and stays off if it was off", () => {
    const { ctx } = fakeContext();
    const sound = createSound(ctx);
    sound.start();
    hide(true);
    vi.advanceTimersByTime(500);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    hide(false);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    sound.stop();
    vi.advanceTimersByTime(500);
    hide(true);
    hide(false);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it("makes its recordings one at a time before it plays, and leaves off if it is switched off meanwhile", () => {
    const { ctx, sources } = fakeContext();
    const sound = createSound(ctx);
    sound.set(mixAt(BEATS.desk, "film"));
    sound.start();
    expect(sources).toHaveLength(0);
    vi.advanceTimersToNextTimer();
    sound.stop();
    vi.advanceTimersByTime(5000);
    expect(sources).toHaveLength(0);
    sound.start();
    vi.advanceTimersByTime(100);
    expect(sources.length).toBeGreaterThan(5);
    sound.stop();
  });

  it("does not suspend a sound that was switched on again during the fade", () => {
    const { ctx } = fakeContext();
    const sound = createSound(ctx);
    sound.start();
    sound.stop();
    vi.advanceTimersByTime(200);
    sound.start();
    vi.advanceTimersByTime(1000);
    expect(ctx.suspend).not.toHaveBeenCalled();
  });
});
