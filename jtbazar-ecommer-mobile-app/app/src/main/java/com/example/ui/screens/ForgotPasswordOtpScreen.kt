package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.MarkEmailRead
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun ForgotPasswordOtpScreen(
  email: String,
  onOtpVerified: () -> Unit,
  onBack: () -> Unit,
  modifier: Modifier = Modifier,
  initialCooldownSeconds: Int = 60,
  tickDelayMillis: Long = 1000L
) {
  val coroutineScope = rememberCoroutineScope()

  LaunchedEffect(email) {
    if (email.isBlank()) {
      onBack()
    }
  }

  BackHandler { onBack() }

  var otpCode by remember { mutableStateOf("") }
  var isLoading by remember { mutableStateOf(false) }
  var isResending by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  var successMessage by remember { mutableStateOf<String?>(null) }

  var resendCountdown by remember { mutableIntStateOf(initialCooldownSeconds) }
  var cooldownGeneration by remember { mutableIntStateOf(0) }
  val canResend = resendCountdown == 0 && !isResending && !isLoading

  LaunchedEffect(cooldownGeneration) {
    resendCountdown = initialCooldownSeconds
    while (resendCountdown > 0) {
      delay(tickDelayMillis)
      resendCountdown--
    }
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
          modifier = Modifier.testTag("forgot_otp_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Image(
          painter = painterResource(id = R.drawable.logo_jtbazar_header),
          contentDescription = appText("JTBazar Logo", "JTBazar لوگو"),
          contentScale = ContentScale.Fit,
          modifier = Modifier.height(26.dp)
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
        .padding(horizontal = 24.dp, vertical = 20.dp),
      horizontalAlignment = Alignment.CenterHorizontally
    ) {
      Surface(
        shape = RoundedCornerShape(24.dp),
        color = JTPurpleContainer,
        modifier = Modifier.size(72.dp)
      ) {
        Box(contentAlignment = Alignment.Center) {
          Icon(
            imageVector = Icons.Filled.MarkEmailRead,
            contentDescription = null,
            tint = JTPurplePrimary,
            modifier = Modifier.size(36.dp)
          )
        }
      }

      Spacer(modifier = Modifier.height(20.dp))

      Text(
        text = appText("Verify Recovery Code", "ریکوری کوڈ کی تصدیق کریں"),
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      Spacer(modifier = Modifier.height(6.dp))

      Text(
        text = appText(
          "Enter the 6-digit verification code sent to:",
          "اس ای میل پر بھیجا گیا 6 ہندسوں کا تصدیقی کوڈ درج کریں:"
        ),
        fontSize = 13.sp,
        color = JTTextSecondary,
        textAlign = TextAlign.Center
      )

      Text(
        text = email,
        fontSize = 14.sp,
        fontWeight = FontWeight.Bold,
        color = JTPurplePrimary,
        textAlign = TextAlign.Center,
        modifier = Modifier
          .padding(top = 4.dp)
          .testTag("forgot_otp_email_label")
      )

      Spacer(modifier = Modifier.height(24.dp))

      if (errorMessage != null) {
        Surface(
          shape = RoundedCornerShape(10.dp),
          color = Color(0xFFFEE2E2),
          modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 16.dp)
            .testTag("forgot_otp_error_banner")
        ) {
          Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Icon(Icons.Filled.ErrorOutline, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(
              text = errorMessage ?: "",
              color = Color(0xFFB91C1C),
              fontSize = 12.sp,
              fontWeight = FontWeight.Medium
            )
          }
        }
      }

      if (successMessage != null) {
        Surface(
          shape = RoundedCornerShape(10.dp),
          color = Color(0xFFDEF7EC),
          modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 16.dp)
            .testTag("forgot_otp_success_banner")
        ) {
          Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = Color(0xFF0E9F6E), modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(
              text = successMessage ?: "",
              color = Color(0xFF03543F),
              fontSize = 12.sp,
              fontWeight = FontWeight.Medium
            )
          }
        }
      }

      OutlinedTextField(
        value = otpCode,
        onValueChange = { value ->
          if (value.length <= 6 && value.all { it.isDigit() }) {
            otpCode = value
            errorMessage = null
          }
        },
        label = { Text(appText("6-Digit Code", "6 ہندسوں کا کوڈ")) },
        placeholder = { Text("123456") },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        singleLine = true,
        textStyle = LocalTextStyle.current.copy(
          textAlign = TextAlign.Center,
          fontSize = 24.sp,
          fontWeight = FontWeight.Bold,
          letterSpacing = 8.sp
        ),
        modifier = Modifier
          .fillMaxWidth()
          .testTag("forgot_otp_code_input")
      )

      Spacer(modifier = Modifier.height(24.dp))

      Button(
        onClick = {
          if (otpCode.length != 6) {
            errorMessage = AppLanguageManager.tr(
              "Please enter the complete 6-digit verification code.",
              "براہ کرم مکمل 6 ہندسوں کا تصدیقی کوڈ درج کریں۔"
            )
            return@Button
          }

          isLoading = true
          errorMessage = null
          successMessage = null
          coroutineScope.launch {
            val result = SupabaseAuthService.verifyRecoveryOtp(
              email = email.trim(),
              token = otpCode.trim()
            )
            isLoading = false
            if (result.isSuccess) {
              onOtpVerified()
            } else {
              errorMessage = AppErrorMapper.toCustomerMessage(result.exceptionOrNull(), ErrorContext.AUTH)
            }
          }
        },
        enabled = !isLoading && !isResending && otpCode.length == 6,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .testTag("forgot_otp_verify_button")
      ) {
        if (isLoading) {
          CircularProgressIndicator(color = Color.White, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Verifying...", "تصدیق ہو رہی ہے..."), fontWeight = FontWeight.Bold, fontSize = 14.sp)
        } else {
          Text(appText("Verify Code", "کوڈ کی تصدیق کریں"), fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
      }

      Spacer(modifier = Modifier.height(20.dp))

      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
        modifier = Modifier.fillMaxWidth()
      ) {
        Text(
          text = appText("Didn't receive the code? ", "کوڈ موصول نہیں ہوا؟ "),
          fontSize = 12.sp,
          color = JTTextSecondary
        )
        when {
          isResending -> {
            CircularProgressIndicator(
              color = JTOrange,
              modifier = Modifier.size(14.dp),
              strokeWidth = 2.dp
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
              text = appText("Sending...", "بھیجا جا رہا ہے..."),
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              color = JTTextSecondary
            )
          }
          canResend -> {
            Text(
              text = appText("Resend OTP", "کوڈ دوبارہ بھیجیں"),
              fontSize = 12.sp,
              fontWeight = FontWeight.Bold,
              color = JTOrange,
              modifier = Modifier
                .clickable {
                  isResending = true
                  errorMessage = null
                  successMessage = null
                  coroutineScope.launch {
                    val res = SupabaseAuthService.sendPasswordRecoveryOtp(email.trim())
                    isResending = false
                    if (res.isSuccess) {
                      otpCode = ""
                      successMessage = AppLanguageManager.tr(
                        "A new 6-digit recovery code has been sent to your email.",
                        "آپ کی ای میل پر 6 ہندسوں کا نیا ریکوری کوڈ بھیج دیا گیا ہے۔"
                      )
                      cooldownGeneration++
                    } else {
                      errorMessage = AppErrorMapper.toCustomerMessage(res.exceptionOrNull(), ErrorContext.AUTH)
                    }
                  }
                }
                .padding(vertical = 8.dp, horizontal = 4.dp)
                .testTag("forgot_otp_resend_button")
            )
          }
          else -> {
            Text(
              text = appText(
                "Resend in ${resendCountdown}s",
                "${resendCountdown} سیکنڈ میں دوبارہ بھیجیں"
              ),
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              color = JTTextSecondary,
              modifier = Modifier.testTag("forgot_otp_resend_countdown")
            )
          }
        }
      }

      Spacer(modifier = Modifier.height(24.dp))
    }
  }
}
