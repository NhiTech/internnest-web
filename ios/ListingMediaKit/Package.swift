// swift-tools-version:5.9
// Media for InternNest listings, one pipeline for video tours and photos: inspect a file, check it against a spec, and
// prepare it for upload (a compressed MP4 + thumbnail for tours; resized, metadata-free JPEGs for photos). Shared by the
// iOS app's Capacitor plugins and the `mediacheck` command-line tool.
import PackageDescription

let package = Package(
    name: "ListingMediaKit",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "ListingMediaKit", targets: ["ListingMediaKit"]),
        .executable(name: "mediacheck", targets: ["mediacheck"]),
    ],
    targets: [
        .target(name: "ListingMediaKit"),
        .executableTarget(name: "mediacheck", dependencies: ["ListingMediaKit"]),
        .testTarget(name: "ListingMediaKitTests", dependencies: ["ListingMediaKit"]),
    ]
)
