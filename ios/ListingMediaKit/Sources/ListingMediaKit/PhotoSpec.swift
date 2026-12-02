import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// What a photo file contains, read with ImageIO without decoding the full image.
public struct PhotoReport: Equatable, Sendable {
    /// Size as the viewer sees it, after the EXIF orientation is applied (a portrait phone photo reports as portrait).
    public var width: Int
    public var height: Int
    public var fileSizeBytes: Int64
    /// The file's type, e.g. "public.heic" or "public.jpeg".
    public var typeIdentifier: String
    /// Whether the file carries a GPS location, which could reveal where the poster lives.
    public var hasLocation: Bool
    /// Average brightness from 0 (black) to 255 (white), measured on a small copy.
    public var brightness: Double
    /// How much fine detail there is (variance of a Laplacian on a small grayscale copy). Blurry photos score low.
    public var sharpness: Double

    public init(width: Int, height: Int, fileSizeBytes: Int64, typeIdentifier: String, hasLocation: Bool,
                brightness: Double, sharpness: Double) {
        self.width = width
        self.height = height
        self.fileSizeBytes = fileSizeBytes
        self.typeIdentifier = typeIdentifier
        self.hasLocation = hasLocation
        self.brightness = brightness
        self.sharpness = sharpness
    }

    public var shortSide: Int { min(width, height) }
}

/// The rules a listing photo must meet. Like the tour spec, hard rules block and soft rules are tips.
public struct PhotoSpec: Sendable {
    /// Below this, a photo looks pixelated in the gallery.
    public var minShortSide: Int = 600
    /// A sanity limit on the picked file (a 48 MP ProRAW photo is about 75 MB).
    public var maxSourceBytes: Int64 = 150 * 1024 * 1024
    /// Longest side of the prepared photo: sharp in a full-screen gallery, small enough to load fast.
    public var maxPixelSize: Int = 2048
    /// The listing-photos storage bucket's limit.
    public var maxUploadBytes: Int64 = 8 * 1024 * 1024
    public var tooDarkBelow: Double = 45
    public var blurryBelow: Double = 25

    public init() {}

    public static let standard = PhotoSpec()

    public func check(_ report: PhotoReport) -> [MediaCheck] {
        var out: [MediaCheck] = []
        if report.shortSide < minShortSide {
            out.append(.init(severity: .blocker, message: "This photo is only \(report.width)×\(report.height). Use one at least \(minShortSide) pixels on the short side."))
        }
        if report.fileSizeBytes > maxSourceBytes {
            out.append(.init(severity: .blocker, message: "The file is too large (\(formatBytes(report.fileSizeBytes))). The limit is \(formatBytes(maxSourceBytes))."))
        }
        if report.brightness < tooDarkBelow {
            out.append(.init(severity: .tip, message: "This photo looks dark. Turning on the lights or opening the blinds helps renters see the room."))
        }
        if report.sharpness < blurryBelow {
            out.append(.init(severity: .tip, message: "This photo looks blurry. Hold the phone steady, or tap the screen to focus."))
        }
        return out
    }

    public func isUploadable(_ report: PhotoReport) -> Bool {
        !check(report).contains { $0.severity == .blocker }
    }
}

public enum PhotoError: Error, LocalizedError, Equatable {
    case unreadable
    case cannotWrite
    case tooLargeAfterCompression(limit: Int64)

    public var errorDescription: String? {
        switch self {
        case .unreadable: return "Couldn't read this photo."
        case .cannotWrite: return "Couldn't prepare this photo."
        case .tooLargeAfterCompression(let limit): return "This photo is still over \(formatBytes(limit)) after compressing."
        }
    }
}

/// Reads a photo's size, orientation, location and quality without decoding the full image.
public func inspectPhoto(at url: URL) throws -> PhotoReport {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
          let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let pixelWidth = props[kCGImagePropertyPixelWidth] as? Int,
          let pixelHeight = props[kCGImagePropertyPixelHeight] as? Int else {
        throw PhotoError.unreadable
    }
    // EXIF orientations 5–8 are rotated a quarter turn, so width and height swap for the viewer.
    let orientation = (props[kCGImagePropertyOrientation] as? UInt32) ?? 1
    let quarterTurn = (5...8).contains(orientation)
    guard let small = downsample(source, maxPixelSize: 256) else { throw PhotoError.unreadable }
    let (brightness, sharpness) = brightnessAndSharpness(small)
    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.int64Value ?? 0
    return PhotoReport(
        width: quarterTurn ? pixelHeight : pixelWidth,
        height: quarterTurn ? pixelWidth : pixelHeight,
        fileSizeBytes: size,
        typeIdentifier: (CGImageSourceGetType(source) as String?) ?? "unknown",
        hasLocation: props[kCGImagePropertyGPSDictionary] != nil,
        brightness: brightness,
        sharpness: sharpness
    )
}

/// A copy at most `maxPixelSize` on its longest side, with the EXIF orientation applied. ImageIO decodes straight to
/// this size, so a 48 MP photo never sits in memory at full resolution.
func downsample(_ source: CGImageSource, maxPixelSize: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceShouldCacheImmediately: true,
        kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
    ] as CFDictionary)
}

/// Mean brightness, and the variance of a 4-neighbour Laplacian (edges), on a grayscale copy.
func brightnessAndSharpness(_ image: CGImage) -> (Double, Double) {
    let w = image.width, h = image.height
    guard w >= 3, h >= 3 else { return (0, 0) }
    var gray = [UInt8](repeating: 0, count: w * h)
    let drawn: Bool = gray.withUnsafeMutableBytes { buffer in
        guard let ctx = CGContext(data: buffer.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
                                  space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        return true
    }
    guard drawn else { return (0, 0) }
    let mean = gray.reduce(0.0) { $0 + Double($1) } / Double(gray.count)
    var lap: [Double] = []
    lap.reserveCapacity((w - 2) * (h - 2))
    for y in 1..<(h - 1) {
        for x in 1..<(w - 1) {
            let c = Double(gray[y * w + x]) * 4
            let n = Double(gray[(y - 1) * w + x]) + Double(gray[(y + 1) * w + x]) + Double(gray[y * w + x - 1]) + Double(gray[y * w + x + 1])
            lap.append(c - n)
        }
    }
    let lapMean = lap.reduce(0, +) / Double(lap.count)
    let variance = lap.reduce(0) { $0 + ($1 - lapMean) * ($1 - lapMean) } / Double(lap.count)
    return (mean, variance.squareRoot())
}
