package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.localization.appText
import java.util.Locale

internal data class VendorCommissionBreakdownInput(
  val commissionRate: Double?,
  val commissionLoading: Boolean,
  val commissionError: String,
  val basePrice: Double,
  val discountPercent: Double,
  val supplierCost: Double,
  val fulfilmentExpense: Double
)

internal fun formatVendorMoney(value: Double): String =
  "PKR ${String.format(Locale.US, "%,.2f", value)}"

@Composable
internal fun VendorCommissionBreakdownCard(
  input: VendorCommissionBreakdownInput,
  modifier: Modifier = Modifier
) {
  val safeBase = input.basePrice.coerceAtLeast(0.0)
  val safeDiscount = input.discountPercent.coerceIn(0.0, 100.0)
  val rate = input.commissionRate
  val commissionFee = if (rate == null) 0.0 else safeBase * rate / 100.0
  val customerPrice = safeBase + commissionFee
  val discountAmount = customerPrice * safeDiscount / 100.0
  val estimatedProfit = safeBase -
    input.supplierCost.coerceAtLeast(0.0) -
    input.fulfilmentExpense.coerceAtLeast(0.0)

  Surface(
    shape = RoundedCornerShape(12.dp),
    color = Color(0xFFF1F8F4),
    border = BorderStroke(1.dp, Color(0xFFB7DFC7)),
    modifier = modifier.fillMaxWidth().testTag("vendor_commission_breakdown")
  ) {
    Column(
      modifier = Modifier.padding(14.dp),
      verticalArrangement = Arrangement.spacedBy(5.dp)
    ) {
      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(
          text = appText("Price breakdown", "قیمت کی تفصیل"),
          fontWeight = FontWeight.Bold,
          fontSize = 12.sp
        )
        Text(
          text = when {
            input.commissionError.isNotBlank() -> appText("Not verified", "تصدیق نہیں ہوئی")
            input.commissionLoading -> appText("Loading…", "لوڈ ہو رہا ہے...")
            rate == null -> appText("Not verified", "تصدیق نہیں ہوئی")
            else -> "${String.format(Locale.US, "%.2f", rate)}%"
          },
          fontWeight = FontWeight.SemiBold,
          fontSize = 11.sp,
          color = if (input.commissionError.isNotBlank()) Color(0xFFB42318) else Color(0xFF17603A)
        )
      }

      if (input.commissionError.isNotBlank()) {
        Text(
          text = input.commissionError,
          color = Color(0xFFB42318),
          fontSize = 11.sp
        )
      } else {
        BreakdownRow(appText("Your base price", "آپ کی بنیادی قیمت"), formatVendorMoney(safeBase))
        BreakdownRow(appText("JTBazar commission", "JTBazar کمیشن"), "+ ${formatVendorMoney(commissionFee)}")
        BreakdownRow(
          appText("Customer price before discount", "رعایت سے پہلے گاہک کی قیمت"),
          formatVendorMoney(customerPrice)
        )
        BreakdownRow(appText("Discount amount", "رعایت کی رقم"), "− ${formatVendorMoney(discountAmount)}")
        BreakdownRow(
          appText("Customer price after discount", "رعایت کے بعد گاہک کی قیمت"),
          formatVendorMoney(customerPrice - discountAmount),
          emphasize = true
        )
        BreakdownRow(
          appText("Estimated vendor profit before other expenses", "دیگر اخراجات سے پہلے تخمینی منافع"),
          formatVendorMoney(estimatedProfit),
          emphasize = true
        )
        Text(
          text = appText(
            "Profit = your base price − supplier cost − fulfilment expense. Minimum profit is a target, not a guaranteed margin.",
            "منافع = بنیادی قیمت − سپلائر لاگت − پیکنگ و ترسیل خرچ۔ کم از کم منافع ایک ہدف ہے، ضمانت نہیں۔"
          ),
          color = Color(0xFF5A6B60),
          fontSize = 10.sp
        )
      }
    }
  }
}

@Composable
private fun BreakdownRow(
  label: String,
  value: String,
  emphasize: Boolean = false
) {
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Text(text = label, fontSize = 11.sp, color = Color(0xFF385045))
    Text(
      text = value,
      fontSize = 11.sp,
      fontWeight = if (emphasize) FontWeight.Bold else FontWeight.SemiBold,
      color = Color(0xFF17603A)
    )
  }
}
