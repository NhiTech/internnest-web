import Capacitor
import PhotosUI
import UniformTypeIdentifiers
import VideoTourKit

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
    ]

    private var pendingPick: CAPPluginCall?

    /// Opens the photo library for one video and returns it with its report and the rule checks.
    @objc func pickVideo(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var config = PHPickerConfiguration()
            config.filter = .videos
            config.selectionLimit = 1
            config.preferredAssetRepresentationMode = .current // don't transcode while picking; we compress later
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            self.pendingPick = call
            self.bridge?.viewController?.present(picker, animated: true)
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
                .appendingPathComponent("picked-\(UUID().uuidString).\(url.pathExtension.isEmpty ? "mov" : url.pathExtension)")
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
        // Only files this plugin put in the temporary folder can be prepared.
        guard source.standardizedFileURL.path.hasPrefix(FileManager.default.temporaryDirectory.standardizedFileURL.path) else {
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
                let prepared = try await VideoTourKit.prepareTour(from: source)
                try? FileManager.default.removeItem(at: source)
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

    private static func json(_ r: VideoReport) -> [String: Any] {
        [
            "durationSeconds": r.durationSeconds, "width": r.width, "height": r.height, "frameRate": r.frameRate,
            "codec": r.codecName, "hasAudio": r.hasAudio, "fileSizeBytes": r.fileSizeBytes,
        ]
    }
}
