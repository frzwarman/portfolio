// Reads the outlines of the keys' legends out of the site's own Geist and writes them as tools/keys-legends.json,
// which tools/keys.mjs cuts into the caps. Only needed again when a legend, the weight or the font changes.
//
//   swift tools/keys-legends.swift src/fonts/Geist-latin-var.woff2 tools/keys-legends.json
//
// Per legend an SVG path in font units (y up, the baseline at 0), overlaps removed. CoreText sets the weight and the kerning.
import CoreText
import Foundation

let WEIGHT = 780
let words = ["esc", "tab", "caps lock", "shift", "return", "delete", "fn", "control", "option", "command"]
let signs = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789~`!@#$%^&*()-_=+[]{}\\|;:'\",<.>/?").map(String.init)

let args = CommandLine.arguments
let data = try! Data(contentsOf: URL(fileURLWithPath: args[1]))
let base = CTFontManagerCreateFontDescriptorFromData(data as CFData)!
let wght = 0x77676874 // 'wght'
let bold = CTFontDescriptorCreateCopyWithAttributes(base, [kCTFontVariationAttribute: [wght: WEIGHT]] as CFDictionary)
let em = CGFloat(CTFontGetUnitsPerEm(CTFontCreateWithFontDescriptor(bold, 16, nil)))
let font = CTFontCreateWithFontDescriptor(bold, em, nil)

func outline(_ text: String) -> String {
  let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font]))
  let whole = CGMutablePath()
  for run in CTLineGetGlyphRuns(line) as! [CTRun] {
    for i in 0..<CTRunGetGlyphCount(run) {
      var glyph = CGGlyph(), at = CGPoint()
      CTRunGetGlyphs(run, CFRange(location: i, length: 1), &glyph)
      CTRunGetPositions(run, CFRange(location: i, length: 1), &at)
      if let p = CTFontCreatePathForGlyph(font, glyph, nil) { whole.addPath(p, transform: CGAffineTransform(translationX: at.x, y: at.y)) }
    }
  }
  var d = ""
  let n = { (p: CGPoint) in String(format: "%g %g", (p.x * 10).rounded() / 10, (p.y * 10).rounded() / 10) }
  whole.normalized(using: .winding).applyWithBlock { e in
    let p = e.pointee.points
    switch e.pointee.type {
    case .moveToPoint: d += "M\(n(p[0]))"
    case .addLineToPoint: d += "L\(n(p[0]))"
    case .addQuadCurveToPoint: d += "Q\(n(p[0])) \(n(p[1]))"
    case .addCurveToPoint: d += "C\(n(p[0])) \(n(p[1])) \(n(p[2]))"
    default: d += "Z"
    }
  }
  return d
}

let out: [String: Any] = ["font": "Geist \(WEIGHT)", "em": em, "cap": CTFontGetCapHeight(font), "x": CTFontGetXHeight(font),
                          "paths": Dictionary(uniqueKeysWithValues: (words + signs).map { ($0, outline($0)) })]
try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys, .prettyPrinted, .withoutEscapingSlashes]).write(to: URL(fileURLWithPath: args[2]))
