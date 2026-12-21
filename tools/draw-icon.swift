// 在项目根目录执行 swift tools/draw-icon.swift，生成 Mac 图标母版。
import AppKit

let space = CGColorSpace(name: CGColorSpace.sRGB)!
let canvas = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
                       bytesPerRow: 0, space: space,
                       bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
canvas.translateBy(x: 0, y: 1024)
canvas.scaleBy(x: 1, y: -1)

func color(_ rgb: Int, alpha: CGFloat = 1) -> CGColor {
    let channels = [rgb >> 16, rgb >> 8 & 255, rgb & 255].map { CGFloat($0) / 255 }
    return CGColor(colorSpace: space, components: channels + [alpha])!
}

// 四角连续过渡到直边，外轮廓留 100 像素透明边距。
let base = CGMutablePath()
base.move(to: CGPoint(x: 100, y: 378))
for turn in 0..<4 {
    let transform = CGAffineTransform(translationX: 512, y: 512)
        .rotated(by: CGFloat(turn) * .pi / 2).translatedBy(x: -512, y: -512)
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y).applying(transform) }
    base.addCurve(to: p(166,166), control1: p(100,248), control2: p(113,219))
    base.addCurve(to: p(378,100), control1: p(219,113), control2: p(248,100))
    base.addLine(to: p(646,100))
}
base.closeSubpath()
canvas.saveGState()
canvas.setShadow(offset: CGSize(width: 0, height: -9), blur: 18, color: color(0x122722, alpha: 0.20))
canvas.setFillColor(color(0x2e584f))
canvas.addPath(base)
canvas.fillPath()
canvas.restoreGState()

func tile(_ y: CGFloat, _ fill: Int) {
    let rect = CGRect(x: 258, y: y, width: 508, height: 626)
    canvas.setFillColor(color(fill))
    canvas.addPath(CGPath(roundedRect: rect, cornerWidth: 74, cornerHeight: 74, transform: nil))
    canvas.fillPath()
}
canvas.saveGState()
canvas.setShadow(offset: CGSize(width: 0, height: -10), blur: 16, color: color(0x092421, alpha: 0.25))
tile(222, 0x91b9ac)
canvas.restoreGState()
tile(197, 0xd9d9c7)
tile(176, 0xf8f6ee)

// 自绘红中。横画轻，竖画重，中央的长竖收成悬针。
let glyph = CGMutablePath()
let outline: [(CGFloat, CGFloat)] = [
    (331, 352), (382, 366), (638, 366), (661, 348), (706, 378), (693, 394),
    (687, 570), (638, 579), (638, 553), (384, 553), (384, 572), (337, 580),
]
glyph.addLines(between: outline.map { CGPoint(x: $0.0, y: $0.1) })
glyph.closeSubpath()
glyph.addRect(CGRect(x: 384, y: 401, width: 254, height: 117))
canvas.setFillColor(color(0xb0513f))
canvas.addPath(glyph)
canvas.fillPath(using: .evenOdd)

let stem = CGMutablePath()
stem.move(to: CGPoint(x: 481, y: 262))
stem.addLine(to: CGPoint(x: 552, y: 274))
stem.addLine(to: CGPoint(x: 540, y: 294))
stem.addLine(to: CGPoint(x: 538, y: 619))
stem.addCurve(to: CGPoint(x: 512, y: 724), control1: CGPoint(x: 537, y: 675), control2: CGPoint(x: 528, y: 702))
stem.addCurve(to: CGPoint(x: 486, y: 619), control1: CGPoint(x: 496, y: 702), control2: CGPoint(x: 487, y: 675))
stem.closeSubpath()
canvas.addPath(stem)
canvas.fillPath()

let output = URL(fileURLWithPath: "branding/ink-icon.png")
let bitmap = NSBitmapImageRep(cgImage: canvas.makeImage()!)
try bitmap.representation(using: .png, properties: [:])!.write(to: output)
