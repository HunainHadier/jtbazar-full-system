package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import com.example.data.supabase.SupabaseConfig
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.components.PasswordStrengthMeterCard
import com.example.ui.theme.*
import com.example.util.PasswordPolicy
import com.example.util.RegistrationEmailPolicy
import kotlinx.coroutines.launch

@Composable
fun RegistrationScreen(
  onNavigateToLogin: () -> Unit,
  onOtpRequired: (email: String, fullName: String) -> Unit,
  onBack: () -> Unit,
  onOpenPolicy: (PolicySection) -> Unit = {},
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val coroutineScope = rememberCoroutineScope()

  var fullName by remember { mutableStateOf("") }
  var email by remember { mutableStateOf("") }
  var password by remember { mutableStateOf("") }
  var confirmPassword by remember { mutableStateOf("") }
  var passwordVisible by remember { mutableStateOf(false) }
  var confirmPasswordVisible by remember { mutableStateOf(false) }
  var termsAgreed by remember { mutableStateOf(false) }

  var isLoading by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  val googleOAuthStatus by SupabaseAuthService.googleOAuthStatus.collectAsState()
  LaunchedEffect(googleOAuthStatus) {
    if (googleOAuthStatus != null && googleOAuthStatus != "success") {
      errorMessage = AppErrorMapper.sanitizeMessage(googleOAuthStatus, ErrorContext.AUTH)
      SupabaseAuthService.clearGoogleOAuthStatus()
    }
  }

  val emailValidation = remember(email) { RegistrationEmailPolicy.validateRegistrationEmail(email) }
  val isEmailValid = emailValidation.isValid
  val isPasswordStrong = remember(password) { PasswordPolicy.isStrong(password) }
  val isPasswordMatch = password.isNotEmpty() && password == confirmPassword
  val isFormValid = fullName.isNotBlank() && isEmailValid && isPasswordStrong && isPasswordMatch && termsAgreed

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
          modifier = Modifier.testTag("reg_back_button")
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
        .padding(horizontal = 24.dp, vertical = 12.dp),
      horizontalAlignment = Alignment.Start
    ) {
      Text(
        text = appText("Create an Account", "نیا اکاؤنٹ بنائیں"),
        fontSize = 24.sp,
        fontWeight = FontWeight.Bold,
        color = JTTextPrimary
      )
      Spacer(modifier = Modifier.height(4.dp))
      Text(
        text = appText(
          "Join Pakistan's authentic marketplace & fresh food network",
          "پاکستان کی مستند مارکیٹ پلیس اور تازہ خوراک کے نیٹ ورک میں شامل ہوں"
        ),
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
            .padding(bottom = 14.dp)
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

      // Full Name
      OutlinedTextField(
        value = fullName,
        onValueChange = { fullName = it; errorMessage = null },
        label = { Text(appText("Full Name *", "پورا نام *")) },
        placeholder = { Text(appText("e.g. Muhammad Ali", "مثال: محمد علی")) },
        leadingIcon = { Icon(Icons.Filled.Person, contentDescription = null, tint = JTPurplePrimary) },
        singleLine = true,
        modifier = Modifier
          .fillMaxWidth()
          .testTag("reg_fullname_input")
      )

      Spacer(modifier = Modifier.height(12.dp))

      // Email
      OutlinedTextField(
        value = email,
        onValueChange = { email = it; errorMessage = null },
        label = { Text(appText("Gmail Address *", "جی میل پتہ *")) },
        placeholder = { Text("yourname@gmail.com") },
        leadingIcon = { Icon(Icons.Filled.Email, contentDescription = null, tint = JTPurplePrimary) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        singleLine = true,
        isError = email.isNotBlank() && !isEmailValid,
        supportingText = {
          if (email.isNotBlank() && !isEmailValid) {
            Text(
              text = emailValidation.localizedError()
                ?: appText("Only @gmail.com email addresses are allowed for registration.", "رجسٹریشن کے لیے صرف @gmail.com ای میل پتے استعمال کیے جا سکتے ہیں۔"),
              color = Color(0xFFDC2626),
              fontSize = 11.sp,
              modifier = Modifier.testTag("reg_email_error_text")
            )
          } else {
            Text(
              text = appText("Only @gmail.com addresses are supported for new accounts.", "نئے اکاؤنٹس کے لیے صرف @gmail.com پتے استعمال کیے جا سکتے ہیں۔"),
              fontSize = 11.sp,
              color = JTTextSecondary
            )
          }
        },
        modifier = Modifier
          .fillMaxWidth()
          .testTag("reg_email_input")
      )

      Spacer(modifier = Modifier.height(10.dp))

      // Password
      OutlinedTextField(
        value = password,
        onValueChange = { password = it; errorMessage = null },
        label = { Text(appText("Password *", "پاس ورڈ *")) },
        leadingIcon = { Icon(Icons.Filled.Lock, contentDescription = null, tint = JTPurplePrimary) },
        trailingIcon = {
          IconButton(
            onClick = { passwordVisible = !passwordVisible },
            modifier = Modifier.testTag("reg_password_visibility_toggle")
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
          .testTag("reg_password_input")
      )

      Spacer(modifier = Modifier.height(10.dp))

      PasswordStrengthMeterCard(
        password = password,
        testTagPrefix = "reg_pass"
      )

      Spacer(modifier = Modifier.height(12.dp))

      // Confirm Password
      OutlinedTextField(
        value = confirmPassword,
        onValueChange = { confirmPassword = it; errorMessage = null },
        label = { Text(appText("Confirm Password *", "پاس ورڈ کی تصدیق کریں *")) },
        leadingIcon = { Icon(Icons.Filled.LockClock, contentDescription = null, tint = JTPurplePrimary) },
        trailingIcon = {
          IconButton(onClick = { confirmPasswordVisible = !confirmPasswordVisible }) {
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
            Text(appText("Passwords do not match", "پاس ورڈ آپس میں مطابقت نہیں رکھتے"), color = Color(0xFFDC2626), fontSize = 11.sp)
          }
        },
        modifier = Modifier
          .fillMaxWidth()
          .testTag("reg_confirm_password_input")
      )

      Spacer(modifier = Modifier.height(14.dp))

      // Terms & Conditions Checkbox
      Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
          .fillMaxWidth()
          .clickable { termsAgreed = !termsAgreed }
          .padding(vertical = 4.dp)
      ) {
        Checkbox(
          checked = termsAgreed,
          onCheckedChange = { termsAgreed = it },
          colors = CheckboxDefaults.colors(checkedColor = JTOrange),
          modifier = Modifier.testTag("reg_terms_checkbox")
        )
        Spacer(modifier = Modifier.width(6.dp))
        Text(
          text = appText("I agree to the Terms of Service & Privacy Policy", "میں سروس کی شرائط اور رازداری کی پالیسی سے اتفاق کرتا ہوں"),
          fontSize = 12.sp,
          color = JTTextPrimary,
          fontWeight = FontWeight.Medium
        )
      }

      Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxWidth().padding(start = 42.dp)
      ) {
        TextButton(
          onClick = { onOpenPolicy(PolicySection.TERMS) },
          contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp),
          modifier = Modifier.testTag("reg_view_terms_button")
        ) {
          Text(appText("Read Terms of Service", "سروس کی شرائط پڑھیں"), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = JTPurplePrimary)
        }
        TextButton(
          onClick = { onOpenPolicy(PolicySection.PRIVACY) },
          contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp),
          modifier = Modifier.testTag("reg_view_privacy_button")
        ) {
          Text(appText("Read Privacy Policy", "رازداری کی پالیسی پڑھیں"), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = JTPurplePrimary)
        }
      }

      Spacer(modifier = Modifier.height(20.dp))

      // Submit Button
      Button(
        onClick = {
          if (!isFormValid) {
            errorMessage = when {
              fullName.isBlank() -> AppLanguageManager.tr("Please enter your full name.", "براہ کرم اپنا پورا نام درج کریں۔")
              !isEmailValid -> emailValidation.localizedError()
                ?: AppLanguageManager.tr("Only @gmail.com email addresses are allowed for registration.", "رجسٹریشن کے لیے صرف @gmail.com ای میل پتے استعمال کیے جا سکتے ہیں۔")
              !isPasswordStrong -> AppLanguageManager.tr(PasswordPolicy.message(), "پاس ورڈ کم از کم 8 حروف کا ہو اور اس میں بڑا حرف، چھوٹا حرف، نمبر اور خاص علامت شامل ہو۔")
              !isPasswordMatch -> AppLanguageManager.tr("Passwords do not match.", "پاس ورڈ آپس میں مطابقت نہیں رکھتے۔")
              !termsAgreed -> AppLanguageManager.tr("Please agree to the Terms & Conditions.", "براہ کرم شرائط و ضوابط سے اتفاق کریں۔")
              else -> AppLanguageManager.tr("Please fill all required fields correctly.", "براہ کرم تمام ضروری خانے درست طریقے سے پُر کریں۔")
            }
            return@Button
          }

          isLoading = true
          errorMessage = null
          coroutineScope.launch {
            val result = SupabaseAuthService.signUp(
              email = emailValidation.normalizedEmail,
              password = password,
              fullName = fullName.trim(),
              phone = "",
              context = context
            )
            isLoading = false
            if (result.isSuccess) {
              // Successfully triggered Supabase signup OTP
              onOtpRequired(emailValidation.normalizedEmail, fullName.trim())
            } else {
              errorMessage = AppErrorMapper.toCustomerMessage(result.exceptionOrNull(), ErrorContext.AUTH)
            }
          }
        },
        enabled = !isLoading && isFormValid,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .testTag("reg_submit_button")
      ) {
        if (isLoading) {
          CircularProgressIndicator(color = Color.White, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
          Spacer(modifier = Modifier.width(8.dp))
          Text(appText("Creating Account...", "اکاؤنٹ بنایا جا رہا ہے..."), fontWeight = FontWeight.Bold, fontSize = 14.sp)
        } else {
          Text(appText("Create Account", "اکاؤنٹ بنائیں"), fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
      }

      Spacer(modifier = Modifier.height(16.dp))

      // Divider with "OR"
      Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth()
      ) {
        HorizontalDivider(modifier = Modifier.weight(1f), color = JTBorder)
        Text(
          text = appText("  OR  ", "  یا  "),
          fontSize = 11.sp,
          color = JTTextSecondary,
          fontWeight = FontWeight.SemiBold
        )
        HorizontalDivider(modifier = Modifier.weight(1f), color = JTBorder)
      }

      Spacer(modifier = Modifier.height(16.dp))

      // Continue with Google
      OutlinedButton(
        onClick = {
          errorMessage = null
          SupabaseAuthService.createGoogleOAuthUrl(context)
            .onSuccess { authUrl ->
              try {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(authUrl)))
              } catch (e: Exception) {
                errorMessage = AppErrorMapper.toCustomerMessage(e, ErrorContext.AUTH)
              }
            }
            .onFailure { error ->
              errorMessage = AppErrorMapper.toCustomerMessage(error, ErrorContext.AUTH)
            }
        },
        shape = RoundedCornerShape(12.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, JTBorder),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = JTTextPrimary),
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .testTag("reg_google_button")
      ) {
        Icon(
          imageVector = Icons.Filled.AccountCircle,
          contentDescription = appText("Google", "گوگل"),
          tint = JTPurplePrimary,
          modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(10.dp))
        Text(
          text = appText("Continue with Google", "گوگل کے ساتھ جاری رکھیں"),
          fontWeight = FontWeight.SemiBold,
          fontSize = 13.sp,
          color = JTTextPrimary
        )
      }

      Spacer(modifier = Modifier.height(24.dp))

      // Link to Login
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Text(
          text = appText("Already have an account? ", "پہلے سے اکاؤنٹ موجود ہے؟ "),
          fontSize = 13.sp,
          color = JTTextSecondary
        )
        Text(
          text = appText("Sign In", "سائن ان کریں"),
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
          color = JTOrange,
          modifier = Modifier
            .clickable(onClick = onNavigateToLogin)
            .testTag("reg_goto_login")
        )
      }

      Spacer(modifier = Modifier.height(24.dp))
    }
  }
}
