import { sampleTrack, type Clip, type Track } from "@/motion/keyframes";

/** One track of a clip, ready to draw as a lane: keys as diamonds and the sampled curve as a path. */
export type Lane = {
  id: string;
  /** paper tracks ease with weight; panel tracks are the software stepping in */
  world: "paper" | "software";
  min: number;
  max: number;
  /** key times, and key values normalised to 0..1 (1 = max); duplicate keys dropped */
  keys: { t: number; y: number }[];
  /** the sampled curve in a 1000 x 100 box, y down */
  path: string;
};

export const LANE_W = 1000;
export const LANE_H = 100;
const EPS = 1e-6;

/** Value normalised to the lane's range; a flat track sits on the middle line. */
export function laneY(lane: Pick<Lane, "min" | "max">, v: number): number {
  if (!Number.isFinite(v)) return 0;
  const span = lane.max - lane.min;
  return span > 0 ? Math.min(1, Math.max(0, (v - lane.min) / span)) : 0.5;
}

export function lane(track: Track, samples = 200): Lane {
  const keys = track.keys.filter((k) => Number.isFinite(k.t) && Number.isFinite(k.v));
  const values = keys.map((k) => k.v);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const range = { min, max };

  const seen = new Set<string>();
  const diamonds: Lane["keys"] = [];
  for (const k of keys) {
    const t = Math.min(1, Math.max(0, k.t));
    const id = `${t}:${k.v}`;
    if (seen.has(id)) continue;
    seen.add(id);
    diamonds.push({ t, y: laneY(range, k.v) });
  }

  // Even samples plus each key time and the instant before it, so jumps and steps draw square.
  const ts = new Set<number>();
  for (let i = 0; i <= samples; i++) ts.add(i / samples);
  for (const k of diamonds) {
    ts.add(k.t);
    if (k.t > EPS) ts.add(k.t - EPS);
  }
  const clean: Track = { id: track.id, keys };
  const path = Array.from(ts)
    .sort((a, b) => a - b)
    .map((t, i) => {
      const x = (t * LANE_W).toFixed(1);
      const y = ((1 - laneY(range, sampleTrack(clean, t))) * LANE_H).toFixed(1);
      return `${i ? "L" : "M"}${x} ${y}`;
    })
    .join("");

  return { id: track.id, world: track.id.startsWith("panel.") ? "software" : "paper", min, max, keys: diamonds, path };
}

export function lanes(clip: Clip): Lane[] {
  return clip.tracks.map((track) => lane(track));
}
