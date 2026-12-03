import Capacitor
import PhotosUI
import UniformTypeIdentifiers
import ListingMediaKit

/// Lets the web app add a video tour to a listing: pick a video from the library, check it against the tour rules, and
/// prepare it for upload (compressed MP4 + thumbnail). The web side uploads the prepared files to Supabase, so the
/// signed-in session stays in one place. See lib/videoTour.ts.
@objc(VideoTourPlugin)
public class VideoTourPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    public let identifier = "VideoTourPlugin"
    public let jsName = "VideoTour"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickVideo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareTour", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
    ]

    private var pendingPick: CAPPluginCall?
    private static let tmp = FileManager.default.temporaryDirectory.standardizedFileURL

    /// Files from runs the app never finished (closed mid-upload, crashed) are swept when the plugin loads.
    override public func load() {
        let old = Date().addingTimeInterval(-24 * 3600)
        let items = (try? FileManager.default.contentsOfDirectory(at: Self.tmp, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for item in items where Self.isOurs(item) {
            let modified = (try? item.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            if modified < old { try? FileManager.default.removeItem(at: item) }
        }
    }

    /// Only files this plugin made: a picked copy (picked-video-…) or a prepared tour folder (tour-…), directly in tmp or,
    /// for a prepared tour's files, one level down.
    private static func isOurs(_ url: URL) -> Bool {
        let u = url.standardizedFileURL
        let parent = u.deletingLastPathComponent().standardizedFileURL
        if parent.path == tmp.path {
            return u.lastPathComponent.hasPrefix("picked-video-") || u.lastPathComponent.hasPrefix("tour-")
        }
        return parent.deletingLastPathComponent().standardizedFileURL.path == tmp.path && parent.lastPathComponent.hasPrefix("tour-")
    }

    /// Opens the photo library for one video and returns it with its report and the rule checks.
    @objc func pickVideo(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var config = PHPickerConfiguration()
            config.filter = .videos
            config.selectionLimit = 1
            config.preferredAssetRepresentationMode = .current // don't transcode while picking; we compress later
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            // Only one picker at a time: settle an earlier call instead of leaving its promise waiting forever.
            // present() silently does nothing without a free view controller, which would leave the promise waiting.
            guard let vc = self.bridge?.viewController, vc.presentedViewController == nil else {
                call.reject("Couldn't open the photo library. Please try again.")
                return
            }
            self.pendingPick?.resolve(["cancelled": true])
            self.pendingPick = call
            vc.present(picker, animated: true)
        }
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let call = pendingPick else { return }
        pendingPick = nil
        guard let provider = results.first?.itemProvider else {
            call.resolve(["cancelled": true])
            return
        }
        // The picker's file is deleted when this callback returns, so copy it somewhere we own first.
        provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { url, error in
            guard let url else {
                call.reject("Couldn't open that video.", nil, error)
                return
            }
            let copy = FileManager.default.temporaryDirectory
                .appendingPathComponent("picked-video-\(UUID().uuidString).\(url.pathExtension.isEmpty ? "mov" : url.pathExtension)")
            do {
                try FileManager.default.copyItem(at: url, to: copy)
            } catch {
                call.reject("Couldn't open that video.", nil, error)
                return
            }
            Task {
                do {
                    let report = try await inspectVideo(at: copy)
                    let checks = TourSpec.standard.check(report)
                    call.resolve([
                        "path": copy.path,
                        "report": Self.json(report),
                        "checks": checks.map { ["severity": $0.severity.rawValue, "message": $0.message] },
                        "uploadable": TourSpec.standard.isUploadable(report),
                    ])
                } catch {
                    // The copy can be hundreds of MB: don't leave it for the daily sweep.
                    try? FileManager.default.removeItem(at: copy)
                    call.reject(error.localizedDescription, nil, error)
                }
            }
        }
    }

    /// Compresses a picked video and makes its thumbnail. Returns local file paths for the web side to upload.
    @objc func prepareTour(_ call: CAPPluginCall) {
        guard let path = call.getString("path") else {
            call.reject("Missing path")
            return
        }
        let source = URL(fileURLWithPath: path)
        // Only a copy this plugin picked can be prepared.
        guard Self.isOurs(source), source.lastPathComponent.hasPrefix("picked-video-") else {
            call.reject("Pick the video again.")
            return
        }
        Task {
            do {
                let report = try await inspectVideo(at: source)
                guard TourSpec.standard.isUploadable(report) else {
                    call.reject("This video doesn't meet the tour rules.")
                    return
                }
                // The picked copy is kept until the web side calls discard after a successful upload, so a failed
                // upload can be retried without picking again.
                let prepared = try await ListingMediaKit.prepareTour(from: source)
                call.resolve([
                    "videoPath": prepared.videoURL.path,
                    "thumbnailPath": prepared.thumbnailURL.path,
                    "report": Self.json(prepared.report),
                ])
            } catch {
                call.reject(error.localizedDescription, nil, error)
            }
        }
    }

    /// Deletes picked copies and prepared tours once they're uploaded or abandoned. Other paths are ignored.
    @objc func discard(_ call: CAPPluginCall) {
        let paths = call.getArray("paths", String.self) ?? []
        for path in paths {
            let url = URL(fileURLWithPath: path)
            guard Self.isOurs(url) else { continue }
            // A prepared tour's files live in their own tour-… folder: remove the whole folder.
            let parent = url.deletingLastPathComponent()
            let target = parent.lastPathComponent.hasPrefix("tour-") ? parent : url
            try? FileManager.default.removeItem(at: target)
        }
        call.resolve()
    }

    // A pure helper: safe to call from any thread, so it isn't tied to the main actor.
    nonisolated private static func json(_ r: VideoReport) -> [String: Any] {
        [
            // JSON can't carry NaN or infinity (an unreadable duration), so send 0; the checks already block such a video.
            "durationSeconds": r.durationSeconds.isFinite ? r.durationSeconds : 0, "width": r.width, "height": r.height,
            "frameRate": r.frameRate.isFinite ? r.frameRate : 0,
            "codec": r.codecName, "hasAudio": r.hasAudio, "fileSizeBytes": r.fileSizeBytes,
        ]
    }
}
