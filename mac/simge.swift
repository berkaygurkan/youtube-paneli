// Simge: panelin takvim çizgileri ve oynat üçgeni. Kullanım: simge CIKTI.png
import Cocoa
let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4,
                         hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
func renk(_ h: Int) -> NSColor { NSColor(deviceRed: CGFloat(h >> 16) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }
func kutu(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ k: CGFloat, _ c: Int) {
    renk(c).setFill(); NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: k, yRadius: k).fill()
}
kutu(100, 100, 824, 824, 186, 0x17191a)
let u = NSBezierPath()
u.move(to: NSPoint(x: 250, y: 760)); u.line(to: NSPoint(x: 250, y: 440)); u.line(to: NSPoint(x: 520, y: 600)); u.close()
u.lineJoinStyle = .round; u.lineWidth = 44; renk(0xff6b61).setFill(); renk(0xff6b61).setStroke(); u.fill(); u.stroke()
kutu(610, 690, 184, 52, 26, 0xeceeee); kutu(610, 574, 184, 52, 26, 0x838b8f); kutu(610, 458, 184, 52, 26, 0x454c4f)
for (i, c) in [0xff6b61, 0xeceeee, 0x838b8f, 0x454c4f].enumerated() { kutu(228 + CGFloat(i) * 148, 236, 122, 122, 26, c) }
try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
