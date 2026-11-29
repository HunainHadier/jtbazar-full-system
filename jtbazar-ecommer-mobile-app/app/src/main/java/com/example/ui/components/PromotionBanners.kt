package com.example.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.example.data.repository.BannerPlacement
import com.example.data.repository.VendorShopBannerPlacement
import com.example.data.supabase.SupabasePromotionDto
import com.example.ui.theme.JTOrange
import kotlinx.coroutines.delay

internal const val PROMO_SLIDER_INTERVAL_MS = 3_000L
val ActiveSlideIndexKey = SemanticsPropertyKey<Int>("ActiveSlideIndex")
val ActiveSlideUrlKey = SemanticsPropertyKey<String>("ActiveSlideUrl")

/**
 * Renders admin-approved promotional banner images for a specific homepage placement.
 * Strictly renders pure banner images (no border, no card wrapper, no white background,
 * no shadow, no external title/description block), auto-adjusts height to each image's
 * original aspect ratio, applies consistent responsive 16-22dp vertical spacing above/below
 * and 16-20dp spacing between multiple banners, supports automatic 3-second sliding when
 * a campaign has 2 or more images, and overlays an optional CTA button inside the bottom-left
 * image bounds.
 */
@Composable
fun PromotionBannerSection(
  placement: BannerPlacement,
  promotions: List<SupabasePromotionDto>,
  onDestinationClick: (String?) -> Unit,
  modifier: Modifier = Modifier
) {
  val renderablePromotions = remember(promotions) {
    promotions.filter { it.allBannerImageUrls().isNotEmpty() }
  }
  if (renderablePromotions.isEmpty()) return

  var failedIds by remember(renderablePromotions) { mutableStateOf(emptySet<String>()) }
  val visiblePromotions = remember(renderablePromotions, failedIds) {
    renderablePromotions.filterNot { it.id in failedIds }
  }
  if (visiblePromotions.isEmpty()) return

  BoxWithConstraints(
    modifier = modifier
      .fillMaxWidth()
      .clipToBounds(),
    contentAlignment = Alignment.Center
  ) {
    val isExpanded = maxWidth >= 840.dp
    val isMedium = maxWidth >= 600.dp
    val horizontalPadding = when {
      isExpanded -> 24.dp
      isMedium -> 20.dp
      else -> 14.dp
    }
    val verticalPadding = when {
      isExpanded -> 22.dp
      isMedium -> 20.dp
      else -> 18.dp
    }
    val interBannerSpacing = when {
      isExpanded -> 20.dp
      isMedium -> 18.dp
      else -> 16.dp
    }

    Column(
      modifier = Modifier
        .widthIn(max = 960.dp)
        .fillMaxWidth()
        .padding(horizontal = horizontalPadding, vertical = verticalPadding)
        .testTag("promo_placement_${placement.canonicalKey}"),
      verticalArrangement = Arrangement.spacedBy(interBannerSpacing)
    ) {
      visiblePromotions.forEach { promotion ->
        key(promotion.id) {
          PromotionBannerItem(
            promotion = promotion,
            onDestinationClick = onDestinationClick,
            onLoadFailed = {
              failedIds = failedIds + promotion.id
            }
          )
        }
      }
    }
  }
}

/**
 * Renders approved vendor-owned shop promotions using the exact same full-width presentation,
 * natural aspect-ratio proportions, and 3-second 2-image auto-slider as homepage banners.
 */
@Composable
fun ShopPromotionBannerSection(
  placement: VendorShopBannerPlacement,
  promotions: List<SupabasePromotionDto>,
  onDestinationClick: (String?) -> Unit,
  modifier: Modifier = Modifier
) {
  val renderablePromotions = remember(promotions) {
    promotions.filter { it.allBannerImageUrls().isNotEmpty() }
  }
  if (renderablePromotions.isEmpty()) return

  var failedIds by remember(renderablePromotions) { mutableStateOf(emptySet<String>()) }
  val visiblePromotions = remember(renderablePromotions, failedIds) {
    renderablePromotions.filterNot { it.id in failedIds }
  }
  if (visiblePromotions.isEmpty()) return

  BoxWithConstraints(
    modifier = modifier
      .fillMaxWidth()
      .clipToBounds(),
    contentAlignment = Alignment.Center
  ) {
    val isExpanded = maxWidth >= 840.dp
    val isMedium = maxWidth >= 600.dp
    val verticalPadding = when {
      isExpanded -> 8.dp
      isMedium -> 6.dp
      else -> 4.dp
    }
    val interBannerSpacing = when {
      isExpanded -> 20.dp
      isMedium -> 18.dp
      else -> 16.dp
    }

    Column(
      modifier = Modifier
        .widthIn(max = 960.dp)
        .fillMaxWidth()
        .padding(vertical = verticalPadding)
        .testTag("shop_promo_placement_${placement.canonicalKey}"),
      verticalArrangement = Arrangement.spacedBy(interBannerSpacing)
    ) {
      visiblePromotions.forEach { promotion ->
        key(promotion.id) {
          PromotionBannerItem(
            promotion = promotion,
            onDestinationClick = onDestinationClick,
            onLoadFailed = {
              failedIds = failedIds + promotion.id
            }
          )
        }
      }
    }
  }
}

@Composable
fun PromotionBannerItem(
  promotion: SupabasePromotionDto,
  onDestinationClick: (String?) -> Unit,
  modifier: Modifier = Modifier,
  onLoadFailed: (() -> Unit)? = null
) {
  val candidateUrls = remember(promotion.id, promotion.bannerImageUrls, promotion.bannerImageUrl) {
    promotion.allBannerImageUrls()
  }
  if (candidateUrls.isEmpty()) return

  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current

  var failedImageUrls by remember(promotion.id, candidateUrls) { mutableStateOf(emptySet<String>()) }
  val validImageUrls = remember(candidateUrls, failedImageUrls) {
    candidateUrls.filterNot { it in failedImageUrls }
  }
  if (validImageUrls.isEmpty()) return

  var currentIndex by remember(promotion.id, candidateUrls) { mutableIntStateOf(0) }
  val safeIndex = currentIndex.coerceIn(0, validImageUrls.lastIndex)
  val activeImageUrl = validImageUrls[safeIndex]

  var intrinsicAspectRatio by remember(promotion.id, candidateUrls) { mutableStateOf<Float?>(null) }
  var isLoading by remember(promotion.id, activeImageUrl) { mutableStateOf(true) }

  // Advance every 3 seconds when multiple images exist; paused when stopped and auto-cancelled on disposal.
  LaunchedEffect(promotion.id, validImageUrls, lifecycleOwner) {
    if (validImageUrls.size >= 2) {
      lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
        while (true) {
          delay(PROMO_SLIDER_INTERVAL_MS)
          currentIndex = (currentIndex + 1) % validImageUrls.size
        }
      }
    }
  }

  val destination = promotion.ctaDestination?.trim()?.takeIf { it.isNotBlank() }
  val ctaText = promotion.ctaText?.trim()?.takeIf { it.isNotBlank() }

  val sizeModifier = if (intrinsicAspectRatio != null) {
    Modifier
      .fillMaxWidth()
      .aspectRatio(intrinsicAspectRatio!!)
  } else {
    Modifier
      .fillMaxWidth()
      .wrapContentHeight()
  }

  val clickModifier = if (destination != null) {
    Modifier.clickable { onDestinationClick(destination) }
  } else {
    Modifier
  }

  Box(
    modifier = modifier
      .then(sizeModifier)
      .clipToBounds()
      .then(clickModifier)
      .semantics {
        set(ActiveSlideIndexKey, safeIndex)
        set(ActiveSlideUrlKey, activeImageUrl)
      }
      .testTag("promo_banner_item_${promotion.id}")
  ) {
    if (isLoading && intrinsicAspectRatio == null) {
      Box(
        modifier = Modifier
          .fillMaxWidth()
          .height(140.dp)
          .background(Color(0xFFF3EFEA))
          .testTag("promo_banner_loading_${promotion.id}")
      )
    }

    AnimatedContent(
      targetState = activeImageUrl,
      transitionSpec = {
        (slideInHorizontally(animationSpec = tween(420)) { width -> width / 3 } + fadeIn(animationSpec = tween(420)))
          .togetherWith(slideOutHorizontally(animationSpec = tween(420)) { width -> -width / 3 } + fadeOut(animationSpec = tween(420)))
      },
      label = "promo_banner_slide_${promotion.id}"
    ) { targetUrl ->
      val cacheKey = remember(targetUrl, promotion.updatedAt) {
        "${targetUrl}_${promotion.updatedAt.orEmpty()}"
      }
      val imageRequest = remember(targetUrl, cacheKey, context) {
        ImageRequest.Builder(context)
          .data(targetUrl)
          .allowRgb565(true)
          .memoryCacheKey(cacheKey)
          .diskCacheKey(cacheKey)
          .crossfade(true)
          .build()
      }

      AsyncImage(
        model = imageRequest,
        contentDescription = promotion.title.ifBlank { com.example.localization.appText("Promotional Banner", "تشہیری بینر") },
        contentScale = if (intrinsicAspectRatio != null) ContentScale.Fit else ContentScale.FillWidth,
        onLoading = {
          if (targetUrl == activeImageUrl) {
            isLoading = true
          }
        },
        onSuccess = { state ->
          if (targetUrl == activeImageUrl) {
            isLoading = false
          }
          val size = state.painter.intrinsicSize
          if (size.width.isFinite() && size.height.isFinite() && size.width > 0f && size.height > 0f) {
            if (intrinsicAspectRatio == null) {
              intrinsicAspectRatio = size.width / size.height
            }
          }
        },
        onError = {
          val updatedFailed = failedImageUrls + targetUrl
          failedImageUrls = updatedFailed
          if (targetUrl == activeImageUrl) {
            isLoading = false
          }
          val remaining = candidateUrls.filterNot { it in updatedFailed }
          if (remaining.isEmpty()) {
            onLoadFailed?.invoke()
          } else {
            currentIndex = currentIndex % remaining.size
          }
        },
        modifier = Modifier
          .then(if (intrinsicAspectRatio != null) Modifier.fillMaxSize() else Modifier.fillMaxWidth().wrapContentHeight())
          .testTag("promo_banner_image_${promotion.id}")
      )
    }

    if (ctaText != null) {
      Button(
        onClick = { onDestinationClick(destination) },
        colors = ButtonDefaults.buttonColors(
          containerColor = JTOrange,
          contentColor = Color.White
        ),
        shape = RoundedCornerShape(8.dp),
        elevation = null,
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
        modifier = Modifier
          .align(Alignment.BottomStart)
          .padding(start = 8.dp, bottom = 8.dp, end = 8.dp)
          .widthIn(max = 220.dp)
          .defaultMinSize(minWidth = 48.dp, minHeight = 36.dp)
          .testTag("promo_banner_cta_${promotion.id}")
      ) {
        Text(
          text = ctaText,
          color = Color.White,
          fontSize = 12.sp,
          fontWeight = FontWeight.Bold,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
      }
    }

    if (validImageUrls.size >= 2) {
      Row(
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
          .align(if (ctaText != null) Alignment.BottomEnd else Alignment.BottomCenter)
          .padding(horizontal = 10.dp, vertical = 10.dp)
          .clip(RoundedCornerShape(12.dp))
          .background(Color.Black.copy(alpha = 0.32f))
          .padding(horizontal = 8.dp, vertical = 5.dp)
          .testTag("promo_banner_dots_${promotion.id}")
      ) {
        validImageUrls.forEachIndexed { index, _ ->
          val selected = index == safeIndex
          Box(
            modifier = Modifier
              .height(6.dp)
              .width(if (selected) 16.dp else 6.dp)
              .clip(CircleShape)
              .background(if (selected) Color.White else Color.White.copy(alpha = 0.45f))
              .testTag("promo_banner_dot_${promotion.id}_$index")
          )
        }
      }
    }
  }
}
