package com.example.ui.screens

import android.widget.Toast
import android.app.Activity
import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import com.example.location.AddressReverseGeocoder
import com.example.location.LocationFetchResult
import com.example.location.LocationResolver
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.DeliveryAddress
import com.example.data.repository.MarketplaceRepository
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.theme.*

@Composable
fun MyAddressesScreen(
  onBack: () -> Unit,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val addresses by MarketplaceRepository.addresses.collectAsState()
  val selectedAddress by MarketplaceRepository.selectedAddress.collectAsState()

  var showAddAddressSheet by remember { mutableStateOf(false) }
  var editingAddress by remember { mutableStateOf<DeliveryAddress?>(null) }

  Scaffold(
    containerColor = Color.White,
    topBar = {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .statusBarsPadding()
          .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        IconButton(
          onClick = onBack,
          modifier = Modifier.testTag("addresses_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
          text = appText("My Addresses", "میرے پتے"),
          fontSize = 18.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary
        )
      }
    },
    floatingActionButton = {
      FloatingActionButton(
        onClick = {
          editingAddress = null
          showAddAddressSheet = true
        },
        containerColor = JTOrange,
        contentColor = Color.White,
        modifier = Modifier.testTag("fab_add_address")
      ) {
        Icon(Icons.Filled.Add, contentDescription = appText("Add Address", "پتہ شامل کریں"))
      }
    },
    modifier = modifier.fillMaxSize()
  ) { paddingValues ->
    if (addresses.isEmpty()) {
      Column(
        modifier = Modifier
          .fillMaxSize()
          .padding(paddingValues)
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
            Icon(Icons.Filled.LocationOn, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(40.dp))
          }
        }
        Spacer(modifier = Modifier.height(16.dp))
        Text(
          text = appText("No Saved Addresses", "کوئی محفوظ شدہ پتہ نہیں"),
          fontSize = 18.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
          text = appText("Add your home, office, or family delivery address for swift checkout.", "تیز چیک آؤٹ کے لیے اپنے گھر، دفتر یا خاندان کا ترسیلی پتہ شامل کریں۔"),
          fontSize = 13.sp,
          color = JTTextSecondary,
          textAlign = androidx.compose.ui.text.style.TextAlign.Center
        )
        Spacer(modifier = Modifier.height(20.dp))
        Button(
          onClick = {
            editingAddress = null
            showAddAddressSheet = true
          },
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
          modifier = Modifier.height(44.dp)
        ) {
          Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(modifier = Modifier.width(6.dp))
          Text(appText("Add New Address", "نیا پتہ شامل کریں"), fontWeight = FontWeight.Bold)
        }
      }
    } else {
      LazyColumn(
        modifier = Modifier
          .fillMaxSize()
          .padding(paddingValues),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        items(addresses, key = { it.id }) { address ->
          val isSelected = selectedAddress?.id == address.id
          Surface(
            shape = RoundedCornerShape(14.dp),
            color = if (isSelected) JTPurpleContainer.copy(alpha = 0.35f) else JTCardBg,
            border = androidx.compose.foundation.BorderStroke(
              1.dp,
              if (isSelected) JTPurplePrimary else JTBorder
            ),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { MarketplaceRepository.selectAddress(address) }
              .testTag("address_item_${address.id}")
          ) {
            Row(
              modifier = Modifier.padding(16.dp),
              verticalAlignment = Alignment.Top
            ) {
              Icon(
                imageVector = if (address.tag.equals("WORK", true)) Icons.Filled.Work else Icons.Filled.Home,
                contentDescription = null,
                tint = JTPurplePrimary,
                modifier = Modifier.size(24.dp)
              )
              Spacer(modifier = Modifier.width(12.dp))
              Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                  Text(
                    text = address.name,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    color = JTTextPrimary
                  )
                  Spacer(modifier = Modifier.width(8.dp))
                  Surface(
                    shape = RoundedCornerShape(4.dp),
                    color = JTSurfaceVariant
                  ) {
                    val tagDisplay = when (address.tag.uppercase()) {
                      "HOME" -> appText("HOME", "گھر")
                      "WORK" -> appText("WORK", "دفتر")
                      "OTHER" -> appText("OTHER", "دیگر")
                      else -> address.tag
                    }
                    Text(
                      text = tagDisplay,
                      fontSize = 10.sp,
                      fontWeight = FontWeight.Bold,
                      color = JTPurplePrimary,
                      modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                  }
                  if (address.isDefault) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Surface(
                      shape = RoundedCornerShape(4.dp),
                      color = Color(0xFFDEF7EC)
                    ) {
                      Text(
                        text = appText("DEFAULT", "بنیادی"),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF03543F),
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                      )
                    }
                  }
                }

                Spacer(modifier = Modifier.height(4.dp))
                Text(
                  text = listOf(address.addressLine, address.area, address.city).filter { it.isNotBlank() }.joinToString(", "),
                  fontSize = 12.sp,
                  color = JTTextPrimary
                )
                Text(
                  text = address.phone,
                  fontSize = 12.sp,
                  color = JTTextSecondary
                )
                if (address.deliveryInstructions.isNotBlank()) {
                  Text(
                    text = address.deliveryInstructions,
                    fontSize = 11.sp,
                    color = JTTextSecondary,
                    maxLines = 2,
                    modifier = Modifier.padding(top = 2.dp)
                  )
                }
              }

              Row(verticalAlignment = Alignment.CenterVertically) {
                if (!address.isDefault) {
                  IconButton(
                    onClick = {
                      MarketplaceRepository.addOrUpdateAddress(address.copy(isDefault = true)) { result ->
                        val message = if (result.isSuccess) {
                          AppLanguageManager.tr("Default address updated", "بنیادی پتہ اپ ڈیٹ ہو گیا")
                        } else {
                          AppLanguageManager.tr("Default address could not be updated.", "بنیادی پتہ اپ ڈیٹ نہیں ہو سکا۔")
                        }
                        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                      }
                    },
                    modifier = Modifier.size(32.dp).testTag("address_make_default_${address.id}")
                  ) {
                    Icon(
                      imageVector = Icons.Filled.Star,
                      contentDescription = appText("Make default", "بنیادی مقرر کریں"),
                      tint = JTAmber,
                      modifier = Modifier.size(18.dp)
                    )
                  }
                }
                IconButton(
                  onClick = {
                    editingAddress = address
                    showAddAddressSheet = true
                  },
                  modifier = Modifier.size(32.dp).testTag("address_edit_${address.id}")
                ) {
                  Icon(
                    imageVector = Icons.Filled.Edit,
                    contentDescription = appText("Edit address", "پتہ میں ترمیم"),
                    tint = JTPurplePrimary,
                    modifier = Modifier.size(18.dp)
                  )
                }
                IconButton(
                  onClick = {
                    MarketplaceRepository.deleteAddress(address.id)
                    Toast.makeText(context, AppLanguageManager.tr("Address deleted", "پتہ حذف کر دیا گیا"), Toast.LENGTH_SHORT).show()
                  },
                  modifier = Modifier.size(32.dp)
                ) {
                  Icon(
                    imageVector = Icons.Filled.DeleteOutline,
                    contentDescription = appText("Delete", "حذف کریں"),
                    tint = Color(0xFFDC2626),
                    modifier = Modifier.size(18.dp)
                  )
                }
              }
            }
          }
        }
      }
    }
  }

  if (showAddAddressSheet) {
    AddAddressDialog(
      initialAddress = editingAddress,
      onDismiss = {
        showAddAddressSheet = false
        editingAddress = null
      },
      onSaved = {
        showAddAddressSheet = false
        editingAddress = null
        Toast.makeText(context, AppLanguageManager.tr("Address saved", "پتہ محفوظ ہو گیا"), Toast.LENGTH_SHORT).show()
      }
    )
  }
}

@Composable
private fun AddAddressDialog(
  initialAddress: DeliveryAddress?,
  onDismiss: () -> Unit,
  onSaved: () -> Unit
) {
  val isEditing = initialAddress != null
  var name by remember(initialAddress) { mutableStateOf(initialAddress?.name.orEmpty()) }
  var phone by remember(initialAddress) { mutableStateOf(initialAddress?.phone.orEmpty()) }
  var street by remember(initialAddress) { mutableStateOf(initialAddress?.addressLine.orEmpty()) }
  var area by remember(initialAddress) { mutableStateOf(initialAddress?.area.orEmpty()) }
  var city by remember(initialAddress) { mutableStateOf(initialAddress?.city.orEmpty()) }
  var province by remember(initialAddress) { mutableStateOf(initialAddress?.province.orEmpty()) }
  var postalCode by remember(initialAddress) { mutableStateOf(initialAddress?.postalCode.orEmpty()) }
  var locationLabel by remember(initialAddress) { mutableStateOf(initialAddress?.locationLabel.orEmpty()) }
  var deliveryInstructions by remember(initialAddress) { mutableStateOf(initialAddress?.deliveryInstructions.orEmpty()) }
  var tag by remember(initialAddress) { mutableStateOf(initialAddress?.tag?.ifBlank { "HOME" } ?: "HOME") }
  var isDefault by remember(initialAddress) { mutableStateOf(initialAddress?.isDefault ?: false) }
  var latitude by remember(initialAddress) { mutableStateOf(initialAddress?.latitude) }
  var longitude by remember(initialAddress) { mutableStateOf(initialAddress?.longitude) }
  var locating by remember { mutableStateOf(false) }
  var saving by remember { mutableStateOf(false) }
  var validationError by remember { mutableStateOf<String?>(null) }
  var locationMessage by remember { mutableStateOf<String?>(null) }
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  lateinit var startLocationFetch: () -> Unit

  val locationSettingsLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.StartIntentSenderForResult()
  ) { result ->
    if (result.resultCode == Activity.RESULT_OK) {
      startLocationFetch()
    } else {
      locating = false
      locationMessage = AppLanguageManager.tr("Turn on device location / GPS to detect your address.", "اپنا پتہ معلوم کرنے کے لیے ڈیوائس لوکیشن / GPS آن کریں۔")
    }
  }

  startLocationFetch = {
    locating = true
    locationMessage = null
    scope.launch {
      try {
        when (val result = LocationResolver.fetchCurrentLocation(context)) {
          is LocationFetchResult.Success -> {
            val location = result.location
            latitude = location.latitude
            longitude = location.longitude
            val resolved = AddressReverseGeocoder.resolve(context, location.latitude, location.longitude)
            if (resolved != null) {
              if (resolved.street.isNotBlank()) street = resolved.street
              if (resolved.area.isNotBlank()) area = resolved.area
              if (resolved.city.isNotBlank()) city = resolved.city
              locationMessage = if (resolved.street.isBlank()) {
                AppLanguageManager.tr("Location found. Please enter your street and house number.", "مقام مل گیا۔ براہ کرم اپنی گلی اور مکان نمبر درج کریں۔")
              } else {
                AppLanguageManager.tr("Address detected. Please verify your house number.", "پتہ مل گیا۔ براہ کرم اپنے مکان نمبر کی تصدیق کریں۔")
              }
            } else {
              locationMessage = AppLanguageManager.tr("GPS captured. Please enter street and area manually.", "GPS نقاط حاصل ہو گئے۔ براہ کرم گلی اور علاقہ دستی طور پر درج کریں۔")
            }
            locating = false
          }
          is LocationFetchResult.NeedsResolution -> {
            runCatching {
              val request = IntentSenderRequest.Builder(result.exception.resolution).build()
              locationSettingsLauncher.launch(request)
            }.onFailure {
              locating = false
              locationMessage = AppLanguageManager.tr("Turn on device location / GPS and try again.", "ڈیوائس لوکیشن / GPS آن کریں اور دوبارہ کوشش کریں۔")
            }
          }
          is LocationFetchResult.Failure -> {
            locating = false
            locationMessage = result.message
          }
        }
      } catch (_: Exception) {
        locating = false
        locationMessage = AppLanguageManager.tr("Unable to detect location. Please try again.", "مقام معلوم نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔")
      }
    }
  }

  val locationPermissionLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions()
  ) { permissions ->
    val granted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
      permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
    if (!granted) {
      locating = false
      locationMessage = AppLanguageManager.tr("Location permission is needed to detect your address.", "آپ کا پتہ معلوم کرنے کے لیے مقام کی اجازت درکار ہے۔")
    } else {
      startLocationFetch()
    }
  }

  AlertDialog(
    onDismissRequest = onDismiss,
    title = {
      Text(
        if (isEditing) appText("Edit Delivery Address", "ترسیل کا پتہ میں ترمیم کریں")
        else appText("Add Delivery Address", "ترسیل کا پتہ شامل کریں"),
        fontWeight = FontWeight.Bold,
        fontSize = 16.sp
      )
    },
    text = {
      Column(
        modifier = Modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp)
      ) {
        OutlinedButton(
          enabled = !locating,
          onClick = {
            if (LocationResolver.hasLocationPermission(context)) startLocationFetch()
            else locationPermissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
          },
          modifier = Modifier.fillMaxWidth()
        ) {
          Icon(Icons.Filled.MyLocation, contentDescription = null)
          Spacer(modifier = Modifier.width(6.dp))
          Text(if (locating) appText("Detecting address...", "پتہ تلاش کیا جا رہا ہے...") else appText("Use Current Location", "موجودہ مقام استعمال کریں"))
        }
        locationMessage?.let { Text(it, color = JTTextSecondary, fontSize = 11.sp) }
        OutlinedTextField(
          value = name,
          onValueChange = { name = it },
          label = { Text(appText("Recipient Name *", "وصول کنندہ کا نام *")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = phone,
          onValueChange = { phone = it },
          label = { Text(appText("Phone Number *", "فون نمبر *")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = street,
          onValueChange = { street = it },
          label = { Text(appText("Street Address *", "گلی کا پتہ *")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = area,
          onValueChange = { area = it },
          label = { Text(appText("Area / Locality", "علاقہ / محلہ")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = city,
          onValueChange = { city = it },
          label = { Text(appText("City *", "شہر *")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = province,
          onValueChange = { province = it.take(80) },
          label = { Text(appText("Province", "صوبہ")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = postalCode,
          onValueChange = { postalCode = it.filter(Char::isDigit).take(10) },
          label = { Text(appText("Postal Code", "پوسٹل کوڈ")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = locationLabel,
          onValueChange = { locationLabel = it.take(60) },
          label = { Text(appText("Save location as (Home, Office, Parents...)", "مقام کا نام محفوظ کریں (گھر، دفتر، والدین...)")) },
          singleLine = true,
          modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
          value = deliveryInstructions,
          onValueChange = { deliveryInstructions = it.take(500) },
          label = { Text(appText("Delivery instructions", "ترسیل کی ہدایات")) },
          minLines = 2,
          maxLines = 4,
          modifier = Modifier.fillMaxWidth()
        )

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          listOf("HOME", "WORK", "OTHER").forEach { t ->
            val chipLabel = when (t) {
              "HOME" -> appText("HOME", "گھر")
              "WORK" -> appText("WORK", "دفتر")
              else -> appText("OTHER", "دیگر")
            }
            FilterChip(
              selected = tag == t,
              onClick = { tag = t },
              label = { Text(chipLabel, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
            )
          }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
          Checkbox(checked = isDefault, onCheckedChange = { isDefault = it })
          Spacer(modifier = Modifier.width(4.dp))
          Text(appText("Set as default delivery address", "بنیادی ترسیلی پتے کے طور پر مقرر کریں"), fontSize = 12.sp)
        }

        validationError?.let { err ->
          Text(
            text = err,
            color = MaterialTheme.colorScheme.error,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium
          )
        }
      }
    },
    confirmButton = {
      Button(
        enabled = !saving && !locating,
        onClick = {
          val cleanName = name.trim()
          val cleanPhone = phone.trim()
          val cleanStreet = street.trim()
          val cleanArea = area.trim()
          val cleanCity = city.trim()
          val cleanProvince = province.trim()
          val cleanPostalCode = postalCode.trim()
          val cleanLocationLabel = locationLabel.trim()
          val cleanDeliveryInstructions = deliveryInstructions.trim()

          val err = when {
            cleanName.isEmpty() -> AppLanguageManager.tr("Please enter recipient name.", "براہ کرم وصول کنندہ کا نام درج کریں۔")
            !com.example.data.supabase.SupabaseApiService.isValidPakistaniMobile(cleanPhone) ->
              AppLanguageManager.tr(
                "Enter a valid Pakistani mobile number like 03001234567 or +923001234567.",
                "درست پاکستانی موبائل نمبر درج کریں جیسے 03001234567 یا +923001234567۔"
              )
            cleanStreet.length < 3 -> AppLanguageManager.tr("Please enter a complete street address (at least 3 characters).", "براہ کرم مکمل گلی کا پتہ درج کریں (کم از کم 3 حروف)۔")
            cleanCity.isEmpty() -> AppLanguageManager.tr("Please enter your city.", "براہ کرم اپنا شہر درج کریں۔")
            cleanLocationLabel.length > 60 -> AppLanguageManager.tr("Location label must be 60 characters or fewer.", "مقام کا نام 60 حروف یا اس سے کم ہونا چاہیے۔")
            cleanDeliveryInstructions.length > 500 -> AppLanguageManager.tr("Delivery instructions must be 500 characters or fewer.", "ترسیل کی ہدایات 500 حروف یا اس سے کم ہونی چاہیے۔")
            else -> null
          }
          if (err != null) {
            validationError = err
            return@Button
          }
          validationError = null
          val normalizedPhone = runCatching {
            com.example.data.supabase.SupabaseApiService.normalizePakistaniMobile(cleanPhone)
          }.getOrDefault(cleanPhone)
          saving = true
          MarketplaceRepository.addOrUpdateAddress(
            DeliveryAddress(
              id = initialAddress?.id?.takeIf { it.isNotBlank() } ?: "addr_${System.currentTimeMillis()}",
              name = cleanName,
              phone = normalizedPhone,
              addressLine = cleanStreet,
              area = cleanArea,
              city = cleanCity,
              province = cleanProvince,
              tag = tag,
              isDefault = isDefault,
              latitude = latitude,
              longitude = longitude,
              postalCode = cleanPostalCode.takeIf { it.isNotBlank() },
              deliveryInstructions = cleanDeliveryInstructions,
              locationLabel = cleanLocationLabel
            )
          ) { result ->
            saving = false
            result.onSuccess { onSaved() }
              .onFailure { failure ->
                validationError = failure.message ?: AppLanguageManager.tr("Your delivery address could not be saved. Please try again.", "آپ کا ترسیلی پتہ محفوظ نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔")
              }
          }
        },
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange)
      ) {
        if (saving) {
          CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color.White)
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Saving...", "محفوظ ہو رہا ہے..."))
        } else {
          Text(
            if (isEditing) appText("Save Changes", "تبدیلیاں محفوظ کریں")
            else appText("Save Address", "پتہ محفوظ کریں")
          )
        }
      }
    },
    dismissButton = {
      TextButton(enabled = !saving, onClick = onDismiss) { Text(appText("Cancel", "منسوخ کریں")) }
    }
  )
}
