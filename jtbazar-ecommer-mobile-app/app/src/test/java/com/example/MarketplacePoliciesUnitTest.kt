package com.example

import com.example.ui.screens.MarketplacePolicyContent
import com.example.ui.screens.PolicySection
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MarketplacePoliciesUnitTest {

  @Test
  fun allFivePolicyDocumentsHaveUpdatedWebsiteCopyAndAreaBasedDeliveryFee() {
    val shipping = MarketplacePolicyContent.buildDocument(PolicySection.SHIPPING, returnWindowDays = 0)
    assertTrue(shipping.highlight?.headlineEn?.contains("Area-based delivery fee") == true)
    assertTrue(shipping.highlight?.bodyEn?.contains("vary according to your delivery area") == true)
    assertFalse(shipping.highlight?.bodyEn?.contains("PKR 250") == true)
    assertTrue(shipping.items.none { it.bodyEn.contains("PKR 250") || it.bodyUr.contains("250") })

    val faq = MarketplacePolicyContent.buildDocument(PolicySection.FAQ, returnWindowDays = 0)
    assertTrue(faq.faqs.any { it.answerEn.contains("Delivery charges vary by area and distance") })
    assertTrue(faq.faqs.any { it.answerEn.contains("jtbazar2423@gmail.com") && it.answerEn.contains("+92 370 0822507") })
    assertTrue(faq.faqs.none { it.answerEn.contains("PKR 250") || it.answerUr.contains("250 روپے") })

    val returns = MarketplacePolicyContent.buildDocument(PolicySection.RETURNS, returnWindowDays = 0)
    assertTrue(returns.highlight?.headlineEn?.contains("2 calendar days after delivery") == true)
    assertTrue(returns.highlight?.bodyEn?.contains("not automatically approved") == true)
    assertTrue(returns.items.any { it.headingEn.contains("Food and perishable items") })
    assertTrue(returns.items.any { it.bodyEn.contains("Do not send or hand an item back until JTBazar provides return or collection instructions") })

    val privacy = MarketplacePolicyContent.buildDocument(PolicySection.PRIVACY, returnWindowDays = 2)
    assertTrue(privacy.items.any { it.headingEn.contains("Your personal details stay protected") && it.bodyEn.contains("cannot access your personal contact details") })

    val terms = MarketplacePolicyContent.buildDocument(PolicySection.TERMS, returnWindowDays = 2)
    assertTrue(terms.items.any { it.bodyEn.contains("Delivery charges vary by area and distance") })
    assertTrue(terms.items.any { it.bodyEn.contains("2 calendar days after delivery") })
  }
}
