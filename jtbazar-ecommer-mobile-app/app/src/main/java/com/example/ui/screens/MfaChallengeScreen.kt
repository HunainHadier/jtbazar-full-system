package com.example.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Security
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
import com.example.localization.appText
import com.example.ui.theme.JTPurpleContainer
import com.example.ui.theme.JTPurplePrimary
import com.example.ui.theme.JTTextPrimary
import com.example.ui.theme.JTTextSecondary
import kotlinx.coroutines.launch

@Composable
fun MfaChallengeScreen(
  factorId: String,
  onVerified: () -> Unit,
  onBack: () -> Unit,
  onSignOut: () -> Unit,
  modifier: Modifier = Modifier
) {
  val scope = rememberCoroutineScope()
  var challengeId by remember { mutableStateOf<String?>(null) }
  var code by remember { mutableStateOf("") }
  var isLoading by remember { mutableStateOf(true) }
  var isVerifying by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }

  fun startChallenge() {
    scope.launch {
      isLoading = true
      errorMessage = null
      challengeId = null
      SupabaseAuthService.createMfaChallenge(factorId).fold(
        onSuccess = { challengeId = it },
        onFailure = {
          errorMessage = AppErrorMapper.sanitizeMessage(it.message, ErrorContext.AUTH)
        }
      )
      isLoading = false
    }
  }

  LaunchedEffect(factorId) { startChallenge() }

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
        IconButton(onClick = onBack, modifier = Modifier.testTag("mfa_back_button")) {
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
        .padding(horizontal = 24.dp, vertical = 28.dp),
      horizontalAlignment = Alignment.CenterHorizontally
    ) {
      Surface(
        shape = RoundedCornerShape(24.dp),
        color = JTPurpleContainer,
        modifier = Modifier.size(72.dp)
      ) {
        Box(contentAlignment = Alignment.Center) {
          Icon(
            imageVector = Icons.Filled.Security,
            contentDescription = null,
            tint = JTPurplePrimary,
            modifier = Modifier.size(36.dp)
          )
        }
      }

      Spacer(modifier = Modifier.height(20.dp))

      Text(
        text = appText("Authenticator Verification", "authenticator تصدیق"),
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      Spacer(modifier = Modifier.height(6.dp))

      Text(
        text = appText(
          "Enter the current 6-digit code from your authenticator app to continue.",
          "جاری رکھنے کے لیے اپنے authenticator ایپ سے موجودہ 6 ہندسوں کا کوڈ درج کریں۔"
        ),
        fontSize = 13.sp,
        color = JTTextSecondary,
        textAlign = TextAlign.Center
      )

      Spacer(modifier = Modifier.height(24.dp))

      if (errorMessage != null) {
        Surface(
          shape = RoundedCornerShape(10.dp),
          color = Color(0xFFFEE2E2),
          modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 16.dp)
        ) {
          Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(
              Icons.Filled.ErrorOutline,
              contentDescription = null,
              tint = Color(0xFFDC2626),
              modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
              text = errorMessage.orEmpty(),
              color = Color(0xFFB91C1C),
              fontSize = 12.sp,
              fontWeight = FontWeight.Medium
            )
          }
        }
      }

      OutlinedTextField(
        value = code,
        onValueChange = { input -> code = input.filter(Char::isDigit).take(6) },
        label = { Text(appText("6-digit code", "6 ہندسوں کا کوڈ")) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        singleLine = true,
        enabled = !isLoading && !isVerifying && challengeId != null,
        modifier = Modifier
          .fillMaxWidth()
          .testTag("mfa_code_input")
      )

      Spacer(modifier = Modifier.height(16.dp))

      Button(
        onClick = {
          val activeChallengeId = challengeId
          if (activeChallengeId.isNullOrBlank()) {
            startChallenge()
            return@Button
          }
          isVerifying = true
          errorMessage = null
          scope.launch {
            SupabaseAuthService.verifyMfa(factorId, activeChallengeId, code).fold(
              onSuccess = { onVerified() },
              onFailure = {
                errorMessage = AppErrorMapper.sanitizeMessage(it.message, ErrorContext.AUTH)
                code = ""
                startChallenge()
              }
            )
            isVerifying = false
          }
        },
        enabled = !isLoading && !isVerifying && challengeId != null && code.length == 6,
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .testTag("mfa_verify_button"),
        shape = RoundedCornerShape(12.dp)
      ) {
        if (isLoading || isVerifying) {
          CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
        } else {
          Text(
            appText("Verify and continue", "تصدیق کریں اور جاری رکھیں"),
            fontWeight = FontWeight.Bold
          )
        }
      }

      Spacer(modifier = Modifier.height(12.dp))

      TextButton(onClick = { startChallenge() }, enabled = !isLoading && !isVerifying) {
        Text(appText("Get a new challenge", "نیا چیلنج حاصل کریں"))
      }

      TextButton(onClick = onSignOut, enabled = !isVerifying) {
        Text(appText("Use a different account", "دوسرا اکاؤنٹ استعمال کریں"))
      }
    }
  }
}
