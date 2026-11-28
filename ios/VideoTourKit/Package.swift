// swift-tools-version:5.9
// Video tours for InternNest listings: inspect a video, check it against the tour rules, and prepare it for upload
// (thumbnail + compressed MP4). Shared by the iOS app's Capacitor plugin and the `tourcheck` command-line tool.
import PackageDescription

let package = Package(
    name: "VideoTourKit",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "VideoTourKit", targets: ["VideoTourKit"]),
        .executable(name: "tourcheck", targets: ["tourcheck"]),
    ],
    targets: [
        .target(name: "VideoTourKit"),
        .executableTarget(name: "tourcheck", dependencies: ["VideoTourKit"]),
        .testTarget(name: "VideoTourKitTests", dependencies: ["VideoTourKit"]),
    ]
)
