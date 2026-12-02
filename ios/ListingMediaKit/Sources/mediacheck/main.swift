import Foundation
import ListingMediaKit
import UniformTypeIdentifiers

// mediacheck <video-or-photo> [--prepare <folder>]
// Checks a video tour or a listing photo against the InternNest rules and, with --prepare, writes the upload-ready
// files: a compressed MP4 and thumbnail for a video, a resized metadata-free JPEG for a photo.

let args = Array(CommandLine.arguments.dropFirst())
guard let path = args.first else {
    print("usage: mediacheck <video-or-photo> [--prepare <folder>]")
    exit(2)
}
let source = URL(fileURLWithPath: path)
let prepareFolder = args.firstIndex(of: "--prepare").flatMap { i in i + 1 < args.count ? URL(fileURLWithPath: args[i + 1]) : nil }
let isPhoto = UTType(filenameExtension: source.pathExtension)?.conforms(to: .image) ?? false

func show(_ checks: [MediaCheck]) {
    for c in checks { print("   \(c.severity == .blocker ? "❌" : "💡") \(c.message)") }
}

do {
    if let folder = prepareFolder { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
    if isPhoto {
        let report = try inspectPhoto(at: source)
        print("🖼️  \(source.lastPathComponent)")
        print("   \(report.width)×\(report.height) · \(report.typeIdentifier) · \(formatBytes(report.fileSizeBytes)) · \(report.hasLocation ? "📍 has GPS location" : "no location") · brightness \(Int(report.brightness)) · sharpness \(Int(report.sharpness))")
        let checks = PhotoSpec.standard.check(report)
        show(checks)
        let ok = PhotoSpec.standard.isUploadable(report)
        print(ok ? "   ✅ Ready to upload" : "   ⛔️ Fix the ❌ items before uploading")
        if let folder = prepareFolder, ok {
            let photo = try preparePhoto(from: source, into: folder)
            print("   📦 \(photo.url.lastPathComponent): \(photo.width)×\(photo.height) JPEG, \(formatBytes(photo.fileSizeBytes)), no metadata")
        }
        exit(ok ? 0 : 1)
    } else {
        let report = try await inspectVideo(at: source)
        print("📹 \(source.lastPathComponent)")
        print("   \(report.width)×\(report.height) \(report.isPortrait ? "portrait" : "landscape") · \(report.codecName) · \(String(format: "%.0f", report.frameRate)) fps · \(formatDuration(report.durationSeconds)) · \(report.hasAudio ? "with audio" : "no audio") · \(formatBytes(report.fileSizeBytes))")
        show(TourSpec.standard.check(report))
        let ok = TourSpec.standard.isUploadable(report)
        print(ok ? "   ✅ Ready to upload" : "   ⛔️ Fix the ❌ items before uploading")
        if let folder = prepareFolder, ok {
            let prepared = try await prepareTour(from: source, into: folder)
            print("   🎬 \(prepared.videoURL.path): \(prepared.report.width)×\(prepared.report.height) \(prepared.report.codecName), \(formatBytes(prepared.report.fileSizeBytes)) (was \(formatBytes(report.fileSizeBytes)))")
            print("   🖼️  Thumbnail \(prepared.thumbnailURL.path)")
        }
        exit(ok ? 0 : 1)
    }
} catch {
    print("Couldn't read \(source.lastPathComponent): \(error.localizedDescription)")
    exit(1)
}
