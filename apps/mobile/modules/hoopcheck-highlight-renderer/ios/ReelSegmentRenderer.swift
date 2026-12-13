import AVFoundation
import CoreGraphics
import Foundation

private enum ReelJoinError: Error { case unavailable }

/// Local-only, bounded multi-clip export. Independent from branded highlights.
actor ReelSegmentRenderer {
  private var busy = false
  private let fm = FileManager.default
  private let limit = 50 * 1024 * 1024
  private let canvas = CGSize(width: 720, height: 1280)

  private func local(_ raw: String, root: URL, output: Bool) throws -> URL {
    guard let u = URL(string: raw), u.isFileURL, (u.host ?? "").isEmpty,
          u.query == nil, u.fragment == nil else { throw ReelJoinError.unavailable }
    let file = u.standardizedFileURL.resolvingSymlinksInPath()
    guard file.path.hasPrefix(root.path + "/"), ["mp4", "mov"].contains(file.pathExtension.lowercased()) else { throw ReelJoinError.unavailable }
    if output {
      guard file.deletingLastPathComponent() == root,
            file.lastPathComponent.range(of: "^hoopcheck-reel-[a-fA-F0-9-]{36}\\.mp4$", options: .regularExpression) != nil,
            !fm.fileExists(atPath: file.path) else { throw ReelJoinError.unavailable }
    } else {
      let a = try fm.attributesOfItem(atPath: file.path)
      guard a[.type] as? FileAttributeType == .typeRegular, let n = a[.size] as? NSNumber, n.intValue > 0, n.intValue <= limit else { throw ReelJoinError.unavailable }
    }
    return file
  }

  func join(_ inputs: [String], _ output: String, mute: Bool = false) async throws -> [String: Any] {
    guard !busy, (mute ? inputs.count == 1 : (2...6).contains(inputs.count)), Set(inputs).count == inputs.count,
          let cache = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { throw ReelJoinError.unavailable }
    busy = true
    defer { busy = false }
    let root = cache.resolvingSymlinksInPath().standardizedFileURL
    let sources = try inputs.map { try local($0, root: root, output: false) }
    let destination = try local(output, root: root, output: true)
    guard Set(sources).count == sources.count, !sources.contains(destination) else { throw ReelJoinError.unavailable }
    let work = root.appendingPathComponent("hoopcheck-reel-work-" + UUID().uuidString, isDirectory: true)
    try fm.createDirectory(at: work, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700, .protectionKey: FileProtectionType.complete])
    defer { try? fm.removeItem(at: work) }
    let composition = AVMutableComposition()
    guard let target = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw ReelJoinError.unavailable }
    var audioTarget: AVMutableCompositionTrack?
    var instructions: [AVVideoCompositionInstructionProtocol] = []
    var cursor = CMTime.zero
    var totalBytes = 0
    for (index, source) in sources.enumerated() {
      let snapshot = work.appendingPathComponent("clip-\(index)." + source.pathExtension.lowercased())
      try fm.copyItem(at: source, to: snapshot)
      let bytes = (try fm.attributesOfItem(atPath: snapshot.path)[.size] as? NSNumber)?.intValue ?? 0
      totalBytes += bytes
      guard bytes > 0, totalBytes <= limit else { throw ReelJoinError.unavailable }
      let asset = AVURLAsset(url: snapshot)
      let duration = try await asset.load(.duration)
      let videos = try await asset.loadTracks(withMediaType: .video)
      let audios = try await asset.loadTracks(withMediaType: .audio)
      guard duration.seconds.isFinite, duration.seconds > 0, (cursor + duration).seconds <= 60,
            videos.count == 1, audios.count <= 1, let video = videos.first else { throw ReelJoinError.unavailable }
      let range = CMTimeRange(start: .zero, duration: duration)
      let trackRange = try await video.load(.timeRange)
      guard CMTimeRangeContainsTimeRange(trackRange, otherRange: range) else { throw ReelJoinError.unavailable }
      let size = try await video.load(.naturalSize)
      let transform = try await video.load(.preferredTransform)
      let bounds = CGRect(origin: .zero, size: size).applying(transform).standardized
      guard bounds.width.isFinite, bounds.height.isFinite, bounds.width >= 16, bounds.height >= 16,
            bounds.width <= 4096, bounds.height <= 4096, bounds.width * bounds.height <= 4096 * 2160 else { throw ReelJoinError.unavailable }
      try target.insertTimeRange(range, of: video, at: cursor)
      if !mute, let audio = audios.first {
        let actual = CMTimeRangeGetIntersection(try await audio.load(.timeRange), otherRange: range)
        if actual.isValid && actual.duration.seconds > 0 {
          if audioTarget == nil { audioTarget = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) }
          guard let audioTarget else { throw ReelJoinError.unavailable }
          try audioTarget.insertTimeRange(actual, of: audio, at: cursor + actual.start)
        }
      }
      let scale = min(canvas.width / bounds.width, canvas.height / bounds.height)
      let fitted = transform.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY))
        .concatenating(CGAffineTransform(scaleX: scale, y: scale))
        .concatenating(CGAffineTransform(translationX: (canvas.width - bounds.width * scale) / 2, y: (canvas.height - bounds.height * scale) / 2))
      let instruction = AVMutableVideoCompositionInstruction()
      instruction.timeRange = CMTimeRange(start: cursor, duration: duration)
      instruction.backgroundColor = CGColor(gray: 0, alpha: 1)
      let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: target)
      layer.setTransform(fitted, at: cursor)
      instruction.layerInstructions = [layer]
      instructions.append(instruction)
      cursor = cursor + duration
    }
    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = canvas
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    videoComposition.instructions = instructions
    let rendered = work.appendingPathComponent("joined.mp4")
    guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality),
          session.supportedFileTypes.contains(.mp4) else { throw ReelJoinError.unavailable }
    session.outputURL = rendered
    session.outputFileType = .mp4
    session.videoComposition = videoComposition
    session.metadata = []
    session.shouldOptimizeForNetworkUse = true
    session.fileLengthLimit = Int64(limit)
    let timeout = DispatchWorkItem { session.cancelExport() }
    DispatchQueue.global().asyncAfter(deadline: .now() + 180, execute: timeout)
    defer { timeout.cancel() }
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      session.exportAsynchronously { continuation.resume() }
    }
    guard session.status == .completed else { throw ReelJoinError.unavailable }
    let final = AVURLAsset(url: rendered)
    let seconds = try await final.load(.duration).seconds
    let videos = try await final.loadTracks(withMediaType: .video)
    guard videos.count == 1, let video = videos.first else { throw ReelJoinError.unavailable }
    let dimensions = try await video.load(.naturalSize)
    let formats = try await video.load(.formatDescriptions)
    let bytes = (try fm.attributesOfItem(atPath: rendered.path)[.size] as? NSNumber)?.intValue ?? 0
    guard seconds.isFinite, seconds > 0, seconds <= 60, abs(seconds - cursor.seconds) <= 0.35,
          dimensions == canvas, !formats.isEmpty, formats.allSatisfy({ CMFormatDescriptionGetMediaSubType($0) == kCMVideoCodecType_H264 }),
          bytes > 0, bytes <= limit, !fm.fileExists(atPath: destination.path) else { throw ReelJoinError.unavailable }
    if mute { guard try await final.loadTracks(withMediaType: .audio).isEmpty else { throw ReelJoinError.unavailable } }
    try fm.moveItem(at: rendered, to: destination)
    var receipt: [String: Any] = ["uri": output, "sources": inputs, "durationMs": Int(ceil(seconds * 1000)), "sizeBytes": bytes, "contentType": "video/mp4"]
    if mute { receipt["audioRemoved"] = true }
    return receipt
  }
}
