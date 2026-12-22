/** The Earth in characters. Land and sea, one bit for every two degrees, row by row from the north: thresholded from the
 *  Earth texture Atlas itself uses (Solar System Scope / INOVE, CC BY 4.0, credited under the recording). */
const LAND =
  "//////////////////////////////////////////////////////////////////////////////////////////////////////8AAAAAAAAAP////////////////////wAAAAAAAABAH/////////////8P///wAAIAAAAAAAAP////////////wP///wAAAAAAAAAAAAAAD////wAf/8AAP//wAAAAAAAAD/wAAAP//AAAD//ygAP//AAAAAAAAA//8AAAADADAAAPwz/AD/8AAAAAAADO///8/8AAAP/8/AAAAwB/8AAAD/AAzP////////wP//8/88A8D/AAAAP/z///////////AP/////8AwD8AMAA8/P///////////AP/////AAAAwAAAD8////////////8AP8////ADAAAAAADwz//////////DwADAD///ADAAAAAADw/////////8AAAAAAA///wD8AAAAAAw/////////8AwAAAAA////D/AAAAPDD/////////wAwAAAAAP///D/wAAAPP//////////8AwAAAAAP/////AAAAD///////////8AAAAAAAD////8AAAAD///////////8AAAAAAAD//8/8AAAAD///////////8AAAAAAAD///P8AAAAA//w/P//////wAAAAAAAD////AAAAAPwPwPP//////DAAAAAAAD////AAAAAPATz/P/////8AAAAAAAAD///8AAAAAPADP/H/////MAAAAAAAAA///8AAAAAMAAP///////AMAAAAAAAA///8AAAAAD/AA///////A8AAAAAAAAP//wAAAAAP/AA///////AAAAAAAAAAP//wAAAAAP/z////////AAAAAAAAAAD/AAAAAAA/////P/////AAAAAAAAAAA/AAAAAAA///+/D/////AAAAAAAAAAA/AAAAAAD/////wD////AAAAAAAAAAAPAAAAAAD////P/D///8AAAAAAAAAAAPAAAAAAD////P/A/z/AAAAAAAAAAAAPMAwAAAD////P8A/D/AAAAAAAAAAAAD8AAAAAD////zwA/A/AAAAAAAAAAAAAPAAAAAD////zwAMA/AAAAAAAAAAAAADAAAAAD////8AAMAPAAAAAAAAAAAAAADwAAAD////8wAMADAAAAAAAAAAAAAAz/AAAA/////wAAAAAAAAAAAAAAAAAAD/AAAA/////AAAAAAMAAAAAAAAAAAAD/8AAAMD///AAAAMDAAAAAAAAAAAAAD/8AAAAD///AAAA8MAAAAAAAAAAAAAP//AAAAD//8AAAAM/AAAAAAAAAAAAAP//AAAAD/8wAAAAM8AAAAAAAAAAAAAP//8AAAA//wAAAAPMAMAAAAAAAAAAAP///AAAA//wAAAAAAAPAAAAAAAAAAAP///AAAA//wAAAAAwADwAAAAAAAAAAP///AAAA//wAAAAAAAAAAAAAAAAAAAD///AAAAP/wAAAAAAAAAAAAAAAAAAAD//8AAAA//wAAAAAAAwAAAAAAAAAAAD//8AAAA//wAAAAAAPxAAAAAAAAAAAA//8AAAA//zAAAAAAP/AAAAAAAAAAAAf/8AAAA//DAAAAAA//wAAAAAAAAAAAP/8AAAA//DAAAAAD//wAAAAAAAAAAAf/wAAAAP/DAAAAAH//8AAAAAAAAAAA//AAAAAP8AAAAAAP//8AAAAAAAAAAA//AAAAAP8AAAAAAD//8AAAAAAAAAAA//AAAAAP8AAAAAAD//8AAAAAAAAAAA/8AAAAAHwAAAAAAD//8AAAAAAAAAAA/8AAAAADwAAAAAADwP8AAAAAAAAAAA/wAAAAAAAAAAAAAAAD4AAAAAAAAAAA/wAAAAAAAAAAAAAAADwAAAAAAAAAAA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAwAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAMAAz/MP4AAAAAAAAAAAAPAAAAAAAAH/+D/////8AAAAAAAAAAA/AAAAP/////9///////8AAAAAAADgA/AAAP///////////////AAAAA/8D///AAA///////////////4AAAD///////wAD///////////////4A/P///////wBx///////////////////////////7D///////////////////AA///////////////////////////w//////////////////////////////////////////////////////////////////////////////////////////";
const W = 180;
const H = 90;
export const GLOBE = { cols: 100, rows: 60 }; // a mono character is 0.6 as wide as its line is high (.globe in Atlas.module.css)
/** Jakarta in the middle: the globe's last turn, and the one the server draws. */
export const HOME = 106.8 / 360;
const SUN = [-0.37, 0.46, 0.81]; // a unit vector: right, up, towards the reader
const LEAN = 0.32; // how far its axis leans, in radians
const DAY = "=+*#%@@";
const SEA = "  .......";

let land: string | undefined;
/** The globe seen with the meridian `turn` (in whole turns, east) in the middle: lines of characters, dense where the sun is. */
export function globe(turn: number): string {
  const bits = (land ??= atob(LAND));
  const { cols, rows } = GLOBE;
  let out = "";
  for (let j = 0; j < rows; j++) {
    const y = 1 - ((j + 0.5) / rows) * 2;
    for (let i = 0; i < cols; i++) {
      const x = ((i + 0.5) / cols) * 2 - 1;
      const r = x * x + y * y;
      if (r > 1) {
        out += " ";
        continue;
      }
      const z = Math.sqrt(1 - r);
      const east = x * Math.cos(LEAN) + y * Math.sin(LEAN);
      const north = y * Math.cos(LEAN) - x * Math.sin(LEAN);
      const lon = Math.atan2(east, z) / Math.PI / 2 + 0.5 + turn;
      const at = Math.min(H - 1, Math.floor((0.5 - Math.asin(north) / Math.PI) * H)) * W + (Math.floor(lon * W) % W);
      const isLand = (bits.charCodeAt(at >> 3) >> (7 - (at & 7))) & 1;
      const light = x * SUN[0] + y * SUN[1] + z * SUN[2];
      const ramp = isLand ? DAY : SEA;
      out += light <= 0 ? (isLand ? ":" : " ") : ramp[Math.min(ramp.length - 1, Math.floor(light * ramp.length))];
    }
    out += "\n";
  }
  return out;
}
