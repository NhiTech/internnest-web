import AVFoundation

/// What a video file contains, read with AVFoundation.
public struct VideoReport: Equatable, Sendable {
    public var durationSeconds: Double
    /// Display size, after applying the track's rotation (a portrait phone video reports as portrait).
    public var width: Int
    public var height: Int
    public var frameRate: Double
    /// Four-character codec code, e.g. "avc1" (H.264) or "hvc1" (HEVC).
    public var videoCodec: String
    public var hasAudio: Bool
    public var fileSizeBytes: Int64

    public init(durationSeconds: Double, width: Int, height: Int, frameRate: Double, videoCodec: String,
                hasAudio: Bool, fileSizeBytes: Int64) {
        self.durationSeconds = durationSeconds
        self.width = width
        self.height = height
        self.frameRate = frameRate
        self.videoCodec = videoCodec
        self.hasAudio = hasAudio
        self.fileSizeBytes = fileSizeBytes
    }

    public var isPortrait: Bool { height > width }
    /// The shorter side, which is what "720p" or "1080p" refers to for both orientations.
    public var shortSide: Int { min(width, height) }

    public var codecName: String {
        switch videoCodec {
        case "avc1": return "H.264"
        case "hvc1", "hev1": return "HEVC"
        case "apcn", "apch", "apcs", "apco", "ap4h": return "ProRes"
        default: return videoCodec
        }
    }
}

public enum VideoTourError: Error, LocalizedError, Equatable {
    case noVideoTrack
    case exportFailed(String)
    case cannotWriteThumbnail
    case tooLargeAfterCompression(limit: Int64)

    public var errorDescription: String? {
        switch self {
        case .noVideoTrack: return "This file has no video."
        case .exportFailed(let reason): return "Couldn't prepare the video: \(reason)"
        case .cannotWriteThumbnail: return "Couldn't create a thumbnail."
        case .tooLargeAfterCompression(let limit):
            return "Even compressed, this tour is over \(formatBytes(limit)). Try a shorter video (under about 90 seconds)."
        }
    }
}

/// Reads a video's duration, size, frame rate, codec and audio.
public func inspectVideo(at url: URL) async throws -> VideoReport {
    let asset = AVURLAsset(url: url)
    let duration = try await asset.load(.duration)
    guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw VideoTourError.noVideoTrack
    }
    let (naturalSize, transform, frameRate, formats) =
        try await track.load(.naturalSize, .preferredTransform, .nominalFrameRate, .formatDescriptions)
    // Phones record landscape pixels with a rotation; apply it to get what the viewer sees.
    let shown = naturalSize.applying(transform)
    let codec = formats.first.map { fourCharCode(CMFormatDescriptionGetMediaSubType($0)) } ?? "?"
    let hasAudio = !(try await asset.loadTracks(withMediaType: .audio)).isEmpty
    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.int64Value ?? 0

    return VideoReport(
        durationSeconds: duration.seconds,
        width: Int(abs(shown.width).rounded()),
        height: Int(abs(shown.height).rounded()),
        frameRate: Double(frameRate),
        videoCodec: codec,
        hasAudio: hasAudio,
        fileSizeBytes: size
    )
}

func fourCharCode(_ code: FourCharCode) -> String {
    let bytes = [24, 16, 8, 0].map { UInt8((code >> $0) & 0xFF) }
    return String(bytes: bytes, encoding: .ascii)?.trimmingCharacters(in: .whitespaces) ?? "?"
}
