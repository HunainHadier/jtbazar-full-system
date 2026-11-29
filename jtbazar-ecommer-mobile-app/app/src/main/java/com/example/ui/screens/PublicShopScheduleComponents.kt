package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.supabase.VendorShopCategoryOption
import com.example.localization.appText
import com.example.ui.theme.JTBorder
import com.example.ui.theme.JTEmerald
import com.example.ui.theme.JTEmeraldContainer
import com.example.ui.theme.JTOrange
import com.example.ui.theme.JTRed
import com.example.ui.theme.JTRedContainer
import com.example.ui.theme.JTSurfaceVariant
import com.example.ui.theme.JTTextPrimary

@Composable
fun PublicShopStatusPill(
  isOpen: Boolean,
  modifier: Modifier = Modifier
) {
  val bg = if (isOpen) JTEmeraldContainer else JTRedContainer
  val fg = if (isOpen) JTEmerald else JTRed
  val label = if (isOpen) appText("Open", "کھلی ہے") else appText("Closed", "بند ہے")

  Surface(
    shape = RoundedCornerShape(50),
    color = bg,
    modifier = modifier.semantics(mergeDescendants = true) {}
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
      Box(
        modifier = Modifier
          .size(7.dp)
          .clip(CircleShape)
          .background(fg)
      )
      Text(
        text = label,
        style = MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.Bold,
        color = fg
      )
    }
  }
}

@Composable
fun PublicShopClosedBanner(
  shopName: String? = null,
  modifier: Modifier = Modifier
) {
  val cleanShopName = shopName?.trim().orEmpty()
  Surface(
    shape = RoundedCornerShape(14.dp),
    color = JTRedContainer.copy(alpha = 0.7f),
    border = BorderStroke(1.dp, JTRed.copy(alpha = 0.35f)),
    modifier = modifier
      .fillMaxWidth()
      .testTag("public_shop_closed_banner")
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(14.dp),
      verticalAlignment = Alignment.Top,
      horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      Icon(
        imageVector = Icons.Rounded.Storefront,
        contentDescription = null,
        tint = JTRed,
        modifier = Modifier.size(22.dp)
      )
      Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
          text = appText(
            "Shop is currently closed",
            "دکان اس وقت بند ہے"
          ),
          style = MaterialTheme.typography.titleSmall,
          fontWeight = FontWeight.Bold,
          color = JTRed
        )
        Text(
          text = if (cleanShopName.isNotBlank()) {
            appText(
              "$cleanShopName is currently closed by the vendor. You can still browse all products, but new orders cannot be placed until the shop reopens.",
              "$cleanShopName اس وقت فروخت کنندہ کی جانب سے بند ہے۔ آپ تمام مصنوعات دیکھ سکتے ہیں، لیکن دکان دوبارہ کھلنے تک نئے آرڈرز نہیں دیے جا سکتے۔"
            )
          } else {
            appText(
              "This shop is currently closed by the vendor. You can still browse all products, but new orders cannot be placed until the shop reopens.",
              "یہ دکان اس وقت فروخت کنندہ کی جانب سے بند ہے۔ آپ تمام مصنوعات دیکھ سکتے ہیں، لیکن دکان دوبارہ کھلنے تک نئے آرڈرز نہیں دیے جا سکتے۔"
            )
          },
          style = MaterialTheme.typography.bodySmall,
          color = JTTextPrimary
        )
      }
    }
  }
}

@Composable
fun PublicShopCategoryFilterStrip(
  totalActiveCount: Int,
  categories: List<VendorShopCategoryOption>,
  selectedCategoryId: String?,
  onSelectCategory: (String?) -> Unit,
  modifier: Modifier = Modifier
) {
  Column(
    modifier = modifier.fillMaxWidth(),
    verticalArrangement = Arrangement.spacedBy(8.dp)
  ) {
    Text(
      text = appText("Shop categories", "دکان کی اقسام"),
      style = MaterialTheme.typography.titleMedium,
      fontWeight = FontWeight.Bold,
      color = JTTextPrimary
    )
    LazyRow(
      modifier = Modifier
        .fillMaxWidth()
        .testTag("public_shop_category_strip"),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
      contentPadding = PaddingValues(end = 8.dp)
    ) {
      item(key = "all_products") {
        val isSelected = selectedCategoryId == null
        FilterChip(
          selected = isSelected,
          onClick = { onSelectCategory(null) },
          label = {
            Text(
              text = appText("All Products ($totalActiveCount)", "تمام مصنوعات ($totalActiveCount)"),
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          },
          colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = JTOrange,
            selectedLabelColor = Color.White,
            containerColor = JTSurfaceVariant,
            labelColor = JTTextPrimary
          ),
          border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = isSelected,
            borderColor = JTBorder,
            selectedBorderColor = JTOrange
          ),
          modifier = Modifier
            .heightIn(min = 48.dp)
            .testTag("public_shop_category_all")
        )
      }

      items(categories, key = { it.id }) { option ->
        val isSelected = selectedCategoryId == option.id
        FilterChip(
          selected = isSelected,
          onClick = { onSelectCategory(option.id) },
          label = {
            Text(
              text = "${option.title} (${option.productCount})",
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          },
          colors = FilterChipDefaults.filterChipColors(
            selectedContainerColor = JTOrange,
            selectedLabelColor = Color.White,
            containerColor = JTSurfaceVariant,
            labelColor = JTTextPrimary
          ),
          border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = isSelected,
            borderColor = JTBorder,
            selectedBorderColor = JTOrange
          ),
          modifier = Modifier
            .heightIn(min = 48.dp)
            .testTag("public_shop_category_${option.id}")
        )
      }
    }
  }
}
