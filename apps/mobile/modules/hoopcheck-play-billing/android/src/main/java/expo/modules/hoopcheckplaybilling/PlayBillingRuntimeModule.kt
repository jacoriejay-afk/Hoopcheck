package expo.modules.hoopcheckplaybilling

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.GetBillingConfigParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.QueryProductDetailsParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Play runtime bridge for both purchase scopes. Native acceptance is
 * split per scope (the Dec-11 acceptance-track prescription): the
 * signed-sandbox scope and the production scope each have their OWN
 * gate constant, and both ship NOT accepted. Flipping one is the
 * deliberate, separately reviewed native acceptance act for that scope
 * alone (signed license-test acceptance, resp. production acceptance)
 * and can never be done from JS configuration: even a forged JS
 * configuration cannot open Play. The server-side production gates
 * must additionally pass before any production purchase can start.
 */
class PlayBillingRuntimeModule : Module() {
  private val sandboxAccepted = false
  private val productionAccepted = false

  private fun accepted(scope: String): Boolean = when (scope) {
    "signed_sandbox" -> sandboxAccepted
    "production" -> productionAccepted
    else -> false
  }

  private val handler = Handler(Looper.getMainLooper())
  private var client: BillingClient? = null
  private var listener: PlayPurchaseSession? = null
  private var generation = 0L
  private var active: Promise? = null
  private var activeScope: String? = null
  private var timeout: Runnable? = null

  override fun definition() = ModuleDefinition {
    Name("HoopcheckPlayRuntime")
    Events("onPlayPurchaseChanged")
    Function("isAccepted") { scope: String -> accepted(scope) }
    AsyncFunction("launchReviewed") Coroutine { scope: String, product: String, plan: String, price: String, currency: String, account: String, expires: Double, replacement: Map<String, String>? ->
      // The typed AsyncFunction DSL tops out at 7 arguments + Promise;
      // launchReviewed takes 8 arguments, so it uses the coroutine
      // builder (8 arguments, no explicit Promise) and bridges the
      // existing Promise-based flow to the continuation. The JS-facing
      // signature is unchanged: 8 positional arguments, one resolution
      // (a String outcome or null), guarded against double resolution.
      suspendCancellableCoroutine { continuation ->
        val promise = object : Promise {
          override fun resolve(value: Any?) {
            if (continuation.isActive) continuation.resume(value as? String)
          }
          override fun reject(code: String, message: String?, cause: Throwable?) {
            if (continuation.isActive) continuation.resume(null)
          }
        }
        launchReviewedInternal(scope, product, plan, price, currency, account, expires, replacement, promise)
      }
    }

    AsyncFunction("restoreReviewed") { scope: String, account: String, promise: Promise ->
      handler.post {
        if (!accepted(scope)) promise.resolve(null)
        else connect(scope, account, promise) { connection, revision ->
          PlayPurchaseOperations.restore(connection, account) { scan ->
            handler.post {
              if (!current(connection, revision)) return@post
              val payload = scan?.let { value ->
                mapOf("accountId" to account, "pendingCount" to value.pendingCount, "unmatchedCount" to value.unmatchedCount,
                  "candidates" to value.candidates.map { mapOf("accountId" to account, "productId" to it.productId, "token" to it.token) })
              }
              finish(connection, revision, payload, false)
            }
          }
        }
      }
    }
    AsyncFunction("getStorefrontCountry") { promise: Promise ->
      handler.post { storefront(promise) }
    }
    Function("invalidateScope") { handler.post { reset() }; Unit }
    OnDestroy { handler.post { reset() } }
  }

  private fun launchReviewedInternal(scope: String, product: String, plan: String, price: String, currency: String, account: String, expires: Double, replacement: Map<String, String>?, promise: Promise) {
    handler.post {
      val micros = price.toLongOrNull()
      if (!accepted(scope) || micros == null || micros <= 0L || !fresh(expires)) {
        promise.resolve("held")
      } else {
        connect(scope, account, promise) { connection, revision ->
          val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(
            QueryProductDetailsParams.Product.newBuilder().setProductId(product).setProductType(BillingClient.ProductType.SUBS).build()
          )).build()
          connection.queryProductDetailsAsync(params) { result, details ->
            handler.post {
              if (!current(connection, revision)) return@post
              val item = details.productDetailsList.singleOrNull()
              val activity = appContext.currentActivity
              if (result.responseCode != BillingClient.BillingResponseCode.OK ||
                details.unfetchedProductList.isNotEmpty() || item == null || activity == null || !fresh(expires)) {
                finish(connection, revision, "held", false); return@post
              }
              val quote = PlayPurchaseOperations.ReviewedQuote(product, plan, micros, currency, account, SystemClock.elapsedRealtime())
              PlayPurchaseOperations.restore(connection, account) { scan ->
                handler.post {
                  if (!current(connection, revision)) return@post
                  val prior = scan?.candidates?.singleOrNull()
                  val change = replacement?.let { value ->
                    if (value.keys == setOf("oldProduct", "oldToken", "mode") && prior != null && prior.acknowledged &&
                        prior.productId == value["oldProduct"] && prior.token == value["oldToken"])
                      PlayPurchaseOperations.Replacement(prior.productId, prior.token, value["mode"] ?: "")
                    else null
                  }
                  val safe = scan != null && scan.pendingCount == 0 && scan.unmatchedCount == 0 &&
                    (if (replacement == null) scan.candidates.isEmpty() else change != null)
                  val outcome = if (!safe || !fresh(expires)) "restore_required"
                    else PlayPurchaseOperations.launch(connection, activity, item, quote, change)
                  finish(connection, revision, outcome, outcome == "launched")
                }
              }
            }
          }
        }
      }
    }
  }

  /**
   * H1 fallback supply: the Play storefront country of this device, from
   * BillingClient's billing config. Read-only and one-shot: it is a
   * quoting hint only — it is never persisted natively, never treated
   * as a region of record, and cannot influence any charge (fulfillment
   * still requires the verified token's regionCode to equal the region
   * bound server-side). Any failure resolves null (fail-closed: no
   * hint, no fallback). Deliberately independent of the purchase
   * session and of the acceptance gates; the only caller is the
   * production bridge's prepare step, which itself runs only after
   * every gate has passed.
   */
  private fun storefront(promise: Promise) {
    val context = appContext.reactContext?.applicationContext
    if (context == null) { promise.resolve(null); return }
    val client = try {
      BillingClient.newBuilder(context)
        .setListener { _, _ -> }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()
    } catch (_: Exception) { promise.resolve(null); return }
    var settled = false
    var timer: Runnable? = null
    fun settle(value: String?) {
      if (settled) return
      settled = true
      timer?.let { handler.removeCallbacks(it) }
      try { client.endConnection() } catch (_: Exception) {}
      promise.resolve(value)
    }
    val timeout = Runnable { settle(null) }
    timer = timeout
    handler.postDelayed(timeout, 10_000L)
    try {
      client.startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(result: BillingResult) {
          handler.post {
            if (result.responseCode != BillingClient.BillingResponseCode.OK) { settle(null); return@post }
            try {
              client.getBillingConfigAsync(GetBillingConfigParams.newBuilder().build()) { configResult, config ->
                handler.post {
                  val code = if (configResult.responseCode == BillingClient.BillingResponseCode.OK) config?.countryCode else null
                  settle(if (code != null && code.matches(Regex("[A-Z]{2}"))) code else null)
                }
              }
            } catch (_: Exception) { settle(null) }
          }
        }
        override fun onBillingServiceDisconnected() {
          handler.post { settle(null) }
        }
      })
    } catch (_: Exception) { settle(null) }
  }

  private fun fresh(expires: Double): Boolean {
    val delta = expires - System.currentTimeMillis()
    return expires.isFinite() && delta > 0 && delta <= 60_000
  }
  private fun current(connection: BillingClient, revision: Long): Boolean =
    activeScope?.let { accepted(it) } == true && connection === client && revision == generation && active != null

  private fun reset() {
    generation++
    timeout?.let { handler.removeCallbacks(it) }
    timeout = null
    active?.resolve(null)
    active = null
    activeScope = null
    listener?.close()
    listener = null
    try { client?.endConnection() } catch (_: Exception) {}
    client = null
  }

  private fun finish(connection: BillingClient, revision: Long, result: Any?, keepConnection: Boolean) {
    if (!current(connection, revision)) return
    val promise = active
    active = null
    timeout?.let { handler.removeCallbacks(it) }
    timeout = null
    if (!keepConnection) reset()
    promise?.resolve(result)
  }

  private fun connect(scope: String, account: String, promise: Promise, work: (BillingClient, Long) -> Unit) {
    if (!accepted(scope) || !account.matches(Regex("[a-f0-9]{64}")) || active != null) {
      promise.resolve(null); return
    }
    reset()
    val context = appContext.reactContext?.applicationContext
    if (context == null) { promise.resolve(null); return }
    val revision = generation
    val callback = PlayPurchaseSession(
      onState = { state ->
        // Generic hints only. A fresh coordinator recovery is authoritative.
        if (revision == generation && state in setOf("cancelled", "pending", "retry", "verification_required", "restore_required"))
          sendEvent("onPlayPurchaseChanged", mapOf("state" to state))
      },
      onScan = { _ -> }
    )
    val connection = try {
      BillingClient.newBuilder(context)
        .setListener(callback)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()
    } catch (_: Exception) { promise.resolve(null); return }
    client = connection
    listener = callback
    active = promise
    activeScope = scope
    callback.bind(account, connection)
    val timer = Runnable { finish(connection, revision, null, false) }
    timeout = timer
    handler.postDelayed(timer, 15_000L)
    try {
      connection.startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(result: BillingResult) {
          handler.post {
            if (!current(connection, revision)) return@post
            if (result.responseCode != BillingClient.BillingResponseCode.OK) finish(connection, revision, null, false)
            else try { work(connection, revision) } catch (_: Exception) { finish(connection, revision, null, false) }
          }
        }
        override fun onBillingServiceDisconnected() {
          handler.post {
            if (current(connection, revision)) finish(connection, revision, null, false)
            else if (client === connection && generation == revision) {
              sendEvent("onPlayPurchaseChanged", mapOf("state" to "retry"))
              reset()
            }
          }
        }
      })
    } catch (_: Exception) { finish(connection, revision, null, false) }
  }
}
