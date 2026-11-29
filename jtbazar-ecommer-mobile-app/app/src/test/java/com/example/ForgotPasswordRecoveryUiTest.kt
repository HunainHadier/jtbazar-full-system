package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.example.data.supabase.SupabaseAuthService
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseConfig
import com.example.localization.AppLanguage
import com.example.localization.AppLanguageManager
import com.example.ui.screens.ForgotPasswordOtpScreen
import com.example.ui.screens.ForgotPasswordScreen
import com.example.ui.screens.ResetPasswordScreen
import com.example.ui.theme.JTBazarTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.json.JSONObject
import org.junit.After
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.BeforeClass
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w412dp-h915dp")
class ForgotPasswordRecoveryUiTest {

  @get:Rule
  val composeTestRule = createComposeRule()

  companion object {
    @BeforeClass
    @JvmStatic
    fun setUpClass() {
      Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterClass
    @JvmStatic
    fun tearDownClass() {
      Dispatchers.resetMain()
    }
  }

  private data class StubRequest(
    val method: String,
    val pathWithQuery: String,
    val body: String
  )

  private data class StubResponse(val code: Int = 200, val body: String = "{}")

  private class StubUiServer(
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

                val contentLength = lines.drop(1)
                  .firstOrNull { it.lowercase().startsWith("content-length:") }
                  ?.substringAfter(":")?.trim()?.toIntOrNull() ?: 0
                val bodyBytes = ByteArrayOutputStream()
                val buf = ByteArray(1024)
                var remaining = contentLength
                while (remaining > 0) {
                  val read = input.read(buf, 0, minOf(buf.size, remaining))
                  if (read <= 0) break
                  bodyBytes.write(buf, 0, read)
                  remaining -= read
                }

                val req = StubRequest(method, target, bodyBytes.toString(Charsets.UTF_8.name()))
                recordedRequests.add(req)

                val resp = handler(req)
                val respBytes = resp.body.toByteArray(Charsets.UTF_8)
                val httpResp = "HTTP/1.1 ${resp.code} OK\r\n" +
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
    AppLanguageManager.setLanguage(AppLanguage.ENGLISH)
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
  fun forgotPasswordScreenValidatesEmailAndNavigatesToOtpOnSuccess() {
    var navigatedEmail: String? = null
    StubUiServer { _ -> StubResponse(200, "{}") }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      composeTestRule.setContent {
        JTBazarTheme {
          ForgotPasswordScreen(
            onNavigateToLogin = {},
            onOtpSent = { navigatedEmail = it },
            onBack = {}
          )
        }
      }

      composeTestRule.onNodeWithTag("forgot_pass_email_input").performTextInput("invalid-email")
      composeTestRule.onNodeWithTag("forgot_pass_submit_button").performClick()
      composeTestRule.onNodeWithTag("forgot_pass_error_banner").assertIsDisplayed()
      assertEquals(0, server.recordedRequests.size)

      composeTestRule.onNodeWithTag("forgot_pass_email_input").performTextReplacement("buyer@jtbazar.pk")
      composeTestRule.onNodeWithTag("forgot_pass_submit_button").performClick()
      composeTestRule.waitUntil(timeoutMillis = 5000) {
        navigatedEmail == "buyer@jtbazar.pk"
      }
      assertEquals("buyer@jtbazar.pk", navigatedEmail)
    }
  }

  @Test
  fun forgotPasswordScreenSendsRecoveryOtpAndProceeds() {
    var navigatedEmail: String? = null
    StubUiServer { _ -> StubResponse(200, "{}") }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      composeTestRule.setContent {
        JTBazarTheme {
          ForgotPasswordScreen(
            onNavigateToLogin = {},
            onOtpSent = { navigatedEmail = it },
            onBack = {}
          )
        }
      }

      composeTestRule.onNodeWithTag("forgot_pass_email_input").performTextInput("buyer@jtbazar.pk")
      composeTestRule.onNodeWithTag("forgot_pass_submit_button").performClick()

      composeTestRule.waitUntil(timeoutMillis = 5000) {
        navigatedEmail == "buyer@jtbazar.pk"
      }
      assertEquals("buyer@jtbazar.pk", navigatedEmail)
    }
  }

  @Test
  fun forgotPasswordOtpScreenEnforces60sCooldownAndResendsAfterExpiry() {
    var verified = false
    StubUiServer { req ->
      when (req.pathWithQuery) {
        "/auth/v1/recover" -> StubResponse(200, "{}")
        "/auth/v1/verify" -> StubResponse(200, """{"access_token":"rec_ui_tok","user":{"id":"u1","email":"buyer@jtbazar.pk"}}""")
        else -> StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      composeTestRule.setContent {
        JTBazarTheme {
          ForgotPasswordOtpScreen(
            email = "buyer@jtbazar.pk",
            onOtpVerified = { verified = true },
            onBack = {},
            initialCooldownSeconds = 60,
            tickDelayMillis = 10L
          )
        }
      }

      composeTestRule.onNodeWithTag("forgot_otp_verify_button").assertIsNotEnabled()
      composeTestRule.onNodeWithTag("forgot_otp_resend_countdown").assertIsDisplayed()

      composeTestRule.waitUntil(timeoutMillis = 5000) {
        composeTestRule.onAllNodesWithTag("forgot_otp_resend_button").fetchSemanticsNodes().isNotEmpty()
      }

      composeTestRule.onNodeWithTag("forgot_otp_resend_button").performClick()
      composeTestRule.waitUntil(timeoutMillis = 5000) {
        server.recordedRequests.any { it.pathWithQuery == "/auth/v1/recover" }
      }

      composeTestRule.onNodeWithTag("forgot_otp_code_input").performTextInput("654321")
      composeTestRule.onNodeWithTag("forgot_otp_verify_button").assertIsEnabled().performClick()

      composeTestRule.waitUntil(timeoutMillis = 5000) { verified }
      assertTrue(verified)
      assertTrue(SupabaseAuthService.hasVerifiedRecoverySession.value)
    }
  }

  @Test
  fun resetPasswordScreenBlocksUnauthorizedAccessWhenOtpNotVerified() {
    var unauthorizedTriggered = false
    assertFalse(SupabaseAuthService.hasVerifiedRecoverySession.value)

    composeTestRule.setContent {
      JTBazarTheme {
        ResetPasswordScreen(
          email = "buyer@jtbazar.pk",
          onResetSuccess = {},
          onUnauthorizedAccess = { unauthorizedTriggered = true },
          onBack = {}
        )
      }
    }

    composeTestRule.waitUntil(timeoutMillis = 3000) { unauthorizedTriggered }
    assertTrue(unauthorizedTriggered)
    composeTestRule.onNodeWithTag("reset_pass_unauthorized_guard").assertIsDisplayed()
  }

  @Test
  fun resetPasswordScreenShowsStrengthUpdatesValidatesMatchAndSubmitsUpdate() {
    var resetCompleted = false
    StubUiServer { req ->
      when (req.pathWithQuery) {
        "/auth/v1/verify" -> StubResponse(
          200,
          """{"access_token":"rec_tok_reset_ui","user":{"id":"u1","email":"buyer@jtbazar.pk"}}"""
        )
        "/auth/v1/user" -> StubResponse(200, """{"id":"u1","email":"buyer@jtbazar.pk"}""")
        "/functions/v1/commerce-email" -> StubResponse(200, """{"ok":true}""")
        "/auth/v1/logout" -> StubResponse(204, "")
        else -> StubResponse(200, "{}")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      kotlinx.coroutines.runBlocking {
        assertTrue(SupabaseAuthService.verifyRecoveryOtp("buyer@jtbazar.pk", "123456").isSuccess)
      }

      composeTestRule.setContent {
        JTBazarTheme {
          ResetPasswordScreen(
            email = "buyer@jtbazar.pk",
            onResetSuccess = { resetCompleted = true },
            onUnauthorizedAccess = {},
            onBack = {}
          )
        }
      }

      composeTestRule.onNodeWithTag("reset_pass_strength_section").assertIsDisplayed()
      composeTestRule.onNodeWithTag("reset_pass_new_password_input").performTextInput("Weak")
      composeTestRule.onNodeWithText("Weak (2/5)").assertIsDisplayed()
      composeTestRule.onNodeWithTag("reset_pass_submit_button").assertIsNotEnabled()

      composeTestRule.onNodeWithTag("reset_pass_new_password_input").performTextInput("Pass@2026")
      composeTestRule.onNodeWithText("Strong (5/5)").assertIsDisplayed()

      composeTestRule.onNodeWithTag("reset_pass_confirm_input").performTextInput("Mismatch@2026")
      composeTestRule.onNodeWithText("Passwords do not match").assertIsDisplayed()
      composeTestRule.onNodeWithTag("reset_pass_submit_button").assertIsNotEnabled()

      composeTestRule.onNodeWithTag("reset_pass_new_password_input").performTextReplacement("StrongPass@2026")
      composeTestRule.onNodeWithTag("reset_pass_confirm_input").performTextReplacement("StrongPass@2026")
      composeTestRule.onNodeWithText("Passwords match").assertIsDisplayed()
      composeTestRule.onNodeWithTag("reset_pass_submit_button").assertIsEnabled().performClick()

      composeTestRule.waitUntil(timeoutMillis = 5000) { resetCompleted }
      assertTrue(resetCompleted)
      val userUpdateReq = server.recordedRequests.firstOrNull { it.pathWithQuery == "/auth/v1/user" }
      assertEquals("PUT", userUpdateReq?.method)
      assertEquals("StrongPass@2026", JSONObject(userUpdateReq!!.body).getString("password"))
    }
  }
}
