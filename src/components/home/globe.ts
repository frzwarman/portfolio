/** The Earth in characters. Land and sea, one bit for every two degrees, row by row from the north: thresholded from the
 *  Earth texture Atlas itself uses (Solar System Scope / INOVE, CC BY 4.0, credited on its card). */
const BITS = atob(
  "//////////////////////////////////////////////////////////////////////////////////////////////////////8AAAAAAAAAP////////////////////wAAAAAAAABAH/////////////8P///wAAIAAAAAAAAP////////////wP///wAAAAAAAAAAAAAAD////wAf/8AAP//wAAAAAAAAD/wAAAP//AAAD//ygAP//AAAAAAAAA//8AAAADADAAAPwz/AD/8AAAAAAADO///8/8AAAP/8/AAAAwB/8AAAD/AAzP////////wP//8/88A8D/AAAAP/z///////////AP/////8AwD8AMAA8/P///////////AP/////AAAAwAAAD8////////////8AP8////ADAAAAAADwz//////////DwADAD///ADAAAAAADw/////////8AAAAAAA///wD8AAAAAAw/////////8AwAAAAA////D/AAAAPDD/////////wAwAAAAAP///D/wAAAPP//////////8AwAAAAAP/////AAAAD///////////8AAAAAAAD////8AAAAD///////////8AAAAAAAD//8/8AAAAD///////////8AAAAAAAD///P8AAAAA//w/P//////wAAAAAAAD////AAAAAPwPwPP//////DAAAAAAAD////AAAAAPATz/P/////8AAAAAAAAD///8AAAAAPADP/H/////MAAAAAAAAA///8AAAAAMAAP///////AMAAAAAAAA///8AAAAAD/AA///////A8AAAAAAAAP//wAAAAAP/AA///////AAAAAAAAAAP//wAAAAAP/z////////AAAAAAAAAAD/AAAAAAA/////P/////AAAAAAAAAAA/AAAAAAA///+/D/////AAAAAAAAAAA/AAAAAAD/////wD////AAAAAAAAAAAPAAAAAAD////P/D///8AAAAAAAAAAAPAAAAAAD////P/A/z/AAAAAAAAAAAAPMAwAAAD////P8A/D/AAAAAAAAAAAAD8AAAAAD////zwA/A/AAAAAAAAAAAAAPAAAAAD////zwAMA/AAAAAAAAAAAAADAAAAAD////8AAMAPAAAAAAAAAAAAAADwAAAD////8wAMADAAAAAAAAAAAAAAz/AAAA/////wAAAAAAAAAAAAAAAAAAD/AAAA/////AAAAAAMAAAAAAAAAAAAD/8AAAMD///AAAAMDAAAAAAAAAAAAAD/8AAAAD///AAAA8MAAAAAAAAAAAAAP//AAAAD//8AAAAM/AAAAAAAAAAAAAP//AAAAD/8wAAAAM8AAAAAAAAAAAAAP//8AAAA//wAAAAPMAMAAAAAAAAAAAP///AAAA//wAAAAAAAPAAAAAAAAAAAP///AAAA//wAAAAAwADwAAAAAAAAAAP///AAAA//wAAAAAAAAAAAAAAAAAAAD///AAAAP/wAAAAAAAAAAAAAAAAAAAD//8AAAA//wAAAAAAAwAAAAAAAAAAAD//8AAAA//wAAAAAAPxAAAAAAAAAAAA//8AAAA//zAAAAAAP/AAAAAAAAAAAAf/8AAAA//DAAAAAA//wAAAAAAAAAAAP/8AAAA//DAAAAAD//wAAAAAAAAAAAf/wAAAAP/DAAAAAH//8AAAAAAAAAAA//AAAAAP8AAAAAAP//8AAAAAAAAAAA//AAAAAP8AAAAAAD//8AAAAAAAAAAA//AAAAAP8AAAAAAD//8AAAAAAAAAAA/8AAAAAHwAAAAAAD//8AAAAAAAAAAA/8AAAAADwAAAAAADwP8AAAAAAAAAAA/wAAAAAAAAAAAAAAAD4AAAAAAAAAAA/wAAAAAAAAAAAAAAADwAAAAAAAAAAA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAwAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAMAAz/MP4AAAAAAAAAAAAPAAAAAAAAH/+D/////8AAAAAAAAAAA/AAAAP/////9///////8AAAAAAADgA/AAAP///////////////AAAAA/8D///AAA///////////////4AAAD///////wAD///////////////4A/P///////wBx///////////////////////////7D///////////////////AA///////////////////////////w//////////////////////////////////////////////////////////////////////////////////////////",
);
/** The same with a byte for each place, 255 for land: HeroLiquid's shader reads it as a picture. */
export const LAND = { cols: 180, rows: 90, map: Uint8Array.from({ length: 180 * 90 }, (_, i) => ((BITS.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1) * 255) };
/** Jakarta in the middle: how the Earth stands while its world is held. */
export const HOME = 106.8 / 360;
export const SUN = [-0.37, 0.46, 0.81]; // a unit vector: right, up, towards the reader
export const LEAN = 0.32; // how far its axis leans, in radians
export const GLOBE = { cols: 100, rows: 60 }; // a mono character is 0.6 as wide as its line is high (Worlds.module.css)

/** The globe seen with the meridian `turn` (in whole turns, east) in the middle: land in capitals by day and in small letters at dusk, the sea in dots, the night left empty. */
export function globe(turn: number): string {
  const { cols, rows } = GLOBE;
  return Array.from({ length: rows }, (_, j) => {
    const y = 1 - ((j + 0.5) / rows) * 2;
    return Array.from({ length: cols }, (_, i) => {
      const x = ((i + 0.5) / cols) * 2 - 1;
      const r = x * x + y * y;
      if (r > 1) return " ";
      const z = Math.sqrt(1 - r);
      const east = x * Math.cos(LEAN) + y * Math.sin(LEAN);
      const north = y * Math.cos(LEAN) - x * Math.sin(LEAN);
      const lon = Math.atan2(east, z) / Math.PI / 2 + 1.5 + turn;
      const at = Math.floor((0.5 - Math.asin(north) / Math.PI) * LAND.rows) * LAND.cols + (Math.floor(lon * LAND.cols) % LAND.cols);
      const light = x * SUN[0] + y * SUN[1] + z * SUN[2];
      const letter = "ESCAPE."[(i + j * 3) % 7];
      return LAND.map[at] ? (light > 0.35 ? letter : light > 0.1 ? letter.toLowerCase() : light > 0 ? "." : " ") : light > 0.3 && i % 2 === 0 ? "." : " ";
    }).join("").trimEnd();
  }).join("\n");
}
