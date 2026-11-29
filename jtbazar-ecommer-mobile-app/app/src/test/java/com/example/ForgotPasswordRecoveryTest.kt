package com.example

import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseConfig
import com.example.util.PasswordPolicy
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

class ForgotPasswordRecoveryTest {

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
                  400 -> "Bad Request"
                  401 -> "Unauthorized"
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
  fun setUp() {
    SupabaseAuthService.clearRecoverySession()
    SupabaseClient.clearSession()
  }

  @After
  fun tearDown() {
    SupabaseConfig.projectUrlOverride = null
    SupabaseAuthService.clearRecoverySession()
    SupabaseClient.clearSession()
  }

  @Test
  fun registeredEmailRequestsRecoveryOtpWithoutRedirectLink() = runBlocking {
    StubAuthServer { req ->
      if (req.pathWithQuery == "/auth/v1/recover" && req.method == "POST") {
        StubResponse(200, "{}")
      } else {
        StubResponse(404, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val invalidResult = SupabaseAuthService.sendPasswordRecoveryOtp("not-an-email")
      assertTrue(invalidResult.isFailure)
      assertEquals(0, server.recordedRequests.size)

      val result = SupabaseAuthService.sendPasswordRecoveryOtp("  buyer@jtbazar.pk ")
      assertTrue(result.isSuccess)
      assertEquals(1, server.recordedRequests.size)
      val req = server.recordedRequests[0]
      assertEquals("POST", req.method)
      assertEquals("/auth/v1/recover", req.pathWithQuery)
      val json = JSONObject(req.body)
      assertEquals("buyer@jtbazar.pk", json.getString("email"))
      assertFalse(json.has("redirect_to"))
    }
  }

  @Test
  fun correctRecoveryOtpEstablishesInMemoryRecoverySessionOnly() = runBlocking {
    StubAuthServer { req ->
      if (req.pathWithQuery == "/auth/v1/verify" && req.method == "POST") {
        val body = JSONObject(req.body)
        if (body.optString("type") == "recovery" && body.optString("token") == "654321") {
          StubResponse(
            200,
            """{"access_token":"recovery_jwt_token_123","token_type":"bearer","user":{"id":"u-1","email":"buyer@jtbazar.pk"}}"""
          )
        } else {
          StubResponse(400, """{"error_code":"otp_invalid","msg":"Invalid token"}""")
        }
      } else {
        StubResponse(404, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val verifyResult = SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "654321")
      assertTrue(verifyResult.isSuccess)
      assertTrue(SupabaseAuthService.hasVerifiedRecoverySession.value)
      assertTrue(SupabaseAuthService.isRecoverySessionActiveFor("buyer@jtbazar.pk"))
      assertFalse(SupabaseAuthService.isRecoverySessionActiveFor("other@jtbazar.pk"))
      // Must NOT persist or sign in the user permanently during recovery step
      assertNull(SupabaseClient.session.value)

      val verifyReq = server.recordedRequests.single()
      val payload = JSONObject(verifyReq.body)
      assertEquals("buyer@jtbazar.pk", payload.getString("email"))
      assertEquals("654321", payload.getString("token"))
      assertEquals("recovery", payload.getString("type"))
    }
  }

  @Test
  fun incorrectAndExpiredRecoveryOtpAreRejectedSafely() = runBlocking {
    StubAuthServer { req ->
      val body = JSONObject(req.body)
      when (body.optString("token")) {
        "111111" -> StubResponse(400, """{"error_code":"otp_invalid","msg":"Invalid OTP code"}""")
        "222222" -> StubResponse(400, """{"error_code":"otp_expired","msg":"Token has expired"}""")
        else -> StubResponse(400, """{"msg":"Token has expired or is invalid"}""")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val wrongOtp = SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "111111")
      assertTrue(wrongOtp.isFailure)
      assertFalse(SupabaseAuthService.hasVerifiedRecoverySession.value)
      val wrongFriendly = AppErrorMapper.toCustomerMessage(wrongOtp.exceptionOrNull(), ErrorContext.AUTH, isOnline = true)
      assertTrue(wrongFriendly.contains("Invalid verification code", ignoreCase = true))

      val expiredOtp = SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "222222")
      assertTrue(expiredOtp.isFailure)
      assertFalse(SupabaseAuthService.hasVerifiedRecoverySession.value)
      val expiredFriendly = AppErrorMapper.toCustomerMessage(expiredOtp.exceptionOrNull(), ErrorContext.AUTH, isOnline = true)
      assertTrue(expiredFriendly.contains("expired", ignoreCase = true))

      val malformedOtp = SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "12ab")
      assertTrue(malformedOtp.isFailure)
      assertEquals(2, server.recordedRequests.size)
    }
  }

  @Test
  fun passwordStrengthEvaluationMatchesWebsiteRequirements() {
    val weakShort = PasswordPolicy.evaluate("Ab1!")
    assertFalse(weakShort.isStrong)
    assertFalse(weakShort.hasMinLength)
    assertEquals(4, weakShort.metCount)

    val missingUpper = PasswordPolicy.evaluate("buyer@123")
    assertFalse(missingUpper.hasUppercase)
    assertFalse(missingUpper.isStrong)

    val missingLower = PasswordPolicy.evaluate("BUYER@123")
    assertFalse(missingLower.hasLowercase)
    assertFalse(missingLower.isStrong)

    val missingDigit = PasswordPolicy.evaluate("BuyerPass!")
    assertFalse(missingDigit.hasDigit)
    assertFalse(missingDigit.isStrong)

    val missingSymbol = PasswordPolicy.evaluate("BuyerPass12")
    assertFalse(missingSymbol.hasSpecialChar)
    assertFalse(missingSymbol.isStrong)

    val spaceIsNotSymbol = PasswordPolicy.evaluate("Buyer Pass12")
    assertFalse(spaceIsNotSymbol.hasSpecialChar)
    assertFalse(spaceIsNotSymbol.isStrong)

    val strong = PasswordPolicy.evaluate("Jtbazar@2026")
    assertTrue(strong.isStrong)
    assertEquals(5, strong.metCount)
    assertEquals(1.0f, strong.progress, 0.001f)
  }

  @Test
  fun cannotUpdatePasswordWithoutVerifiedRecoverySessionOrWithWeakPassword() = runBlocking {
    StubAuthServer { _ -> StubResponse(200, "{}") }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      // Attempt update without verifying OTP first
      val unverifiedAttempt = SupabaseAuthService.updateRecoveredPassword("StrongPass@2026")
      assertTrue(unverifiedAttempt.isFailure)
      assertEquals(0, server.recordedRequests.size)
    }

    // Even after verifying OTP, weak password must fail before hitting network
    StubAuthServer { req ->
      if (req.pathWithQuery == "/auth/v1/verify") {
        StubResponse(200, """{"access_token":"recovery_jwt_token_456","user":{"id":"u-1","email":"buyer@jtbazar.pk"}}""")
      } else {
        StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      assertTrue(SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "654321").isSuccess)

      val weakAttempt = SupabaseAuthService.updateRecoveredPassword("weakpass")
      assertTrue(weakAttempt.isFailure)
      assertEquals(1, server.recordedRequests.size) // Only /verify was called, never /user
    }
  }

  @Test
  fun fullRecoveryFlowUpdatesPasswordClearsSessionAndAllowsLoginWithNewPassword() = runBlocking {
    var storedPassword = "OldPassword@1"

    StubAuthServer { req ->
      when (req.pathWithQuery) {
        "/auth/v1/recover" -> StubResponse(200, "{}")
        "/auth/v1/verify" -> {
          val json = JSONObject(req.body)
          if (json.optString("type") == "recovery" && json.optString("token") == "987654") {
            StubResponse(
              200,
              """{"access_token":"rec_token_xyz","user":{"id":"u-99","email":"buyer@jtbazar.pk"}}"""
            )
          } else {
            StubResponse(400, """{"error_code":"otp_invalid","msg":"Invalid token"}""")
          }
        }
        "/auth/v1/user" -> {
          assertEquals("PUT", req.method)
          assertEquals("Bearer rec_token_xyz", req.headers["authorization"])
          storedPassword = JSONObject(req.body).getString("password")
          StubResponse(200, """{"id":"u-99","email":"buyer@jtbazar.pk"}""")
        }
        "/functions/v1/commerce-email" -> StubResponse(200, """{"ok":true}""")
        "/auth/v1/logout" -> StubResponse(204, "")
        "/auth/v1/token?grant_type=password" -> {
          val json = JSONObject(req.body)
          if (json.getString("password") == storedPassword) {
            StubResponse(
              200,
              """{"access_token":"login_jwt_after_reset","refresh_token":"ref_1","user":{"id":"u-99","email":"buyer@jtbazar.pk"}}"""
            )
          } else {
            StubResponse(400, """{"error_code":"invalid_credentials","msg":"Invalid login credentials"}""")
          }
        }
        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      // Step 1: Request OTP
      assertTrue(SupabaseAuthService.sendPasswordRecoveryOtp("buyer@jtbazar.pk").isSuccess)

      // Resend OTP works as expected
      assertTrue(SupabaseAuthService.sendPasswordRecoveryOtp("buyer@jtbazar.pk").isSuccess)

      // Step 2: Verify 6-digit recovery OTP
      assertTrue(SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "987654").isSuccess)
      assertTrue(SupabaseAuthService.hasVerifiedRecoverySession.value)

      // Step 3: Set new strong password
      assertTrue(SupabaseAuthService.updateRecoveredPassword("NewStrong@2026").isSuccess)
      assertEquals("NewStrong@2026", storedPassword)
      // Recovery session must be cleared after completion
      assertFalse(SupabaseAuthService.hasVerifiedRecoverySession.value)

      // Step 4: Old password fails, new password succeeds on login
      val oldLogin = SupabaseAuthService.signIn("buyer@jtbazar.pk", "OldPassword@1", null)
      assertTrue(oldLogin.isFailure)

      val newLogin = SupabaseAuthService.signIn("buyer@jtbazar.pk", "NewStrong@2026", null)
      assertTrue(newLogin.isSuccess)
      assertEquals("login_jwt_after_reset", newLogin.getOrThrow().accessToken)
    }
  }

  @Test
  fun existingLoginOtpAndSignupOtpFlowsRemainIntact() = runBlocking {
    StubAuthServer { req ->
      when (req.pathWithQuery) {
        "/auth/v1/otp" -> StubResponse(200, "{}")
        "/auth/v1/resend" -> StubResponse(200, "{}")
        "/auth/v1/verify" -> {
          val type = JSONObject(req.body).optString("type")
          StubResponse(
            200,
            """{"access_token":"token_$type","refresh_token":"ref_$type","user":{"id":"u-1","email":"buyer@jtbazar.pk"}}"""
          )
        }
        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      assertTrue(SupabaseAuthService.sendLoginOtp("buyer@jtbazar.pk").isSuccess)
      val loginOtpRes = SupabaseAuthService.verifyLoginOtp("buyer@jtbazar.pk", "123456", null)
      assertTrue(loginOtpRes.isSuccess)
      assertEquals("token_email", loginOtpRes.getOrThrow().accessToken)

      assertTrue(SupabaseAuthService.resendSignupOtp("buyer@jtbazar.pk").isSuccess)
      val signupOtpRes = SupabaseAuthService.verifySignupOtp("buyer@jtbazar.pk", "654321", null)
      assertTrue(signupOtpRes.isSuccess)
      assertEquals("token_signup", signupOtpRes.getOrThrow().accessToken)

      val verifyBodies = server.recordedRequests
        .filter { it.pathWithQuery == "/auth/v1/verify" }
        .map { JSONObject(it.body).getString("type") }
      assertEquals(listOf("email", "signup"), verifyBodies)
    }
  }
}
