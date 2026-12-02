import CoreGraphics
import Foundation
import Testing
@testable import ListingMediaKit

// The tour rules, checked without any real video files.

private func report(seconds: Double = 60, width: Int = 1920, height: Int = 1080, codec: String = "avc1",
                    audio: Bool = true, bytes: Int64 = 50_000_000) -> VideoReport {
    VideoReport(durationSeconds: seconds, width: width, height: height, frameRate: 30, videoCodec: codec,
                hasAudio: audio, fileSizeBytes: bytes)
}

@Test func aGoodTourPasses() {
    #expect(TourSpec.standard.check(report()).isEmpty)
    #expect(TourSpec.standard.isUploadable(report()))
}

@Test func tooShortOrTooLongIsBlocked() {
    #expect(!TourSpec.standard.isUploadable(report(seconds: 5)))
    #expect(!TourSpec.standard.isUploadable(report(seconds: 121)))
    #expect(TourSpec.standard.isUploadable(report(seconds: 120)))
}

@Test func lowResolutionIsBlockedInEitherOrientation() {
    #expect(!TourSpec.standard.isUploadable(report(width: 1280, height: 640)))
    #expect(!TourSpec.standard.isUploadable(report(width: 640, height: 1280)))
    // Portrait 1080×1920 is 1080p: allowed, with a tip to use landscape.
    let portrait = TourSpec.standard.check(report(width: 1080, height: 1920))
    #expect(portrait.allSatisfy { $0.severity == .tip })
    #expect(portrait.contains { $0.message.contains("Landscape") })
}

@Test func otherCodecsAreConvertedNotBlocked() {
    let checks = TourSpec.standard.check(report(codec: "apcn"))
    #expect(checks.count == 1)
    #expect(checks[0].severity == .tip)
    #expect(checks[0].message.contains("ProRes"))
}

@Test func bigPhoneVideosAreAllowedButAbsurdFilesAreBlocked() {
    // A 2-minute 4K60 iPhone clip is about 800 MB. It's re-encoded anyway, so it must not be blocked.
    #expect(TourSpec.standard.isUploadable(report(bytes: 800 * 1024 * 1024)))
    #expect(!TourSpec.standard.isUploadable(report(bytes: 5 * 1024 * 1024 * 1024)))
}

@Test func anUnreadableDurationIsBlocked() {
    // NaN fails every comparison, so without its own rule an unreadable video would pass all of them.
    for seconds in [Double.nan, 0, -1, .infinity] {
        let checks = TourSpec.standard.check(report(seconds: seconds))
        #expect(checks.count == 1)
        #expect(checks.first?.severity == .blocker)
    }
}

@Test func silentToursGetATip() {
    let checks = TourSpec.standard.check(report(audio: false))
    #expect(checks.map(\.severity) == [.tip])
}

@Test func fourCharCodesDecode() {
    #expect(fourCharCode(0x61766331) == "avc1")
    #expect(formatDuration(75) == "1m 15s")
    #expect(formatDuration(42) == "42s")
}

private func grayImage(_ fill: (Int, Int) -> UInt8) -> CGImage {
    let side = 64
    var px = [UInt8](repeating: 0, count: side * side)
    for y in 0..<side { for x in 0..<side { px[y * side + x] = fill(x, y) } }
    let provider = CGDataProvider(data: Data(px) as CFData)!
    return CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: side,
                   space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0),
                   provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
}

@Test func blackFramesLoseToDetailedFrames() {
    let black = grayImage { _, _ in 0 }
    let flatGray = grayImage { _, _ in 128 }
    let detailed = grayImage { x, y in (x / 8 + y / 8) % 2 == 0 ? 30 : 220 } // a checkerboard, like a lit room's edges
    #expect(detailScore(black) < 1)
    #expect(detailScore(flatGray) < 1)
    #expect(detailScore(detailed) > 50)
}
