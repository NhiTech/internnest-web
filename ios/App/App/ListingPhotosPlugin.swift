import Capacitor
import PhotosUI
import UniformTypeIdentifiers
import ListingMediaKit

/// Lets the web app add listing photos natively: pick several photos from the library, check each against the photo
/// rules, and prepare them (HEIC or any format → upright sRGB JPEG, at most 2048 px, with the GPS location and all
/// other metadata removed). The web side uploads the prepared files, as it does for tours. See lib/nativePhotos.ts.
@objc(ListingPhotosPlugin)
public class ListingPhotosPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    public let identifier = "ListingPhotosPlugin"
    public let jsName = "ListingPhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickPhotos", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
    ]

    private var pendingPick: CAPPluginCall?
    private static let tmp = FileManager.default.temporaryDirectory.standardizedFileURL

    /// Prepared photos the app never uploaded (closed mid-upload, crashed) are swept when the plugin loads.
    override public func load() {
        let old = Date().addingTimeInterval(-24 * 3600)
        let items = (try? FileManager.default.contentsOfDirectory(at: Self.tmp, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for item in items where Self.isOurs(item) {
            let modified = (try? item.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            if modified < old { try? FileManager.default.removeItem(at: item) }
        }
    }

    /// Only files this plugin made, directly in the temporary folder: picked copies and prepared photos.
    private static func isOurs(_ url: URL) -> Bool {
        let u = url.standardizedFileURL
        let name = u.lastPathComponent
        return u.deletingLastPathComponent().standardizedFileURL.path == tmp.path
            && (name.hasPrefix("photo-") || name.hasPrefix("picked-photo-"))
    }

    /// Opens the photo library for up to `limit` photos (in the order they're tapped) and returns them prepared.
    @objc func pickPhotos(_ call: CAPPluginCall) {
        let limit = max(1, min(call.getInt("limit") ?? 10, 10))
        DispatchQueue.main.async {
            var config = PHPickerConfiguration()
            config.filter = .images
            config.selectionLimit = limit
            config.selection = .ordered
            config.preferredAssetRepresentationMode = .current // we convert it ourselves
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            // Only one picker at a time: settle an earlier call instead of leaving its promise waiting forever.
            // present() silently does nothing without a free view controller, which would leave the promise waiting.
            guard let vc = self.bridge?.viewController, vc.presentedViewController == nil else {
                call.reject("Couldn't open the photo library. Please try again.")
                return
            }
            self.pendingPick?.resolve(["photos": []])
            self.pendingPick = call
            vc.present(picker, animated: true)
        }
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let call = pendingPick else { return }
        pendingPick = nil
        if results.isEmpty {
            call.resolve(["photos": []])
            return
        }

        // The picker's files are deleted when each callback returns, so copy them somewhere we own first, keeping the
        // order the poster tapped them in.
        var copies = [URL?](repeating: nil, count: results.count)
        let group = DispatchGroup()
        let lock = NSLock()
        for (i, result) in results.enumerated() {
            group.enter()
            result.itemProvider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, _ in
                defer { group.leave() }
                guard let url else { return }
                let copy = Self.tmp.appendingPathComponent("picked-photo-\(UUID().uuidString).\(url.pathExtension.isEmpty ? "img" : url.pathExtension)")
                if (try? FileManager.default.copyItem(at: url, to: copy)) != nil {
                    lock.lock(); copies[i] = copy; lock.unlock()
                }
            }
        }

        group.notify(queue: .global(qos: .userInitiated)) {
            Task {
                var photos: [[String: Any]] = []
                // Check each photo first, so ones that break a rule aren't prepared at all.
                var toPrepare: [(index: Int, url: URL, checks: [MediaCheck])] = []
                for (i, copy) in copies.enumerated() {
                    guard let copy else {
                        photos.append(["index": i, "error": "Couldn't open this photo."])
                        continue
                    }
                    do {
                        let report = try inspectPhoto(at: copy)
                        let checks = PhotoSpec.standard.check(report)
                        if PhotoSpec.standard.isUploadable(report) {
                            toPrepare.append((i, copy, checks))
                        } else {
                            photos.append(["index": i, "checks": Self.json(checks), "uploadable": false])
                            try? FileManager.default.removeItem(at: copy)
                        }
                    } catch {
                        photos.append(["index": i, "error": error.localizedDescription])
                        try? FileManager.default.removeItem(at: copy)
                    }
                }
                let prepared = await preparePhotos(from: toPrepare.map(\.url), into: Self.tmp)
                for (item, result) in zip(toPrepare, prepared) {
                    try? FileManager.default.removeItem(at: item.url) // the original copy isn't needed anymore
                    switch result {
                    case .success(let photo):
                        photos.append([
                            "index": item.index, "path": photo.url.path, "width": photo.width, "height": photo.height,
                            "fileSizeBytes": photo.fileSizeBytes, "checks": Self.json(item.checks), "uploadable": true,
                        ])
                    case .failure(let error):
                        photos.append(["index": item.index, "error": error.localizedDescription])
                    }
                }
                photos.sort { ($0["index"] as? Int ?? 0) < ($1["index"] as? Int ?? 0) }
                call.resolve(["photos": photos])
            }
        }
    }

    /// Deletes prepared photos once they're uploaded or abandoned. Other paths are ignored.
    @objc func discard(_ call: CAPPluginCall) {
        for path in call.getArray("paths", String.self) ?? [] {
            let url = URL(fileURLWithPath: path)
            if Self.isOurs(url) { try? FileManager.default.removeItem(at: url) }
        }
        call.resolve()
    }

    private static func json(_ checks: [MediaCheck]) -> [[String: String]] {
        checks.map { ["severity": $0.severity.rawValue, "message": $0.message] }
    }
}
