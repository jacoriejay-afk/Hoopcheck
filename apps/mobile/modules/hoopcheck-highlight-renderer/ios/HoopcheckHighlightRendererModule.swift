import AVFoundation
import CoreGraphics
import CoreVideo
import ExpoModulesCore
import Foundation
import QuartzCore
import UIKit

private enum HighlightFailure: Error { case unavailable }
private let canvas = CGSize(width: 720, height: 1280)
private let byteLimit = 50 * 1024 * 1024

public class HoopcheckHighlightRendererModule: Module {
  private let renderer = HighlightRenderer()
  private let reelRenderer = ReelSegmentRenderer()
  public func definition() -> ModuleDefinition {
    Name("HoopcheckHighlightRenderer")
    Function("supportsUnicodeOverlay") { true }
    Function("supportsRotatedOverlay") { true }
    Function("supportsAdvancedOverlay") { true }
    AsyncFunction("muteReelSource") { (input: String, output: String) async throws -> [String: Any] in
      try await self.reelRenderer.join([input], output, mute: true)
    }
    AsyncFunction("joinReelSegments") { (inputs: [String], output: String) async throws -> [String: Any] in
      try await self.reelRenderer.join(inputs, output)
    }
    AsyncFunction("renderSpotlight") { (input: String, output: String, options: [String], drawing: [String], floatingText: [String], spotlight: [String]) async throws -> [String: Any] in
      guard options.count == 8, options[3] == "0", options[4] == "-1", options[5] == "100" else { throw HighlightFailure.unavailable }
      do { return try await self.renderer.render(input, output, preset: options[0], caption: options[1], filter: options[2], stickerId: options[6], stickerPosition: options[7], drawing: drawing, floatingText: floatingText, spotlight: spotlight) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderTextOverlay") { (input: String, output: String, options: [String], drawing: [String], floatingText: [String]) async throws -> [String: Any] in
      guard options.count == 8, let start = Int(options[3]), let end = Int(options[4]), let speed = Int(options[5]) else { throw HighlightFailure.unavailable }
      do { return try await self.renderer.render(input, output, preset: options[0], caption: options[1], startMs: start, endMs: end, filter: options[2], speed: speed, stickerId: options[6], stickerPosition: options[7], drawing: drawing, floatingText: floatingText) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderAnnotated") { (input: String, output: String, options: [String], drawing: [String]) async throws -> [String: Any] in
      guard options.count == 8, let start = Int(options[3]), let end = Int(options[4]), let speed = Int(options[5]) else { throw HighlightFailure.unavailable }
      do { return try await self.renderer.render(input, output, preset: options[0], caption: options[1], startMs: start, endMs: end, filter: options[2], speed: speed, stickerId: options[6], stickerPosition: options[7], drawing: drawing) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderDecorated") { (input: String, output: String, options: [String]) async throws -> [String: Any] in
      guard options.count == 8, let start = Int(options[3]), let end = Int(options[4]), let speed = Int(options[5]) else { throw HighlightFailure.unavailable }
      do { return try await self.renderer.render(input, output, preset: options[0], caption: options[1], startMs: start, endMs: end, filter: options[2], speed: speed, stickerId: options[6], stickerPosition: options[7]) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderRetimedOptions") { (input: String, output: String, options: [String]) async throws -> [String: Any] in
      guard options.count == 6, let start = Int(options[3]), let end = Int(options[4]), let speed = Int(options[5]) else { throw NSError(domain: "HoopCheckHighlight", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid highlight options."]) }
      return try await self.renderer.render(input, output, preset: options[0], caption: options[1], startMs: start, endMs: end, filter: options[2], speed: speed)
    }
    AsyncFunction("renderRetimed") { (input: String, output: String, preset: String, caption: String, filter: String, startMs: Int, endMs: Int, speed: Int) async throws -> [String: Any] in
      do { return try await self.renderer.render(input, output, preset: preset, caption: caption, startMs: startMs, endMs: endMs, filter: filter, speed: speed) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderTrimmed") { (input: String, output: String, preset: String, caption: String, filter: String, startMs: Int, endMs: Int) async throws -> [String: Any] in
      do { return try await self.renderer.render(input, output, preset: preset, caption: caption, startMs: startMs, endMs: endMs, filter: filter) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderStyled") { (input: String, output: String, preset: String, caption: String, filter: String) async throws -> [String: Any] in
      do { return try await self.renderer.render(input, output, preset: preset, caption: caption, filter: filter) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("renderEdited") { (input: String, output: String, preset: String, caption: String) async throws -> [String: Any] in
      do { return try await self.renderer.render(input, output, preset: preset, caption: caption) }
      catch { throw HighlightFailure.unavailable }
    }
    AsyncFunction("render") { (input: String, output: String) async throws -> [String: Any] in
      do { return try await self.renderer.render(input, output) }
      catch { throw HighlightFailure.unavailable }
    }
  }
}

private actor HighlightRenderer {
  private var busy = false
  private let fm = FileManager.default

  private func localURL(_ value: String, output: Bool) throws -> URL {
    guard let url = URL(string: value), url.isFileURL, (url.host ?? "").isEmpty,
          url.query == nil, url.fragment == nil,
          let cache = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { throw HighlightFailure.unavailable }
    let root = cache.resolvingSymlinksInPath().standardizedFileURL.path + "/"
    let normalized = url.standardizedFileURL.resolvingSymlinksInPath()
    guard normalized.path.hasPrefix(root), normalized.path != root,
          ["mp4", "mov"].contains(normalized.pathExtension.lowercased()) else { throw HighlightFailure.unavailable }
    if output {
      guard normalized.deletingLastPathComponent().path + "/" == root,
            normalized.lastPathComponent.range(of: "^hoopcheck-highlight-[a-fA-F0-9-]{36}\\.mp4$", options: .regularExpression) != nil,
            !fm.fileExists(atPath: normalized.path) else { throw HighlightFailure.unavailable }
    } else {
      let attrs = try fm.attributesOfItem(atPath: normalized.path)
      guard attrs[.type] as? FileAttributeType == .typeRegular,
            let size = attrs[.size] as? NSNumber, size.intValue > 0, size.intValue <= byteLimit else { throw HighlightFailure.unavailable }
    }
    return normalized
  }

  func render(_ input: String, _ output: String, preset: String = "none", caption: String = "", startMs: Int = 0, endMs: Int = -1, filter: String = "original", speed: Int = 100, stickerId: String = "", stickerPosition: String = "middle", drawing: [String] = [], floatingText: [String] = [], spotlight: [String] = []) async throws -> [String: Any] {
    let tints: [String: [CGFloat]] = ["original": [0,0,0,0], "golden": [1,175/255,80/255,36/255], "arena": [80/255,139/255,1,30/255], "court": [1,87/255,51/255,26/255], "night": [36/255,44/255,80/255,48/255]]
    guard let tint = tints[filter] else { throw HighlightFailure.unavailable }
    let drawingLayers = try makeDrawingLayers(drawing)
    let floatingLayer = try makeFloatingText(floatingText)
    let spotlightPoints = try parseSpotlight(spotlight)
    guard spotlightPoints.isEmpty || (startMs == 0 && endMs == -1 && speed == 100) else { throw HighlightFailure.unavailable }
    let stickerLabels = ["": "", "bucket": "BUCKET", "andone": "AND ONE", "clutch": "CLUTCH", "defense": "LOCKDOWN", "three": "3 POINTS", "work": "WORK MODE", "emoji_ball": "🏀", "emoji_fire": "🔥", "emoji_trophy": "🏆", "emoji_star": "⭐"]
    let stickerY: [String: CGFloat] = ["upper": 936, "middle": 598, "lower": 260]
    guard let stickerLabel = stickerLabels[stickerId] else { throw HighlightFailure.unavailable }
    let stickerX: CGFloat
    let y: CGFloat
    if let presetY = stickerY[stickerPosition] { stickerX = 192; y = presetY }
    else {
      let fields = stickerPosition.hasPrefix("xy:") ? stickerPosition.dropFirst(3).split(separator: ",") : []
      guard fields.count == 2, let x = Int(fields[0]), let centerY = Int(fields[1]), (234...766).contains(x), (33...967).contains(centerY), stickerPosition == "xy:\(x),\(centerY)" else { throw HighlightFailure.unavailable }
      stickerX = CGFloat(x)*720/1000-168; y = CGFloat(1000-centerY)*1280/1000-42
    }
    let titles = ["none": "", "gameday": "GAME DAY", "training": "TRAINING", "highlight": "HIGHLIGHT", "spotlight": "PLAYER SPOTLIGHT", "scoreboard": "SCOREBOARD", "stats": "PLAYER STATS"]
    guard let title = titles[preset], validOverlayText(caption, limit: 40) else { throw HighlightFailure.unavailable }
    guard !busy else { throw HighlightFailure.unavailable }
    busy = true
    defer { busy = false }
    let source = try localURL(input, output: false)
    let destination = try localURL(output, output: true)
    guard source != destination else { throw HighlightFailure.unavailable }
    let work = destination.deletingLastPathComponent().appendingPathComponent("hoopcheck-render-" + UUID().uuidString, isDirectory: true)
    try fm.createDirectory(at: work, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700, .protectionKey: FileProtectionType.complete])
    defer { try? fm.removeItem(at: work) }
    // Snapshot the bounded recording; don't render a moving source file.
    let snapshot = work.appendingPathComponent("source." + source.pathExtension.lowercased())
    try fm.copyItem(at: source, to: snapshot)
    let snapshotSize = (try fm.attributesOfItem(atPath: snapshot.path)[.size] as? NSNumber)?.intValue ?? 0
    guard snapshotSize > 0, snapshotSize <= byteLimit else { throw HighlightFailure.unavailable }
    let asset = AVURLAsset(url: snapshot)
    let duration = try await asset.load(.duration)
    let sourceSeconds = duration.seconds
    let videos = try await asset.loadTracks(withMediaType: .video)
    let audios = try await asset.loadTracks(withMediaType: .audio)
    guard sourceSeconds.isFinite, sourceSeconds > 0, sourceSeconds <= 60, videos.count == 1, audios.count <= 1,
          let sourceVideo = videos.first else { throw HighlightFailure.unavailable }
    let natural = try await sourceVideo.load(.naturalSize)
    let preferred = try await sourceVideo.load(.preferredTransform)
    guard natural.width >= 16, natural.height >= 16, natural.width <= 4096, natural.height <= 4096,
          natural.width * natural.height <= 4096 * 2160 else { throw HighlightFailure.unavailable }
    guard startMs >= 0, (endMs == -1 && startMs == 0) || (endMs >= 500 && endMs <= 60000 && startMs <= endMs - 500 && Double(endMs)/1000 <= sourceSeconds) else { throw HighlightFailure.unavailable }
    let startTime = CMTime(value: Int64(startMs), timescale: 1000)
    let selectedDuration = endMs == -1 ? duration : CMTime(value: Int64(endMs-startMs), timescale: 1000)
    guard [50,100,150,200].contains(speed) else { throw HighlightFailure.unavailable }
    let seconds = selectedDuration.seconds * 100 / Double(speed)
    guard seconds.isFinite, seconds > 0, seconds <= 60 else { throw HighlightFailure.unavailable }
    let editedDuration = speed == 100 ? selectedDuration : CMTime(seconds: seconds, preferredTimescale: 60000)
    let range = CMTimeRange(start: startTime, duration: selectedDuration)
    let videoRange = try await sourceVideo.load(.timeRange)
    guard CMTimeRangeContainsTimeRange(videoRange, otherRange: range) else { throw HighlightFailure.unavailable }

    // Pass 1: aspect-fit original video and burn the exact wordmark into frames.
    let composition = AVMutableComposition()
    guard let clipTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw HighlightFailure.unavailable }
    try clipTrack.insertTimeRange(range, of: sourceVideo, at: .zero)
    if let audio = audios.first {
      let audioRange = CMTimeRangeGetIntersection(try await audio.load(.timeRange), otherRange: range)
      if audioRange.isValid && audioRange.duration.seconds > 0 {
        guard let track = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw HighlightFailure.unavailable }
        try track.insertTimeRange(audioRange, of: audio, at: CMTimeSubtract(audioRange.start, startTime))
      }
    }
    if speed != 100 { composition.scaleTimeRange(CMTimeRange(start: .zero, duration: selectedDuration), toDuration: editedDuration) }
    let bounds = CGRect(origin: .zero, size: natural).applying(preferred).standardized
    guard bounds.width.isFinite, bounds.height.isFinite, bounds.width > 0, bounds.height > 0 else { throw HighlightFailure.unavailable }
    let scale = min(canvas.width / bounds.width, canvas.height / bounds.height)
    let fitted = preferred.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY))
      .concatenating(CGAffineTransform(scaleX: scale, y: scale))
      .concatenating(CGAffineTransform(translationX: (canvas.width-bounds.width*scale)/2, y: (canvas.height-bounds.height*scale)/2))
    let instruction = AVMutableVideoCompositionInstruction()
    instruction.timeRange = CMTimeRange(start: .zero, duration: editedDuration)
    instruction.backgroundColor = CGColor(gray: 0, alpha: 1)
    let layerInstruction = AVMutableVideoCompositionLayerInstruction(assetTrack: clipTrack)
    layerInstruction.setTransform(fitted, at: .zero)
    instruction.layerInstructions = [layerInstruction]
    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = canvas
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    videoComposition.instructions = [instruction]
    let parentLayer = CALayer()
    parentLayer.frame = CGRect(origin: .zero, size: canvas)
    let videoLayer = CALayer()
    videoLayer.frame = parentLayer.bounds
    parentLayer.addSublayer(videoLayer)
    if filter != "original" {
      let colorLayer = CALayer(); colorLayer.frame = parentLayer.bounds
      colorLayer.backgroundColor = CGColor(red: tint[0], green: tint[1], blue: tint[2], alpha: tint[3])
      parentLayer.addSublayer(colorLayer)
    }
    for layer in drawingLayers { parentLayer.addSublayer(layer) }
    if !spotlightPoints.isEmpty {
      let ring = CAShapeLayer(); ring.bounds = CGRect(x: 0, y: 0, width: 144, height: 144)
      ring.path = CGPath(ellipseIn: CGRect(x: 6, y: 6, width: 132, height: 132), transform: nil)
      ring.fillColor = nil; ring.strokeColor = CGColor(red: 1, green: 0.42, blue: 0.13, alpha: 1); ring.lineWidth = 10
      ring.position = spotlightPoints.last!; parentLayer.addSublayer(ring)
      let motion = CAKeyframeAnimation(keyPath: "position"); motion.values = spotlightPoints.map { NSValue(cgPoint: $0) }; motion.keyTimes = [0, 0.5, 1]
      motion.beginTime = AVCoreAnimationBeginTimeAtZero; motion.duration = seconds; motion.calculationMode = .linear; motion.fillMode = .both; motion.isRemovedOnCompletion = false
      ring.add(motion, forKey: "hoopcamSpotlight")
    }
    if let floatingLayer = floatingLayer { parentLayer.addSublayer(floatingLayer) }
    let logoLayer = CAShapeLayer()
    let logoHeight = CGFloat(220) * 305 / 1180
    logoLayer.frame = CGRect(x: 476, y: 32, width: 220, height: logoHeight)
    var transform = CGAffineTransform(a: 220/1180, b: 0, c: 0, d: -logoHeight/305, tx: 0, ty: logoHeight)
    logoLayer.path = HighlightWordmark.path().copy(using: &transform)
    logoLayer.fillColor = CGColor(gray: 1, alpha: 1)
    logoLayer.fillRule = .evenOdd
    parentLayer.addSublayer(logoLayer)
    if !stickerLabel.isEmpty {
      let badge = CALayer(); badge.frame = CGRect(x: stickerX, y: y, width: 336, height: 84)
      badge.cornerRadius = 20; badge.backgroundColor = CGColor(red: 0.78, green: 0.29, blue: 0.07, alpha: 0.97)
      badge.borderWidth = 3; badge.borderColor = CGColor(gray: 1, alpha: 1)
      let text = CATextLayer(); text.string = stickerLabel; text.fontSize = 38; text.foregroundColor = CGColor(gray: 1, alpha: 1)
      text.alignmentMode = .center; text.contentsScale = 2; text.frame = CGRect(x: 8, y: 16, width: 320, height: 52)
      if stickerId.hasPrefix("emoji_") { badge.addSublayer(shapedOverlay(stickerLabel, frame: CGRect(x: 8, y: 0, width: 320, height: 84), size: 50, color: .white, centered: true)) } else { badge.addSublayer(text) }; parentLayer.addSublayer(badge)
    }
    if !title.isEmpty || !caption.isEmpty {
      let panel = CALayer()
      panel.frame = CGRect(x: 32, y: 1060, width: 656, height: 140)
      panel.backgroundColor = CGColor(red: 0.05, green: 0.06, blue: 0.09, alpha: 0.90)
      panel.cornerRadius = 12
      let accent = CALayer(); accent.frame = CGRect(x: 0, y: 0, width: 8, height: 140)
      accent.backgroundColor = CGColor(red: 1, green: 0.42, blue: 0.13, alpha: 1)
      panel.addSublayer(accent)
      func line(_ value: String, y: CGFloat, size: CGFloat) {
        guard !value.isEmpty else { return }
        if !value.utf8.allSatisfy({ $0 >= 32 && $0 <= 126 }) {
          let frame = CGRect(x: 24, y: y, width: 608, height: 50)
          panel.addSublayer(shapedOverlay(value, frame: frame, size: size, color: UIColor.white, centered: false)); return
        }
        let text = CATextLayer(); text.string = value; text.fontSize = size; text.foregroundColor = CGColor(gray: 1, alpha: 1)
        text.frame = CGRect(x: 24, y: y, width: 608, height: 50); text.truncationMode = .end; text.contentsScale = 2
        panel.addSublayer(text)
      }
      line(title, y: 76, size: 34); line(caption, y: 16, size: 25)
      parentLayer.addSublayer(panel)
    }
    videoComposition.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parentLayer)
    let branded = work.appendingPathComponent("branded.mp4")
    try await export(composition, to: branded, videoComposition: videoComposition)

    // Pass 2: real video frames for the two-second branded end card.
    let card = work.appendingPathComponent("card.mp4")
    try await writeCard(card)
    let brandedAsset = AVURLAsset(url: branded), cardAsset = AVURLAsset(url: card)
    let brandedDuration = try await brandedAsset.load(.duration)
    let cardDuration = try await cardAsset.load(.duration)
    guard abs(brandedDuration.seconds - seconds) <= 0.20, abs(cardDuration.seconds - 2) <= 0.10,
          let a = try await brandedAsset.loadTracks(withMediaType: .video).first,
          let b = try await cardAsset.loadTracks(withMediaType: .video).first else { throw HighlightFailure.unavailable }
    let joined = AVMutableComposition()
    guard let target = joined.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw HighlightFailure.unavailable }
    try target.insertTimeRange(CMTimeRange(start: .zero, duration: brandedDuration), of: a, at: .zero)
    try target.insertTimeRange(CMTimeRange(start: .zero, duration: cardDuration), of: b, at: brandedDuration)
    if let audio = try await brandedAsset.loadTracks(withMediaType: .audio).first {
      let actual = CMTimeRangeGetIntersection(try await audio.load(.timeRange), otherRange: CMTimeRange(start: .zero, duration: brandedDuration))
      if actual.duration.seconds > 0 {
        guard let track = joined.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw HighlightFailure.unavailable }
        try track.insertTimeRange(actual, of: audio, at: actual.start)
      }
    }
    let rendered = work.appendingPathComponent("result.mp4")
    try await export(joined, to: rendered, videoComposition: nil)
    let final = AVURLAsset(url: rendered)
    let finalDuration = try await final.load(.duration).seconds
    let finalTracks = try await final.loadTracks(withMediaType: .video)
    guard finalTracks.count == 1, let finalTrack = finalTracks.first else { throw HighlightFailure.unavailable }
    let size = try await finalTrack.load(.naturalSize)
    let formats = try await finalTrack.load(.formatDescriptions)
    let byteSize = (try fm.attributesOfItem(atPath: rendered.path)[.size] as? NSNumber)?.intValue ?? 0
    guard size == canvas, finalDuration.isFinite, abs(finalDuration - seconds - 2) <= 0.35,
          byteSize > 0, byteSize <= byteLimit, !formats.isEmpty,
          formats.allSatisfy({ CMFormatDescriptionGetMediaSubType($0) == kCMVideoCodecType_H264 }),
          !fm.fileExists(atPath: destination.path) else { throw HighlightFailure.unavailable }
    // Only move a fully rendered, probed file; never replace existing content.
    try fm.moveItem(at: rendered, to: destination)
    return ["uri": output, "sourceUri": input, "brandRevision": "hoopcheck-wordmark-20261124",
            "watermarkApplied": true, "endCardApplied": true, "width": 720, "height": 1280,
            "durationSeconds": finalDuration, "sourceDurationSeconds": sourceSeconds, "sizeBytes": byteSize, "contentType": "video/mp4", "editPreset": preset, "editCaption": caption, "editFilter": filter, "trimStartMs": startMs, "trimEndMs": endMs, "editSpeed": speed, "stickerId": stickerId, "stickerPosition": stickerPosition, "drawingReceipt": drawing.joined(separator: "|"), "floatingTextReceipt": floatingText, "spotlightReceipt": spotlight]
  }

  private func parseSpotlight(_ fields: [String]) throws -> [CGPoint] {
    if fields.isEmpty { return [] }
    guard fields.count == 3 else { throw HighlightFailure.unavailable }
    return try fields.map { field in
      let xy = field.split(separator: ",", omittingEmptySubsequences: false)
      guard xy.count == 2, let x = Int(xy[0]), let y = Int(xy[1]), (100...900).contains(x), (100...900).contains(y) else { throw HighlightFailure.unavailable }
      return CGPoint(x: CGFloat(x)*720/1000, y: CGFloat(1000-y)*1280/1000)
    }
  }

  private func validOverlayText(_ value: String, limit: Int) -> Bool {
    guard value.utf16.count <= limit else { return false }
    return value.unicodeScalars.allSatisfy { scalar in
      let n = scalar.value
      return !(n <= 0x1f || (0x7f...0x9f).contains(n) || (0x2028...0x202e).contains(n) || (0x2066...0x2069).contains(n) || n == 0xfeff)
    }
  }

  // UIKit performs script shaping, natural bidi layout and system font/emoji fallback before compositing.
  private func shapedOverlay(_ value: String, frame: CGRect, size: CGFloat, color: UIColor, centered: Bool, alignment: String? = nil) -> CALayer {
    let paragraph = NSMutableParagraphStyle(); paragraph.alignment = alignment == "left" ? .left : alignment == "right" ? .right : centered ? .center : .natural; paragraph.baseWritingDirection = .natural; paragraph.lineBreakMode = .byClipping
    var fontSize = size
    func attributed(_ size: CGFloat) -> NSAttributedString {
      NSAttributedString(string: value, attributes: [.font: UIFont.systemFont(ofSize: size), .foregroundColor: color, .paragraphStyle: paragraph])
    }
    var line = attributed(fontSize)
    while (line.size().width > frame.width || line.size().height > frame.height) && fontSize > 6 { fontSize -= 1; line = attributed(fontSize) }
    let format = UIGraphicsImageRendererFormat(); format.scale = 2; format.opaque = false
    let image = UIGraphicsImageRenderer(size: frame.size, format: format).image { _ in
      let h = min(frame.height, ceil(line.size().height))
      line.draw(in: CGRect(x: 0, y: (frame.height-h)/2, width: frame.width, height: h))
    }
    let layer = CALayer(); layer.frame = frame; layer.contents = image.cgImage; layer.contentsScale = 2; return layer
  }

  private func makeFloatingText(_ fields: [String]) throws -> CALayer? {
    if fields.isEmpty { return nil }
    let colors: [String: CGColor] = ["orange": CGColor(red: 1, green: 107/255, blue: 33/255, alpha: 1), "white": CGColor(gray: 1, alpha: 1), "blue": CGColor(red: 79/255, green: 163/255, blue: 1, alpha: 1), "green": CGColor(red: 67/255, green: 224/255, blue: 123/255, alpha: 1)]
    guard (5...7).contains(fields.count), !fields[0].trimmingCharacters(in: .whitespaces).isEmpty, validOverlayText(fields[0], limit: 24), let x = Int(fields[1]), (250...750).contains(x), let y = Int(fields[2]), (200...800).contains(y), let color = colors[fields[3]], let size = Int(fields[4]), [24,32,40].contains(size) else { throw HighlightFailure.unavailable }
    let rotation = fields.count >= 6 ? Int(fields[5]) : 0
    let alignment = fields.count == 7 ? fields[6] : "center"
    guard ["left","center","right"].contains(alignment) else { throw HighlightFailure.unavailable }
    guard let degrees = rotation, ((-180...180).contains(degrees) || [225,270,315].contains(degrees)) else { throw HighlightFailure.unavailable }
    let panel = CALayer(); panel.frame = CGRect(x: CGFloat(x)*720/1000-180, y: CGFloat(1000-y)*1280/1000-40, width: 360, height: 80)
    panel.setAffineTransform(CGAffineTransform(rotationAngle: -CGFloat(degrees) * .pi / 180))
    panel.cornerRadius = 12; panel.backgroundColor = CGColor(gray: 0, alpha: 0.82)
    if !fields[0].utf8.allSatisfy({ $0 >= 32 && $0 <= 126 }) {
      panel.addSublayer(shapedOverlay(fields[0], frame: CGRect(x: 12, y: 0, width: 336, height: 80), size: CGFloat(size), color: UIColor(cgColor: color), centered: true, alignment: alignment)); return panel
    }
    let label = CATextLayer(); label.string = fields[0]; label.foregroundColor = color
    let font = min(CGFloat(size), 332 / CGFloat(max(1, fields[0].count)))
    label.fontSize = font; label.alignmentMode = alignment == "left" ? .left : alignment == "right" ? .right : .center; label.contentsScale = 2; label.truncationMode = .end
    label.frame = CGRect(x: 12, y: (80-font*1.4)/2, width: 336, height: font*1.4)
    panel.addSublayer(label); return panel
  }

  private func makeDrawingLayers(_ drawing: [String]) throws -> [CAShapeLayer] {
    let colors: [String: CGColor] = ["orange": CGColor(red: 1, green: 107/255, blue: 33/255, alpha: 1), "white": CGColor(gray: 1, alpha: 1), "blue": CGColor(red: 79/255, green: 163/255, blue: 1, alpha: 1), "green": CGColor(red: 67/255, green: 224/255, blue: 123/255, alpha: 1)]
    guard drawing.count <= 12 else { throw HighlightFailure.unavailable }
    return try drawing.map { stroke in
      guard stroke.utf8.count <= 800 else { throw HighlightFailure.unavailable }
      let fields = stroke.split(separator: ":", omittingEmptySubsequences: false)
      guard fields.count == 2, let color = colors[String(fields[0])] else { throw HighlightFailure.unavailable }
      let points = fields[1].split(separator: ";", omittingEmptySubsequences: false)
      guard (2...80).contains(points.count) else { throw HighlightFailure.unavailable }
      let path = CGMutablePath()
      for (i, point) in points.enumerated() {
        let xy = point.split(separator: ",", omittingEmptySubsequences: false)
        guard xy.count == 2, let x = Int(xy[0]), let y = Int(xy[1]), (0...1000).contains(x), (0...1000).contains(y) else { throw HighlightFailure.unavailable }
        let p = CGPoint(x: CGFloat(x)*720/1000, y: CGFloat(1000-y)*1280/1000)
        if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
      }
      let layer = CAShapeLayer()
      layer.frame = CGRect(origin: .zero, size: canvas); layer.path = path
      layer.fillColor = nil; layer.strokeColor = color; layer.lineWidth = 12; layer.lineCap = .round; layer.lineJoin = .round
      return layer
    }
  }

  private func export(_ asset: AVAsset, to url: URL, videoComposition: AVVideoComposition?) async throws {
    guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality),
          session.supportedFileTypes.contains(.mp4) else { throw HighlightFailure.unavailable }
    session.outputURL = url
    session.outputFileType = .mp4
    session.videoComposition = videoComposition
    session.metadata = []
    session.shouldOptimizeForNetworkUse = true
    session.fileLengthLimit = Int64(byteLimit)
    let timeout = DispatchWorkItem { session.cancelExport() }
    DispatchQueue.global().asyncAfter(deadline: .now() + 180, execute: timeout)
    defer { timeout.cancel() }
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      session.exportAsynchronously { continuation.resume() }
    }
    guard session.status == .completed else { throw HighlightFailure.unavailable }
  }

  private func writeCard(_ url: URL) async throws {
    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 720, AVVideoHeightKey: 1280
    ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: 720, kCVPixelBufferHeightKey as String: 1280,
      kCVPixelBufferCGImageCompatibilityKey as String: true,
      kCVPixelBufferCGBitmapContextCompatibilityKey as String: true
    ])
    guard writer.canAdd(input) else { throw HighlightFailure.unavailable }
    writer.add(input)
    guard writer.startWriting() else { throw HighlightFailure.unavailable }
    var completed = false
    defer { if !completed { writer.cancelWriting() } }
    writer.startSession(atSourceTime: .zero)
    let deadline = Date().addingTimeInterval(30)
    for frame in 0..<60 {
      while !input.isReadyForMoreMediaData {
        guard writer.status == .writing, Date() < deadline else { throw HighlightFailure.unavailable }
        try await Task.sleep(nanoseconds: 5_000_000)
      }
      guard Date() < deadline, let pool = adaptor.pixelBufferPool else { throw HighlightFailure.unavailable }
      var pixel: CVPixelBuffer?
      guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixel) == kCVReturnSuccess, let buffer = pixel else { throw HighlightFailure.unavailable }
      CVPixelBufferLockBaseAddress(buffer, [])
      let context = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: 720, height: 1280,
        bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
      if let context = context {
        context.setFillColor(red: 11/255, green: 18/255, blue: 32/255, alpha: 1)
        context.fill(CGRect(origin: .zero, size: canvas))
        let height = CGFloat(520) * 305 / 1180
        HighlightWordmark.draw(in: context, rect: CGRect(x: 100, y: (1280-height)/2, width: 520, height: height))
      }
      CVPixelBufferUnlockBaseAddress(buffer, [])
      guard context != nil, adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(frame), timescale: 30)) else { throw HighlightFailure.unavailable }
    }
    input.markAsFinished()
    writer.endSession(atSourceTime: CMTime(value: 2, timescale: 1))
    let timeout = DispatchWorkItem { writer.cancelWriting() }
    DispatchQueue.global().asyncAfter(deadline: .now() + 30, execute: timeout)
    defer { timeout.cancel() }
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      writer.finishWriting { continuation.resume() }
    }
    guard writer.status == .completed else { throw HighlightFailure.unavailable }
    completed = true
  }
}
