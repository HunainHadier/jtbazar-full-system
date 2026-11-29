package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.AssignmentReturn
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
import com.example.data.repository.MarketplaceRepository
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseApiService
import com.example.data.supabase.SupabaseCustomerCaseDto
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.theme.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ReturnsRefundsScreen(
  onBack: () -> Unit,
  onOpenPolicy: () -> Unit = {},
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val returnWindowDays by MarketplaceRepository.returnWindowDays.collectAsState()
  val effectiveReturnDays = if (returnWindowDays > 0) returnWindowDays else 2
  val orders by MarketplaceRepository.orders.collectAsState()
  val deliveredOrders = orders.filter { it.orderStatus.equals("DELIVERED", ignoreCase = true) }

  var selectedOrderId by remember { mutableStateOf(deliveredOrders.firstOrNull()?.orderId ?: "") }
  var selectedItemId by remember { mutableStateOf("") }
  var caseType by remember { mutableStateOf("complaint") }
  var returnReason by remember { mutableStateOf("Damaged on delivery") }
  var description by remember { mutableStateOf("") }
  var isSubmitting by remember { mutableStateOf(false) }
  var evidencePath by remember { mutableStateOf<String?>(null) }
  var evidenceName by remember { mutableStateOf<String?>(null) }
  var cases by remember { mutableStateOf<List<SupabaseCustomerCaseDto>>(emptyList()) }
  var casesLoading by remember { mutableStateOf(true) }
  var casesError by remember { mutableStateOf<String?>(null) }

  val selectedOrder = deliveredOrders.firstOrNull { it.orderId == selectedOrderId }
  val selectedItem = selectedOrder?.items?.firstOrNull { it.id == selectedItemId }
  val requiresEvidence = caseType != "refund"

  val evidenceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
    if (uri == null || selectedOrderId.isBlank()) return@rememberLauncherForActivityResult
    scope.launch {
      isSubmitting = true
      val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
      val bytes = withContext(Dispatchers.IO) {
        context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
      }
      if (bytes == null) {
        Toast.makeText(context, AppLanguageManager.tr("Could not read that image.", "یہ تصویر پڑھی نہیں جا سکی۔"), Toast.LENGTH_SHORT).show()
        isSubmitting = false
        return@launch
      }
      SupabaseApiService.uploadComplaintEvidence(selectedOrderId, bytes, mime).fold(
        onSuccess = { path ->
          evidencePath = path
          evidenceName = uri.lastPathSegment ?: appText("Evidence image", "ثبوت کی تصویر")
        },
        onFailure = { error ->
          Toast.makeText(context, AppErrorMapper.sanitizeMessage(error.message, ErrorContext.GENERAL), Toast.LENGTH_LONG).show()
        }
      )
      isSubmitting = false
    }
  }

  fun loadCases() {
    scope.launch {
      casesLoading = true
      casesError = null
      MarketplaceRepository.refreshCustomerCases().fold(
        onSuccess = { cases = it },
        onFailure = { casesError = AppErrorMapper.sanitizeMessage(it.message, ErrorContext.GENERAL) }
      )
      casesLoading = false
    }
  }

  LaunchedEffect(Unit) { loadCases() }
  LaunchedEffect(selectedOrderId) {
    selectedItemId = selectedOrder?.items?.firstOrNull()?.id.orEmpty()
  }

  val returnReasons = listOf(
    "Damaged on delivery" to appText("Damaged on delivery", "ڈیلیوری کے دوران نقصان پہنچا"),
    "Defective or broken item" to appText("Defective or broken item", "خراب یا ٹوٹی ہوئی چیز"),
    "Item not as described" to appText("Item not as described", "چیز تفصیل کے مطابق نہیں"),
    "Missing parts or accessories" to appText("Missing parts or accessories", "پرزے یا لوازمات غائب ہیں"),
    "Wrong item received" to appText("Wrong item received", "غلط چیز موصول ہوئی")
  )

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
          modifier = Modifier.testTag("returns_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
          text = appText("Returns & Complaints", "واپسی اور شکایات"),
          fontSize = 18.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary
        )
      }
    },
    modifier = modifier.fillMaxSize()
  ) { paddingValues ->
    Column(
      modifier = Modifier
        .fillMaxSize()
        .padding(paddingValues)
        .verticalScroll(rememberScrollState())
        .padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
      // Policy Banner
      Surface(
        shape = RoundedCornerShape(14.dp),
        color = JTPurpleContainer,
        modifier = Modifier.fillMaxWidth().testTag("returns_policy_banner")
      ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.AutoMirrored.Filled.AssignmentReturn, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(26.dp))
            Spacer(modifier = Modifier.width(12.dp))
            Column {
              Text(
                text = appText(
                  "$effectiveReturnDays Calendar Days After Delivery",
                  "ڈیلیوری کے بعد $effectiveReturnDays کیلنڈر دن"
                ),
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                color = JTPurplePrimary
              )
              Text(
                text = appText(
                  "Every request is reviewed by JTBazar and is not automatically approved.",
                  "ہر درخواست کا جے ٹی بازار جائزہ لیتا ہے اور یہ خودکار طور پر منظور نہیں ہوتی۔"
                ),
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = JTTextPrimary
              )
            }
          }
          Text(
            text = appText(
              "Submit a request within $effectiveReturnDays calendar days if the wrong item/variant, damaged, defective, materially different or missing item arrived. Food & perishable items are reviewed separately by support. Keep original packaging and wait for JTBazar return instructions before sending any item back.",
              "اگر غلط چیز/ویریئنٹ، خراب، ناقص، تفصیل سے مختلف یا کم آئٹم موصول ہو تو $effectiveReturnDays کیلنڈر دنوں میں درخواست جمع کرائیں۔ کھانے اور جلد خراب ہونے والی اشیاء کا الگ جائزہ لیا جاتا ہے۔ اصل پیکنگ محفوظ رکھیں اور جے ٹی بازار کی ہدایات کے بغیر کوئی چیز واپس نہ بھیجیں۔"
            ),
            fontSize = 12.sp,
            color = JTTextSecondary,
            lineHeight = 17.sp
          )
          TextButton(
            onClick = onOpenPolicy,
            contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp),
            modifier = Modifier.testTag("returns_full_policy_btn")
          ) {
            Text(
              text = appText("Read full Returns & Complaints policy", "واپسی اور شکایات کی مکمل پالیسی پڑھیں"),
              fontSize = 12.sp,
              fontWeight = FontWeight.Bold,
              color = JTPurplePrimary
            )
          }
        }
      }

      Text(
        text = appText("File a Return Request", "واپسی کی درخواست جمع کریں"),
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      if (deliveredOrders.isEmpty()) {
        Surface(
          shape = RoundedCornerShape(12.dp),
          color = JTSurfaceVariant,
          modifier = Modifier.fillMaxWidth()
        ) {
          Column(
            modifier = Modifier.padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
          ) {
            Icon(Icons.Filled.Info, contentDescription = null, tint = JTTextSecondary, modifier = Modifier.size(28.dp))
            Spacer(modifier = Modifier.height(8.dp))
            Text(
              text = appText("No Delivered Orders Eligible", "کوئی اہل ڈیلیور شدہ آرڈر موجود نہیں"),
              fontWeight = FontWeight.Bold,
              fontSize = 14.sp,
              color = JTTextPrimary
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
              text = appText(
                "You do not have any recently delivered orders that qualify for return requests.",
                "آپ کے پاس حالیہ ڈیلیور شدہ کوئی ایسا آرڈر نہیں جو واپسی کی درخواست کے لیے اہل ہو۔"
              ),
              fontSize = 12.sp,
              color = JTTextSecondary,
              textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )
          }
        }
      } else {
        // Delivered order selector
        Text(appText("Select Delivered Order *", "ڈیلیور شدہ آرڈر منتخب کریں *"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
        deliveredOrders.forEach { ord ->
          Surface(
            shape = RoundedCornerShape(10.dp),
            color = if (selectedOrderId == ord.orderId) JTPurpleContainer.copy(alpha = 0.5f) else JTCardBg,
            border = androidx.compose.foundation.BorderStroke(1.dp, if (selectedOrderId == ord.orderId) JTPurplePrimary else JTBorder),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { selectedOrderId = ord.orderId }
              .padding(vertical = 2.dp)
          ) {
            Row(
              modifier = Modifier.padding(12.dp),
              verticalAlignment = Alignment.CenterVertically
            ) {
              RadioButton(
                selected = selectedOrderId == ord.orderId,
                onClick = { selectedOrderId = ord.orderId },
                colors = RadioButtonDefaults.colors(selectedColor = JTOrange)
              )
              Spacer(modifier = Modifier.width(8.dp))
              Column {
                Text(ord.orderNumber, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = JTTextPrimary)
                Text(
                  appText(
                    "Delivered on: ${ord.date.take(10)} • Rs. ${String.format("%,d", ord.grandTotal)}",
                    "ڈیلیوری کی تاریخ: ${ord.date.take(10)} • روپے ${String.format("%,d", ord.grandTotal)}"
                  ),
                  fontSize = 11.sp,
                  color = JTTextSecondary
                )
              }
            }
          }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Text(appText("Case type *", "کیس کی قسم *"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
        val caseTypes = listOf(
          "complaint" to appText("Complaint", "شکایت"),
          "return" to appText("Return", "واپسی"),
          "refund" to appText("Refund", "رقم کی واپسی")
        )
        caseTypes.forEach { (key, label) ->
          Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
              .fillMaxWidth()
              .clickable { caseType = key }
              .padding(vertical = 4.dp)
          ) {
            RadioButton(
              selected = caseType == key,
              onClick = { caseType = key },
              colors = RadioButtonDefaults.colors(selectedColor = JTOrange)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(label, fontSize = 13.sp, color = JTTextPrimary)
          }
        }

        Spacer(modifier = Modifier.height(8.dp))

        Text(appText("Select product from this order *", "اس آرڈر سے چیز منتخب کریں *"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
        if (selectedOrder?.items.isNullOrEmpty()) {
          Text(
            text = appText("No line items were found for this order.", "اس آرڈر کی کوئی لائن آئٹم نہیں ملی۔"),
            fontSize = 12.sp,
            color = JTTextSecondary
          )
        } else {
          selectedOrder?.items?.forEach { item ->
            Surface(
              shape = RoundedCornerShape(10.dp),
              color = if (selectedItemId == item.id) JTPurpleContainer.copy(alpha = 0.5f) else JTCardBg,
              border = androidx.compose.foundation.BorderStroke(1.dp, if (selectedItemId == item.id) JTPurplePrimary else JTBorder),
              modifier = Modifier
                .fillMaxWidth()
                .clickable { selectedItemId = item.id }
                .padding(vertical = 2.dp)
            ) {
              Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                RadioButton(
                  selected = selectedItemId == item.id,
                  onClick = { selectedItemId = item.id },
                  colors = RadioButtonDefaults.colors(selectedColor = JTOrange)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Column {
                  Text(item.product.title, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = JTTextPrimary)
                  Text(
                    text = listOfNotNull(
                      item.variantDisplayText,
                      "Qty: ${item.quantity}"
                    ).joinToString(" • "),
                    fontSize = 11.sp,
                    color = JTTextSecondary
                  )
                }
              }
            }
          }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // Return Reason
        Text(appText("Reason for Return *", "واپسی کی وجہ *"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
        returnReasons.forEach { (reasonKey, reasonLabel) ->
          Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
              .fillMaxWidth()
              .clickable { returnReason = reasonKey }
              .padding(vertical = 4.dp)
          ) {
            RadioButton(
              selected = returnReason == reasonKey,
              onClick = { returnReason = reasonKey },
              colors = RadioButtonDefaults.colors(selectedColor = JTOrange)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(reasonLabel, fontSize = 13.sp, color = JTTextPrimary)
          }
        }

        Spacer(modifier = Modifier.height(8.dp))

        // Details
        OutlinedTextField(
          value = description,
          onValueChange = { description = it },
          label = { Text(appText("Describe the issue *", "مسئلے کی تفصیل لکھیں *")) },
          placeholder = { Text(appText("Please explain the defect or discrepancy...", "براہ کرم خرابی یا فرق کی وضاحت کریں...")) },
          minLines = 3,
          maxLines = 5,
          modifier = Modifier.fillMaxWidth().testTag("return_description_input")
        )

        Spacer(modifier = Modifier.height(12.dp))

        Text(
          text = appText(
            if (requiresEvidence) "Product evidence image *" else "Evidence image (optional for refund)",
            if (requiresEvidence) "چیز کی ثبوت تصویر *" else "ثبوت کی تصویر (رقم کی واپسی کے لیے اختیاری)"
          ),
          fontSize = 13.sp,
          fontWeight = FontWeight.SemiBold,
          color = JTTextPrimary
        )
        Button(
          onClick = { evidenceLauncher.launch("image/*") },
          enabled = !isSubmitting && selectedOrderId.isNotBlank(),
          modifier = Modifier
            .fillMaxWidth()
            .height(44.dp)
            .testTag("return_evidence_picker"),
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White)
        ) {
          Text(appText("Choose evidence image", "ثبوت کی تصویر منتخب کریں"), fontWeight = FontWeight.Bold)
        }
        if (evidenceName != null) {
          Text(
            text = evidenceName.orEmpty(),
            fontSize = 11.sp,
            color = JTTextSecondary,
            modifier = Modifier.padding(top = 4.dp)
          )
        }

        Spacer(modifier = Modifier.height(12.dp))

        Button(
          onClick = {
            if (selectedOrderId.isBlank() || selectedItemId.isBlank()) {
              Toast.makeText(context, AppLanguageManager.tr("Select the exact product from your order.", "اپنے آرڈر سے درست چیز منتخب کریں۔"), Toast.LENGTH_SHORT).show()
              return@Button
            }
            if (requiresEvidence && evidencePath.isNullOrBlank()) {
              Toast.makeText(context, AppLanguageManager.tr("A product evidence image is required.", "چیز کی ثبوت تصویر ضروری ہے۔"), Toast.LENGTH_SHORT).show()
              return@Button
            }
            val reasonText = "$returnReason: ${description.trim()}".trim()
            if (reasonText.length !in 3..2000) {
              Toast.makeText(context, AppLanguageManager.tr("Enter a reason between 3 and 2,000 characters.", "3 سے 2000 حروف کے درمیان وجہ درج کریں۔"), Toast.LENGTH_SHORT).show()
              return@Button
            }
            isSubmitting = true
            scope.launch {
              MarketplaceRepository.submitReturnRequest(
                orderId = selectedOrderId,
                orderItemId = selectedItemId,
                sellerId = selectedItem?.product?.sellerId,
                caseType = caseType,
                reason = reasonText,
                evidencePath = evidencePath
              ).fold(
                onSuccess = {
                  description = ""
                  evidencePath = null
                  evidenceName = null
                  Toast.makeText(
                    context,
                    AppLanguageManager.tr(
                      "Request submitted. JTBazar will review it before any decision.",
                      "درخواست جمع ہو گئی۔ جے ٹی بازار جائزہ کے بعد فیصلہ کرے گا۔"
                    ),
                    Toast.LENGTH_LONG
                  ).show()
                  loadCases()
                },
                onFailure = { error ->
                  Toast.makeText(
                    context,
                    AppErrorMapper.sanitizeMessage(error.message, ErrorContext.GENERAL),
                    Toast.LENGTH_LONG
                  ).show()
                }
              )
              isSubmitting = false
            }
          },
          enabled = !isSubmitting && description.isNotBlank() && selectedOrderId.isNotBlank() && selectedItemId.isNotBlank(),
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
          modifier = Modifier.fillMaxWidth().height(48.dp).testTag("return_submit_button")
        ) {
          Text(appText("Submit Return Request", "واپسی کی درخواست جمع کریں"), fontWeight = FontWeight.Bold, fontSize = 14.sp)
        }
      }

      HorizontalDivider(color = JTBorder)
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Text(
          text = appText("My returns & complaints", "میری واپسی اور شکایات"),
          fontSize = 16.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary,
          modifier = Modifier.weight(1f)
        )
        TextButton(onClick = { loadCases() }, enabled = !casesLoading) {
          Text(appText("Refresh", "تازہ کریں"), color = JTPurplePrimary, fontWeight = FontWeight.Bold)
        }
      }

      if (casesError != null) {
        Text(text = casesError.orEmpty(), fontSize = 12.sp, color = Color(0xFFB42318))
      }

      if (casesLoading) {
        Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(color = JTOrange)
        }
      } else if (cases.isEmpty()) {
        Text(
          text = appText(
            "No cases yet. Open a case from a delivered order above.",
            "ابھی کوئی کیس نہیں۔ اوپر ڈیلیور شدہ آرڈر سے کیس کھولیں۔"
          ),
          fontSize = 12.sp,
          color = JTTextSecondary
        )
      } else {
        cases.forEach { item ->
          Surface(
            shape = RoundedCornerShape(12.dp),
            color = JTCardBg,
            border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
            modifier = Modifier.fillMaxWidth()
          ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                  text = item.caseType.replace("_", " ").uppercase(),
                  fontSize = 11.sp,
                  fontWeight = FontWeight.Bold,
                  color = JTPurplePrimary,
                  modifier = Modifier.weight(1f)
                )
                Text(text = item.status.replace("_", " "), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JTTextSecondary)
              }
              Text(text = item.orderNumber ?: item.orderId, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = JTTextPrimary)
              listOfNotNull(item.productName, item.productSku, item.productVariant).forEach { detail ->
                Text(text = detail, fontSize = 11.sp, color = JTTextSecondary)
              }
              Text(text = item.reason, fontSize = 12.sp, color = JTTextPrimary)
              if (!item.sellerResponse.isNullOrBlank()) {
                Text(
                  text = appText("Seller response: ${item.sellerResponse}", "فروشندہ کا جواب: ${item.sellerResponse}"),
                  fontSize = 11.sp,
                  color = JTTextSecondary
                )
              }
              if (!item.adminDecision.isNullOrBlank()) {
                Text(
                  text = appText("JTBazar decision: ${item.adminDecision}", "جے ٹی بازار کا فیصلہ: ${item.adminDecision}"),
                  fontSize = 11.sp,
                  color = JTTextSecondary
                )
              }
              if (!item.evidenceUrl.isNullOrBlank()) {
                TextButton(onClick = {
                  runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(item.evidenceUrl)))
                  }
                }) {
                  Text(appText("View evidence", "ثبوت دیکھیں"), color = JTPurplePrimary, fontWeight = FontWeight.Bold)
                }
              }
            }
          }
        }
      }
    }
  }
}
