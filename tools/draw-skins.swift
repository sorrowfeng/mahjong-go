// 使用 Mac 的系统宋体和矢量路径排印标题、绘制牌身。运行时直接读取导出的 PNG。
import AppKit
import CoreText

let space = CGColorSpace(name: CGColorSpace.sRGB)!
func color(_ rgb: Int) -> CGColor {
    CGColor(colorSpace: space, components: [CGFloat(rgb >> 16) / 255, CGFloat((rgb >> 8) & 255) / 255, CGFloat(rgb & 255) / 255, 1])!
}
func render(_ name: String, _ width: Int, _ height: Int, _ draw: (CGContext) -> Void) throws {
    let canvas = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    draw(canvas)
    let image = NSBitmapImageRep(cgImage: canvas.makeImage()!)
    let url = URL(fileURLWithPath: "assets/resources/art/" + name + ".png")
    try image.representation(using: .png, properties: [:])!.write(to: url)
}
func rect(_ c: CGContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat, _ hex: Int) {
    c.setFillColor(color(hex))
    c.addPath(CGPath(roundedRect: CGRect(x:x,y:y,width:w,height:h), cornerWidth:r, cornerHeight:r, transform:nil))
    c.fillPath()
}

// 文字按可见字框居中，保留字形粗细和原本的起收笔。
func line(_ c: CGContext, _ text: String, _ font: String, _ size: CGFloat, _ spacing: CGFloat,
          _ x: CGFloat, _ y: CGFloat, _ hex: Int) {
    let attributes: [NSAttributedString.Key:Any] = [
        .font: NSFont(name: font, size: size)!, .kern: spacing, .foregroundColor: NSColor(cgColor: color(hex))!
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
    let bounds = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
    c.textPosition = CGPoint(x: x - bounds.midX, y: y - bounds.midY)
    CTLineDraw(line, c)
}

try render("title", 2172, 724) { c in
    line(c, "麻将消消乐", "STSongti-SC-Regular", 344, 55, 1005, 480, 0x263e38)
    line(c, "MAHJONG GO", "AvenirNext-Medium", 64, 34, 1005, 118, 0x4d665e)
    // 朱文小印与应用图标呼应。
    let seal = 0xab503b
    rect(c, 2040, 374, 111, 126, 12, seal)
    rect(c, 2060, 412, 71, 54, 3, 0xfff8e7)
    rect(c, 2069, 421, 53, 36, 1, seal)
    rect(c, 2091, 390, 9, 94, 3, 0xfff8e7)
}

for lit in [false, true] {
    try render(lit ? "honey" : "ivory", 200, 248) { c in
        rect(c, 0, 0, 200, 248, 20, lit ? 0xa56f30 : 0x66897d)
        rect(c, 0, 7, 200, 241, 20, lit ? 0xd99d41 : 0xbacabc)
        rect(c, 0, 14, 200, 234, 20, lit ? 0xffcd66 : 0xe3dfd1)
        rect(c, 0, 21, 200, 227, 20, lit ? 0xf2ad41 : 0xfffef9)
        if lit {
            rect(c, 7, 28, 186, 213, 15, 0xffefac)
        }
    }
}
