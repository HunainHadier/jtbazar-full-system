package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.example.data.repository.MarketplaceRepository
import com.example.localization.AppLanguage
import com.example.localization.AppLanguageManager
import com.example.localization.JTBazarLocalizedContainer
import com.example.ui.screens.AccountScreen
import com.example.ui.screens.CustomerSupportScreen
import com.example.ui.screens.MarketplacePoliciesScreen
import com.example.ui.screens.PolicySection
import com.example.ui.screens.ReturnsRefundsScreen
import com.example.ui.theme.JTBazarTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.BeforeClass
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w411dp-h891dp")
@OptIn(ExperimentalCoroutinesApi::class)
class MarketplacePoliciesRobolectricTest {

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

  @Before
  fun setUp() {
    AppLanguageManager.setLanguageForTest(AppLanguage.ENGLISH)
  }

  @After
  fun tearDown() {
    AppLanguageManager.setLanguageForTest(AppLanguage.ENGLISH)
  }

  @Test
  fun shippingAndFaqExplainAreaBasedDeliveryChargesAndNeverClaimFlat250() {
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        JTBazarLocalizedContainer {
          MarketplacePoliciesScreen(
            initialSection = PolicySection.SHIPPING,
            onOpenSupport = {},
            onOpenReturns = {},
            onBack = {}
          )
        }
      }
    }
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("policy_highlight_card")
      .assertIsDisplayed()
      .assertTextContains("Area-based delivery fee", substring = true)
    composeTestRule.onNodeWithText("PKR 250", substring = true).assertDoesNotExist()

    // Switch to FAQ tab
    composeTestRule.onNodeWithTag("policy_tab_faq").performClick()
    composeTestRule.waitForIdle()
    composeTestRule.onNodeWithTag("policy_faq_item_1")
      .assertIsDisplayed()
      .assertTextContains("Delivery charges vary by area and distance", substring = true)
    composeTestRule.onNodeWithText("PKR 250", substring = true).assertDoesNotExist()

    // Switch to Privacy tab and verify seller restriction
    composeTestRule.onNodeWithTag("policy_tab_privacy").performClick()
    composeTestRule.waitForIdle()
    composeTestRule.onNodeWithTag("policies_lazy_list")
      .performScrollToNode(hasTestTag("policy_support_card"))
    composeTestRule.onNodeWithText("jtbazar2423@gmail.com", substring = true).assertIsDisplayed()

    // Switch to Terms tab and verify terms cross links
    composeTestRule.onNodeWithTag("policy_tab_terms").performClick()
    composeTestRule.waitForIdle()
    composeTestRule.onNodeWithText("Marketplace terms", substring = true).assertIsDisplayed()
  }

  @Test
  fun returnsAndSupportScreensReflectUpdatedWebsitePoliciesAndContacts() {
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        JTBazarLocalizedContainer {
          ReturnsRefundsScreen(onBack = {}, onOpenPolicy = {})
        }
      }
    }
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("returns_policy_banner")
      .assertIsDisplayed()
      .assertTextContains("2 Calendar Days After Delivery", substring = true)
      .assertTextContains("Every request is reviewed by JTBazar and is not automatically approved", substring = true)
    composeTestRule.onNodeWithText("Return Guarantee", substring = true).assertDoesNotExist()
  }

  @Test
  fun customerSupportDisplaysOfficialJTBazarEmailAndPhone() {
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        JTBazarLocalizedContainer {
          CustomerSupportScreen(onBack = {}, onOpenPolicies = {})
        }
      }
    }
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("support_email_button")
      .assertIsDisplayed()
      .assertTextContains("jtbazar2423@gmail.com")
    composeTestRule.onNodeWithTag("support_phone_button")
      .assertIsDisplayed()
      .assertTextContains("+92 370 0822507")
    composeTestRule.onNodeWithText("support@jtbazar.pk", substring = true).assertDoesNotExist()
  }

  @Test
  fun accountScreenExposesAllFivePolicyEntryPoints() {
    var clickedPolicy: PolicySection? = null
    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        JTBazarLocalizedContainer {
          AccountScreen(
            onNavigateToLogin = {},
            onNavigateToRegister = {},
            onNavigateToProfile = {},
            onNavigateToOrders = {},
            onNavigateToAddresses = {},
            onNavigateToWishlist = {},
            onNavigateToNotifications = {},
            onNavigateToReturns = {},
            onNavigateToSupport = {},
            onNavigateToSettings = {},
            onNavigateToSecurity = {},
            onNavigateToBudget = {},
            onNavigateToVendorCenter = {},
            onNavigateToDriver = {},
            onCartClick = {},
            onOpenPolicy = { clickedPolicy = it }
          )
        }
      }
    }
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("menu_policy_shipping").performScrollTo().performClick()
    assertEquals(PolicySection.SHIPPING, clickedPolicy)

    composeTestRule.onNodeWithTag("menu_policy_returns").performScrollTo().performClick()
    assertEquals(PolicySection.RETURNS, clickedPolicy)

    composeTestRule.onNodeWithTag("menu_policy_faq").performScrollTo().performClick()
    assertEquals(PolicySection.FAQ, clickedPolicy)

    composeTestRule.onNodeWithTag("menu_policy_privacy").performScrollTo().performClick()
    assertEquals(PolicySection.PRIVACY, clickedPolicy)

    composeTestRule.onNodeWithTag("menu_policy_terms").performScrollTo().performClick()
    assertEquals(PolicySection.TERMS, clickedPolicy)
  }
}
