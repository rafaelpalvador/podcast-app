package app.rafael.podcast

import android.app.PendingIntent
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/** Serviço de reprodução: toca o áudio fora da WebView, com notificação de mídia,
 *  controles na tela bloqueada, na cápsula do Honor, no fone e no carro. */
@OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {
    companion object {
        @Volatile var instance: PlaybackService? = null
        @Volatile var backMs: Long = 15000L
        @Volatile var fwdMs: Long = 30000L
    }

    private var session: MediaSession? = null
    lateinit var exo: ExoPlayer
    private val main = Handler(Looper.getMainLooper())
    private val artExec = java.util.concurrent.Executors.newSingleThreadExecutor()
    @Volatile private var artSeq: Int = 0
    private var lastId: String = ""
    private var tickerRunning = false
    private val dayFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    private val ticker = object : Runnable {
        override fun run() {
            if (!exo.isPlaying && !(exo.playWhenReady && exo.playbackState == Player.STATE_BUFFERING)) {
                tickerRunning = false
                snapshot()
                return
            }
            if (exo.isPlaying) {
                val id = exo.currentMediaItem?.mediaId ?: ""
                if (id.isNotEmpty()) {
                    val cal = Calendar.getInstance()
                    PodState.addListen(id + "|" + dayFmt.format(cal.time) + "|" + cal.get(Calendar.HOUR_OF_DAY), exo.playbackParameters.speed.toDouble())
                }
            }
            snapshot()
            main.postDelayed(this, 1000)
        }
    }

    private fun ensureTicker() {
        if (!tickerRunning) {
            tickerRunning = true
            main.removeCallbacks(ticker)
            main.post(ticker)
        }
    }

    override fun onCreate() {
        super.onCreate()
        // Início rápido: segue redirecionamentos http→https (comuns em feeds com medição),
        // começa a tocar com ~1 s em buffer e busca direto na posição salva em MP3 sem índice.
        val http = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(8000).setReadTimeoutMs(15000)
            .setUserAgent("Mozilla/5.0 (Linux; Android) Podcast/1.0")
        val extractors = DefaultExtractorsFactory()
            .setConstantBitrateSeekingEnabled(true)
            .setConstantBitrateSeekingAlwaysEnabled(true)
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(20000, 120000, 800, 2000)
            .build()
        exo = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(this, http), extractors))
            .setLoadControl(loadControl)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(),
                true
            )
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .setSeekBackIncrementMs(15000)
            .setSeekForwardIncrementMs(30000)
            .build()

        // Botões "anterior/próximo" da notificação, do fone e da cápsula viram voltar/avançar alguns segundos
        val forwarding = object : ForwardingPlayer(exo) {
            override fun getAvailableCommands(): Player.Commands =
                super.getAvailableCommands().buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_BACK)
                    .add(Player.COMMAND_SEEK_FORWARD)
                    .build()

            override fun isCommandAvailable(command: Int): Boolean =
                command == Player.COMMAND_SEEK_TO_NEXT || command == Player.COMMAND_SEEK_TO_PREVIOUS ||
                    command == Player.COMMAND_SEEK_BACK || command == Player.COMMAND_SEEK_FORWARD ||
                    super.isCommandAvailable(command)

            override fun seekToNext() { exo.seekTo(exo.currentPosition + fwdMs) }
            override fun seekToPrevious() { exo.seekTo(maxOf(0L, exo.currentPosition - backMs)) }
            override fun seekForward() { exo.seekTo(exo.currentPosition + fwdMs) }
            override fun seekBack() { exo.seekTo(maxOf(0L, exo.currentPosition - backMs)) }
        }

        val open = packageManager.getLaunchIntentForPackage(packageName) ?: Intent()
        val pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        session = MediaSession.Builder(this, forwarding).setSessionActivity(pi).build()

        exo.addListener(object : Player.Listener {
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && lastId.isNotEmpty()) PodState.markDone(lastId)
                lastId = mediaItem?.mediaId ?: ""
                loadArt(mediaItem)
                snapshot(); Widgets.refresh(this@PlaybackService)
            }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) {
                    val id = exo.currentMediaItem?.mediaId ?: ""
                    if (id.isNotEmpty()) PodState.markDone(id)
                }
                if (exo.isPlaying || (exo.playWhenReady && state == Player.STATE_BUFFERING)) ensureTicker()
                snapshot(); Widgets.refresh(this@PlaybackService)
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) ensureTicker()
                snapshot(); Widgets.refresh(this@PlaybackService)
            }

            override fun onPlayerError(error: PlaybackException) { PodState.error = error.errorCodeName; snapshot() }
        })
        instance = this
        snapshot()
    }

    fun snapshot() {
        val item = exo.currentMediaItem
        val md = item?.mediaMetadata
        PodState.update(
            id = item?.mediaId ?: "",
            pos = exo.currentPosition,
            dur = if (exo.duration == C.TIME_UNSET) 0L else exo.duration,
            playing = exo.isPlaying || (exo.playWhenReady && exo.playbackState == Player.STATE_BUFFERING),
            speed = exo.playbackParameters.speed.toDouble(),
            title = md?.title?.toString() ?: "",
            show = md?.artist?.toString() ?: "",
            buf = exo.playWhenReady && exo.playbackState == Player.STATE_BUFFERING
        )
        PodState.saveLast(this)
    }

    private fun loadArt(item: MediaItem?) {
        val seq = ++artSeq
        val uri = item?.mediaMetadata?.artworkUri?.toString() ?: ""
        if (uri.isEmpty() || !uri.startsWith("http")) { Widgets.art = null; return }
        artExec.execute {
            var c: HttpURLConnection? = null
            try {
                c = URL(uri).openConnection() as HttpURLConnection
                c.connectTimeout = 10000; c.readTimeout = 15000; c.instanceFollowRedirects = true
                // Lê no máximo 8 MB e decodifica com inSampleSize para não estourar memória em capas 3000×3000
                val data = c.inputStream.use { inp ->
                    val out = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(16384)
                    var total = 0
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        total += n
                        if (total > 8 * 1024 * 1024) return@execute
                        out.write(buf, 0, n)
                    }
                    out.toByteArray()
                }
                if (seq != artSeq) return@execute
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
                var sample = 1
                val target = 240
                while (bounds.outWidth / sample > target * 2 && bounds.outHeight / sample > target * 2) sample *= 2
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                val raw = BitmapFactory.decodeByteArray(data, 0, data.size, opts)
                if (raw != null) {
                    if (seq != artSeq) { raw.recycle(); return@execute }
                    val scaled = Bitmap.createScaledBitmap(raw, target, target, true)
                    if (scaled !== raw) raw.recycle()
                    Widgets.art = scaled
                    main.post { if (seq == artSeq) Widgets.refresh(this) }
                }
            } catch (_: Exception) {
            } finally {
                try { c?.disconnect() } catch (_: Exception) { }
            }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        if (!exo.playWhenReady || exo.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        artSeq++
        main.removeCallbacks(ticker)
        tickerRunning = false
        artExec.shutdownNow()
        instance = null
        session?.release()
        session = null
        exo.release()
        super.onDestroy()
    }
}
