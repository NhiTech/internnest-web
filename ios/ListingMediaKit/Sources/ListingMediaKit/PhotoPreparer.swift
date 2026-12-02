import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// An upload-ready listing photo: a JPEG in sRGB, at most 2048 px, with no metadata.
public struct PreparedPhoto: Sendable {
    public var url: URL
    public var width: Int
    public var height: Int
    public var fileSizeBytes: Int64
}

/// Turns any photo ImageIO can read (HEIC, JPEG, PNG, ProRAW previews…) into an upload-ready JPEG.
///
/// - Decodes straight to the target size, with the EXIF orientation applied, so the result is upright and a 48 MP photo
///   never sits in memory at full size.
/// - Draws into an sRGB bitmap and writes only the pixels: EXIF, GPS location, camera model and other metadata are
///   not copied, so a photo can't reveal where the poster lives.
/// - Lowers the JPEG quality step by step if the file would be over the upload limit.
public func preparePhoto(from source: URL, into folder: URL = FileManager.default.temporaryDirectory,
                         spec: PhotoSpec = .standard) throws -> PreparedPhoto {
    guard let imageSource = CGImageSourceCreateWithURL(source as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
          let decoded = downsample(imageSource, maxPixelSize: spec.maxPixelSize) else {
        throw PhotoError.unreadable
    }
    let image = try sRGBCopy(of: decoded)
    let output = folder.appendingPathComponent("photo-\(UUID().uuidString).jpg")
    for quality in [0.82, 0.72, 0.6] {
        try writeJPEG(image, to: output, quality: quality)
        let size = (try? FileManager.default.attributesOfItem(atPath: output.path)[.size] as? NSNumber)?.int64Value ?? 0
        if size <= spec.maxUploadBytes {
            return PreparedPhoto(url: output, width: image.width, height: image.height, fileSizeBytes: size)
        }
    }
    try? FileManager.default.removeItem(at: output)
    throw PhotoError.tooLargeAfterCompression(limit: spec.maxUploadBytes)
}

/// Prepares several photos, at most two at a time to keep memory low, and returns them in the order given. A photo
/// that fails gets its error instead of stopping the rest.
public func preparePhotos(from sources: [URL], into folder: URL = FileManager.default.temporaryDirectory,
                          spec: PhotoSpec = .standard, maxConcurrent: Int = 2) async -> [Result<PreparedPhoto, Error>] {
    var results = [Result<PreparedPhoto, Error>?](repeating: nil, count: sources.count)
    await withTaskGroup(of: (Int, Result<PreparedPhoto, Error>).self) { group in
        var next = 0
        func start() {
            guard next < sources.count else { return }
            let i = next
            next += 1
            group.addTask { (i, Result { try preparePhoto(from: sources[i], into: folder, spec: spec) }) }
        }
        for _ in 0..<min(maxConcurrent, sources.count) { start() }
        for await (i, result) in group {
            results[i] = result
            if Task.isCancelled { group.cancelAll() } else { start() }
        }
    }
    return results.map { $0 ?? .failure(CancellationError()) }
}

/// Phones shoot in Display P3. Browsers that ignore color profiles show P3 JPEGs washed out, so listing photos use sRGB.
func sRGBCopy(of image: CGImage) throws -> CGImage {
    guard let srgb = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
                              space: srgb, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
        throw PhotoError.cannotWrite
    }
    // JPEG has no transparency: transparent areas (from a PNG) become white rather than black.
    ctx.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: image.width, height: image.height))
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    guard let copy = ctx.makeImage() else { throw PhotoError.cannotWrite }
    return copy
}

/// Writes only the pixels: no source properties are passed, so no EXIF or GPS goes into the file.
func writeJPEG(_ image: CGImage, to url: URL, quality: Double) throws {
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw PhotoError.cannotWrite
    }
    CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { throw PhotoError.cannotWrite }
}
