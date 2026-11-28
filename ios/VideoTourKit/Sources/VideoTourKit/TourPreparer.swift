import AVFoundation
import ImageIO
import UniformTypeIdentifiers

/// The files to upload for a tour: a compressed MP4 and a JPEG thumbnail, both in a temporary folder.
public struct PreparedTour: Sendable {
    public var videoURL: URL
    public var thumbnailURL: URL
    public var report: VideoReport
}

/// Turns a recorded video into an upload-ready tour: H.264 at up to 1080p, optimized for streaming (the index is at
/// the start of the file, so playback starts before the whole file downloads), plus a thumbnail.
public func prepareTour(from source: URL, into folder: URL = FileManager.default.temporaryDirectory) async throws -> PreparedTour {
    let id = UUID().uuidString
    let videoURL = folder.appendingPathComponent("tour-\(id).mp4")
    let thumbnailURL = folder.appendingPathComponent("tour-\(id).jpg")

    let asset = AVURLAsset(url: source)
    try await writeThumbnail(of: asset, to: thumbnailURL)
    try await compress(asset, to: videoURL)
    let report = try await inspectVideo(at: videoURL)
    return PreparedTour(videoURL: videoURL, thumbnailURL: thumbnailURL, report: report)
}

func compress(_ asset: AVAsset, to output: URL) async throws {
    // 1080p H.264; smaller sources are never upscaled by this preset.
    guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPreset1920x1080) else {
        throw VideoTourError.exportFailed("this video can't be converted")
    }
    export.outputURL = output
    export.outputFileType = .mp4
    export.shouldOptimizeForNetworkUse = true
    await export.export()
    if export.status != .completed {
        throw VideoTourError.exportFailed(export.error?.localizedDescription ?? "unknown error")
    }
}

func writeThumbnail(of asset: AVAsset, to output: URL) async throws {
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true // portrait videos get portrait thumbnails
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    // A fixed timestamp can land on a fade or a black frame, so try a few points through the video and keep the frame
    // with the most visible detail.
    let duration = try await asset.load(.duration).seconds
    var best: (image: CGImage, score: Double)?
    for fraction in [0.1, 0.25, 0.4, 0.55, 0.7] {
        let time = CMTime(seconds: duration * fraction, preferredTimescale: 600)
        guard let (frame, _) = try? await generator.image(at: time) else { continue }
        let score = detailScore(frame)
        if best == nil || score > best!.score { best = (frame, score) }
    }
    guard let image = best?.image else { throw VideoTourError.cannotWriteThumbnail }

    guard let destination = CGImageDestinationCreateWithURL(output as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw VideoTourError.cannotWriteThumbnail
    }
    CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
    guard CGImageDestinationFinalize(destination) else { throw VideoTourError.cannotWriteThumbnail }
}

/// How much a frame shows: the spread of brightness across a small grayscale copy. Black, white and fading frames
/// score near zero; a lit room scores high.
func detailScore(_ image: CGImage) -> Double {
    let side = 32
    var pixels = [UInt8](repeating: 0, count: side * side)
    let drawn: Bool = pixels.withUnsafeMutableBytes { buffer in
        guard let context = CGContext(data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8,
                                      bytesPerRow: side, space: CGColorSpaceCreateDeviceGray(),
                                      bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
        context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        return true
    }
    guard drawn else { return 0 }
    let values = pixels.map(Double.init)
    let mean = values.reduce(0, +) / Double(values.count)
    let variance = values.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(values.count)
    return variance.squareRoot()
}
