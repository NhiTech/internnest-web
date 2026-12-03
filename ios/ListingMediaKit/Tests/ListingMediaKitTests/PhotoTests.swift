import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers
@testable import ListingMediaKit

// Photos made here with CoreGraphics and written with ImageIO, including GPS and orientation metadata, so the tests
// check what a phone photo really carries.

/// A grayscale-pattern RGB image. `pattern` gives a brightness for each pixel.
private func makeImage(width: Int, height: Int, _ pattern: (Int, Int) -> UInt8) -> CGImage {
    var px = [UInt8](repeating: 255, count: width * height * 4)
    for y in 0..<height {
        for x in 0..<width {
            let v = pattern(x, y)
            let i = (y * width + x) * 4
            px[i] = v; px[i + 1] = v; px[i + 2] = v
        }
    }
    let ctx = CGContext(data: &px, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                        space: CGColorSpace(name: CGColorSpace.displayP3)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    return ctx.makeImage()!
}

private let checker: (Int, Int) -> UInt8 = { x, y in ((x / 16 + y / 16) % 2 == 0) ? 50 : 220 }

/// Writes `image` as `type` with a GPS location and the given EXIF orientation, like an iPhone photo.
private func write(_ image: CGImage, as type: UTType = .heic, orientation: UInt32 = 1, gps: Bool = true) throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("test-\(UUID().uuidString).\(type.preferredFilenameExtension ?? "img")")
    let dest = try #require(CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil))
    var props: [CFString: Any] = [kCGImagePropertyOrientation: orientation]
    if gps {
        props[kCGImagePropertyGPSDictionary] = [
            kCGImagePropertyGPSLatitude: 37.7749, kCGImagePropertyGPSLatitudeRef: "N",
            kCGImagePropertyGPSLongitude: 122.4194, kCGImagePropertyGPSLongitudeRef: "W",
        ] as [CFString: Any]
    }
    CGImageDestinationAddImage(dest, image, props as CFDictionary)
    #expect(CGImageDestinationFinalize(dest))
    return url
}

private func properties(of url: URL) -> [CFString: Any] {
    let source = CGImageSourceCreateWithURL(url as CFURL, nil)!
    return CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] ?? [:]
}

@Test func preparingRemovesTheLocationAndMakesAnSRGBJpeg() throws {
    let source = try write(makeImage(width: 1600, height: 1200, checker))
    defer { try? FileManager.default.removeItem(at: source) }
    #expect(try inspectPhoto(at: source).hasLocation)

    let photo = try preparePhoto(from: source)
    defer { try? FileManager.default.removeItem(at: photo.url) }
    let props = properties(of: photo.url)
    #expect(props[kCGImagePropertyGPSDictionary] == nil)
    #expect(try inspectPhoto(at: photo.url).hasLocation == false)
    #expect(try inspectPhoto(at: photo.url).typeIdentifier == UTType.jpeg.identifier)
    #expect((props[kCGImagePropertyProfileName] as? String)?.contains("sRGB") == true)
}

@Test func theOrientationIsAppliedSoPortraitPhotosStayUpright() throws {
    // Stored landscape with orientation 6 ("rotate 90°"), the way an iPhone saves a portrait photo.
    let source = try write(makeImage(width: 1600, height: 1200, checker), orientation: 6)
    defer { try? FileManager.default.removeItem(at: source) }
    let report = try inspectPhoto(at: source)
    #expect(report.width == 1200 && report.height == 1600)

    let photo = try preparePhoto(from: source)
    defer { try? FileManager.default.removeItem(at: photo.url) }
    #expect(photo.width == 1200 && photo.height == 1600)
    // The pixels are rotated, so no orientation flag is needed (or kept).
    #expect(((properties(of: photo.url)[kCGImagePropertyOrientation] as? UInt32) ?? 1) == 1)
}

@Test func bigPhotosAreResizedToTheLongestSide() throws {
    let source = try write(makeImage(width: 4032, height: 3024, checker), as: .jpeg)
    defer { try? FileManager.default.removeItem(at: source) }
    let photo = try preparePhoto(from: source)
    defer { try? FileManager.default.removeItem(at: photo.url) }
    #expect(max(photo.width, photo.height) == 2048)
    #expect(photo.fileSizeBytes <= PhotoSpec.standard.maxUploadBytes)
}

@Test func smallDarkAndBlurryPhotosAreFlagged() throws {
    let good = try write(makeImage(width: 1200, height: 900, checker))
    let small = try write(makeImage(width: 500, height: 400, checker))
    let dark = try write(makeImage(width: 1200, height: 900) { x, y in ((x / 16 + y / 16) % 2 == 0) ? 5 : 40 })
    let flat = try write(makeImage(width: 1200, height: 900) { _, _ in 150 })
    defer { for u in [good, small, dark, flat] { try? FileManager.default.removeItem(at: u) } }

    #expect(PhotoSpec.standard.check(try inspectPhoto(at: good)).isEmpty)
    #expect(!PhotoSpec.standard.isUploadable(try inspectPhoto(at: small)))
    let darkChecks = PhotoSpec.standard.check(try inspectPhoto(at: dark))
    #expect(darkChecks.contains { $0.severity == .tip && $0.message.contains("dark") })
    let flatChecks = PhotoSpec.standard.check(try inspectPhoto(at: flat))
    #expect(flatChecks.contains { $0.severity == .tip && $0.message.contains("blurry") })
    #expect(PhotoSpec.standard.isUploadable(try inspectPhoto(at: flat))) // tips never block
}

@Test func severalPhotosComeBackInOrderAndOneBadFileDoesNotStopTheRest() async throws {
    let a = try write(makeImage(width: 800, height: 600, checker))
    let b = FileManager.default.temporaryDirectory.appendingPathComponent("not-a-photo-\(UUID().uuidString).jpg")
    try Data("not an image".utf8).write(to: b)
    let c = try write(makeImage(width: 600, height: 800, checker), as: .png)
    defer { for u in [a, b, c] { try? FileManager.default.removeItem(at: u) } }

    let results = await preparePhotos(from: [a, b, c])
    #expect(results.count == 3)
    let first = try results[0].get()
    #expect(first.width == 800)
    #expect(throws: PhotoError.unreadable) { try results[1].get() }
    let third = try results[2].get()
    #expect(third.height == 800)
    for case .success(let p) in results { try? FileManager.default.removeItem(at: p.url) }
}
