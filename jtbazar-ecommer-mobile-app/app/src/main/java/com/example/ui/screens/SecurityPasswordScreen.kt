package com.example.ui.screens

import android.widget.Toast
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.supabase.AppErrorMapper
import com.example.data.supabase.ErrorContext
import com.example.data.supabase.SupabaseAuthService
import com.example.data.supabase.SupabaseClient
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.components.PasswordStrengthMeterCard
import com.example.ui.theme.*
import com.example.util.PasswordPolicy
import kotlinx.coroutines.launch

@Composable
fun SecurityPasswordScreen(
  onBack: () -> Unit,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val coroutineScope = rememberCoroutineScope()
  val currentUser by SupabaseClient.currentUser.collectAsState()

  val isGoogleOnlyUser = remember(currentUser) {
    SupabaseAuthService.isGoogleOnlyAccount(currentUser)
  }

  var currentPassword by remember { mutableStateOf("") }
  var newPassword by remember { mutableStateOf("") }
  var confirmPassword by remember { mutableStateOf("") }
  var currentPasswordVisible by remember { mutableStateOf(false) }
  var passwordVisible by remember { mutableStateOf(false) }
  var confirmPasswordVisible by remember { mutableStateOf(false) }
  var isUpdating by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  var successMessage by remember { mutableStateOf<String?>(null) }

  val isStrongNewPassword = remember(newPassword) { PasswordPolicy.isStrong(newPassword) }
  val isPasswordMatch = newPassword.isNotEmpty() && newPassword == confirmPassword
  val isDifferentFromCurrent = currentPassword.isNotEmpty() && newPassword != currentPassword
  val isFormValid = !isGoogleOnlyUser &&
    currentPassword.isNotBlank() &&
    isStrongNewPassword &&
    isPasswordMatch &&
    isDifferentFromCurrent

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
          modifier = Modifier.testTag("security_back_button")
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = appText("Back", "واپس"),
            tint = JTTextPrimary
          )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
          text = appText("Password & Security", "پاس ورڈ اور سیکیورٹی"),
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
      verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
      Text(
        text = appText("Change Account Password", "اکاؤنٹ کا پاس ورڈ تبدیل کریں"),
        fontSize = 16.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )

      if (isGoogleOnlyUser) {
        Surface(
          shape = RoundedCornerShape(12.dp),
          color = Color(0xFFFEF3C7),
          modifier = Modifier
            .fillMaxWidth()
            .testTag("security_google_only_notice")
        ) {
          Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Icon(
              imageVector = Icons.Filled.AccountCircle,
              contentDescription = null,
              tint = Color(0xFFB45309),
              modifier = Modifier.size(20.dp)
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(
              text = appText(
                "This account signs in with Google and does not have a local password. Manage your password in your Google Account.",
                "یہ اکاؤنٹ گوگل کے ذریعے سائن ان ہوتا ہے اور اس کا مقامی پاس ورڈ نہیں ہے۔ اپنا پاس ورڈ گوگل اکاؤنٹ میں منظم کریں۔"
              ),
              fontSize = 12.5.sp,
              color = Color(0xFF92400E),
              fontWeight = FontWeight.Medium
            )
          }
        }
      } else {
        Text(
          text = appText(
            "Verify your current password and choose a strong new password meeting all 5 requirements below.",
            "اپنے موجودہ پاس ورڈ کی تصدیق کریں اور نیچے دی گئی تمام 5 شرائط کے مطابق نیا مضبوط پاس ورڈ منتخب کریں۔"
          ),
          fontSize = 12.sp,
          color = JTTextSecondary,
          lineHeight = 16.sp
        )

        if (errorMessage != null) {
          Surface(
            shape = RoundedCornerShape(10.dp),
            color = Color(0xFFFEE2E2),
            modifier = Modifier
              .fillMaxWidth()
              .testTag("security_error_banner")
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
              .testTag("security_success_banner")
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
          value = currentPassword,
          onValueChange = { currentPassword = it; errorMessage = null; successMessage = null },
          label = { Text(appText("Current Password *", "موجودہ پاس ورڈ *")) },
          leadingIcon = { Icon(Icons.Filled.Lock, contentDescription = null, tint = JTPurplePrimary) },
          trailingIcon = {
            IconButton(
              onClick = { currentPasswordVisible = !currentPasswordVisible },
              modifier = Modifier.testTag("security_current_visibility_toggle")
            ) {
              Icon(
                imageVector = if (currentPasswordVisible) Icons.Filled.Visibility else Icons.Filled.VisibilityOff,
                contentDescription = if (currentPasswordVisible) appText("Hide password", "پاس ورڈ چھپائیں") else appText("Show password", "پاس ورڈ دکھائیں"),
                tint = JTTextSecondary
              )
            }
          },
          visualTransformation = if (currentPasswordVisible) VisualTransformation.None else PasswordVisualTransformation(),
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("security_current_password_input")
        )

        OutlinedTextField(
          value = newPassword,
          onValueChange = { newPassword = it; errorMessage = null; successMessage = null },
          label = { Text(appText("New Password *", "نیا پاس ورڈ *")) },
          leadingIcon = { Icon(Icons.Filled.Lock, contentDescription = null, tint = JTPurplePrimary) },
          trailingIcon = {
            IconButton(
              onClick = { passwordVisible = !passwordVisible },
              modifier = Modifier.testTag("security_new_visibility_toggle")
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
          isError = currentPassword.isNotBlank() && newPassword.isNotBlank() && newPassword == currentPassword,
          supportingText = {
            if (currentPassword.isNotBlank() && newPassword.isNotBlank() && newPassword == currentPassword) {
              Text(
                text = appText(
                  "New password must be different from your current password",
                  "نیا پاس ورڈ موجودہ پاس ورڈ سے مختلف ہونا چاہیے"
                ),
                color = Color(0xFFDC2626),
                fontSize = 11.sp
              )
            }
          },
          modifier = Modifier.fillMaxWidth().testTag("security_new_password_input")
        )

        PasswordStrengthMeterCard(
          password = newPassword,
          testTagPrefix = "security_pass"
        )

        OutlinedTextField(
          value = confirmPassword,
          onValueChange = { confirmPassword = it; errorMessage = null; successMessage = null },
          label = { Text(appText("Confirm New Password *", "نئے پاس ورڈ کی تصدیق کریں *")) },
          leadingIcon = { Icon(Icons.Filled.LockClock, contentDescription = null, tint = JTPurplePrimary) },
          trailingIcon = {
            IconButton(
              onClick = { confirmPasswordVisible = !confirmPasswordVisible },
              modifier = Modifier.testTag("security_confirm_visibility_toggle")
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
            if (confirmPassword.isNotBlank() && !isPasswordMatch) {
              Text(
                text = appText("Passwords do not match", "پاس ورڈ آپس میں مطابقت نہیں رکھتے"),
                color = Color(0xFFDC2626),
                fontSize = 11.sp
              )
            }
          },
          modifier = Modifier.fillMaxWidth().testTag("security_confirm_password_input")
        )

        Button(
          onClick = {
            if (!isFormValid) {
              errorMessage = when {
                currentPassword.isBlank() -> AppLanguageManager.tr("Please enter your current password.", "براہ کرم اپنا موجودہ پاس ورڈ درج کریں۔")
                !isStrongNewPassword -> AppLanguageManager.tr(PasswordPolicy.message(), "پاس ورڈ کم از کم 8 حروف کا ہو اور اس میں بڑا حرف، چھوٹا حرف، نمبر اور خاص علامت شامل ہو۔")
                !isDifferentFromCurrent -> AppLanguageManager.tr("New password must be different from your current password.", "نیا پاس ورڈ آپ کے موجودہ پاس ورڈ سے مختلف ہونا چاہیے۔")
                !isPasswordMatch -> AppLanguageManager.tr("Passwords do not match.", "پاس ورڈ آپس میں مطابقت نہیں رکھتے۔")
                else -> AppLanguageManager.tr("Please check your password fields.", "براہ کرم پاس ورڈ کے خانے چیک کریں۔")
              }
              return@Button
            }
            isUpdating = true
            errorMessage = null
            successMessage = null
            coroutineScope.launch {
              val result = SupabaseAuthService.changeAccountPassword(
                currentPassword = currentPassword,
                newPassword = newPassword
              )
              isUpdating = false
              if (result.isSuccess) {
                val msg = AppLanguageManager.tr("Password updated successfully.", "پاس ورڈ کامیابی سے اپ ڈیٹ ہو گیا۔")
                successMessage = msg
                Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
                currentPassword = ""
                newPassword = ""
                confirmPassword = ""
              } else {
                errorMessage = AppErrorMapper.toCustomerMessage(result.exceptionOrNull(), ErrorContext.AUTH)
              }
            }
          },
          enabled = !isUpdating && isFormValid,
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
          modifier = Modifier.fillMaxWidth().height(48.dp).testTag("security_update_button")
        ) {
          if (isUpdating) {
            CircularProgressIndicator(color = Color.White, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
          } else {
            Text(appText("Update Password", "پاس ورڈ اپ ڈیٹ کریں"), fontWeight = FontWeight.Bold, fontSize = 14.sp)
          }
        }

        TextButton(
          onClick = {
            val email = currentUser?.email
            if (email.isNullOrBlank()) {
              errorMessage = AppLanguageManager.tr("Your account email is unavailable.", "آپ کے اکاؤنٹ کی ای میل دستیاب نہیں ہے۔")
            } else {
              isUpdating = true
              errorMessage = null
              successMessage = null
              coroutineScope.launch {
                val result = SupabaseAuthService.resetPassword(email)
                isUpdating = false
                if (result.isSuccess) {
                  successMessage = AppLanguageManager.tr(
                    "Password reset code sent to $email",
                    "پاس ورڈ ری سیٹ کوڈ $email پر بھیج دیا گیا ہے"
                  )
                } else {
                  errorMessage = AppErrorMapper.toCustomerMessage(result.exceptionOrNull(), ErrorContext.AUTH)
                }
              }
            }
          },
          enabled = !isUpdating,
          modifier = Modifier.fillMaxWidth().testTag("security_forgot_reset_button")
        ) {
          Text(
            text = appText("Forgot password? Send reset code", "پاس ورڈ بھول گئے؟ ری سیٹ کوڈ بھیجیں"),
            color = JTPurplePrimary,
            fontWeight = FontWeight.SemiBold
          )
        }
      }
    }
  }
}
