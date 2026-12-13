package expo.modules.hoopcheckhighlightrenderer

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs

@UnstableApi
internal class ReelSegmentRenderer {
  private val maxBytes = 50L * 1024L * 1024L
  private val handler = Handler(Looper.getMainLooper())
  private val io = Executors.newSingleThreadExecutor()
  private var active: Job? = null
  private data class Job(val context: Context, val inputs: List<String>, val output: String, val sources: List<File>, val destination: File, val work: File, val promise: Promise, val mute: Boolean) {
    var transformer: Transformer? = null
    var timer: Runnable? = null
  }
  private data class Info(val ms: Long, val width: Int, val height: Int, val video: String, val audio: Boolean)
  private fun inspect(file: File): Info {
    val r = MediaMetadataRetriever()
    val e = MediaExtractor()
    try {
      r.setDataSource(file.path)
      e.setDataSource(file.path)
      val ms = requireNotNull(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull())
      val w = requireNotNull(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull())
      val h = requireNotNull(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull())
      val rotation = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val formats = (0 until e.trackCount).map { e.getTrackFormat(it).getString(MediaFormat.KEY_MIME).orEmpty() }
      val videos = formats.filter { it.startsWith("video/") }
      val audios = formats.filter { it.startsWith("audio/") }
      require(ms in 1..60000 && w in 16..4096 && h in 16..4096 && w.toLong()*h <= 4096L*2160L && rotation in setOf(0,90,180,270))
      require(videos.size == 1 && audios.size <= 1 && formats.size == videos.size+audios.size)
      return Info(ms,if(rotation in setOf(90,270)) h else w,if(rotation in setOf(90,270)) w else h,videos.single(),audios.isNotEmpty())
    } finally { e.release(); r.release() }
  }
  private fun local(raw: String, root: File, output: Boolean): File {
    val uri = Uri.parse(raw)
    require(uri.scheme=="file" && uri.authority.isNullOrEmpty() && uri.query==null && uri.fragment==null)
    val f = File(requireNotNull(uri.path)).canonicalFile
    require(f.path.startsWith(root.path+File.separator))
    if(output) require(f.parentFile==root && f.name.matches(Regex("hoopcheck-reel-[a-fA-F0-9-]{36}\\.mp4")) && !f.exists())
    else require(f.isFile && f.extension.lowercase() in setOf("mp4","mov") && f.length() in 1..maxBytes)
    return f
  }
  private fun reject(p: Promise) { p.reject("REEL_JOIN_UNAVAILABLE","Local Reel export unavailable.",null) }
  fun begin(context: Context?, inputs: List<String>, output: String, promise: Promise, mute: Boolean = false) {
    if(active!=null || context==null){reject(promise);return}
    val job=try {
      require((if(mute) inputs.size == 1 else inputs.size in 2..6) && inputs.distinct().size==inputs.size)
      val root=context.cacheDir.canonicalFile
      val sources=inputs.map{local(it,root,false)}
      val destination=local(output,root,true)
      require(sources.distinct().size==sources.size && destination !in sources)
      val work=File(root,"hoopcheck-reel-work-"+UUID.randomUUID())
      require(work.mkdir())
      Job(context,inputs.toList(),output,sources,destination,work,promise,mute)
    }catch(_:Exception){reject(promise);return}
    active=job
    try {
      io.execute {
        try {
          var bytes=0L
          var duration=0L
          val snapshots=job.sources.mapIndexed{index,source->
            val copy=File(job.work,"clip-"+index+"."+source.extension.lowercase())
            source.inputStream().use { input ->
              copy.outputStream().use { out ->
                val buffer=ByteArray(65536)
                while(true){val n=input.read(buffer);if(n<0)break;bytes+=n;require(bytes<=maxBytes);out.write(buffer,0,n)}
              }
            }
            val info=inspect(copy)
            duration+=info.ms
            require(duration<=60000)
            Pair(copy,info)
          }
          handler.post { if(active===job)start(job,snapshots,duration) else job.work.deleteRecursively() }
        }catch(_:Exception){handler.post{if(active===job)fail(job) else job.work.deleteRecursively()}}
      }
    }catch(_:Exception){fail(job)}
  }
  private fun start(job: Job, snapshots: List<Pair<File,Info>>, duration: Long){
    try {
      val clips=snapshots.map{(file,_)->
        EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(file)))
          .setRemoveAudio(job.mute)
          .setEffects(Effects(emptyList(),listOf(Presentation.createForWidthAndHeight(720,1280,Presentation.LAYOUT_SCALE_TO_FIT))))
          .build()
      }
      val hasAudio=!job.mute && snapshots.any{it.second.audio}
      val sequence=if(hasAudio)EditedMediaItemSequence.withAudioAndVideoFrom(clips) else EditedMediaItemSequence.withVideoFrom(clips)
      val composition=Composition.Builder(sequence).build()
      val rendered=File(job.work,"joined.mp4")
      val transformer=Transformer.Builder(job.context).setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object:Transformer.Listener{
          override fun onCompleted(composition:Composition,exportResult:ExportResult){if(active===job)verify(job,rendered,duration,hasAudio)}
          override fun onError(composition:Composition,exportResult:ExportResult,exportException:ExportException){if(active===job)fail(job)}
        }).build()
      job.transformer=transformer
      val timeout=Runnable{if(active===job)fail(job)}
      job.timer=timeout
      handler.postDelayed(timeout,180000)
      transformer.start(composition,rendered.path)
    }catch(_:Exception){fail(job)}
  }
  private fun verify(job:Job, rendered:File,duration:Long,hasAudio:Boolean){
    job.timer?.let{handler.removeCallbacks(it)}
    job.timer=null
    try{io.execute{
      try{
        val final=inspect(rendered)
        val bytes=rendered.length()
        require(final.width==720 && final.height==1280 && final.video==MimeTypes.VIDEO_H264 && abs(final.ms-duration)<=350 && bytes in 1..maxBytes && (!hasAudio||final.audio) && (!job.mute||!final.audio))
        handler.post{
          if(active!==job){job.work.deleteRecursively();return@post}
          try{
            require(!job.destination.exists())
            android.system.Os.link(rendered.path,job.destination.path)
            cleanup(job)
            val receipt=mutableMapOf<String,Any>("uri" to job.output,"sources" to job.inputs,"durationMs" to final.ms,"sizeBytes" to bytes,"contentType" to "video/mp4")
            if(job.mute)receipt["audioRemoved"]=true
            job.promise.resolve(receipt)
          }catch(_:Exception){fail(job)}
        }
      }catch(_:Exception){handler.post{if(active===job)fail(job) else job.work.deleteRecursively()}}
    }}catch(_:Exception){fail(job)}
  }
  private fun cleanup(job:Job){job.timer?.let{handler.removeCallbacks(it)};job.timer=null;active=null;job.work.deleteRecursively()}
  private fun fail(job:Job){if(active!==job)return;try{job.transformer?.cancel()}catch(_:Exception){};cleanup(job);reject(job.promise)}
  fun close(){active?.let{fail(it)};io.shutdown()}
}
