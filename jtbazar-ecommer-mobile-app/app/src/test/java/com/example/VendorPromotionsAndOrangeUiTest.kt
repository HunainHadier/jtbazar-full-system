package com.example

import android.content.Context
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.printToString
import androidx.test.core.app.ApplicationProvider
import coil.Coil
import coil.ImageLoader
import coil.decode.DataSource
import coil.request.SuccessResult
import com.example.data.model.Product
import com.example.data.model.ShopRecord
import com.example.data.repository.BannerPlacement
import com.example.data.repository.CampaignPopupManager
import com.example.data.repository.MarketplaceRepository
import com.example.data.repository.PromotionCampaignFilter
import com.example.data.repository.VendorShopBannerPlacement
import com.example.data.supabase.SupabaseApiService
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseConfig
import com.example.data.supabase.SupabasePromotionDto
import com.example.data.supabase.SupabaseSession
import com.example.data.supabase.SupabaseUser
import com.example.data.supabase.VendorPromotionRecord
import com.example.data.supabase.VendorService
import com.example.localization.AppLanguage
import com.example.localization.AppLanguageManager
import com.example.ui.screens.PublicShopDetailScreen
import com.example.ui.screens.VendorMoreMenuContent
import com.example.ui.screens.VendorOverviewContent
import com.example.ui.screens.VendorOverviewUiState
import com.example.ui.screens.VendorPromotionsContent
import com.example.ui.screens.VendorSectionState
import com.example.ui.theme.JTBazarTheme
import com.example.ui.theme.VendorCenterTheme
import com.example.ui.theme.VendorColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w411dp-h891dp")
@OptIn(ExperimentalCoroutinesApi::class)
class VendorPromotionsAndOrangeUiTest {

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

  private val activeServers = mutableListOf<ServerSocket>()

  @Before
  fun setUp() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val fakeLoader = ImageLoader.Builder(context)
      .dispatcher(Dispatchers.Main.immediate)
      .components {
        add(coil.intercept.Interceptor { chain ->
          val bitmap = Bitmap.createBitmap(1200, 400, Bitmap.Config.ARGB_8888)
          SuccessResult(
            drawable = BitmapDrawable(context.resources, bitmap),
            request = chain.request,
            dataSource = DataSource.MEMORY
          )
        })
      }
      .build()
    Coil.setImageLoader(fakeLoader)
    AppLanguageManager.setLanguageForTest(AppLanguage.ENGLISH)
  }

  @After
  fun tearDown() {
    activeServers.forEach { runCatching { it.close() } }
    activeServers.clear()
    SupabaseConfig.projectUrlOverride = null
    SupabaseClient.storageUrlOverride = null
    SupabaseClient.clearSession()
    SupabaseApiService.clearCaches()
    MarketplaceRepository.setShopsForTest(emptyList())
    AppLanguageManager.setLanguageForTest(AppLanguage.ENGLISH)
    Coil.reset()
  }

  private data class CapturedHttp(
    val method: String,
    val target: String,
    val headers: Map<String, String>,
    val body: String
  )

  private fun startStubServer(
    handler: (method: String, target: String, headers: Map<String, String>, body: String) -> Pair<Int, String>
  ): Pair<ServerSocket, CopyOnWriteArrayList<CapturedHttp>> {
    val server = ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"))
    activeServers.add(server)
    val captured = CopyOnWriteArrayList<CapturedHttp>()
    val ready = CountDownLatch(1)

    thread(isDaemon = true) {
      ready.countDown()
      while (!server.isClosed) {
        try {
          val socket = server.accept()
          thread(isDaemon = true) {
            socket.use { s ->
              val input = BufferedInputStream(s.getInputStream())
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
              if (rawHeaders.isBlank()) return@use
              val lines = rawHeaders.split("\r\n").filter { it.isNotEmpty() }
              val parts = lines.firstOrNull()?.split(" ") ?: emptyList()
              val method = parts.getOrElse(0) { "" }
              val target = parts.getOrElse(1) { "" }
              val headerMap = lines.drop(1).mapNotNull { line ->
                val idx = line.indexOf(':')
                if (idx <= 0) null
                else line.substring(0, idx).trim().lowercase() to line.substring(idx + 1).trim()
              }.toMap()
              val contentLength = headerMap["content-length"]?.toIntOrNull() ?: 0

              val bodyBuf = ByteArray(contentLength)
              var readTotal = 0
              while (readTotal < contentLength) {
                val n = input.read(bodyBuf, readTotal, contentLength - readTotal)
                if (n <= 0) break
                readTotal += n
              }
              val bodyStr = String(bodyBuf, 0, readTotal, Charsets.UTF_8)
              captured.add(CapturedHttp(method = method, target = target, headers = headerMap, body = bodyStr))

              val (statusCode, responseBody) = handler(method, target, headerMap, bodyStr)
              val respBytes = responseBody.toByteArray(Charsets.UTF_8)
              val statusText = when {
                statusCode in 200..299 -> "OK"
                statusCode == 403 -> "Forbidden"
                else -> "Bad Request"
              }
              val httpResp = "HTTP/1.1 $statusCode $statusText\r\n" +
                "Content-Type: application/json\r\n" +
                "Content-Length: ${respBytes.size}\r\n" +
                "Connection: close\r\n\r\n"
              s.getOutputStream().write(httpResp.toByteArray(Charsets.UTF_8))
              s.getOutputStream().write(respBytes)
              s.getOutputStream().flush()
            }
          }
        } catch (_: Exception) {
          if (server.isClosed) break
        }
      }
    }
    ready.await(2, TimeUnit.SECONDS)
    return server to captured
  }

  private fun seedVendorSession() {
    SupabaseClient.setSession(
      SupabaseSession(
        accessToken = "vendor-jwt-token",
        refreshToken = "refresh-token",
        user = SupabaseUser(id = "vendor-user-1", email = "seller@jtbazar.pk", fullName = "Multan Crafts")
      )
    )
  }

  @Test
  fun orangeVendorThemeTokensOverviewPromotionsCardAndMoreMenuWorkWithoutShopOpenCloseControl() {
    assertEquals(Color(0xFFEA580C), VendorColors.PrimaryOrange)
    assertEquals(Color(0xFFC2410C), VendorColors.PrimaryOrangeDark)
    assertEquals(Color(0xFFFFFBF8), VendorColors.Background)

    var openedPromotionsFromOverview = false
    var openedPromotionsFromMore = false
    val showMore = mutableStateOf(false)

    composeTestRule.setContent {
      VendorCenterTheme {
        if (!showMore.value) {
          VendorOverviewContent(
            uiState = VendorOverviewUiState(
              shopName = "Multan Orange Crafts",
              isSellerActive = true,
              totalListings = 8,
              totalOrdersCount = 4,
              itemsToPrepareCount = 2,
              promotionsCount = 3,
              recentProductsState = VendorSectionState.Empty
            ),
            onRefresh = {},
            onAddProduct = {},
            onViewAllProducts = {},
            onOpenProductDetails = {},
            onOpenPromotions = { openedPromotionsFromOverview = true }
          )
        } else {
          VendorMoreMenuContent(
            shopName = "Multan Orange Crafts",
            accountEmail = "seller@jtbazar.pk",
            promotionsCount = 3,
            onOpenPromotions = { openedPromotionsFromMore = true },
            onOpenCasesSupport = {},
            onOpenShopSettings = {},
            onOpenAdvancedTools = {}
          )
        }
      }
    }

    composeTestRule.waitForIdle()
    composeTestRule.onNodeWithTag("vendor_overview_hero_card").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_overview_list")
      .performScrollToNode(hasTestTag("vendor_dashboard_promotions_card"))
    composeTestRule.onNodeWithTag("vendor_dashboard_promotions_card").assertIsDisplayed().performClick()
    assertTrue(openedPromotionsFromOverview)

    // Rejected Shop Open/Close control must remain absent from Vendor Overview
    assertTrue(composeTestRule.onAllNodesWithTag("vendor_overview_shop_open_card").fetchSemanticsNodes().isEmpty())
    assertTrue(composeTestRule.onAllNodesWithTag("vendor_overview_shop_open_switch").fetchSemanticsNodes().isEmpty())

    showMore.value = true
    composeTestRule.waitForIdle()
    composeTestRule.onNodeWithTag("vendor_more_hero_card").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_more_promotions").assertIsDisplayed().performClick()
    assertTrue(openedPromotionsFromMore)
  }

  @Test
  fun vendorPromotionValidationMimeSizeAndEnforcedPayloadMatchWebsiteContract() {
    assertEquals(5 * 1024 * 1024, VendorService.MAX_PROMOTION_IMAGE_BYTES)
    assertEquals(2, VendorService.MAX_PROMOTION_IMAGES)

    // Valid MIME types
    assertEquals("image/jpeg", VendorService.validatePromotionBannerUpload(ByteArray(128) { 1 }, "image/jpg"))
    assertEquals("image/png", VendorService.validatePromotionBannerUpload(ByteArray(128) { 1 }, "image/png"))
    assertEquals("image/webp", VendorService.validatePromotionBannerUpload(ByteArray(128) { 1 }, "image/webp"))
    assertEquals("image/avif", VendorService.validatePromotionBannerUpload(ByteArray(128) { 1 }, "image/avif"))

    // Rejects invalid MIME, empty bytes, and >5 MB bytes
    assertTrue(runCatching { VendorService.validatePromotionBannerUpload(ByteArray(0), "image/jpeg") }.isFailure)
    assertTrue(
      runCatching {
        VendorService.validatePromotionBannerUpload(ByteArray(VendorService.MAX_PROMOTION_IMAGE_BYTES + 1), "image/jpeg")
      }.isFailure
    )
    assertTrue(runCatching { VendorService.validatePromotionBannerUpload(ByteArray(128) { 1 }, "image/gif") }.isFailure)

    // Rejects 0 images or >2 images in payload
    assertTrue(
      runCatching {
        VendorService.buildVendorPromotionPayload(
          sellerId = "seller-1",
          title = "Eid Sale",
          description = "",
          placement = VendorShopBannerPlacement.SHOP_TOP,
          imageUrls = emptyList(),
          ctaText = "",
          ctaDestination = ""
        )
      }.isFailure
    )
    assertTrue(
      runCatching {
        VendorService.buildVendorPromotionPayload(
          sellerId = "seller-1",
          title = "Eid Sale",
          description = "",
          placement = VendorShopBannerPlacement.SHOP_TOP,
          imageUrls = listOf(
            "https://cdn.example.com/1.jpg",
            "https://cdn.example.com/2.jpg",
            "https://cdn.example.com/3.jpg"
          ),
          ctaText = "",
          ctaDestination = ""
        )
      }.isFailure
    )

    // Enforces exact vendor campaign defaults matching Web Vendor Dashboard
    val payload = VendorService.buildVendorPromotionPayload(
      sellerId = "seller-1",
      title = "Winter Craft Drop",
      description = "Up to 25% off handmade ceramics",
      placement = VendorShopBannerPlacement.BEFORE_PRODUCTS,
      imageUrls = listOf(
        "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/shop-images/vendor-user-1/promotions/1.webp",
        "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/shop-images/vendor-user-1/promotions/2.webp"
      ),
      ctaText = "Explore Now",
      ctaDestination = "/shops/multan-craft",
      couponCode = "CRAFT10",
      discountPercent = 10.0,
      startDate = "2026-01-01",
      endDate = "2026-02-01"
    )

    assertEquals("seller-1", payload.getString("seller_id"))
    assertFalse(payload.getBoolean("is_platform_wide"))
    assertEquals("pending_review", payload.getString("status"))
    assertEquals("website", payload.getString("target_platform"))
    assertEquals("banner", payload.getString("campaign_type"))
    assertFalse(payload.getBoolean("show_on_launch"))
    assertTrue(payload.getBoolean("is_active"))
    assertEquals("shop_before_products", payload.getString("display_position"))
    assertEquals("CRAFT10", payload.getString("coupon_code"))
    assertEquals(10.0, payload.getDouble("discount_percent"), 0.0001)
    assertEquals("2026-01-01", payload.getString("start_date"))
    assertEquals("2026-02-01", payload.getString("end_date"))
    assertEquals(2, payload.getJSONArray("banner_image_urls").length())
    assertEquals(
      "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/shop-images/vendor-user-1/promotions/1.webp",
      payload.getString("banner_image_url")
    )

    // Rejects out-of-range discounts and invalid schedule order.
    assertTrue(
      runCatching {
        VendorService.buildVendorPromotionPayload(
          sellerId = "seller-1",
          title = "Winter Craft Drop",
          description = "",
          placement = VendorShopBannerPlacement.SHOP_TOP,
          imageUrls = listOf("https://cdn.example.com/1.jpg"),
          ctaText = "",
          ctaDestination = "",
          discountPercent = 150.0
        )
      }.isFailure
    )
    assertTrue(
      runCatching {
        VendorService.buildVendorPromotionPayload(
          sellerId = "seller-1",
          title = "Winter Craft Drop",
          description = "",
          placement = VendorShopBannerPlacement.SHOP_TOP,
          imageUrls = listOf("https://cdn.example.com/1.jpg"),
          ctaText = "",
          ctaDestination = "",
          startDate = "2026-03-01",
          endDate = "2026-02-01"
        )
      }.isFailure
    )
  }

  @Test
  fun vendorPromotionEditorRestrictsPlacementsToThreeOptionsMaxTwoImagesAndRendersLivePreview() {
    val draftTitle = mutableStateOf("")
    val draftImages = mutableStateOf(listOf("https://cdn.example.com/banner-1.jpg"))

    composeTestRule.setContent {
      VendorCenterTheme {
        VendorPromotionsContent(
          promotions = emptyList(),
          loading = false,
          saving = false,
          deleting = false,
          uploadingImage = false,
          uploadProgress = 0f,
          errorMessage = "",
          infoMessage = "",
          editorOpen = true,
          isEditing = false,
          draftSellerId = "seller-1",
          draftTitle = draftTitle.value,
          draftDescription = "Fresh collection",
          draftPlacement = VendorShopBannerPlacement.SHOP_TOP,
          draftCtaText = "Shop Now",
          draftCtaDestination = "shops",
          draftImageUrls = draftImages.value,
          deleteCandidate = null,
          onRefresh = {},
          onOpenCreate = {},
          onOpenEdit = {},
          onDismissAlert = {},
          onTitleChange = { draftTitle.value = it },
          onDescriptionChange = {},
          onPlacementChange = {},
          onCtaTextChange = {},
          onCtaDestinationChange = {},
          onPickAddImage = {},
          onPickReplaceImage = {},
          onRemoveImageAt = {},
          onCancelEditor = {},
          onSubmitEditor = {},
          onRequestDelete = {},
          onCancelDelete = {},
          onConfirmDelete = {}
        )
      }
    }

    composeTestRule.waitForIdle()
    // 1. Strictly only the 3 shop placements exist; homepage placements do not
    assertEquals(3, VendorShopBannerPlacement.entries.size)
    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_placement_shop_top"))
    composeTestRule.onNodeWithTag("vendor_promo_placement_shop_top").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_placement_before_products").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_placement_after_products").assertIsDisplayed()
    assertTrue(composeTestRule.onAllNodesWithText("Hero Banner", substring = true).fetchSemanticsNodes().isEmpty())
    assertTrue(composeTestRule.onAllNodesWithText("Become a Seller", substring = true).fetchSemanticsNodes().isEmpty())

    // 2. With 1 image, Add button is shown and Submit is disabled until title >= 2 chars
    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_add_image_button"))
    composeTestRule.onNodeWithTag("vendor_promo_add_image_button").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_submit_button"))
    composeTestRule.onNodeWithTag("vendor_promo_submit_button").assertIsNotEnabled()

    // 3. Adding 2nd image hides Add button, shows Replace & Remove on both slots, shows Live Preview with 2 dots, and valid title enables Submit
    draftTitle.value = "Grand Opening Sale"
    draftImages.value = listOf(
      "https://cdn.example.com/banner-1.jpg",
      "https://cdn.example.com/banner-2.jpg"
    )
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_uploaded_slot_1"))
    composeTestRule.onNodeWithTag("vendor_promo_replace_image_0").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_remove_image_0").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_replace_image_1").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_remove_image_1").assertIsDisplayed()
    assertTrue(composeTestRule.onAllNodesWithTag("vendor_promo_add_image_button").fetchSemanticsNodes().isEmpty())

    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_live_preview"))
    composeTestRule.onNodeWithTag("vendor_promo_live_preview").assertIsDisplayed()
    composeTestRule.onNodeWithTag("promo_banner_dots_draft_preview", useUnmergedTree = true)
      .assertIsDisplayed()

    composeTestRule.onNodeWithTag("vendor_promotion_editor")
      .performScrollToNode(hasTestTag("vendor_promo_submit_button"))
    composeTestRule.onNodeWithTag("vendor_promo_submit_button").assertIsEnabled()
  }

  @Test
  fun promotionIsolationAndCustomerShopDetailRendersApprovedVendorBannersAcrossThreePlacements() {
    val ownTopPromo = SupabasePromotionDto(
      id = "promo-top",
      title = "Shop Top Banner",
      description = "Limited time top offer",
      bannerImageUrl = "https://cdn.example.com/top-1.jpg",
      bannerImageUrls = listOf("https://cdn.example.com/top-1.jpg", "https://cdn.example.com/top-2.jpg"),
      ctaText = "Shop Deals",
      ctaDestination = "budget",
      displayPosition = "shop_top",
      priority = 10,
      targetPlatform = "website",
      campaignType = "banner",
      showOnLaunch = false,
      status = "approved",
      isActive = true,
      sellerId = "seller-shop-1",
      isPlatformWide = false
    )
    val ownBeforePromo = ownTopPromo.copy(
      id = "promo-before",
      title = "Before Products Banner",
      displayPosition = "before_products",
      bannerImageUrls = listOf("https://cdn.example.com/before-1.jpg"),
      bannerImageUrl = "https://cdn.example.com/before-1.jpg"
    )
    val ownAfterPromo = ownTopPromo.copy(
      id = "promo-after",
      title = "After Products Banner",
      displayPosition = "after_products",
      bannerImageUrls = listOf("https://cdn.example.com/after-1.jpg"),
      bannerImageUrl = "https://cdn.example.com/after-1.jpg"
    )
    val otherSellerPromo = ownTopPromo.copy(
      id = "promo-other",
      sellerId = "seller-other-999"
    )
    val pendingOwnPromo = ownTopPromo.copy(
      id = "promo-pending",
      status = "pending_review"
    )
    val allMixed = listOf(ownTopPromo, ownBeforePromo, ownAfterPromo, otherSellerPromo, pendingOwnPromo)

    // 1. Vendor promotions must NEVER leak onto Homepage placements or Launch Popups
    assertTrue(
      PromotionCampaignFilter.filterForPlacement(
        promotions = listOf(ownTopPromo.copy(displayPosition = "hero_banner")),
        placement = BannerPlacement.HERO_BANNER
      ).isEmpty()
    )
    CampaignPopupManager.evaluateLaunchCampaign(
      promotions = listOf(ownTopPromo.copy(showOnLaunch = true))
    )
    assertNull(CampaignPopupManager.activePopupCampaign.value)

    // 2. Vendor shop filter matches only approved own promos even with target_platform="website"
    val filteredTop = PromotionCampaignFilter.filterForVendorShop(
      promotions = allMixed,
      sellerId = "seller-shop-1",
      placement = VendorShopBannerPlacement.SHOP_TOP
    )
    assertEquals(listOf("promo-top"), filteredTop.map { it.id })

    // 3. Render PublicShopDetailScreen backed by local stub server returning approved promotions
    val (server, captured) = startStubServer { _, target, _, _ ->
      when {
        target.contains("/rest/v1/promotions") -> 200 to JSONArray().apply {
          put(JSONObject().put("id", "promo-top").put("seller_id", "seller-shop-1").put("is_platform_wide", false)
            .put("title", "Shop Top Banner").put("display_position", "shop_top").put("target_platform", "website")
            .put("campaign_type", "banner").put("status", "approved").put("is_active", true)
            .put("banner_image_url", "https://cdn.example.com/top-1.jpg")
            .put("banner_image_urls", JSONArray(listOf("https://cdn.example.com/top-1.jpg", "https://cdn.example.com/top-2.jpg")))
            .put("cta_text", "Shop Deals").put("cta_destination", "budget"))
          put(JSONObject().put("id", "promo-before").put("seller_id", "seller-shop-1").put("is_platform_wide", false)
            .put("title", "Before Products").put("display_position", "before_products").put("target_platform", "website")
            .put("campaign_type", "banner").put("status", "approved").put("is_active", true)
            .put("banner_image_url", "https://cdn.example.com/before-1.jpg")
            .put("banner_image_urls", JSONArray(listOf("https://cdn.example.com/before-1.jpg"))))
          put(JSONObject().put("id", "promo-after").put("seller_id", "seller-shop-1").put("is_platform_wide", false)
            .put("title", "After Products").put("display_position", "after_products").put("target_platform", "website")
            .put("campaign_type", "banner").put("status", "approved").put("is_active", true)
            .put("banner_image_url", "https://cdn.example.com/after-1.jpg")
            .put("banner_image_urls", JSONArray(listOf("https://cdn.example.com/after-1.jpg"))))
        }.toString()
        target.contains("/rest/v1/rpc/get_public_shop_schedule") -> 200 to """{"seller_id":"seller-shop-1","shop_is_open":true}"""
        target.contains("/rest/v1/products?") -> 200 to JSONArray().put(
          JSONObject()
            .put("id", "prod-s-1")
            .put("seller_id", "seller-shop-1")
            .put("name", "Copper Jug")
            .put("price", 2400)
            .put("publication_status", "published")
            .put("moderation_status", "approved")
        ).toString()
        target.contains("/rest/v1/rpc/get_public_inventory") -> 200 to JSONArray().put(
          JSONObject().put("product_id", "prod-s-1").put("quantity", 8).put("in_stock", true)
        ).toString()
        else -> 200 to "[]"
      }
    }
    SupabaseConfig.projectUrlOverride = "http://127.0.0.1:${server.localPort}"

    composeTestRule.setContent {
      JTBazarTheme(darkTheme = false) {
        PublicShopDetailScreen(
          shop = ShopRecord(id = "seller-shop-1", name = "Multan Copper", city = "Multan", isVerified = true, shopIsOpen = true),
          fallbackProducts = listOf(
            Product(
              id = "prod-s-1",
              title = "Copper Jug",
              vendor = "Multan Copper",
              sellerId = "seller-shop-1",
              category = "Crafts",
              price = 2400,
              originalPrice = 2400,
              discountPercent = 0,
              rating = 4.9,
              reviewCount = 5,
              availabilityKnown = true,
              isAvailable = true
            )
          ),
          onBack = {},
          onProductClick = {},
          statusRefreshIntervalMs = 60_000L
        )
      }
    }

    composeTestRule.waitUntil(timeoutMillis = 10_000L) {
      captured.any { it.target.contains("/rest/v1/promotions") } &&
        composeTestRule.onAllNodesWithTag("shop_promo_placement_shop_top").fetchSemanticsNodes().isNotEmpty()
    }

    composeTestRule.onNodeWithTag("public_shop_detail_list")
      .performScrollToNode(hasTestTag("shop_promo_placement_shop_top"))
    composeTestRule.onNodeWithTag("shop_promo_placement_shop_top").assertIsDisplayed()
    composeTestRule.onNodeWithTag("promo_banner_dots_promo-top", useUnmergedTree = true)
      .assertIsDisplayed()

    composeTestRule.onNodeWithTag("public_shop_detail_list")
      .performScrollToNode(hasTestTag("shop_promo_placement_before_products"))
    composeTestRule.onNodeWithTag("shop_promo_placement_before_products").assertIsDisplayed()

    composeTestRule.onNodeWithTag("public_shop_detail_list")
      .performScrollToNode(hasTestTag("shop_promo_placement_after_products"))
    composeTestRule.onNodeWithTag("shop_promo_placement_after_products").assertIsDisplayed()
  }

  @Test
  fun uploadAndPermanentDeleteRemovesDbRowFirstThenStorageImagesAndProtectsOwnership() = runBlocking {
    seedVendorSession()

    // 1. Path extraction guards against cross-user / non-shop-images URLs
    assertEquals(
      "vendor-user-1/promotions/banner1.webp",
      VendorService.extractOwnShopImagePath(
        "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/shop-images/vendor-user-1/promotions/banner1.webp",
        "vendor-user-1"
      )
    )
    assertNull(
      VendorService.extractOwnShopImagePath(
        "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/shop-images/other-user/promotions/banner1.webp",
        "vendor-user-1"
      )
    )
    assertNull(
      VendorService.extractOwnShopImagePath(
        "https://xrrhbnnzjqkqnqdvayjw.supabase.co/storage/v1/object/public/product-images/vendor-user-1/promotions/banner1.webp",
        "vendor-user-1"
      )
    )

    var dbDeleteMode = "success" // "success", "denied_empty", "storage_fail"
    val (server, captured) = startStubServer { method, target, _, _ ->
      when {
        method == "GET" && target.contains("/rest/v1/seller_profiles") -> 200 to JSONArray().put(
          JSONObject().put("id", "seller-own-1").put("status", "approved").put("shop_name", "Multan Copper")
        ).toString()
        method == "POST" && target.startsWith("/storage/v1/object/shop-images/") ->
          200 to """{"Key":"$target"}"""
        method == "DELETE" && target.startsWith("/rest/v1/promotions?") -> when (dbDeleteMode) {
          "denied_empty" -> 200 to "[]"
          else -> 200 to JSONArray().put(
            JSONObject()
              .put("id", "promo-del-1")
              .put("seller_id", "seller-own-1")
              .put("is_platform_wide", false)
              .put("title", "Flash Banner")
              .put("display_position", "shop_top")
              .put("banner_image_url", "http://127.0.0.1/storage/v1/object/public/shop-images/vendor-user-1/promotions/b1.jpg")
              .put(
                "banner_image_urls",
                JSONArray(
                  listOf(
                    "http://127.0.0.1/storage/v1/object/public/shop-images/vendor-user-1/promotions/b1.jpg",
                    "http://127.0.0.1/storage/v1/object/public/shop-images/vendor-user-1/promotions/b2.png"
                  )
                )
              )
          ).toString()
        }
        method == "DELETE" && target.startsWith("/storage/v1/object/shop-images/") ->
          if (dbDeleteMode == "storage_fail") 500 to """{"error":"storage failure"}""" else 200 to """{"message":"deleted"}"""
        else -> 200 to "[]"
      }
    }

    val baseUrl = "http://127.0.0.1:${server.localPort}"
    SupabaseConfig.projectUrlOverride = baseUrl
    SupabaseClient.storageUrlOverride = "$baseUrl/storage/v1"

    // 2. Upload reports real progress up to 1f and stores under shop-images/${user.id}/promotions/
    val progressValues = CopyOnWriteArrayList<Float>()
    val uploadedUrl = VendorService.uploadPromotionBannerImage(
      bytes = ByteArray(16 * 1024) { 7 },
      mime = "image/jpeg",
      onProgress = { progressValues.add(it) }
    )
    assertTrue(progressValues.isNotEmpty())
    assertEquals(1f, progressValues.last(), 0.01f)
    assertTrue(uploadedUrl.contains("/storage/v1/object/public/shop-images/vendor-user-1/promotions/"))

    val promoRecord = VendorPromotionRecord(
      id = "promo-del-1",
      sellerId = "seller-own-1",
      title = "Flash Banner",
      description = "",
      bannerImageUrl = "$baseUrl/storage/v1/object/public/shop-images/vendor-user-1/promotions/b1.jpg",
      bannerImageUrls = listOf(
        "$baseUrl/storage/v1/object/public/shop-images/vendor-user-1/promotions/b1.jpg",
        "$baseUrl/storage/v1/object/public/shop-images/vendor-user-1/promotions/b2.png"
      ),
      ctaText = "",
      ctaDestination = "",
      displayPosition = VendorShopBannerPlacement.SHOP_TOP,
      status = "approved",
      isActive = true,
      isPlatformWide = false
    )

    // 3. If DB delete returns empty / denied -> throws and NEVER deletes storage objects
    dbDeleteMode = "denied_empty"
    captured.clear()
    val deniedResult = runCatching { VendorService.deleteOwnPromotion(promoRecord) }
    assertTrue(deniedResult.isFailure)
    assertTrue(captured.none { it.method == "DELETE" && it.target.startsWith("/storage/v1/object/shop-images/") })

    // 4. Success: DB DELETE (Prefer: return=representation) precedes BOTH storage object DELETEs
    dbDeleteMode = "success"
    captured.clear()
    VendorService.deleteOwnPromotion(promoRecord)
    val deleteOps = captured.filter { it.method == "DELETE" }
    assertEquals(3, deleteOps.size)
    assertTrue(deleteOps[0].target.contains("/rest/v1/promotions?"))
    assertTrue(deleteOps[0].target.contains("id=eq.promo-del-1"))
    assertTrue(deleteOps[0].target.contains("seller_id=eq.seller-own-1"))
    assertTrue(deleteOps[0].target.contains("is_platform_wide=eq.false"))
    assertEquals("return=representation", deleteOps[0].headers["prefer"])
    assertTrue(deleteOps.drop(1).any { it.target.endsWith("/storage/v1/object/shop-images/vendor-user-1/promotions/b1.jpg") })
    assertTrue(deleteOps.drop(1).any { it.target.endsWith("/storage/v1/object/public/shop-images/vendor-user-1/promotions/b2.png").not() && it.target.endsWith("/storage/v1/object/shop-images/vendor-user-1/promotions/b2.png") })

    // 5. Storage failure surfaces cleanly (never swallowed silently)
    dbDeleteMode = "storage_fail"
    val storageFail = runCatching { VendorService.deleteOwnPromotion(promoRecord) }
    assertTrue(storageFail.isFailure)
    assertTrue(storageFail.exceptionOrNull() is IOException)
  }

  @Test
  fun permanentDeleteDialogOpensAndConfirmsFromVendorPromotionsList() {
    val promo = VendorPromotionRecord(
      id = "promo-ui-1",
      sellerId = "seller-own-1",
      title = "Weekend Mega Banner",
      description = "Shop exclusive crafts",
      bannerImageUrl = "https://cdn.example.com/u1.jpg",
      bannerImageUrls = listOf("https://cdn.example.com/u1.jpg", "https://cdn.example.com/u2.jpg"),
      ctaText = "Shop",
      ctaDestination = "shops",
      displayPosition = VendorShopBannerPlacement.SHOP_TOP,
      status = "pending_review",
      isActive = true,
      isPlatformWide = false
    )
    val deleteTarget = mutableStateOf<VendorPromotionRecord?>(null)
    var confirmedDeleteId: String? = null

    composeTestRule.setContent {
      VendorCenterTheme {
        VendorPromotionsContent(
          promotions = listOf(promo),
          loading = false,
          saving = false,
          deleting = false,
          uploadingImage = false,
          uploadProgress = 0f,
          errorMessage = "",
          infoMessage = "",
          editorOpen = false,
          isEditing = false,
          draftSellerId = "seller-own-1",
          draftTitle = "",
          draftDescription = "",
          draftPlacement = VendorShopBannerPlacement.SHOP_TOP,
          draftCtaText = "",
          draftCtaDestination = "",
          draftImageUrls = emptyList(),
          deleteCandidate = deleteTarget.value,
          onRefresh = {},
          onOpenCreate = {},
          onOpenEdit = {},
          onDismissAlert = {},
          onTitleChange = {},
          onDescriptionChange = {},
          onPlacementChange = {},
          onCtaTextChange = {},
          onCtaDestinationChange = {},
          onPickAddImage = {},
          onPickReplaceImage = {},
          onRemoveImageAt = {},
          onCancelEditor = {},
          onSubmitEditor = {},
          onRequestDelete = { deleteTarget.value = it },
          onCancelDelete = { deleteTarget.value = null },
          onConfirmDelete = { confirmedDeleteId = it.id }
        )
      }
    }

    composeTestRule.onNodeWithTag("vendor_promotions_list")
      .performScrollToNode(hasTestTag("vendor_promo_delete_promo-ui-1"))
    composeTestRule.onNodeWithTag("vendor_promo_delete_promo-ui-1").performClick()
    composeTestRule.waitForIdle()

    composeTestRule.onNodeWithTag("vendor_promo_delete_dialog").assertIsDisplayed()
    composeTestRule.onNodeWithTag("vendor_promo_delete_confirm_button").assertIsDisplayed().performClick()
    composeTestRule.waitForIdle()
    assertEquals("promo-ui-1", confirmedDeleteId)
  }
}
