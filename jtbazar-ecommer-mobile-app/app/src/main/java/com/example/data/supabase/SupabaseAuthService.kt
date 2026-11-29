package com.example.data.supabase

import android.content.Context
import android.net.Uri
import android.util.Base64
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import com.example.localization.AppLanguageManager
import com.example.notifications.FirebasePushManager
import com.example.util.PasswordPolicy
import com.example.util.RegistrationEmailPolicy
import java.util.UUID

/**
 * Service managing Supabase GoTrue authentication and user profile synchronization.
 */
object SupabaseAuthService {
  private const val TAG = "SupabaseAuthService"
  private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

  private const val PREFS_NAME = "jtbazar_auth_prefs"
  private const val KEY_ACCESS_TOKEN = "access_token"
  private const val KEY_REFRESH_TOKEN = "refresh_token"
  private const val KEY_USER_ID = "user_id"
  private const val KEY_USER_EMAIL = "user_email"
  private const val KEY_USER_NAME = "user_name"
  private const val KEY_USER_PHONE = "user_phone"
  private const val KEY_USER_PRIMARY_PROVIDER = "user_primary_provider"
  private const val KEY_USER_PROVIDERS = "user_providers"
  private const val KEY_GOOGLE_CODE_VERIFIER = "google_code_verifier"

  private val _googleOAuthStatus = MutableStateFlow<String?>(null)
  val googleOAuthStatus: StateFlow<String?> = _googleOAuthStatus.asStateFlow()

  private val _userProfile = MutableStateFlow<SupabaseProfile?>(null)
  val userProfile: StateFlow<SupabaseProfile?> = _userProfile.asStateFlow()

  data class AuthProviderInfo(
    val primaryProvider: String?,
    val providers: List<String>
  ) {
    val hasEmailProvider: Boolean
      get() = primaryProvider == "email" || providers.any { it == "email" }

    val hasGoogleProvider: Boolean
      get() = primaryProvider == "google" || providers.any { it == "google" }

    val isGoogleOnly: Boolean
      get() = hasGoogleProvider && !hasEmailProvider
  }

  /**
   * MFA gate state. Customers and vendors are never auto-enrolled; a challenge
   * is required only when they already have a verified TOTP factor.
   */
  data class MfaState(
    val required: Boolean,
    val factorId: String? = null,
    val currentLevel: String? = null
  )

  // In-memory-only recovery session state (never persisted to SharedPreferences or logs).
  @Volatile private var recoveryAccessToken: String? = null
  @Volatile private var recoveryUserEmail: String? = null
  private val _hasVerifiedRecoverySession = MutableStateFlow(false)
  val hasVerifiedRecoverySession: StateFlow<Boolean> = _hasVerifiedRecoverySession.asStateFlow()

  fun isValidEmailFormat(email: String): Boolean {
    return RegistrationEmailPolicy.isValidGeneralEmail(email)
  }

  fun extractAuthProviders(userObj: JSONObject?): AuthProviderInfo {
    if (userObj == null) return AuthProviderInfo(primaryProvider = null, providers = emptyList())
    val appMetadata = userObj.optJSONObject("app_metadata")
    val primary = appMetadata?.optString("provider", "")
      ?.trim()
      ?.lowercase()
      ?.takeIf { it.isNotBlank() && it != "null" }

    val providerSet = linkedSetOf<String>()
    val metaProviders = appMetadata?.optJSONArray("providers")
    if (metaProviders != null) {
      for (i in 0 until metaProviders.length()) {
        val value = metaProviders.optString(i, "").trim().lowercase()
        if (value.isNotBlank() && value != "null") providerSet.add(value)
      }
    }
    val identities = userObj.optJSONArray("identities")
    if (identities != null) {
      for (i in 0 until identities.length()) {
        val identityProvider = identities.optJSONObject(i)
          ?.optString("provider", "")
          ?.trim()
          ?.lowercase()
          .orEmpty()
        if (identityProvider.isNotBlank() && identityProvider != "null") {
          providerSet.add(identityProvider)
        }
      }
    }
    if (primary != null) providerSet.add(primary)
    return AuthProviderInfo(primaryProvider = primary, providers = providerSet.toList())
  }

  fun validateGoogleAccountProvider(userObj: JSONObject?): String? {
    val providerInfo = extractAuthProviders(userObj)
    return if (providerInfo.hasEmailProvider) {
      AppLanguageManager.tr(
        "This account uses email and password sign-in. Please sign in with your email, password, and verification code instead of Google.",
        "یہ اکاؤنٹ ای میل اور پاس ورڈ سے رجسٹرڈ ہے۔ براہ کرم گوگل کے بجائے ای میل، پاس ورڈ اور تصدیقی کوڈ کے ذریعے سائن ان کریں۔"
      )
    } else {
      null
    }
  }

  private fun fetchAuthenticatedAuthUser(accessToken: String): JSONObject? {
    return try {
      val req = Request.Builder()
        .url("${SupabaseConfig.authUrl}/user")
        .header("Authorization", "Bearer $accessToken")
        .get()
        .build()
      SupabaseClient.okHttpClient.newCall(req).execute().use { resp ->
        if (!resp.isSuccessful) return null
        val body = resp.body?.string().orEmpty()
        if (body.isBlank()) null else JSONObject(body)
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun revokeTokenBestEffort(accessToken: String?) {
    val cleanToken = accessToken?.trim().orEmpty()
    if (cleanToken.isBlank()) return
    try {
      val logoutReq = Request.Builder()
        .url("${SupabaseConfig.authUrl}/logout")
        .header("Authorization", "Bearer $cleanToken")
        .post("{}".toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(logoutReq).execute().close()
    } catch (_: Exception) {
    }
  }

  private fun upsertProfileWithToken(profile: SupabaseProfile, accessToken: String) {
    try {
      val name = profile.fullName.trim().ifBlank { "JTBazar Customer" }.take(120)
      val rawPhone = profile.phone.trim()
      val normalizedPhone = when {
        rawPhone.isBlank() -> null
        rawPhone.matches(Regex("^03[0-9]{9}$")) -> "+92" + rawPhone.substring(1)
        rawPhone.matches(Regex("^\\+923[0-9]{9}$")) -> rawPhone
        else -> null
      }
      val json = JSONObject().apply {
        put("full_name", name)
        if (normalizedPhone == null) put("phone", JSONObject.NULL) else put("phone", normalizedPhone)
        if (!profile.avatarUrl.isNullOrBlank()) put("avatar_url", profile.avatarUrl)
      }
      val request = Request.Builder()
        .url("${SupabaseConfig.restUrl}/profiles?id=eq.${profile.id}")
        .header("Authorization", "Bearer $accessToken")
        .header("Prefer", "return=minimal")
        .patch(json.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().close()
    } catch (e: Exception) {
      Log.w(TAG, "Profile sync during verification skipped: ${e.message}")
    }
  }

  fun clearRecoverySession() {
    recoveryAccessToken = null
    recoveryUserEmail = null
    _hasVerifiedRecoverySession.value = false
  }

  fun isRecoverySessionActiveFor(email: String? = null): Boolean {
    val token = recoveryAccessToken
    if (token.isNullOrBlank() || !_hasVerifiedRecoverySession.value) return false
    val expectedEmail = recoveryUserEmail?.trim()?.lowercase()
    val targetEmail = email?.trim()?.lowercase()
    return targetEmail.isNullOrBlank() || expectedEmail.isNullOrBlank() || expectedEmail == targetEmail
  }

  private fun sendSecurityNotification(session: SupabaseSession, event: String, platform: String) {
    try {
      val body = JSONObject()
        .put("event", event)
        .put("platform", platform)
        .put("event_id", UUID.randomUUID().toString())
        .toString().toRequestBody(JSON_MEDIA_TYPE)
      val request = Request.Builder()
        .url("${SupabaseConfig.projectUrl}/functions/v1/commerce-email")
        .header("apikey", SupabaseConfig.publishableKey)
        .header("Authorization", "Bearer ${session.accessToken}")
        .post(body)
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        if (!response.isSuccessful) Log.w(TAG, "Security email notification was not accepted (${response.code}).")
      }
    } catch (e: Exception) {
      Log.w(TAG, "Security email notification failed: ${e.message}")
    }
  }

  fun triggerPushRegistration(context: Context?) {
    val ctx = context?.applicationContext ?: SupabaseClient.context ?: return
    CoroutineScope(Dispatchers.IO).launch {
      try {
        FirebasePushManager.register(ctx)
      } catch (e: Exception) {
        Log.w(TAG, "Push registration trigger skipped: ${e.message}")
      }
    }
  }

  /**
   * Initialize and restore persisted session if available.
   */
  fun init(context: Context) {
    SupabaseClient.initialize(context)
    try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val accessToken = prefs.getString(KEY_ACCESS_TOKEN, null)
      val userId = prefs.getString(KEY_USER_ID, null)
      val userEmail = prefs.getString(KEY_USER_EMAIL, null)
      val userName = prefs.getString(KEY_USER_NAME, "JTBazar Customer")
      val userPhone = prefs.getString(KEY_USER_PHONE, "")
      val primaryProvider = prefs.getString(KEY_USER_PRIMARY_PROVIDER, null)
      val providers = prefs.getString(KEY_USER_PROVIDERS, "")
        ?.split(",")
        ?.map { it.trim().lowercase() }
        ?.filter { it.isNotBlank() }
        .orEmpty()

      if (!accessToken.isNullOrBlank() && !userId.isNullOrBlank()) {
        val user = SupabaseUser(
          id = userId,
          email = userEmail,
          phone = userPhone,
          fullName = userName,
          primaryProvider = primaryProvider,
          providers = providers
        )
        val session = SupabaseSession(
          accessToken = accessToken,
          refreshToken = prefs.getString(KEY_REFRESH_TOKEN, null),
          user = user
        )
        SupabaseClient.setSession(session)
        _userProfile.value = SupabaseProfile(
          id = userId,
          fullName = userName ?: "JTBazar Customer",
          phone = userPhone ?: "",
          email = userEmail ?: ""
        )
        Log.d(TAG, "Restored active session for user: $userId")
        triggerPushRegistration(context)
      }
    } catch (e: Exception) {
      Log.e(TAG, "Failed to restore persisted session", e)
    }
  }

  private fun persistSession(context: Context?, session: SupabaseSession?) {
    if (context == null) return
    try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val editor = prefs.edit()
      if (session != null) {
        editor.putString(KEY_ACCESS_TOKEN, session.accessToken)
        editor.putString(KEY_REFRESH_TOKEN, session.refreshToken)
        editor.putString(KEY_USER_ID, session.user.id)
        editor.putString(KEY_USER_EMAIL, session.user.email)
        editor.putString(KEY_USER_NAME, session.user.fullName)
        editor.putString(KEY_USER_PHONE, session.user.phone)
        editor.putString(KEY_USER_PRIMARY_PROVIDER, session.user.primaryProvider)
        editor.putString(KEY_USER_PROVIDERS, session.user.providers.joinToString(","))
      } else {
        editor.clear()
      }
      editor.apply()
    } catch (e: Exception) {
      Log.e(TAG, "Failed to persist session to preferences", e)
    }
  }

  /** Build a PKCE-protected Google OAuth URL that returns to the Android app. */
  fun createGoogleOAuthUrl(context: Context): Result<String> {
    return try {
      val verifierBytes = ByteArray(64).also { SecureRandom().nextBytes(it) }
      val verifier = Base64.encodeToString(
        verifierBytes,
        Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
      )
      val challengeBytes = MessageDigest.getInstance("SHA-256")
        .digest(verifier.toByteArray(Charsets.US_ASCII))
      val challenge = Base64.encodeToString(
        challengeBytes,
        Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
      )
      context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_GOOGLE_CODE_VERIFIER, verifier)
        .apply()

      _googleOAuthStatus.value = null
      val url = Uri.parse("${SupabaseConfig.authUrl}/authorize").buildUpon()
        .appendQueryParameter("provider", "google")
        .appendQueryParameter("redirect_to", "jtbazar://auth-callback")
        .appendQueryParameter("flow_type", "pkce")
        .appendQueryParameter("code_challenge", challenge)
        .appendQueryParameter("code_challenge_method", "s256")
        .build()
        .toString()
      Result.success(url)
    } catch (e: Exception) {
      Log.e(TAG, "Could not start Google OAuth", e)
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /** Exchange the one-time Supabase PKCE code and persist the authenticated app session. */
  suspend fun handleGoogleOAuthCallback(uri: Uri, context: Context): Result<SupabaseSession> =
    withContext(Dispatchers.IO) {
      try {
        val callbackError = uri.getQueryParameter("error_description")
          ?: uri.getQueryParameter("error")
        if (!callbackError.isNullOrBlank()) {
          val errJson = JSONObject()
            .put("error_code", uri.getQueryParameter("error").orEmpty())
            .put("error_description", callbackError)
            .toString()
          throw IOException(parseErrorMessage(errJson, callbackError))
        }
        val authCode = uri.getQueryParameter("code")
          ?: throw IOException("Google sign-in did not return an authorization code.")
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val verifier = prefs.getString(KEY_GOOGLE_CODE_VERIFIER, null)
          ?: throw IOException("Google sign-in expired. Please try again.")
        prefs.edit().remove(KEY_GOOGLE_CODE_VERIFIER).apply()

        val body = JSONObject()
          .put("auth_code", authCode)
          .put("code_verifier", verifier)
        val request = Request.Builder()
          .url("${SupabaseConfig.authUrl}/token?grant_type=pkce")
          .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
          .build()

        SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
          val responseBody = response.body?.string() ?: ""
          if (!response.isSuccessful) {
            throw IOException(parseErrorMessage(responseBody, "Google sign-in failed (${response.code})."))
          }
          val json = JSONObject(responseBody)
          val accessToken = json.optString("access_token", "")
          val refreshToken = json.optString("refresh_token", "")
          val userObj = json.optJSONObject("user")
            ?: throw IOException("Google sign-in response did not include a user.")
          if (accessToken.isBlank()) throw IOException("Google sign-in did not create a session.")

          // Inspect trusted Supabase account metadata/identities before activating any session.
          val inspectedUserObj = if (
            userObj.optJSONObject("app_metadata") == null &&
            userObj.optJSONArray("identities") == null
          ) {
            fetchAuthenticatedAuthUser(accessToken) ?: userObj
          } else {
            userObj
          }
          val providerInfo = extractAuthProviders(inspectedUserObj)
          val conflictError = validateGoogleAccountProvider(inspectedUserObj)
          if (conflictError != null) {
            revokeTokenBestEffort(accessToken)
            SupabaseClient.clearSession()
            _userProfile.value = null
            persistSession(context.applicationContext, null)
            _googleOAuthStatus.value = conflictError
            return@withContext Result.failure(IOException(conflictError))
          }

          val metadata = inspectedUserObj.optJSONObject("user_metadata")
          val fullName = metadata?.optString("full_name")?.takeIf { it.isNotBlank() }
            ?: metadata?.optString("name")?.takeIf { it.isNotBlank() }
            ?: "JTBazar Customer"
          val email = inspectedUserObj.optString("email", "")
          val user = SupabaseUser(
            id = inspectedUserObj.optString("id"),
            email = email,
            phone = metadata?.optString("phone", "") ?: "",
            fullName = fullName,
            primaryProvider = providerInfo.primaryProvider ?: "google",
            providers = providerInfo.providers.ifEmpty { listOf("google") }
          )
          val session = SupabaseSession(
            accessToken = accessToken,
            refreshToken = refreshToken,
            user = user
          )
          SupabaseClient.setSession(session)
          persistSession(context.applicationContext, session)

          val profile = fetchProfile(user.id).getOrNull() ?: SupabaseProfile(
            id = user.id,
            fullName = fullName,
            phone = user.phone ?: "",
            email = email
          )
          _userProfile.value = profile
          _googleOAuthStatus.value = "success"
          triggerPushRegistration(context)
          sendSecurityNotification(session, "security_login", "android")
          Result.success(session)
        }
      } catch (e: Exception) {
        Log.e(TAG, "Google OAuth callback failed (${e.javaClass.simpleName})")
        val friendlyError = authFailureMessage(e, "Google sign-in failed. Please try again.")
        _googleOAuthStatus.value = friendlyError
        Result.failure(IOException(friendlyError))
      }
    }

  fun clearGoogleOAuthStatus() {
    _googleOAuthStatus.value = null
  }

  /**
   * Checks whether a given or current user is a Google-only OAuth account without password login.
   */
  fun isGoogleOnlyAccount(user: SupabaseUser? = SupabaseClient.currentUser.value): Boolean {
    if (user == null) return false
    val providerSet = linkedSetOf<String>().apply {
      user.primaryProvider?.trim()?.lowercase()?.takeIf { it.isNotBlank() }?.let { add(it) }
      user.providers.map { it.trim().lowercase() }.filter { it.isNotBlank() }.forEach { add(it) }
    }
    val hasGoogle = providerSet.contains("google")
    val hasEmail = providerSet.contains("email")
    return hasGoogle && !hasEmail
  }

  /**
   * Register a new user with Supabase GoTrue Auth.
   * Enforces Gmail-only validation on Registration after trimming whitespace and
   * normalizing domain case, without persisting any active session until Login + OTP.
   */
  suspend fun signUp(
    email: String,
    password: String,
    fullName: String,
    phone: String,
    context: Context? = null
  ): Result<SupabaseSession> = withContext(Dispatchers.IO) {
    try {
      val emailValidation = RegistrationEmailPolicy.validateRegistrationEmail(email)
      if (!emailValidation.isValid) {
        return@withContext Result.failure(
          IllegalArgumentException(
            emailValidation.localizedError() ?: "Only @gmail.com email addresses are allowed for registration."
          )
        )
      }
      val normalizedEmail = emailValidation.normalizedEmail
      if (!PasswordPolicy.isStrong(password)) {
        return@withContext Result.failure(IllegalArgumentException(PasswordPolicy.message()))
      }

      val bodyJson = JSONObject().apply {
        put("email", normalizedEmail)
        put("password", password)
        val dataObj = JSONObject().apply {
          put("full_name", fullName.trim())
          put("phone", phone.trim())
        }
        put("data", dataObj)
      }

      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/signup")
        .post(bodyJson.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (!response.isSuccessful) {
          val errorMsg = parseErrorMessage(responseBody, "Registration failed (${response.code})")
          return@withContext Result.failure(IOException(errorMsg))
        }

        val json = JSONObject(responseBody)
        val sessionObj = json.optJSONObject("session")
        val userObj = json.optJSONObject("user") ?: json

        val userId = userObj.optString("id", "")
        val userEmail = userObj.optString("email", normalizedEmail)
        val userMetadata = userObj.optJSONObject("user_metadata")
        val metaName = userMetadata?.optString("full_name", fullName) ?: fullName
        val metaPhone = userMetadata?.optString("phone", phone) ?: phone
        val providerInfo = extractAuthProviders(userObj)

        val token = sessionObj?.optString("access_token", "") ?: ""
        val refreshToken = if (sessionObj != null && sessionObj.has("refresh_token")) sessionObj.optString("refresh_token") else null

        val user = SupabaseUser(
          id = userId,
          email = userEmail,
          phone = metaPhone,
          fullName = metaName,
          primaryProvider = providerInfo.primaryProvider,
          providers = providerInfo.providers
        )
        val session = SupabaseSession(
          accessToken = token,
          refreshToken = refreshToken,
          user = user
        )

        if (token.isNotBlank()) {
          // Even if Supabase returned a temporary token, do NOT activate or persist
          // a logged-in session before explicit Login + OTP completion.
          val profile = SupabaseProfile(
            id = userId,
            fullName = metaName,
            phone = metaPhone,
            email = userEmail
          )
          if (userId.isNotBlank()) {
            upsertProfileWithToken(profile, token)
          }
          revokeTokenBestEffort(token)
          SupabaseClient.clearSession()
          _userProfile.value = null
          persistSession(context, null)
        } else {
          // Account is pending email verification. Do not mark it as signed in,
          // persist an empty token, or create a customer profile before OTP.
          Log.d(TAG, "Signup created pending email verification.")
          val identities = userObj.optJSONArray("identities")
          if (identities != null && identities.length() == 0) {
            // Supabase obfuscates repeated signups; request a fresh code for an existing unverified account.
            val resendBody = JSONObject().put("type", "signup").put("email", normalizedEmail)
            val resendRequest = Request.Builder()
              .url("${SupabaseConfig.authUrl}/resend")
              .post(resendBody.toString().toRequestBody(JSON_MEDIA_TYPE))
              .build()
            SupabaseClient.okHttpClient.newCall(resendRequest).execute().use { resendResponse ->
              if (!resendResponse.isSuccessful) {
                val resendError = resendResponse.body?.string().orEmpty()
                val friendlyError = parseErrorMessage(resendError, "Email verification code resend failed")
                Log.w(TAG, "Signup resend failed (${resendResponse.code}): $friendlyError")
                throw IOException(friendlyError)
              }
            }
          }
        }

        Result.success(session)
      }
    } catch (e: Exception) {
      Log.e(TAG, "signUp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Verify the six-digit signup confirmation code, sync the newly verified profile,
   * then revoke and clear any temporary verification session so the user must sign in explicitly.
   */
  suspend fun verifySignupOtp(
    email: String,
    token: String,
    context: Context? = null
  ): Result<SupabaseSession> = withContext(Dispatchers.IO) {
    try {
      val normalizedEmail = RegistrationEmailPolicy.normalizeEmail(email)
      val body = JSONObject().apply {
        put("email", normalizedEmail)
        put("token", token.trim())
        put("type", "signup")
      }
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/verify")
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (!response.isSuccessful) {
          return@withContext Result.failure(IOException(parseErrorMessage(responseBody, "Email verification failed")))
        }
        val json = JSONObject(responseBody)
        val accessToken = json.optString("access_token", "")
        val refreshToken = json.optString("refresh_token", "")
        val userObj = json.optJSONObject("user") ?: throw IOException("Verification response did not include a user.")
        if (accessToken.isBlank()) throw IOException("Email verification did not complete.")
        val metadata = userObj.optJSONObject("user_metadata")
        val providerInfo = extractAuthProviders(userObj)
        val user = SupabaseUser(
          id = userObj.optString("id"),
          email = userObj.optString("email", normalizedEmail),
          phone = metadata?.optString("phone", "") ?: "",
          fullName = metadata?.optString("full_name", "JTBazar Customer") ?: "JTBazar Customer",
          primaryProvider = providerInfo.primaryProvider,
          providers = providerInfo.providers
        )
        val session = SupabaseSession(accessToken = accessToken, refreshToken = refreshToken, user = user)

        val profile = SupabaseProfile(
          id = user.id,
          fullName = user.fullName ?: "JTBazar Customer",
          phone = user.phone ?: "",
          email = user.email ?: ""
        )
        if (user.id.isNotBlank()) {
          upsertProfileWithToken(profile, accessToken)
        }

        // Website parity: email verification must NOT auto-authenticate the customer.
        // Revoke the temporary verification token and ensure local session state remains cleared.
        revokeTokenBestEffort(accessToken)
        SupabaseClient.clearSession()
        _userProfile.value = null
        persistSession(context, null)

        Result.success(session)
      }
    } catch (e: Exception) {
      Log.e(TAG, "verifySignupOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Resend the signup confirmation code, matching the website's resend behavior.
   */
  suspend fun resendSignupOtp(email: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val body = JSONObject().apply {
        put("type", "signup")
        put("email", RegistrationEmailPolicy.normalizeEmail(email))
      }
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/resend")
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (response.isSuccessful) Result.success(Unit)
        else Result.failure(IOException(parseErrorMessage(responseBody, "Could not resend verification code")))
      }
    } catch (e: Exception) {
      Log.e(TAG, "resendSignupOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Legacy password grant helper kept only for unit test regression coverage.
   * UI flows MUST use [initiateLoginWithPasswordAndOtp] + [verifyLoginOtp].
   */
  @Deprecated("Use initiateLoginWithPasswordAndOtp + verifyLoginOtp so no session is created before OTP.")
  suspend fun signIn(
    email: String,
    password: String,
    context: Context? = null
  ): Result<SupabaseSession> = withContext(Dispatchers.IO) {
    try {
      val bodyJson = JSONObject().apply {
        put("email", RegistrationEmailPolicy.normalizeEmail(email))
        put("password", password)
      }

      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/token?grant_type=password")
        .post(bodyJson.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (!response.isSuccessful) {
          val errorMsg = parseErrorMessage(responseBody, "Invalid email or password")
          return@withContext Result.failure(IOException(errorMsg))
        }

        val json = JSONObject(responseBody)
        val accessToken = json.getString("access_token")
        val refreshToken = if (json.has("refresh_token")) json.optString("refresh_token") else null
        val userObj = json.getJSONObject("user")

        val userId = userObj.getString("id")
        val userEmail = userObj.optString("email", email)
        val metadata = userObj.optJSONObject("user_metadata")
        val fullName = metadata?.optString("full_name", "JTBazar Customer") ?: "JTBazar Customer"
        val phone = metadata?.optString("phone", "") ?: ""
        val providerInfo = extractAuthProviders(userObj)

        val user = SupabaseUser(
          id = userId,
          email = userEmail,
          phone = phone,
          fullName = fullName,
          primaryProvider = providerInfo.primaryProvider,
          providers = providerInfo.providers
        )
        val session = SupabaseSession(
          accessToken = accessToken,
          refreshToken = refreshToken,
          user = user
        )

        SupabaseClient.setSession(session)
        persistSession(context, session)

        val profile = fetchProfile(userId).getOrNull() ?: SupabaseProfile(
          id = userId,
          fullName = fullName,
          phone = phone,
          email = userEmail
        )
        _userProfile.value = profile
        triggerPushRegistration(context)
        sendSecurityNotification(session, "security_login", "android")

        Result.success(session)
      }
    } catch (e: Exception) {
      Log.e(TAG, "signIn error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Step 1 of two-factor Login: validate credentials and trigger a 6-digit login OTP
   * via a session-free server challenge endpoint without ever calling `/auth/v1/token?grant_type=password`
   * or persisting an authenticated session before OTP verification succeeds.
   */
  suspend fun initiateLoginWithPasswordAndOtp(
    email: String,
    password: String,
    context: Context? = null
  ): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      // Ensure no pre-existing session remains active before challenge verification.
      SupabaseClient.clearSession()
      _userProfile.value = null
      persistSession(context, null)

      val normalizedEmail = RegistrationEmailPolicy.normalizeEmail(email)
      if (!isValidEmailFormat(normalizedEmail)) {
        return@withContext Result.failure(
          IllegalArgumentException(
            AppLanguageManager.tr("Please enter a valid email address.", "براہ کرم درست ای میل پتہ درج کریں۔")
          )
        )
      }
      if (password.isEmpty()) {
        return@withContext Result.failure(
          IllegalArgumentException(
            AppLanguageManager.tr("Please enter your password.", "براہ کرم اپنا پاس ورڈ درج کریں۔")
          )
        )
      }

      val body = JSONObject().apply {
        put("email", normalizedEmail)
        put("password", password)
        put("platform", "android")
      }
      val request = Request.Builder()
        .url("${SupabaseConfig.projectUrl}/functions/v1/auth-login-challenge")
        .header("apikey", SupabaseConfig.publishableKey)
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (response.isSuccessful) {
          val parsed = runCatching { JSONObject(responseBody) }.getOrNull()
          val otpSent = parsed?.optBoolean("otp_sent", false) ?: false
          if (!otpSent) {
            return@withContext Result.failure(
              IOException("Secure login challenge did not confirm OTP delivery.")
            )
          }
          return@withContext Result.success(Unit)
        }

        val lowerBody = responseBody.lowercase()
        if (response.code == 404 || lowerBody.contains("not_found") || lowerBody.contains("requested function was not found")) {
          return@withContext Result.failure(
            IOException(
              AppLanguageManager.tr(
                "Secure two-step login verification is temporarily unavailable. Please try again later or use Forgot Password.",
                "محفوظ دو مرحلوں والی لاگ ان تصدیق فی الحال دستیاب نہیں ہے۔ براہ کرم بعد میں کوشش کریں یا پاس ورڈ بھول گئے استعمال کریں۔"
              )
            )
          )
        }

        val fallback = if (response.code == 401 || response.code == 400) {
          AppLanguageManager.tr(
            "Email or password is incorrect. Please check and try again.",
            "ای میل یا پاس ورڈ غلط ہے۔ براہ کرم چیک کریں اور دوبارہ کوشش کریں۔"
          )
        } else {
          "Sign-in verification failed (${response.code})"
        }
        return@withContext Result.failure(IOException(parseErrorMessage(responseBody, fallback)))
      }
    } catch (e: Exception) {
      Log.e(TAG, "initiateLoginWithPasswordAndOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Send a passwordless email OTP for an existing account, matching the website.
   * create_user=false prevents accidentally creating accounts from the login screen.
   */
  suspend fun sendLoginOtp(email: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val body = JSONObject().put("email", RegistrationEmailPolicy.normalizeEmail(email)).put("create_user", false)
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/otp")
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (response.isSuccessful) Result.success(Unit)
        else Result.failure(IOException(parseErrorMessage(responseBody, "Could not send sign-in code")))
      }
    } catch (e: Exception) {
      Log.e(TAG, "sendLoginOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Step 2 of Login: Verify the 6-digit email OTP and only then establish/persist the session.
   */
  suspend fun verifyLoginOtp(email: String, token: String, context: Context? = null): Result<SupabaseSession> = withContext(Dispatchers.IO) {
    try {
      val normalizedEmail = RegistrationEmailPolicy.normalizeEmail(email)
      val trimmedToken = token.trim()
      val body = JSONObject().put("email", normalizedEmail).put("token", trimmedToken).put("type", "email")
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/verify")
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (!response.isSuccessful) {
          SupabaseClient.clearSession()
          _userProfile.value = null
          persistSession(context, null)
          return@withContext Result.failure(IOException(parseErrorMessage(responseBody, "Sign-in code verification failed")))
        }
        val json = JSONObject(responseBody)
        val accessToken = json.optString("access_token", "")
        val refreshToken = json.optString("refresh_token", "")
        val userObj = json.optJSONObject("user") ?: throw IOException("Verification response did not include a user.")
        if (accessToken.isBlank()) throw IOException("Verification did not create a session.")
        val metadata = userObj.optJSONObject("user_metadata")
        val providerInfo = extractAuthProviders(userObj)
        val user = SupabaseUser(
          id = userObj.optString("id"),
          email = userObj.optString("email", normalizedEmail),
          phone = metadata?.optString("phone", "") ?: "",
          fullName = metadata?.optString("full_name", "JTBazar Customer") ?: "JTBazar Customer",
          primaryProvider = providerInfo.primaryProvider,
          providers = providerInfo.providers
        )
        val session = SupabaseSession(accessToken = accessToken, refreshToken = refreshToken, user = user)
        SupabaseClient.setSession(session)
        persistSession(context, session)
        val profile = fetchProfile(user.id).getOrNull() ?: SupabaseProfile(
          id = user.id,
          fullName = user.fullName ?: "JTBazar Customer",
          phone = user.phone ?: "",
          email = user.email ?: ""
        )
        _userProfile.value = profile
        triggerPushRegistration(context)
        sendSecurityNotification(session, "security_login", "android")
        Result.success(session)
      }
    } catch (e: Exception) {
      SupabaseClient.clearSession()
      _userProfile.value = null
      persistSession(context, null)
      Log.e(TAG, "verifyLoginOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Checks the current session's assurance level and verified TOTP factors.
   * Matches the web MFA gate: aal2 passes through, a verified factor requires a
   * challenge, and accounts without a verified factor continue normally.
   */
  suspend fun checkMfaRequirement(): Result<MfaState> = withContext(Dispatchers.IO) {
    try {
      val accessToken = SupabaseClient.session.value?.accessToken?.takeIf { it.isNotBlank() }
        ?: throw IOException("Please sign in before continuing.")
      val currentLevel = jwtStringClaim(accessToken, "aal")
      if (currentLevel.equals("aal2", ignoreCase = true)) {
        return@withContext Result.success(MfaState(required = false, currentLevel = currentLevel))
      }

      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/mfa/factors")
        .header("Authorization", "Bearer $accessToken")
        .get()
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val body = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          throw IOException(parseErrorMessage(body, "Security verification could not be initialized."))
        }
        val factors = JSONArray(body)
        val verifiedFactorId = (0 until factors.length())
          .map { factors.optJSONObject(it) }
          .firstOrNull { factor ->
            factor != null &&
              factor.optString("factor_type", "").equals("totp", ignoreCase = true) &&
              factor.optString("status", "").equals("verified", ignoreCase = true)
          }
          ?.optString("id")
          ?.takeIf { it.isNotBlank() }

        Result.success(
          if (verifiedFactorId.isNullOrBlank()) {
            MfaState(required = false, currentLevel = currentLevel)
          } else {
            MfaState(required = true, factorId = verifiedFactorId, currentLevel = currentLevel)
          }
        )
      }
    } catch (e: Exception) {
      Log.e(TAG, "checkMfaRequirement error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Security verification could not be initialized.")))
    }
  }

  /** Starts a TOTP challenge and returns its challenge id. */
  suspend fun createMfaChallenge(factorId: String): Result<String> = withContext(Dispatchers.IO) {
    try {
      val cleanFactorId = factorId.trim().takeIf { it.isNotBlank() }
        ?: throw IOException("Authenticator factor is unavailable. Please sign in again.")
      val accessToken = SupabaseClient.session.value?.accessToken?.takeIf { it.isNotBlank() }
        ?: throw IOException("Please sign in before continuing.")
      val body = JSONObject().put("message", "Confirm it's you").toString()
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/mfa/factors/$cleanFactorId/challenge")
        .header("Authorization", "Bearer $accessToken")
        .post(body.toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          throw IOException(parseErrorMessage(responseBody, "Authenticator challenge failed."))
        }
        val challengeId = JSONObject(responseBody).optString("id").takeIf { it.isNotBlank() }
          ?: throw IOException("Authenticator challenge did not return an id.")
        Result.success(challengeId)
      }
    } catch (e: Exception) {
      Log.e(TAG, "createMfaChallenge error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Authenticator challenge failed.")))
    }
  }

  /** Verifies a TOTP code and promotes the session to aal2. */
  suspend fun verifyMfa(factorId: String, challengeId: String, code: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val cleanFactorId = factorId.trim().takeIf { it.isNotBlank() }
        ?: throw IOException("Authenticator factor is unavailable. Please sign in again.")
      val cleanChallengeId = challengeId.trim().takeIf { it.isNotBlank() }
        ?: throw IOException("Authenticator challenge expired. Please try again.")
      val cleanCode = code.trim().takeIf { it.length == 6 && it.all(Char::isDigit) }
        ?: throw IOException("Enter the 6-digit code from your authenticator app.")
      val body = JSONObject()
        .put("challenge_id", cleanChallengeId)
        .put("code", cleanCode)
        .toString()
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/mfa/factors/$cleanFactorId/verify")
        .post(body.toRequestBody(JSON_MEDIA_TYPE))
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          throw IOException(parseErrorMessage(responseBody, "The authenticator code was not accepted."))
        }
        val session = authSessionFromJson(JSONObject(responseBody))
        persistSession(SupabaseClient.context, session)
        SupabaseClient.setSession(session)
        Result.success(Unit)
      }
    } catch (e: Exception) {
      Log.e(TAG, "verifyMfa error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "The authenticator code was not accepted.")))
    }
  }

  /**
   * Sign out current customer
   */
  suspend fun signOut(context: Context? = null): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/logout")
        .post("{}".toRequestBody(JSON_MEDIA_TYPE))
        .build()

      // Remove this device's push token before clearing the authenticated session.
      val ctx = context?.applicationContext ?: SupabaseClient.context
      if (ctx != null) FirebasePushManager.unregister(ctx, SupabaseClient.session.value?.accessToken)

      // We attempt the backend call, but always clear local session
      try {
        SupabaseClient.okHttpClient.newCall(request).execute().close()
      } catch (_: Exception) {}

      SupabaseClient.clearSession()
      _userProfile.value = null
      persistSession(context, null)

      Result.success(Unit)
    } catch (e: Exception) {
      Log.e(TAG, "signOut error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Securely change the currently signed-in account's password:
   * 1. Requires an active authenticated session (preserves existing session; never calls signIn/token?grant_type=password).
   * 2. Rejects Google-only accounts that have no local password.
   * 3. Verifies current password server-side via session-free `verify_current_password` RPC (fails closed if missing).
   * 4. Updates password for the authenticated self user via `PUT /auth/v1/user`.
   */
  suspend fun changeAccountPassword(
    currentPassword: String,
    newPassword: String
  ): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val activeSession = SupabaseClient.session.value
      val accessToken = activeSession?.accessToken?.trim().orEmpty()
      val userId = activeSession?.user?.id?.trim().orEmpty()
      if (activeSession == null || accessToken.isBlank() || userId.isBlank()) {
        return@withContext Result.failure(
          IllegalStateException(
            AppLanguageManager.tr(
              "Your session has expired. Please sign in again.",
              "آپ کا سیشن ختم ہو چکا ہے۔ براہ کرم دوبارہ سائن ان کریں۔"
            )
          )
        )
      }

      if (currentPassword.isBlank()) {
        return@withContext Result.failure(
          IllegalArgumentException(
            AppLanguageManager.tr("Please enter your current password.", "براہ کرم اپنا موجودہ پاس ورڈ درج کریں۔")
          )
        )
      }
      if (!PasswordPolicy.isStrong(newPassword)) {
        return@withContext Result.failure(IllegalArgumentException(PasswordPolicy.message()))
      }
      if (newPassword == currentPassword) {
        return@withContext Result.failure(
          IllegalArgumentException(
            AppLanguageManager.tr(
              "New password must be different from your current password.",
              "نیا پاس ورڈ آپ کے موجودہ پاس ورڈ سے مختلف ہونا چاہیے۔"
            )
          )
        )
      }

      // Check provider metadata cleanly (refreshing via /user if session pre-dates provider persistence)
      val providerInfo = if (activeSession.user.providers.isNotEmpty() || !activeSession.user.primaryProvider.isNullOrBlank()) {
        AuthProviderInfo(activeSession.user.primaryProvider, activeSession.user.providers)
      } else {
        fetchAuthenticatedAuthUser(accessToken)?.let { extractAuthProviders(it) }
      }
      if (providerInfo?.isGoogleOnly == true) {
        return@withContext Result.failure(
          IllegalStateException(
            AppLanguageManager.tr(
              "This account uses Google sign-in and does not have a local password. Manage your password in your Google Account.",
              "یہ اکاؤنٹ گوگل سائن ان استعمال کرتا ہے اور اس کا مقامی پاس ورڈ نہیں ہے۔ اپنا پاس ورڈ گوگل اکاؤنٹ میں منظم کریں۔"
            )
          )
        )
      }

      // Verify current password through an authenticated Edge Function.
      // The function validates this caller's JWT, performs a short-lived server-side
      // password check, and revokes only that temporary verification session.
      val verifyBody = JSONObject().put("current_password", currentPassword)
        .toString().toRequestBody(JSON_MEDIA_TYPE)
      val verifyRequest = Request.Builder()
        .url("${SupabaseConfig.projectUrl}/functions/v1/verify-current-password")
        .header("apikey", SupabaseConfig.publishableKey)
        .header("Authorization", "Bearer $accessToken")
        .post(verifyBody)
        .build()
      val verifyPayload = SupabaseClient.okHttpClient.newCall(verifyRequest).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          val lowerErr = responseBody.lowercase()
          if (response.code == 401 || response.code == 403 || lowerErr.contains("invalid jwt")) {
            SupabaseClient.clearSession()
            _userProfile.value = null
            persistSession(SupabaseClient.context, null)
            return@withContext Result.failure(
              IllegalStateException(
                AppLanguageManager.tr(
                  "Your session has expired. Please sign in again.",
                  "آپ کا سیشن ختم ہو چکا ہے۔ براہ کرم دوبارہ سائن ان کریں۔"
                )
              )
            )
          }
          if (response.code == 404 || lowerErr.contains("requested function was not found")) {
            return@withContext Result.failure(
              IOException(
                AppLanguageManager.tr(
                  "Current password verification service is temporarily unavailable. Please try again later or reset your password via email.",
                  "موجودہ پاس ورڈ کی تصدیقی سروس فی الحال دستیاب نہیں ہے۔ براہ کرم بعد میں کوشش کریں یا ای میل کے ذریعے پاس ورڈ ری سیٹ کریں۔"
                )
              )
            )
          }
          return@withContext Result.failure(
            IOException(
              parseErrorMessage(
                responseBody,
                AppLanguageManager.tr("Could not verify your current password.", "آپ کے موجودہ پاس ورڈ کی تصدیق نہیں ہو سکی۔")
              )
            )
          )
        }
        runCatching { JSONObject(responseBody) }.getOrNull()
          ?: return@withContext Result.failure(IOException("Password verification returned an invalid response."))
      }
      if (!verifyPayload.optBoolean("valid", false)) {
        return@withContext Result.failure(
          IOException(
            AppLanguageManager.tr(
              "Current password is incorrect. Please check and try again.",
              "موجودہ پاس ورڈ غلط ہے۔ براہ کرم چیک کریں اور دوبارہ کوشش کریں۔"
            )
          )
        )
      }

      val currentActiveToken = SupabaseClient.session.value?.accessToken?.takeIf { it.isNotBlank() } ?: accessToken
      val updateBody = JSONObject().put("password", newPassword).toString().toRequestBody(JSON_MEDIA_TYPE)
      val updateRequest = Request.Builder()
        .url("${SupabaseConfig.authUrl}/user")
        .header("Authorization", "Bearer $currentActiveToken")
        .put(updateBody)
        .build()
      SupabaseClient.okHttpClient.newCall(updateRequest).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (response.isSuccessful) {
          SupabaseClient.session.value?.let { sendSecurityNotification(it, "security_password_changed", "android") }
          Result.success(Unit)
        } else if (response.code == 401 || response.code == 403) {
          SupabaseClient.clearSession()
          _userProfile.value = null
          persistSession(SupabaseClient.context, null)
          Result.failure(
            IllegalStateException(
              AppLanguageManager.tr(
                "Your session has expired. Please sign in again.",
                "آپ کا سیشن ختم ہو چکا ہے۔ براہ کرم دوبارہ سائن ان کریں۔"
              )
            )
          )
        } else {
          Result.failure(IOException(parseErrorMessage(responseBody, "Password update failed")))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "changeAccountPassword error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /** Update the password for the currently authenticated Supabase user. */
  @Deprecated("Use changeAccountPassword(currentPassword, newPassword) for authenticated password changes.")
  suspend fun updatePassword(newPassword: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      require(PasswordPolicy.isStrong(newPassword)) { PasswordPolicy.message() }
      val body = JSONObject().put("password", newPassword).toString().toRequestBody(JSON_MEDIA_TYPE)
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/user")
        .put(body)
        .build()
      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (response.isSuccessful) {
          SupabaseClient.session.value?.let { sendSecurityNotification(it, "security_password_changed", "android") }
          Result.success(Unit)
        } else Result.failure(IOException(parseErrorMessage(responseBody, "Password update failed")))
      }
    } catch (e: Exception) {
      Log.e(TAG, "updatePassword error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Request a 6-digit password recovery OTP via Supabase Auth.
   */
  suspend fun sendPasswordRecoveryOtp(email: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val trimmedEmail = RegistrationEmailPolicy.normalizeEmail(email)
      if (!isValidEmailFormat(trimmedEmail)) {
        return@withContext Result.failure(IllegalArgumentException("Please enter a valid email address."))
      }

      clearRecoverySession()

      val bodyJson = JSONObject().apply {
        put("email", trimmedEmail)
      }

      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/recover")
        .post(bodyJson.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        if (response.isSuccessful) {
          Result.success(Unit)
        } else {
          val body = response.body?.string() ?: ""
          Result.failure(IOException(parseErrorMessage(body, "Could not send password recovery code")))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "sendPasswordRecoveryOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Request password reset email (delegates to the recovery OTP flow).
   */
  suspend fun resetPassword(email: String): Result<Unit> = sendPasswordRecoveryOtp(email)

  /**
   * Verify the 6-digit password recovery OTP via Supabase Auth (`type = "recovery"`).
   * Establishes an in-memory-only recovery session without persisting credentials.
   */
  suspend fun verifyRecoveryOtp(email: String, token: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val trimmedEmail = RegistrationEmailPolicy.normalizeEmail(email)
      val trimmedToken = token.trim()
      if (!isValidEmailFormat(trimmedEmail)) {
        return@withContext Result.failure(IllegalArgumentException("Please enter a valid email address."))
      }
      if (trimmedToken.length != 6 || !trimmedToken.all { it.isDigit() }) {
        return@withContext Result.failure(IllegalArgumentException("Please enter the complete 6-digit verification code."))
      }

      clearRecoverySession()

      val body = JSONObject().apply {
        put("email", trimmedEmail)
        put("token", trimmedToken)
        put("type", "recovery")
      }
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/verify")
        .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string() ?: ""
        if (!response.isSuccessful) {
          clearRecoverySession()
          return@withContext Result.failure(IOException(parseErrorMessage(responseBody, "Invalid or expired recovery code.")))
        }

        val json = JSONObject(responseBody)
        val accessToken = json.optString("access_token", "")
        val userObj = json.optJSONObject("user")
        if (accessToken.isBlank()) {
          clearRecoverySession()
          return@withContext Result.failure(IOException("Recovery verification did not create an active session. Please try again."))
        }

        val verifiedEmail = userObj?.optString("email", trimmedEmail)?.takeIf { it.isNotBlank() } ?: trimmedEmail
        recoveryAccessToken = accessToken
        recoveryUserEmail = verifiedEmail
        _hasVerifiedRecoverySession.value = true
        Result.success(Unit)
      }
    } catch (e: Exception) {
      clearRecoverySession()
      Log.e(TAG, "verifyRecoveryOtp error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Complete password reset using the verified in-memory recovery session.
   * Updates the password via Supabase Auth (`PUT /auth/v1/user`) and clears recovery state.
   */
  suspend fun updateRecoveredPassword(newPassword: String): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val token = recoveryAccessToken
      val email = recoveryUserEmail
      if (!_hasVerifiedRecoverySession.value || token.isNullOrBlank()) {
        return@withContext Result.failure(
          IllegalStateException("Please verify your 6-digit recovery code before setting a new password.")
        )
      }
      if (!PasswordPolicy.isStrong(newPassword)) {
        return@withContext Result.failure(IllegalArgumentException(PasswordPolicy.message()))
      }

      val body = JSONObject().put("password", newPassword).toString().toRequestBody(JSON_MEDIA_TYPE)
      val request = Request.Builder()
        .url("${SupabaseConfig.authUrl}/user")
        .header("Authorization", "Bearer $token")
        .put(body)
        .build()

      SupabaseClient.okHttpClient.newCall(request).execute().use { response ->
        val responseBody = response.body?.string().orEmpty()
        if (response.isSuccessful) {
          val tempUser = SupabaseUser(id = "", email = email)
          val tempSession = SupabaseSession(accessToken = token, refreshToken = null, user = tempUser)
          sendSecurityNotification(tempSession, "security_password_changed", "android")

          // Best-effort cleanup of the temporary recovery session on Supabase Auth.
          revokeTokenBestEffort(token)

          clearRecoverySession()
          Result.success(Unit)
        } else {
          if (response.code == 401 || response.code == 403) {
            clearRecoverySession()
          }
          Result.failure(IOException(parseErrorMessage(responseBody, "Password update failed")))
        }
      }
    } catch (e: Exception) {
      Log.e(TAG, "updateRecoveredPassword error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  /**
   * Fetch customer profile from profiles table
   */
  suspend fun fetchProfile(userId: String): Result<SupabaseProfile> = withContext(Dispatchers.IO) {
    val res = SupabaseClient.get("profiles?id=eq.$userId&select=id,full_name,phone,avatar_url")
    res.mapCatching { jsonStr ->
      val arr = JSONArray(jsonStr)
      if (arr.length() == 0) throw IOException("Profile not found")
      val obj = arr.getJSONObject(0)
      fun value(key: String, fallback: String = ""): String {
        val raw = obj.opt(key)
        return if (raw == null || raw == JSONObject.NULL) fallback else raw.toString().takeUnless { it.equals("null", true) } ?: fallback
      }
      val current = SupabaseClient.currentUser.value
      val profile = SupabaseProfile(
        id = value("id", userId),
        fullName = value("full_name").ifBlank { value("name").ifBlank { current?.fullName?.takeIf { it.isNotBlank() } ?: "JTBazar Customer" } },
        phone = value("phone", current?.phone ?: ""),
        email = value("email", current?.email ?: ""),
        avatarUrl = value("avatar_url").ifBlank { null },
        city = value("city")
      )
      _userProfile.value = profile
      profile
    }
  }

  /**
   * Upsert the signed-in customer's own profile. This also repairs legacy accounts
   * whose auth user exists but whose profiles row was never created.
   */
  suspend fun upsertProfile(profile: SupabaseProfile): Result<Unit> = withContext(Dispatchers.IO) {
    try {
      val user = SupabaseClient.currentUser.value
        ?: throw IOException("Please sign in again before updating your profile.")
      require(profile.id == user.id) { "You can only update your own profile." }
      val name = profile.fullName.trim()
      require(name.isNotBlank() && name.length <= 120) { "Enter a name of up to 120 characters." }
      val rawPhone = profile.phone.trim()
      val normalizedPhone = when {
        rawPhone.isBlank() -> null
        rawPhone.matches(Regex("^03[0-9]{9}$")) -> "+92" + rawPhone.substring(1)
        rawPhone.matches(Regex("^\\+923[0-9]{9}$")) -> rawPhone
        else -> throw IllegalArgumentException("Enter exactly 03001234567 or +923001234567.")
      }
      val json = JSONObject().apply {
        put("full_name", name)
        if (normalizedPhone == null) put("phone", JSONObject.NULL) else put("phone", normalizedPhone)
        if (!profile.avatarUrl.isNullOrBlank()) put("avatar_url", profile.avatarUrl)
      }
      // Update only the authenticated customer's existing row. Avoid an upsert
      // that can be rejected by projects whose RLS policy intentionally forbids INSERT.
      val result = SupabaseClient.patch(
        "profiles?id=eq.${user.id}",
        json.toString()
      )
      result.fold(
        onSuccess = { responseBody ->
          val rows = JSONArray(responseBody)
          if (rows.length() == 0) {
            Result.failure(IOException("The profile was not saved. Please retry."))
          } else {
            val row = rows.getJSONObject(0)
            val avatar = row.optString("avatar_url").takeUnless { it.isBlank() || it == "null" }
            val saved = profile.copy(
              fullName = name,
              phone = normalizedPhone ?: "",
              avatarUrl = avatar ?: profile.avatarUrl
            )
            _userProfile.value = saved
            SupabaseClient.updateCurrentUserProfile(name, normalizedPhone ?: "")
            Result.success(Unit)
          }
        },
        onFailure = { error -> Result.failure(error) }
      )
    } catch (e: Exception) {
      Log.e(TAG, "upsertProfile error (${e.javaClass.simpleName})")
      Result.failure(IOException(authFailureMessage(e, "Something went wrong. Please try again.")))
    }
  }

  private fun jwtStringClaim(token: String, key: String): String? {
    return try {
      val parts = token.split('.')
      if (parts.size < 2) return null
      val payload = Base64.decode(parts[1], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
      JSONObject(String(payload, Charsets.UTF_8)).optString(key).takeIf { it.isNotBlank() }
    } catch (_: Exception) {
      null
    }
  }

  private fun authSessionFromJson(json: JSONObject): SupabaseSession {
    val accessToken = json.optString("access_token", "").takeIf { it.isNotBlank() }
      ?: throw IOException("Security verification response did not include an access token.")
    val userObj = json.optJSONObject("user") ?: throw IOException("Security verification response did not include a user.")
    val metadata = userObj.optJSONObject("user_metadata")
    val providerInfo = extractAuthProviders(userObj)
    val user = SupabaseUser(
      id = userObj.optString("id"),
      email = userObj.optString("email", ""),
      phone = metadata?.optString("phone", "") ?: "",
      fullName = metadata?.optString("full_name", "JTBazar Customer") ?: "JTBazar Customer",
      primaryProvider = providerInfo.primaryProvider,
      providers = providerInfo.providers
    )
    return SupabaseSession(
      accessToken = accessToken,
      refreshToken = json.optString("refresh_token", "").takeIf { it.isNotBlank() },
      expiresIn = json.optLong("expires_in", 3600),
      user = user
    )
  }

  private fun parseErrorMessage(jsonStr: String, fallback: String): String {
    val json = try { JSONObject(jsonStr) } catch (_: Exception) { JSONObject() }
    val rawCode = json.optString("error_code").ifBlank { json.optString("code") }.lowercase()
    val rawMessage = json.optString("error_description")
      .ifBlank { json.optString("msg") }
      .ifBlank { json.optString("message") }
      .ifBlank { json.optString("error") }
      .ifBlank { fallback }
    val message = rawMessage.lowercase()
    return when {
      rawCode.contains("provider_conflict") || rawCode.contains("email_account_only") ->
        AppLanguageManager.tr(
          "This account uses email and password sign-in. Please sign in with your email, password, and verification code instead of Google.",
          "یہ اکاؤنٹ ای میل اور پاس ورڈ سے رجسٹرڈ ہے۔ براہ کرم گوگل کے بجائے ای میل، پاس ورڈ اور تصدیقی کوڈ کے ذریعے سائن ان کریں۔"
        )
      rawCode.contains("google_account_only") ->
        AppLanguageManager.tr(
          "This account uses Google sign-in. Please continue with Google instead.",
          "یہ اکاؤنٹ گوگل سائن ان استعمال کرتا ہے۔ براہ کرم گوگل کے ساتھ جاری رکھیں۔"
        )
      rawCode.contains("gmail_only") || (message.contains("gmail") && message.contains("only")) ->
        AppLanguageManager.tr(
          "Only @gmail.com email addresses are allowed for registration.",
          "رجسٹریشن کے لیے صرف @gmail.com ای میل پتے استعمال کیے جا سکتے ہیں۔"
        )
      rawCode.contains("invalid_credentials") || message.contains("invalid login credentials") ->
        AppLanguageManager.tr(
          "Email or password is incorrect. Please check and try again.",
          "ای میل یا پاس ورڈ غلط ہے۔ براہ کرم چیک کریں اور دوبارہ کوشش کریں۔"
        )
      rawCode.contains("email_not_confirmed") || message.contains("email not confirmed") ->
        AppLanguageManager.tr(
          "Please verify your email with the 6-digit code before signing in.",
          "سائن ان کرنے سے پہلے براہ کرم 6 ہندسوں کے کوڈ سے اپنی ای میل کی تصدیق کریں۔"
        )
      rawCode.contains("user_already_exists") || message.contains("user already registered") || message.contains("already been registered") ->
        AppLanguageManager.tr(
          "An account with this email already exists. Please sign in or request a new verification code.",
          "اس ای میل پر پہلے سے ایک اکاؤنٹ موجود ہے۔ براہ کرم سائن ان کریں یا نیا تصدیقی کوڈ حاصل کریں۔"
        )
      rawCode.contains("weak_password") || message.contains("password should be") ->
        AppLanguageManager.tr(
          "Choose a stronger password that meets all password requirements.",
          "ایسا مضبوط پاس ورڈ منتخب کریں جو تمام تقاضوں پر پورا اترے۔"
        )
      rawCode.contains("same_password") || message.contains("different from the old password") || message.contains("different from your current password") ->
        AppLanguageManager.tr(
          "New password must be different from your current password.",
          "نیا پاس ورڈ آپ کے موجودہ پاس ورڈ سے مختلف ہونا چاہیے۔"
        )
      rawCode.contains("over_email_send_rate_limit") || message.contains("rate limit") || message.contains("too many requests") ->
        AppLanguageManager.tr(
          "Too many email requests. Please wait a few minutes before trying again.",
          "ای میل کی بہت زیادہ درخواستیں موصول ہوئی ہیں۔ براہ کرم دوبارہ کوشش کرنے سے پہلے چند منٹ انتظار کریں۔"
        )
      rawCode.contains("email_address_invalid") || message.contains("invalid email") ->
        AppLanguageManager.tr(
          "Please enter a valid email address.",
          "براہ کرم درست ای میل پتہ درج کریں۔"
        )
      message.contains("expired or is invalid") || message.contains("invalid or has expired") ->
        AppLanguageManager.tr(
          "This verification code is invalid or has expired. Please check the code or request a new one.",
          "یہ تصدیقی کوڈ غلط ہے یا اس کی مدت ختم ہو چکی ہے۔ براہ کرم کوڈ چیک کریں یا نیا کوڈ حاصل کریں۔"
        )
      rawCode.contains("otp_expired") || message.contains("expired") ->
        AppLanguageManager.tr(
          "This verification code has expired. Request a new code and try again.",
          "اس تصدیقی کوڈ کی مدت ختم ہو چکی ہے۔ نیا کوڈ حاصل کر کے دوبارہ کوشش کریں۔"
        )
      rawCode.contains("otp_invalid") || message.contains("invalid token") || message.contains("invalid otp") ->
        AppLanguageManager.tr(
          "Invalid verification code. Please check the 6-digit code and try again.",
          "تصدیقی کوڈ غلط ہے۔ براہ کرم 6 ہندسوں کا کوڈ چیک کریں اور دوبارہ کوشش کریں۔"
        )
      rawCode.contains("otp_disabled") ->
        AppLanguageManager.tr(
          "Email verification is temporarily unavailable. Please contact support.",
          "ای میل تصدیق عارضی طور پر دستیاب نہیں ہے۔ براہ کرم سپورٹ سے رابطہ کریں۔"
        )
      rawCode.contains("signup_disabled") ->
        AppLanguageManager.tr(
          "New registrations are temporarily unavailable. Please try again later.",
          "نئی رجسٹریشن عارضی طور پر دستیاب نہیں ہے۔ براہ کرم بعد میں دوبارہ کوشش کریں۔"
        )
      rawCode.contains("manual_linking_disabled") || rawCode.contains("identity_already_exists") || message.contains("identity already exists") ->
        AppLanguageManager.tr(
          "This Google account is already connected to another JTBazar account or cannot be linked.",
          "یہ گوگل اکاؤنٹ پہلے سے کسی اور JTBazar اکاؤنٹ سے جڑا ہوا ہے یا منسلک نہیں ہو سکتا۔"
        )
      rawCode.contains("access_denied") ->
        AppLanguageManager.tr(
          "Google sign-in was cancelled or denied.",
          "گوگل سائن ان منسوخ کر دیا گیا یا اجازت نہیں دی گئی۔"
        )
      rawCode.contains("provider_disabled") || message.contains("provider is not enabled") ->
        AppLanguageManager.tr(
          "This sign-in method is currently unavailable. Please try another method.",
          "سائن ان کا یہ طریقہ اس وقت دستیاب نہیں ہے۔ براہ کرم دوسرا طریقہ آزمائیں۔"
        )
      rawCode.contains("bad_code_verifier") || message.contains("code verifier") ->
        AppLanguageManager.tr(
          "Google sign-in session expired. Please start Google sign-in again.",
          "گوگل سائن ان سیشن ختم ہو گیا ہے۔ براہ کرم دوبارہ گوگل سائن ان شروع کریں۔"
        )
      message.contains("network is unreachable") || message.contains("unable to resolve host") || message.contains("failed to connect") ->
        AppLanguageManager.tr(
          "Cannot connect to JTBazar right now. Check your internet connection and try again.",
          "اس وقت JTBazar سے رابطہ نہیں ہو پا رہا۔ اپنا انٹرنیٹ کنکشن چیک کریں اور دوبارہ کوشش کریں۔"
        )
      message.contains("timeout") ->
        AppLanguageManager.tr(
          "The request took too long. Please check your connection and try again.",
          "درخواست میں بہت زیادہ وقت لگ گیا۔ اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔"
        )
      rawMessage == fallback && fallback.isBlank() -> "Something went wrong. Please try again."
      else -> rawMessage.take(220)
    }
  }

  private fun authFailureMessage(error: Throwable, fallback: String): String {
    val detail = error.message.orEmpty()
    return when {
      error is java.net.UnknownHostException || detail.contains("Unable to resolve host", true) ->
        "No internet connection. Please reconnect and try again."
      error is java.net.SocketTimeoutException || detail.contains("timeout", true) ->
        "Connection timed out. Please try again."
      error is java.io.InterruptedIOException ->
        "The request was interrupted. Please try again."
      detail.isNotBlank() -> detail.take(220)
      else -> fallback
    }
  }
}
