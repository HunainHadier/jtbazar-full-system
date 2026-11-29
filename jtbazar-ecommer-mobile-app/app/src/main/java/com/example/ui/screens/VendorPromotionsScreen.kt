package com.example.ui.screens

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Percent
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.SmartButton
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Title
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.data.repository.VendorShopBannerPlacement
import com.example.data.supabase.SupabasePromotionDto
import com.example.data.supabase.VendorPromotionRecord
import com.example.data.supabase.VendorService
import com.example.localization.AppLanguageManager
import com.example.localization.appText
import com.example.ui.components.AppCard
import com.example.ui.components.EmptyState
import com.example.ui.components.PrimaryButton
import com.example.ui.components.PromotionBannerItem
import com.example.ui.components.SecondaryButton
import com.example.ui.components.SectionHeader
import com.example.ui.components.StatusBadge
import com.example.ui.components.StatusTone
import com.example.ui.components.VendorAlertBanner
import com.example.ui.components.VendorOutlinedTextField
import com.example.ui.components.VendorSkeletonCard
import com.example.ui.theme.VendorColors
import com.example.ui.theme.VendorShapes
import com.example.ui.theme.VendorSpacing
import kotlinx.coroutines.launch

@Composable
fun VendorPromotionsScreen(
  sellerId: String,
  onPromotionsCountChanged: (Int) -> Unit = {},
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()

  var promotions by remember(sellerId) { mutableStateOf<List<VendorPromotionRecord>>(emptyList()) }
  var loading by remember(sellerId) { mutableStateOf(true) }
  var saving by remember { mutableStateOf(false) }
  var deleting by remember { mutableStateOf(false) }
  var uploadingImage by remember { mutableStateOf(false) }
  var uploadProgress by remember { mutableFloatStateOf(0f) }

  var errorMessage by remember { mutableStateOf("") }
  var infoMessage by remember { mutableStateOf("") }

  var editorOpen by remember { mutableStateOf(false) }
  var editingId by remember { mutableStateOf<String?>(null) }
  var title by remember { mutableStateOf("") }
  var description by remember { mutableStateOf("") }
  var placement by remember { mutableStateOf(VendorShopBannerPlacement.SHOP_TOP) }
  var ctaText by remember { mutableStateOf("") }
  var ctaDestination by remember { mutableStateOf("") }
  var couponCode by remember { mutableStateOf("") }
  var discountPercent by remember { mutableStateOf("") }
  var startDate by remember { mutableStateOf("") }
  var endDate by remember { mutableStateOf("") }
  var imageUrls by remember { mutableStateOf<List<String>>(emptyList()) }
  var originalEditImageUrls by remember { mutableStateOf<List<String>>(emptyList()) }
  var sessionUploadedImageUrls by remember { mutableStateOf<List<String>>(emptyList()) }
  var replaceSlotIndex by remember { mutableIntStateOf(-1) }

  var deleteCandidate by remember { mutableStateOf<VendorPromotionRecord?>(null) }

  fun resetDraft() {
    editingId = null
    title = ""
    description = ""
    placement = VendorShopBannerPlacement.SHOP_TOP
    ctaText = ""
    ctaDestination = ""
    couponCode = ""
    discountPercent = ""
    startDate = ""
    endDate = ""
    imageUrls = emptyList()
    originalEditImageUrls = emptyList()
    sessionUploadedImageUrls = emptyList()
    replaceSlotIndex = -1
    uploadProgress = 0f
  }

  fun openCreateEditor() {
    resetDraft()
    errorMessage = ""
    infoMessage = ""
    editorOpen = true
  }

  fun openEditEditor(record: VendorPromotionRecord) {
    editingId = record.id
    title = record.title
    description = record.description
    placement = record.displayPosition
    ctaText = record.ctaText
    ctaDestination = record.ctaDestination
    couponCode = record.couponCode
    discountPercent = record.discountPercent?.let { value ->
      if (value % 1.0 == 0.0) value.toInt().toString() else value.toString()
    }.orEmpty()
    startDate = record.startDate.orEmpty()
    endDate = record.endDate.orEmpty()
    val urls = record.allImageUrls()
    imageUrls = urls
    originalEditImageUrls = urls
    sessionUploadedImageUrls = emptyList()
    replaceSlotIndex = -1
    uploadProgress = 0f
    errorMessage = ""
    infoMessage = ""
    editorOpen = true
  }

  fun refreshPromotions() {
    scope.launch {
      loading = true
      errorMessage = ""
      try {
        val loaded = VendorService.listOwnPromotions()
        promotions = loaded
        onPromotionsCountChanged(loaded.size)
      } catch (e: Exception) {
        errorMessage = e.message ?: AppLanguageManager.tr(
          "Could not load your promotions.",
          "آپ کی پروموشنز لوڈ نہیں ہو سکیں۔"
        )
      } finally {
        loading = false
      }
    }
  }

  LaunchedEffect(sellerId) {
    refreshPromotions()
  }

  fun handlePickedImage(uri: Uri?) {
    if (uri == null) return
    val slotToReplace = replaceSlotIndex
    replaceSlotIndex = -1
    scope.launch {
      uploadingImage = true
      uploadProgress = 0.05f
      errorMessage = ""
      try {
        val fileSizeBytes = context.contentResolver.query(
          uri,
          arrayOf(OpenableColumns.SIZE),
          null,
          null,
          null
        )?.use { cursor ->
          val idx = cursor.getColumnIndex(OpenableColumns.SIZE)
          if (idx >= 0 && cursor.moveToFirst() && !cursor.isNull(idx)) cursor.getLong(idx) else null
        }
        if (fileSizeBytes != null && fileSizeBytes > VendorService.MAX_PROMOTION_IMAGE_BYTES) {
          throw IllegalArgumentException(
            AppLanguageManager.tr(
              "Each banner image must be 5 MB or smaller.",
              "ہر بینر تصویر 5 MB یا اس سے کم ہونی چاہیے۔"
            )
          )
        }

        val rawMime = context.contentResolver.getType(uri) ?: "image/jpeg"
        VendorService.normalizePromotionBannerMime(rawMime)

        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
          ?: throw IllegalStateException(
            AppLanguageManager.tr("Selected image could not be read.", "منتخب کردہ تصویر پڑھی نہیں جا سکی۔")
          )

        val uploadedUrl = VendorService.uploadPromotionBannerImage(
          bytes = bytes,
          mime = rawMime,
          onProgress = { progress -> uploadProgress = progress }
        )

        val current = imageUrls.toMutableList()
        if (slotToReplace in current.indices) {
          val displacedUrl = current[slotToReplace]
          current[slotToReplace] = uploadedUrl
          imageUrls = current.distinct().take(VendorService.MAX_PROMOTION_IMAGES)
          if (displacedUrl in sessionUploadedImageUrls) {
            runCatching { VendorService.deleteOwnPromotionUploadedImage(displacedUrl) }
            sessionUploadedImageUrls = sessionUploadedImageUrls - displacedUrl
          }
        } else if (current.size < VendorService.MAX_PROMOTION_IMAGES) {
          current.add(uploadedUrl)
          imageUrls = current.distinct().take(VendorService.MAX_PROMOTION_IMAGES)
        }
        sessionUploadedImageUrls = (sessionUploadedImageUrls + uploadedUrl).distinct()
      } catch (e: Exception) {
        errorMessage = e.message ?: AppLanguageManager.tr(
          "Banner image upload failed.",
          "بینر تصویر اپ لوڈ نہیں ہو سکی۔"
        )
      } finally {
        uploadingImage = false
        uploadProgress = 0f
      }
    }
  }

  val photoPicker = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.PickVisualMedia()
  ) { uri ->
    handlePickedImage(uri)
  }

  fun cancelEditor() {
    val unsavedUploads = sessionUploadedImageUrls
    editorOpen = false
    resetDraft()
    if (unsavedUploads.isNotEmpty()) {
      scope.launch {
        unsavedUploads.forEach { url ->
          runCatching { VendorService.deleteOwnPromotionUploadedImage(url) }
        }
      }
    }
  }

  if (editorOpen) {
    BackHandler {
      if (!saving && !uploadingImage) {
        cancelEditor()
      }
    }
  }

  VendorPromotionsContent(
    promotions = promotions,
    loading = loading,
    saving = saving,
    deleting = deleting,
    uploadingImage = uploadingImage,
    uploadProgress = uploadProgress,
    errorMessage = errorMessage,
    infoMessage = infoMessage,
    editorOpen = editorOpen,
    isEditing = editingId != null,
    draftSellerId = sellerId,
    draftTitle = title,
    draftDescription = description,
    draftPlacement = placement,
    draftCtaText = ctaText,
    draftCtaDestination = ctaDestination,
    draftCouponCode = couponCode,
    draftDiscountPercent = discountPercent,
    draftStartDate = startDate,
    draftEndDate = endDate,
    draftImageUrls = imageUrls,
    deleteCandidate = deleteCandidate,
    onRefresh = { refreshPromotions() },
    onOpenCreate = { openCreateEditor() },
    onOpenEdit = { openEditEditor(it) },
    onDismissAlert = {
      errorMessage = ""
      infoMessage = ""
    },
    onTitleChange = { title = it },
    onDescriptionChange = { description = it },
    onPlacementChange = { placement = it },
    onCtaTextChange = { ctaText = it },
    onCtaDestinationChange = { ctaDestination = it },
    onCouponCodeChange = { couponCode = it },
    onDiscountPercentChange = { discountPercent = it.filter { ch -> ch.isDigit() || ch == '.' } },
    onStartDateChange = { startDate = it },
    onEndDateChange = { endDate = it },
    onPickAddImage = {
      replaceSlotIndex = -1
      photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    },
    onPickReplaceImage = { index ->
      replaceSlotIndex = index
      photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    },
    onRemoveImageAt = { index ->
      if (index in imageUrls.indices) {
        val removed = imageUrls[index]
        imageUrls = imageUrls.filterIndexed { i, _ -> i != index }
        if (removed in sessionUploadedImageUrls) {
          sessionUploadedImageUrls = sessionUploadedImageUrls - removed
          scope.launch {
            runCatching { VendorService.deleteOwnPromotionUploadedImage(removed) }
          }
        }
      }
    },
    onCancelEditor = { cancelEditor() },
    onSubmitEditor = {
      if (saving || uploadingImage) return@VendorPromotionsContent
      scope.launch {
        saving = true
        errorMessage = ""
        infoMessage = ""
        try {
          val editId = editingId
          if (editId == null) {
            VendorService.createOwnPromotion(
              title = title,
              description = description,
              placement = placement,
              imageUrls = imageUrls,
              ctaText = ctaText,
              ctaDestination = ctaDestination,
              couponCode = couponCode,
              discountPercent = discountPercent.trim().toDoubleOrNull(),
              startDate = startDate.trim().ifBlank { null },
              endDate = endDate.trim().ifBlank { null }
            )
            infoMessage = AppLanguageManager.tr(
              "Promotion created and submitted for admin review.",
              "پروموشن بن گئی اور ایڈمن کے جائزے کے لیے جمع کرا دی گئی۔"
            )
          } else {
            val removedExisting = originalEditImageUrls.filter { it !in imageUrls }
            VendorService.updateOwnPromotion(
              promotionId = editId,
              title = title,
              description = description,
              placement = placement,
              imageUrls = imageUrls,
              ctaText = ctaText,
              ctaDestination = ctaDestination,
              couponCode = couponCode,
              discountPercent = discountPercent.trim().toDoubleOrNull(),
              startDate = startDate.trim().ifBlank { null },
              endDate = endDate.trim().ifBlank { null },
              removedImageUrls = removedExisting
            )
            infoMessage = AppLanguageManager.tr(
              "Promotion updated and submitted for admin review.",
              "پروموشن اپڈیٹ ہو گئی اور ایڈمن کے جائزے کے لیے جمع کرا دی گئی۔"
            )
          }
          val refreshed = VendorService.listOwnPromotions()
          promotions = refreshed
          onPromotionsCountChanged(refreshed.size)
          editorOpen = false
          resetDraft()
        } catch (e: Exception) {
          errorMessage = e.message ?: AppLanguageManager.tr(
            "Promotion could not be saved.",
            "پروموشن محفوظ نہیں ہو سکی۔"
          )
        } finally {
          saving = false
        }
      }
    },
    onRequestDelete = { record ->
      errorMessage = ""
      infoMessage = ""
      deleteCandidate = record
    },
    onCancelDelete = {
      if (!deleting) deleteCandidate = null
    },
    onConfirmDelete = { record ->
      if (deleting) return@VendorPromotionsContent
      scope.launch {
        deleting = true
        errorMessage = ""
        infoMessage = ""
        try {
          VendorService.deleteOwnPromotion(record)
          val refreshed = runCatching { VendorService.listOwnPromotions() }
            .getOrElse { promotions.filterNot { it.id == record.id } }
          promotions = refreshed
          onPromotionsCountChanged(refreshed.size)
          deleteCandidate = null
          infoMessage = AppLanguageManager.tr(
            "Promotion and uploaded banner image(s) permanently deleted.",
            "پروموشن اور اپ لوڈ کردہ بینر تصاویر مستقل طور پر حذف کر دی گئیں۔"
          )
        } catch (e: Exception) {
          // If DB succeeded and storage failed, still refresh promotions list so UI matches DB, while keeping error surfaced.
          runCatching { VendorService.listOwnPromotions() }.onSuccess {
            promotions = it
            onPromotionsCountChanged(it.size)
          }
          deleteCandidate = null
          errorMessage = e.message ?: AppLanguageManager.tr(
            "Could not permanently delete promotion.",
            "پروموشن مستقل طور پر حذف نہیں ہو سکی۔"
          )
        } finally {
          deleting = false
        }
      }
    },
    modifier = modifier
  )
}

@Composable
fun VendorPromotionsContent(
  promotions: List<VendorPromotionRecord>,
  loading: Boolean,
  saving: Boolean,
  deleting: Boolean,
  uploadingImage: Boolean,
  uploadProgress: Float,
  errorMessage: String,
  infoMessage: String,
  editorOpen: Boolean,
  isEditing: Boolean,
  draftSellerId: String,
  draftTitle: String,
  draftDescription: String,
  draftPlacement: VendorShopBannerPlacement,
  draftCtaText: String,
  draftCtaDestination: String,
  draftCouponCode: String = "",
  draftDiscountPercent: String = "",
  draftStartDate: String = "",
  draftEndDate: String = "",
  draftImageUrls: List<String>,
  deleteCandidate: VendorPromotionRecord?,
  onRefresh: () -> Unit,
  onOpenCreate: () -> Unit,
  onOpenEdit: (VendorPromotionRecord) -> Unit,
  onDismissAlert: () -> Unit,
  onTitleChange: (String) -> Unit,
  onDescriptionChange: (String) -> Unit,
  onPlacementChange: (VendorShopBannerPlacement) -> Unit,
  onCtaTextChange: (String) -> Unit,
  onCtaDestinationChange: (String) -> Unit,
  onCouponCodeChange: (String) -> Unit = {},
  onDiscountPercentChange: (String) -> Unit = {},
  onStartDateChange: (String) -> Unit = {},
  onEndDateChange: (String) -> Unit = {},
  onPickAddImage: () -> Unit,
  onPickReplaceImage: (Int) -> Unit,
  onRemoveImageAt: (Int) -> Unit,
  onCancelEditor: () -> Unit,
  onSubmitEditor: () -> Unit,
  onRequestDelete: (VendorPromotionRecord) -> Unit,
  onCancelDelete: () -> Unit,
  onConfirmDelete: (VendorPromotionRecord) -> Unit,
  modifier: Modifier = Modifier
) {
  if (editorOpen) {
    VendorPromotionEditorView(
      isEditing = isEditing,
      saving = saving,
      uploadingImage = uploadingImage,
      uploadProgress = uploadProgress,
      errorMessage = errorMessage,
      draftSellerId = draftSellerId,
      title = draftTitle,
      description = draftDescription,
      placement = draftPlacement,
      ctaText = draftCtaText,
      ctaDestination = draftCtaDestination,
      couponCode = draftCouponCode,
      discountPercent = draftDiscountPercent,
      startDate = draftStartDate,
      endDate = draftEndDate,
      imageUrls = draftImageUrls,
      onDismissAlert = onDismissAlert,
      onTitleChange = onTitleChange,
      onDescriptionChange = onDescriptionChange,
      onPlacementChange = onPlacementChange,
      onCtaTextChange = onCtaTextChange,
      onCtaDestinationChange = onCtaDestinationChange,
      onCouponCodeChange = onCouponCodeChange,
      onDiscountPercentChange = onDiscountPercentChange,
      onStartDateChange = onStartDateChange,
      onEndDateChange = onEndDateChange,
      onPickAddImage = onPickAddImage,
      onPickReplaceImage = onPickReplaceImage,
      onRemoveImageAt = onRemoveImageAt,
      onCancel = onCancelEditor,
      onSubmit = onSubmitEditor,
      modifier = modifier
    )
  } else {
    VendorPromotionsListView(
      promotions = promotions,
      loading = loading,
      errorMessage = errorMessage,
      infoMessage = infoMessage,
      onRefresh = onRefresh,
      onOpenCreate = onOpenCreate,
      onOpenEdit = onOpenEdit,
      onRequestDelete = onRequestDelete,
      onDismissAlert = onDismissAlert,
      modifier = modifier
    )
  }

  val target = deleteCandidate
  if (target != null) {
    AlertDialog(
      onDismissRequest = { if (!deleting) onCancelDelete() },
      containerColor = VendorColors.CardWhite,
      shape = VendorShapes.card,
      title = {
        Text(
          text = appText("Permanently Delete Promotion?", "پروموشن مستقل طور پر حذف کریں؟"),
          fontWeight = FontWeight.Bold,
          color = VendorColors.TextPrimary
        )
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs)) {
          Text(
            text = appText(
              "\"${target.title}\" and all of its uploaded banner image(s) (${target.allImageUrls().size}) will be permanently removed from your shop and storage.",
              "\"${target.title}\" اور اس کی اپ لوڈ کردہ بینر تصاویر (${target.allImageUrls().size}) آپ کی دکان اور اسٹوریج سے مستقل طور پر حذف ہو جائیں گی۔"
            ),
            style = MaterialTheme.typography.bodyMedium,
            color = VendorColors.TextPrimary
          )
          Text(
            text = appText(
              "This action cannot be undone.",
              "یہ عمل واپس نہیں لیا جا سکتا۔"
            ),
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold,
            color = VendorColors.DangerRed
          )
        }
      },
      dismissButton = {
        TextButton(
          onClick = onCancelDelete,
          enabled = !deleting,
          modifier = Modifier.testTag("vendor_promo_delete_cancel_button")
        ) {
          Text(appText("Cancel", "منسوخ"))
        }
      },
      confirmButton = {
        Button(
          onClick = { onConfirmDelete(target) },
          enabled = !deleting,
          colors = ButtonDefaults.buttonColors(
            containerColor = VendorColors.DangerRed,
            contentColor = Color.White
          ),
          shape = VendorShapes.button,
          modifier = Modifier
            .defaultMinSize(minHeight = VendorSpacing.touchMin)
            .testTag("vendor_promo_delete_confirm_button")
        ) {
          if (deleting) {
            CircularProgressIndicator(
              modifier = Modifier.size(16.dp),
              color = Color.White,
              strokeWidth = 2.dp
            )
            Spacer(modifier = Modifier.width(VendorSpacing.xs))
          }
          Text(
            text = if (deleting) {
              appText("Deleting...", "حذف ہو رہا ہے...")
            } else {
              appText("Permanently Delete", "مستقل حذف کریں")
            },
            fontWeight = FontWeight.Bold
          )
        }
      },
      modifier = Modifier.testTag("vendor_promo_delete_dialog")
    )
  }
}

@Composable
private fun VendorPromotionsListView(
  promotions: List<VendorPromotionRecord>,
  loading: Boolean,
  errorMessage: String,
  infoMessage: String,
  onRefresh: () -> Unit,
  onOpenCreate: () -> Unit,
  onOpenEdit: (VendorPromotionRecord) -> Unit,
  onRequestDelete: (VendorPromotionRecord) -> Unit,
  onDismissAlert: () -> Unit,
  modifier: Modifier = Modifier
) {
  LazyColumn(
    modifier = modifier
      .fillMaxSize()
      .background(VendorColors.Background)
      .testTag("vendor_promotions_list"),
    contentPadding = PaddingValues(VendorSpacing.md),
    verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)
  ) {
    item {
      AppCard(
        containerColor = VendorColors.PrimaryOrange,
        borderColor = VendorColors.PrimaryOrangeDark,
        modifier = Modifier.testTag("vendor_promotions_header_card")
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
          ) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs),
              modifier = Modifier.weight(1f)
            ) {
              Icon(
                imageVector = Icons.Rounded.Campaign,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(24.dp)
              )
              Text(
                text = appText("Shop Promotions", "دکان کی پروموشنز"),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = Color.White
              )
            }
            TextButton(
              onClick = onRefresh,
              enabled = !loading,
              colors = ButtonDefaults.textButtonColors(contentColor = Color.White),
              modifier = Modifier.testTag("vendor_promotions_refresh_button")
            ) {
              Icon(
                imageVector = Icons.Rounded.Refresh,
                contentDescription = appText("Refresh promotions", "پروموشنز تازہ کریں"),
                modifier = Modifier.size(18.dp)
              )
              Spacer(modifier = Modifier.width(4.dp))
              Text(appText("Refresh", "تازہ کریں"), fontWeight = FontWeight.SemiBold)
            }
          }
          Text(
            text = appText(
              "Display banners exclusively on your JTBazar shop page. Up to 2 images per campaign with automatic sliding after Admin approval.",
              "صرف اپنی جے ٹی بازار دکان کے صفحے پر تشہیری بینرز دکھائیں۔ ایڈمن کی منظوری کے بعد فی مہم 2 تصاویر تک خودکار سلائیڈر کے ساتھ۔"
            ),
            style = MaterialTheme.typography.bodySmall,
            color = VendorColors.PrimaryOrangeSubtitle
          )
        }
      }
    }

    item {
      PrimaryButton(
        text = appText("Create Promotion", "نئی پروموشن بنائیں"),
        icon = Icons.Rounded.Add,
        onClick = onOpenCreate,
        modifier = Modifier
          .fillMaxWidth()
          .testTag("vendor_create_promotion_button")
      )
    }

    if (errorMessage.isNotBlank()) {
      item {
        VendorAlertBanner(
          message = errorMessage,
          isError = true,
          onDismiss = onDismissAlert
        )
      }
    }

    if (infoMessage.isNotBlank()) {
      item {
        VendorAlertBanner(
          message = infoMessage,
          isError = false,
          onDismiss = onDismissAlert
        )
      }
    }

    when {
      loading && promotions.isEmpty() -> {
        items(3) {
          VendorSkeletonCard()
        }
      }

      promotions.isEmpty() -> {
        item {
          EmptyState(
            icon = Icons.Rounded.Campaign,
            title = appText("No shop promotions yet", "ابھی تک کوئی دکان پروموشن نہیں"),
            description = appText(
              "Create your first banner campaign to highlight seasonal offers or featured collections on your shop page.",
              "اپنی دکان کے صفحے پر خاص آفرز یا کلیکشنز نمایاں کرنے کے لیے پہلی بینر پروموشن بنائیں۔"
            ),
            actionLabel = appText("Create Promotion", "نئی پروموشن بنائیں"),
            onAction = onOpenCreate,
            modifier = Modifier.testTag("vendor_promotions_empty")
          )
        }
      }

      else -> {
        items(promotions, key = { it.id }) { promotion ->
          VendorPromotionCard(
            promotion = promotion,
            onEdit = { onOpenEdit(promotion) },
            onDelete = { onRequestDelete(promotion) }
          )
        }
      }
    }
  }
}

@Composable
private fun VendorPromotionCard(
  promotion: VendorPromotionRecord,
  onEdit: () -> Unit,
  onDelete: () -> Unit
) {
  val (statusLabel, statusTone, statusIcon) = when (promotion.status.lowercase()) {
    "approved" -> Triple(
      if (promotion.isActive) appText("Approved", "منظور شدہ") else appText("Inactive", "غیر فعال"),
      if (promotion.isActive) StatusTone.SUCCESS else StatusTone.NEUTRAL,
      if (promotion.isActive) Icons.Rounded.CheckCircle else Icons.Rounded.Info
    )
    "rejected" -> Triple(appText("Rejected", "مسترد"), StatusTone.DANGER, Icons.Rounded.ErrorOutline)
    "draft" -> Triple(appText("Draft", "مسودہ"), StatusTone.NEUTRAL, Icons.Rounded.Description)
    "hidden" -> Triple(appText("Hidden", "چھپا ہوا"), StatusTone.NEUTRAL, Icons.Rounded.Info)
    "archived" -> Triple(appText("Archived", "آرکائیو"), StatusTone.NEUTRAL, Icons.Rounded.Info)
    else -> Triple(appText("Pending Review", "جائزہ زیر التواء"), StatusTone.WARNING, Icons.Rounded.Schedule)
  }
  val images = promotion.allImageUrls()

  AppCard(
    modifier = Modifier.testTag("vendor_promotion_card_${promotion.id}")
  ) {
    Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text(
            text = promotion.title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
          )
          Text(
            text = appText(
              "Placement: ${promotion.displayPosition.localizedLabel()}",
              "جگہ: ${promotion.displayPosition.localizedLabel()}"
            ),
            style = MaterialTheme.typography.bodySmall,
            color = VendorColors.TextSecondary
          )
        }
        Spacer(modifier = Modifier.width(VendorSpacing.xs))
        StatusBadge(
          text = statusLabel,
          tone = statusTone,
          icon = statusIcon,
          modifier = Modifier.testTag("vendor_promo_status_${promotion.id}")
        )
      }

      if (promotion.description.isNotBlank()) {
        Text(
          text = promotion.description,
          style = MaterialTheme.typography.bodySmall,
          color = VendorColors.TextSecondary,
          maxLines = 3,
          overflow = TextOverflow.Ellipsis
        )
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
      ) {
        Text(
          text = appText(
            "Coupon: ${promotion.couponCode.ifBlank { "Not set" }}",
            "کوپن: ${promotion.couponCode.ifBlank { "سیٹ نہیں" }}"
          ),
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.TextSecondary,
          modifier = Modifier.weight(1f)
        )
        Text(
          text = appText(
            "Discount: ${promotion.discountPercent?.let { "${it}%" } ?: "Not set"}",
            "رعایت: ${promotion.discountPercent?.let { "${it}%" } ?: "سیٹ نہیں"}"
          ),
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.TextSecondary,
          modifier = Modifier.weight(1f)
        )
      }
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
      ) {
        Text(
          text = appText(
            "Starts: ${promotion.startDate ?: "Not scheduled"}",
            "شروع: ${promotion.startDate ?: "طے نہیں"}"
          ),
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.TextSecondary,
          modifier = Modifier.weight(1f)
        )
        Text(
          text = appText(
            "Ends: ${promotion.endDate ?: "Not scheduled"}",
            "ختم: ${promotion.endDate ?: "طے نہیں"}"
          ),
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.TextSecondary,
          modifier = Modifier.weight(1f)
        )
      }
      if (promotion.status.equals("rejected", ignoreCase = true) && promotion.rejectionReason.isNotBlank()) {
        Text(
          text = appText(
            "Review note: ${promotion.rejectionReason}",
            "جائزہ نوٹ: ${promotion.rejectionReason}"
          ),
          style = MaterialTheme.typography.labelSmall,
          color = VendorColors.DangerRed
        )
      }

      if (images.isNotEmpty()) {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs)) {
          PromotionBannerItem(
            promotion = promotion.toPreviewDto(),
            onDestinationClick = {}
          )
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text(
              text = if (images.size >= 2) {
                appText("2 banner images • Auto-sliding every 3s", "2 بینر تصاویر • ہر 3 سیکنڈ میں خودکار سلائیڈ")
              } else {
                appText("1 banner image", "1 بینر تصویر")
              },
              style = MaterialTheme.typography.labelSmall,
              color = VendorColors.TextMuted
            )
            StatusBadge(
              text = promotion.displayPosition.localizedLabel(),
              tone = StatusTone.PRIMARY
            )
          }
        }
      }

      HorizontalDivider(color = VendorColors.Divider)

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
      ) {
        SecondaryButton(
          text = appText("Edit", "ترمیم کریں"),
          icon = Icons.Rounded.Edit,
          onClick = onEdit,
          modifier = Modifier
            .weight(1f)
            .testTag("vendor_promo_edit_${promotion.id}")
        )
        OutlinedButton(
          onClick = onDelete,
          colors = ButtonDefaults.outlinedButtonColors(
            contentColor = VendorColors.DangerRed,
            containerColor = VendorColors.DangerRedBg.copy(alpha = 0.45f)
          ),
          border = BorderStroke(1.dp, VendorColors.DangerRed.copy(alpha = 0.45f)),
          shape = VendorShapes.button,
          modifier = Modifier
            .weight(1f)
            .defaultMinSize(minHeight = VendorSpacing.touchMin)
            .testTag("vendor_promo_delete_${promotion.id}")
        ) {
          Icon(
            imageVector = Icons.Rounded.DeleteForever,
            contentDescription = null,
            modifier = Modifier.size(18.dp)
          )
          Spacer(modifier = Modifier.width(6.dp))
          Text(
            text = appText("Permanently Delete", "مستقل حذف کریں"),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
        }
      }
    }
  }
}

@Composable
private fun VendorPromotionEditorView(
  isEditing: Boolean,
  saving: Boolean,
  uploadingImage: Boolean,
  uploadProgress: Float,
  errorMessage: String,
  draftSellerId: String,
  title: String,
  description: String,
  placement: VendorShopBannerPlacement,
  ctaText: String,
  ctaDestination: String,
  couponCode: String = "",
  discountPercent: String = "",
  startDate: String = "",
  endDate: String = "",
  imageUrls: List<String>,
  onDismissAlert: () -> Unit,
  onTitleChange: (String) -> Unit,
  onDescriptionChange: (String) -> Unit,
  onPlacementChange: (VendorShopBannerPlacement) -> Unit,
  onCtaTextChange: (String) -> Unit,
  onCtaDestinationChange: (String) -> Unit,
  onCouponCodeChange: (String) -> Unit = {},
  onDiscountPercentChange: (String) -> Unit = {},
  onStartDateChange: (String) -> Unit = {},
  onEndDateChange: (String) -> Unit = {},
  onPickAddImage: () -> Unit,
  onPickReplaceImage: (Int) -> Unit,
  onRemoveImageAt: (Int) -> Unit,
  onCancel: () -> Unit,
  onSubmit: () -> Unit,
  modifier: Modifier = Modifier
) {
  val previewDto = remember(
    draftSellerId,
    title,
    description,
    placement,
    ctaText,
    ctaDestination,
    couponCode,
    discountPercent,
    startDate,
    endDate,
    imageUrls
  ) {
    SupabasePromotionDto(
      id = "draft_preview",
      title = title.ifBlank { AppLanguageManager.tr("Shop Promotion Preview", "دکان پروموشن کا پیش نظارہ") },
      description = description.ifBlank { null },
      bannerImageUrl = imageUrls.firstOrNull(),
      bannerImageUrls = imageUrls,
      ctaText = ctaText.trim().ifBlank { null },
      ctaDestination = ctaDestination.trim().ifBlank { null },
      couponCode = couponCode.trim().ifBlank { null },
      discountPercent = discountPercent.trim().toDoubleOrNull(),
      startsAt = startDate.trim().ifBlank { null },
      endsAt = endDate.trim().ifBlank { null },
      displayPosition = placement.canonicalKey,
      priority = 0,
      targetPlatform = "website",
      campaignType = "banner",
      showOnLaunch = false,
      status = "approved",
      isActive = true,
      sellerId = draftSellerId.ifBlank { "preview_seller" },
      isPlatformWide = false
    )
  }

  LazyColumn(
    modifier = modifier
      .fillMaxSize()
      .background(VendorColors.Background)
      .testTag("vendor_promotion_editor"),
    contentPadding = PaddingValues(VendorSpacing.md),
    verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)
  ) {
    item {
      SectionHeader(
        title = if (isEditing) {
          appText("Edit Shop Promotion", "دکان پروموشن میں ترمیم")
        } else {
          appText("Create Shop Promotion", "نئی دکان پروموشن بنائیں")
        },
        subtitle = appText(
          "Banners appear only on your public shop page after JTBazar admin review.",
          "بینرز ایڈمن کی منظوری کے بعد صرف آپ کی عوامی دکان کے صفحے پر دکھائی دیں گے۔"
        )
      )
    }

    if (errorMessage.isNotBlank()) {
      item {
        VendorAlertBanner(
          message = errorMessage,
          isError = true,
          onDismiss = onDismissAlert
        )
      }
    }

    item {
      AppCard(
        containerColor = VendorColors.PrimaryOrangeSoft,
        borderColor = VendorColors.PrimaryOrangeBorder
      ) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          verticalAlignment = Alignment.Top,
          horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
        ) {
          Icon(
            imageVector = Icons.Rounded.Info,
            contentDescription = null,
            tint = VendorColors.PrimaryOrangeDark,
            modifier = Modifier.size(20.dp)
          )
          Text(
            text = appText(
              "All created or edited promotions are sent as Pending Review. Your banners never appear on the homepage or other sellers' shops.",
              "تمام نئی یا ترمیم شدہ پروموشنز جائزے (Pending Review) کے لیے بھیجی جاتی ہیں۔ آپ کے بینرز ہوم پیج یا دیگر فروخت کنندگان کی دکانوں پر نہیں دکھائے جاتے۔"
            ),
            style = MaterialTheme.typography.bodySmall,
            color = VendorColors.TextPrimary
          )
        }
      }
    }

    item {
      AppCard {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
          Text(
            text = appText("Campaign details", "مہم کی تفصیلات"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary
          )
          VendorOutlinedTextField(
            value = title,
            onValueChange = onTitleChange,
            label = appText("Promotion title *", "پروموشن کا عنوان *"),
            leadingIcon = Icons.Rounded.Title,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_title_input")
          )
          VendorOutlinedTextField(
            value = description,
            onValueChange = onDescriptionChange,
            label = appText("Description (optional)", "تفصیل (اختیاری)"),
            leadingIcon = Icons.Rounded.Description,
            minLines = 2,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_description_input")
          )
        }
      }
    }

    item {
      AppCard {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
          Text(
            text = appText("Offer details (optional)", " پیش کش کی تفصیلات (اختیاری)"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary
          )
          VendorOutlinedTextField(
            value = couponCode,
            onValueChange = onCouponCodeChange,
            label = appText("Coupon code", "کوپن کوڈ"),
            leadingIcon = Icons.Rounded.SmartButton,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_coupon_input")
          )
          VendorOutlinedTextField(
            value = discountPercent,
            onValueChange = onDiscountPercentChange,
            label = appText("Discount percent", "رعایت فیصد"),
            leadingIcon = Icons.Rounded.Percent,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_discount_input")
          )
          VendorOutlinedTextField(
            value = startDate,
            onValueChange = onStartDateChange,
            label = appText("Start date (YYYY-MM-DD or ISO)", "شروع کی تاریخ (YYYY-MM-DD یا ISO)"),
            leadingIcon = Icons.Rounded.Schedule,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_start_date_input")
          )
          VendorOutlinedTextField(
            value = endDate,
            onValueChange = onEndDateChange,
            label = appText("End date (YYYY-MM-DD or ISO)", "آخری تاریخ (YYYY-MM-DD یا ISO)"),
            leadingIcon = Icons.Rounded.Schedule,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_end_date_input")
          )
        }
      }
    }

    item {
      AppCard {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
          Text(
            text = appText("Shop placement *", "دکان میں بینر کی جگہ *"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary
          )
          Text(
            text = appText(
              "Choose where this banner should appear on your shop page:",
              "منتخب کریں کہ یہ بینر آپ کی دکان کے صفحے پر کہاں نظر آئے:"
            ),
            style = MaterialTheme.typography.bodySmall,
            color = VendorColors.TextSecondary
          )
          VendorShopBannerPlacement.entries.forEach { option ->
            val selected = placement == option
            Surface(
              shape = VendorShapes.input,
              color = if (selected) VendorColors.PrimaryOrangeSoft else VendorColors.Background,
              border = BorderStroke(
                width = if (selected) 1.5.dp else 1.dp,
                color = if (selected) VendorColors.PrimaryOrange else VendorColors.BorderSubtle
              ),
              modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = VendorSpacing.touchMin)
                .clip(VendorShapes.input)
                .clickable(enabled = !saving) { onPlacementChange(option) }
                .testTag("vendor_promo_placement_${option.canonicalKey}")
            ) {
              Row(
                modifier = Modifier
                  .fillMaxWidth()
                  .padding(horizontal = VendorSpacing.sm, vertical = VendorSpacing.xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
              ) {
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = option.localizedLabel(),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                    color = if (selected) VendorColors.PrimaryOrangeDark else VendorColors.TextPrimary
                  )
                  Text(
                    text = when (option) {
                      VendorShopBannerPlacement.SHOP_TOP -> appText(
                        "Shown at the very top of your shop page",
                        "آپ کی دکان کے صفحے کے بالکل اوپر دکھایا جائے گا"
                      )
                      VendorShopBannerPlacement.BEFORE_PRODUCTS -> appText(
                        "Shown directly above your shop product list",
                        "آپ کی دکان کی مصنوعات کی فہرست سے بالکل اوپر"
                      )
                      VendorShopBannerPlacement.AFTER_PRODUCTS -> appText(
                        "Shown below your shop product list",
                        "آپ کی دکان کی مصنوعات کی فہرست کے نیچے"
                      )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = VendorColors.TextSecondary
                  )
                }
                if (selected) {
                  Icon(
                    imageVector = Icons.Rounded.CheckCircle,
                    contentDescription = appText("Selected", "منتخب شدہ"),
                    tint = VendorColors.PrimaryOrange,
                    modifier = Modifier.size(20.dp)
                  )
                }
              }
            }
          }
        }
      }
    }

    item {
      AppCard {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
          ) {
            Text(
              text = appText("Banner images (1–2) *", "بینر تصاویر (1 تا 2) *"),
              style = MaterialTheme.typography.titleMedium,
              fontWeight = FontWeight.Bold,
              color = VendorColors.TextPrimary
            )
            StatusBadge(
              text = "${imageUrls.size}/${VendorService.MAX_PROMOTION_IMAGES}",
              tone = if (imageUrls.isNotEmpty()) StatusTone.SUCCESS else StatusTone.WARNING
            )
          }
          Text(
            text = appText(
              "Upload 1 or 2 wide banner images (JPG, PNG, WebP, or AVIF • max 5 MB each). When 2 images are uploaded, the banner automatically slides every 3 seconds.",
              "1 یا 2 بینر تصاویر اپ لوڈ کریں (JPG، PNG، WebP یا AVIF • فی تصویر زیادہ سے زیادہ 5 MB)۔ 2 تصاویر ہونے پر بینر ہر 3 سیکنڈ میں خودکار سلائیڈ ہوگا۔"
            ),
            style = MaterialTheme.typography.bodySmall,
            color = VendorColors.TextSecondary
          )

          if (uploadingImage) {
            Column(
              verticalArrangement = Arrangement.spacedBy(4.dp),
              modifier = Modifier
                .fillMaxWidth()
                .testTag("vendor_promo_upload_progress")
            ) {
              LinearProgressIndicator(
                progress = { uploadProgress.coerceIn(0f, 1f) },
                color = VendorColors.PrimaryOrange,
                trackColor = VendorColors.PrimaryOrangeSoft,
                modifier = Modifier
                  .fillMaxWidth()
                  .height(8.dp)
                  .clip(VendorShapes.pill)
              )
              Text(
                text = appText(
                  "Uploading banner image... ${(uploadProgress * 100).toInt()}%",
                  "بینر تصویر اپ لوڈ ہو رہی ہے... ${(uploadProgress * 100).toInt()}%"
                ),
                style = MaterialTheme.typography.labelSmall,
                color = VendorColors.PrimaryOrangeDark
              )
            }
          }

          imageUrls.forEachIndexed { index, imageUrl ->
            Surface(
              shape = VendorShapes.input,
              color = VendorColors.Background,
              border = BorderStroke(1.dp, VendorColors.BorderSubtle),
              modifier = Modifier
                .fillMaxWidth()
                .testTag("vendor_promo_uploaded_slot_$index")
            ) {
              Column(
                modifier = Modifier.padding(VendorSpacing.xs),
                verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
              ) {
                Row(
                  modifier = Modifier.fillMaxWidth(),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(VendorSpacing.sm)
                ) {
                  AsyncImage(
                    model = imageUrl,
                    contentDescription = appText("Banner image ${index + 1}", "بینر تصویر ${index + 1}"),
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                      .width(96.dp)
                      .height(56.dp)
                      .clip(RoundedCornerShape(8.dp))
                  )
                  Column(modifier = Modifier.weight(1f)) {
                    Text(
                      text = appText("Banner image ${index + 1}", "بینر تصویر ${index + 1}"),
                      style = MaterialTheme.typography.titleSmall,
                      fontWeight = FontWeight.SemiBold,
                      color = VendorColors.TextPrimary
                    )
                    Text(
                      text = appText("Uploaded to shop-images", "اسٹوریج میں محفوظ شدہ"),
                      style = MaterialTheme.typography.bodySmall,
                      color = VendorColors.SuccessGreen
                    )
                  }
                }
                Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.spacedBy(VendorSpacing.xs)
                ) {
                  SecondaryButton(
                    text = appText("Replace", "تبدیل کریں"),
                    icon = Icons.Rounded.SwapHoriz,
                    enabled = !saving && !uploadingImage,
                    onClick = { onPickReplaceImage(index) },
                    modifier = Modifier
                      .weight(1f)
                      .testTag("vendor_promo_replace_image_$index")
                  )
                  OutlinedButton(
                    onClick = { onRemoveImageAt(index) },
                    enabled = !saving && !uploadingImage,
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = VendorColors.DangerRed),
                    border = BorderStroke(1.dp, VendorColors.DangerRed.copy(alpha = 0.4f)),
                    shape = VendorShapes.button,
                    modifier = Modifier
                      .weight(1f)
                      .defaultMinSize(minHeight = VendorSpacing.touchMin)
                      .testTag("vendor_promo_remove_image_$index")
                  ) {
                    Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(appText("Remove", "ہٹائیں"), fontWeight = FontWeight.SemiBold)
                  }
                }
              }
            }
          }

          if (imageUrls.size < VendorService.MAX_PROMOTION_IMAGES) {
            SecondaryButton(
              text = if (imageUrls.isEmpty()) {
                appText("Upload Banner Image (0/2)", "بینر تصویر اپ لوڈ کریں (0/2)")
              } else {
                appText("Add 2nd Slider Image (1/2)", "دوسری سلائیڈر تصویر شامل کریں (1/2)")
              },
              icon = Icons.Rounded.CloudUpload,
              enabled = !saving && !uploadingImage,
              onClick = onPickAddImage,
              modifier = Modifier
                .fillMaxWidth()
                .testTag("vendor_promo_add_image_button")
            )
          }
        }
      }
    }

    item {
      AppCard {
        Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.sm)) {
          Text(
            text = appText("Optional call-to-action", "اختیاری بٹن / لنک"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary
          )
          VendorOutlinedTextField(
            value = ctaText,
            onValueChange = onCtaTextChange,
            label = appText("Button label (optional)", "بٹن کا نام (اختیاری)"),
            leadingIcon = Icons.Rounded.SmartButton,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_cta_text_input")
          )
          VendorOutlinedTextField(
            value = ctaDestination,
            onValueChange = onCtaDestinationChange,
            label = appText("Destination route or URL (optional)", "منزل کا راستہ یا لنک (اختیاری)"),
            leadingIcon = Icons.Rounded.Link,
            enabled = !saving,
            modifier = Modifier.testTag("vendor_promo_cta_destination_input")
          )
        }
      }
    }

    if (imageUrls.isNotEmpty()) {
      item {
        Column(
          verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs),
          modifier = Modifier
            .fillMaxWidth()
            .testTag("vendor_promo_live_preview")
        ) {
          Text(
            text = appText("Live shop banner preview", "لائیو دکان بینر پیش نظارہ"),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = VendorColors.TextPrimary
          )
          PromotionBannerItem(
            promotion = previewDto,
            onDestinationClick = {}
          )
        }
      }
    }

    item {
      Column(verticalArrangement = Arrangement.spacedBy(VendorSpacing.xs)) {
        PrimaryButton(
          text = if (isEditing) {
            appText("Save & Submit for Review", "محفوظ کریں اور جائزے کے لیے بھیجیں")
          } else {
            appText("Submit for Review", "جائزے کے لیے جمع کرائیں")
          },
          icon = Icons.Rounded.PhotoLibrary,
          enabled = !saving && !uploadingImage && title.trim().length >= 3 && imageUrls.isNotEmpty(),
          loading = saving,
          onClick = onSubmit,
          modifier = Modifier
            .fillMaxWidth()
            .testTag("vendor_promo_submit_button")
        )
        SecondaryButton(
          text = appText("Cancel", "منسوخ کریں"),
          enabled = !saving && !uploadingImage,
          onClick = onCancel,
          modifier = Modifier
            .fillMaxWidth()
            .testTag("vendor_promo_cancel_edit_button")
        )
      }
    }
  }
}
