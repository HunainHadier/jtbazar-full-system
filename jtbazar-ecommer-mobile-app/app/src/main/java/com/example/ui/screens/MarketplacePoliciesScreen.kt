package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.repository.MarketplaceRepository
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.theme.*

@Composable
fun MarketplacePoliciesScreen(
  initialSection: PolicySection = PolicySection.SHIPPING,
  onOpenSupport: () -> Unit,
  onOpenReturns: () -> Unit,
  onBack: () -> Unit,
  modifier: Modifier = Modifier
) {
  BackHandler { onBack() }
  val context = LocalContext.current
  val returnWindowDays by MarketplaceRepository.returnWindowDays.collectAsState()
  val storeSettings by MarketplaceRepository.storeSettings.collectAsState()
  var selectedSection by remember(initialSection) { mutableStateOf(initialSection) }

  val supportEmail = storeSettings?.supportEmail?.takeIf { it.isNotBlank() } ?: "jtbazar2423@gmail.com"
  val supportPhone = storeSettings?.supportPhone?.takeIf { it.isNotBlank() } ?: "+92 370 0822507"
  val doc = remember(selectedSection, returnWindowDays) {
    MarketplacePolicyContent.buildDocument(selectedSection, returnWindowDays)
  }

  Scaffold(
    containerColor = JTBackground,
    topBar = {
      Surface(color = Color.White, shadowElevation = 1.dp) {
        Column(modifier = Modifier.fillMaxWidth().statusBarsPadding()) {
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            IconButton(
              onClick = onBack,
              modifier = Modifier.testTag("policies_back_button")
            ) {
              Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = appText("Back", "واپس"),
                tint = JTTextPrimary
              )
            }
            Spacer(modifier = Modifier.width(4.dp))
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = appText("Policies & Help", "پالیسیاں اور مدد"),
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                color = JTTextPrimary
              )
              Text(
                text = appText(
                  "Returns, area-based shipping, FAQ, privacy & terms",
                  "واپسی، علاقائی شپنگ، سوالات، رازداری اور شرائط"
                ),
                fontSize = 11.sp,
                color = JTTextSecondary
              )
            }
          }

          LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth()
          ) {
            items(PolicySection.entries) { section ->
              val isSelected = selectedSection == section
              FilterChip(
                selected = isSelected,
                onClick = { selectedSection = section },
                label = {
                  Text(
                    text = appText(section.titleEn, section.titleUr),
                    fontSize = 12.sp,
                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
                  )
                },
                colors = FilterChipDefaults.filterChipColors(
                  selectedContainerColor = JTPurplePrimary,
                  selectedLabelColor = Color.White
                ),
                modifier = Modifier.testTag("policy_tab_${section.testTagSuffix}")
              )
            }
          }
        }
      }
    },
    modifier = modifier.fillMaxSize()
  ) { paddingValues ->
    LazyColumn(
      modifier = Modifier
        .fillMaxSize()
        .padding(paddingValues)
        .testTag("policies_lazy_list"),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
      // Hero Header Card
      item(key = "policy_header_${selectedSection.name}") {
        Surface(
          shape = RoundedCornerShape(18.dp),
          color = Color.Transparent,
          modifier = Modifier.fillMaxWidth()
        ) {
          Box(
            modifier = Modifier
              .fillMaxWidth()
              .background(
                Brush.linearGradient(listOf(JTPurplePrimary, Color(0xFF4A1D7A))),
                RoundedCornerShape(18.dp)
              )
              .padding(18.dp)
          ) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
              Text(
                text = appText(selectedSection.titleEn, selectedSection.titleUr),
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = JTAmber
              )
              Text(
                text = appText(doc.subtitleEn, doc.subtitleUr),
                fontSize = 19.sp,
                fontWeight = FontWeight.ExtraBold,
                color = Color.White,
                lineHeight = 25.sp
              )
              Text(
                text = appText(doc.introEn, doc.introUr),
                fontSize = 12.5.sp,
                color = Color.White.copy(alpha = 0.9f),
                lineHeight = 18.sp
              )
              Spacer(modifier = Modifier.height(2.dp))
              Surface(
                shape = RoundedCornerShape(8.dp),
                color = Color.White.copy(alpha = 0.14f)
              ) {
                Text(
                  text = appText(doc.lastUpdatedEn, doc.lastUpdatedUr),
                  fontSize = 11.sp,
                  fontWeight = FontWeight.Medium,
                  color = Color.White,
                  modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                )
              }
            }
          }
        }
      }

      // Highlight Banner (e.g., 2 calendar days / Area-based delivery fee)
      doc.highlight?.let { banner ->
        item(key = "policy_highlight_${selectedSection.name}") {
          Surface(
            shape = RoundedCornerShape(14.dp),
            color = JTOrangeContainer,
            border = BorderStroke(1.dp, JTOrange.copy(alpha = 0.35f)),
            modifier = Modifier
              .fillMaxWidth()
              .testTag("policy_highlight_card")
          ) {
            Column(
              modifier = Modifier.padding(16.dp),
              verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Text(
                text = appText(banner.badgeEn, banner.badgeUr),
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = JTOrangeDark
              )
              Text(
                text = appText(banner.headlineEn, banner.headlineUr),
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                color = JTTextPrimary
              )
              Text(
                text = appText(banner.bodyEn, banner.bodyUr),
                fontSize = 12.5.sp,
                color = JTTextSecondary,
                lineHeight = 18.sp
              )
            }
          }
        }
      }

      // Numbered policy clauses
      items(doc.items, key = { "${selectedSection.name}_${it.code}" }) { item ->
        Surface(
          shape = RoundedCornerShape(14.dp),
          color = Color.White,
          border = BorderStroke(1.dp, JTBorder),
          modifier = Modifier.fillMaxWidth()
        ) {
          Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
              Surface(
                shape = RoundedCornerShape(6.dp),
                color = JTPurpleContainer
              ) {
                Text(
                  text = item.code,
                  fontSize = 11.sp,
                  fontWeight = FontWeight.ExtraBold,
                  color = JTPurplePrimary,
                  modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                )
              }
              Text(
                text = appText(item.labelEn, item.labelUr),
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = JTPurplePrimary
              )
            }
            Text(
              text = appText(item.headingEn, item.headingUr),
              fontSize = 15.sp,
              fontWeight = FontWeight.Bold,
              color = JTTextPrimary
            )
            Text(
              text = appText(item.bodyEn, item.bodyUr),
              fontSize = 13.sp,
              color = JTTextSecondary,
              lineHeight = 19.sp
            )
          }
        }
      }

      // Expandable FAQ cards
      items(doc.faqs.indices.toList(), key = { "faq_$it" }) { idx ->
        val faq = doc.faqs[idx]
        var expanded by remember(selectedSection, idx) { mutableStateOf(idx < 2) }
        Surface(
          shape = RoundedCornerShape(14.dp),
          color = Color.White,
          border = BorderStroke(1.dp, JTBorder),
          modifier = Modifier
            .fillMaxWidth()
            .clickable { expanded = !expanded }
            .testTag("policy_faq_item_$idx")
        ) {
          Column(modifier = Modifier.padding(16.dp)) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically
            ) {
              Text(
                text = appText(faq.questionEn, faq.questionUr),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = JTTextPrimary,
                modifier = Modifier.weight(1f).padding(end = 8.dp)
              )
              Icon(
                imageVector = if (expanded) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown,
                contentDescription = null,
                tint = JTPurplePrimary
              )
            }
            AnimatedVisibility(visible = expanded) {
              Text(
                text = appText(faq.answerEn, faq.answerUr),
                fontSize = 13.sp,
                color = JTTextSecondary,
                lineHeight = 19.sp,
                modifier = Modifier.padding(top = 8.dp)
              )
            }
          }
        }
      }

      // Cross-navigation shortcuts inside Terms / Returns
      if (selectedSection == PolicySection.TERMS) {
        item(key = "terms_cross_links") {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            OutlinedButton(
              onClick = { selectedSection = PolicySection.RETURNS },
              modifier = Modifier.weight(1f).heightIn(min = 48.dp)
            ) {
              Text(appText("Read Returns Policy", "واپسی پالیسی پڑھیں"), fontSize = 12.sp)
            }
            OutlinedButton(
              onClick = { selectedSection = PolicySection.PRIVACY },
              modifier = Modifier.weight(1f).heightIn(min = 48.dp)
            ) {
              Text(appText("Read Privacy Policy", "رازداری پالیسی پڑھیں"), fontSize = 12.sp)
            }
          }
        }
      }

      if (selectedSection == PolicySection.RETURNS) {
        item(key = "returns_action_cta") {
          Button(
            onClick = onOpenReturns,
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = JTPurplePrimary, contentColor = Color.White),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
          ) {
            Text(appText("Open Returns & Refunds", "واپسی اور ریفنڈ صفحہ کھولیں"), fontWeight = FontWeight.Bold)
          }
        }
      }

      // Official Contact & Support Card
      item(key = "policy_support_card") {
        Surface(
          shape = RoundedCornerShape(14.dp),
          color = Color.White,
          border = BorderStroke(1.dp, JTBorder),
          modifier = Modifier.fillMaxWidth()
        ) {
          Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
          ) {
            Text(
              text = appText("Need a hand?", "مدد درکار ہے؟"),
              fontSize = 15.sp,
              fontWeight = FontWeight.Bold,
              color = JTTextPrimary
            )
            Text(
              text = appText(doc.supportPromptEn, doc.supportPromptUr),
              fontSize = 12.5.sp,
              color = JTTextSecondary,
              lineHeight = 18.sp
            )
            Text(
              text = "$supportEmail  ·  $supportPhone",
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              color = JTPurplePrimary
            )
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
              Button(
                onClick = onOpenSupport,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(containerColor = JTOrange, contentColor = Color.White),
                modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("policy_contact_support_btn")
              ) {
                Text(appText("Contact Support", "سپورٹ سے رابطہ"), fontWeight = FontWeight.Bold, fontSize = 13.sp)
              }
              OutlinedButton(
                onClick = {
                  val mailIntent = Intent(Intent.ACTION_SENDTO).apply {
                    data = Uri.parse("mailto:$supportEmail")
                  }
                  runCatching { context.startActivity(mailIntent) }.onFailure {
                    Toast.makeText(context, supportEmail, Toast.LENGTH_SHORT).show()
                  }
                },
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.weight(1f).heightIn(min = 48.dp)
              ) {
                Icon(Icons.Filled.Email, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(appText("Email", "ای میل"), fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
              }
            }
          }
        }
      }
    }
  }
}
