import Foundation

/// The rules a listing's video tour must meet before it's uploaded, like a delivery spec for a streaming platform.
/// Hard rules block the upload; soft rules are tips the poster can ignore.
public struct TourSpec: Sendable {
    public var minSeconds: Double = 10
    public var maxSeconds: Double = 120
    public var minShortSide: Int = 720
    public var maxFileBytes: Int64 = 500 * 1024 * 1024
    public var allowedCodecs: Set<String> = ["avc1", "hvc1", "hev1"]

    public init() {}

    public static let standard = TourSpec()
}

public struct TourCheck: Equatable, Sendable {
    public enum Severity: String, Sendable { case blocker, tip }
    public var severity: Severity
    public var message: String
}

extension TourSpec {
    /// Everything about the video that breaks a rule. An empty list means it's ready to prepare and upload.
    public func check(_ report: VideoReport) -> [TourCheck] {
        var out: [TourCheck] = []
        if report.durationSeconds < minSeconds {
            out.append(.init(severity: .blocker, message: "Tours need to be at least \(Int(minSeconds)) seconds, so renters can see the place."))
        }
        if report.durationSeconds > maxSeconds {
            out.append(.init(severity: .blocker, message: "Keep tours to \(Int(maxSeconds / 60)) minutes or less. This one is \(formatDuration(report.durationSeconds))."))
        }
        if report.shortSide < minShortSide {
            out.append(.init(severity: .blocker, message: "The video is \(report.shortSide)p. Record in at least \(minShortSide)p so details are visible."))
        }
        if report.fileSizeBytes > maxFileBytes {
            out.append(.init(severity: .blocker, message: "The file is too large (\(formatBytes(report.fileSizeBytes))). The limit is \(formatBytes(maxFileBytes)) before compression."))
        }
        if !allowedCodecs.contains(report.videoCodec) {
            // Not a blocker: preparing the tour re-encodes it to H.264 anyway.
            out.append(.init(severity: .tip, message: "\(report.codecName) will be converted to H.264 so it plays everywhere."))
        }
        if report.isPortrait {
            out.append(.init(severity: .tip, message: "Landscape shows rooms better than portrait."))
        }
        if !report.hasAudio {
            out.append(.init(severity: .tip, message: "No sound. Narrating the tour (\"here's the kitchen…\") helps renters."))
        }
        return out
    }

    public func isUploadable(_ report: VideoReport) -> Bool {
        !check(report).contains { $0.severity == .blocker }
    }
}

public func formatDuration(_ seconds: Double) -> String {
    let s = Int(seconds.rounded())
    return s >= 60 ? "\(s / 60)m \(s % 60)s" : "\(s)s"
}

public func formatBytes(_ bytes: Int64) -> String {
    ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
}
