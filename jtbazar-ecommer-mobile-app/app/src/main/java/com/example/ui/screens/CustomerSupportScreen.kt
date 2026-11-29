package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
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
import com.example.data.repository.MarketplaceRepository
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseSupportMessageDto
import com.example.data.supabase.SupabaseSupportTicketDto
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CustomerSupportScreen(
  onBack: () -> Unit,
  onOpenPolicies: () -> Unit = {},
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val coroutineScope = rememberCoroutineScope()
  val storeSettings by MarketplaceRepository.storeSettings.collectAsState()
  val supportEmail = storeSettings?.supportEmail?.takeIf { it.isNotBlank() } ?: "jtbazar2423@gmail.com"
  val supportPhone = storeSettings?.supportPhone?.takeIf { it.isNotBlank() } ?: "+92 370 0822507"
  val supportWhatsapp = storeSettings?.supportWhatsapp?.takeIf { it.isNotBlank() } ?: "+923700822507"
  var subject by remember { mutableStateOf("") }
  var message by remember { mutableStateOf("") }
  var category by remember { mutableStateOf("Order Delivery") }
  var isSubmitting by remember { mutableStateOf(false) }
  var tickets by remember { mutableStateOf<List<SupabaseSupportTicketDto>>(emptyList()) }
  var ticketsLoading by remember { mutableStateOf(true) }
  var ticketsError by remember { mutableStateOf<String?>(null) }
  var selectedTicketId by remember { mutableStateOf<String?>(null) }
  var messages by remember { mutableStateOf<List<SupabaseSupportMessageDto>>(emptyList()) }
  var messagesLoading by remember { mutableStateOf(false) }
  var reply by remember { mutableStateOf("") }
  var isReplying by remember { mutableStateOf(false) }

  val selectedTicket = tickets.firstOrNull { it.id == selectedTicketId }

  fun loadTickets() {
    coroutineScope.launch {
      ticketsLoading = true
      ticketsError = null
      MarketplaceRepository.refreshSupportTickets().fold(
        onSuccess = { rows ->
          tickets = rows
          if (selectedTicketId != null && rows.none { it.id == selectedTicketId }) {
            selectedTicketId = null
            messages = emptyList()
          }
        },
        onFailure = { ticketsError = AppErrorMapper.sanitizeMessage(it.message, ErrorContext.SUPPORT) }
      )
      ticketsLoading = false
    }
  }

  fun loadMessages(ticketId: String) {
    coroutineScope.launch {
      messagesLoading = true
      MarketplaceRepository.refreshSupportMessages(ticketId).fold(
        onSuccess = { messages = it },
        onFailure = {
          Toast.makeText(
            context,
            AppErrorMapper.sanitizeMessage(it.message, ErrorContext.SUPPORT),
            Toast.LENGTH_LONG
          ).show()
        }
      )
      messagesLoading = false
    }
  }

  LaunchedEffect(Unit) { loadTickets() }
  LaunchedEffect(selectedTicketId) {
    val id = selectedTicketId
    if (id != null) loadMessages(id) else messages = emptyList()
  }

  val categories = listOf(
    "Order Delivery" to appText("Order Delivery", "آرڈر ڈیلیوری"),
    "Payment & Refund" to appText("Payment & Refund", "ادائیگی اور واپسی"),
    "Product Quality" to appText("Product Quality", "پروڈکٹ کا معیار"),
    "Vendor Experience" to appText("Vendor Experience", "فروشندہ کا تجربہ"),
    "App Issue" to appText("App Issue", "ایپ کا مسئلہ"),
    "Other" to appText("Other", "دیگر")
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
          modifier = Modifier.testTag("support_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
          text = appText("Customer Support & Complaints", "کسٹمر سپورٹ اور شکایات"),
          fontSize = 17.sp,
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
      // Direct Contact Card
      Surface(
        shape = RoundedCornerShape(14.dp),
        color = JTPurpleContainer,
        modifier = Modifier.fillMaxWidth()
      ) {
        Column(modifier = Modifier.padding(16.dp)) {
          Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.HeadsetMic, contentDescription = null, tint = JTPurplePrimary, modifier = Modifier.size(24.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(appText("Need Quick Assistance?", "فوری مدد درکار ہے؟"), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = JTPurplePrimary)
          }
          Spacer(modifier = Modifier.height(8.dp))
          Text(
            text = appText(
              "Questions about an order, delivery or a seller can be sent to our support team. Please include your order number and affected item so we can help faster.",
              "آرڈر، ترسیل یا فروشندہ کے بارے میں سوالات ہماری سپورٹ ٹیم کو بھیجے جا سکتے ہیں۔ جلد مدد کے لیے اپنا آرڈر نمبر اور متاثرہ آئٹم ضرور شامل کریں۔"
            ),
            fontSize = 12.sp,
            color = JTTextSecondary,
            lineHeight = 16.sp
          )
          Spacer(modifier = Modifier.height(12.dp))
          FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            Button(
              onClick = {
                val intent = Intent(Intent.ACTION_SENDTO).apply {
                  data = Uri.parse("mailto:$supportEmail?subject=Customer Support Inquiry")
                }
                runCatching { context.startActivity(intent) }.onFailure {
                  Toast.makeText(context, supportEmail, Toast.LENGTH_SHORT).show()
                }
              },
              shape = RoundedCornerShape(8.dp),
              colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary),
              contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
              modifier = Modifier.testTag("support_email_button")
            ) {
              Icon(Icons.Filled.Email, contentDescription = null, modifier = Modifier.size(14.dp))
              Spacer(modifier = Modifier.width(6.dp))
              Text(supportEmail, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
            OutlinedButton(
              onClick = {
                val cleanWa = supportWhatsapp.replace("+", "").replace(" ", "").trim()
                val waIntent = Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$cleanWa"))
                runCatching { context.startActivity(waIntent) }.onFailure {
                  Toast.makeText(context, supportPhone, Toast.LENGTH_SHORT).show()
                }
              },
              shape = RoundedCornerShape(8.dp),
              contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
              modifier = Modifier.testTag("support_phone_button")
            ) {
              Icon(Icons.Filled.Phone, contentDescription = null, modifier = Modifier.size(14.dp), tint = JTPurplePrimary)
              Spacer(modifier = Modifier.width(6.dp))
              Text(supportPhone, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JTPurplePrimary)
            }
            OutlinedButton(
              onClick = onOpenPolicies,
              shape = RoundedCornerShape(8.dp),
              contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
              modifier = Modifier.testTag("support_policies_button")
            ) {
              Icon(Icons.Filled.Description, contentDescription = null, modifier = Modifier.size(14.dp), tint = JTOrangeDark)
              Spacer(modifier = Modifier.width(6.dp))
              Text(appText("FAQ & Policies", "سوالات اور پالیسیاں"), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JTOrangeDark)
            }
          }
        }
      }

      Text(
        text = appText("Submit a Support Ticket / Complaint", "سپورٹ ٹکٹ / شکایت جمع کریں"),
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      // Category Selection Chips
      Text(appText("Inquiry Category *", "استفسار کا زمرہ *"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = JTTextPrimary)
      FlowRow(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        categories.forEach { (catKey, catLabel) ->
          FilterChip(
            selected = category == catKey,
            onClick = { category = catKey },
            label = { Text(catLabel, fontSize = 11.sp) }
          )
        }
      }

      // Subject
      OutlinedTextField(
        value = subject,
        onValueChange = { subject = it },
        label = { Text(appText("Subject *", "موضوع *")) },
        placeholder = { Text(appText("Brief summary of your inquiry", "اپنے استفسار کا مختصر خلاصہ")) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth().testTag("support_subject_input")
      )

      // Message
      OutlinedTextField(
        value = message,
        onValueChange = { message = it },
        label = { Text(appText("Detailed Description *", "مکمل تفصیل *")) },
        placeholder = { Text(appText("Please describe the issue or inquiry in detail...", "براہ کرم مسئلے یا استفسار کی مکمل تفصیل بیان کریں...")) },
        minLines = 4,
        maxLines = 8,
        modifier = Modifier.fillMaxWidth().testTag("support_message_input")
      )

      Button(
        onClick = {
          val cleanSubject = "[$category] ${subject.trim()}"
          val cleanMessage = message.trim()
          if (cleanSubject.length < 3 || cleanMessage.length < 10) {
            Toast.makeText(
              context,
              AppLanguageManager.tr(
                "Subject needs at least 3 characters and details at least 10 characters.",
                "موضوع کم از کم 3 اور تفصیل کم از کم 10 حروف کی ہو۔"
              ),
              Toast.LENGTH_SHORT
            ).show()
            return@Button
          }

          isSubmitting = true
          coroutineScope.launch {
            MarketplaceRepository.createSupportTicket(cleanSubject, cleanMessage).fold(
              onSuccess = { ticket ->
                subject = ""
                message = ""
                loadTickets()
                selectedTicketId = ticket.id
                Toast.makeText(
                  context,
                  AppLanguageManager.tr("Support request submitted successfully.", "سپورٹ کی درخواست کامیابی سے جمع ہو گئی۔"),
                  Toast.LENGTH_LONG
                ).show()
              },
              onFailure = { error ->
                Toast.makeText(
                  context,
                  AppErrorMapper.sanitizeMessage(error.message, ErrorContext.SUPPORT),
                  Toast.LENGTH_LONG
                ).show()
              }
            )
            isSubmitting = false
          }
        },
        enabled = !isSubmitting && subject.isNotBlank() && message.isNotBlank(),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
        modifier = Modifier.fillMaxWidth().height(48.dp).testTag("support_submit_button")
      ) {
        Text(appText("Submit Support Request", "سپورٹ درخواست جمع کریں"), fontWeight = FontWeight.Bold, fontSize = 14.sp)
      }

      HorizontalDivider(color = JTBorder)

      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Text(
          text = appText("Your support conversations", "آپ کی سپورٹ گفتگو"),
          fontSize = 16.sp,
          fontWeight = FontWeight.Bold,
          color = JTTextPrimary,
          modifier = Modifier.weight(1f)
        )
        TextButton(onClick = { loadTickets() }, enabled = !ticketsLoading) {
          Text(appText("Refresh", "تازہ کریں"), color = JTPurplePrimary, fontWeight = FontWeight.Bold)
        }
      }

      if (ticketsError != null) {
        Text(text = ticketsError.orEmpty(), fontSize = 12.sp, color = Color(0xFFB42318))
      }

      if (ticketsLoading) {
        Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(color = JTOrange)
        }
      } else if (tickets.isEmpty()) {
        Text(
          text = appText(
            "No support conversations yet. Create one above and continue the thread here.",
            "ابھی کوئی سپورٹ گفتگو نہیں۔ اوپر درخواست بنائیں اور یہاں گفتگو جاری رکھیں۔"
          ),
          fontSize = 12.sp,
          color = JTTextSecondary
        )
      } else {
        tickets.forEach { ticket ->
          Surface(
            shape = RoundedCornerShape(12.dp),
            color = if (ticket.id == selectedTicketId) JTPurpleContainer else JTCardBg,
            border = androidx.compose.foundation.BorderStroke(
              1.dp,
              if (ticket.id == selectedTicketId) JTPurplePrimary else JTBorder
            ),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { selectedTicketId = ticket.id }
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                  text = ticket.subject,
                  fontSize = 13.sp,
                  fontWeight = FontWeight.Bold,
                  color = JTTextPrimary,
                  modifier = Modifier.weight(1f)
                )
                Text(
                  text = ticket.status.replace("_", " "),
                  fontSize = 10.sp,
                  color = JTPurplePrimary,
                  fontWeight = FontWeight.Bold
                )
              }
              Text(text = ticket.message, fontSize = 12.sp, color = JTTextSecondary, maxLines = 2)
              Text(text = supportTime(ticket.updatedAt), fontSize = 10.sp, color = JTTextSecondary)
            }
          }
        }
      }

      if (selectedTicket != null) {
        HorizontalDivider(color = JTBorder)
        Row(
          modifier = Modifier.fillMaxWidth(),
          verticalAlignment = Alignment.CenterVertically
        ) {
          Text(
            text = appText("Conversation", "گفتگو"),
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            color = JTTextPrimary,
            modifier = Modifier.weight(1f)
          )
          IconButton(onClick = { selectedTicketId?.let { loadMessages(it) } }, enabled = !messagesLoading) {
            Icon(Icons.Filled.Refresh, contentDescription = appText("Refresh messages", "پیغامات تازہ کریں"), tint = JTPurplePrimary)
          }
          IconButton(onClick = { selectedTicketId = null }) {
            Icon(Icons.Filled.Close, contentDescription = appText("Close conversation", "گفتگو بند کریں"), tint = JTTextSecondary)
          }
        }

        if (messagesLoading) {
          Box(modifier = Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = JTOrange)
          }
        } else {
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .heightIn(max = 340.dp)
              .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            SupportBubble(
              author = appText("You", "آپ"),
              time = supportTime(selectedTicket.createdAt),
              text = selectedTicket.message,
              isAdmin = false
            )
            messages.forEach { item ->
              SupportBubble(
                author = if (item.senderRole.equals("admin", ignoreCase = true)) {
                  appText("JTBazar Support", "جے ٹی بازار سپورٹ")
                } else {
                  appText("You", "آپ")
                },
                time = supportTime(item.createdAt),
                text = item.message,
                isAdmin = item.senderRole.equals("admin", ignoreCase = true)
              )
            }
            if (messages.isEmpty() && !selectedTicket.adminResponse.isNullOrBlank()) {
              SupportBubble(
                author = appText("JTBazar Support", "جے ٹی بازار سپورٹ"),
                time = supportTime(selectedTicket.updatedAt),
                text = selectedTicket.adminResponse.orEmpty(),
                isAdmin = true
              )
            }
          }
        }

        if (selectedTicket.isClosed) {
          Text(
            text = appText(
              "This conversation is closed. Create a new request for a new issue.",
              "یہ گفتگو بند ہے۔ نئے مسئلے کے لیے نئی درخواست بنائیں۔"
            ),
            fontSize = 12.sp,
            color = JTTextSecondary,
            modifier = Modifier.padding(top = 8.dp)
          )
        } else {
          OutlinedTextField(
            value = reply,
            onValueChange = { reply = it.take(4000) },
            label = { Text(appText("Write a reply", "جواب لکھیں")) },
            minLines = 2,
            maxLines = 5,
            enabled = !isReplying,
            modifier = Modifier.fillMaxWidth().testTag("support_reply_input")
          )
          Spacer(modifier = Modifier.height(8.dp))
          Button(
            onClick = {
              val cleanReply = reply.trim()
              if (cleanReply.isBlank()) return@Button
              isReplying = true
              coroutineScope.launch {
                val ticketId = selectedTicket.id
                MarketplaceRepository.sendSupportMessage(ticketId, cleanReply).fold(
                  onSuccess = { sent ->
                    messages = messages + sent
                    reply = ""
                    loadTickets()
                  },
                  onFailure = { error ->
                    Toast.makeText(
                      context,
                      AppErrorMapper.sanitizeMessage(error.message, ErrorContext.SUPPORT),
                      Toast.LENGTH_LONG
                    ).show()
                  }
                )
                isReplying = false
              }
            },
            enabled = !isReplying && reply.isNotBlank(),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White),
            modifier = Modifier.fillMaxWidth().height(46.dp).testTag("support_reply_button")
          ) {
            if (isReplying) {
              CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
            } else {
              Icon(Icons.Filled.Send, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(8.dp))
              Text(appText("Send reply", "جواب بھیجیں"), fontWeight = FontWeight.Bold)
            }
          }
        }
      }
    }
  }
}

@Composable
private fun SupportBubble(
  author: String,
  time: String,
  text: String,
  isAdmin: Boolean,
  modifier: Modifier = Modifier
) {
  Surface(
    shape = RoundedCornerShape(12.dp),
    color = if (isAdmin) JTPurpleContainer else JTCardBg,
    border = androidx.compose.foundation.BorderStroke(1.dp, if (isAdmin) JTPurplePrimary else JTBorder),
    modifier = modifier.fillMaxWidth()
  ) {
    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
          text = author,
          fontSize = 11.sp,
          fontWeight = FontWeight.Bold,
          color = if (isAdmin) JTPurplePrimary else JTTextPrimary,
          modifier = Modifier.weight(1f)
        )
        Text(text = time, fontSize = 10.sp, color = JTTextSecondary)
      }
      Text(text = text, fontSize = 12.sp, color = JTTextPrimary)
    }
  }
}

private fun supportTime(raw: String): String {
  return raw.trim().let { value ->
    when {
      value.length >= 16 -> "${value.take(10)} ${value.substring(11, 16)}"
      value.length >= 10 -> value.take(10)
      else -> value
    }
  }
}
