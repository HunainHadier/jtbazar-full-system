package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.supabase.SellerReviewService
import com.example.data.supabase.SupabaseApiService
import com.example.data.supabase.SupabaseReviewDto
import com.example.localization.appText
import com.example.ui.components.AppCard
import com.example.ui.components.SecondaryButton
import com.example.ui.theme.VendorColors
import com.example.ui.theme.VendorSpacing
import org.json.JSONArray
import java.util.Locale

data class VendorReviewUiModel(
  val id: String,
  val isShopReview: Boolean,
  val targetLabel: String,
  val rating: Int,
  val title: String,
  val comment: String,
  val createdAt: String
)

internal fun parseVendorShopReviews(json: JSONArray): List<VendorReviewUiModel> =
  (0 until json.length()).mapNotNull { index ->
    val row = json.optJSONObject(index) ?: return@mapNotNull null
    VendorReviewUiModel(
      id = row.optString("id", ""),
      isShopReview = true,
      targetLabel = appText("Shop review", "دکان کی رائے"),
      rating = row.optInt("rating", 0).coerceIn(0, 5),
      title = "",
      comment = row.optString("comment", ""),
      createdAt = row.optString("created_at", "")
    )
  }

internal fun mapVendorProductReviews(
  reviews: List<SupabaseReviewDto>,
  productNamesById: Map<String, String>
): List<VendorReviewUiModel> = reviews.map { review ->
  VendorReviewUiModel(
    id = review.id,
    isShopReview = false,
    targetLabel = productNamesById[review.productId]
      ?.takeIf { it.isNotBlank() }
      ?: appText("Product review", "پروڈکٹ کی رائے"),
    rating = review.rating.coerceIn(0, 5),
    title = review.title,
    comment = review.comment,
    createdAt = review.createdAt
  )
}

@Composable
fun VendorReviewsScreen(
  sellerId: String,
  productIds: List<String>,
  productNamesById: Map<String, String> = emptyMap(),
  modifier: Modifier = Modifier
) {
  val scope = rememberCoroutineScope()
  var reviews by remember { mutableStateOf<List<VendorReviewUiModel>>(emptyList()) }
  var loading by remember { mutableStateOf(true) }
  var errorMessage by remember { mutableStateOf("") }
  var refreshToken by remember { mutableStateOf(0) }
  val productIdsKey = productIds.distinct().sorted().joinToString(",")

  LaunchedEffect(sellerId, productIdsKey, refreshToken) {
    loading = true
    errorMessage = ""
    val loaded = mutableListOf<VendorReviewUiModel>()
    runCatching { SellerReviewService.listApproved(sellerId) }
      .onSuccess { loaded.addAll(parseVendorShopReviews(it)) }
      .onFailure {
        errorMessage = it.message ?: appText(
          "Shop reviews could not be loaded.",
          "دکان کی رائیں لوڈ نہیں ہو سکیں۔"
        )
      }
    productIds.distinct().forEach { productId ->
      SupabaseApiService.fetchProductReviews(productId)
        .onSuccess { loaded.addAll(mapVendorProductReviews(it, productNamesById)) }
    }
    reviews = loaded.sortedByDescending { it.createdAt }
    loading = false
  }

  Box(
    modifier = modifier
      .fillMaxSize()
      .background(VendorColors.Background)
  ) {
    if (loading) {
      CircularProgressIndicator(
        modifier = Modifier.align(Alignment.Center),
        color = VendorColors.PrimaryOrange
      )
    } else {
      LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(VendorSpacing.md),
        verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)
      ) {
        item {
          AppCard(modifier = Modifier.testTag("vendor_reviews_summary")) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(VendorSpacing.sm)
            ) {
              Icon(
                imageVector = Icons.Rounded.Star,
                contentDescription = null,
                tint = VendorColors.PrimaryOrange
              )
              Column(modifier = Modifier.weight(1f)) {
                Text(
                  text = appText("Customer reviews", "کسٹمر کی رائیں"),
                  style = MaterialTheme.typography.titleMedium,
                  fontWeight = FontWeight.Bold,
                  color = VendorColors.TextPrimary
                )
                val average = if (reviews.isEmpty()) {
                  "0.0"
                } else {
                  String.format(Locale.US, "%.1f", reviews.sumOf { it.rating } / reviews.size.toDouble())
                }
                Text(
                  text = appText(
                    "${reviews.size} approved reviews · Average $average / 5",
                    "${reviews.size} منظور شدہ رائیں · اوسط $average / 5"
                  ),
                  style = MaterialTheme.typography.bodySmall,
                  color = VendorColors.TextSecondary
                )
              }
            }
            if (errorMessage.isNotBlank()) {
              Text(
                text = errorMessage,
                style = MaterialTheme.typography.bodySmall,
                color = VendorColors.DangerRed
              )
            }
            SecondaryButton(
              text = appText("Refresh reviews", "رائیں تازہ کریں"),
              icon = Icons.Rounded.Refresh,
              onClick = { refreshToken += 1 },
              modifier = Modifier
                .fillMaxWidth()
                .testTag("vendor_reviews_refresh")
            )
          }
        }

        if (reviews.isEmpty()) {
          item {
            AppCard(modifier = Modifier.testTag("vendor_reviews_empty")) {
              Text(
                text = appText(
                  "No approved reviews yet. New shop and product reviews will appear here.",
                  "ابھی کوئی منظور شدہ رائے نہیں۔ نئی دکان اور پروڈکٹ رائیں یہاں ظاہر ہوں گی۔"
                ),
                style = MaterialTheme.typography.bodyMedium,
                color = VendorColors.TextSecondary
              )
            }
          }
        } else {
          items(reviews, key = { "${it.isShopReview}-${it.id}" }) { review ->
            VendorReviewCard(review)
          }
        }
      }
    }
  }
}

@Composable
private fun VendorReviewCard(review: VendorReviewUiModel) {
  AppCard(modifier = Modifier.testTag("vendor_review_card")) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
    ) {
      Text(
        text = if (review.isShopReview) {
          appText("Shop review", "دکان کی رائے")
        } else {
          appText("Product review", "پروڈکٹ کی رائے")
        },
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.Bold,
        color = VendorColors.PrimaryOrangeDark,
        modifier = Modifier.weight(1f)
      )
      val createdDate = review.createdAt.substringBefore('T').substringBefore(' ')
      if (createdDate.isNotBlank()) {
        Text(
          text = createdDate,
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.TextSecondary
        )
      }
    }
    Text(
      text = review.targetLabel,
      style = MaterialTheme.typography.bodyMedium,
      fontWeight = FontWeight.SemiBold,
      color = VendorColors.TextPrimary
    )
    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
      repeat(review.rating) {
        Icon(
          imageVector = Icons.Rounded.Star,
          contentDescription = null,
          tint = VendorColors.PrimaryOrange,
          modifier = Modifier.padding(0.dp)
        )
      }
      Text(
        text = "${review.rating}/5",
        style = MaterialTheme.typography.labelSmall,
        color = VendorColors.TextSecondary,
        modifier = Modifier.padding(start = VendorSpacing.xs)
      )
    }
    if (review.title.isNotBlank()) {
      Text(
        text = review.title,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.SemiBold,
        color = VendorColors.TextPrimary
      )
    }
    if (review.comment.isNotBlank()) {
      Text(
        text = review.comment,
        style = MaterialTheme.typography.bodySmall,
        color = VendorColors.TextSecondary
      )
    }
  }
}
