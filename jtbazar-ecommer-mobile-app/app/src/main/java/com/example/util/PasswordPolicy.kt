package com.example.util

data class PasswordStrengthEvaluation(
    val hasMinLength: Boolean,
    val hasUppercase: Boolean,
    val hasLowercase: Boolean,
    val hasDigit: Boolean,
    val hasSpecialChar: Boolean
) {
    val metCount: Int
        get() = listOf(hasMinLength, hasUppercase, hasLowercase, hasDigit, hasSpecialChar).count { it }

    val isStrong: Boolean
        get() = metCount == 5

    val progress: Float
        get() = metCount / 5f
}

/**
 * Shared JTBazar password policy for registration, reset and password changes.
 * Minimum 8 characters with uppercase, lowercase, number and a non-space symbol.
 */
object PasswordPolicy {
    const val MIN_LENGTH = 8

    fun evaluate(password: String): PasswordStrengthEvaluation =
        PasswordStrengthEvaluation(
            hasMinLength = password.length >= MIN_LENGTH,
            hasUppercase = password.any { it.isUpperCase() },
            hasLowercase = password.any { it.isLowerCase() },
            hasDigit = password.any { it.isDigit() },
            hasSpecialChar = password.any { !it.isLetterOrDigit() && !it.isWhitespace() }
        )

    fun isStrong(password: String): Boolean = evaluate(password).isStrong

    fun message(): String =
        "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special symbol."
}
