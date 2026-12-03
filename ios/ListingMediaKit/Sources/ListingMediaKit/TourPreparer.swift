import AVFoundation
import ImageIO
import UniformTypeIdentifiers

/// The files to upload for a tour: a compressed MP4 and a JPEG thumbnail, together in their own temporary folder
/// (`folder`), so everything from one run can be deleted at once with `discardPreparedTour`.
public struct PreparedTour: Sendable {
    public var folder: URL
    public var videoURL: URL
    public var thumbnailURL: URL
    public var report: VideoReport
}

/// Turns a recorded video into an upload-ready tour: H.264 at up to 1080p, optimized for streaming (the index is at
/// the start of the file, so playback starts before the whole file downloads), plus a thumbnail.
///
/// The result must fit the spec's upload limit. A long, detailed 1080p tour can come out larger, so it's made again at
/// 720p before giving up. If anything fails, or the task is cancelled, the run's folder is deleted.
public func prepareTour(from source: URL, into parent: URL = FileManager.default.temporaryDirectory,
                        spec: TourSpec = .standard) async throws -> PreparedTour {
    let folder = parent.appendingPathComponent("tour-\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let videoURL = folder.appendingPathComponent("tour.mp4")
    let thumbnailURL = folder.appendingPathComponent("thumbnail.jpg")
    do {
        let asset = AVURLAsset(url: source)
        try await writeThumbnail(of: asset, to: thumbnailURL)
        var report: VideoReport?
        for preset in [AVAssetExportPreset1920x1080, AVAssetExportPreset1280x720] {
            try? FileManager.default.removeItem(at: videoURL)
            try await compress(asset, to: videoURL, preset: preset)
            let made = try await inspectVideo(at: videoURL)
            if made.fileSizeBytes <= spec.maxUploadBytes { report = made; break }
        }
        guard let report else { throw VideoTourError.tooLargeAfterCompression(limit: spec.maxUploadBytes) }
        return PreparedTour(folder: folder, videoURL: videoURL, thumbnailURL: thumbnailURL, report: report)
    } catch {
        try? FileManager.default.removeItem(at: folder)
        throw error
    }
}

/// Deletes everything one `prepareTour` run wrote. Call it once the files are uploaded, or when the poster gives up.
public func discardPreparedTour(_ tour: PreparedTour) {
    try? FileManager.default.removeItem(at: tour.folder)
}

func compress(_ asset: AVAsset, to output: URL, preset: String) async throws {
    // Smaller sources are never upscaled by these presets.
    guard let export = AVAssetExportSession(asset: asset, presetName: preset) else {
        throw VideoTourError.exportFailed("this video can't be converted")
    }
    export.outputURL = output
    export.outputFileType = .mp4
    export.shouldOptimizeForNetworkUse = true
    // export() doesn't watch for Task cancellation by itself, so cancel the session when the task is cancelled.
    await withTaskCancellationHandler {
        await export.export()
    } onCancel: {
        export.cancelExport()
    }
    switch export.status {
    case .completed:
        return
    case .cancelled:
        throw CancellationError()
    default:
        throw VideoTourError.exportFailed(export.error?.localizedDescription ?? "unknown error")
    }
}

func writeThumbnail(of asset: AVAsset, to output: URL) async throws {
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true // portrait videos get portrait thumbnails
    generator.maximumSize = CGSize(width: 1280, height: 1280)
    // By default the generator may return the nearest keyframe, so all five samples could be the same frame. Half a
    // second either way keeps them distinct and still fast.
    let tolerance = CMTime(seconds: 0.5, preferredTimescale: 600)
    generator.requestedTimeToleranceBefore = tolerance
    generator.requestedTimeToleranceAfter = tolerance
    // A fixed timestamp can land on a fade or a black frame, so try a few points through the video and keep the frame
    // with the most visible detail.
    let duration = try await asset.load(.duration).seconds
    guard duration.isFinite, duration > 0 else { throw VideoTourError.cannotWriteThumbnail }
    var best: (image: CGImage, score: Double)?
    for fraction in [0.1, 0.25, 0.4, 0.55, 0.7] {
        try Task.checkCancellation()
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
