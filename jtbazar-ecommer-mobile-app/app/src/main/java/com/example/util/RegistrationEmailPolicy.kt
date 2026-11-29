package com.example.util

import com.example.localization.AppLanguageManager

/**
 * Email normalization and validation rules for JTBazar.
 * Registration enforces Gmail-only (`@gmail.com`) after trimming whitespace and
 * normalizing domain case, while Login and Password Recovery allow any valid
 * standard email address so existing accounts are never locked out.
 */
object RegistrationEmailPolicy {
  private val GENERAL_EMAIL_REGEX = Regex("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")

  data class ValidationResult(
    val isValid: Boolean,
    val normalizedEmail: String,
    val isInvalidFormat: Boolean = false,
    val isNonGmailDomain: Boolean = false,
    val errorMessageEn: String? = null,
    val errorMessageUr: String? = null
  ) {
    fun localizedError(): String? {
      val en = errorMessageEn ?: return null
      val ur = errorMessageUr ?: en
      return AppLanguageManager.tr(en, ur)
    }
  }

  fun normalizeEmail(raw: String): String {
    val trimmed = raw.trim()
    val atIndex = trimmed.lastIndexOf('@')
    if (atIndex <= 0 || atIndex == trimmed.length - 1) return trimmed
    val localPart = trimmed.substring(0, atIndex)
    val domainPart = trimmed.substring(atIndex + 1).lowercase()
    return "$localPart@$domainPart"
  }

  fun isValidGeneralEmail(raw: String): Boolean {
    val normalized = normalizeEmail(raw)
    return normalized.isNotEmpty() && GENERAL_EMAIL_REGEX.matches(normalized)
  }

  fun validateRegistrationEmail(raw: String): ValidationResult {
    val normalized = normalizeEmail(raw)
    if (normalized.isEmpty() || !GENERAL_EMAIL_REGEX.matches(normalized)) {
      return ValidationResult(
        isValid = false,
        normalizedEmail = normalized,
        isInvalidFormat = true,
        errorMessageEn = "Please enter a valid email address.",
        errorMessageUr = "براہ کرم درست ای میل پتہ درج کریں۔"
      )
    }
    val domain = normalized.substringAfterLast('@', "")
    if (domain != "gmail.com") {
      return ValidationResult(
        isValid = false,
        normalizedEmail = normalized,
        isNonGmailDomain = true,
        errorMessageEn = "Only @gmail.com email addresses are allowed for registration.",
        errorMessageUr = "رجسٹریشن کے لیے صرف @gmail.com ای میل پتے استعمال کیے جا سکتے ہیں۔"
      )
    }
    return ValidationResult(
      isValid = true,
      normalizedEmail = normalized
    )
  }
}
