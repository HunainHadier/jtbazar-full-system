package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.OrderRecord
import com.example.data.repository.MarketplaceRepository
import com.example.data.supabase.VendorOrderStatus
import com.example.localization.appText
import com.example.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun MyOrdersScreen(
  onOrderClick: (OrderRecord) -> Unit,
  onExploreProducts: () -> Unit,
  onBack: () -> Unit,
  modifier: Modifier = Modifier
) {
  val orders by MarketplaceRepository.orders.collectAsState()
  val scope = rememberCoroutineScope()
  var otpEligibleIds by remember { mutableStateOf<Set<String>>(emptySet()) }
  var otpAvailabilityError by remember { mutableStateOf(false) }
  var otpLoadingId by remember { mutableStateOf<String?>(null) }
  var otpSent by remember { mutableStateOf<Map<String, CustomerOtpDispatchResult>>(emptyMap()) }
  var otpErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
  val orderIdsKey = orders.map { it.orderId }.sorted().joinToString(",")

  LaunchedEffect(orderIdsKey) {
    fetchCustomerDeliveryOtpEligibleOrderIds(orders.map { it.orderId }).fold(
      onSuccess = { ids ->
        otpEligibleIds = ids
        otpAvailabilityError = false
      },
      onFailure = { otpAvailabilityError = true }
    )
  }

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
          modifier = Modifier.testTag("orders_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
          text = appText("My Orders", "میرے آرڈرز"),
          fontSize = 18.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary
        )
      }
    },
    modifier = modifier.fillMaxSize()
  ) { paddingValues ->
    if (orders.isEmpty()) {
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
            Icon(Icons.Filled.ShoppingBag, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(40.dp))
          }
        }
        Spacer(modifier = Modifier.height(16.dp))
        Text(
          text = appText("No Orders Placed Yet", "ابھی تک کوئی آرڈر نہیں دیا گیا"),
          fontSize = 18.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
          text = appText(
            "Your purchases from verified Pakistani artisans and food vendors will appear here.",
            "تصدیق شدہ پاکستانی کاریگروں اور فوڈ فروشوں سے آپ کی خریداری یہاں نظر آئے گی۔"
          ),
          fontSize = 13.sp,
          color = JTTextSecondary,
          textAlign = androidx.compose.ui.text.style.TextAlign.Center
        )
        Spacer(modifier = Modifier.height(24.dp))
        Button(
          onClick = onExploreProducts,
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
          modifier = Modifier.height(44.dp)
        ) {
          Text(appText("Start Shopping", "خریداری شروع کریں"), fontWeight = FontWeight.Bold)
        }
      }
    } else {
      LazyColumn(
        modifier = Modifier
          .fillMaxSize()
          .padding(paddingValues),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
      ) {
        if (otpAvailabilityError) {
          item {
            Text(
              text = appText(
                "Delivery code availability could not be checked. Refresh after the driver picks up your parcel.",
                "ڈیلیوری کوڈ کی دستیابی چیک نہیں ہو سکی۔ ڈرائیور کے پارسل اٹھانے کے بعد تازہ کریں۔"
              ),
              fontSize = 12.sp,
              color = Color(0xFFB42318),
              modifier = Modifier.testTag("orders_otp_availability_error")
            )
          }
        }
        items(orders, key = { it.orderId }) { order ->
          val activeItems = order.items.filter { !it.vendorFulfillmentStatus.equals("cancelled", ignoreCase = true) && !it.deliveryStatus.equals("cancelled", ignoreCase = true) }
          val deliveredItems = if (order.orderStatus.equals("DELIVERED", ignoreCase = true)) activeItems.size else activeItems.count { it.deliveryStatus.equals("delivered", ignoreCase = true) }
          Surface(
            shape = RoundedCornerShape(14.dp),
            color = JTCardBg,
            border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { onOrderClick(order) }
              .testTag("order_item_${order.orderId}")
          ) {
            Column(modifier = Modifier.padding(16.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
              ) {
                Column {
                  Text(
                    text = order.orderNumber,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = JTTextPrimary
                  )
                  Text(
                    text = order.date.take(10),
                    fontSize = 11.sp,
                    color = JTTextSecondary
                  )
                }
                val canonical = VendorOrderStatus.parse(order.orderStatus) ?: VendorOrderStatus.PENDING
                Surface(
                  shape = RoundedCornerShape(8.dp),
                  color = when (canonical) {
                    VendorOrderStatus.DELIVERED,
                    VendorOrderStatus.READY_FOR_PICKUP -> Color(0xFFDEF7EC)
                    VendorOrderStatus.CANCELLED,
                    VendorOrderStatus.NOT_DELIVERED -> Color(0xFFFDE8E8)
                    VendorOrderStatus.CONFIRMED,
                    VendorOrderStatus.PROCESSING,
                    VendorOrderStatus.SHIPPED,
                    VendorOrderStatus.PARTIALLY_DELIVERED -> Color(0xFFE1EFFE)
                    VendorOrderStatus.PENDING -> JTPurpleContainer
                  }
                ) {
                  Text(
                    text = canonical.localizedLabel(),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = when (canonical) {
                      VendorOrderStatus.DELIVERED,
                      VendorOrderStatus.READY_FOR_PICKUP -> Color(0xFF03543F)
                      VendorOrderStatus.CANCELLED,
                      VendorOrderStatus.NOT_DELIVERED -> Color(0xFF9B1C1C)
                      VendorOrderStatus.CONFIRMED,
                      VendorOrderStatus.PROCESSING,
                      VendorOrderStatus.SHIPPED,
                      VendorOrderStatus.PARTIALLY_DELIVERED -> Color(0xFF1E429F)
                      VendorOrderStatus.PENDING -> JTPurplePrimary
                    },
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                  )
                }
              }

              Spacer(modifier = Modifier.height(10.dp))
              HorizontalDivider(color = JTBorder)
              Spacer(modifier = Modifier.height(10.dp))

              Text(
                text = appText(
                  "$deliveredItems of ${activeItems.size} items delivered • Total: Rs. ${String.format("%,d", order.grandTotal)}",
                  "${activeItems.size} میں سے $deliveredItems آئٹمز پہنچائے گئے • کل: Rs. ${String.format("%,d", order.grandTotal)}"
                ),
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = JTTextPrimary
              )

              if (order.address.addressLine.isNotBlank()) {
                Text(
                  text = appText(
                    "Delivering to: ${order.address.addressLine}, ${order.address.city}",
                    "پتہ: ${order.address.addressLine}، ${order.address.city}"
                  ),
                  fontSize = 12.sp,
                  color = JTTextSecondary,
                  maxLines = 1,
                  modifier = Modifier.padding(top = 2.dp)
                )
              }

              val isTerminal = order.orderStatus.equals("DELIVERED", ignoreCase = true) ||
                order.orderStatus.equals("CANCELLED", ignoreCase = true) ||
                order.orderStatus.equals("NOT_DELIVERED", ignoreCase = true)
              if (otpEligibleIds.contains(order.orderId) && !isTerminal) {
                Spacer(modifier = Modifier.height(12.dp))
                HorizontalDivider(color = JTBorder)
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                  text = appText("Secure delivery code", "محفوظ ڈیلیوری کوڈ"),
                  fontSize = 13.sp,
                  fontWeight = FontWeight.Bold,
                  color = JTTextPrimary
                )
                val sent = otpSent[order.orderId]
                if (sent != null) {
                  Text(
                    text = appText(
                      "A new delivery code was emailed to ${sent.maskedEmail ?: "your registered email"}. Check your inbox and spam folder. Valid for ${sent.expiresInMinutes} minutes.",
                      "نیا ڈیلیوری کوڈ ${sent.maskedEmail ?: "آپ کے رجسٹرڈ ای میل"} پر بھیج دیا گیا ہے۔ ان باکس اور اسپام چیک کریں۔ یہ ${sent.expiresInMinutes} منٹ تک درست ہے۔"
                    ),
                    fontSize = 11.sp,
                    color = Color(0xFF03543F),
                    modifier = Modifier.padding(top = 4.dp).testTag("orders_otp_sent_${order.orderId}")
                  )
                }
                val otpError = otpErrors[order.orderId]
                if (otpError != null) {
                  Text(
                    text = otpError,
                    fontSize = 11.sp,
                    color = Color(0xFFB42318),
                    modifier = Modifier.padding(top = 4.dp).testTag("orders_otp_error_${order.orderId}")
                  )
                }
                Button(
                  onClick = {
                    if (otpLoadingId != null) return@Button
                    otpLoadingId = order.orderId
                    scope.launch {
                      val assignmentStatus = fetchCustomerAssignmentStatus(order.orderId)
                      requestCustomerDeliveryOtp(order.orderId, order.orderStatus, assignmentStatus).fold(
                        onSuccess = { dispatched ->
                          otpSent = otpSent + (order.orderId to dispatched)
                          otpErrors = otpErrors - order.orderId
                        },
                        onFailure = { error ->
                          otpErrors = otpErrors + (
                            order.orderId to (error.message ?: appText(
                              "Delivery code could not be sent.",
                              "ڈیلیوری کوڈ نہیں بھیجا جا سکا۔"
                            ))
                            )
                        }
                      )
                      otpLoadingId = null
                    }
                  },
                  enabled = otpLoadingId == null,
                  shape = RoundedCornerShape(10.dp),
                  colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White),
                  modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp)
                    .testTag("orders_generate_otp_${order.orderId}")
                ) {
                  if (otpLoadingId == order.orderId) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                  } else {
                    Text(
                      text = if (sent != null) appText("Send a new code", "نیا کوڈ بھیجیں") else appText("Email delivery code", "ڈیلیوری کوڈ ای میل کریں"),
                      fontWeight = FontWeight.Bold,
                      fontSize = 12.sp
                    )
                  }
                }
              }

              Spacer(modifier = Modifier.height(12.dp))

              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
              ) {
                Text(
                  text = appText("Track Order Details", "آرڈر کی تفصیلات دیکھیں"),
                  fontSize = 12.sp,
                  fontWeight = FontWeight.Bold,
                  color = JTOrange
                )
                Spacer(modifier = Modifier.width(4.dp))
                Icon(
                  imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                  contentDescription = null,
                  tint = JTOrange,
                  modifier = Modifier.size(14.dp)
                )
              }
            }
          }
        }
      }
    }
  }
}
