package com.example

import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseConfig
import com.example.data.supabase.SupabasePromotionDto
import com.example.data.supabase.SupabaseSession
import com.example.data.supabase.SupabaseUser
import com.example.localization.AppLanguage
import com.example.localization.AppLanguageManager
import com.example.util.PasswordPolicy
import com.example.util.RegistrationEmailPolicy
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class PendingAuthSecurityAlignmentTest {

  private data class StubRequest(
    val method: String,
    val pathWithQuery: String,
    val headers: Map<String, String>,
    val body: String
  )

  private data class StubResponse(val code: Int = 200, val body: String = "{}")

  private class StubAuthServer(
    private val handler: (StubRequest) -> StubResponse
  ) : AutoCloseable {
    private val server = ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"))
    val recordedRequests = CopyOnWriteArrayList<StubRequest>()
    @Volatile private var running = true
    private val ready = CountDownLatch(1)

    val baseUrl: String get() = "http://127.0.0.1:${server.localPort}"

    init {
      thread(isDaemon = true) {
        ready.countDown()
        while (running) {
          try {
            val socket = server.accept()
            thread(isDaemon = true) {
              socket.use { sock ->
                val input = BufferedInputStream(sock.getInputStream())
                val headerBytes = ByteArrayOutputStream()
                var state = 0
                while (true) {
                  val b = input.read()
                  if (b == -1) break
                  headerBytes.write(b)
                  state = when {
                    state == 0 && b == '\r'.code -> 1
                    state == 1 && b == '\n'.code -> 2
                    state == 2 && b == '\r'.code -> 3
                    state == 3 && b == '\n'.code -> 4
                    b == '\r'.code -> 1
                    else -> 0
                  }
                  if (state == 4) break
                }

                val rawHeaders = headerBytes.toString(Charsets.UTF_8.name())
                val lines = rawHeaders.split("\r\n").filter { it.isNotEmpty() }
                if (lines.isEmpty()) return@use
                val requestLineParts = lines[0].split(" ")
                val method = requestLineParts.getOrElse(0) { "" }
                val target = requestLineParts.getOrElse(1) { "" }

                val headers = linkedMapOf<String, String>()
                for (line in lines.drop(1)) {
                  val colon = line.indexOf(':')
                  if (colon > 0) {
                    headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
                  }
                }

                val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
                val bodyBytes = ByteArrayOutputStream()
                val buf = ByteArray(1024)
                var remaining = contentLength
                while (remaining > 0) {
                  val read = input.read(buf, 0, minOf(buf.size, remaining))
                  if (read <= 0) break
                  bodyBytes.write(buf, 0, read)
                  remaining -= read
                }

                val req = StubRequest(
                  method = method,
                  pathWithQuery = target,
                  headers = headers,
                  body = bodyBytes.toString(Charsets.UTF_8.name())
                )
                recordedRequests.add(req)

                val resp = handler(req)
                val statusText = when (resp.code) {
                  200 -> "OK"
                  204 -> "No Content"
                  400 -> "Bad Request"
                  401 -> "Unauthorized"
                  403 -> "Forbidden"
                  404 -> "Not Found"
                  422 -> "Unprocessable Entity"
                  429 -> "Too Many Requests"
                  else -> "Error"
                }
                val respBytes = resp.body.toByteArray(Charsets.UTF_8)
                val httpResp = "HTTP/1.1 ${resp.code} $statusText\r\n" +
                  "Content-Type: application/json\r\n" +
                  "Content-Length: ${respBytes.size}\r\n" +
                  "Connection: close\r\n\r\n"
                sock.getOutputStream().write(httpResp.toByteArray(Charsets.UTF_8))
                sock.getOutputStream().write(respBytes)
                sock.getOutputStream().flush()
              }
            }
          } catch (_: Exception) {
            if (!running) break
          }
        }
      }
      ready.await(2, TimeUnit.SECONDS)
    }

    override fun close() {
      running = false
      runCatching { server.close() }
    }
  }

  @Before
  fun resetAuthState() {
    SupabaseConfig.projectUrlOverride = null
    SupabaseClient.clearSession()
    SupabaseAuthService.clearRecoverySession()
    SupabaseAuthService.clearGoogleOAuthStatus()
    AppLanguageManager.setLanguage(AppLanguage.ENGLISH)
  }

  @After
  fun cleanupAuthState() {
    SupabaseConfig.projectUrlOverride = null
    SupabaseClient.clearSession()
    SupabaseAuthService.clearRecoverySession()
    SupabaseAuthService.clearGoogleOAuthStatus()
    AppLanguageManager.setLanguage(AppLanguage.ENGLISH)
  }

  // ==================== TASK 1A: Login Auth Alignment ====================

  @Test
  fun loginChallengeNeverCallsTokenPasswordGrantAndLeavesNoSessionBeforeOtp() = runBlocking {
    StubAuthServer { req ->
      when (req.pathWithQuery) {
        "/functions/v1/auth-login-challenge" -> {
          val json = JSONObject(req.body)
          if (json.optString("email") == "buyer@yahoo.com" && json.optString("password") == "Valid@123") {
            StubResponse(200, """{"challenge_valid":true,"otp_sent":true}""")
          } else {
            StubResponse(401, """{"error_code":"invalid_credentials","message":"Invalid login credentials"}""")
          }
        }
        "/auth/v1/verify" -> {
          val json = JSONObject(req.body)
          if (json.optString("type") == "email" && json.optString("token") == "654321") {
            StubResponse(
              200,
              """{"access_token":"jwt_login_ok","refresh_token":"ref_ok","user":{"id":"u-1","email":"buyer@yahoo.com","app_metadata":{"provider":"email","providers":["email"]}}}"""
            )
          } else {
            StubResponse(400, """{"error_code":"otp_invalid","msg":"Invalid token"}""")
          }
        }
        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      // Pre-existing session must be cleared before challenge begins.
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "stale_token",
          user = SupabaseUser(id = "stale", email = "stale@gmail.com")
        )
      )

      val challengeRes = SupabaseAuthService.initiateLoginWithPasswordAndOtp("buyer@YAHOO.COM", "Valid@123", null)
      assertTrue("Expected challenge success, got ${challengeRes.exceptionOrNull()?.message}", challengeRes.isSuccess)
      // Crucial invariant: NO authenticated session exists before OTP verification.
      assertNull(SupabaseClient.session.value)
      assertFalse(SupabaseClient.isAuthenticated)
      assertFalse(server.recordedRequests.any { it.pathWithQuery.contains("grant_type=password") })

      // Wrong OTP keeps session null.
      val badOtp = SupabaseAuthService.verifyLoginOtp("buyer@YAHOO.COM", "000000", null)
      assertTrue(badOtp.isFailure)
      assertNull(SupabaseClient.session.value)

      // Valid OTP establishes authenticated session.
      val goodOtp = SupabaseAuthService.verifyLoginOtp("buyer@YAHOO.COM", "654321", null)
      assertTrue(goodOtp.isSuccess)
      assertEquals("jwt_login_ok", SupabaseClient.session.value?.accessToken)
      assertEquals(listOf("email"), SupabaseClient.currentUser.value?.providers)
    }
  }

  @Test
  fun loginChallengeFailsClosedWhenBackendChallengeEndpointIsUnavailable() = runBlocking {
    StubAuthServer { req ->
      when (req.pathWithQuery) {
        "/functions/v1/auth-login-challenge" -> StubResponse(404, """{"code":"NOT_FOUND","message":"Requested function was not found"}""")
        else -> StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val res = SupabaseAuthService.initiateLoginWithPasswordAndOtp("buyer@gmail.com", "Valid@123", null)
      assertTrue(res.isFailure)
      assertNull(SupabaseClient.session.value)
      assertFalse(server.recordedRequests.any { it.pathWithQuery.contains("grant_type=password") })
    }
  }

  // ==================== TASK 1B: Signup OTP Redirect Alignment ====================

  @Test
  fun signupOtpVerificationSyncsProfileRevokesTempTokenAndLeavesNoActiveSession() = runBlocking {
    StubAuthServer { req ->
      when {
        req.pathWithQuery == "/auth/v1/verify" -> StubResponse(
          200,
          """{"access_token":"temp_signup_jwt","refresh_token":"temp_ref","user":{"id":"u-new","email":"newbuyer@gmail.com","user_metadata":{"full_name":"Ayesha Khan"},"app_metadata":{"provider":"email","providers":["email"]}}}"""
        )
        req.pathWithQuery.startsWith("/rest/v1/profiles") -> StubResponse(204, "")
        req.pathWithQuery == "/auth/v1/logout" -> StubResponse(204, "")
        else -> StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val res = SupabaseAuthService.verifySignupOtp("newbuyer@gmail.com", "123456", null)
      assertTrue(res.isSuccess)

      // Session MUST NOT remain active after email verification; user must log in explicitly.
      assertNull(SupabaseClient.session.value)
      assertNull(SupabaseAuthService.userProfile.value)
      assertFalse(SupabaseClient.isAuthenticated)

      // Verify profile was synced with temp token and temp token was immediately revoked.
      val profilePatch = server.recordedRequests.firstOrNull { it.pathWithQuery.startsWith("/rest/v1/profiles") }
      assertNotNull(profilePatch)
      assertEquals("Bearer temp_signup_jwt", profilePatch?.headers?.get("authorization"))

      val logoutCall = server.recordedRequests.firstOrNull { it.pathWithQuery == "/auth/v1/logout" }
      assertNotNull(logoutCall)
      assertEquals("Bearer temp_signup_jwt", logoutCall?.headers?.get("authorization"))
    }
  }

  @Test
  fun signUpWithImmediateServerSessionAlsoRevokesAndClearsLocalSession() = runBlocking {
    StubAuthServer { req ->
      when {
        req.pathWithQuery == "/auth/v1/signup" -> StubResponse(
          200,
          """{"session":{"access_token":"imm_jwt","refresh_token":"imm_ref"},"user":{"id":"u-imm","email":"imm@gmail.com","user_metadata":{"full_name":"Bilal"}}}"""
        )
        req.pathWithQuery == "/auth/v1/logout" -> StubResponse(204, "")
        else -> StubResponse(200, "")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val res = SupabaseAuthService.signUp("imm@gmail.com", "Strong@2026", "Bilal", "", null)
      assertTrue(res.isSuccess)
      assertNull(SupabaseClient.session.value)
      assertTrue(server.recordedRequests.any { it.pathWithQuery == "/auth/v1/logout" })
    }
  }

  // ==================== TASK 2: Promotion Banner Multi-Image Model ====================

  @Test
  fun promotionDtoAllBannerImageUrlsDeduplicatesValidatesAndPreservesOrder() {
    val dto = SupabasePromotionDto(
      id = "seller_promo",
      title = "Become a Seller",
      bannerImageUrl = "https://cdn.example.com/fallback.png",
      bannerImageUrls = listOf(
        "https://cdn.example.com/slide1.png",
        "https://cdn.example.com/slide2.png",
        "https://cdn.example.com/slide1.png",
        "  ",
        "ftp://invalid.example.com/nope.png",
        "https://cdn.example.com/slide3.png"
      )
    )
    assertEquals(
      listOf(
        "https://cdn.example.com/slide1.png",
        "https://cdn.example.com/slide2.png",
        "https://cdn.example.com/slide3.png",
        "https://cdn.example.com/fallback.png"
      ),
      dto.allBannerImageUrls()
    )
    assertEquals("https://cdn.example.com/slide1.png", dto.primaryBannerImageUrl())

    val singleFallbackDto = SupabasePromotionDto(
      id = "single",
      title = "Single",
      bannerImageUrl = "https://cdn.example.com/only.png",
      bannerImageUrls = emptyList()
    )
    assertEquals(listOf("https://cdn.example.com/only.png"), singleFallbackDto.allBannerImageUrls())
    assertEquals("https://cdn.example.com/only.png", singleFallbackDto.primaryBannerImageUrl())
  }

  // ==================== TASK 3 & 4: Password Strength & Secure Change ====================

  @Test
  fun passwordStrengthPolicyEvaluatesEachRuleIndependently() {
    val empty = PasswordPolicy.evaluate("")
    assertEquals(0, empty.metCount)
    assertFalse(empty.isStrong)

    val onlyLowerAndLen = PasswordPolicy.evaluate("abcdefgh")
    assertTrue(onlyLowerAndLen.hasMinLength)
    assertTrue(onlyLowerAndLen.hasLowercase)
    assertFalse(onlyLowerAndLen.hasUppercase)
    assertFalse(onlyLowerAndLen.hasDigit)
    assertFalse(onlyLowerAndLen.hasSpecialChar)
    assertEquals(2, onlyLowerAndLen.metCount)
    assertEquals(0.4f, onlyLowerAndLen.progress, 0.001f)

    val strong = PasswordPolicy.evaluate("StrongPass@1")
    assertTrue(strong.isStrong)
    assertEquals(5, strong.metCount)
    assertEquals(1.0f, strong.progress, 0.001f)
  }

  @Test
  fun changeAccountPasswordVerifiesViaAuthenticatedEdgeFunctionAndPreservesSession() = runBlocking {
    StubAuthServer { req ->
      when (req.pathWithQuery) {
        "/functions/v1/verify-current-password" -> {
          assertEquals("Bearer active_session_jwt", req.headers["authorization"])
          val pass = JSONObject(req.body).optString("current_password")
          StubResponse(200, if (pass == "Current@123") """{"valid":true}""" else """{"valid":false}""")
        }
        "/auth/v1/user" -> {
          assertEquals("PUT", req.method)
          assertEquals("Bearer active_session_jwt", req.headers["authorization"])
          StubResponse(200, """{"id":"u-sec","email":"user@gmail.com"}""")
        }
        "/functions/v1/commerce-email" -> StubResponse(200, """{"ok":true}""")
        else -> StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      val originalSession = SupabaseSession(
        accessToken = "active_session_jwt",
        refreshToken = "active_refresh_jwt",
        user = SupabaseUser(
          id = "u-sec",
          email = "user@gmail.com",
          primaryProvider = "email",
          providers = listOf("email")
        )
      )
      SupabaseClient.setSession(originalSession)

      // Wrong current password must fail without calling /auth/v1/user or /token.
      val wrongCurr = SupabaseAuthService.changeAccountPassword("Wrong@123", "NewStrong@456")
      assertTrue(wrongCurr.isFailure)
      assertEquals("active_session_jwt", SupabaseClient.session.value?.accessToken)
      assertFalse(server.recordedRequests.any { it.pathWithQuery == "/auth/v1/user" && it.method == "PUT" })
      assertFalse(server.recordedRequests.any { it.pathWithQuery.contains("grant_type=password") })

      // Valid current password updates self password while preserving active session.
      val okRes = SupabaseAuthService.changeAccountPassword("Current@123", "NewStrong@456")
      assertTrue("Expected success, got ${okRes.exceptionOrNull()?.message}", okRes.isSuccess)
      assertEquals("active_session_jwt", SupabaseClient.session.value?.accessToken)
      assertFalse(server.recordedRequests.any { it.pathWithQuery.contains("grant_type=password") })
      assertTrue(server.recordedRequests.any { it.pathWithQuery == "/auth/v1/user" && it.method == "PUT" })
    }
  }

  @Test
  fun changeAccountPasswordRejectsGoogleOnlyUserUnauthenticatedAndMissingVerificationFunction() = runBlocking {
    // 1. Unauthenticated must fail immediately
    val unauth = SupabaseAuthService.changeAccountPassword("Old@1234", "NewStrong@456")
    assertTrue(unauth.isFailure)

    // 2. Google-only account must be blocked locally without calling RPC
    StubAuthServer {
      StubResponse(500, """{"error":"should not reach network"}""")
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "google_jwt",
          user = SupabaseUser(
            id = "u-goog",
            email = "goog@gmail.com",
            primaryProvider = "google",
            providers = listOf("google")
          )
        )
      )
      val googleRes = SupabaseAuthService.changeAccountPassword("Any@1234", "NewStrong@456")
      assertTrue(googleRes.isFailure)
      assertTrue(server.recordedRequests.isEmpty())
    }

    // 3. Missing backend RPC (PGRST202 / 404) must fail closed without calling /token or updating password
    StubAuthServer { req ->
      if (req.pathWithQuery == "/functions/v1/verify-current-password") {
        StubResponse(404, """{"code":"PGRST202","message":"Requested function was not found"}""")
      } else {
        StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "email_jwt",
          user = SupabaseUser(
            id = "u-email",
            email = "user@gmail.com",
            primaryProvider = "email",
            providers = listOf("email")
          )
        )
      )
      val rpcMissingRes = SupabaseAuthService.changeAccountPassword("Current@123", "NewStrong@456")
      assertTrue(rpcMissingRes.isFailure)
      assertEquals("email_jwt", SupabaseClient.session.value?.accessToken)
      assertFalse(server.recordedRequests.any { it.pathWithQuery.contains("grant_type=password") })
      assertFalse(server.recordedRequests.any { it.pathWithQuery == "/auth/v1/user" && it.method == "PUT" })
    }
  }

  // ==================== TASK 5: Google Provider Restriction ====================

  @Test
  fun validateGoogleAccountProviderBlocksEmailPasswordAndLinkedAccountsAllowsPureGoogle() {
    val googleOnlyUser = JSONObject().apply {
      put("id", "g1")
      put("app_metadata", JSONObject().apply {
        put("provider", "google")
        put("providers", JSONArray(listOf("google")))
      })
      put("identities", JSONArray().put(JSONObject().put("provider", "google")))
    }
    assertNull(SupabaseAuthService.validateGoogleAccountProvider(googleOnlyUser))
    val gInfo = SupabaseAuthService.extractAuthProviders(googleOnlyUser)
    assertTrue(gInfo.isGoogleOnly)

    val emailPasswordUser = JSONObject().apply {
      put("id", "e1")
      put("app_metadata", JSONObject().apply {
        put("provider", "email")
        put("providers", JSONArray(listOf("email")))
      })
      put("identities", JSONArray().put(JSONObject().put("provider", "email")))
    }
    val emailErr = SupabaseAuthService.validateGoogleAccountProvider(emailPasswordUser)
    assertNotNull(emailErr)
    assertTrue(emailErr!!.contains("email and password"))

    val autoLinkedUser = JSONObject().apply {
      put("id", "m1")
      put("app_metadata", JSONObject().apply {
        put("provider", "email")
        put("providers", JSONArray(listOf("email", "google")))
      })
    }
    assertNotNull(SupabaseAuthService.validateGoogleAccountProvider(autoLinkedUser))
  }

  @Test
  fun appErrorMapperPreservesAuthConflictAndGmailMessagesCleanly() {
    val conflict = AppErrorMapper.toCustomerMessage(
      Exception("""{"error_code":"provider_conflict","message":"email_account_only"}"""),
      ErrorContext.AUTH
    )
    assertTrue(conflict.contains("email and password"))

    val gmailOnly = AppErrorMapper.toCustomerMessage(
      Exception("Only @gmail.com email addresses are allowed for registration."),
      ErrorContext.AUTH
    )
    assertEquals("Only @gmail.com email addresses are allowed for registration.", gmailOnly)
  }

  // ==================== TASK 6: Registration Gmail-Only Validation ====================

  @Test
  fun registrationEmailPolicyEnforcesGmailOnlyWithNormalizationAndLeavesGeneralLoginOpen() = runBlocking {
    val validMixedCase = RegistrationEmailPolicy.validateRegistrationEmail("  Ali.Raza@GMAIL.COM  ")
    assertTrue(validMixedCase.isValid)
    assertEquals("Ali.Raza@gmail.com", validMixedCase.normalizedEmail)

    listOf(
      "ali@yahoo.com",
      "ali@outlook.com",
      "ali@hotmail.com",
      "ali@jtbazar.pk",
      "ali@gmail.co",
      "ali@mygmail.com",
      "not-an-email",
      "@gmail.com",
      "ali@"
    ).forEach { invalidRegEmail ->
      val res = RegistrationEmailPolicy.validateRegistrationEmail(invalidRegEmail)
      assertFalse("Expected $invalidRegEmail to be rejected for registration", res.isValid)
      assertTrue(RegistrationEmailPolicy.isValidGeneralEmail(invalidRegEmail) || invalidRegEmail in listOf("not-an-email", "@gmail.com", "ali@"))
    }

    // Login / recovery general validation MUST continue accepting valid non-Gmail domains
    assertTrue(RegistrationEmailPolicy.isValidGeneralEmail("legacy@yahoo.com"))
    assertTrue(SupabaseAuthService.isValidEmailFormat("legacy@outlook.com"))

    // signUp must reject non-Gmail locally without hitting /auth/v1/signup
    StubAuthServer {
      StubResponse(200, "{}")
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      val nonGmailSignUp = SupabaseAuthService.signUp("user@yahoo.com", "Strong@2026", "User", "", null)
      assertTrue(nonGmailSignUp.isFailure)
      assertTrue(server.recordedRequests.isEmpty())

      // Forgot Password recovery MUST accept valid non-Gmail email
      val recoveryNonGmail = SupabaseAuthService.sendPasswordRecoveryOtp("  Legacy@Yahoo.COM ")
      assertTrue(recoveryNonGmail.isSuccess)
      val recoverReq = server.recordedRequests.single { it.pathWithQuery == "/auth/v1/recover" }
      assertEquals("Legacy@yahoo.com", JSONObject(recoverReq.body).getString("email"))
    }
  }
}
