package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.localization.appText
import com.example.ui.theme.JTBorder
import com.example.ui.theme.JTTextSecondary
import com.example.util.PasswordPolicy

val RequirementMetKey = SemanticsPropertyKey<Boolean>("RequirementMet")

@Composable
fun PasswordStrengthMeterCard(
  password: String,
  testTagPrefix: String,
  modifier: Modifier = Modifier
) {
  val strength = remember(password) { PasswordPolicy.evaluate(password) }

  val strengthLabel: String
  val strengthColor: Color
  when {
    password.isEmpty() -> {
      strengthLabel = appText("Not set", "مقرر نہیں")
      strengthColor = JTTextSecondary
    }
    strength.metCount <= 2 -> {
      strengthLabel = appText("Weak", "کمزور")
      strengthColor = Color(0xFFDC2626)
    }
    strength.metCount == 3 -> {
      strengthLabel = appText("Fair", "درمیانہ")
      strengthColor = Color(0xFFD97706)
    }
    strength.metCount == 4 -> {
      strengthLabel = appText("Good", "اچھا")
      strengthColor = Color(0xFF2563EB)
    }
    else -> {
      strengthLabel = appText("Strong", "مضبوط")
      strengthColor = Color(0xFF059669)
    }
  }

  Surface(
    shape = RoundedCornerShape(12.dp),
    color = Color(0xFFF8FAFC),
    border = BorderStroke(1.dp, JTBorder),
    modifier = modifier
      .fillMaxWidth()
      .testTag("${testTagPrefix}_strength_section")
  ) {
    Column(modifier = Modifier.padding(14.dp)) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Text(
          text = appText("Password Strength", "پاس ورڈ کی مضبوطی"),
          fontSize = 12.sp,
          fontWeight = FontWeight.SemiBold,
          color = Color(0xFF1E293B)
        )
        Text(
          text = "$strengthLabel (${strength.metCount}/5)",
          fontSize = 12.sp,
          fontWeight = FontWeight.Bold,
          color = strengthColor,
          modifier = Modifier.testTag("${testTagPrefix}_strength_label")
        )
      }

      Spacer(modifier = Modifier.height(8.dp))

      LinearProgressIndicator(
        progress = { strength.progress },
        color = strengthColor,
        trackColor = Color(0xFFE2E8F0),
        modifier = Modifier
          .fillMaxWidth()
          .height(6.dp)
          .clip(RoundedCornerShape(3.dp))
          .testTag("${testTagPrefix}_strength_progress")
      )

      Spacer(modifier = Modifier.height(10.dp))

      PasswordRequirementRow(
        met = strength.hasMinLength,
        text = appText("At least 8 characters", "کم از کم 8 حروف"),
        modifier = Modifier.testTag("${testTagPrefix}_rule_length")
      )
      PasswordRequirementRow(
        met = strength.hasUppercase,
        text = appText("At least 1 uppercase letter (A-Z)", "کم از کم 1 بڑا حرف (A-Z)"),
        modifier = Modifier.testTag("${testTagPrefix}_rule_upper")
      )
      PasswordRequirementRow(
        met = strength.hasLowercase,
        text = appText("At least 1 lowercase letter (a-z)", "کم از کم 1 چھوٹا حرف (a-z)"),
        modifier = Modifier.testTag("${testTagPrefix}_rule_lower")
      )
      PasswordRequirementRow(
        met = strength.hasDigit,
        text = appText("At least 1 number (0-9)", "کم از کم 1 عدد (0-9)"),
        modifier = Modifier.testTag("${testTagPrefix}_rule_digit")
      )
      PasswordRequirementRow(
        met = strength.hasSpecialChar,
        text = appText("At least 1 special character (!@#\$...)", "کم از کم 1 خاص علامت (!@#\$...)"),
        modifier = Modifier.testTag("${testTagPrefix}_rule_special")
      )
    }
  }
}

@Composable
private fun PasswordRequirementRow(
  met: Boolean,
  text: String,
  modifier: Modifier = Modifier
) {
  Row(
    verticalAlignment = Alignment.CenterVertically,
    modifier = modifier
      .padding(vertical = 2.dp)
      .semantics { set(RequirementMetKey, met) }
  ) {
    Icon(
      imageVector = if (met) Icons.Filled.CheckCircle else Icons.Filled.RadioButtonUnchecked,
      contentDescription = null,
      tint = if (met) Color(0xFF059669) else JTTextSecondary.copy(alpha = 0.6f),
      modifier = Modifier.size(14.dp)
    )
    Spacer(modifier = Modifier.width(8.dp))
    Text(
      text = text,
      fontSize = 11.5.sp,
      color = if (met) Color(0xFF065F46) else JTTextSecondary,
      fontWeight = if (met) FontWeight.Medium else FontWeight.Normal
    )
  }
}
