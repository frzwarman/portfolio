/**
 * The worlds' shapes, drawn in characters: a hall's last row, a low sun, water, a shop's awning, three prints of an evening.
 * Where a word fits, it is the world's own. A Geist Mono character is 0.6 as wide as its line is high, so CSS sets the font
 * size from the width to fill and the number of columns (case-study.css).
 */
const draw = (cols: number, rows: number, at: (c: number, r: number) => string) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => at(c, r)).join("").trimEnd()).join("\n");
const letter = (word: string, i: number) => word[i % word.length];

/**
 * Forma's hall from behind: the last row's heads and shoulders in capitals, HADIR ("present"), and the row before it in dots. Someone sits every
 * 19.3 characters (--seat in case-study.css). In the seat that is free there is nobody's head: a key stands there.
 */
export const crowd = (cols: number, rows: number, free = -1) =>
  draw(cols, rows, (c, r) => {
    // an ellipse for the head and one for the shoulders, in lines from the middle of the head
    const sits = (size: number, shift: number, up: number, head = true) => {
      const x = (((c / 19.296 + shift) % 1) - 0.5) * 11.578 / size, y = (r - 2.495 + up) / size;
      return (head && Math.hypot(x / 2.016, y / 2.477) < 1) || Math.hypot(x / 4.551, (y - 7.604) / 4.378) < 1;
    };
    return sits(1.22, 0, 0, Math.floor(c / 19.296) !== free) ? letter("HADIR.", c + r * 2) : sits(0.7808, 0.5, 1.843) ? "." : " ";
  });

const RAMP = ".:-=+*#%@";
/** Solid at the top, thinning out into the haze. */
export const SUN = draw(72, 43, (c, r) => {
  const y = (r + 0.5) / 21.5 - 1;
  return Math.hypot((c + 0.5) / 36 - 1, y) > 1 ? " " : RAMP[Math.round(4 - y * 4)];
});

/** Where a tone ends: row by row it comes apart. */
export const EDGE = Array.from(RAMP, (_, i) => RAMP[RAMP.length - 1 - i].repeat(260));

/** Water from its surface down: every crest says FLOW, and the deeper, the emptier. */
export const sea = (cols: number, rows: number) =>
  draw(cols, rows, (c, r) => {
    const v = Math.sin(c * 0.17 + r * 1.1) + 0.6 * Math.sin(c * 0.071 - r * 0.7) + 0.35 * Math.sin(c * 0.37 + r * 2.1) + 0.9 - (r * 2.5) / rows;
    return v > 1.35 ? letter("FLOW", c) : v > 0.75 ? letter("flow", c) : v > 0.1 ? "~" : v > -0.45 ? "-" : " ";
  });

/** Twelve stripes with round ends. The open ones say OPEN, and at the very bottom of the scallop, NOPE. */
export const AWNING = draw(120, 9, (c, r) => {
  const drop = (r - 4.5) / 4;
  if (drop > 0 && Math.abs((c % 10) - 4.5) > 5 * Math.sqrt(1 - drop * drop)) return " ";
  return Math.floor(c / 10) % 2 ? "." : letter("OPEN", c + r);
});

/** Pixy's three prints: the same evening in three looks, the sun lower each time. */
export const PRINTS = ["@", "SMILE", "01"].map((look, at) =>
  draw(48, 18, (c, r) => {
    const x = (c + 0.5) * 0.6 - 14.4;
    if (r >= 14) return Math.abs(x) < 12.4 - r * 0.5 && (r + c) % 2 ? letter(look, c) : "=-_"[at];
    if (Math.hypot(x, r - 5.5 - at * 3.6) < 5.6) return letter(look, c);
    return (c * 7 + r * 13) % 11 ? " " : ".";
  }),
);

/** The 404's figure, in its own number: Dx Sitrus's 4, 38 columns wide. */
export const FOUR = `
                          440440440
                         4404404404
                        440440440
                      0440440440
                     0440440440
                    0440440440
                  4044044044
                 4044044044
                4044044044
               404404404
             4404404404
            4404404404
           4404404404
         0440440440
        0440440440         440440440
       0440440440          404404404
      044044044            044044044
    4044044044             440440440
   4044044044              404404404
  4044044044               044044044
 404404404                 440440440
   40440440440440440440440440440440440
                           044044044
                           440440440
                           404404404
                           0440440440
                           4404404404
                           40440440
                           044044
                           4404
                           40`.slice(1);
