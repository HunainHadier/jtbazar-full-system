package com.example.ui.screens

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import com.example.R
import com.example.data.model.CartItem
import com.example.data.model.DeliveryAddress
import com.example.data.model.OrderRecord
import com.example.data.repository.MarketplaceRepository
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.data.supabase.SupabaseClient
import com.example.ui.components.JTBazarTopBar
import com.example.ui.components.QuantityStepper
import com.example.ui.components.rememberSizedImageRequest
import com.example.ui.theme.*
import android.view.MotionEvent
import androidx.compose.ui.viewinterop.AndroidView
import com.example.data.repository.MarketplaceRepository.DeliveryFeeQuoteState
import com.example.data.supabase.DeliveryPricingSettingsDto
import com.example.location.AddressReverseGeocoder
import com.example.location.LocationFetchResult
import com.example.location.LocationResolver
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import kotlinx.coroutines.launch
import org.osmdroid.config.Configuration
import org.osmdroid.events.MapEventsReceiver
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.MapEventsOverlay
import org.osmdroid.views.overlay.Marker
import org.osmdroid.views.overlay.Polygon
import java.util.Locale
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

private const val MAX_CHECKOUT_ORDER_LINES = 50

internal fun isPakistanCheckoutCoordinate(latitude: Double, longitude: Double): Boolean =
  latitude.isFinite() && longitude.isFinite() &&
    latitude in 23.5..37.5 && longitude in 60.5..77.5

internal fun roundCheckoutCoordinate(value: Double): Double =
  kotlin.math.round(value * 10_000_000.0) / 10_000_000.0

internal fun shouldAutoFillCheckoutAddress(
  hasUserEditedAddress: Boolean,
  selectedSavedAddressId: String?,
  currentStreetAddress: String,
  autoFilledStreet: String = ""
): Boolean =
  currentStreetAddress.isBlank() ||
    currentStreetAddress.trim().equals(autoFilledStreet.trim(), ignoreCase = true) ||
    (!hasUserEditedAddress && (selectedSavedAddressId == null || currentStreetAddress.isBlank()))

internal fun buildDeliveryRadiusCirclePoints(
  centerLat: Double,
  centerLng: Double,
  radiusKm: Double,
  steps: Int = 72
): List<GeoPoint> {
  val earthRadiusKm = 6371.0
  val radiusRadians = radiusKm.coerceAtLeast(0.1) / earthRadiusKm
  val latRad = Math.toRadians(centerLat)
  val lngRad = Math.toRadians(centerLng)
  return (0..steps).map { step ->
    val bearing = 2.0 * Math.PI * step / steps.toDouble()
    val lat = asin(sin(latRad) * cos(radiusRadians) + cos(latRad) * sin(radiusRadians) * cos(bearing))
    val lng = lngRad + atan2(
      sin(bearing) * sin(radiusRadians) * cos(latRad),
      cos(radiusRadians) - sin(latRad) * sin(lat)
    )
    GeoPoint(Math.toDegrees(lat), Math.toDegrees(lng))
  }
}

internal enum class CheckoutLocationStatus {
  IDLE,
  REQUESTING,
  PERMISSION_DENIED,
  LOCATION_OFF,
  FETCH_FAILED,
  RESOLVED
}

internal fun computeCartTotal(subtotal: Int, discountAmount: Int): Int =
  (subtotal - discountAmount).coerceAtLeast(0)

internal fun computeCheckoutGrandTotal(subtotal: Int, discountAmount: Int, deliveryFee: Int?): Int =
  (subtotal - discountAmount + (deliveryFee ?: 0)).coerceAtLeast(0)

internal fun isDeliveryFeeConfirmed(
  deliveryLat: Double?,
  deliveryLng: Double?,
  isPinConfirmed: Boolean,
  quoteState: DeliveryFeeQuoteState
): Boolean =
  deliveryLat != null &&
    deliveryLng != null &&
    isPinConfirmed &&
    quoteState is DeliveryFeeQuoteState.Quoted &&
    quoteState.isServiceable

internal fun canPlaceCheckoutOrder(
  isPlacingOrder: Boolean,
  recipientName: String,
  recipientPhone: String,
  city: String,
  streetAddress: String,
  deliveryLat: Double? = null,
  deliveryLng: Double? = null,
  isPinConfirmed: Boolean = false,
  quoteState: DeliveryFeeQuoteState = DeliveryFeeQuoteState.Idle,
  hasClosedShop: Boolean = false,
  codEnabled: Boolean = true,
  tooManyLines: Boolean = false,
  hasUnavailableItem: Boolean = false
): Boolean =
  // Coordinates only refine the distance quote. A complete manual address is a
  // valid checkout, matching the website. The final fee is confirmed by the RPC.
  !isPlacingOrder &&
    !hasClosedShop &&
    codEnabled &&
    !tooManyLines &&
    !hasUnavailableItem &&
    recipientName.isNotBlank() &&
    recipientPhone.isNotBlank() &&
    city.isNotBlank() &&
    streetAddress.trim().length >= 3

internal fun isStockChangeCheckoutError(message: String?): Boolean {
  val text = message.orEmpty()
  return text.contains("stock", ignoreCase = true) ||
    text.contains("availability", ignoreCase = true) ||
    text.contains("out of stock", ignoreCase = true)
}

enum class CartCheckoutStage {
  CART,
  CHECKOUT,
  CONFIRMATION
}

@Composable
fun CartCheckoutScreen(
  onBackClick: () -> Unit,
  onOrderPlaced: () -> Unit,
  onAccountClick: () -> Unit,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val coroutineScope = rememberCoroutineScope()

  val cartItems by MarketplaceRepository.cartItems.collectAsState()
  val cartCount by MarketplaceRepository.cartCount.collectAsState()
  val currentLocation by MarketplaceRepository.currentLocation.collectAsState()
  val addresses by MarketplaceRepository.addresses.collectAsState()
  val selectedAddress by MarketplaceRepository.selectedAddress.collectAsState()
  val deliveryFeeQuoteState by MarketplaceRepository.deliveryFeeQuoteState.collectAsState()
  val deliveryPricingSettings by MarketplaceRepository.deliveryPricingSettings.collectAsState()
  val freeDeliveryEnabled by MarketplaceRepository.freeDeliveryEnabled.collectAsState()
  val homepagePromotions by MarketplaceRepository.homepagePromotions.collectAsState()
  val codEnabled by MarketplaceRepository.codEnabled.collectAsState()
  val isPlacingOrder by MarketplaceRepository.isPlacingOrder.collectAsState()
  val checkoutIdempotencyKey = remember { java.util.UUID.randomUUID().toString() }
  val publicShops by MarketplaceRepository.shops.collectAsState()
  val currentUser by SupabaseClient.currentUser.collectAsState()
  val userProfile by SupabaseAuthService.userProfile.collectAsState()

  var liveClosedShops by remember { mutableStateOf<List<com.example.data.model.ShopRecord>>(emptyList()) }

  var couponCodeInput by remember { mutableStateOf("") }
  var appliedCouponCode by remember { mutableStateOf<String?>(null) }
  var appliedDiscountPercent by remember { mutableStateOf(0.0) }
  var couponMessage by remember { mutableStateOf<String?>(null) }
  var couponIsError by remember { mutableStateOf(false) }

  var stage by remember { mutableStateOf(CartCheckoutStage.CART) }
  var confirmedOrder by remember { mutableStateOf<OrderRecord?>(null) }
  var orderErrorMessage by remember { mutableStateOf<String?>(null) }

  // Checkout Form States
  val initialAddr = selectedAddress ?: addresses.firstOrNull { it.isDefault } ?: addresses.firstOrNull()
  var selectedSavedAddressId by remember { mutableStateOf(initialAddr?.id) }
  var hasUserEditedAddress by remember { mutableStateOf(false) }

  var recipientName by remember {
    mutableStateOf(initialAddr?.name ?: userProfile?.fullName ?: currentUser?.fullName ?: "")
  }
  var recipientPhone by remember {
    mutableStateOf(initialAddr?.phone ?: userProfile?.phone ?: currentUser?.phone ?: "")
  }
  var city by remember {
    mutableStateOf(initialAddr?.city ?: userProfile?.city ?: "")
  }
  var streetAddress by remember {
    mutableStateOf(initialAddr?.addressLine ?: "")
  }
  var areaLocality by remember {
    mutableStateOf(initialAddr?.area ?: "")
  }
  var customerEmail by remember(currentUser, userProfile) {
    mutableStateOf(currentUser?.email ?: userProfile?.email ?: "")
  }
  var deliveryInstructions by remember { mutableStateOf(initialAddr?.deliveryInstructions.orEmpty()) }
  var locationLabel by remember {
    mutableStateOf(initialAddr?.locationLabel?.trim().takeUnless { it.isNullOrBlank() } ?: "Home")
  }
  var autoFilledStreetAddress by remember { mutableStateOf("") }
  var saveAddressToAccount by remember { mutableStateOf(true) }

  // Location Pin State (optional for checkout; saved pins only refine delivery charges)
  val initialLat = initialAddr?.latitude
  val initialLng = initialAddr?.longitude
  val hasInitialPin = initialLat != null && initialLng != null &&
    isPakistanCheckoutCoordinate(initialLat, initialLng)
  var deliveryLat by remember { mutableStateOf(if (hasInitialPin) roundCheckoutCoordinate(initialLat!!) else null) }
  var deliveryLng by remember { mutableStateOf(if (hasInitialPin) roundCheckoutCoordinate(initialLng!!) else null) }
  var locationCapturedAt by remember { mutableStateOf<String?>(null) }
  var isPinConfirmed by remember { mutableStateOf(hasInitialPin) }
  var checkoutLocationStatus by remember {
    mutableStateOf(if (hasInitialPin) CheckoutLocationStatus.RESOLVED else CheckoutLocationStatus.IDLE)
  }
  var checkoutLocationMessage by remember { mutableStateOf<String?>(null) }
  var hasAutoRequestedCheckoutLocation by remember { mutableStateOf(false) }

  // Populate defaults once saved addresses finish loading if user hasn't typed yet
  LaunchedEffect(addresses, selectedAddress, userProfile) {
    if (!hasUserEditedAddress && streetAddress.isBlank()) {
      val fallback = selectedAddress ?: addresses.firstOrNull { it.isDefault } ?: addresses.firstOrNull()
      if (fallback != null) {
        selectedSavedAddressId = fallback.id
        recipientName = fallback.name.ifBlank { recipientName }
        recipientPhone = fallback.phone.ifBlank { recipientPhone }
        city = fallback.city.ifBlank { city }
        streetAddress = fallback.addressLine
        areaLocality = fallback.area
        if (deliveryInstructions.isBlank()) deliveryInstructions = fallback.deliveryInstructions
        if (locationLabel == "Home" && fallback.locationLabel.isNotBlank()) locationLabel = fallback.locationLabel
        val fallbackLat = fallback.latitude
        val fallbackLng = fallback.longitude
        val fallbackPinValid = fallbackLat != null && fallbackLng != null &&
          isPakistanCheckoutCoordinate(fallbackLat, fallbackLng)
        deliveryLat = if (fallbackPinValid) roundCheckoutCoordinate(fallbackLat!!) else null
        deliveryLng = if (fallbackPinValid) roundCheckoutCoordinate(fallbackLng!!) else null
        isPinConfirmed = fallbackPinValid
        if (isPinConfirmed) {
          checkoutLocationStatus = CheckoutLocationStatus.RESOLVED
          checkoutLocationMessage = null
        }
      } else if (recipientName.isBlank() || recipientPhone.isBlank() || city.isBlank()) {
        if (recipientName.isBlank()) recipientName = userProfile?.fullName ?: currentUser?.fullName ?: ""
        if (recipientPhone.isBlank()) recipientPhone = userProfile?.phone ?: currentUser?.phone ?: ""
        if (city.isBlank()) city = userProfile?.city ?: ""
      }
    }
  }

  // Never trigger distance quote lookups on the Cart screen; only calculate on Checkout.
  LaunchedEffect(stage, deliveryLat, deliveryLng) {
    if (stage == CartCheckoutStage.CHECKOUT) {
      val lat = deliveryLat
      val lng = deliveryLng
      if (lat != null && lng != null) {
        MarketplaceRepository.refreshDeliveryFeeQuote(lat, lng)
      } else {
        MarketplaceRepository.clearDeliveryFeeQuote()
      }
    }
  }

  LaunchedEffect(stage, cartItems) {
    if (cartItems.isEmpty()) {
      liveClosedShops = emptyList()
    } else if (stage == CartCheckoutStage.CHECKOUT) {
      liveClosedShops = MarketplaceRepository.verifyCartShopsOpenSuspending(cartItems)
    }
  }

  val closedSellerIds = remember(publicShops, liveClosedShops) {
    publicShops.filter { it.shopIsOpen == false }.mapTo(HashSet()) { it.id } +
      liveClosedShops.mapTo(HashSet()) { it.id }
  }
  val freshClosedSellerIds = remember(liveClosedShops) {
    liveClosedShops.mapTo(HashSet()) { it.id }
  }
  // Only a fresh RPC check can block checkout. Cached shop flags are advisory.
  val closedShopNames = remember(cartItems, freshClosedSellerIds, liveClosedShops) {
    val byId = liveClosedShops.associateBy { it.id }
    cartItems.mapNotNull { item ->
      val sid = item.product.sellerId ?: return@mapNotNull null
      if (sid in freshClosedSellerIds) {
        byId[sid]?.name ?: item.product.vendor.ifBlank { AppLanguageManager.tr("Closed Shop", "بند دکان") }
      } else {
        null
      }
    }.distinct()
  }
  val advisoryClosedShopNames = remember(cartItems, closedSellerIds, freshClosedSellerIds, publicShops) {
    val byId = publicShops.associateBy { it.id }
    cartItems.mapNotNull { item ->
      val sid = item.product.sellerId ?: return@mapNotNull null
      if (sid in closedSellerIds && sid !in freshClosedSellerIds) {
        byId[sid]?.name ?: item.product.vendor.ifBlank { AppLanguageManager.tr("Closed Shop", "بند دکان") }
      } else {
        null
      }
    }.distinct()
  }

  var isLocatingPin by remember { mutableStateOf(false) }

  fun resetPinForManualAddressEdit() {
    deliveryLat = null
    deliveryLng = null
    locationCapturedAt = null
    isPinConfirmed = false
    checkoutLocationStatus = CheckoutLocationStatus.IDLE
    checkoutLocationMessage = null
    MarketplaceRepository.clearDeliveryFeeQuote()
  }

  fun rejectCheckoutPin(reason: String) {
    resetPinForManualAddressEdit()
    checkoutLocationStatus = CheckoutLocationStatus.FETCH_FAILED
    checkoutLocationMessage = reason
  }

  suspend fun applyCheckoutCoordinates(
    latitude: Double,
    longitude: Double,
    showToast: Boolean = true
  ) {
    if (!isPakistanCheckoutCoordinate(latitude, longitude)) {
      rejectCheckoutPin(AppLanguageManager.tr(
        "The selected location is outside Pakistan or invalid. You can still enter your delivery address manually.",
        "منتخب مقام پاکستان سے باہر یا غلط ہے۔ آپ اپنا ڈیلیوری پتہ دستی طور پر بھی درج کر سکتے ہیں۔"
      ))
      return
    }
    val cleanLat = roundCheckoutCoordinate(latitude)
    val cleanLng = roundCheckoutCoordinate(longitude)
    val allowAutoFill = shouldAutoFillCheckoutAddress(
      hasUserEditedAddress = hasUserEditedAddress,
      selectedSavedAddressId = selectedSavedAddressId,
      currentStreetAddress = streetAddress,
      autoFilledStreet = autoFilledStreetAddress
    )
    deliveryLat = cleanLat
    deliveryLng = cleanLng
    locationCapturedAt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
      timeZone = java.util.TimeZone.getTimeZone("UTC")
    }.format(java.util.Date())
    isPinConfirmed = true
    checkoutLocationStatus = CheckoutLocationStatus.RESOLVED
    checkoutLocationMessage = null
    val resolved = AddressReverseGeocoder.resolve(context, cleanLat, cleanLng)
    if (resolved != null) {
      val currentStreet = streetAddress.trim()
      val localityOnly = currentStreet.isBlank() ||
        currentStreet.equals(resolved.area.trim(), ignoreCase = true) ||
        currentStreet.equals(resolved.city.trim(), ignoreCase = true) ||
        currentStreet.equals(resolved.fullAddress.trim(), ignoreCase = true)
      if (allowAutoFill || localityOnly) {
        if (resolved.street.isNotBlank() && (localityOnly || allowAutoFill)) {
          streetAddress = resolved.street
          autoFilledStreetAddress = resolved.street
        }
        if (resolved.area.isNotBlank() && areaLocality.isBlank()) areaLocality = resolved.area
        if (resolved.city.isNotBlank() && city.isBlank()) city = resolved.city
      }
    }
    if (showToast) {
      val toastText = when {
        !allowAutoFill && autoFilledStreetAddress.isBlank() -> AppLanguageManager.tr(
          "Location pin added. Your manual address was kept.",
          "لوکیشن پن شامل ہو گیا۔ آپ کا درج کردہ پتہ برقرار رکھا گیا ہے۔"
        )
        resolved != null && resolved.street.isNotBlank() -> AppLanguageManager.tr(
          "Location and street detected. Please verify your house number.",
          "مقام اور گلی کا پتہ مل گیا۔ براہ کرم اپنا گھر نمبر تصدیق کریں۔"
        )
        else -> AppLanguageManager.tr(
          "Location pin added. Please complete your street and house number.",
          "لوکیشن پن شامل ہو گیا۔ براہ کرم اپنی گلی اور گھر نمبر مکمل کریں۔"
        )
      }
      Toast.makeText(context, toastText, Toast.LENGTH_LONG).show()
    }
  }

  suspend fun applyCheckoutLocation(loc: android.location.Location) {
    if (loc.hasAccuracy() && loc.accuracy > 500f) {
      rejectCheckoutPin(AppLanguageManager.tr(
        "The detected location is not accurate enough. Move near a window, enable high-accuracy GPS, and try again. You can still enter your address manually.",
        "مقام کی درستی کافی نہیں ہے۔ کھڑکی کے قریب جائیں، ہائی ایکوریسی GPS آن کریں اور دوبارہ کوشش کریں۔ آپ پتہ دستی طور پر بھی درج کر سکتے ہیں۔"
      ))
      return
    }
    applyCheckoutCoordinates(loc.latitude, loc.longitude, showToast = true)
  }

  lateinit var startCheckoutLocationFetch: () -> Unit

  val locationSettingsLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.StartIntentSenderForResult()
  ) { result ->
    if (result.resultCode == Activity.RESULT_OK) {
      startCheckoutLocationFetch()
    } else {
      isLocatingPin = false
      checkoutLocationStatus = CheckoutLocationStatus.LOCATION_OFF
      checkoutLocationMessage = AppLanguageManager.tr(
        "Device location (GPS) is turned off. Please turn on Location to calculate distance and delivery charges, then tap Retry.",
        "موبائل کی لوکیشن (GPS) بند ہے۔ فاصلہ اور ڈیلیوری چارجز معلوم کرنے کے لیے براہ کرم لوکیشن آن کریں اور دوبارہ کوشش کریں۔"
      )
    }
  }

  startCheckoutLocationFetch = {
    isLocatingPin = true
    checkoutLocationStatus = CheckoutLocationStatus.REQUESTING
    checkoutLocationMessage = null
    coroutineScope.launch {
      try {
        when (val result = LocationResolver.fetchCurrentLocation(context)) {
          is LocationFetchResult.Success -> {
            applyCheckoutLocation(result.location)
            isLocatingPin = false
          }
          is LocationFetchResult.NeedsResolution -> {
            runCatching {
              locationSettingsLauncher.launch(IntentSenderRequest.Builder(result.exception.resolution).build())
            }.onFailure {
              isLocatingPin = false
              checkoutLocationStatus = CheckoutLocationStatus.LOCATION_OFF
              checkoutLocationMessage = AppLanguageManager.tr(
                "Device location (GPS) is turned off. Please turn on Location and tap Retry.",
                "موبائل کی لوکیشن (GPS) بند ہے۔ براہ کرم لوکیشن آن کر کے دوبارہ کوشش کریں۔"
              )
            }
          }
          is LocationFetchResult.Failure -> {
            isLocatingPin = false
            val locationOff = !LocationResolver.isLocationEnabled(context) ||
              result.message.contains("turned off", ignoreCase = true)
            checkoutLocationStatus = if (locationOff) {
              CheckoutLocationStatus.LOCATION_OFF
            } else {
              CheckoutLocationStatus.FETCH_FAILED
            }
            checkoutLocationMessage = if (locationOff) {
              AppLanguageManager.tr(
                "Device location (GPS) is turned off. Please turn on Location to calculate distance and delivery charges, then tap Retry.",
                "موبائل کی لوکیشن (GPS) بند ہے۔ فاصلہ اور ڈیلیوری چارجز معلوم کرنے کے لیے براہ کرم لوکیشن آن کریں اور دوبارہ کوشش کریں۔"
              )
            } else {
              result.message
            }
          }
        }
      } catch (_: Exception) {
        isLocatingPin = false
        checkoutLocationStatus = if (!LocationResolver.isLocationEnabled(context)) {
          CheckoutLocationStatus.LOCATION_OFF
        } else {
          CheckoutLocationStatus.FETCH_FAILED
        }
        checkoutLocationMessage = AppLanguageManager.tr(
          "Unable to get your current location. Please try again.",
          "آپ کا موجودہ مقام حاصل نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔"
        )
      }
    }
  }

  val locationPermissionLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.RequestMultiplePermissions()
  ) { perms ->
    val granted = perms[Manifest.permission.ACCESS_FINE_LOCATION] == true || perms[Manifest.permission.ACCESS_COARSE_LOCATION] == true
    if (granted) {
      startCheckoutLocationFetch()
    } else {
      isLocatingPin = false
      checkoutLocationStatus = CheckoutLocationStatus.PERMISSION_DENIED
      checkoutLocationMessage = AppLanguageManager.tr(
        "Location permission was not granted. Allow location access to show distance-based charges. You can still order with a complete address below.",
        "لوکیشن کی اجازت نہیں دی گئی۔ فاصلے کے مطابق چارجز دکھانے کے لیے لوکیشن کی اجازت دیں۔ آپ نیچے مکمل پتے کے ساتھ بھی آرڈر کر سکتے ہیں۔"
      )
    }
  }

  fun requestCheckoutLocationPin() {
    if (isLocatingPin) return
    checkoutLocationStatus = CheckoutLocationStatus.REQUESTING
    checkoutLocationMessage = null
    if (LocationResolver.hasLocationPermission(context)) {
      startCheckoutLocationFetch()
    } else {
      locationPermissionLauncher.launch(
        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
      )
    }
  }

  // Request location only when the user enters Checkout (never on Cart).
  LaunchedEffect(stage) {
    if (stage == CartCheckoutStage.CART) {
      hasAutoRequestedCheckoutLocation = false
    } else if (stage == CartCheckoutStage.CHECKOUT && !hasAutoRequestedCheckoutLocation) {
      hasAutoRequestedCheckoutLocation = true
      val addressIsComplete = city.isNotBlank() && streetAddress.trim().length >= 3
      if ((deliveryLat == null || deliveryLng == null || !isPinConfirmed) && !addressIsComplete) {
        requestCheckoutLocationPin()
      }
    }
  }

  // KM-based Delivery Fee & Coupon Totals
  val subtotal = cartItems.sumOf { it.totalPrice }
  val discountAmount = if (appliedDiscountPercent > 0) (subtotal * (appliedDiscountPercent / 100.0)).toInt() else 0
  val cartTotal = computeCartTotal(subtotal, discountAmount)
  val quotedDeliveryFee: Int? = when {
    subtotal == 0 -> 0
    freeDeliveryEnabled -> 0
    deliveryLat == null || deliveryLng == null -> null
    else -> (deliveryFeeQuoteState as? DeliveryFeeQuoteState.Quoted)
      ?.takeIf { it.isServiceable }
      ?.deliveryFee
  }
  val manualAddressReady = city.isNotBlank() && streetAddress.trim().length >= 3
  val unavailableCartItem = cartItems.firstOrNull { item ->
    val requiresVariant = item.product.variants.isNotEmpty() || item.product.variantIds.isNotEmpty()
    val variantOk = if (item.variantId.isNullOrBlank()) {
      true
    } else {
      val matched = item.product.variants.firstOrNull { it.id == item.variantId }
      if (matched != null) matched.isAvailable else (item.product.variantAvailability[item.variantId] == true)
    }
    (!item.product.availabilityKnown || !item.product.isAvailable) ||
      (item.product.foodSellingUnit != null && item.product.dailyStatus != null && item.product.dailyStatus != "available") ||
      (requiresVariant && item.variantId.isNullOrBlank()) ||
      !variantOk
  }
  val tooManyCheckoutLines = cartItems.size > MAX_CHECKOUT_ORDER_LINES
  val grandTotal = computeCheckoutGrandTotal(subtotal, discountAmount, quotedDeliveryFee)

  fun applyCoupon() {
    val clean = couponCodeInput.trim()
    if (clean.isBlank()) {
      couponMessage = AppLanguageManager.tr("Please enter a coupon code.", "براہ کرم کوپن کوڈ درج کریں۔")
      couponIsError = true
      return
    }
    val promo = homepagePromotions.firstOrNull {
      !it.couponCode.isNullOrBlank() && it.couponCode.equals(clean, ignoreCase = true)
    }
    if (promo != null && (promo.discountPercent ?: 0.0) > 0.0) {
      appliedCouponCode = promo.couponCode
      appliedDiscountPercent = promo.discountPercent ?: 0.0
      val pct = (promo.discountPercent ?: 0.0).toInt()
      couponMessage = AppLanguageManager.tr("Coupon applied! $pct% off discount.", "کوپن لاگو ہو گیا! $pct% رعایت۔")
      couponIsError = false
    } else {
      couponMessage = AppLanguageManager.tr("Invalid or expired coupon code.", "غلط یا میعاد ختم کوپن کوڈ۔")
      couponIsError = true
    }
  }

  Scaffold(
    containerColor = Color.White,
    topBar = {
      JTBazarTopBar(
        title = when (stage) {
          CartCheckoutStage.CART -> appText("Shopping Cart", "خریداری کارٹ")
          CartCheckoutStage.CHECKOUT -> appText("Checkout & Delivery", "چیک آؤٹ اور ڈیلیوری")
          CartCheckoutStage.CONFIRMATION -> appText("Order Confirmation", "آرڈر کی تصدیق")
        },
        showBack = stage != CartCheckoutStage.CONFIRMATION,
        onBackClick = {
          if (stage == CartCheckoutStage.CHECKOUT) {
            stage = CartCheckoutStage.CART
          } else {
            onBackClick()
          }
        },
        onCartClick = { stage = CartCheckoutStage.CART },
        onAvatarClick = onAccountClick,
        cartCount = cartCount,
        currentLocation = currentLocation
      )
    },
    bottomBar = {
      if (stage == CartCheckoutStage.CART && cartItems.isNotEmpty()) {
        Surface(
          color = Color.White,
          shadowElevation = 8.dp,
          border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
          modifier = Modifier.fillMaxWidth().navigationBarsPadding()
        ) {
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
          ) {
            Column {
              Text(
                text = appText("CART TOTAL", "کارٹ کل رقم"),
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = JTTextSecondary
              )
              Text(
                text = "PKR ${String.format("%,d", cartTotal)}",
                fontWeight = FontWeight.ExtraBold,
                fontSize = 18.sp,
                color = JTPurplePrimary,
                modifier = Modifier.testTag("cart_bottom_total_value")
              )
            }
            Button(
              onClick = { stage = CartCheckoutStage.CHECKOUT },
              shape = RoundedCornerShape(12.dp),
              colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
              modifier = Modifier.height(44.dp).testTag("cart_proceed_checkout_btn")
            ) {
              Text(appText("Proceed to Checkout", "چیک آؤٹ پر جائیں"), fontWeight = FontWeight.Bold, fontSize = 13.sp)
              Spacer(modifier = Modifier.width(4.dp))
              Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, modifier = Modifier.size(16.dp))
            }
          }
        }
      }
    },
    modifier = modifier.fillMaxSize()
  ) { paddingValues ->
    Box(
      modifier = Modifier
        .fillMaxSize()
        .padding(paddingValues)
    ) {
      when (stage) {
        CartCheckoutStage.CART -> {
          CartView(
            items = cartItems,
            subtotal = subtotal,
            discountAmount = discountAmount,
            cartTotal = cartTotal,
            couponCodeInput = couponCodeInput,
            onCouponCodeChange = { couponCodeInput = it },
            onApplyCoupon = { applyCoupon() },
            couponMessage = couponMessage,
            couponIsError = couponIsError,
            closedSellerIds = closedSellerIds,
            onClearCart = { MarketplaceRepository.clearCart() },
            onContinueShopping = onBackClick,
            onProceedToCheckout = { stage = CartCheckoutStage.CHECKOUT }
          )
        }

        CartCheckoutStage.CHECKOUT -> {
          CheckoutView(
            items = cartItems,
            subtotal = subtotal,
            discountAmount = discountAmount,
            quotedDeliveryFee = quotedDeliveryFee,
            deliveryQuoteState = deliveryFeeQuoteState,
            deliveryPricingSettings = deliveryPricingSettings,
            freeDeliveryEnabled = freeDeliveryEnabled,
            manualAddressReady = manualAddressReady,
            grandTotal = grandTotal,
            closedShopNames = closedShopNames,
            advisoryClosedShopNames = advisoryClosedShopNames,
            codEnabled = codEnabled,
            tooManyLines = tooManyCheckoutLines,
            hasUnavailableItem = unavailableCartItem != null,
            onRefreshShopStatus = {
              coroutineScope.launch {
                liveClosedShops = MarketplaceRepository.verifyCartShopsOpenSuspending(cartItems)
              }
            },
            couponCodeInput = couponCodeInput,
            onCouponCodeChange = { couponCodeInput = it },
            onApplyCoupon = { applyCoupon() },
            couponMessage = couponMessage,
            couponIsError = couponIsError,
            recipientName = recipientName,
            onRecipientNameChange = { hasUserEditedAddress = true; recipientName = it },
            recipientPhone = recipientPhone,
            onRecipientPhoneChange = { hasUserEditedAddress = true; recipientPhone = it },
            city = city,
            onCityChange = { hasUserEditedAddress = true; city = it; resetPinForManualAddressEdit() },
            streetAddress = streetAddress,
            onStreetAddressChange = {
              hasUserEditedAddress = true
              streetAddress = it
              autoFilledStreetAddress = ""
              resetPinForManualAddressEdit()
            },
            areaLocality = areaLocality,
            onAreaLocalityChange = { hasUserEditedAddress = true; areaLocality = it; resetPinForManualAddressEdit() },
            customerEmail = customerEmail,
            onCustomerEmailChange = { customerEmail = it },
            deliveryInstructions = deliveryInstructions,
            onDeliveryInstructionsChange = { deliveryInstructions = it },
            locationLabel = locationLabel,
            onLocationLabelChange = { locationLabel = it },
            saveAddressToAccount = saveAddressToAccount,
            onSaveAddressToAccountChange = { saveAddressToAccount = it },
            savedAddresses = addresses,
            selectedSavedAddressId = selectedSavedAddressId,
            onSelectSavedAddress = { addr ->
              hasUserEditedAddress = false
              selectedSavedAddressId = addr.id
              recipientName = addr.name
              recipientPhone = addr.phone
              city = addr.city
              streetAddress = addr.addressLine
              areaLocality = addr.area
              deliveryInstructions = addr.deliveryInstructions
              locationLabel = addr.locationLabel.takeIf { it.isNotBlank() } ?: "Home"
              autoFilledStreetAddress = ""
              val savedLat = addr.latitude
              val savedLng = addr.longitude
              val savedPinValid = savedLat != null && savedLng != null &&
                isPakistanCheckoutCoordinate(savedLat, savedLng)
              deliveryLat = if (savedPinValid) roundCheckoutCoordinate(savedLat!!) else null
              deliveryLng = if (savedPinValid) roundCheckoutCoordinate(savedLng!!) else null
              locationCapturedAt = null
              isPinConfirmed = savedPinValid
              checkoutLocationStatus = if (savedPinValid) CheckoutLocationStatus.RESOLVED else CheckoutLocationStatus.IDLE
              checkoutLocationMessage = if (savedLat != null && savedLng != null && !savedPinValid) {
                AppLanguageManager.tr(
                  "The saved delivery pin is not valid. You can enter your address manually or add a new pin.",
                  "محفوظ شدہ ڈیلیوری پن درست نہیں ہے۔ آپ پتہ دستی طور پر درج کر سکتے ہیں یا نیا پن لگا سکتے ہیں۔"
                )
              } else null
              MarketplaceRepository.clearDeliveryFeeQuote()
              MarketplaceRepository.selectAddress(addr)
            },
            onUseNewAddress = {
              hasUserEditedAddress = true
              selectedSavedAddressId = null
              streetAddress = ""
              areaLocality = ""
              deliveryInstructions = ""
              locationLabel = "Home"
              autoFilledStreetAddress = ""
              locationCapturedAt = null
              isPinConfirmed = false
              checkoutLocationStatus = CheckoutLocationStatus.IDLE
              checkoutLocationMessage = null
              saveAddressToAccount = true
              MarketplaceRepository.clearDeliveryFeeQuote()
            },
            deliveryLat = deliveryLat,
            deliveryLng = deliveryLng,
            isPinConfirmed = isPinConfirmed,
            isLocatingPin = isLocatingPin,
            checkoutLocationStatus = checkoutLocationStatus,
            checkoutLocationMessage = checkoutLocationMessage,
            onRequestPin = { requestCheckoutLocationPin() },
            onOpenLocationSettings = {
              runCatching {
                context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
              }
            },
            onOpenAppSettings = {
              runCatching {
                context.startActivity(
                  Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", context.packageName, null)
                  }
                )
              }
            },
            onSelectMapPin = { lat, lng ->
              coroutineScope.launch {
                applyCheckoutCoordinates(lat, lng, showToast = false)
              }
            },
            onChangePin = { resetPinForManualAddressEdit() },
            onRetryDeliveryQuote = {
              val lat = deliveryLat
              val lng = deliveryLng
              if (lat != null && lng != null) {
                MarketplaceRepository.refreshDeliveryFeeQuote(lat, lng)
              }
            },
            isPlacingOrder = isPlacingOrder,
            orderErrorMessage = orderErrorMessage,
            onPlaceOrder = {
              orderErrorMessage = null
              if (isPlacingOrder) return@CheckoutView
              if (recipientName.isBlank() || recipientPhone.isBlank() || city.isBlank() || streetAddress.isBlank()) {
                Toast.makeText(context, AppLanguageManager.tr("Please complete the recipient, phone, city and street address fields.", "براہ کرم وصول کنندہ، فون، شہر اور گلی کا پتہ مکمل کریں۔"), Toast.LENGTH_SHORT).show()
                return@CheckoutView
              }
              if (streetAddress.trim().length < 3) {
                Toast.makeText(context, AppLanguageManager.tr("Please enter a complete street address (at least 3 characters).", "براہ کرم مکمل گلی کا پتہ درج کریں (کم از کم 3 حروف)۔"), Toast.LENGTH_LONG).show()
                return@CheckoutView
              }
              if (!com.example.data.supabase.SupabaseApiService.isValidPakistaniMobile(recipientPhone)) {
                Toast.makeText(context, AppLanguageManager.tr("Enter exactly 03001234567 or +923001234567.", "بالکل 03001234567 یا +923001234567 درج کریں۔"), Toast.LENGTH_LONG).show()
                return@CheckoutView
              }
              if (customerEmail.isNotBlank() && (customerEmail.trim().length > 254 || !android.util.Patterns.EMAIL_ADDRESS.matcher(customerEmail.trim()).matches())) {
                Toast.makeText(context, AppLanguageManager.tr("Enter a valid email address.", "درست ای میل پتہ درج کریں۔"), Toast.LENGTH_LONG).show()
                return@CheckoutView
              }
              if (closedShopNames.isNotEmpty()) {
                val names = closedShopNames.joinToString(", ")
                orderErrorMessage = AppLanguageManager.tr(
                  "$names is currently closed and is not accepting orders right now. Remove those items or wait until the shop reopens.",
                  "$names اس وقت بند ہے اور فی الحال آرڈر قبول نہیں کر رہی۔ براہ کرم یہ آئٹمز ہٹائیں یا دکان دوبارہ کھلنے کا انتظار کریں۔"
                )
                return@CheckoutView
              }
              if (!codEnabled) {
                Toast.makeText(context, AppLanguageManager.tr("Cash on delivery is currently unavailable. Please contact support before ordering.", "کیش آن ڈیلیوری فی الحال دستیاب نہیں ہے۔ آرڈر سے پہلے سپورٹ سے رابطہ کریں۔"), Toast.LENGTH_LONG).show()
                return@CheckoutView
              }
              if (tooManyCheckoutLines) {
                orderErrorMessage = AppLanguageManager.tr(
                  "Your cart has more than 50 product lines. Remove some items before placing your order.",
                  "آپ کے کارٹ میں 50 سے زیادہ پروڈکٹ لائنیں ہیں۔ آرڈر دینے سے پہلے کچھ آئٹمز ہٹائیں۔"
                )
                return@CheckoutView
              }
              if (unavailableCartItem != null) {
                orderErrorMessage = AppLanguageManager.tr(
                  "${unavailableCartItem.product.title} stock or selected option could not be verified. Review your cart and try again.",
                  "${unavailableCartItem.product.title} کا اسٹاک یا منتخب کردہ آپشن تصدیق نہیں ہو سکا۔ کارٹ چیک کریں اور دوبارہ کوشش کریں۔"
                )
                coroutineScope.launch { MarketplaceRepository.refreshLiveCatalogSuspending(showLoading = false) }
                return@CheckoutView
              }
              // A pin is optional. If one is present and the live quote says it is
              // outside the delivery area, stop before calling the order RPC.
              val quote = deliveryFeeQuoteState
              if (deliveryLat != null && deliveryLng != null && isPinConfirmed &&
                quote is DeliveryFeeQuoteState.Quoted && !quote.isServiceable
              ) {
                orderErrorMessage = quote.message?.takeIf { it.isNotBlank() } ?: AppLanguageManager.tr(
                  "Your selected delivery pin is outside our delivery radius. Move the pin closer or enter your address manually.",
                  "آپ کا منتخب کردہ ڈیلیوری پن ہماری ترسیل کی حد سے باہر ہے۔ پن قریب کریں یا پتہ دستی طور پر درج کریں۔"
                )
                return@CheckoutView
              }

              val cleanPhone = com.example.data.supabase.SupabaseApiService.normalizePakistaniMobile(recipientPhone.trim())
              val cleanInstructions = deliveryInstructions.trim()
              val cleanLocationLabel = locationLabel.trim().ifBlank { "Home" }
              val matchedSaved = addresses.firstOrNull { it.id == selectedSavedAddressId }
              val matchesExistingCore = matchedSaved != null &&
                matchedSaved.name.trim() == recipientName.trim() &&
                matchedSaved.phone.replace(Regex("[\\s-]+"), "") == recipientPhone.trim().replace(Regex("[\\s-]+"), "") &&
                matchedSaved.addressLine.trim() == streetAddress.trim() &&
                matchedSaved.area.trim() == areaLocality.trim() &&
                matchedSaved.city.trim() == city.trim() &&
                matchedSaved.deliveryInstructions.trim() == cleanInstructions &&
                matchedSaved.locationLabel.trim() == cleanLocationLabel

              val targetId = if (matchesExistingCore) matchedSaved!!.id else "addr_${System.currentTimeMillis()}"
              val activeAddr = DeliveryAddress(
                id = targetId,
                name = recipientName.trim(),
                phone = cleanPhone,
                addressLine = streetAddress.trim(),
                area = areaLocality.trim(),
                city = city.trim(),
                province = if (matchesExistingCore) matchedSaved!!.province else "",
                postalCode = if (matchesExistingCore) matchedSaved!!.postalCode else null,
                deliveryInstructions = cleanInstructions,
                locationLabel = cleanLocationLabel,
                tag = if (matchesExistingCore) matchedSaved!!.tag else cleanLocationLabel,
                isDefault = if (matchesExistingCore) matchedSaved!!.isDefault else addresses.isEmpty(),
                latitude = deliveryLat,
                longitude = deliveryLng
              )
              MarketplaceRepository.selectAddress(activeAddr)
              val needsSaveToAccount = saveAddressToAccount && SupabaseClient.isAuthenticated &&
                (!matchesExistingCore || matchedSaved?.latitude != deliveryLat || matchedSaved?.longitude != deliveryLng ||
                  matchedSaved?.deliveryInstructions?.trim() != cleanInstructions ||
                  matchedSaved?.locationLabel?.trim() != cleanLocationLabel)
              if (needsSaveToAccount) {
                MarketplaceRepository.addOrUpdateAddress(activeAddr) { saveRes ->
                  saveRes.onSuccess { persisted ->
                    selectedSavedAddressId = persisted.id
                  }.onFailure {
                    orderErrorMessage = AppLanguageManager.tr(
                      "The order is being placed, but the address could not be saved to your account.",
                      "آرڈر دیا جا رہا ہے، لیکن پتہ آپ کے اکاؤنٹ میں محفوظ نہیں ہو سکا۔"
                    )
                  }
                }
              }

              MarketplaceRepository.placeCurrentOrder(
                deliveryNote = cleanInstructions,
                deliveryLat = deliveryLat,
                deliveryLng = deliveryLng,
                deliveryLocationName = if (deliveryLat != null) {
                  locationLabel.takeIf { it.isNotBlank() }
                    ?: listOf(areaLocality, city).filter { it.isNotBlank() }.joinToString(", ").ifBlank { null }
                } else null,
                deliveryLocationCapturedAt = locationCapturedAt,
                idempotencyKey = checkoutIdempotencyKey
              ) { result ->
                if (result.isSuccess) {
                  confirmedOrder = result.getOrNull()
                  stage = CartCheckoutStage.CONFIRMATION
                } else {
                  val err = result.exceptionOrNull()?.message ?: "Order placement failed"
                  orderErrorMessage = if (isStockChangeCheckoutError(err)) {
                    coroutineScope.launch { MarketplaceRepository.refreshLiveCatalogSuspending(showLoading = false) }
                    AppLanguageManager.tr(
                      "Stock changed while you were checking out. Review your cart and try again.",
                      "چیک آؤٹ کے دوران اسٹاک بدل گیا۔ براہ کرم کارٹ چیک کریں اور دوبارہ کوشش کریں۔"
                    )
                  } else {
                    readableOrderError(err)
                  }
                  coroutineScope.launch {
                    liveClosedShops = MarketplaceRepository.verifyCartShopsOpenSuspending(cartItems)
                  }
                }
              }
            }
          )
        }

        CartCheckoutStage.CONFIRMATION -> {
          val order = confirmedOrder
          OrderConfirmationView(
            order = order,
            onViewTracking = onOrderPlaced,
            onContinueShopping = {
              stage = CartCheckoutStage.CART
              onBackClick()
            }
          )
        }
      }
    }
  }
}

private fun readableOrderError(raw: String): String {
  val normalized = raw.replace("\\/", "/")
  val lower = normalized.lowercase()
  if (AppErrorMapper.isVendorShopClosedMessage(lower)) {
    return AppLanguageManager.tr(
      "This vendor shop is currently closed and is not accepting orders right now. Please try again once the shop reopens.",
      "یہ دکان اس وقت بند ہے اور فی الحال آرڈر قبول نہیں کر رہی۔ براہ کرم دکان دوبارہ کھلنے پر دوبارہ کوشش کریں۔"
    )
  }
  if (lower.contains("jtbazar is currently closed") ||
      lower.contains("not accepting new customer orders") ||
      lower.contains("currently closed")) {
    return AppLanguageManager.tr(
      "This shop is currently closed and is not accepting new orders. Please try again later.",
      "یہ دکان اس وقت بند ہے اور نئے آرڈرز قبول نہیں کر رہی۔ براہ کرم بعد میں دوبارہ کوشش کریں۔"
    )
  }
  return AppErrorMapper.sanitizeMessage(normalized, ErrorContext.ORDER_PLACE)
}

// ----------------------------------------------------
// 1. CART VIEW
// ----------------------------------------------------
@Composable
internal fun CartView(
  items: List<CartItem>,
  subtotal: Int,
  discountAmount: Int = 0,
  cartTotal: Int = computeCartTotal(subtotal, discountAmount),
  couponCodeInput: String = "",
  onCouponCodeChange: (String) -> Unit = {},
  onApplyCoupon: () -> Unit = {},
  couponMessage: String? = null,
  couponIsError: Boolean = false,
  closedSellerIds: Set<String> = emptySet(),
  onClearCart: () -> Unit,
  onContinueShopping: () -> Unit,
  onProceedToCheckout: () -> Unit
) {
  if (items.isEmpty()) {
    Column(
      modifier = Modifier
        .fillMaxSize()
        .padding(24.dp),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.Center
    ) {
      Surface(
        shape = RoundedCornerShape(24.dp),
        color = JTSurfaceVariant,
        modifier = Modifier.size(80.dp)
      ) {
        Box(contentAlignment = Alignment.Center) {
          Icon(Icons.Filled.ShoppingBag, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(40.dp))
        }
      }
      Spacer(modifier = Modifier.height(16.dp))
      Text(appText("Your Cart is Empty", "آپ کا کارٹ خالی ہے"), fontSize = 18.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = appText(
          "Explore handcrafted Multani pottery, Pure Honey, and Fresh Kitchen essentials.",
          "ہاتھ سے بنے ملتانی برتن، خالص شہد اور تازہ کچن ضروریات دیکھیں۔"
        ),
        fontSize = 13.sp,
        color = JTTextSecondary,
        textAlign = TextAlign.Center
      )
      Spacer(modifier = Modifier.height(20.dp))
      Button(
        onClick = onContinueShopping,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White)
      ) {
        Text(appText("Start Shopping", "خریداری شروع کریں"), fontWeight = FontWeight.Bold)
      }
    }
  } else {
    LazyColumn(
      modifier = Modifier.fillMaxSize(),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
      item {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Text(
            appText("${items.size} item(s) in cart", "کارٹ میں ${items.size} آئٹم"),
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = JTTextPrimary
          )
          TextButton(onClick = onClearCart, modifier = Modifier.testTag("clear_cart_btn")) {
            Icon(Icons.Outlined.Delete, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(4.dp))
            Text(appText("Clear Cart", "کارٹ خالی کریں"), fontSize = 12.sp, color = Color(0xFFDC2626), fontWeight = FontWeight.Bold)
          }
        }
      }

      items(items, key = { it.id }) { item ->
        Surface(
          shape = RoundedCornerShape(14.dp),
          color = JTCardBg,
          border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
          modifier = Modifier.fillMaxWidth().testTag("cart_item_${item.id}")
        ) {
          Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Box(
              modifier = Modifier
                .size(68.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(JTSurfaceVariant),
              contentAlignment = Alignment.Center
            ) {
              val remoteUrl = item.resolvedImageUrl?.takeIf { it.isNotBlank() }
              when {
                remoteUrl != null -> {
                  AsyncImage(
                    model = rememberSizedImageRequest(data = remoteUrl, widthPx = 220, heightPx = 220),
                    contentDescription = item.product.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                  )
                }
                item.product.drawableRes != 0 -> {
                  Image(
                    painter = painterResource(id = item.product.drawableRes),
                    contentDescription = item.product.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                  )
                }
                else -> {
                  Icon(
                    imageVector = Icons.Outlined.ShoppingBag,
                    contentDescription = item.product.title,
                    tint = JTTextTertiary,
                    modifier = Modifier.size(26.dp)
                  )
                }
              }
            }

            Spacer(modifier = Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = item.product.title,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                color = JTTextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )

              val variantLabelText = item.variantDisplayText
              if (!variantLabelText.isNullOrBlank()) {
                Text(
                  text = variantLabelText,
                  fontSize = 11.sp,
                  color = JTPurplePrimary,
                  fontWeight = FontWeight.SemiBold
                )
              }

              if (item.product.sellerId != null && item.product.sellerId in closedSellerIds) {
                Spacer(modifier = Modifier.height(3.dp))
                Surface(
                  shape = RoundedCornerShape(6.dp),
                  color = Color(0xFFFFE4E6),
                  modifier = Modifier.testTag("cart_item_shop_closed_${item.id}")
                ) {
                  Text(
                    text = appText("Shop Closed", "دکان بند ہے"),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFFBE123C),
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                  )
                }
              }

              Text(
                text = "PKR ${String.format("%,d", item.resolvedUnitPrice)}",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = JTTextPrimary
              )

              Spacer(modifier = Modifier.height(6.dp))

              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
              ) {
                QuantityStepper(
                  quantity = item.quantity,
                  onIncrement = { MarketplaceRepository.adjustQuantity(item.id, 1) },
                  onDecrement = { MarketplaceRepository.adjustQuantity(item.id, -1) },
                  maxQuantity = 99
                )

                IconButton(
                  onClick = { MarketplaceRepository.removeFromCart(item.id) },
                  modifier = Modifier.size(28.dp).testTag("cart_item_delete_${item.id}")
                ) {
                  Icon(Icons.Outlined.Delete, contentDescription = appText("Remove", "ہٹائیں"), tint = Color.Gray, modifier = Modifier.size(18.dp))
                }
              }
            }
          }
        }
      }

      // Coupon Input Card
      item {
        Surface(
          shape = RoundedCornerShape(12.dp),
          color = JTCardBg,
          border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
          modifier = Modifier.fillMaxWidth().padding(top = 8.dp)
        ) {
          Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(appText("Have a Promo / Coupon Code?", "کیا آپ کے پاس پرومو / کوپن کوڈ ہے؟"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              OutlinedTextField(
                value = couponCodeInput,
                onValueChange = onCouponCodeChange,
                placeholder = { Text(appText("e.g. JTSALE", "مثلاً JTSALE"), fontSize = 12.sp) },
                singleLine = true,
                modifier = Modifier.weight(1f).height(48.dp)
              )
              Button(
                onClick = onApplyCoupon,
                shape = RoundedCornerShape(8.dp),
                colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary),
                modifier = Modifier.height(48.dp)
              ) {
                Text(appText("Apply", "لاگو کریں"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
              }
            }
            if (!couponMessage.isNullOrBlank()) {
              Text(
                text = couponMessage,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                color = if (couponIsError) Color(0xFFC53030) else Color(0xFF03543F)
              )
            }
          }
        }
      }

      // Order Summary Card (Cart shows only products subtotal + applicable discounts)
      item {
        Surface(
          shape = RoundedCornerShape(14.dp),
          color = JTSurfaceVariant,
          modifier = Modifier.fillMaxWidth().padding(top = 8.dp).testTag("cart_order_summary_card")
        ) {
          Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(appText("Order Summary", "آرڈر کا خلاصہ"), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = JTTextPrimary)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
              Text(appText("Subtotal", "ذیلی کل"), fontSize = 13.sp, color = JTTextSecondary)
              Text("PKR ${String.format("%,d", subtotal)}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
            }
            if (discountAmount > 0) {
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(appText("Coupon Discount", "کوپن رعایت"), fontSize = 13.sp, color = Color(0xFF03543F), fontWeight = FontWeight.SemiBold)
                Text("-PKR ${String.format("%,d", discountAmount)}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color(0xFF03543F))
              }
            }
            HorizontalDivider(color = Color.LightGray)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
              Text(appText("Cart Total", "کارٹ کل رقم"), fontSize = 14.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
              Text(
                text = "PKR ${String.format("%,d", cartTotal)}",
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                color = JTPurplePrimary,
                modifier = Modifier.testTag("cart_summary_total_value")
              )
            }
          }
        }
      }

      item {
        Spacer(modifier = Modifier.height(60.dp))
      }
    }
  }
}

// ----------------------------------------------------
// 2. CHECKOUT VIEW (DEDICATED FULL SCREEN)
// ----------------------------------------------------
@Composable
internal fun CheckoutView(
  items: List<CartItem>,
  subtotal: Int,
  discountAmount: Int = 0,
  quotedDeliveryFee: Int?,
  deliveryQuoteState: DeliveryFeeQuoteState,
  deliveryPricingSettings: DeliveryPricingSettingsDto?,
  freeDeliveryEnabled: Boolean = false,
  manualAddressReady: Boolean = false,
  grandTotal: Int,
  couponCodeInput: String = "",
  onCouponCodeChange: (String) -> Unit = {},
  onApplyCoupon: () -> Unit = {},
  couponMessage: String? = null,
  couponIsError: Boolean = false,
  recipientName: String,
  onRecipientNameChange: (String) -> Unit,
  recipientPhone: String,
  onRecipientPhoneChange: (String) -> Unit,
  city: String,
  onCityChange: (String) -> Unit,
  streetAddress: String,
  onStreetAddressChange: (String) -> Unit,
  areaLocality: String,
  onAreaLocalityChange: (String) -> Unit,
  customerEmail: String,
  onCustomerEmailChange: (String) -> Unit,
  deliveryInstructions: String,
  onDeliveryInstructionsChange: (String) -> Unit,
  locationLabel: String = "Home",
  onLocationLabelChange: (String) -> Unit = {},
  saveAddressToAccount: Boolean,
  onSaveAddressToAccountChange: (Boolean) -> Unit,
  savedAddresses: List<DeliveryAddress>,
  selectedSavedAddressId: String? = null,
  onSelectSavedAddress: (DeliveryAddress) -> Unit,
  onUseNewAddress: () -> Unit = {},
  deliveryLat: Double?,
  deliveryLng: Double?,
  isPinConfirmed: Boolean,
  isLocatingPin: Boolean,
  checkoutLocationStatus: CheckoutLocationStatus = CheckoutLocationStatus.IDLE,
  checkoutLocationMessage: String? = null,
  onRequestPin: () -> Unit,
  onOpenLocationSettings: () -> Unit = {},
  onOpenAppSettings: () -> Unit = {},
  onSelectMapPin: (Double, Double) -> Unit,
  onChangePin: () -> Unit,
  onRetryDeliveryQuote: () -> Unit,
  isPlacingOrder: Boolean,
  orderErrorMessage: String? = null,
  closedShopNames: List<String> = emptyList(),
  advisoryClosedShopNames: List<String> = emptyList(),
  codEnabled: Boolean = true,
  tooManyLines: Boolean = false,
  hasUnavailableItem: Boolean = false,
  onRefreshShopStatus: () -> Unit = {},
  onPlaceOrder: () -> Unit
) {
  val feeConfirmed = isDeliveryFeeConfirmed(deliveryLat, deliveryLng, isPinConfirmed, deliveryQuoteState)
  val hasClosedShop = closedShopNames.isNotEmpty()
  val canSubmitOrder = canPlaceCheckoutOrder(
    isPlacingOrder = isPlacingOrder,
    recipientName = recipientName,
    recipientPhone = recipientPhone,
    city = city,
    streetAddress = streetAddress,
    deliveryLat = deliveryLat,
    deliveryLng = deliveryLng,
    isPinConfirmed = isPinConfirmed,
    quoteState = deliveryQuoteState,
    hasClosedShop = hasClosedShop,
    codEnabled = codEnabled,
    tooManyLines = tooManyLines,
    hasUnavailableItem = hasUnavailableItem
  )

  Column(
    modifier = Modifier
      .fillMaxSize()
      .verticalScroll(rememberScrollState())
      .padding(16.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp)
  ) {
    if (closedShopNames.isNotEmpty()) {
      Card(
        modifier = Modifier.fillMaxWidth().testTag("checkout_shop_closed_banner"),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F0)),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2B8B5))
      ) {
        Column(
          modifier = Modifier.fillMaxWidth().padding(14.dp),
          verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top
          ) {
            Icon(Icons.Filled.Store, contentDescription = null, tint = Color(0xFFB42318))
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text(
                text = appText("Shop is currently closed", "دکان اس وقت بند ہے"),
                fontWeight = FontWeight.Bold,
                color = Color(0xFF912018)
              )
              Text(
                text = appText(
                  "${closedShopNames.joinToString(", ")} is currently closed and is not accepting orders right now. Remove those items from your cart or wait until the shop reopens.",
                  "${closedShopNames.joinToString(", ")} اس وقت بند ہے اور فی الحال آرڈر قبول نہیں کر رہی۔ براہ کرم کارٹ سے یہ آئٹمز ہٹائیں یا دکان دوبارہ کھلنے کا انتظار کریں۔"
                ),
                color = Color(0xFF7A271A),
                fontSize = 12.5.sp
              )
            }
          }
          OutlinedButton(
            onClick = onRefreshShopStatus,
            shape = RoundedCornerShape(8.dp),
            modifier = Modifier.heightIn(min = 40.dp).testTag("checkout_refresh_shop_status_btn")
          ) {
            Text(appText("Refresh shop status", "دکان کی حیثیت چیک کریں"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
          }
        }
      }
    }

    if (advisoryClosedShopNames.isNotEmpty() && closedShopNames.isEmpty()) {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFFBEB),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF59E0B)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_shop_status_advisory")
      ) {
        Row(
          modifier = Modifier.padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(Icons.Filled.Info, contentDescription = null, tint = Color(0xFFB45309), modifier = Modifier.size(18.dp))
          Text(
            text = appText(
              "${advisoryClosedShopNames.joinToString(", ")} may be closed based on saved shop status. Availability is checked again when you place your order.",
              "${advisoryClosedShopNames.joinToString(", ")} محفوظ شدہ حیثیت کے مطابق بند ہو سکتی ہے۔ آرڈر دیتے وقت دستیابی دوبارہ چیک کی جائے گی۔"
            ),
            fontSize = 11.5.sp,
            color = Color(0xFF92400E),
            modifier = Modifier.weight(1f)
          )
        }
      }
    }

    if (!orderErrorMessage.isNullOrBlank()) {
      Card(
        modifier = Modifier.fillMaxWidth().testTag("checkout_order_error"),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F0)),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2B8B5))
      ) {
        Row(
          modifier = Modifier.fillMaxWidth().padding(14.dp),
          horizontalArrangement = Arrangement.spacedBy(10.dp),
          verticalAlignment = Alignment.Top
        ) {
          Icon(Icons.Filled.ErrorOutline, contentDescription = null, tint = Color(0xFFB42318))
          Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(appText("Order could not be placed", "آرڈر مکمل نہیں ہو سکا"), fontWeight = FontWeight.Bold, color = Color(0xFF912018))
            Text(orderErrorMessage, color = Color(0xFF7A271A), fontSize = 13.sp)
          }
        }
      }
    }

    CheckoutLocationStatusBanner(
      status = checkoutLocationStatus,
      statusMessage = checkoutLocationMessage,
      isLocatingPin = isLocatingPin,
      isPinConfirmed = isPinConfirmed,
      deliveryQuoteState = deliveryQuoteState,
      grandTotal = grandTotal,
      onRequestLocation = onRequestPin,
      onOpenLocationSettings = onOpenLocationSettings,
      onOpenAppSettings = onOpenAppSettings,
      onRetryQuote = onRetryDeliveryQuote
    )

    // Saved Address Dropdown Selector
    if (savedAddresses.isNotEmpty()) {
      SavedAddressDropdown(
        savedAddresses = savedAddresses,
        selectedAddressId = selectedSavedAddressId,
        currentStreetAddress = streetAddress,
        onSelectSavedAddress = onSelectSavedAddress,
        onUseNewAddress = onUseNewAddress
      )
    }

    Text(appText("Delivery Details", "ڈیلیوری کی تفصیلات"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = JTTextPrimary)

    // Keep the save-address choice prominent near the start of checkout.
    Card(
      modifier = Modifier.fillMaxWidth().testTag("checkout_save_address_card"),
      shape = RoundedCornerShape(12.dp),
      colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF7F2)),
      border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFFFD7C2))
    ) {
      Row(
        modifier = Modifier.fillMaxWidth().clickable { onSaveAddressToAccountChange(!saveAddressToAccount) }.padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Checkbox(
          checked = saveAddressToAccount,
          onCheckedChange = onSaveAddressToAccountChange,
          colors = CheckboxDefaults.colors(checkedColor = JTOrange)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
          Text(appText("Save this address for next time", "یہ پتہ آئندہ کے لیے محفوظ کریں"), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
          Text(
            if (SupabaseClient.isAuthenticated) appText(
              "This address will be added to your saved addresses when you place the order.",
              "آرڈر دینے پر یہ پتہ آپ کے محفوظ کردہ پتوں میں شامل کر دیا جائے گا۔"
            ) else appText(
              "Sign in to your JTBazar account to save this address for future orders.",
              "مستقبل کے آرڈرز کے لیے یہ پتہ محفوظ کرنے کے واسطے اپنے جے ٹی بازار اکاؤنٹ میں سائن ان کریں۔"
            ),
            fontSize = 11.sp,
            color = JTTextSecondary
          )
        }
      }
    }

    // Required fields: Full Name, Mobile, City, Street Address
    OutlinedTextField(
      value = recipientName,
      onValueChange = onRecipientNameChange,
      label = { Text(appText("Full Name *", "پورا نام *")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_name_input")
    )

    OutlinedTextField(
      value = recipientPhone,
      onValueChange = onRecipientPhoneChange,
      label = { Text(appText("Mobile Number (for COD verification) *", "موبائل نمبر (COD تصدیق کے لیے) *")) },
      placeholder = { Text("0300 1234567") },
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_phone_input")
    )

    OutlinedTextField(
      value = city,
      onValueChange = onCityChange,
      label = { Text(appText("City *", "شہر *")) },
      placeholder = { Text(appText("e.g. Lahore, Karachi, Islamabad", "مثلاً لاہور، کراچی، اسلام آباد")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_city_input")
    )

    OutlinedTextField(
      value = streetAddress,
      onValueChange = onStreetAddressChange,
      label = { Text(appText("Full Street Address *", "مکمل گلی کا پتہ *")) },
      placeholder = { Text(appText("House / Flat #, Street #, Building", "گھر / فلیٹ نمبر، گلی نمبر، عمارت")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_address_input")
    )

    OutlinedTextField(
      value = areaLocality,
      onValueChange = onAreaLocalityChange,
      label = { Text(appText("Area / Locality / Landmark", "علاقہ / نشانی")) },
      placeholder = { Text(appText("e.g. Gulberg III, DHA Phase 5", "مثلاً گلبرگ، ڈی ایچ اے")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_area_input")
    )

    OutlinedTextField(
      value = customerEmail,
      onValueChange = onCustomerEmailChange,
      label = { Text(appText("Email Address (for order receipt)", "ای میل پتہ (آرڈر رسید کے لیے)")) },
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_email_input")
    )

    OutlinedTextField(
      value = deliveryInstructions,
      onValueChange = onDeliveryInstructionsChange,
      label = { Text(appText("Delivery Instructions (Optional)", "ڈیلیوری ہدایات (اختیاری)")) },
      placeholder = { Text(appText("e.g. Leave parcel at security gate, call on arrival", "مثلاً سیکیورٹی گیٹ پر پارسل رکھیں، پہنچنے پر کال کریں")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_instructions_input")
    )

    OutlinedTextField(
      value = locationLabel,
      onValueChange = onLocationLabelChange,
      label = { Text(appText("Save location as", "مقام کا نام محفوظ کریں")) },
      placeholder = { Text(appText("Home, Office…", "گھر، دفتر…")) },
      singleLine = true,
      modifier = Modifier.fillMaxWidth().testTag("checkout_location_label_input")
    )

    // Interactive Location Map & GPS Pin Section + KM Delivery Fee Quote
    CheckoutLocationMapCard(
      deliveryLat = deliveryLat,
      deliveryLng = deliveryLng,
      isPinConfirmed = isPinConfirmed,
      isLocatingPin = isLocatingPin,
      deliveryQuoteState = deliveryQuoteState,
      deliveryPricingSettings = deliveryPricingSettings,
      onRequestGpsPin = onRequestPin,
      onSelectMapPin = onSelectMapPin,
      onClearPin = onChangePin,
      onRetryQuote = onRetryDeliveryQuote
    )

    if (!codEnabled) {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFF1F0),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2B8B5)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_cod_unavailable_banner")
      ) {
        Text(
          text = appText(
            "Cash on delivery is currently unavailable. Please contact support before ordering.",
            "کیش آن ڈیلیوری فی الحال دستیاب نہیں ہے۔ آرڈر سے پہلے سپورٹ سے رابطہ کریں۔"
          ),
          color = Color(0xFF912018),
          fontSize = 12.sp,
          modifier = Modifier.padding(14.dp)
        )
      }
    }

    if (tooManyLines) {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFF1F0),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2B8B5)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_too_many_lines_banner")
      ) {
        Text(
          text = appText(
            "Your cart has more than 50 product lines. Remove some items before placing your order.",
            "آپ کے کارٹ میں 50 سے زیادہ پروڈکٹ لائنیں ہیں۔ آرڈر دینے سے پہلے کچھ آئٹمز ہٹائیں۔"
          ),
          color = Color(0xFF912018),
          fontSize = 12.sp,
          modifier = Modifier.padding(14.dp)
        )
      }
    }

    // Payment Method: Cash on Delivery (COD)
    Surface(
      shape = RoundedCornerShape(12.dp),
      color = Color(0xFFEFF6FF),
      border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF93C5FD)),
      modifier = Modifier.fillMaxWidth()
    ) {
      Row(
        modifier = Modifier.padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Icon(Icons.Filled.Payment, contentDescription = null, tint = Color(0xFF1D4ED8), modifier = Modifier.size(24.dp))
        Spacer(modifier = Modifier.width(10.dp))
        Column {
          Text(appText("Payment Method: Cash on Delivery (COD)", "ادائیگی کا طریقہ: کیش آن ڈیلیوری (COD)"), fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Color(0xFF1E40AF))
          Text(appText("Pay with cash when your parcel is delivered to your doorstep.", "جب پارسل آپ کے دروازے پر پہنچے تو نقد ادائیگی کریں۔"), fontSize = 11.sp, color = Color(0xFF1E3A8A))
        }
      }
    }

    // Coupon Card in Checkout
    Surface(
      shape = RoundedCornerShape(12.dp),
      color = JTCardBg,
      border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
      modifier = Modifier.fillMaxWidth()
    ) {
      Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(appText("Have a Coupon Code?", "کیا آپ کے پاس کوپن کوڈ ہے؟"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalAlignment = Alignment.CenterVertically
        ) {
          OutlinedTextField(
            value = couponCodeInput,
            onValueChange = onCouponCodeChange,
            placeholder = { Text(appText("e.g. JTSALE", "مثلاً JTSALE"), fontSize = 12.sp) },
            singleLine = true,
            modifier = Modifier.weight(1f).height(48.dp)
          )
          Button(
            onClick = onApplyCoupon,
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary),
            modifier = Modifier.height(48.dp)
          ) {
            Text(appText("Apply", "لاگو کریں"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
          }
        }
        if (!couponMessage.isNullOrBlank()) {
          Text(
            text = couponMessage,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = if (couponIsError) Color(0xFFC53030) else Color(0xFF03543F)
          )
        }
      }
    }

    // Order Totals Summary
    Surface(
      shape = RoundedCornerShape(12.dp),
      color = JTSurfaceVariant,
      modifier = Modifier.fillMaxWidth().testTag("checkout_order_summary_card")
    ) {
      Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text(appText("Items Subtotal (${items.size})", "آئٹمز ذیلی کل (${items.size})"), fontSize = 12.sp, color = JTTextSecondary)
          Text("PKR ${String.format("%,d", subtotal)}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
        if (discountAmount > 0) {
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(appText("Coupon Discount", "کوپن رعایت"), fontSize = 12.sp, color = Color(0xFF03543F), fontWeight = FontWeight.SemiBold)
            Text("-PKR ${String.format("%,d", discountAmount)}", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFF03543F))
          }
        }
        val quoted = deliveryQuoteState as? DeliveryFeeQuoteState.Quoted
        val distKm = quoted?.distanceKm
        val nonDistanceQuote = quoted != null &&
          quoted.pricingMode != null && quoted.pricingMode != "distance"
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text(appText("Distance", "فاصلہ"), fontSize = 12.sp, color = JTTextSecondary)
          Text(
            text = when {
              nonDistanceQuote -> appText("Confirmed on order", "آرڈر پر تصدیق ہوگی")
              distKm != null -> "${String.format(Locale.US, "%.1f", distKm)} km"
              quoted != null && !quoted.isServiceable -> appText("Out of range", "حد سے باہر")
              deliveryQuoteState is DeliveryFeeQuoteState.Loading -> appText("Calculating...", "حساب جاری ہے...")
              manualAddressReady -> appText("Address entered", "پتہ درج ہے")
              else -> appText("Add a pin for distance", "فاصلے کے لیے پن لگائیں")
            },
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (distKm != null && !nonDistanceQuote) JTTextPrimary else JTTextSecondary,
            modifier = Modifier.testTag("checkout_summary_distance_value")
          )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text(appText("Delivery Charges", "ڈیلیوری چارجز"), fontSize = 12.sp, color = JTTextSecondary)
          val chargeValue = when {
            freeDeliveryEnabled -> appText("Free", "مفت")
            quotedDeliveryFee == 0 -> appText("Free", "مفت")
            quotedDeliveryFee != null && !nonDistanceQuote -> "PKR ${String.format("%,d", quotedDeliveryFee)}"
            nonDistanceQuote -> appText("Confirmed on order", "آرڈر پر تصدیق ہوگی")
            deliveryQuoteState is DeliveryFeeQuoteState.Loading -> appText("Calculating...", "حساب جاری ہے...")
            quoted != null && !quoted.isServiceable -> appText("Out of range", "حد سے باہر")
            deliveryQuoteState is DeliveryFeeQuoteState.Unavailable -> appText("Estimated on order", "آرڈر پر اندازہ ہوگا")
            manualAddressReady -> appText("Confirmed on order", "آرڈر پر تصدیق ہوگی")
            else -> appText("Confirm address", "پتہ تصدیق کریں")
          }
          Text(
            chargeValue,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = when {
              freeDeliveryEnabled || quotedDeliveryFee == 0 -> Color(0xFF03543F)
              chargeValue.contains("PKR") -> JTTextPrimary
              manualAddressReady -> JTTextPrimary
              else -> Color(0xFFB42318)
            },
            modifier = Modifier.testTag("checkout_delivery_charge_value")
          )
        }
        HorizontalDivider(color = Color.LightGray)
        val showFinalTotal = feeConfirmed || freeDeliveryEnabled || manualAddressReady
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text(appText("Final Total (Payable on Delivery)", "حتمی کل (ڈیلیوری پر قابل ادائیگی)"), fontWeight = FontWeight.Bold, fontSize = 14.sp)
          Text(
            text = if (showFinalTotal) {
              "PKR ${String.format("%,d", grandTotal)}"
            } else {
              appText("PKR ${String.format("%,d", grandTotal)} + delivery", "PKR ${String.format("%,d", grandTotal)} + ڈیلیوری")
            },
            fontWeight = FontWeight.ExtraBold,
            fontSize = 16.sp,
            color = JTPurplePrimary,
            modifier = Modifier.testTag("checkout_final_total_value")
          )
        }
      }
    }

    if (!feeConfirmed && manualAddressReady) {
      Surface(
        shape = RoundedCornerShape(10.dp),
        color = Color(0xFFEFF6FF),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF93C5FD)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_delivery_fee_notice")
      ) {
        Row(
          modifier = Modifier.padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(Icons.Filled.Info, contentDescription = null, tint = Color(0xFF1D4ED8), modifier = Modifier.size(18.dp))
          Text(
            text = when {
              quoted != null && !quoted.isServiceable -> appText(
                "This pin is outside the delivery area. Move it closer or place the order with your manual address; final serviceability is checked when the order is placed.",
                "یہ پن ترسیل کی حد سے باہر ہے۔ پن قریب کریں یا اپنے درج کردہ پتے کے ساتھ آرڈر دیں؛ حتمی تصدیق آرڈر دیتے وقت ہوگی۔"
              )
              else -> appText(
                "Delivery charge is confirmed when your order is placed. Add a location pin to see the distance-based estimate.",
                "ڈیلیوری چارج آرڈر دیتے وقت طے ہوگا۔ فاصلے کا اندازہ دیکھنے کے لیے لوکیشن پن لگائیں۔"
              )
            },
            fontSize = 11.5.sp,
            color = Color(0xFF1E40AF),
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f)
          )
        }
      }
    }

    // Place Order Button
    Button(
      onClick = onPlaceOrder,
      enabled = canSubmitOrder,
      shape = RoundedCornerShape(12.dp),
      colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
      modifier = Modifier.fillMaxWidth().height(48.dp).testTag("checkout_place_order_btn")
    ) {
      if (isPlacingOrder) {
        CircularProgressIndicator(color = Color.White, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
        Spacer(modifier = Modifier.width(8.dp))
        Text(appText("Placing order…", "آرڈر دیا جا رہا ہے..."), fontWeight = FontWeight.Bold)
      } else {
        Text(appText("Place order · Cash on delivery", "آرڈر دیں · کیش آن ڈیلیوری"), fontWeight = FontWeight.Bold, fontSize = 15.sp)
      }
    }

    Spacer(modifier = Modifier.height(24.dp))
  }
}

@Composable
internal fun CheckoutLocationStatusBanner(
  status: CheckoutLocationStatus,
  statusMessage: String?,
  isLocatingPin: Boolean,
  isPinConfirmed: Boolean,
  deliveryQuoteState: DeliveryFeeQuoteState,
  grandTotal: Int,
  onRequestLocation: () -> Unit,
  onOpenLocationSettings: () -> Unit,
  onOpenAppSettings: () -> Unit,
  onRetryQuote: () -> Unit
) {
  when {
    status == CheckoutLocationStatus.REQUESTING || isLocatingPin -> {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = JTPurpleContainer.copy(alpha = 0.45f),
        border = androidx.compose.foundation.BorderStroke(1.dp, JTPurplePrimary.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_location_requesting_banner")
      ) {
        Row(
          modifier = Modifier.padding(14.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
          CircularProgressIndicator(color = JTPurplePrimary, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = appText("Detecting Your Location...", "آپ کا مقام تلاش کیا جا رہا ہے..."),
              fontWeight = FontWeight.Bold,
              fontSize = 13.sp,
              color = JTPurplePrimary
            )
            Text(
              text = appText(
                "Fetching GPS coordinates to calculate distance and delivery charges.",
                "فاصلہ اور ڈیلیوری چارجز معلوم کرنے کے لیے GPS کوآرڈینیٹس حاصل کیے جا رہے ہیں۔"
              ),
              fontSize = 11.5.sp,
              color = JTTextSecondary
            )
          }
        }
      }
    }
    status == CheckoutLocationStatus.LOCATION_OFF -> {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFFBEB),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF59E0B)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_location_off_banner")
      ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.LocationOff, contentDescription = null, tint = Color(0xFFB45309), modifier = Modifier.size(20.dp))
            Text(
              text = appText("Device Location is Turned Off", "موبائل کی لوکیشن بند ہے"),
              fontWeight = FontWeight.Bold,
              fontSize = 13.5.sp,
              color = Color(0xFF92400E)
            )
          }
          Text(
            text = statusMessage ?: appText(
              "Please turn on your phone's Location (GPS) to calculate distance and delivery charges, then tap Retry.",
              "فاصلہ اور ڈیلیوری چارجز معلوم کرنے کے لیے براہ کرم اپنے موبائل کی لوکیشن (GPS) آن کریں اور دوبارہ کوشش کریں۔"
            ),
            fontSize = 12.sp,
            color = Color(0xFF78350F)
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(
              onClick = onRequestLocation,
              shape = RoundedCornerShape(8.dp),
              colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
              modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_location_retry_btn")
            ) {
              Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(6.dp))
              Text(appText("Retry", "دوبارہ کوشش کریں"), fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
            TextButton(
              onClick = onOpenLocationSettings,
              modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_open_location_settings_btn")
            ) {
              Text(appText("Location Settings", "لوکیشن سیٹنگز"), fontWeight = FontWeight.SemiBold, fontSize = 12.sp, color = JTPurplePrimary)
            }
          }
        }
      }
    }
    status == CheckoutLocationStatus.PERMISSION_DENIED -> {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFF1F0),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2B8B5)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_permission_denied_banner")
      ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.GpsOff, contentDescription = null, tint = Color(0xFFB42318), modifier = Modifier.size(20.dp))
            Text(
              text = appText("Location Permission Required", "لوکیشن کی اجازت درکار ہے"),
              fontWeight = FontWeight.Bold,
              fontSize = 13.5.sp,
              color = Color(0xFF912018)
            )
          }
          Text(
            text = statusMessage ?: appText(
              "Grant location access to show distance-based delivery charges. A complete manual address is enough to place your order.",
              "فاصلے کے مطابق ڈیلیوری چارجز دکھانے کے لیے لوکیشن کی اجازت دیں۔ مکمل درج کردہ پتے کے ساتھ آرڈر دیا جا سکتا ہے۔"
            ),
            fontSize = 12.sp,
            color = Color(0xFF7A271A)
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(
              onClick = onRequestLocation,
              shape = RoundedCornerShape(8.dp),
              colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White),
              modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_grant_permission_btn")
            ) {
              Icon(Icons.Filled.MyLocation, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(6.dp))
              Text(appText("Allow Location", "لوکیشن کی اجازت دیں"), fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
            TextButton(
              onClick = onOpenAppSettings,
              modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_open_app_settings_btn")
            ) {
              Text(appText("App Settings", "ایپ سیٹنگز"), fontWeight = FontWeight.SemiBold, fontSize = 12.sp, color = JTOrange)
            }
          }
        }
      }
    }
    status == CheckoutLocationStatus.FETCH_FAILED -> {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFFBEB),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF59E0B)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_location_failed_banner")
      ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
            text = appText("Could Not Detect GPS Location", "GPS لوکیشن معلوم نہیں ہو سکی"),
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp,
            color = Color(0xFF92400E)
          )
          Text(
            text = statusMessage ?: appText(
              "Tap Retry to detect your location again or drop a pin on the map below.",
              "اپنا مقام دوبارہ معلوم کرنے کے لیے دوبارہ کوشش کریں یا نیچے نقشے پر پن لگائیں۔"
            ),
            fontSize = 12.sp,
            color = Color(0xFF78350F)
          )
          Button(
            onClick = onRequestLocation,
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
            modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_location_retry_btn")
          ) {
            Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text(appText("Retry", "دوبارہ کوشش کریں"), fontWeight = FontWeight.Bold, fontSize = 12.sp)
          }
        }
      }
    }
    isPinConfirmed && deliveryQuoteState is DeliveryFeeQuoteState.Quoted && deliveryQuoteState.isServiceable -> {
      val feeStr = if (deliveryQuoteState.deliveryFee == 0) {
        appText("Free", "مفت")
      } else {
        "PKR ${String.format("%,d", deliveryQuoteState.deliveryFee)}"
      }
      val distStr = deliveryQuoteState.distanceKm?.let { "${String.format(Locale.US, "%.1f", it)} km" } ?: "--"
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFECFDF5),
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF0E9F6E)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_location_confirmed_banner")
      ) {
        Row(
          modifier = Modifier.padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = Color(0xFF03543F), modifier = Modifier.size(20.dp))
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = appText("Delivery Fee Confirmed", "ڈیلیوری چارجز کی تصدیق ہو گئی"),
              fontWeight = FontWeight.Bold,
              fontSize = 12.5.sp,
              color = Color(0xFF03543F)
            )
            Text(
              text = appText(
                "Distance: $distStr • Delivery: $feeStr • Final Total: PKR ${String.format("%,d", grandTotal)}",
                "فاصلہ: $distStr • ڈیلیوری: $feeStr • حتمی کل: PKR ${String.format("%,d", grandTotal)}"
              ),
              fontSize = 11.5.sp,
              color = Color(0xFF065F46)
            )
          }
        }
      }
    }
    !isPinConfirmed -> {
      Surface(
        shape = RoundedCornerShape(12.dp),
        color = JTPurpleContainer.copy(alpha = 0.35f),
        border = androidx.compose.foundation.BorderStroke(1.dp, JTPurplePrimary.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth().testTag("checkout_location_prompt_banner")
      ) {
        Row(
          modifier = Modifier.padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(Icons.Filled.MyLocation, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(20.dp))
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = appText("Add a Delivery Pin (Optional)", "ڈیلیوری پن شامل کریں (اختیاری)"),
              fontWeight = FontWeight.Bold,
              fontSize = 12.5.sp,
              color = JTTextPrimary
            )
            Text(
              text = appText(
                "Tap to get a distance-based estimate. You can also place the order with the complete address entered above.",
                "فاصلے کا اندازہ دیکھنے کے لیے ٹیپ کریں۔ آپ اوپر درج مکمل پتے کے ساتھ بھی آرڈر دے سکتے ہیں۔"
              ),
              fontSize = 11.sp,
              color = JTTextSecondary
            )
          }
          Button(
            onClick = onRequestLocation,
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
            modifier = Modifier.heightIn(min = 48.dp).testTag("checkout_use_gps_top_btn")
          ) {
            Text(appText("Get GPS", "لوکیشن لیں"), fontWeight = FontWeight.Bold, fontSize = 11.5.sp)
          }
        }
      }
    }
  }
}

// ----------------------------------------------------
// 3. ORDER CONFIRMATION VIEW
// ----------------------------------------------------
@Composable
private fun OrderConfirmationView(
  order: OrderRecord?,
  onViewTracking: () -> Unit,
  onContinueShopping: () -> Unit
) {
  Column(
    modifier = Modifier
      .fillMaxSize()
      .padding(24.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center
  ) {
    Surface(
      shape = RoundedCornerShape(32.dp),
      color = Color(0xFFDEF7EC),
      modifier = Modifier.size(90.dp)
    ) {
      Box(contentAlignment = Alignment.Center) {
        Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = Color(0xFF0E9F6E), modifier = Modifier.size(54.dp))
      }
    }

    Spacer(modifier = Modifier.height(20.dp))

    Text(appText("Thank You! Order Placed", "شکریہ! آرڈر موصول ہو گیا"), fontSize = 22.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
    Spacer(modifier = Modifier.height(6.dp))

    if (order != null) {
      Text(
        text = appText("Order Number: ${order.orderNumber}", "آرڈر نمبر: ${order.orderNumber}"),
        fontSize = 15.sp,
        fontWeight = FontWeight.ExtraBold,
        color = JTPurplePrimary
      )
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = appText(
          "Total: PKR ${String.format("%,d", order.grandTotal)} • Cash on Delivery",
          "کل رقم: PKR ${String.format("%,d", order.grandTotal)} • کیش آن ڈیلیوری"
        ),
        fontSize = 13.sp,
        color = JTTextSecondary
      )
    }

    Spacer(modifier = Modifier.height(10.dp))
    Text(
      text = appText(
        "Our verified vendor and delivery partners have been notified. Your items will be dispatched promptly.",
        "ہمارے تصدیق شدہ فروش اور ڈیلیوری پارٹنرز کو اطلاع دے دی گئی ہے۔ آپ کی اشیاء جلد روانہ کر دی جائیں گی۔"
      ),
      fontSize = 12.sp,
      color = JTTextSecondary,
      textAlign = TextAlign.Center,
      lineHeight = 16.sp
    )

    Spacer(modifier = Modifier.height(28.dp))

    Button(
      onClick = onViewTracking,
      shape = RoundedCornerShape(12.dp),
      colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
      modifier = Modifier.fillMaxWidth().height(46.dp).testTag("confirm_track_order_btn")
    ) {
      Icon(Icons.AutoMirrored.Filled.ReceiptLong, contentDescription = null)
      Spacer(modifier = Modifier.width(8.dp))
      Text(appText("Track Order Status", "آرڈر کی صورتحال دیکھیں"), fontWeight = FontWeight.Bold)
    }

    Spacer(modifier = Modifier.height(12.dp))

    OutlinedButton(
      onClick = onContinueShopping,
      shape = RoundedCornerShape(12.dp),
      modifier = Modifier.fillMaxWidth().height(46.dp).testTag("confirm_continue_shopping_btn")
    ) {
      Text(appText("Continue Shopping", "خریداری جاری رکھیں"), fontWeight = FontWeight.Bold)
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SavedAddressDropdown(
  savedAddresses: List<DeliveryAddress>,
  selectedAddressId: String?,
  currentStreetAddress: String,
  onSelectSavedAddress: (DeliveryAddress) -> Unit,
  onUseNewAddress: () -> Unit,
  modifier: Modifier = Modifier
) {
  var expanded by remember { mutableStateOf(false) }

  val activeSaved = savedAddresses.firstOrNull { it.id == selectedAddressId }
    ?: savedAddresses.firstOrNull {
      currentStreetAddress.isNotBlank() && it.addressLine.equals(currentStreetAddress.trim(), ignoreCase = true)
    }

  val displayLabel = if (activeSaved != null) {
    val locationParts = listOf(activeSaved.addressLine, activeSaved.area, activeSaved.city)
      .filter { it.isNotBlank() }
      .joinToString(", ")
    "${activeSaved.name} • $locationParts"
  } else {
    appText("Use a New Delivery Address", "نیا ڈیلیوری پتہ استعمال کریں")
  }

  Surface(
    shape = RoundedCornerShape(14.dp),
    color = JTPurpleContainer.copy(alpha = 0.35f),
    border = androidx.compose.foundation.BorderStroke(1.dp, JTPurplePrimary.copy(alpha = 0.35f)),
    modifier = modifier.fillMaxWidth()
  ) {
    Column(
      modifier = Modifier.padding(12.dp),
      verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          Icon(
            imageVector = Icons.Filled.LocationOn,
            contentDescription = null,
            tint = JTPurplePrimary,
            modifier = Modifier.size(18.dp)
          )
          Text(
            text = appText("Saved Delivery Addresses", "محفوظ شدہ ڈیلیوری پتے"),
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp,
            color = JTTextPrimary
          )
        }
        Surface(
          shape = RoundedCornerShape(10.dp),
          color = JTPurplePrimary.copy(alpha = 0.12f)
        ) {
          Text(
            text = appText("${savedAddresses.size} saved", "${savedAddresses.size} محفوظ"),
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            color = JTPurplePrimary,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
          )
        }
      }

      ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = !expanded },
        modifier = Modifier.fillMaxWidth()
      ) {
        OutlinedTextField(
          value = displayLabel,
          onValueChange = {},
          readOnly = true,
          singleLine = true,
          label = { Text(appText("Choose Saved Address", "محفوظ پتہ منتخب کریں")) },
          trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
          colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = Color.White,
            unfocusedContainerColor = Color.White,
            focusedBorderColor = JTPurplePrimary,
            unfocusedBorderColor = JTBorder
          ),
          shape = RoundedCornerShape(10.dp),
          modifier = Modifier
            .fillMaxWidth()
            .menuAnchor()
            .testTag("checkout_saved_address_dropdown")
        )

        ExposedDropdownMenu(
          expanded = expanded,
          onDismissRequest = { expanded = false },
          modifier = Modifier.background(Color.White)
        ) {
          savedAddresses.forEach { addr ->
            val isSelected = addr.id == activeSaved?.id
            val fullLine = listOf(addr.addressLine, addr.area, addr.city)
              .filter { it.isNotBlank() }
              .joinToString(", ")

            DropdownMenuItem(
              modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .background(if (isSelected) JTPurpleContainer.copy(alpha = 0.45f) else Color.White)
                .testTag("saved_address_option_${addr.id}"),
              leadingIcon = {
                Icon(
                  imageVector = if (isSelected) Icons.Filled.CheckCircle else Icons.Filled.Home,
                  contentDescription = null,
                  tint = if (isSelected) JTPurplePrimary else JTTextSecondary,
                  modifier = Modifier.size(20.dp)
                )
              },
              text = {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                  Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                  ) {
                    Text(
                      text = addr.name,
                      fontWeight = FontWeight.Bold,
                      fontSize = 13.sp,
                      color = JTTextPrimary,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis
                    )
                    if (addr.isDefault) {
                      Surface(
                        shape = RoundedCornerShape(4.dp),
                        color = Color(0xFFDEF7EC)
                      ) {
                        Text(
                          text = appText("DEFAULT", "بنیادی"),
                          fontSize = 9.sp,
                          fontWeight = FontWeight.Bold,
                          color = Color(0xFF03543F),
                          modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                        )
                      }
                    }
                    if (addr.latitude != null && addr.longitude != null) {
                      Surface(
                        shape = RoundedCornerShape(4.dp),
                        color = JTPurpleContainer
                      ) {
                        Text(
                          text = appText("GPS", "جی پی ایس"),
                          fontSize = 9.sp,
                          fontWeight = FontWeight.Bold,
                          color = JTPurplePrimary,
                          modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                        )
                      }
                    }
                  }
                  Text(
                    text = fullLine,
                    fontSize = 11.5.sp,
                    color = JTTextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                  )
                  Text(
                    text = addr.phone,
                    fontSize = 11.sp,
                    color = JTTextSecondary
                  )
                }
              },
              contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
              onClick = {
                expanded = false
                onSelectSavedAddress(addr)
              }
            )
          }

          HorizontalDivider(color = JTBorder)

          DropdownMenuItem(
            modifier = Modifier
              .fillMaxWidth()
              .heightIn(min = 48.dp)
              .testTag("saved_address_option_new"),
            leadingIcon = {
              Icon(
                imageVector = Icons.Filled.AddLocationAlt,
                contentDescription = null,
                tint = JTOrange,
                modifier = Modifier.size(20.dp)
              )
            },
            text = {
              Text(
                text = appText("Use a New Delivery Address", "نیا ڈیلیوری پتہ استعمال کریں"),
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                color = JTOrange
              )
            },
            contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
            onClick = {
              expanded = false
              onUseNewAddress()
            }
          )
        }
      }
    }
  }
}

@Composable
internal fun CheckoutLocationMapCard(
  deliveryLat: Double?,
  deliveryLng: Double?,
  isPinConfirmed: Boolean,
  isLocatingPin: Boolean,
  deliveryQuoteState: DeliveryFeeQuoteState,
  deliveryPricingSettings: DeliveryPricingSettingsDto?,
  onRequestGpsPin: () -> Unit,
  onSelectMapPin: (Double, Double) -> Unit,
  onClearPin: () -> Unit,
  onRetryQuote: () -> Unit,
  modifier: Modifier = Modifier
) {
  val latestOnSelectMapPin by rememberUpdatedState(onSelectMapPin)
  var mapViewRef by remember { mutableStateOf<MapView?>(null) }

  val quoteOriginLat = when (deliveryQuoteState) {
    is DeliveryFeeQuoteState.Quoted -> deliveryQuoteState.originLat
    is DeliveryFeeQuoteState.Unavailable -> deliveryQuoteState.originLat
    else -> null
  } ?: deliveryPricingSettings?.originLat

  val quoteOriginLng = when (deliveryQuoteState) {
    is DeliveryFeeQuoteState.Quoted -> deliveryQuoteState.originLng
    is DeliveryFeeQuoteState.Unavailable -> deliveryQuoteState.originLng
    else -> null
  } ?: deliveryPricingSettings?.originLng

  val maxRadiusKm = when (deliveryQuoteState) {
    is DeliveryFeeQuoteState.Quoted -> deliveryQuoteState.maxRadiusKm
    is DeliveryFeeQuoteState.Unavailable -> deliveryQuoteState.maxRadiusKm
    else -> null
  } ?: deliveryPricingSettings?.maxDeliveryRadiusKm

  val hasPin = isPinConfirmed && deliveryLat != null && deliveryLng != null
  val initialCenter = when {
    deliveryLat != null && deliveryLng != null -> GeoPoint(deliveryLat, deliveryLng)
    quoteOriginLat != null && quoteOriginLng != null -> GeoPoint(quoteOriginLat, quoteOriginLng)
    else -> GeoPoint(30.1575, 71.5249)
  }

  Surface(
    shape = RoundedCornerShape(14.dp),
    color = if (hasPin) Color(0xFFECFDF5) else JTSurfaceVariant,
    border = androidx.compose.foundation.BorderStroke(
      1.dp,
      when {
        deliveryQuoteState is DeliveryFeeQuoteState.Quoted && !deliveryQuoteState.isServiceable -> Color(0xFFDC2626)
        hasPin -> Color(0xFF0E9F6E)
        else -> JTBorder
      }
    ),
    modifier = modifier
      .fillMaxWidth()
      .testTag("checkout_location_map_card")
  ) {
    Column(
      modifier = Modifier.padding(14.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          modifier = Modifier.weight(1f)
        ) {
          Icon(
            imageVector = Icons.Filled.LocationOn,
            contentDescription = null,
            tint = if (hasPin) Color(0xFF03543F) else JTOrange,
            modifier = Modifier.size(20.dp)
          )
          Spacer(modifier = Modifier.width(8.dp))
          Text(
            text = if (hasPin) {
              appText("Delivery Location Pin Set", "ڈیلیوری لوکیشن پن سیٹ ہو گیا")
            } else {
              appText("Delivery Location & Map Pin", "ڈیلیوری لوکیشن اور نقشہ پن")
            },
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp,
            color = if (hasPin) Color(0xFF03543F) else JTTextPrimary
          )
        }
        if (hasPin) {
          TextButton(
            onClick = onClearPin,
            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
            modifier = Modifier
              .heightIn(min = 36.dp)
              .testTag("clear_location_pin_btn")
          ) {
            Text(
              text = appText("Clear Pin", "پن صاف کریں"),
              fontSize = 11.sp,
              fontWeight = FontWeight.Bold,
              color = JTOrange
            )
          }
        }
      }

      Text(
        text = appText(
          "Tap anywhere on the map or drag the pin to mark your doorstep, or use GPS. Editing your street address manually will not be overwritten.",
          "اپنا مقام منتخب کرنے کے لیے نقشے پر ٹیپ کریں یا پن کو کھینچیں، یا GPS استعمال کریں۔ آپ کا دستی لکھا ہوا پتہ تبدیل نہیں ہوگا۔"
        ),
        fontSize = 11.5.sp,
        lineHeight = 16.sp,
        color = JTTextSecondary
      )

      Box(
        modifier = Modifier
          .fillMaxWidth()
          .height(220.dp)
          .clip(RoundedCornerShape(12.dp))
          .border(1.dp, JTBorder, RoundedCornerShape(12.dp))
          .testTag("checkout_delivery_map")
      ) {
        AndroidView(
          modifier = Modifier.fillMaxSize(),
          factory = { ctx ->
            runCatching { Configuration.getInstance().userAgentValue = ctx.packageName }
            MapView(ctx).apply {
              setTileSource(TileSourceFactory.MAPNIK)
              setMultiTouchControls(true)
              controller.setZoom(if (hasPin || (quoteOriginLat != null && quoteOriginLng != null)) 13.5 else 6.0)
              controller.setCenter(initialCenter)
              setOnTouchListener { view, event ->
                when (event.actionMasked) {
                  MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE ->
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                  MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL ->
                    view.parent?.requestDisallowInterceptTouchEvent(false)
                }
                false
              }
              mapViewRef = this
            }
          },
          update = { map ->
            mapViewRef = map
            map.overlays.clear()

            val receiver = object : MapEventsReceiver {
              override fun singleTapConfirmedHelper(p: GeoPoint): Boolean {
                latestOnSelectMapPin(p.latitude, p.longitude)
                return true
              }

              override fun longPressHelper(p: GeoPoint): Boolean = false
            }
            map.overlays.add(MapEventsOverlay(receiver))

            if (quoteOriginLat != null && quoteOriginLng != null) {
              val originGeo = GeoPoint(quoteOriginLat, quoteOriginLng)
              val radiusKm = maxRadiusKm
              if (radiusKm != null && radiusKm > 0.0) {
                Polygon(map).apply {
                  points = buildDeliveryRadiusCirclePoints(quoteOriginLat, quoteOriginLng, radiusKm)
                  fillPaint.color = android.graphics.Color.argb(26, 255, 115, 0)
                  outlinePaint.color = android.graphics.Color.argb(190, 255, 115, 0)
                  outlinePaint.strokeWidth = 3f
                  map.overlays.add(this)
                }
              }
              Marker(map).apply {
                position = originGeo
                title = AppLanguageManager.tr("JTBazar Dispatch Hub", "جے ٹی بازار ڈسپیچ مرکز")
                setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM)
                map.overlays.add(this)
              }
            }

            if (deliveryLat != null && deliveryLng != null) {
              val pinPoint = GeoPoint(deliveryLat, deliveryLng)
              Marker(map).apply {
                position = pinPoint
                title = AppLanguageManager.tr("Delivery Pin", "ڈیلیوری پن")
                snippet = "${String.format(Locale.US, "%.5f", deliveryLat)}, ${String.format(Locale.US, "%.5f", deliveryLng)}"
                isDraggable = true
                setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM)
                setOnMarkerDragListener(object : Marker.OnMarkerDragListener {
                  override fun onMarkerDrag(marker: Marker?) {}
                  override fun onMarkerDragStart(marker: Marker?) {}
                  override fun onMarkerDragEnd(marker: Marker?) {
                    val pos = marker?.position ?: return
                    latestOnSelectMapPin(pos.latitude, pos.longitude)
                  }
                })
                map.overlays.add(this)
              }
              val previousPin = map.tag as? GeoPoint
              if (previousPin == null || previousPin.latitude != pinPoint.latitude || previousPin.longitude != pinPoint.longitude) {
                map.controller.animateTo(pinPoint)
                if (map.zoomLevelDouble < 13.0) {
                  map.controller.setZoom(14.5)
                }
                map.tag = pinPoint
              }
            }
            map.invalidate()
          }
        )

        if (deliveryLat != null && deliveryLng != null) {
          Surface(
            color = Color.White.copy(alpha = 0.94f),
            shape = RoundedCornerShape(8.dp),
            shadowElevation = 2.dp,
            modifier = Modifier
              .align(Alignment.BottomStart)
              .padding(8.dp)
          ) {
            Text(
              text = "${String.format(Locale.US, "%.5f", deliveryLat)}, ${String.format(Locale.US, "%.5f", deliveryLng)}",
              fontSize = 10.5.sp,
              fontWeight = FontWeight.SemiBold,
              color = JTTextPrimary,
              modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
            )
          }
        }
      }

      DisposableEffect(Unit) {
        onDispose {
          runCatching { mapViewRef?.onDetach() }
          mapViewRef = null
        }
      }

      Button(
        onClick = onRequestGpsPin,
        enabled = !isLocatingPin,
        shape = RoundedCornerShape(10.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
        modifier = Modifier
          .fillMaxWidth()
          .heightIn(min = 48.dp)
          .testTag("capture_location_pin_btn")
      ) {
        if (isLocatingPin) {
          CircularProgressIndicator(color = Color.White, modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Detecting GPS Location...", "GPS مقام تلاش کیا جا رہا ہے..."), fontSize = 12.sp, fontWeight = FontWeight.Bold)
        } else {
          Icon(Icons.Filled.MyLocation, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Use My Current GPS Location", "میرا موجودہ GPS مقام استعمال کریں"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
      }

      // Live Distance-Based Delivery Quote Banner
      Surface(
        shape = RoundedCornerShape(10.dp),
        color = when (deliveryQuoteState) {
          is DeliveryFeeQuoteState.Quoted -> if (deliveryQuoteState.isServiceable) Color.White else Color(0xFFFFF1F0)
          is DeliveryFeeQuoteState.Unavailable -> Color(0xFFFFF1F0)
          else -> Color.White
        },
        border = androidx.compose.foundation.BorderStroke(
          1.dp,
          when (deliveryQuoteState) {
            is DeliveryFeeQuoteState.Quoted -> if (deliveryQuoteState.isServiceable) Color(0xFF0E9F6E) else Color(0xFFF2B8B5)
            is DeliveryFeeQuoteState.Unavailable -> Color(0xFFF2B8B5)
            else -> JTBorder
          }
        ),
        modifier = Modifier
          .fillMaxWidth()
          .testTag("checkout_delivery_quote_card")
      ) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .padding(12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          when (deliveryQuoteState) {
            is DeliveryFeeQuoteState.Loading -> {
              CircularProgressIndicator(modifier = Modifier.size(18.dp), color = JTOrange, strokeWidth = 2.dp)
              Text(
                text = appText("Calculating KM-based delivery fee...", "کلومیٹر کے مطابق ڈیلیوری چارجز حساب ہو رہے ہیں..."),
                fontSize = 12.sp,
                color = JTTextSecondary,
                modifier = Modifier.weight(1f)
              )
            }
            is DeliveryFeeQuoteState.Quoted -> {
              if (deliveryQuoteState.isServiceable) {
                Icon(Icons.Filled.LocalShipping, contentDescription = null, tint = Color(0xFF03543F), modifier = Modifier.size(20.dp))
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                  val distText = deliveryQuoteState.distanceKm?.let {
                    appText("${String.format(Locale.US, "%.1f", it)} km from hub", "مرکز سے ${String.format(Locale.US, "%.1f", it)} کلومیٹر")
                  } ?: appText("Distance verified", "فاصلے کی تصدیق ہو گئی")
                  val feeText = if (deliveryQuoteState.deliveryFee == 0) {
                    appText("Free delivery", "مفت ڈیلیوری")
                  } else {
                    "PKR ${String.format("%,d", deliveryQuoteState.deliveryFee)}"
                  }
                  Text(
                    text = appText("Delivery Fee: $feeText", "ڈیلیوری چارجز: $feeText"),
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.5.sp,
                    color = Color(0xFF03543F)
                  )
                  Text(
                    text = distText,
                    fontSize = 11.sp,
                    color = JTTextSecondary
                  )
                }
              } else {
                Icon(Icons.Filled.ErrorOutline, contentDescription = null, tint = Color(0xFFB42318), modifier = Modifier.size(20.dp))
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                  Text(
                    text = appText("Outside Delivery Area", "ترسیل کی حد سے باہر"),
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.5.sp,
                    color = Color(0xFFB42318)
                  )
                  Text(
                    text = deliveryQuoteState.message?.takeIf { it.isNotBlank() } ?: appText(
                      "Move the map pin closer to our service zone.",
                      "براہ کرم نقشے کا پن سروس ایریا کے قریب منتقل کریں۔"
                    ),
                    fontSize = 11.sp,
                    color = Color(0xFF7A271A)
                  )
                }
              }
            }
            is DeliveryFeeQuoteState.Unavailable -> {
              Icon(Icons.Filled.ErrorOutline, contentDescription = null, tint = Color(0xFFB42318), modifier = Modifier.size(20.dp))
              Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                  text = appText("Delivery quote unavailable", "ڈیلیوری چارجز دستیاب نہیں"),
                  fontWeight = FontWeight.Bold,
                  fontSize = 12.sp,
                  color = Color(0xFFB42318)
                )
                Text(
                  text = deliveryQuoteState.reason,
                  fontSize = 11.sp,
                  color = Color(0xFF7A271A)
                )
              }
              TextButton(
                onClick = onRetryQuote,
                modifier = Modifier.testTag("retry_delivery_quote_btn")
              ) {
                Text(appText("Retry", "دوبارہ"), fontWeight = FontWeight.Bold, color = JTOrange)
              }
            }
            is DeliveryFeeQuoteState.Idle -> {
              Icon(Icons.Filled.PinDrop, contentDescription = null, tint = JTOrange, modifier = Modifier.size(18.dp))
              Text(
                text = appText(
                  "Drop a pin on the map or tap GPS above to calculate distance-based delivery charges.",
                  "فاصلے کے مطابق ڈیلیوری چارجز جاننے کے لیے نقشے پر پن لگائیں یا اوپر GPS بٹن دبائیں۔"
                ),
                fontSize = 11.5.sp,
                color = JTTextSecondary,
                modifier = Modifier.weight(1f)
              )
            }
          }
        }
      }
    }
  }
}
