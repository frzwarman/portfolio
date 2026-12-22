import { describe, expect, it } from "vitest";
import { orbit } from "./scene";

describe("orbit", () => {
  it("keeps the distance to the target and leaves the eye alone at zero", () => {
    const eye = new Float32Array([0, 1, 2]), target = new Float32Array([0, 0.5, 0]), up = new Float32Array([0, 1, 0]);
    orbit(eye, target, up, 0, 0);
    expect(Array.from(eye)).toEqual([0, 1, 2]);
    orbit(eye, target, up, 0.05, -0.03);
    expect(Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2])).toBeCloseTo(Math.hypot(0, 0.5, 2), 5);
    expect(eye[0]).toBeGreaterThan(0); // a positive yaw about +y swings a +z eye toward +x
  });
});
