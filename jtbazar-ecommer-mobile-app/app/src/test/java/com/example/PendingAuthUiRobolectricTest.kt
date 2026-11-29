package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseSession
import com.example.data.supabase.SupabaseUser
import com.example.localization.AppLanguage
import com.example.localization.AppLanguageManager
import com.example.ui.components.RequirementMetKey
import com.example.ui.screens.LoginScreen
import com.example.ui.screens.RegistrationScreen
import com.example.ui.screens.SecurityPasswordScreen
import com.example.ui.theme.JTBazarTheme
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w412dp-h915dp")
class PendingAuthUiRobolectricTest {

  @get:Rule
  val composeTestRule = createComposeRule()

  @Before
  fun setUp() {
    SupabaseClient.clearSession()
    AppLanguageManager.setLanguage(AppLanguage.ENGLISH)
  }

  @After
  fun tearDown() {
    SupabaseClient.clearSession()
    AppLanguageManager.setLanguage(AppLanguage.ENGLISH)
  }

  @Test
  fun registrationScreenShowsPasswordStrengthMeterEnforcesGmailAndGatesSubmit() {
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        RegistrationScreen(
          onNavigateToLogin = {},
          onOtpRequired = { _, _ -> },
          onBack = {}
        )
      }
    }

    composeTestRule.onNodeWithTag("reg_pass_strength_section").assertIsDisplayed()
    composeTestRule.onNodeWithTag("reg_submit_button").assertIsNotEnabled()

    composeTestRule.onNodeWithTag("reg_fullname_input").performTextInput("Ayesha Khan")
    composeTestRule.onNodeWithTag("reg_email_input").performTextInput("ayesha@yahoo.com")
    composeTestRule.onNodeWithTag("reg_email_error_text").assertIsDisplayed()

    composeTestRule.onNodeWithTag("reg_password_input").performTextInput("Strong@2026")
    composeTestRule.onNodeWithTag("reg_confirm_password_input").performTextInput("Strong@2026")
    composeTestRule.onNodeWithTag("reg_terms_checkbox").performClick()

    assertTrue(
      composeTestRule.onNodeWithTag("reg_pass_rule_length")
        .fetchSemanticsNode().config[RequirementMetKey]
    )
    assertTrue(
      composeTestRule.onNodeWithTag("reg_pass_rule_special")
        .fetchSemanticsNode().config[RequirementMetKey]
    )
    // Still disabled while non-Gmail is entered
    composeTestRule.onNodeWithTag("reg_submit_button").assertIsNotEnabled()
  }

  @Test
  fun loginScreenDoesNotShowStrengthMeterAndAllowsNonGmailInput() {
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        LoginScreen(
          onNavigateToRegister = {},
          onNavigateToForgotPassword = {},
          onLoginOtpRequired = {},
          onLoginSuccess = {},
          onBack = {},
          infoMessage = "Email verified successfully. Please log in."
        )
      }
    }

    composeTestRule.onNodeWithTag("login_info_banner").assertIsDisplayed()
    composeTestRule.onNodeWithText("Email verified successfully. Please log in.").assertIsDisplayed()
    composeTestRule.onNodeWithTag("login_email_input").performTextInput("legacy@yahoo.com")
    composeTestRule.onNodeWithTag("login_password_input").performTextInput("weak")
    composeTestRule.onNodeWithTag("reg_pass_strength_section").assertDoesNotExist()
    composeTestRule.onNodeWithTag("security_pass_strength_section").assertDoesNotExist()
    composeTestRule.onNodeWithTag("reset_pass_strength_section").assertDoesNotExist()
  }

  @Test
  fun securityPasswordScreenShowsStrengthMeterAndHandlesGoogleOnlyAccounts() {
    SupabaseClient.setSession(
      SupabaseSession(
        accessToken = "email_jwt",
        user = SupabaseUser(
          id = "u-1",
          email = "buyer@gmail.com",
          primaryProvider = "email",
          providers = listOf("email")
        )
      )
    )

    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        SecurityPasswordScreen(onBack = {})
      }
    }

    composeTestRule.onNodeWithTag("security_pass_strength_section").assertIsDisplayed()
    composeTestRule.onNodeWithTag("security_update_button").assertIsNotEnabled()

    composeTestRule.onNodeWithTag("security_current_password_input").performTextInput("OldPass@1")
    composeTestRule.onNodeWithTag("security_new_password_input").performTextInput("weak")
    composeTestRule.onNodeWithTag("security_confirm_password_input").performTextInput("weak")
    assertFalse(
      composeTestRule.onNodeWithTag("security_pass_rule_upper")
        .fetchSemanticsNode().config[RequirementMetKey]
    )
    composeTestRule.onNodeWithTag("security_update_button").assertIsNotEnabled()

    composeTestRule.onNodeWithTag("security_new_password_input").performTextReplacement("StrongNew@2026")
    composeTestRule.onNodeWithTag("security_confirm_password_input").performTextReplacement("StrongNew@2026")
    composeTestRule.onNodeWithTag("security_update_button").assertIsEnabled()
  }

  @Test
  fun securityPasswordScreenShowsNoticeForGoogleOnlyAccounts() {
    SupabaseClient.setSession(
      SupabaseSession(
        accessToken = "google_jwt",
        user = SupabaseUser(
          id = "u-g",
          email = "googleuser@gmail.com",
          primaryProvider = "google",
          providers = listOf("google")
        )
      )
    )

    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        SecurityPasswordScreen(onBack = {})
      }
    }

    composeTestRule.onNodeWithTag("security_google_only_notice").assertIsDisplayed()
    composeTestRule.onNodeWithTag("security_update_button").assertDoesNotExist()
  }
}
