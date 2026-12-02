import AVFoundation
import CoreVideo
import Foundation
import Testing
@testable import ListingMediaKit

// End-to-end runs of prepareTour on a short video made here with AVAssetWriter, so no sample files are needed.

/// Writes a silent H.264 video of moving stripes (so frames have detail) and returns its URL.
// Small frames keep the tests fast; prepareTour doesn't care about size (the spec's 720p rule is tested elsewhere).
private func makeVideo(seconds: Int, width: Int = 480, height: Int = 270, fps: Int32 = 30) async throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("test-source-\(UUID().uuidString).mov")
    let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
    ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
    ])
    writer.add(input)
    try #require(writer.startWriting())
    writer.startSession(atSourceTime: .zero)
    for frame in 0..<(seconds * Int(fps)) {
        while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 1_000_000) }
        var buffer: CVPixelBuffer?
        let pool = try #require(adaptor.pixelBufferPool)
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
        let pb = try #require(buffer)
        CVPixelBufferLockBaseAddress(pb, [])
        let base = try #require(CVPixelBufferGetBaseAddress(pb)).assumingMemoryBound(to: UInt8.self)
        let row = CVPixelBufferGetBytesPerRow(pb)
        for y in 0..<height {
            for x in 0..<width {
                let v: UInt8 = ((x + frame * 4) / 40 + y / 40) % 2 == 0 ? 40 : 210
                let p = base + y * row + x * 4
                p[0] = v; p[1] = v; p[2] = v; p[3] = 255
            }
        }
        CVPixelBufferUnlockBaseAddress(pb, [])
        adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: fps))
    }
    input.markAsFinished()
    await writer.finishWriting()
    #expect(writer.status == .completed)
    return url
}

/// Exports use the media hardware, so these run one at a time.
@Suite(.serialized) struct TourPreparerEndToEnd {
    @Test func preparesAStreamableTourAndAThumbnail() async throws {
        let source = try await makeVideo(seconds: 11)
        defer { try? FileManager.default.removeItem(at: source) }
        let parent = FileManager.default.temporaryDirectory.appendingPathComponent("prep-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: parent) }

        let tour = try await prepareTour(from: source, into: parent)
        #expect(tour.report.videoCodec == "avc1")
        #expect(abs(tour.report.durationSeconds - 11) < 0.5)
        #expect(tour.report.fileSizeBytes > 0 && tour.report.fileSizeBytes <= TourSpec.standard.maxUploadBytes)
        #expect(FileManager.default.fileExists(atPath: tour.thumbnailURL.path))

        discardPreparedTour(tour)
        #expect(!FileManager.default.fileExists(atPath: tour.folder.path))
    }

    @Test func aTourOverTheUploadLimitFailsAndLeavesNothingBehind() async throws {
        let source = try await makeVideo(seconds: 11)
        defer { try? FileManager.default.removeItem(at: source) }
        let parent = FileManager.default.temporaryDirectory.appendingPathComponent("prep-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: parent) }
        var tiny = TourSpec.standard
        tiny.maxUploadBytes = 1_000 // nothing fits, even at 720p

        await #expect(throws: VideoTourError.tooLargeAfterCompression(limit: 1_000)) {
            try await prepareTour(from: source, into: parent, spec: tiny)
        }
        let left = (try? FileManager.default.contentsOfDirectory(atPath: parent.path)) ?? []
        #expect(left.isEmpty)
    }

    @Test func cancellingStopsTheExportAndCleansUp() async throws {
        let source = try await makeVideo(seconds: 20)
        defer { try? FileManager.default.removeItem(at: source) }
        let parent = FileManager.default.temporaryDirectory.appendingPathComponent("prep-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: parent) }

        // Cancelled right away, so the result doesn't depend on how fast this Mac exports (a sleep here made it flaky).
        let task = Task { try await prepareTour(from: source, into: parent) }
        task.cancel()
        let result = await task.result
        #expect(throws: (any Error).self) { try result.get() }
        let left = (try? FileManager.default.contentsOfDirectory(atPath: parent.path)) ?? []
        #expect(left.isEmpty)
    }
}
