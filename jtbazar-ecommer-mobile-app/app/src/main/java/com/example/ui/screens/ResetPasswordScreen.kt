package com.example.ui.screens

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.components.PasswordStrengthMeterCard
import com.example.ui.theme.*
import com.example.util.PasswordPolicy
import kotlinx.coroutines.launch

@Composable
fun ResetPasswordScreen(
  email: String,
  onResetSuccess: () -> Unit,
  onUnauthorizedAccess: () -> Unit = {},
  onBack: () -> Unit,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val coroutineScope = rememberCoroutineScope()

  val hasVerifiedRecovery by SupabaseAuthService.hasVerifiedRecoverySession.collectAsState()
  var updateCompleted by remember { mutableStateOf(false) }

  // Security guard: block access unless recovery OTP verification established an active session.
  val isAuthorized = updateCompleted || (hasVerifiedRecovery && SupabaseAuthService.isRecoverySessionActiveFor(email))
  LaunchedEffect(isAuthorized) {
    if (!isAuthorized) {
      onUnauthorizedAccess()
    }
  }

  BackHandler { onBack() }

  var newPassword by remember { mutableStateOf("") }
  var confirmPassword by remember { mutableStateOf("") }
  var passwordVisible by remember { mutableStateOf(false) }
  var confirmPasswordVisible by remember { mutableStateOf(false) }

  var isLoading by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }

  val strength = remember(newPassword) { PasswordPolicy.evaluate(newPassword) }
  val isPasswordMatch = newPassword.isNotEmpty() && newPassword == confirmPassword
  val isFormValid = isAuthorized && strength.isStrong && isPasswordMatch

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
          modifier = Modifier.testTag("reset_pass_back_button")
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
    if (!isAuthorized) {
      Box(
        modifier = Modifier
          .fillMaxSize()
          .padding(paddingValues)
          .padding(24.dp)
          .testTag("reset_pass_unauthorized_guard"),
        contentAlignment = Alignment.Center
      ) {
        Text(
          text = appText(
            "Verification required before setting a new password.",
            "نیا پاس ورڈ مقرر کرنے سے پہلے تصدیق ضروری ہے۔"
          ),
          color = JTTextSecondary,
          fontSize = 14.sp
        )
      }
      return@Scaffold
    }

    Column(
      modifier = Modifier
        .fillMaxSize()
        .padding(paddingValues)
        .verticalScroll(rememberScrollState())
        .padding(horizontal = 24.dp, vertical = 20.dp),
      horizontalAlignment = Alignment.Start
    ) {
      Text(
        text = appText("Set New Password", "نیا پاس ورڈ مقرر کریں"),
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      Spacer(modifier = Modifier.height(4.dp))

      Text(
        text = if (email.isNotBlank()) {
          appText(
            "Create a strong new password for $email.",
            "$email کے لیے ایک مضبوط نیا پاس ورڈ بنائیں۔"
          )
        } else {
          appText(
            "Create a strong new password for your account.",
            "اپنے اکاؤنٹ کے لیے ایک مضبوط نیا پاس ورڈ بنائیں۔"
          )
        },
        fontSize = 13.sp,
        color = JTTextSecondary
      )

      Spacer(modifier = Modifier.height(20.dp))

      if (errorMessage != null) {
        Surface(
          shape = RoundedCornerShape(10.dp),
          color = Color(0xFFFEE2E2),
          modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 16.dp)
            .testTag("reset_pass_error_banner")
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

      // New Password
      OutlinedTextField(
        value = newPassword,
        onValueChange = { newPassword = it; errorMessage = null },
        label = { Text(appText("New Password *", "نیا پاس ورڈ *")) },
        leadingIcon = { Icon(Icons.Filled.Lock, contentDescription = null, tint = JTPurplePrimary) },
        trailingIcon = {
          IconButton(
            onClick = { passwordVisible = !passwordVisible },
            modifier = Modifier.testTag("reset_pass_new_visibility_toggle")
          ) {
            Icon(
              imageVector = if (passwordVisible) Icons.Filled.Visibility else Icons.Filled.VisibilityOff,
              contentDescription = if (passwordVisible) appText("Hide password", "پاس ورڈ چھپائیں") else appText("Show password", "پاس ورڈ دکھائیں"),
              tint = JTTextSecondary
            )
          }
        },
        visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        singleLine = true,
        modifier = Modifier
          .fillMaxWidth()
          .testTag("reset_pass_new_password_input")
      )

      Spacer(modifier = Modifier.height(12.dp))

      PasswordStrengthMeterCard(
        password = newPassword,
        testTagPrefix = "reset_pass"
      )

      Spacer(modifier = Modifier.height(14.dp))

      // Confirm Password
      OutlinedTextField(
        value = confirmPassword,
        onValueChange = { confirmPassword = it; errorMessage = null },
        label = { Text(appText("Confirm Password *", "پاس ورڈ کی تصدیق کریں *")) },
        leadingIcon = { Icon(Icons.Filled.LockClock, contentDescription = null, tint = JTPurplePrimary) },
        trailingIcon = {
          IconButton(
            onClick = { confirmPasswordVisible = !confirmPasswordVisible },
            modifier = Modifier.testTag("reset_pass_confirm_visibility_toggle")
          ) {
            Icon(
              imageVector = if (confirmPasswordVisible) Icons.Filled.Visibility else Icons.Filled.VisibilityOff,
              contentDescription = if (confirmPasswordVisible) appText("Hide password", "پاس ورڈ چھپائیں") else appText("Show password", "پاس ورڈ دکھائیں"),
              tint = JTTextSecondary
            )
          }
        },
        visualTransformation = if (confirmPasswordVisible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        singleLine = true,
        isError = confirmPassword.isNotBlank() && !isPasswordMatch,
        supportingText = {
          when {
            confirmPassword.isNotBlank() && !isPasswordMatch -> {
              Text(
                text = appText("Passwords do not match", "پاس ورڈ آپس میں مطابقت نہیں رکھتے"),
                color = Color(0xFFDC2626),
                fontSize = 11.sp
              )
            }
            confirmPassword.isNotBlank() && isPasswordMatch -> {
              Text(
                text = appText("Passwords match", "پاس ورڈ آپس میں مطابقت رکھتے ہیں"),
                color = Color(0xFF059669),
                fontSize = 11.sp
              )
            }
          }
        },
        modifier = Modifier
          .fillMaxWidth()
          .testTag("reset_pass_confirm_input")
      )

      Spacer(modifier = Modifier.height(24.dp))

      Button(
        onClick = {
          if (!strength.isStrong) {
            errorMessage = AppLanguageManager.tr(
              PasswordPolicy.message(),
              "پاس ورڈ کم از کم 8 حروف کا ہو اور اس میں بڑا حرف، چھوٹا حرف، نمبر اور خاص علامت شامل ہو۔"
            )
            return@Button
          }
          if (!isPasswordMatch) {
            errorMessage = AppLanguageManager.tr(
              "Passwords do not match.",
              "پاس ورڈ آپس میں مطابقت نہیں رکھتے۔"
            )
            return@Button
          }

          isLoading = true
          errorMessage = null
          coroutineScope.launch {
            val updateRes = SupabaseAuthService.updateRecoveredPassword(newPassword)
            isLoading = false
            if (updateRes.isSuccess) {
              updateCompleted = true
              Toast.makeText(
                context,
                AppLanguageManager.tr(
                  "Password updated successfully! Please sign in with your new password.",
                  "پاس ورڈ کامیابی سے اپ ڈیٹ ہو گیا! براہ کرم اپنے نئے پاس ورڈ کے ساتھ سائن ان کریں۔"
                ),
                Toast.LENGTH_LONG
              ).show()
              onResetSuccess()
            } else {
              errorMessage = AppErrorMapper.toCustomerMessage(updateRes.exceptionOrNull(), ErrorContext.AUTH)
            }
          }
        },
        enabled = !isLoading && isFormValid,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .testTag("reset_pass_submit_button")
      ) {
        if (isLoading) {
          CircularProgressIndicator(color = Color.White, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Updating Password...", "پاس ورڈ اپ ڈیٹ ہو رہا ہے..."), fontWeight = FontWeight.Bold, fontSize = 14.sp)
        } else {
          Text(appText("Update Password", "پاس ورڈ اپ ڈیٹ کریں"), fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
      }
    }
  }
}
