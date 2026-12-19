package expo.modules.hoopcheckhighlightrenderer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import androidx.media3.common.C
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.common.OverlaySettings
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs

private const val MAX_BYTES = 50L * 1024L * 1024L

@UnstableApi
class HoopcheckHighlightRendererModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private val reelRenderer = ReelSegmentRenderer()
  private val io = Executors.newSingleThreadExecutor()
  private var active: Job? = null

  private data class Job(val promise: Promise, val input: String, val output: String,
    val source: File, val destination: File, val work: File, val context: Context, val preset: String, val caption: String, val filter: String, val startMs: Int, val endMs: Int, val speed: Int, val stickerId: String, val stickerPosition: String, val drawing: List<String>, val floatingText: List<String>, val spotlight: List<String>) {
    var transformer: Transformer? = null
    var timer: Runnable? = null
    var watermark: Bitmap? = null
  }
  private data class Media(val duration: Long, val width: Int, val height: Int, val rotation: Int, val videoMime: String, val audioMime: String?)

  override fun definition() = ModuleDefinition {
    Name("HoopcheckHighlightRenderer")
    Function("supportsUnicodeOverlay") { true }
    Function("supportsRotatedOverlay") { true }
    Function("supportsAdvancedOverlay") { true }
    AsyncFunction("muteReelSource") { input: String, output: String, promise: Promise ->
      handler.post { reelRenderer.begin(appContext.reactContext?.applicationContext, listOf(input), output, promise, true) }
    }
    AsyncFunction("joinReelSegments") { inputs: List<String>, output: String, promise: Promise ->
      handler.post { reelRenderer.begin(appContext.reactContext?.applicationContext, inputs, output, promise) }
    }
    AsyncFunction("renderSpotlight") { input: String, output: String, options: List<String>, drawing: List<String>, floatingText: List<String>, spotlight: List<String>, promise: Promise ->
      handler.post {
        if (options.size != 8 || options[3] != "0" || options[4] != "-1" || options[5] != "100") { reject(promise); return@post }
        begin(input, output, promise, options[0], options[1], options[2], 0, -1, 100, options[6], options[7], drawing, floatingText, spotlight)
      }
    }
    AsyncFunction("renderTextOverlay") { input: String, output: String, options: List<String>, drawing: List<String>, floatingText: List<String>, promise: Promise ->
      handler.post {
        if (options.size != 8) { reject(promise); return@post }
        val start = options[3].toIntOrNull(); val end = options[4].toIntOrNull(); val speed = options[5].toIntOrNull()
        if (start == null || end == null || speed == null) { reject(promise); return@post }
        begin(input, output, promise, options[0], options[1], options[2], start, end, speed, options[6], options[7], drawing, floatingText)
      }
    }
    AsyncFunction("renderAnnotated") { input: String, output: String, options: List<String>, drawing: List<String>, promise: Promise ->
      handler.post {
        if (options.size != 8) { reject(promise); return@post }
        val start = options[3].toIntOrNull(); val end = options[4].toIntOrNull(); val speed = options[5].toIntOrNull()
        if (start == null || end == null || speed == null) { reject(promise); return@post }
        begin(input, output, promise, options[0], options[1], options[2], start, end, speed, options[6], options[7], drawing)
      }
    }
    AsyncFunction("renderDecorated") { input: String, output: String, options: List<String>, promise: Promise ->
      handler.post {
        if (options.size != 8) { reject(promise); return@post }
        val start = options[3].toIntOrNull(); val end = options[4].toIntOrNull(); val speed = options[5].toIntOrNull()
        if (start == null || end == null || speed == null) { reject(promise); return@post }
        begin(input, output, promise, options[0], options[1], options[2], start, end, speed, options[6], options[7])
      }
    }
    AsyncFunction("renderRetimedOptions") { input: String, output: String, options: List<String>, promise: Promise ->
      handler.post {
        if (options.size != 6) { reject(promise); return@post }
        val start = options[3].toIntOrNull(); val end = options[4].toIntOrNull(); val speed = options[5].toIntOrNull()
        if (start == null || end == null || speed == null) { reject(promise); return@post }
        begin(input, output, promise, options[0], options[1], options[2], start, end, speed)
      }
    }
    AsyncFunction("renderTrimmed") { input: String, output: String, preset: String, caption: String, filter: String, startMs: Int, endMs: Int, promise: Promise ->
      handler.post { begin(input, output, promise, preset, caption, filter, startMs, endMs) }
    }
    AsyncFunction("renderStyled") { input: String, output: String, preset: String, caption: String, filter: String, promise: Promise ->
      handler.post { begin(input, output, promise, preset, caption, filter) }
    }
    AsyncFunction("renderEdited") { input: String, output: String, preset: String, caption: String, promise: Promise ->
      handler.post { begin(input, output, promise, preset, caption) }
    }
    AsyncFunction("render") { input: String, output: String, promise: Promise ->
      handler.post { begin(input, output, promise) }
    }
    OnDestroy {
      handler.post { active?.let { fail(it) }; reelRenderer.close(); io.shutdown() }
    }
  }

  private fun reject(promise: Promise) {
    promise.reject("HIGHLIGHT_UNAVAILABLE","Branded highlight export unavailable.",null)
  }

  private fun localFile(value: String, root: File, output: Boolean): File {
    val uri = Uri.parse(value)
    require(uri.scheme == "file" && uri.authority.isNullOrEmpty() && uri.query == null && uri.fragment == null)
    val path = requireNotNull(uri.path)
    require(!path.contains('\\') && !path.split('/').contains(".."))
    val file = File(path).canonicalFile
    require(file.path.startsWith(root.path + File.separator))
    if (output) {
      require(file.parentFile == root && file.name.matches(Regex("hoopcheck-highlight-[a-fA-F0-9-]{36}\\.mp4")) && !file.exists())
    } else {
      require(file.isFile && file.extension.lowercase() in setOf("mp4","mov") && file.length() in 1..MAX_BYTES)
    }
    return file
  }

  private fun inspect(file: File): Media {
    val retriever = MediaMetadataRetriever()
    val extractor = MediaExtractor()
    try {
      retriever.setDataSource(file.path)
      extractor.setDataSource(file.path)
      val duration = requireNotNull(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull())
      val w = requireNotNull(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull())
      val h = requireNotNull(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull())
      val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val formats = (0 until extractor.trackCount).map { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME).orEmpty() }
      val videos = formats.filter { it.startsWith("video/") }
      val audios = formats.filter { it.startsWith("audio/") }
      require(videos.size == 1 && audios.size <= 1 && formats.size == videos.size + audios.size)
      return Media(duration,w,h,rotation,videos.single(),audios.singleOrNull())
    } finally { extractor.release(); retriever.release() }
  }

  private val tints = mapOf("original" to Color.TRANSPARENT, "golden" to Color.argb(36,255,175,80), "arena" to Color.argb(30,80,139,255), "court" to Color.argb(26,255,87,51), "night" to Color.argb(48,36,44,80))
  private val stickerLabels = mapOf("" to "", "bucket" to "BUCKET", "andone" to "AND ONE", "clutch" to "CLUTCH", "defense" to "LOCKDOWN", "three" to "3 POINTS", "work" to "WORK MODE", "emoji_ball" to "🏀", "emoji_fire" to "🔥", "emoji_trophy" to "🏆", "emoji_star" to "⭐")
  private val stickerY = mapOf("upper" to 260f, "middle" to 598f, "lower" to 936f)
  private fun stickerOrigin(position: String): Pair<Float, Float>? {
    stickerY[position]?.let { return 192f to it }
    if (!position.startsWith("xy:")) return null
    val fields=position.removePrefix("xy:").split(',')
    if(fields.size!=2)return null
    val x=fields[0].toIntOrNull()?:return null
    val y=fields[1].toIntOrNull()?:return null
    if(x !in 234..766 || y !in 33..967 || position!="xy:$x,$y")return null
    return (x*720f/1000-168f) to (y*1280f/1000-42f)
  }
  private val titles = mapOf("none" to "", "gameday" to "GAME DAY", "training" to "TRAINING", "highlight" to "HIGHLIGHT", "spotlight" to "PLAYER SPOTLIGHT", "scoreboard" to "SCOREBOARD", "stats" to "PLAYER STATS")
  private fun begin(input: String, output: String, promise: Promise, preset: String = "none", caption: String = "", filter: String = "original", startMs: Int = 0, endMs: Int = -1, speed: Int = 100, stickerId: String = "", stickerPosition: String = "middle", drawing: List<String> = emptyList(), floatingText: List<String> = emptyList(), spotlight: List<String> = emptyList()) {
    try { parseSpotlight(spotlight); require(spotlight.isEmpty() || (startMs == 0 && endMs == -1 && speed == 100)) } catch (_: Exception) { reject(promise); return }
    try { validateFloatingText(floatingText) } catch (_: Exception) { reject(promise); return }
    try { parseDrawing(drawing) } catch (_: Exception) { reject(promise); return }
    if (stickerId !in stickerLabels || stickerOrigin(stickerPosition)==null) { reject(promise); return }
    if (speed !in setOf(50,100,150,200)) { reject(promise); return }
    if (startMs < 0 || !(endMs == -1 && startMs == 0 || endMs in 500..60000 && startMs <= endMs - 500)) { reject(promise); return }
    if (filter !in tints || preset !in titles || !validOverlayText(caption, 40)) { reject(promise); return }
    if (active != null) { reject(promise); return }
    val job = try {
      val context = requireNotNull(appContext.reactContext).applicationContext
      val root = context.cacheDir.canonicalFile
      val source = localFile(input,root,false)
      val destination = localFile(output,root,true)
      require(source != destination)
      val work = File(root,"hoopcheck-render-" + UUID.randomUUID())
      require(work.mkdir())
      Job(promise,input,output,source,destination,work,context,preset,caption,filter,startMs,endMs,speed,stickerId,stickerPosition,drawing.toList(),floatingText.toList(),spotlight.toList())
    } catch (_: Exception) { reject(promise); return }
    active = job
    try {
      io.execute {
        try {
          val snapshot = File(job.work,"source." + job.source.extension.lowercase())
          job.source.inputStream().use { stream ->
            FileOutputStream(snapshot).use { out ->
              val buffer = ByteArray(65536)
              var total = 0L
              while (true) {
                val n = stream.read(buffer)
                if (n < 0) break
                total += n
                require(total <= MAX_BYTES)
                out.write(buffer,0,n)
              }
              require(total > 0)
            }
          }
          val media = inspect(snapshot)
          require(media.duration in 1..60000 && media.width in 16..4096 && media.height in 16..4096 &&
            media.width.toLong()*media.height <= 4096L*2160L && media.rotation in setOf(0,90,180,270))
          require(job.endMs == -1 || job.endMs.toLong() <= media.duration)
          require(editedDurationMs(job,media) in 1.0..60000.0)
          val card = File(job.work,"card.png")
          val cardBitmap = HighlightWordmark.frame(true)
          try { FileOutputStream(card).use { require(cardBitmap.compress(Bitmap.CompressFormat.PNG,100,it)) } }
          finally { cardBitmap.recycle() }
          handler.post {
            if (active === job) start(job,snapshot,card,media)
            else job.work.deleteRecursively()
          }
        } catch (_: Exception) { handler.post { if (active === job) fail(job) else job.work.deleteRecursively() } }
      }
    } catch (_: Exception) { fail(job) }
  }

  private fun start(job: Job, snapshot: File, card: File, media: Media) {
    try {
      val logo = if (job.drawing.isEmpty()) HighlightWordmark.frame(false) else Bitmap.createBitmap(720,1280,Bitmap.Config.ARGB_8888)
      job.watermark = logo
      if (job.filter != "original") Canvas(logo).drawColor(tints.getValue(job.filter), PorterDuff.Mode.DST_OVER)
      if (job.drawing.isNotEmpty()) {
        val canvas = Canvas(logo)
        for ((color,path) in parseDrawing(job.drawing)) {
          val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color=color; style=Paint.Style.STROKE; strokeWidth=12f; strokeCap=Paint.Cap.ROUND; strokeJoin=Paint.Join.ROUND }
          canvas.drawPath(path,paint)
        }
        val wordmark = HighlightWordmark.frame(false)
        try { canvas.drawBitmap(wordmark,0f,0f,null) } finally { wordmark.recycle() }
      }
      if (job.floatingText.isNotEmpty()) {
        val f=job.floatingText; val canvas=Canvas(logo); val x=f[1].toInt()*720f/1000; val y=f[2].toInt()*1280f/1000
        val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply { color=Color.argb(209,0,0,0) }
        canvas.save(); canvas.rotate(if (f.size >= 6) f[5].toFloat() else 0f, x, y)
        canvas.drawRoundRect(x-180,y-40,x+180,y+40,12f,12f,paint)
        paint.color=textColors.getValue(f[3]); paint.textSize=minOf(f[4].toFloat(),332f/f[0].length.coerceAtLeast(1)); val alignment=f.getOrNull(6)?:"center"; paint.textAlign=when(alignment){"left"->Paint.Align.LEFT;"right"->Paint.Align.RIGHT;else->Paint.Align.CENTER}
        val textX=when(alignment){"left"->x-168f;"right"->x+168f;else->x}
        if (f[0].all { it.code in 32..126 }) canvas.drawText(f[0],textX,y-(paint.ascent()+paint.descent())/2,paint)
        else drawShapedOverlay(canvas,f[0],x-168f,y-40f,336,80f,f[4].toFloat(),textColors.getValue(f[3]),true,alignment)
        canvas.restore()
      }
      if (job.stickerId.isNotEmpty()) {
        val canvas = Canvas(logo); val (x,y) = requireNotNull(stickerOrigin(job.stickerPosition))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
        canvas.drawRoundRect(x,y,x+336f,y+84f,20f,20f,paint)
        paint.color = Color.rgb(200,75,18); canvas.drawRoundRect(x+3f,y+3f,x+333f,y+81f,17f,17f,paint)
        paint.color = Color.WHITE; paint.textSize = 38f; paint.typeface = Typeface.DEFAULT_BOLD; paint.textAlign = Paint.Align.CENTER
        if(job.stickerId.startsWith("emoji_"))drawShapedOverlay(canvas,stickerLabels.getValue(job.stickerId),x+8f,y,320,84f,50f,Color.WHITE,true) else canvas.drawText(stickerLabels.getValue(job.stickerId),x+168f,y+42f-(paint.ascent()+paint.descent())/2,paint)
      }
      val title = titles.getValue(job.preset)
      if (title.isNotEmpty() || job.caption.isNotEmpty()) {
        val canvas = Canvas(logo)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = Color.argb(230,13,15,23)
        canvas.drawRoundRect(32f,80f,688f,220f,12f,12f,paint)
        paint.color = Color.rgb(255,107,33); canvas.drawRect(32f,80f,40f,220f,paint)
        paint.color = Color.WHITE; paint.typeface = Typeface.DEFAULT_BOLD; paint.textSize = 34f
        canvas.drawText(title,56f,134f,paint)
        paint.typeface = Typeface.DEFAULT; paint.textSize = 25f
        while (paint.measureText(job.caption) > 608f && paint.textSize > 12f) paint.textSize -= 1f
        if (job.caption.all { it.code in 32..126 }) canvas.drawText(job.caption,56f,194f,paint)
        else drawShapedOverlay(canvas,job.caption,56f,154f,608,50f,25f,Color.WHITE,false)
      }
      val item = MediaItem.Builder().setUri(Uri.fromFile(snapshot))
      if (job.endMs != -1) item.setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setStartPositionMs(job.startMs.toLong()).setEndPositionMs(job.endMs.toLong()).build())
      val clipBuilder = EditedMediaItem.Builder(item.build())
      if (job.speed != 100) clipBuilder.setSpeed(object : SpeedProvider {
        override fun getSpeed(timeUs: Long): Float = job.speed / 100f
        override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
      })
      val overlays = mutableListOf<TextureOverlay>()
      if (job.spotlight.isNotEmpty()) overlays.add(makeSpotlightOverlay(job.spotlight,media.duration))
      overlays.add(BitmapOverlay.createStaticBitmapOverlay(logo))
      val clip = clipBuilder
        .setEffects(Effects(emptyList(),listOf(
          Presentation.createForWidthAndHeight(720,1280,Presentation.LAYOUT_SCALE_TO_FIT),
          OverlayEffect(overlays)
        ))).build()
      val end = EditedMediaItem.Builder(MediaItem.Builder().setUri(Uri.fromFile(card)).setImageDurationMs(2000).build())
        .setFrameRate(30).build()
      // Media3 1.9+ explicitly fills missing audio on the end-card sequence.
      val sequence = if (media.audioMime != null) EditedMediaItemSequence.withAudioAndVideoFrom(listOf(clip,end))
        else EditedMediaItemSequence.withVideoFrom(listOf(clip,end))
      val composition = Composition.Builder(sequence).build()
      val rendered = File(job.work,"result.mp4")
      val transformer = Transformer.Builder(job.context)
        .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            if (active !== job) return
            verify(job,rendered,media)
          }
          override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            if (active === job) fail(job)
          }
        }).build()
      job.transformer = transformer
      val timeout = Runnable { if (active === job) fail(job) }
      job.timer = timeout
      handler.postDelayed(timeout,180000)
      transformer.start(composition,rendered.path)
    } catch (_: Exception) { fail(job) }
  }

  private fun parseSpotlight(fields: List<String>): List<Pair<Int,Int>> {
    if (fields.isEmpty()) return emptyList()
    require(fields.size == 3)
    return fields.map { field ->
      val xy=field.split(','); require(xy.size==2)
      val x= requireNotNull(xy[0].toIntOrNull()); val y=requireNotNull(xy[1].toIntOrNull())
      require(x in 100..900 && y in 100..900); x to y
    }
  }
  private fun makeSpotlightOverlay(fields: List<String>, durationMs: Long): BitmapOverlay {
    val points=parseSpotlight(fields)
    val bitmap=Bitmap.createBitmap(144,144,Bitmap.Config.ARGB_8888)
    val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply { color=Color.rgb(255,107,33); style=Paint.Style.STROKE; strokeWidth=10f }
    Canvas(bitmap).drawCircle(72f,72f,66f,paint)
    return object : BitmapOverlay() {
      override fun getBitmap(presentationTimeUs: Long): Bitmap = bitmap
      override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
        val t=(presentationTimeUs/(durationMs*1000.0)).coerceIn(0.0,1.0)*2
        val i=t.toInt().coerceAtMost(1); val f=t-i
        val x=(points[i].first+(points[i+1].first-points[i].first)*f)/500-1
        val y=1-(points[i].second+(points[i+1].second-points[i].second)*f)/500
        return StaticOverlaySettings.Builder().setBackgroundFrameAnchor(x.toFloat(),y.toFloat()).build()
      }
      override fun release() { try { super.release() } finally { bitmap.recycle() } }
    }
  }

  private val textColors = mapOf("orange" to Color.rgb(255,107,33), "white" to Color.WHITE, "blue" to Color.rgb(79,163,255), "green" to Color.rgb(67,224,123))
  private fun validOverlayText(value: String, limit: Int): Boolean {
    if (value.length > limit) return false
    return value.codePoints().allMatch { n -> !(n <= 0x1f || n in 0x7f..0x9f || n in 0x2028..0x202e || n in 0x2066..0x2069 || n == 0xfeff || n in 0xd800..0xdfff) }
  }

  // StaticLayout shapes complex scripts and uses platform bidi and emoji/font fallback.
  private fun drawShapedOverlay(canvas: Canvas, value: String, left: Float, top: Float, width: Int, height: Float, size: Float, color: Int, centered: Boolean, alignment: String? = null) {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { this.color=color; textSize=size; typeface=Typeface.DEFAULT }
    fun layout(): StaticLayout = StaticLayout.Builder.obtain(value,0,value.length,paint,width)
      .setAlignment(when(alignment) {
        "left" -> if(TextDirectionHeuristics.FIRSTSTRONG_LTR.isRtl(value,0,value.length)) Layout.Alignment.ALIGN_OPPOSITE else Layout.Alignment.ALIGN_NORMAL
        "right" -> if(TextDirectionHeuristics.FIRSTSTRONG_LTR.isRtl(value,0,value.length)) Layout.Alignment.ALIGN_NORMAL else Layout.Alignment.ALIGN_OPPOSITE
        else -> if (centered) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL
      })
      .setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR).setIncludePad(true).build()
    var shaped=layout()
    while ((shaped.lineCount > 1 || shaped.height > height) && paint.textSize > 6f) { paint.textSize -= 1f; shaped=layout() }
    require(shaped.lineCount <= 1 && shaped.height <= height)
    canvas.save(); try { canvas.translate(left,top+(height-shaped.height)/2); shaped.draw(canvas) } finally { canvas.restore() }
  }

  private fun validateFloatingText(f: List<String>) {
    if (f.isEmpty()) return
    require(f.size in 5..7 && f[0].isNotBlank() && validOverlayText(f[0], 24))
    if (f.size >= 6) require(requireNotNull(f[5].toIntOrNull()).let { it in -180..180 || it in setOf(225,270,315) })
    if(f.size==7)require(f[6] in setOf("left","center","right"))
    require(requireNotNull(f[1].toIntOrNull()) in 250..750 && requireNotNull(f[2].toIntOrNull()) in 200..800 && f[3] in textColors && f[4].toIntOrNull() in setOf(24,32,40))
  }

  private fun parseDrawing(drawing: List<String>): List<Pair<Int,Path>> {
    val colors = mapOf("orange" to Color.rgb(255,107,33), "white" to Color.WHITE, "blue" to Color.rgb(79,163,255), "green" to Color.rgb(67,224,123))
    require(drawing.size <= 12)
    return drawing.map { stroke ->
      require(stroke.length <= 800)
      val parts = stroke.split(':'); require(parts.size == 2)
      val color = colors.getValue(parts[0]); val points = parts[1].split(';')
      require(points.size in 2..80)
      val path = Path()
      points.forEachIndexed { i, point ->
        val xy = point.split(','); require(xy.size == 2)
        val x = requireNotNull(xy[0].toIntOrNull()); val y = requireNotNull(xy[1].toIntOrNull())
        require(x in 0..1000 && y in 0..1000)
        if (i == 0) path.moveTo(x*720f/1000,y*1280f/1000) else path.lineTo(x*720f/1000,y*1280f/1000)
      }
      color to path
    }
  }

  private fun editedDurationMs(job: Job, source: Media): Double = (if (job.endMs == -1) source.duration else (job.endMs-job.startMs).toLong()) * 100.0 / job.speed

  private fun verify(job: Job, rendered: File, source: Media) {
    job.timer?.let { handler.removeCallbacks(it) }
    job.timer = null
    try {
      io.execute {
        try {
          val final = inspect(rendered)
          val width = if (final.rotation in setOf(90,270)) final.height else final.width
          val height = if (final.rotation in setOf(90,270)) final.width else final.height
          require(width == 720 && height == 1280 && final.videoMime == MimeTypes.VIDEO_H264 &&
            abs(final.duration-editedDurationMs(job,source)-2000) <= 350 && rendered.length() in 1..MAX_BYTES &&
            (source.audioMime == null || final.audioMime == MimeTypes.AUDIO_AAC))
          val bytes = rendered.length()
          handler.post {
            if (active !== job) { job.work.deleteRecursively(); return@post }
            try {
              require(!job.destination.exists())
              // Atomic no-clobber publication, same app cache filesystem.
              android.system.Os.link(rendered.path,job.destination.path)
              complete(job,mapOf("uri" to job.output,"sourceUri" to job.input,"brandRevision" to "hoopcheck-wordmark-20261124",
                "watermarkApplied" to true,"endCardApplied" to true,"width" to 720,"height" to 1280,
                "durationSeconds" to final.duration/1000.0,"sourceDurationSeconds" to source.duration/1000.0,
                "sizeBytes" to bytes,"contentType" to "video/mp4","editPreset" to job.preset,"editCaption" to job.caption,"editFilter" to job.filter,"trimStartMs" to job.startMs,"trimEndMs" to job.endMs,"editSpeed" to job.speed,"stickerId" to job.stickerId,"stickerPosition" to job.stickerPosition,"drawingReceipt" to job.drawing.joinToString("|"),"floatingTextReceipt" to job.floatingText,"spotlightReceipt" to job.spotlight))
            } catch (_: Exception) { fail(job) }
          }
        } catch (_: Exception) { handler.post { if (active === job) fail(job) else job.work.deleteRecursively() } }
      }
    } catch (_: Exception) { fail(job) }
  }

  private fun cleanup(job: Job) {
    job.timer?.let { handler.removeCallbacks(it) }
    job.timer = null
    active = null
    job.watermark?.recycle()
    job.work.deleteRecursively()
  }
  private fun complete(job: Job, receipt: Map<String, Any>) {
    cleanup(job)
    job.promise.resolve(receipt)
  }
  private fun fail(job: Job) {
    if (active !== job) return
    try { job.transformer?.cancel() } catch (_: Exception) {}
    cleanup(job)
    reject(job.promise)
  }
}
