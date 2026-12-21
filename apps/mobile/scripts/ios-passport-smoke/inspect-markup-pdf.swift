import Foundation
import PDFKit
import CoreGraphics

func expect(_ condition: Bool, _ message: String) {
  guard condition else {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
  }
}
func pageText(_ page: PDFPage) -> String {
  (page.string ?? "").split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
}
func document(_ path: String) -> PDFDocument {
  guard let doc = PDFDocument(url: URL(fileURLWithPath: path)), !doc.isLocked, (1...20).contains(doc.pageCount) else {
    fatalError("Invalid synthetic PDF")
  }
  for i in 0..<doc.pageCount {
    guard let page = doc.page(at: i) else { fatalError("Missing page") }
    let box = page.bounds(for: .mediaBox)
    expect(abs(box.minX) <= 0.5 && abs(box.minY) <= 0.5 && abs(box.width - 612) <= 0.5 && abs(box.height - 792) <= 0.5, "Non-Letter media box")
    let lines = page.selection(for: box)?.selectionsByLine() ?? []
    expect(!pageText(page).isEmpty && !lines.isEmpty, "Blank page or unreadable text")
    for line in lines where !(line.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      expect(box.insetBy(dx: 12, dy: 12).contains(line.bounds(for: page)), "Text clips or breaches the inset")
    }
  }
  return doc
}
expect(CommandLine.arguments.count == 3, "Expected two synthetic PDF paths")
let main = document(CommandLine.arguments[1])
let more = document(CommandLine.arguments[2])
expect(main.pageCount == 1 && more.pageCount > 1, "Invalid card or continuation pagination")
let card = main.page(at: 0)!
// PDFKit may turn CSS eyebrow tracking into whitespace. Normalize only
// the actual line in the title region, never the whole page or brand check.
let box = card.bounds(for: .mediaBox)
let titleRegion = CGRect(x: 40, y: box.maxY - 110, width: 250, height: 95)
// On macOS PDFKit can split the same baseline into several line selections.
// Its direct region selection retains all letters in their reading order.
let normalizedTitle = (card.selection(for: titleRegion)?.string ?? "")
  .filter { !$0.isWhitespace }.uppercased()
expect(normalizedTitle == "HOOPCHECK·PLAYERPASSPORT", "Synthetic card header missing")
let required = ["CI Synthetic Player", "Café", "<COURT>", "界", "END-TEAM", "END-POSITION", "3 years pro", "Shared by the player", "hoopcheck.online"]
let cardText = pageText(card)
for token in required {
  expect(cardText.localizedCaseInsensitiveContains(token), "Synthetic card text lost: \(token)")
}
// A real line wrap after this one test sentinel is allowed, but every
// letter remains required in the extracted PDF text.
expect(cardText.range(of: #"\bEND-\s*NAME\b"#, options: .regularExpression) != nil, "Synthetic name sentinel lost")
let pageStrings = (0..<more.pageCount).map { pageText(more.page(at: $0)!) }
let joined = pageStrings.joined(separator: " ")
for row in 1...120 {
  expect(joined.components(separatedBy: String(format: "PASSPORT ROW %03d", row)).count == 2, "Missing or duplicated row")
}
expect(pageStrings.last!.contains("PASSPORT FINAL 120"), "Missing final page marker")

let w = 612, h = 792
var pixels = [UInt8](repeating: 255, count: w * h * 4)
pixels.withUnsafeMutableBytes { (region: UnsafeMutableRawBufferPointer) in
  guard let ctx = CGContext(data: region.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 4 * w, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else {
    fatalError("Raster unavailable")
  }
  ctx.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
  ctx.fill(CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
  card.draw(with: .mediaBox, to: ctx)
}
func near(_ j: Int, _ r: Int, _ g: Int, _ b: Int) -> Bool {
  abs(Int(pixels[j]) - r) <= 13 && abs(Int(pixels[j+1]) - g) <= 13 && abs(Int(pixels[j+2]) - b) <= 13
}
var asphalt = 0, orange = 0, contrast = 0
for y in 3..<(h-3) {
  var strip = 0
  for x in 3..<(w-3) {
    let j = (y * w + x) * 4
    if near(j, 23, 23, 23) { asphalt += 1 }
    if near(j, 255, 90, 31) { strip += 1; orange = max(orange, strip) } else { strip = 0 }
    if near(j, 247, 247, 245) && [j-12, j+12, j-12*w, j+12*w].filter({ near($0, 23, 23, 23) }).count >= 2 { contrast += 1 }
  }
}
expect(asphalt >= 35_000 && orange >= 230 && contrast >= 100, "Branded background, stripe, or text palette lost")
print("Letter layout, brand contrast, Unicode and pagination verified")
