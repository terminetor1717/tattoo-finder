// Disegna le icone (quadrato verde con "AX", come icona.ps1 su Windows) e l'icona monocroma per la
// barra dei menu. Uso:  swift icona.swift <cartella_uscita>
//   <cartella_uscita>/icona.iconset/...   (poi iconutil -c icns la trasforma in icona.icns)
//   <cartella_uscita>/barra.png           (template per la barra dei menu)
import AppKit

let VERDE = NSColor(calibratedRed: 31/255, green: 95/255, blue: 91/255, alpha: 1)

func disegna(lato: Int, template: Bool, in url: URL) {
    let s = CGFloat(lato)
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: lato, pixelsHigh: lato,
                               bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .calibratedRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    if !template {
        let r = s * 0.22
        let path = NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: s, height: s), xRadius: r, yRadius: r)
        VERDE.setFill()
        path.fill()
    }
    let testo = "AX" as NSString
    let stile = NSMutableParagraphStyle()
    stile.alignment = .center
    let attr: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: s * 0.42, weight: .bold),
        .foregroundColor: template ? NSColor.black : NSColor.white,
        .paragraphStyle: stile,
    ]
    let dim = testo.size(withAttributes: attr)
    testo.draw(in: NSRect(x: 0, y: (s - dim.height) / 2, width: s, height: dim.height), withAttributes: attr)
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: url)
}

let uscita = URL(fileURLWithPath: CommandLine.arguments[1])
let fm = FileManager.default
let iconset = uscita.appendingPathComponent("icona.iconset")
try! fm.createDirectory(at: iconset, withIntermediateDirectories: true)
for (nome, lato) in [("icon_16x16", 16), ("icon_16x16@2x", 32), ("icon_32x32", 32), ("icon_32x32@2x", 64),
                     ("icon_128x128", 128), ("icon_128x128@2x", 256), ("icon_256x256", 256),
                     ("icon_256x256@2x", 512), ("icon_512x512", 512), ("icon_512x512@2x", 1024)] {
    disegna(lato: lato, template: false, in: iconset.appendingPathComponent("\(nome).png"))
}
disegna(lato: 36, template: true, in: uscita.appendingPathComponent("barra.png"))
print("Icone create in \(uscita.path)")
