package com.example

import com.example.data.model.DeliveryAddress
import com.example.data.model.Product
import com.example.data.repository.MarketplaceRepository
import com.example.data.repository.MarketplaceRepository.DeliveryFeeQuoteState
import com.example.data.supabase.SupabaseClient
import com.example.data.supabase.SupabaseConfig
import com.example.data.supabase.SupabaseSession
import com.example.data.supabase.SupabaseUser
import com.example.ui.screens.canPlaceCheckoutOrder
import com.example.ui.screens.computeCartTotal
import com.example.ui.screens.computeCheckoutGrandTotal
import com.example.ui.screens.isDeliveryFeeConfirmed
import com.example.ui.screens.isPakistanCheckoutCoordinate
import com.example.ui.screens.isStockChangeCheckoutError
import com.example.ui.screens.roundCheckoutCoordinate
import com.example.ui.screens.shouldAutoFillCheckoutAddress
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.BeforeClass
import org.junit.Test
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

@OptIn(ExperimentalCoroutinesApi::class)
class CartCheckoutLocationDeliveryTest {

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

  private class StubSupabaseServer(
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
                  body = bodyBytes.toString(Charsets.UTF_8.name())
                )
                recordedRequests.add(req)

                val resp = handler(req)
                val statusText = when (resp.code) {
                  200 -> "OK"
                  400 -> "Bad Request"
                  404 -> "Not Found"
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

  private val sampleProductId = "11111111-1111-4111-8111-111111111111"
  private val sampleUserId = "22222222-2222-4222-8222-222222222222"
  private val sampleOrderId = "33333333-3333-4333-8333-333333333333"

  private val sampleProduct = Product(
    id = sampleProductId,
    title = "Multani Blue Pottery Bowl",
    vendor = "Multan Artisan Studio",
    category = "Crafts",
    price = 1500,
    originalPrice = 1800,
    discountPercent = 16,
    rating = 4.9,
    reviewCount = 12,
    availabilityKnown = true,
    isAvailable = true
  )

  private val sampleAddress = DeliveryAddress(
    id = "addr_1",
    name = "Ayesha Khan",
    phone = "03001234567",
    addressLine = "House 14, Street 6",
    area = "Model Town",
    city = "Lahore",
    province = "Punjab",
    isDefault = true
  )

  @Before
  fun setUp() {
    MarketplaceRepository.clearCart()
    MarketplaceRepository.clearDeliveryFeeQuote()
    SupabaseClient.clearSession()
  }

  @After
  fun tearDown() {
    SupabaseConfig.projectUrlOverride = null
    MarketplaceRepository.clearCart()
    MarketplaceRepository.clearDeliveryFeeQuote()
    SupabaseClient.clearSession()
  }

  @Test
  fun cartTotalIncludesOnlyProductsAndDiscountsNotDelivery() {
    assertEquals(3000, computeCartTotal(subtotal = 3000, discountAmount = 0))
    assertEquals(2550, computeCartTotal(subtotal = 3000, discountAmount = 450))
    assertEquals(0, computeCartTotal(subtotal = 200, discountAmount = 500))
  }

  @Test
  fun checkoutGrandTotalAddsDeliveryFeeOnlyWhenConfirmed() {
    assertEquals(2550, computeCheckoutGrandTotal(subtotal = 3000, discountAmount = 450, deliveryFee = null))
    assertEquals(2790, computeCheckoutGrandTotal(subtotal = 3000, discountAmount = 450, deliveryFee = 240))
    assertEquals(2550, computeCheckoutGrandTotal(subtotal = 3000, discountAmount = 450, deliveryFee = 0))
  }

  @Test
  fun orderPlacementGateAllowsManualAddressWithoutLocationPin() {
    val serviceableQuote = DeliveryFeeQuoteState.Quoted(
      deliveryFee = 240,
      distanceKm = 6.2,
      isServiceable = true
    )
    val unserviceableQuote = DeliveryFeeQuoteState.Quoted(
      deliveryFee = 0,
      distanceKm = 42.0,
      isServiceable = false,
      message = "Out of range"
    )

    assertFalse(isDeliveryFeeConfirmed(null, null, false, serviceableQuote))
    assertFalse(isDeliveryFeeConfirmed(31.52, 74.35, false, serviceableQuote))
    assertFalse(isDeliveryFeeConfirmed(31.52, 74.35, true, DeliveryFeeQuoteState.Idle))
    assertFalse(isDeliveryFeeConfirmed(31.52, 74.35, true, DeliveryFeeQuoteState.Loading))
    assertFalse(isDeliveryFeeConfirmed(31.52, 74.35, true, DeliveryFeeQuoteState.Unavailable("Error")))
    assertFalse(isDeliveryFeeConfirmed(31.52, 74.35, true, unserviceableQuote))
    assertTrue(isDeliveryFeeConfirmed(31.52, 74.35, true, serviceableQuote))

    assertTrue(
      "A complete manual address must be enough to place the order",
      canPlaceCheckoutOrder(
        isPlacingOrder = false,
        recipientName = "Ayesha Khan",
        recipientPhone = "03001234567",
        city = "Lahore",
        streetAddress = "House 14",
        deliveryLat = null,
        deliveryLng = null,
        isPinConfirmed = false,
        quoteState = DeliveryFeeQuoteState.Unavailable("Quote unavailable")
      )
    )
    assertTrue(
      canPlaceCheckoutOrder(
        isPlacingOrder = false,
        recipientName = "Ayesha Khan",
        recipientPhone = "03001234567",
        city = "Lahore",
        streetAddress = "House 14",
        deliveryLat = 31.5204,
        deliveryLng = 74.3587,
        isPinConfirmed = true,
        quoteState = serviceableQuote
      )
    )
  }

  @Test
  fun checkoutGateHonorsCodLineLimitAndUnavailableItems() {
    val baseArgs = {
      canPlaceCheckoutOrder(
        isPlacingOrder = false,
        recipientName = "Ayesha Khan",
        recipientPhone = "03001234567",
        city = "Lahore",
        streetAddress = "House 14"
      )
    }
    assertTrue(baseArgs())
    assertFalse(canPlaceCheckoutOrder(
      isPlacingOrder = false,
      recipientName = "Ayesha Khan",
      recipientPhone = "03001234567",
      city = "Lahore",
      streetAddress = "House 14",
      codEnabled = false
    ))
    assertFalse(canPlaceCheckoutOrder(
      isPlacingOrder = false,
      recipientName = "Ayesha Khan",
      recipientPhone = "03001234567",
      city = "Lahore",
      streetAddress = "House 14",
      tooManyLines = true
    ))
    assertFalse(canPlaceCheckoutOrder(
      isPlacingOrder = false,
      recipientName = "Ayesha Khan",
      recipientPhone = "03001234567",
      city = "Lahore",
      streetAddress = "House 14",
      hasUnavailableItem = true
    ))
    assertFalse(canPlaceCheckoutOrder(
      isPlacingOrder = false,
      recipientName = "Ayesha Khan",
      recipientPhone = "03001234567",
      city = "Lahore",
      streetAddress = "House 14",
      hasClosedShop = true
    ))
  }

  @Test
  fun checkoutLocationHelpersValidatePakistanBoundsRoundCoordinatesAndDetectStockErrors() {
    assertTrue(isPakistanCheckoutCoordinate(31.5204, 74.3587))
    assertFalse(isPakistanCheckoutCoordinate(51.5074, -0.1278))
    assertFalse(isPakistanCheckoutCoordinate(Double.NaN, 74.3587))
    assertEquals(31.5203691, roundCheckoutCoordinate(31.52036909), 0.0000001)
    assertTrue(isStockChangeCheckoutError("Product is out of stock"))
    assertTrue(isStockChangeCheckoutError("Availability changed"))
    assertFalse(isStockChangeCheckoutError("Cash on delivery unavailable"))
    assertFalse(shouldAutoFillCheckoutAddress(
      hasUserEditedAddress = true,
      selectedSavedAddressId = null,
      currentStreetAddress = "House 12, Street 6",
      autoFilledStreet = ""
    ))
    assertTrue(shouldAutoFillCheckoutAddress(
      hasUserEditedAddress = true,
      selectedSavedAddressId = "addr-1",
      currentStreetAddress = "Map Street 4",
      autoFilledStreet = "Map Street 4"
    ))
  }

  @Test
  fun checkoutDeliveryQuoteCalculatesDistanceKmAndFeeFromCoordinates() = runBlocking {
    StubSupabaseServer { req ->
      when {
        req.pathWithQuery.startsWith("/rest/v1/delivery_pricing_settings") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("origin_lat", 31.5000)
              .put("origin_lng", 74.3000)
              .put("max_delivery_radius_km", 25.0)
              .put("is_active", true)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_delivery_fee_quote" ->
          StubResponse(200, JSONObject()
            .put("distance_km", 6.2)
            .put("delivery_fee", 240)
            .put("is_serviceable", true)
            .put("origin_lat", 31.5000)
            .put("origin_lng", 74.3000)
            .put("max_delivery_radius_km", 25.0)
            .toString())

        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl

      val quote = MarketplaceRepository.refreshDeliveryFeeQuoteSuspending(31.5204, 74.3587)
      assertTrue(quote is DeliveryFeeQuoteState.Quoted)
      val quoted = quote as DeliveryFeeQuoteState.Quoted
      assertEquals(6.2, quoted.distanceKm ?: 0.0, 0.001)
      assertEquals(240, quoted.deliveryFee)
      assertTrue(quoted.isServiceable)
      assertEquals(quoted, MarketplaceRepository.deliveryFeeQuoteState.value)

      MarketplaceRepository.clearDeliveryFeeQuote()
      assertEquals(DeliveryFeeQuoteState.Idle, MarketplaceRepository.deliveryFeeQuoteState.value)
    }
  }

  @Test
  fun placeCurrentOrderRejectsMissingCoordinatesWithoutCallingPlaceOrderRpc() = runBlocking {
    StubSupabaseServer { req ->
      when {
        req.pathWithQuery.startsWith("/rest/v1/products?") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("id", sampleProductId)
              .put("name", sampleProduct.title)
              .put("price", 1500)
              .put("publication_status", "published")
              .put("moderation_status", "approved")
              .put("vendor_hidden", false)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_inventory" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("available_quantity", 10)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_availability" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("is_available", true)
          ).toString())

        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "test-jwt",
          user = SupabaseUser(id = sampleUserId, email = null)
        )
      )
      MarketplaceRepository.addToCart(sampleProduct, quantity = 1)
      MarketplaceRepository.selectAddress(sampleAddress)

      val deferred = CompletableDeferred<Result<com.example.data.model.OrderRecord>>()
      MarketplaceRepository.placeCurrentOrder(
        deliveryNote = "Ring bell",
        deliveryLat = null,
        deliveryLng = null
      ) { result ->
        deferred.complete(result)
      }

      val result = withTimeout(5_000) { deferred.await() }
      assertTrue("Order must be rejected when coordinates are missing", result.isFailure)
      val errMsg = result.exceptionOrNull()?.message.orEmpty()
      assertTrue("Expected location/delivery fee rejection, got: $errMsg", errMsg.contains("location", ignoreCase = true) || errMsg.contains("delivery", ignoreCase = true))
      assertFalse(
        "place_order RPC must not be called when coordinates are missing",
        server.recordedRequests.any { it.pathWithQuery == "/rest/v1/rpc/place_order" }
      )
    }
  }

  @Test
  fun placeCurrentOrderRejectsUnserviceableLocationWithoutCallingPlaceOrderRpc() = runBlocking {
    StubSupabaseServer { req ->
      when {
        req.pathWithQuery.startsWith("/rest/v1/products?") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("id", sampleProductId)
              .put("name", sampleProduct.title)
              .put("price", 1500)
              .put("publication_status", "published")
              .put("moderation_status", "approved")
              .put("vendor_hidden", false)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_inventory" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("available_quantity", 10)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_availability" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("is_available", true)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_delivery_fee_quote" ->
          StubResponse(200, JSONObject()
            .put("distance_km", 48.5)
            .put("delivery_fee", 0)
            .put("is_serviceable", false)
            .put("message", "Selected location is outside our delivery range.")
            .toString())

        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "test-jwt",
          user = SupabaseUser(id = sampleUserId, email = null)
        )
      )
      MarketplaceRepository.addToCart(sampleProduct, quantity = 1)
      MarketplaceRepository.selectAddress(sampleAddress)

      val deferred = CompletableDeferred<Result<com.example.data.model.OrderRecord>>()
      MarketplaceRepository.placeCurrentOrder(
        deliveryNote = "Far away",
        deliveryLat = 32.1000,
        deliveryLng = 74.9000
      ) { result ->
        deferred.complete(result)
      }

      val result = withTimeout(5_000) { deferred.await() }
      assertTrue("Order must be rejected when location is outside serviceable range", result.isFailure)
      val errMsg = result.exceptionOrNull()?.message.orEmpty()
      assertTrue("Expected delivery range rejection, got: $errMsg", errMsg.contains("range", ignoreCase = true) || errMsg.contains("delivery", ignoreCase = true))
      assertFalse(
        "place_order RPC must not be called for out-of-range delivery quote",
        server.recordedRequests.any { it.pathWithQuery == "/rest/v1/rpc/place_order" }
      )
    }
  }

  @Test
  fun placeCurrentOrderSucceedsWhenCoordinatesAndServiceableQuoteAreConfirmed() = runBlocking {
    StubSupabaseServer { req ->
      when {
        req.pathWithQuery.startsWith("/rest/v1/products?") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("id", sampleProductId)
              .put("name", sampleProduct.title)
              .put("price", 1500)
              .put("publication_status", "published")
              .put("moderation_status", "approved")
              .put("vendor_hidden", false)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_inventory" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("available_quantity", 10)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_public_availability" ->
          StubResponse(200, JSONArray().put(
            JSONObject().put("product_id", sampleProductId).put("is_available", true)
          ).toString())

        req.pathWithQuery == "/rest/v1/rpc/get_delivery_fee_quote" ->
          StubResponse(200, JSONObject()
            .put("distance_km", 5.4)
            .put("delivery_fee", 210)
            .put("is_serviceable", true)
            .toString())

        req.pathWithQuery == "/rest/v1/rpc/place_order" ->
          StubResponse(200, JSONArray().put(JSONObject().put("order_id", sampleOrderId)).toString())

        req.pathWithQuery.startsWith("/rest/v1/orders?") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("id", sampleOrderId)
              .put("order_number", "JT-1001")
              .put("customer_id", sampleUserId)
              .put("subtotal", 1500)
              .put("discount_amount", 0)
              .put("delivery_fee", 210)
              .put("total", 1710)
              .put("payment_method", "cod")
              .put("payment_status", "pending")
              .put("order_status", "pending")
              .put("shipping_address_snapshot", JSONObject()
                .put("recipient_name", "Ayesha Khan")
                .put("phone", "+923001234567")
                .put("address_line_1", "House 14, Street 6")
                .put("address_line_2", "Model Town")
                .put("city", "Lahore"))
              .put("created_at", "2026-11-26T00:00:00Z")
          ).toString())

        req.pathWithQuery.startsWith("/rest/v1/order_items?") ->
          StubResponse(200, JSONArray().put(
            JSONObject()
              .put("id", "item-1")
              .put("order_id", sampleOrderId)
              .put("product_id", sampleProductId)
              .put("product_name_snapshot", sampleProduct.title)
              .put("unit_price", 1500)
              .put("quantity", 1)
              .put("line_total", 1500)
          ).toString())

        else -> StubResponse(200, "[]")
      }
    }.use { server ->
      SupabaseConfig.projectUrlOverride = server.baseUrl
      SupabaseClient.setSession(
        SupabaseSession(
          accessToken = "test-jwt",
          user = SupabaseUser(id = sampleUserId, email = null)
        )
      )
      MarketplaceRepository.addToCart(sampleProduct, quantity = 1)
      MarketplaceRepository.selectAddress(sampleAddress)

      val quote = MarketplaceRepository.refreshDeliveryFeeQuoteSuspending(31.5204, 74.3587)
      assertTrue(quote is DeliveryFeeQuoteState.Quoted)

      val deferred = CompletableDeferred<Result<com.example.data.model.OrderRecord>>()
      MarketplaceRepository.placeCurrentOrder(
        deliveryNote = "Gate 2",
        deliveryLat = 31.5204,
        deliveryLng = 74.3587,
        deliveryLocationName = "Model Town, Lahore",
        deliveryLocationCapturedAt = "2026-11-26T00:00:00.000Z"
      ) { result ->
        deferred.complete(result)
      }

      val result = withTimeout(5_000) { deferred.await() }
      assertTrue("Order should succeed with confirmed coordinates & serviceable quote", result.isSuccess)
      val order = result.getOrThrow()
      assertEquals(sampleOrderId, order.orderId)
      assertEquals(210, order.deliveryFee)
      assertEquals(1710, order.grandTotal)

      val placeOrderReq = server.recordedRequests.firstOrNull { it.pathWithQuery == "/rest/v1/rpc/place_order" }
      assertTrue("place_order RPC must be invoked", placeOrderReq != null)
      val payload = JSONObject(placeOrderReq!!.body)
      assertEquals(31.5204, payload.getDouble("p_delivery_lat"), 0.0001)
      assertEquals(74.3587, payload.getDouble("p_delivery_lng"), 0.0001)
    }
  }
}
