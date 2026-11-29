package com.example.data.supabase

import android.content.Context
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.logging.HttpLoggingInterceptor
import okio.ByteString.Companion.decodeBase64
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

object GlobalLoadingState {
  private val activeRequests = AtomicInteger(0)
  private val _active = MutableStateFlow(false)
  val active: StateFlow<Boolean> = _active.asStateFlow()

  fun show() {
    activeRequests.incrementAndGet()
    _active.value = true
  }

  fun hide() {
    val remaining = activeRequests.decrementAndGet().coerceAtLeast(0)
    if (remaining == 0) _active.value = false
  }

  suspend fun <T> withLoading(block: suspend () -> T): T {
    show()
    return try {
      block()
    } finally {
      hide()
    }
  }

  suspend fun <T> withoutLoading(block: suspend () -> T): T {
    return block()
  }
}

/**
 * Singleton Supabase HTTP Client.
 * Handles authenticated communication with Supabase PostgREST, Auth, and Storage.
 */
object SupabaseClient {
  private const val TAG = "SupabaseClient"
  private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

  @Volatile internal var storageUrlOverride: String? = null
  @Volatile private var appContext: Context? = null

  fun initialize(context: Context) { appContext = context.applicationContext }
  val context: Context? get() = appContext
  fun preferences(name: String) = appContext?.getSharedPreferences(name, Context.MODE_PRIVATE)

  private val _session = MutableStateFlow<SupabaseSession?>(null)
  val session: StateFlow<SupabaseSession?> = _session.asStateFlow()
  private val refreshLock = Any()

  /**
   * Refresh a Supabase access token after a protected request returns 401.
   * Uses an independent HTTP client so the refresh request cannot recursively
   * invoke this authenticator. Supabase rotates refresh tokens, so persist both.
   */
  private fun refreshSessionForRequest(failedResponse: Response): Request? {
    val previousCount = generateSequence(failedResponse) { it.priorResponse }.count()
    val failedRequest = failedResponse.request
    if (previousCount >= 2) return null

    synchronized(refreshLock) {
      val current = _session.value ?: return null
      val failedBearer = failedRequest.header("Authorization")?.removePrefix("Bearer ")
      // Another concurrent request may already have refreshed the shared session.
      if (!current.accessToken.isNullOrBlank() && current.accessToken != failedBearer) {
        return failedRequest.newBuilder()
          .header("Authorization", "Bearer ${current.accessToken}")
          .build()
      }

      val refreshToken = current.refreshToken?.takeIf { it.isNotBlank() } ?: return null
      return try {
        val body = JSONObject().put("refresh_token", refreshToken)
          .toString().toRequestBody(JSON_MEDIA_TYPE)
        val refreshRequest = Request.Builder()
          .url("${SupabaseConfig.authUrl}/token?grant_type=refresh_token")
          .post(body)
          .header("apikey", SupabaseConfig.publishableKey)
          .header("Content-Type", "application/json")
          .build()
        val refreshClient = OkHttpClient.Builder()
          .connectTimeout(20, TimeUnit.SECONDS)
          .readTimeout(30, TimeUnit.SECONDS)
          .build()

        refreshClient.newCall(refreshRequest).execute().use { refreshResponse ->
          val responseBody = refreshResponse.body?.string().orEmpty()
          if (!refreshResponse.isSuccessful) {
            Log.w(TAG, "Supabase session refresh failed: HTTP ${refreshResponse.code}")
            return null
          }
          val json = JSONObject(responseBody)
          val accessToken = json.optString("access_token", "")
          val rotatedRefreshToken = json.optString("refresh_token", refreshToken)
          if (accessToken.isBlank()) return null

          val updatedSession = current.copy(
            accessToken = accessToken,
            refreshToken = rotatedRefreshToken,
            expiresIn = json.optLong("expires_in", current.expiresIn)
          )
          setSession(updatedSession)

          appContext?.getSharedPreferences("jtbazar_auth_prefs", Context.MODE_PRIVATE)
            ?.edit()
            ?.putString("access_token", accessToken)
            ?.putString("refresh_token", rotatedRefreshToken)
            ?.apply()

          Log.d(TAG, "Supabase session refreshed successfully")
          failedRequest.newBuilder()
            .header("Authorization", "Bearer $accessToken")
            .build()
        }
      } catch (error: Exception) {
        Log.e(TAG, "Supabase session refresh request failed", error)
        null
      }
    }
  }

  private val _currentUser = MutableStateFlow<SupabaseUser?>(null)
  val currentUser: StateFlow<SupabaseUser?> = _currentUser.asStateFlow()

  val isAuthenticated: Boolean
    get() = _session.value != null

  val currentUserId: String?
    get() = _session.value?.user?.id

  val okHttpClient: OkHttpClient by lazy {
    val logging = HttpLoggingInterceptor { message ->
      // Keep logging concise and avoid logging sensitive tokens
      if (
        !message.contains("authorization", ignoreCase = true) &&
        !message.contains("apikey", ignoreCase = true) &&
        !message.contains("/object/vendor-documents/", ignoreCase = true)
      ) {
        Log.d(TAG, message)
      }
    }.apply {
      level = HttpLoggingInterceptor.Level.BASIC
    }

    val dispatcher = Dispatcher().apply {
      maxRequests = 48
      maxRequestsPerHost = 16
    }

    OkHttpClient.Builder()
      .dispatcher(dispatcher)
      .connectionPool(ConnectionPool(8, 5, TimeUnit.MINUTES))
      .connectTimeout(20, TimeUnit.SECONDS)
      .readTimeout(30, TimeUnit.SECONDS)
      .writeTimeout(30, TimeUnit.SECONDS)
      .addInterceptor { chain ->
        val original = chain.request()
        val requestBuilder = original.newBuilder()

        // Always inject Supabase apikey header
        if (SupabaseConfig.publishableKey.isNotBlank()) {
          requestBuilder.header("apikey", SupabaseConfig.publishableKey)
        }

        // Attach Authorization header: user token if logged in, otherwise publishable key
        val currentToken = _session.value?.accessToken
        val authHeader = if (!currentToken.isNullOrBlank()) {
          "Bearer $currentToken"
        } else if (SupabaseConfig.publishableKey.isNotBlank()) {
          "Bearer ${SupabaseConfig.publishableKey}"
        } else {
          null
        }

        if (authHeader != null && original.header("Authorization") == null) {
          requestBuilder.header("Authorization", authHeader)
        }

        if (original.header("Content-Type") == null && original.body?.contentType() == null) {
          requestBuilder.header("Content-Type", "application/json")
        }

        if (original.header("Accept") == null) {
          requestBuilder.header("Accept", "application/json")
        }

        val request = requestBuilder.build()
        // Keep the app-wide progress state active during write/submit operations.
        // Background GET polling and read-only public RPCs must not block the UI.
        val path = request.url.encodedPath
        val isPublicReadRpc = path.contains("/rpc/get_public_") || path.contains("/rpc/list_public_")
        val shouldShowOperationLoader = request.method !in setOf("GET", "HEAD") && !isPublicReadRpc
        if (shouldShowOperationLoader) GlobalLoadingState.show()
        try {
          chain.proceed(request)
        } finally {
          if (shouldShowOperationLoader) GlobalLoadingState.hide()
        }
      }
      .authenticator { _, response ->
        val path = response.request.url.encodedPath
        // Never attempt to refresh an Auth endpoint's own failed request.
        if (path.contains("/auth/v1/token") || path.contains("/auth/v1/refresh")) {
          null
        } else {
          refreshSessionForRequest(response)
        }
      }
      .addInterceptor(logging)
      .build()
  }

  fun setSession(session: SupabaseSession?) {
    _session.value = session
    _currentUser.value = session?.user
  }

  fun clearSession() {
    _session.value = null
    _currentUser.value = null
  }

  fun updateCurrentUserProfile(fullName: String, phone: String) {
    val current = _currentUser.value ?: return
    val updatedUser = current.copy(fullName = fullName, phone = phone)
    _currentUser.value = updatedUser
    _session.value = _session.value?.copy(user = updatedUser)
  }

  /**
   * Health check to test connectivity to the configured Supabase endpoint.
   */
  suspend fun testConnection(): Result<Boolean> = withContext(Dispatchers.IO) {
    try {
      val request = Request.Builder()
        .url("${SupabaseConfig.restUrl}/")
        .get()
        .build()

      okHttpClient.newCall(request).execute().use { response ->
        if (response.isSuccessful || response.code == 404 || response.code == 401 || response.code == 200) {
          Result.success(true)
        } else {
          Result.failure(IOException("Supabase returned HTTP ${response.code}: ${response.message}"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "Connection check failed", e)
      Result.failure(e)
    }
  }

  /**
   * Raw GET request to PostgREST
   */
  suspend fun get(pathWithQuery: String): Result<String> = withContext(Dispatchers.IO) {
    try {
      val url = if (pathWithQuery.startsWith("http")) pathWithQuery else "${SupabaseConfig.restUrl}/$pathWithQuery"
      val request = Request.Builder()
        .url(url)
        .get()
        .build()

      okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(body)
        } else {
          Result.failure(IOException("PostgREST GET error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "GET $pathWithQuery failed", e)
      Result.failure(e)
    }
  }

  /**
   * Raw POST request to PostgREST
   */
  suspend fun post(path: String, jsonBody: String, preferReturn: Boolean = true, preferHeader: String? = null): Result<String> = withContext(Dispatchers.IO) {
    try {
      val url = if (path.startsWith("http")) path else "${SupabaseConfig.restUrl}/$path"
      val builder = Request.Builder()
        .url(url)
        .post(jsonBody.toRequestBody(JSON_MEDIA_TYPE))

      when {
        !preferHeader.isNullOrBlank() -> builder.header("Prefer", preferHeader)
        preferReturn -> builder.header("Prefer", "return=representation")
      }

      okHttpClient.newCall(builder.build()).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(body)
        } else {
          Result.failure(IOException("PostgREST POST error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "POST $path failed", e)
      Result.failure(e)
    }
  }

  /**
   * Raw PATCH request to PostgREST
   */
  suspend fun patch(pathWithQuery: String, jsonBody: String): Result<String> = withContext(Dispatchers.IO) {
    try {
      val url = if (pathWithQuery.startsWith("http")) pathWithQuery else "${SupabaseConfig.restUrl}/$pathWithQuery"
      val request = Request.Builder()
        .url(url)
        .patch(jsonBody.toRequestBody(JSON_MEDIA_TYPE))
        .header("Prefer", "return=representation")
        .build()

      okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(body)
        } else {
          Result.failure(IOException("PostgREST PATCH error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "PATCH $pathWithQuery failed", e)
      Result.failure(e)
    }
  }

  /**
   * Raw DELETE request to PostgREST returning deleted rows via Prefer: return=representation
   */
  suspend fun deleteReturning(pathWithQuery: String): Result<String> = withContext(Dispatchers.IO) {
    try {
      val url = if (pathWithQuery.startsWith("http")) pathWithQuery else "${SupabaseConfig.restUrl}/$pathWithQuery"
      val request = Request.Builder()
        .url(url)
        .header("Prefer", "return=representation")
        .delete()
        .build()

      okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(body)
        } else {
          Result.failure(IOException("PostgREST DELETE error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "DELETE returning $pathWithQuery failed", e)
      Result.failure(e)
    }
  }

  /**
   * Raw DELETE request to PostgREST
   */
  suspend fun delete(pathWithQuery: String): Result<Boolean> = withContext(Dispatchers.IO) {
    try {
      val url = if (pathWithQuery.startsWith("http")) pathWithQuery else "${SupabaseConfig.restUrl}/$pathWithQuery"
      val request = Request.Builder()
        .url(url)
        .delete()
        .build()

      okHttpClient.newCall(request).execute().use { response ->
        if (response.isSuccessful) {
          Result.success(true)
        } else {
          val body = response.body?.string() ?: ""
          Result.failure(IOException("PostgREST DELETE error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "DELETE $pathWithQuery failed", e)
      Result.failure(e)
    }
  }

  suspend fun uploadPublicFile(
    bucket: String,
    path: String,
    bytes: ByteArray,
    mimeType: String,
    upsert: Boolean = true,
    onProgress: ((Float) -> Unit)? = null
  ): Result<String> = withContext(Dispatchers.IO) {
    try {
      val cleanPath = path.trimStart('/')
      val encodedPath = cleanPath.split("/").joinToString("/") { java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
      val baseStorageUrl = (storageUrlOverride ?: SupabaseConfig.storageUrl).trimEnd('/')
      val url = "$baseStorageUrl/object/$bucket/$encodedPath"
      val mediaType = mimeType.toMediaType()
      val body: RequestBody = if (onProgress == null) {
        bytes.toRequestBody(mediaType)
      } else {
        object : RequestBody() {
          override fun contentType() = mediaType
          override fun contentLength() = bytes.size.toLong()
          override fun writeTo(sink: okio.BufferedSink) {
            val total = bytes.size.coerceAtLeast(1).toFloat()
            val chunkSize = 8192
            var offset = 0
            onProgress(0.05f)
            while (offset < bytes.size) {
              val len = minOf(chunkSize, bytes.size - offset)
              sink.write(bytes, offset, len)
              offset += len
              onProgress((offset / total).coerceIn(0.05f, 0.98f))
            }
          }
        }
      }
      val requestBuilder = Request.Builder().url(url).post(body)
      val accessToken = _session.value?.accessToken?.trim()
      if (!accessToken.isNullOrBlank()) {
        requestBuilder.header("Authorization", "Bearer $accessToken")
      }
      // Product image paths include a fresh UUID. Avoid Storage upsert because vendor
      // policies intentionally grant INSERT but not UPDATE/SELECT on product-images.
      if (upsert) requestBuilder.header("x-upsert", "true")
      val request = requestBuilder.build()
      okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (response.isSuccessful) {
          onProgress?.invoke(1f)
          Result.success("$baseStorageUrl/object/public/$bucket/$encodedPath")
        } else {
          Result.failure(IOException("Storage upload error ${response.code}: $responseBody"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "Storage upload failed for $bucket/$path", e)
      Result.failure(e)
    }
  }

  /**
   * Delete one or more public storage objects strictly inside the signed-in user's own folder.
   * Surfaces any deletion failure explicitly without swallowing errors.
   */
  suspend fun deletePublicFiles(bucket: String, paths: List<String>): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val cleanPaths = paths.map { it.trim().trimStart('/') }.filter { it.isNotBlank() }.distinct()
      if (cleanPaths.isEmpty()) return@withContext Result.success(Unit)

      val session = _session.value
      val accessToken = session?.accessToken?.trim()
      val userId = session?.user?.id?.trim()
      if (session == null || accessToken.isNullOrBlank() || userId.isNullOrBlank()) {
        return@withContext Result.failure(IllegalStateException("Authentication required to delete storage files."))
      }

      val baseStorageUrl = (storageUrlOverride ?: SupabaseConfig.storageUrl).trimEnd('/')
      val failures = mutableListOf<String>()

      for (cleanPath in cleanPaths) {
        val segments = cleanPath.split("/")
        if (segments.any { it.isBlank() || it == "." || it == ".." } || segments.firstOrNull() != userId) {
          return@withContext Result.failure(
            IllegalArgumentException("You can only delete storage images belonging to your own vendor account.")
          )
        }
        val encodedPath = segments.joinToString("/") {
          java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20")
        }
        val request = Request.Builder()
          .url("$baseStorageUrl/object/$bucket/$encodedPath")
          .header("Authorization", "Bearer $accessToken")
          .delete()
          .build()
        okHttpClient.newCall(request).execute().use { response ->
          val body = response.body?.string().orEmpty()
          if (!response.isSuccessful) {
            failures += "$cleanPath (HTTP ${response.code}${if (body.isNotBlank()) ": $body" else ""})"
          }
        }
      }

      if (failures.isNotEmpty()) {
        Result.failure(IOException("Failed to delete banner image(s) from storage: ${failures.joinToString("; ")}"))
      } else {
        Result.success(Unit)
      }
    } catch (e: Exception) {
      Log.e(TAG, "Public storage deletion failed for $bucket", e)
      Result.failure(e)
    }
  }
  internal fun extractJwtSubject(accessToken: String): String? {
    val parts = accessToken.trim().split(".")
    if (parts.size != 3) return null
    return try {
      val normalized = parts[1].replace('-', '+').replace('_', '/')
      val padded = normalized.padEnd((normalized.length + 3) / 4 * 4, '=')
      val decoded = padded.decodeBase64()?.utf8() ?: return null
      JSONObject(decoded).optString("sub", "").takeIf { it.isNotBlank() }
    } catch (_: Exception) {
      null
    }
  }

  suspend fun uploadPrivateFile(bucket: String, path: String, bytes: ByteArray, mimeType: String): Result<String> = withContext(Dispatchers.IO) {
    try {
      if (bytes.isEmpty()) {
        return@withContext Result.failure(IllegalArgumentException("Cannot upload an empty document."))
      }

      val session = _session.value
      val accessToken = session?.accessToken?.trim()
      val userId = session?.user?.id?.trim()
      if (session == null || accessToken.isNullOrBlank() || userId.isNullOrBlank()) {
        return@withContext Result.failure(IllegalStateException("Authentication required: please sign in before uploading documents."))
      }

      val jwtParts = accessToken.split(".")
      if (jwtParts.size == 3) {
        val jwtSub = extractJwtSubject(accessToken)
        if (jwtSub.isNullOrBlank() || jwtSub != userId) {
          return@withContext Result.failure(IllegalStateException("Authenticated user session mismatch. Please sign in again."))
        }
      }

      val cleanPath = path.trimStart('/')
      val pathSegments = cleanPath.split("/")
      if (cleanPath.isBlank() || pathSegments.any { it.isBlank() || it == "." || it == ".." }) {
        return@withContext Result.failure(IllegalArgumentException("Invalid storage object path."))
      }

      if (bucket == "vendor-documents") {
        if (pathSegments.size < 2 || pathSegments.first() != userId) {
          return@withContext Result.failure(IllegalArgumentException("Vendor documents must be uploaded under your own user folder."))
        }
        if (bytes.size > 10 * 1024 * 1024 || mimeType !in listOf("application/pdf", "image/jpeg", "image/png", "image/webp")) {
          return@withContext Result.failure(IllegalArgumentException("Unsupported private vendor document."))
        }
      }

      if (bucket == "driver-documents" || bucket == "delivery-proofs") {
        val firstFolder = cleanPath.substringBefore('/', missingDelimiterValue = "")
        if (firstFolder != userId) {
          return@withContext Result.failure(IllegalArgumentException("Driver documents must be uploaded under your own user folder."))
        }
      }

      val encodedPath = cleanPath.split("/").joinToString("/") { java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
      val baseStorageUrl = (storageUrlOverride ?: SupabaseConfig.storageUrl).trimEnd('/')
      val url = "$baseStorageUrl/object/$bucket/$encodedPath"
      val request = Request.Builder().url(url)
        .header("Authorization", "Bearer $accessToken")
        .post(bytes.toRequestBody(mimeType.toMediaType()))
        // Driver documents always upload to a unique timestamped path. Do not upsert:
        // upsert requires Storage SELECT + UPDATE permissions, which this private
        // bucket intentionally does not grant to driver applicants.
        .build()
      okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(cleanPath)
        } else if (bucket == "vendor-documents") {
          // Do not surface a Storage response body: it may contain private object details.
          Result.failure(IOException("Private vendor document upload failed (HTTP ${response.code})."))
        } else {
          Result.failure(IOException("Private storage upload error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      if (bucket == "vendor-documents") {
        // Never put the CNIC object path or server response into logs/crash messages.
        Log.w(TAG, "Private vendor document upload failed (${e.javaClass.simpleName}).")
        Result.failure(IOException("Private vendor document upload failed."))
      } else {
        Log.e(TAG, "Private storage upload failed for $bucket/$path", e)
        Result.failure(e)
      }
    }
  }

  /** Creates a short-lived signed URL for a private storage object. */
  suspend fun createSignedUrl(
    bucket: String,
    path: String,
    expiresInSeconds: Int = 600
  ): Result<String> = withContext(Dispatchers.IO) {
    try {
      val cleanPath = path.trim().trimStart('/')
      if (cleanPath.isBlank() || cleanPath.split("/").any { it.isBlank() || it == "." || it == ".." }) {
        return@withContext Result.failure(IllegalArgumentException("Invalid storage object path."))
      }
      val encodedPath = cleanPath.split("/").joinToString("/") {
        java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20")
      }
      val baseStorageUrl = (storageUrlOverride ?: SupabaseConfig.storageUrl).trimEnd('/')
      val body = JSONObject().put("expiresIn", expiresInSeconds.coerceIn(60, 3600)).toString()
      val request = Request.Builder()
        .url("$baseStorageUrl/object/sign/$bucket/$encodedPath")
        .post(body.toRequestBody(JSON_MEDIA_TYPE))
        .build()
      okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          return@withContext Result.failure(IOException("Signed URL error ${response.code}: $responseBody"))
        }
        val json = JSONObject(responseBody)
        val signedUrl = json.optString("signedURL").ifBlank { json.optString("signedUrl") }
        if (signedUrl.isBlank()) {
          Result.failure(IOException("Signed URL response was empty."))
        } else {
          Result.success(signedUrl)
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "Signed URL failed for $bucket/$path", e)
      Result.failure(e)
    }
  }

  /**
   * Delete a private storage object with the current authenticated user's JWT.
   * Used for best-effort cleanup when proof upload succeeds but its DB RPC fails.
   */
  suspend fun deletePrivateFile(bucket: String, path: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val session = _session.value
      val accessToken = session?.accessToken?.trim()
      val userId = session?.user?.id?.trim()
      if (session == null || accessToken.isNullOrBlank() || userId.isNullOrBlank()) {
        return@withContext Result.failure(IllegalStateException("Authentication required to delete private file."))
      }
      val cleanPath = path.trimStart('/')
      if (cleanPath.isBlank() || cleanPath.contains("..")) {
        return@withContext Result.failure(IllegalArgumentException("Invalid storage object path."))
      }
      val segments = cleanPath.split("/")
      if (segments.firstOrNull() != userId ||
        (bucket == "delivery-proofs" && segments.getOrNull(1) != "delivery_proofs")) {
        return@withContext Result.failure(IllegalArgumentException("You can only delete your own private driver proof."))
      }
      val encodedPath = segments.joinToString("/") {
        java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20")
      }
      val baseStorageUrl = (storageUrlOverride ?: SupabaseConfig.storageUrl).trimEnd('/')
      val request = Request.Builder()
        .url("$baseStorageUrl/object/$bucket/$encodedPath")
        .header("Authorization", "Bearer $accessToken")
        .delete()
        .build()
      okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) Result.success(Unit)
        else Result.failure(IOException("Private storage cleanup error ${response.code}: $body"))
      }
    } catch (e: Exception) {
      Log.w(TAG, "Private storage cleanup failed for $bucket/$path", e)
      Result.failure(e)
    }
  }

  /**
   * Execute RPC function in Supabase.
   * Protected customer/vendor/driver RPCs pass requireAuth = true so they fail fast
   * instead of silently sending the anonymous publishableKey as a Bearer token.
   */
  suspend fun rpc(
    functionName: String,
    paramsJson: String = "{}",
    requireAuth: Boolean = false
  ): Result<String> = withContext(Dispatchers.IO) {
    try {
      val currentSession = _session.value
      val accessToken = currentSession?.accessToken?.trim()
      val userId = currentSession?.user?.id?.trim()
      if (requireAuth && (currentSession == null || accessToken.isNullOrBlank() || userId.isNullOrBlank())) {
        return@withContext Result.failure(
          IllegalStateException("Authentication required: please sign in to continue.")
        )
      }

      val url = "${SupabaseConfig.restUrl}/rpc/$functionName"
      val builder = Request.Builder()
        .url(url)
        .post(paramsJson.toRequestBody(JSON_MEDIA_TYPE))
        .header("Prefer", "return=representation")
      if (requireAuth && !accessToken.isNullOrBlank()) {
        builder.header("Authorization", "Bearer $accessToken")
      }

      okHttpClient.newCall(builder.build()).execute().use { response ->
        val body = response.body?.string() ?: ""
        if (response.isSuccessful) {
          Result.success(body)
        } else {
          Result.failure(IOException("RPC $functionName error ${response.code}: $body"))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "RPC $functionName failed (${e.javaClass.simpleName})")
      Result.failure(e)
    }
  }
}
