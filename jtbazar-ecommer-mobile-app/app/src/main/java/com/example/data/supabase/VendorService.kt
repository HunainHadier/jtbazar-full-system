package com.example.data.supabase

import com.example.data.repository.VendorShopBannerPlacement
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID

enum class VendorBusinessType(
  val key: String,
  val englishLabel: String,
  val urduLabel: String
) {
  INDIVIDUAL_SELLER("individual_seller", "Individual seller", "انفرادی فروخت کنندہ"),
  RETAIL_STORE("retail_store", "Retail store", "ریٹیل اسٹور"),
  RESTAURANT("restaurant", "Restaurant / Food", "ریسٹورنٹ / کھانے پینے کا کاروبار"),
  GROCERY_STORE("grocery_store", "Grocery store", "کریانہ اسٹور"),
  BAKERY("bakery", "Bakery", "بیکری"),
  CAFE("cafe", "Cafe", "کیفے");

  fun localizedLabel(): String = com.example.localization.AppLanguageManager.tr(englishLabel, urduLabel)

  companion object {
    val validKeys: Set<String> = entries.map { it.key }.toSet()

    fun isValid(raw: String?): Boolean =
      raw?.trim()?.lowercase(Locale.ROOT) in validKeys

    fun fromKey(raw: String?): VendorBusinessType? =
      entries.firstOrNull { it.key == raw?.trim()?.lowercase(Locale.ROOT) }

    fun localizedLabelFor(raw: String?): String =
      fromKey(raw)?.localizedLabel().orEmpty()
  }
}

data class VendorPublishOutcome(
  val productId: String,
  val moderationStatus: String,
  val publicationStatus: String,
  val publishedImmediately: Boolean,
  val message: String,
  val finalizationError: String? = null
)

data class VendorPromotionRecord(
  val id: String,
  val sellerId: String,
  val title: String,
  val description: String = "",
  val bannerImageUrl: String = "",
  val bannerImageUrls: List<String> = emptyList(),
  val ctaText: String = "",
  val ctaDestination: String = "",
  val couponCode: String = "",
  val discountPercent: Double? = null,
  val startDate: String? = null,
  val endDate: String? = null,
  val rejectionReason: String = "",
  val displayPosition: VendorShopBannerPlacement = VendorShopBannerPlacement.SHOP_TOP,
  val status: String = "pending_review",
  val isActive: Boolean = true,
  val isPlatformWide: Boolean = false,
  val targetPlatform: String = "website",
  val campaignType: String = "banner",
  val showOnLaunch: Boolean = false,
  val createdAt: String? = null,
  val updatedAt: String? = null
) {
  fun allImageUrls(): List<String> =
    (bannerImageUrls + listOf(bannerImageUrl))
      .map { it.trim() }
      .filter { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }
      .distinct()
      .take(2)

  fun toPreviewDto(): SupabasePromotionDto {
    val urls = allImageUrls()
    return SupabasePromotionDto(
      id = id.ifBlank { "preview" },
      title = title.ifBlank { "Shop Promotion Preview" },
      description = description.ifBlank { null },
      bannerImageUrl = urls.firstOrNull(),
      bannerImageUrls = urls,
      ctaText = ctaText.trim().ifBlank { null },
      ctaDestination = ctaDestination.trim().ifBlank { null },
      couponCode = couponCode.trim().ifBlank { null },
      discountPercent = discountPercent,
      startsAt = startDate,
      endsAt = endDate,
      displayPosition = displayPosition.canonicalKey,
      priority = 0,
      targetPlatform = "website",
      campaignType = "banner",
      showOnLaunch = false,
      status = "approved",
      isActive = true,
      updatedAt = updatedAt,
      sellerId = sellerId.ifBlank { "preview_seller" },
      isPlatformWide = false
    )
  }
}

data class VendorApplication(
  val id: String,
  val status: String,
  val shopName: String,
  val rejectionReason: String? = null,
  val vendorLocked: Boolean = false,
  val lockReason: String? = null,
  val slug: String = "",
  val description: String = "",
  val phone: String = "",
  val currentAddress: String = "",
  val completeAddress: String = "",
  val contactEmail: String = "",
  val vendorType: String = "individual_seller",
  val businessType: String = "individual_seller",
  val allowProductPublishingWithoutReview: Boolean = false,
  val ownerFullName: String = "",
  val cnicNumber: String = "",
  val shopLocationText: String = "",
  val shopLat: Double? = null,
  val shopLng: Double? = null,
  val shopImageUrl: String = "",
  val showShopOnMap: Boolean = false,
  val shopIsOpen: Boolean = true,
  val minimumOrderValue: Int = 0,
  val createdAt: String = "",
  val documentPath: String = "",
  val cnicFrontPath: String = "",
  val cnicBackPath: String = ""
)

object VendorService {
  private fun fail(result: Result<String>): String = result.getOrElse { throw it }
  private fun text(o: JSONObject, key: String, fallback: String = "") = o.optString(key, fallback).takeUnless { it == "null" } ?: fallback

  internal fun parseVendorApplication(o: JSONObject): VendorApplication {
    val rawBusinessType = text(o, "business_type", "individual_seller").trim().lowercase(Locale.ROOT)
    val safeBusinessType = if (VendorBusinessType.isValid(rawBusinessType)) rawBusinessType else "individual_seller"
    return VendorApplication(
      id = text(o, "id"),
      status = text(o, "status"),
      shopName = text(o, "shop_name"),
      rejectionReason = text(o, "rejection_reason").ifBlank { null },
      vendorLocked = o.optBoolean("vendor_locked", false),
      lockReason = text(o, "vendor_lock_reason").ifBlank { null },
      slug = text(o, "slug"),
      description = text(o, "description"),
      phone = text(o, "phone"),
      currentAddress = text(o, "current_address"),
      completeAddress = text(o, "complete_address"),
      contactEmail = text(o, "contact_email"),
      vendorType = text(o, "vendor_type", "individual_seller"),
      businessType = safeBusinessType,
      allowProductPublishingWithoutReview = o.optBoolean("allow_product_publishing_without_review", false),
      ownerFullName = text(o, "owner_full_name"),
      cnicNumber = text(o, "cnic_number"),
      shopLocationText = text(o, "shop_location_text"),
      shopLat = if (o.isNull("shop_lat")) null else o.optDouble("shop_lat"),
      shopLng = if (o.isNull("shop_lng")) null else o.optDouble("shop_lng"),
      shopImageUrl = text(o, "shop_image_url"),
      showShopOnMap = o.optBoolean("show_shop_on_map", false),
      shopIsOpen = o.optBoolean("shop_is_open", true),
      minimumOrderValue = o.optInt("minimum_order_value", 0),
      createdAt = text(o, "created_at"),
      documentPath = text(o, "document_path"),
      cnicFrontPath = text(o, "cnic_front_path"),
      cnicBackPath = text(o, "cnic_back_path")
    )
  }

  suspend fun getOwnApplication(): VendorApplication? {
    val user = SupabaseClient.currentUser.value ?: return null
    val raw = fail(
      SupabaseClient.get(
        "seller_profiles?user_id=eq.${user.id}&select=id,status,shop_name,slug,description,phone,current_address,complete_address,contact_email,vendor_type,business_type,allow_product_publishing_without_review,owner_full_name,cnic_number,shop_location_text,shop_lat,shop_lng,shop_image_url,show_shop_on_map,shop_is_open,minimum_order_value,rejection_reason,vendor_locked,vendor_lock_reason,created_at,document_path,cnic_front_path,cnic_back_path&limit=1"
      )
    )
    val rows = JSONArray(raw)
    if (rows.length() == 0) return null
    return parseVendorApplication(rows.getJSONObject(0))
  }

  suspend fun isVendor(): Boolean {
    if (SupabaseClient.currentUser.value == null) return false
    // user_roles intentionally denies direct client SELECT; use the narrowly scoped
    // security-definer RPC which checks only the currently authenticated user's role.
    val raw = fail(SupabaseClient.rpc("current_user_is_vendor", "{}"))
    return raw.trim().equals("true", ignoreCase = true)
  }

  suspend fun uploadPrivateDocument(path: String, bytes: ByteArray, mime: String): String {
    val result = SupabaseClient.uploadPrivateFile("vendor-documents", path, bytes, mime)
    return result.getOrThrow()
  }

  /** Short-lived signed URL for private vendor verification documents. */
  suspend fun getVendorDocumentSignedUrl(path: String): Result<String> =
    SupabaseClient.createSignedUrl("vendor-documents", path, 300)

  suspend fun removePrivateDocument(path: String): Result<Unit> =
    SupabaseClient.deletePrivateFile("vendor-documents", path)

  /** Short-lived signed URL for customer case evidence supplied to the vendor. */
  suspend fun getCaseEvidenceUrl(path: String): Result<String> =
    SupabaseClient.createSignedUrl("complaint-evidence", path, 600)

  suspend fun submitApplication(data: JSONObject): VendorApplication {
    val raw = fail(SupabaseClient.post("seller_profiles", data.toString(), preferHeader = "return=representation"))
    val rows = JSONArray(raw)
    if (rows.length() == 0) throw IOException("Application was not returned after submission.")
    val fallback = parseVendorApplication(rows.getJSONObject(0))
    return runCatching { getOwnApplication() }.getOrNull() ?: fallback
  }

  suspend fun listProducts(): JSONArray = JSONArray(fail(SupabaseClient.rpc("vendor_list_products")))

  suspend fun getOwnProductById(productId: String): JSONObject? {
    val products = listProducts()
    return (0 until products.length())
      .mapNotNull { products.optJSONObject(it) }
      .firstOrNull { text(it, "id") == productId }
  }

  suspend fun listProductImageUrls(productId: String): List<String> {
    val raw = fail(SupabaseClient.get("product_images?product_id=eq.$productId&select=image_url,storage_path&order=sort_order.asc&limit=8"))
    val rows = JSONArray(raw)
    return (0 until rows.length()).mapNotNull { index ->
      val row = rows.optJSONObject(index) ?: return@mapNotNull null
      val direct = text(row, "image_url")
      if (direct.isNotBlank()) direct else {
        val path = text(row, "storage_path")
        if (path.isBlank()) null else {
          val encoded = path.split("/").joinToString("/") { java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
          "${SupabaseConfig.storageUrl}/object/public/product-images/$encoded"
        }
      }
    }
  }
  suspend fun listOrders(page: Int = 0, search: String = "", status: String = "all"): JSONArray {
    val normalizedStatus = VendorOrderStatus.parse(status)?.key
    val raw = JSONArray(fail(SupabaseClient.rpc("vendor_order_items_page", JSONObject()
      .put("p_limit", 12).put("p_offset", page.coerceAtLeast(0) * 12)
      .put("p_search", search.trim().takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
      .put("p_status", normalizedStatus ?: JSONObject.NULL).toString())))
    return enrichOrderItemsRows(raw)
  }

  /**
   * Fetches all vendor order items with unfiltered RPC pages and reconciles them against
   * `orders`, `vendor_order_pickups`, and `order_items` so dashboard badges, tab counts,
   * order cards, and order details reflect live Supabase status updates without stale Pending locks.
   */
  suspend fun listAllOrderItemsReconciled(maxItems: Int = 1000): JSONArray {
    val pageSize = 200
    val collected = mutableListOf<JSONObject>()
    val seenItemKeys = HashSet<String>()
    var offset = 0

    while (offset < maxItems) {
      val batch = JSONArray(
        fail(
          SupabaseClient.rpc(
            "vendor_order_items_page",
            JSONObject()
              .put("p_limit", pageSize)
              .put("p_offset", offset)
              .put("p_search", JSONObject.NULL)
              .put("p_status", JSONObject.NULL)
              .toString()
          )
        )
      )
      if (batch.length() == 0) break

      var addedInBatch = 0
      for (i in 0 until batch.length()) {
        val row = batch.optJSONObject(i) ?: continue
        val itemId = text(row, "id").ifBlank { text(row, "order_item_id") }
        val orderId = text(row, "order_id")
        val dedupeKey = if (itemId.isNotBlank()) itemId else "$orderId:${text(row, "product_name_snapshot")}:$offset:$i"
        if (seenItemKeys.add(dedupeKey)) {
          collected.add(row)
          addedInBatch++
        }
      }

      val reportedTotal = batch.optJSONObject(0)?.optInt("total_orders", -1) ?: -1
      val distinctOrderIds = collected.mapNotNull { text(it, "order_id").takeIf(String::isNotBlank) }.toSet().size
      if (batch.length() < pageSize || addedInBatch == 0 || (reportedTotal in 0..distinctOrderIds)) {
        break
      }
      offset += batch.length()
    }

    val combined = JSONArray()
    collected.forEach { combined.put(it) }
    return enrichOrderItemsRows(combined)
  }

  /**
   * Best-effort enrichment of order item rows with latest `orders.order_status`,
   * `orders.confirmation_status`, `vendor_order_pickups.status`, and `order_items`
   * columns. If any table query is restricted by RLS, existing RPC fields are preserved.
   */
  suspend fun enrichOrderItemsRows(rows: JSONArray): JSONArray {
    if (rows.length() == 0) return rows

    val orderIds = (0 until rows.length())
      .mapNotNull { rows.optJSONObject(it)?.let { row -> text(row, "order_id").takeIf(String::isNotBlank) } }
      .distinct()
    if (orderIds.isEmpty()) return rows

    val ordersById = HashMap<String, JSONObject>()
    val pickupsByOrderId = HashMap<String, JSONObject>()
    val itemsById = HashMap<String, JSONObject>()

    coroutineScope {
      orderIds.chunked(50).forEach { chunk ->
        val inFilter = chunk.joinToString(",")
        val ordersJob = async {
          runCatching {
            val raw = SupabaseClient.get(
              "orders?id=in.($inFilter)&select=id,order_status,confirmation_status,updated_at,delivered_at"
            ).getOrNull().orEmpty()
            if (raw.trim().startsWith("[")) JSONArray(raw) else JSONArray()
          }.getOrDefault(JSONArray())
        }
        val pickupsJob = async {
          runCatching {
            val raw = SupabaseClient.get(
              "vendor_order_pickups?order_id=in.($inFilter)&select=order_id,status,ready_at,picked_up_at,vendor_note,updated_at"
            ).getOrNull().orEmpty()
            if (raw.trim().startsWith("[")) JSONArray(raw) else JSONArray()
          }.getOrDefault(JSONArray())
        }
        val itemsJob = async {
          runCatching {
            val raw = SupabaseClient.get(
              "order_items?order_id=in.($inFilter)&select=id,order_id,vendor_fulfillment_status,vendor_note,vendor_updated_at,tracking_number,tracking_url"
            ).getOrNull().orEmpty()
            if (raw.trim().startsWith("[")) JSONArray(raw) else JSONArray()
          }.getOrDefault(JSONArray())
        }

        val ordersArr = ordersJob.await()
        for (i in 0 until ordersArr.length()) {
          val o = ordersArr.optJSONObject(i) ?: continue
          val id = text(o, "id")
          if (id.isNotBlank()) ordersById[id] = o
        }

        val pickupsArr = pickupsJob.await()
        for (i in 0 until pickupsArr.length()) {
          val p = pickupsArr.optJSONObject(i) ?: continue
          val oid = text(p, "order_id")
          if (oid.isNotBlank()) pickupsByOrderId[oid] = p
        }

        val itemsArr = itemsJob.await()
        for (i in 0 until itemsArr.length()) {
          val itm = itemsArr.optJSONObject(i) ?: continue
          val id = text(itm, "id")
          if (id.isNotBlank()) itemsById[id] = itm
        }
      }
    }

    val enriched = JSONArray()
    for (i in 0 until rows.length()) {
      val src = rows.optJSONObject(i) ?: continue
      val copy = JSONObject(src.toString())
      val orderId = text(copy, "order_id")
      val itemId = text(copy, "id").ifBlank { text(copy, "order_item_id") }

      ordersById[orderId]?.let { liveOrder ->
        text(liveOrder, "order_status").takeIf(String::isNotBlank)?.let { copy.put("order_status", it) }
        text(liveOrder, "confirmation_status").takeIf(String::isNotBlank)?.let { copy.put("confirmation_status", it) }
        text(liveOrder, "updated_at").takeIf(String::isNotBlank)?.let { copy.put("order_updated_at", it) }
        text(liveOrder, "delivered_at").takeIf(String::isNotBlank)?.let { copy.put("delivered_at", it) }
      }

      pickupsByOrderId[orderId]?.let { livePickup ->
        text(livePickup, "status").takeIf(String::isNotBlank)?.let { copy.put("pickup_status", it) }
        text(livePickup, "ready_at").takeIf(String::isNotBlank)?.let { copy.put("pickup_ready_at", it) }
        text(livePickup, "picked_up_at").takeIf(String::isNotBlank)?.let { copy.put("picked_up_at", it) }
        text(livePickup, "vendor_note").takeIf(String::isNotBlank)?.let { copy.put("pickup_vendor_note", it) }
        text(livePickup, "updated_at").takeIf(String::isNotBlank)?.let { copy.put("pickup_updated_at", it) }
      }

      itemsById[itemId]?.let { liveItem ->
        text(liveItem, "vendor_fulfillment_status").takeIf(String::isNotBlank)?.let {
          copy.put("vendor_fulfillment_status", it)
        }
        text(liveItem, "vendor_note").takeIf(String::isNotBlank)?.let { copy.put("vendor_note", it) }
        text(liveItem, "vendor_updated_at").takeIf(String::isNotBlank)?.let { copy.put("vendor_updated_at", it) }
        text(liveItem, "tracking_number").takeIf(String::isNotBlank)?.let { copy.put("tracking_number", it) }
        text(liveItem, "tracking_url").takeIf(String::isNotBlank)?.let { copy.put("tracking_url", it) }
      }

      enriched.put(copy)
    }
    return enriched
  }

  suspend fun markOrderReady(orderId: String, note: String = "") {
    val raw = try {
      fail(SupabaseClient.rpc("vendor_mark_order_ready", JSONObject().put("p_order_id", orderId).put("p_vendor_note", note.ifBlank { JSONObject.NULL }).toString()))
    } catch (e: Exception) {
      val details = generateSequence(e as Throwable?) { it.cause }.mapNotNull { it.message }.joinToString(" ").lowercase()
      if (details.contains("only customer-confirmed orders")) {
        throw IOException(
          com.example.localization.AppLanguageManager.tr(
            "The customer has not confirmed this order yet. It can be marked Ready for Pickup only after customer confirmation.",
            "صارف نے ابھی اس آرڈر کی تصدیق نہیں کی۔ صارف کی تصدیق کے بعد ہی آئٹم پک اپ کے لیے تیار ہو سکتا ہے۔"
          )
        )
      }
      throw e
    }
    if (raw == "null" || raw == "false" || raw.isBlank()) {
      throw IOException(
        com.example.localization.AppLanguageManager.tr(
          "Order could not be marked ready.",
          "آرڈر کو تیار کے طور پر نشان زد نہیں کیا جا سکا۔"
        )
      )
    }
  }
  suspend fun setProductVisibility(productId: String, hidden: Boolean) {
    fail(SupabaseClient.rpc("vendor_set_product_visibility", JSONObject().put("p_product_id", productId).put("p_hidden", hidden).toString()))
  }
  suspend fun setInventory(productId: String, quantity: Int, note: String = "Updated from Android app") {
    fail(SupabaseClient.rpc("vendor_set_product_inventory", JSONObject().put("p_product_id", productId).put("p_variant_id", JSONObject.NULL).put("p_new_quantity", quantity).put("p_note", note).toString()))
  }

  suspend fun uploadShopImage(bytes: ByteArray, mime: String): String {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    require(bytes.size <= 5 * 1024 * 1024) { "Shop images must be 5 MB or smaller." }
    require(mime in listOf("image/jpeg", "image/png", "image/webp", "image/avif")) { "Choose JPG, PNG, WebP or AVIF." }
    val ext = when (mime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; else -> "avif" }
    val path = "${user.id}/${System.currentTimeMillis()}-${UUID.randomUUID()}.$ext"
    return SupabaseClient.uploadPublicFile("shop-images", path, bytes, mime).getOrThrow()
  }

  suspend fun uploadProductImage(productId: String, bytes: ByteArray, mime: String, altText: String = ""): String {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    require(productId.isNotBlank()) { "Product ID is missing; image cannot be attached." }
    require(bytes.isNotEmpty()) { "The selected image is empty. Choose the image again." }
    require(bytes.size <= 10 * 1024 * 1024) { "Product images must be 10 MB or smaller." }
    val normalizedMime = when (mime.lowercase().substringBefore(';').trim()) {
      "image/jpg", "image/pjpeg" -> "image/jpeg"
      "image/jpeg", "image/png", "image/webp", "image/avif" -> mime.lowercase().substringBefore(';').trim()
      else -> throw IOException("Unsupported image type ($mime). Choose JPG, PNG, WebP or AVIF.")
    }
    val ext = when (normalizedMime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; else -> "avif" }
    val path = "${user.id}/$productId/${System.currentTimeMillis()}-${UUID.randomUUID()}.$ext"
    val url = try {
      SupabaseClient.uploadPublicFile("product-images", path, bytes, normalizedMime, upsert = false).getOrThrow()
    } catch (e: Exception) {
      throw IOException("Image upload to Supabase Storage failed (${e.message ?: "unknown storage error"}). Product was created, but its image was not uploaded.", e)
    }
    val countRows = try {
      JSONArray(fail(SupabaseClient.get("product_images?product_id=eq.$productId&select=sort_order&order=sort_order.desc&limit=1")))
    } catch (e: Exception) {
      throw IOException("Image file uploaded, but JTBazar could not read the product image list: ${e.message}", e)
    }
    val sort = if (countRows.length() > 0) countRows.getJSONObject(0).optInt("sort_order", -1) + 1 else 0
    val body = JSONObject().put("product_id", productId).put("storage_path", path)
      .put("alt_text", altText.take(200)).put("sort_order", sort).put("is_primary", sort == 0)
    try {
      fail(SupabaseClient.post("product_images", body.toString(), preferHeader = "return=representation"))
    } catch (e: Exception) {
      throw IOException("Image uploaded to Storage, but Supabase could not attach it to the product (product_images): ${e.message}", e)
    }
    return url
  }

  suspend fun updateOwnShop(data: JSONObject) {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    val result = fail(SupabaseClient.patch("seller_profiles?user_id=eq.${user.id}", data.toString()))
    if (result.isBlank() || result == "[]") throw IOException("Shop details were not updated.")
  }

  suspend fun resubmitApplication(): VendorApplication {
    val raw = fail(SupabaseClient.rpc("seller_resubmit_application", "{}", requireAuth = true))
    val row = if (raw.trim().startsWith("[")) JSONArray(raw).optJSONObject(0) else JSONObject(raw)
    row ?: throw IOException("Application could not be resubmitted.")
    val fallback = parseVendorApplication(row)
    return runCatching { getOwnApplication() }.getOrNull() ?: fallback
  }

  suspend fun saveVariants(productId: String, variants: JSONArray) {
    require(variants.length() <= 100) { "A product can have no more than 100 variants." }
    fail(SupabaseClient.rpc("vendor_save_product_variants", JSONObject().put("p_product_id", productId).put("p_variants", variants).toString()))
  }

  suspend fun listVariants(productId: String): JSONArray =
    JSONArray(fail(SupabaseClient.get("product_variants?product_id=eq.$productId&select=id,product_id,option_label,option_value,sku,price_override,image_url,attributes,is_active,sort_order&order=sort_order.asc&limit=100")))

  suspend fun uploadVariantImage(productId: String, bytes: ByteArray, mime: String): String {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    require(productId.isNotBlank()) { "Product ID is missing; variant image cannot be attached." }
    require(bytes.isNotEmpty()) { "The selected variant image is empty. Choose the image again." }
    require(bytes.size <= 10 * 1024 * 1024) { "Variant images must be 10 MB or smaller." }
    val normalizedMime = when (mime.lowercase().substringBefore(';').trim()) {
      "image/jpg", "image/pjpeg" -> "image/jpeg"
      "image/jpeg", "image/png", "image/webp", "image/avif" -> mime.lowercase().substringBefore(';').trim()
      else -> throw IOException("Unsupported image type ($mime). Choose JPG, PNG, WebP or AVIF.")
    }
    val ext = when (normalizedMime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; else -> "avif" }
    val path = "${user.id}/$productId/variants/${System.currentTimeMillis()}-${UUID.randomUUID()}.$ext"
    return try {
      SupabaseClient.uploadPublicFile("product-images", path, bytes, normalizedMime, upsert = false).getOrThrow()
    } catch (e: Exception) {
      throw IOException("Variant image upload failed (${e.message ?: "unknown storage error"}).", e)
    }
  }

  suspend fun setDailyAvailability(productId: String, isDailyItem: Boolean, quantity: Int, minimumQuantity: Int = 1, minimumOrderValue: Int? = null, shopIsOpen: Boolean? = null) {
    require(quantity >= 0 && minimumQuantity >= 1) { "Enter valid daily quantities." }
    require(minimumOrderValue == null || minimumOrderValue >= 0) { "Minimum order value cannot be negative." }
    val params = JSONObject().put("p_product_id", productId).put("p_is_daily_item", isDailyItem)
      .put("p_available_quantity", quantity).put("p_minimum_quantity", minimumQuantity)
      .put("p_minimum_order_value", minimumOrderValue ?: JSONObject.NULL)
      .put("p_shop_is_open", shopIsOpen ?: JSONObject.NULL)
    fail(SupabaseClient.rpc("vendor_set_daily_availability", params.toString()))
  }

  suspend fun requestProductDeletion(productId: String, reason: String) {
    require(reason.trim().length >= 3) { "Please provide a reason of at least 3 characters." }
    fail(SupabaseClient.rpc("vendor_request_product_deletion", JSONObject().put("p_product_id", productId).put("p_reason", reason.trim()).toString()))
  }

  suspend fun listProductDeletionRequests(): JSONArray =
    JSONArray(fail(SupabaseClient.get("product_deletion_requests?select=id,product_id,status,reason,created_at&order=created_at.desc&limit=100")))

  suspend fun listInventoryMovements(): JSONArray =
    JSONArray(fail(SupabaseClient.get("inventory_movements?select=id,product_id,variant_id,quantity_delta,movement_type,note,created_at,products!inner(name),product_variants(option_label,option_value)&order=created_at.desc&limit=100")))

  suspend fun listCases(): JSONArray =
    JSONArray(fail(SupabaseClient.get("marketplace_cases?select=id,order_id,order_item_id,case_type,status,reason,evidence_path,seller_response,admin_decision,created_at,updated_at&order=created_at.desc&limit=100")))

  suspend fun respondToCase(caseId: String, response: String) {
    require(response.trim().length >= 3) { "Write a response of at least 3 characters." }
    val body = JSONObject().put("seller_response", response.trim()).put("status", "seller_responded")
    fail(SupabaseClient.patch("marketplace_cases?id=eq.$caseId", body.toString()))
  }

  suspend fun listSupportTickets(): JSONArray =
    JSONArray(fail(SupabaseClient.get("support_tickets?select=id,subject,message,status,admin_response,created_at,updated_at&order=created_at.desc&limit=100")))

  suspend fun listSupportMessages(ticketId: String): JSONArray =
    JSONArray(fail(SupabaseClient.get("support_ticket_messages?ticket_id=eq.$ticketId&select=*&order=created_at.asc&limit=500")))

  suspend fun sendSupportMessage(ticketId: String, message: String) {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    require(message.trim().isNotEmpty() && message.trim().length <= 4000) { "Enter a message up to 4,000 characters." }
    val body = JSONObject().put("ticket_id", ticketId).put("sender_id", user.id)
      .put("sender_role", "seller").put("message", message.trim())
    fail(SupabaseClient.post("support_ticket_messages", body.toString(), preferHeader = "return=representation"))
  }

  suspend fun createSupportTicket(subject: String, message: String) {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    val profile = getOwnApplication() ?: throw IOException("Seller profile was not found.")
    require(subject.trim().length >= 3 && message.trim().length >= 5) { "Enter a subject and a detailed message." }
    val body = JSONObject().put("seller_id", profile.id).put("created_by", user.id)
      .put("subject", subject.trim()).put("message", message.trim())
    fail(SupabaseClient.post("support_tickets", body.toString(), preferHeader = "return=representation"))
  }

  suspend fun listInventory(): JSONArray =
    JSONArray(fail(SupabaseClient.get("product_inventory?select=id,product_id,variant_id,quantity,low_stock_threshold,products!inner(name),product_variants(option_label,option_value)&order=updated_at.desc&limit=200")))

  suspend fun setVariantInventory(productId: String, variantId: String?, quantity: Int, note: String = "Updated from Android app") {
    require(quantity >= 0) { "Stock cannot be negative." }
    val params = JSONObject().put("p_product_id", productId).put("p_variant_id", variantId ?: JSONObject.NULL)
      .put("p_new_quantity", quantity).put("p_note", note)
    fail(SupabaseClient.rpc("vendor_set_product_inventory", params.toString()))
  }

  /** Updates every variant of one product in a single database transaction. */
  suspend fun setVariantInventoryBulk(
    productId: String,
    changes: List<Pair<String?, Int>>,
    note: String
  ) {
    require(productId.isNotBlank()) { "Select a product before updating stock." }
    require(changes.isNotEmpty() && changes.size <= 100) { "Select between 1 and 100 stock records." }
    require(changes.all { (_, quantity) -> quantity >= 0 }) { "Stock cannot be negative." }
    val cleanNote = note.trim()
    require(cleanNote.length >= 2) { "Add a reason for this stock adjustment." }
    val changesArray = JSONArray()
    changes.forEach { (variantId, quantity) ->
      changesArray.put(
        JSONObject()
          .put("variant_id", variantId ?: JSONObject.NULL)
          .put("quantity", quantity)
      )
    }
    val params = JSONObject()
      .put("p_product_id", productId)
      .put("p_changes", changesArray)
      .put("p_note", cleanNote)
    val raw = fail(SupabaseClient.rpc("vendor_set_product_inventory_bulk", params.toString(), requireAuth = true))
    val updatedCount = raw.trim().replace("\"", "").toIntOrNull() ?: -1
    require(updatedCount == changes.size) {
      "The stock update was not fully confirmed. Refresh inventory before retrying."
    }
  }

  suspend fun updateFoodProductDetails(
    productId: String, sellingUnit: String, unitPrice: Double, quantityIncrement: Int,
    minimumQuantity: Int, isDailyItem: Boolean, dailyStatus: String, dailyAvailableQuantity: Int
  ) {
    require(sellingUnit in setOf("kg", "g", "l", "ml", "piece", "dozen", "pack")) { "Select a valid food selling unit." }
    require(unitPrice >= 0 && quantityIncrement >= 1 && minimumQuantity >= 1 && dailyAvailableQuantity >= 0) {
      "Enter valid food unit price and quantities."
    }
    require(dailyStatus in setOf("available", "not_today", "coming_soon")) { "Select a valid daily availability status." }
    val params = JSONObject()
      .put("p_product_id", productId)
      .put("p_selling_unit", sellingUnit)
      .put("p_unit_price", unitPrice)
      .put("p_quantity_increment", quantityIncrement)
      .put("p_minimum_quantity", minimumQuantity)
      .put("p_is_daily_item", isDailyItem)
      .put("p_daily_status", dailyStatus)
      .put("p_daily_available_quantity", dailyAvailableQuantity)
    fail(SupabaseClient.rpc("vendor_update_food_product_details", params.toString()))
  }

  suspend fun setFoodProductDetails(productId: String, sellingUnit: String, unitPrice: Double, quantityIncrement: Int, minimumQuantity: Int) {
    require(sellingUnit in setOf("kg", "g", "l", "ml", "piece", "dozen", "pack")) { "Select a valid food selling unit." }
    require(unitPrice >= 0 && quantityIncrement >= 1 && minimumQuantity >= 1) { "Enter valid food unit pricing and quantities." }
    fail(SupabaseClient.rpc("vendor_set_food_product_details", JSONObject()
      .put("p_product_id", productId).put("p_selling_unit", sellingUnit)
      .put("p_unit_price", unitPrice).put("p_quantity_increment", quantityIncrement)
      .put("p_minimum_quantity", minimumQuantity).toString()))
  }

  suspend fun updateProductFull(productId: String, payload: JSONObject) {
    require(payload.optString("p_name").trim().length >= 2) { "Product name must be at least 2 characters." }
    require(payload.optString("p_slug").matches(Regex("[a-z0-9]+(?:-[a-z0-9]+)*"))) { "Enter a valid product URL slug." }
    require(payload.optDouble("p_price", -1.0) > 0) { "Selling price must be greater than zero." }
    val supplierCost = if (payload.isNull("p_supplier_cost")) 0.0 else payload.optDouble("p_supplier_cost", 0.0)
    val fulfilment = payload.optDouble("p_fulfillment_expense", 0.0)
    val profit = payload.optDouble("p_minimum_profit", 0.0)
    require(payload.optDouble("p_price") >= supplierCost + fulfilment + profit) {
      "Selling price must cover supplier cost, fulfilment expense and minimum profit."
    }
    try {
      val ownedRows = JSONArray(fail(SupabaseClient.rpc("vendor_list_products")))
      val isOwned = (0 until ownedRows.length()).any { ownedRows.optJSONObject(it)?.optString("id") == productId }
      if (!isOwned) throw IOException("Access denied: this listing is not linked to the currently signed-in vendor account. Refresh Listings and make sure you are signed in with the account that owns this product.")
      fail(SupabaseClient.rpc("vendor_update_product", payload.put("p_product_id", productId).toString()))
    } catch (e: Exception) {
      val detail = e.message.orEmpty()
      when {
        detail.contains("authenticator verification", ignoreCase = true) ->
          throw IOException("JTBazar authenticator verification is required. Complete the verification challenge, then try saving again.", e)
        detail.contains("Product access was denied", ignoreCase = true) ||
          detail.contains("not available to your vendor account", ignoreCase = true) ->
          throw IOException("Access denied: this product does not belong to the currently signed-in vendor account, or the vendor account is not approved. Refresh Listings and sign in with the correct vendor account.", e)
        else -> throw e
      }
    }
  }

  suspend fun updateProduct(productId: String, name: String, description: String, price: Int, stock: Int) {
    require(name.trim().length >= 2 && price > 0 && stock >= 0) { "Check product name, price and stock." }
    val current = JSONArray(fail(SupabaseClient.rpc("vendor_list_products")))
    val product = (0 until current.length()).mapNotNull { current.optJSONObject(it) }.firstOrNull { it.optString("id") == productId }
      ?: throw IOException("Product not found.")
    val params = JSONObject().put("p_product_id", productId).put("p_category_id", product.optString("category_id").takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("p_name", name.trim()).put("p_slug", product.optString("slug")).put("p_sku", product.optString("sku").takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("p_short_description", description.take(180)).put("p_description", description).put("p_price", product.opt("vendor_base_price") ?: price)
      .put("p_supplier_cost", product.opt("supplier_cost") ?: JSONObject.NULL).put("p_fulfillment_expense", product.optInt("fulfillment_expense",0))
      .put("p_minimum_profit", product.optInt("minimum_profit",0)).put("p_discount_percent", product.optInt("discount_percent",0))
      .put("p_weight_grams", product.opt("weight_grams") ?: JSONObject.NULL).put("p_specifications", product.optJSONArray("specifications") ?: JSONArray())
      .put("p_dimensions", product.optJSONObject("dimensions") ?: JSONObject()).put("p_seo_title", product.opt("seo_title") ?: JSONObject.NULL)
      .put("p_seo_description", product.opt("seo_description") ?: JSONObject.NULL)
    fail(SupabaseClient.rpc("vendor_update_product", params.toString()))
    setInventory(productId, stock)
  }

  suspend fun listCategories(): JSONArray =
    JSONArray(fail(SupabaseClient.get("categories?select=id,name,slug,parent_id,is_food_category&is_active=eq.true&order=sort_order.asc&limit=500")))

  /**
   * Category commission percentage used by the vendor dashboard price breakdown.
   * The RPC already exists in Supabase and is restricted to authenticated vendors.
   */
  suspend fun getCommissionPreview(categoryId: String?): Result<Double> = runCatching {
    val params = JSONObject()
      .put("p_category_id", categoryId?.takeIf { it.isNotBlank() } ?: JSONObject.NULL)
    val raw = fail(
      SupabaseClient.rpc(
        "vendor_get_commission_preview",
        params.toString(),
        requireAuth = true
      )
    )
    val rate = raw.trim().trim('"').toDoubleOrNull()
      ?: throw IOException("The commission rate could not be verified.")
    require(rate in 0.0..100.0) {
      "The commission rate could not be verified."
    }
    rate
  }

  suspend fun createProduct(
    name: String, slug: String, description: String, price: Int, stock: Int,
    categoryId: String? = null, sku: String? = null, shortDescription: String = "",
    supplierCost: Double? = null, fulfilmentExpense: Double = 0.0, minimumProfit: Double = 0.0,
    discountPercent: Double = 0.0, weightGrams: Int? = null,
    specifications: JSONArray = JSONArray(), dimensions: JSONObject = JSONObject(),
    seoTitle: String? = null, seoDescription: String? = null, trackInventory: Boolean = true
  ): String {
    require(name.trim().length >= 2 && slug.matches(Regex("[a-z0-9]+(?:-[a-z0-9]+)*"))) { "Enter a valid product name and slug." }
    require(price > 0 && stock >= 0 && discountPercent in 0.0..100.0) { "Check price, discount and stock." }
    val params = JSONObject()
      .put("p_category_id", categoryId ?: JSONObject.NULL)
      .put("p_name", name.trim()).put("p_slug", slug).put("p_sku", sku ?: JSONObject.NULL)
      .put("p_short_description", shortDescription.take(300)).put("p_description", description)
      .put("p_price", price).put("p_supplier_cost", supplierCost ?: JSONObject.NULL)
      .put("p_fulfillment_expense", fulfilmentExpense).put("p_minimum_profit", minimumProfit)
      .put("p_track_inventory", trackInventory).put("p_discount_percent", discountPercent)
      .put("p_weight_grams", weightGrams ?: JSONObject.NULL).put("p_specifications", specifications)
      .put("p_dimensions", dimensions).put("p_seo_title", seoTitle ?: JSONObject.NULL)
      .put("p_seo_description", seoDescription ?: JSONObject.NULL).put("p_initial_stock", stock)
    return fail(SupabaseClient.rpc("vendor_create_product", params.toString())).trim('"')
  }

  private fun parseSingleProductObject(raw: String): JSONObject? {
    val trimmed = raw.trim()
    if (trimmed.isBlank() || trimmed == "null") return null
    return when {
      trimmed.startsWith("{") -> runCatching { JSONObject(trimmed) }.getOrNull()
      trimmed.startsWith("[") -> runCatching { JSONArray(trimmed).optJSONObject(0) }.getOrNull()
      else -> null
    }
  }

  suspend fun finalizeProductSubmission(
    productId: String,
    allowDirectPublish: Boolean,
    isEdit: Boolean
  ): VendorPublishOutcome {
    if (productId.isBlank()) {
      val err = com.example.localization.AppLanguageManager.tr(
        "Product ID is missing; status could not be verified.",
        "پروڈکٹ آئی ڈی موجود نہیں؛ حیثیت کی تصدیق نہیں ہو سکی۔"
      )
      return VendorPublishOutcome(
        productId = productId,
        moderationStatus = "pending_review",
        publicationStatus = "draft",
        publishedImmediately = false,
        message = err,
        finalizationError = err
      )
    }

    if (!allowDirectPublish) {
      val liveRow = runCatching { getOwnProductById(productId) }.getOrNull()
      val mod = liveRow?.let { text(it, "moderation_status", text(it, "status", "pending_review")) }
        ?.ifBlank { "pending_review" }
        ?.lowercase(Locale.ROOT)
        ?: "pending_review"
      val pub = liveRow?.let { text(it, "publication_status", "draft") }
        ?.ifBlank { "draft" }
        ?.lowercase(Locale.ROOT)
        ?: "draft"
      val msg = if (isEdit) {
        com.example.localization.AppLanguageManager.tr(
          "Product updated and sent for moderation.",
          "پروڈکٹ اپڈیٹ ہو گئی اور جائزے کے لیے بھیج دی گئی۔"
        )
      } else {
        com.example.localization.AppLanguageManager.tr(
          "Listing submitted for moderation.",
          "لسٹنگ جانچ کے لیے جمع کرا دی گئی۔"
        )
      }
      return VendorPublishOutcome(
        productId = productId,
        moderationStatus = mod,
        publicationStatus = pub,
        publishedImmediately = false,
        message = msg
      )
    }

    val rpcResult = SupabaseClient.rpc(
      functionName = "vendor_finalize_product_submission",
      paramsJson = JSONObject().put("p_product_id", productId).toString(),
      requireAuth = true
    )

    if (rpcResult.isFailure) {
      val rawErr = rpcResult.exceptionOrNull()?.message.orEmpty()
      val liveRow = runCatching { getOwnProductById(productId) }.getOrNull()
      val mod = liveRow?.let { text(it, "moderation_status", text(it, "status", "pending_review")) }
        ?.ifBlank { "pending_review" }
        ?.lowercase(Locale.ROOT)
        ?: "pending_review"
      val pub = liveRow?.let { text(it, "publication_status", "draft") }
        ?.ifBlank { "draft" }
        ?.lowercase(Locale.ROOT)
        ?: "draft"
      val safeError = when {
        rawErr.contains("Authentication required", ignoreCase = true) ->
          com.example.localization.AppLanguageManager.tr(
            "Please sign in again to finalize publishing. Your changes were saved for moderation review.",
            "اشاعت مکمل کرنے کے لیے براہ کرم دوبارہ سائن ان کریں۔ آپ کی تبدیلیاں جائزے کے لیے محفوظ کر لی گئی ہیں۔"
          )
        rawErr.contains("approved", ignoreCase = true) || rawErr.contains("locked", ignoreCase = true) || rawErr.contains("permission", ignoreCase = true) ->
          com.example.localization.AppLanguageManager.tr(
            "Direct publishing permission is unavailable for this account right now. Your product remains in moderation review.",
            "اس اکاؤنٹ کے لیے فوری اشاعت کی اجازت فی الحال دستیاب نہیں ہے۔ آپ کی پروڈکٹ جائزے کے مراحل میں محفوظ ہے۔"
          )
        else ->
          com.example.localization.AppLanguageManager.tr(
            "Changes were saved for moderation review, but automatic publishing could not complete. Please verify product status.",
            "تبدیلیاں جائزے کے لیے محفوظ ہو گئی ہیں، لیکن خودکار اشاعت مکمل نہیں ہو سکی۔ براہ کرم پروڈکٹ کی حیثیت چیک کریں۔"
          )
      }
      return VendorPublishOutcome(
        productId = productId,
        moderationStatus = mod,
        publicationStatus = pub,
        publishedImmediately = false,
        message = safeError,
        finalizationError = safeError
      )
    }

    val rpcRow = parseSingleProductObject(rpcResult.getOrNull().orEmpty())
    val liveRow = runCatching { getOwnProductById(productId) }.getOrNull() ?: rpcRow
    val mod = liveRow?.let { text(it, "moderation_status", text(it, "status", "pending_review")) }
      ?.ifBlank { "pending_review" }
      ?.lowercase(Locale.ROOT)
      ?: "pending_review"
    val pub = liveRow?.let { text(it, "publication_status", "draft") }
      ?.ifBlank { "draft" }
      ?.lowercase(Locale.ROOT)
      ?: "draft"

    val publishedImmediately = mod == "approved" && pub == "published"
    val msg = when {
      publishedImmediately && isEdit -> com.example.localization.AppLanguageManager.tr(
        "Product updated and published immediately.",
        "پروڈکٹ اپڈیٹ ہو گئی اور فوری طور پر شائع ہو گئی۔"
      )
      publishedImmediately -> com.example.localization.AppLanguageManager.tr(
        "Listing published immediately to your shop.",
        "پروڈکٹ آپ کی دکان پر فوری طور پر شائع ہو گئی۔"
      )
      mod in setOf("hidden", "rejected", "archived") -> com.example.localization.AppLanguageManager.tr(
        "Changes were saved, but this listing stays un-published because its moderation status requires admin review.",
        "تبدیلیاں محفوظ ہو گئیں، لیکن اس پروڈکٹ کی موجودہ حیثیت کے باعث شائع ہونے سے پہلے ایڈمن کا جائزہ درکار ہے۔"
      )
      isEdit -> com.example.localization.AppLanguageManager.tr(
        "Product updated and sent for moderation.",
        "پروڈکٹ اپڈیٹ ہو گئی اور جائزے کے لیے بھیج دی گئی۔"
      )
      else -> com.example.localization.AppLanguageManager.tr(
        "Listing submitted for moderation.",
        "لسٹنگ جانچ کے لیے جمع کرا دی گئی۔"
      )
    }

    return VendorPublishOutcome(
      productId = productId,
      moderationStatus = mod,
      publicationStatus = pub,
      publishedImmediately = publishedImmediately,
      message = msg
    )
  }

  // VENDOR PROMOTIONS (OWN SHOP BANNERS ONLY)
  // ----------------------------------------------------

  const val MAX_PROMOTION_IMAGE_BYTES: Int = 5 * 1024 * 1024
  const val MAX_PROMOTION_IMAGES: Int = 2
  const val SHOP_IMAGES_BUCKET: String = "shop-images"

  fun normalizePromotionBannerMime(rawMime: String): String {
    val normalized = rawMime.lowercase(Locale.ROOT).substringBefore(';').trim()
    return when (normalized) {
      "image/jpg", "image/pjpeg" -> "image/jpeg"
      "image/jpeg", "image/png", "image/webp", "image/avif" -> normalized
      else -> throw IllegalArgumentException(
        com.example.localization.AppLanguageManager.tr(
          "Choose a JPG, PNG, WebP, or AVIF banner image.",
          "براہ کرم JPG، PNG، WebP یا AVIF بینر تصویر منتخب کریں۔"
        )
      )
    }
  }

  fun validatePromotionBannerUpload(bytes: ByteArray, mime: String): String {
    require(bytes.isNotEmpty()) {
      com.example.localization.AppLanguageManager.tr(
        "The selected image is empty. Choose another image.",
        "منتخب کردہ تصویر خالی ہے۔ براہ کرم دوسری تصویر منتخب کریں۔"
      )
    }
    require(bytes.size <= MAX_PROMOTION_IMAGE_BYTES) {
      com.example.localization.AppLanguageManager.tr(
        "Each banner image must be 5 MB or smaller.",
        "ہر بینر تصویر 5 MB یا اس سے کم ہونی چاہیے۔"
      )
    }
    return normalizePromotionBannerMime(mime)
  }

  internal fun extractOwnShopImagePath(url: String, userId: String): String? {
    val cleanUserId = userId.trim().takeIf { it.isNotBlank() } ?: return null
    val cleanUrl = url.trim().takeIf { it.isNotBlank() } ?: return null
    val rawPath = runCatching { URI(cleanUrl).rawPath }.getOrNull()?.takeIf { it.isNotBlank() } ?: cleanUrl
    val marker = "/object/public/$SHOP_IMAGES_BUCKET/"
    val idx = rawPath.indexOf(marker)
    if (idx < 0) return null
    val encodedTail = rawPath.substring(idx + marker.length).trimStart('/')
    if (encodedTail.isBlank()) return null
    val decodedSegments = encodedTail.split('/').mapNotNull { seg ->
      val decoded = runCatching { URLDecoder.decode(seg, "UTF-8") }.getOrNull()?.trim() ?: return null
      if (decoded.isBlank() || decoded == "." || decoded == "..") return null
      decoded
    }
    if (decodedSegments.size < 2 || decodedSegments.firstOrNull() != cleanUserId) return null
    return decodedSegments.joinToString("/")
  }

  internal fun parseVendorPromotionRecord(row: JSONObject): VendorPromotionRecord {
    val primaryUrl = text(row, "banner_image_url").trim()
    val urlListJson = row.optJSONArray("banner_image_urls")
    val urlList = buildList {
      if (urlListJson != null) {
        for (i in 0 until urlListJson.length()) {
          val u = urlListJson.optString(i, "").trim()
          if (u.startsWith("http://", ignoreCase = true) || u.startsWith("https://", ignoreCase = true)) {
            add(u)
          }
        }
      }
      if (primaryUrl.startsWith("http://", ignoreCase = true) || primaryUrl.startsWith("https://", ignoreCase = true)) {
        if (none { it == primaryUrl }) add(0, primaryUrl)
      }
    }.distinct().take(MAX_PROMOTION_IMAGES)

    val placement = VendorShopBannerPlacement.fromRaw(text(row, "display_position"))
      ?: VendorShopBannerPlacement.SHOP_TOP

    return VendorPromotionRecord(
      id = text(row, "id"),
      sellerId = text(row, "seller_id"),
      title = text(row, "title"),
      description = text(row, "description"),
      bannerImageUrl = urlList.firstOrNull().orEmpty(),
      bannerImageUrls = urlList,
      ctaText = text(row, "cta_text"),
      ctaDestination = text(row, "cta_destination"),
      couponCode = text(row, "coupon_code"),
      discountPercent = row.optDouble("discount_percent").takeIf { !row.isNull("discount_percent") && it.isFinite() },
      startDate = text(row, "start_date").ifBlank { null }
        ?: text(row, "starts_at").ifBlank { null },
      endDate = text(row, "end_date").ifBlank { null }
        ?: text(row, "ends_at").ifBlank { null },
      rejectionReason = text(row, "rejection_reason"),
      displayPosition = placement,
      status = text(row, "status", "pending_review").ifBlank { "pending_review" }.lowercase(Locale.ROOT),
      isActive = if (row.has("is_active") && !row.isNull("is_active")) row.optBoolean("is_active", true) else true,
      isPlatformWide = if (row.has("is_platform_wide") && !row.isNull("is_platform_wide")) row.optBoolean("is_platform_wide", false) else false,
      targetPlatform = text(row, "target_platform", "website").ifBlank { "website" },
      campaignType = text(row, "campaign_type", "banner").ifBlank { "banner" },
      showOnLaunch = row.optBoolean("show_on_launch", false),
      createdAt = text(row, "created_at").ifBlank { null },
      updatedAt = text(row, "updated_at").ifBlank { null }
    )
  }

  internal fun buildVendorPromotionPayload(
    sellerId: String,
    title: String,
    description: String,
    placement: VendorShopBannerPlacement,
    imageUrls: List<String>,
    ctaText: String,
    ctaDestination: String,
    couponCode: String = "",
    discountPercent: Double? = null,
    startDate: String? = null,
    endDate: String? = null
  ): JSONObject {
    require(sellerId.isNotBlank()) { "Approved seller profile is required." }
    val cleanTitle = title.trim()
    require(cleanTitle.length >= 3) {
      com.example.localization.AppLanguageManager.tr(
        "Promotion title must be at least 3 characters.",
        "پروموشن کا عنوان کم از کم 3 حروف کا ہونا ضروری ہے۔"
      )
    }
    if (discountPercent != null) {
      require(discountPercent.isFinite() && discountPercent in 0.0..100.0) {
        com.example.localization.AppLanguageManager.tr(
          "Discount must be between 0 and 100 percent.",
          "رعایت 0 سے 100 فیصد کے درمیان ہونی چاہیے۔"
        )
      }
    }
    val cleanStart = startDate?.trim()?.takeIf { it.isNotBlank() }
    val cleanEnd = endDate?.trim()?.takeIf { it.isNotBlank() }
    if (cleanStart != null && cleanEnd != null) {
      require(cleanEnd > cleanStart) {
        com.example.localization.AppLanguageManager.tr(
          "The promotion end date must be after the start date.",
          "پروموشن کی آخری تاریخ شروع کی تاریخ کے بعد ہونی چاہیے۔"
        )
      }
    }
    val cleanUrls = imageUrls.map { it.trim() }
      .filter { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }
      .distinct()
    require(cleanUrls.isNotEmpty()) {
      com.example.localization.AppLanguageManager.tr(
        "Upload at least 1 banner image.",
        "کم از کم 1 بینر تصویر اپ لوڈ کریں۔"
      )
    }
    require(cleanUrls.size <= MAX_PROMOTION_IMAGES) {
      com.example.localization.AppLanguageManager.tr(
        "You can upload up to 2 banner images per promotion.",
        "آپ فی پروموشن زیادہ سے زیادہ 2 بینر تصاویر اپ لوڈ کر سکتے ہیں۔"
      )
    }

    return JSONObject()
      .put("seller_id", sellerId.trim())
      .put("title", cleanTitle)
      .put("description", description.trim().takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("banner_image_url", cleanUrls.first())
      .put("banner_image_urls", JSONArray(cleanUrls))
      .put("cta_text", ctaText.trim().takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("cta_destination", ctaDestination.trim().takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("coupon_code", couponCode.trim().takeIf { it.isNotBlank() } ?: JSONObject.NULL)
      .put("discount_percent", discountPercent ?: JSONObject.NULL)
      .put("start_date", cleanStart ?: JSONObject.NULL)
      .put("end_date", cleanEnd ?: JSONObject.NULL)
      .put("display_position", placement.canonicalKey)
      .put("is_platform_wide", false)
      .put("status", "pending_review")
      .put("target_platform", "website")
      .put("campaign_type", "banner")
      .put("show_on_launch", false)
      .put("is_active", true)
  }

  suspend fun uploadPromotionBannerImage(
    bytes: ByteArray,
    mime: String,
    onProgress: ((Float) -> Unit)? = null
  ): String {
    val user = SupabaseClient.currentUser.value ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Please sign in again.", "براہ کرم دوبارہ سائن ان کریں۔")
    )
    val normalizedMime = validatePromotionBannerUpload(bytes, mime)
    val ext = when (normalizedMime) {
      "image/jpeg" -> "jpg"
      "image/png" -> "png"
      "image/webp" -> "webp"
      else -> "avif"
    }
    val path = "${user.id}/promotions/${System.currentTimeMillis()}-${UUID.randomUUID()}.$ext"
    return SupabaseClient.uploadPublicFile(
      bucket = SHOP_IMAGES_BUCKET,
      path = path,
      bytes = bytes,
      mimeType = normalizedMime,
      upsert = false,
      onProgress = onProgress
    ).getOrThrow()
  }

  suspend fun listOwnPromotions(): List<VendorPromotionRecord> {
    val profile = getOwnApplication() ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Seller profile was not found.", "فروخت کنندہ پروفائل نہیں ملی۔")
    )
    val encodedSellerId = URLEncoder.encode(profile.id, "UTF-8")
    val raw = fail(
      SupabaseClient.get(
        "promotions?select=*&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false&order=created_at.desc&limit=100"
      )
    )
    val rows = JSONArray(raw)
    return (0 until rows.length()).mapNotNull { idx ->
      rows.optJSONObject(idx)?.let(::parseVendorPromotionRecord)
    }
  }

  suspend fun createOwnPromotion(
    title: String,
    description: String,
    placement: VendorShopBannerPlacement,
    imageUrls: List<String>,
    ctaText: String = "",
    ctaDestination: String = "",
    couponCode: String = "",
    discountPercent: Double? = null,
    startDate: String? = null,
    endDate: String? = null
  ): VendorPromotionRecord {
    val profile = getOwnApplication() ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Seller profile was not found.", "فروخت کنندہ پروفائل نہیں ملی۔")
    )
    val payload = buildVendorPromotionPayload(
      sellerId = profile.id,
      title = title,
      description = description,
      placement = placement,
      imageUrls = imageUrls,
      ctaText = ctaText,
      ctaDestination = ctaDestination,
      couponCode = couponCode,
      discountPercent = discountPercent,
      startDate = startDate,
      endDate = endDate
    )
    val raw = fail(SupabaseClient.post("promotions", payload.toString(), preferHeader = "return=representation"))
    val rows = JSONArray(raw)
    val created = rows.optJSONObject(0) ?: throw IOException(
      com.example.localization.AppLanguageManager.tr(
        "Promotion was not returned after creation.",
        "تخلیق کے بعد پروموشن واپس نہیں ملی۔"
      )
    )
    return parseVendorPromotionRecord(created)
  }

  suspend fun updateOwnPromotion(
    promotionId: String,
    title: String,
    description: String,
    placement: VendorShopBannerPlacement,
    imageUrls: List<String>,
    ctaText: String = "",
    ctaDestination: String = "",
    couponCode: String = "",
    discountPercent: Double? = null,
    startDate: String? = null,
    endDate: String? = null,
    removedImageUrls: List<String> = emptyList()
  ): VendorPromotionRecord {
    require(promotionId.isNotBlank()) { "Promotion ID is required." }
    val user = SupabaseClient.currentUser.value ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Please sign in again.", "براہ کرم دوبارہ سائن ان کریں۔")
    )
    val profile = getOwnApplication() ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Seller profile was not found.", "فروخت کنندہ پروفائل نہیں ملی۔")
    )
    val payload = buildVendorPromotionPayload(
      sellerId = profile.id,
      title = title,
      description = description,
      placement = placement,
      imageUrls = imageUrls,
      ctaText = ctaText,
      ctaDestination = ctaDestination,
      couponCode = couponCode,
      discountPercent = discountPercent,
      startDate = startDate,
      endDate = endDate
    )
    val encodedId = URLEncoder.encode(promotionId.trim(), "UTF-8")
    val encodedSellerId = URLEncoder.encode(profile.id, "UTF-8")
    val raw = fail(
      SupabaseClient.patch(
        "promotions?id=eq.$encodedId&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false",
        payload.toString()
      )
    )
    val rows = JSONArray(raw)
    val updatedRow = rows.optJSONObject(0) ?: throw IOException(
      com.example.localization.AppLanguageManager.tr(
        "Access denied or promotion not found for your seller account.",
        "رسائی مسترد کر دی گئی یا یہ پروموشن آپ کے فروخت کنندہ اکاؤنٹ میں نہیں ملی۔"
      )
    )
    val updated = parseVendorPromotionRecord(updatedRow)

    val retainedUrls = updated.allImageUrls().toSet()
    val staleOwnPaths = removedImageUrls
      .filter { it !in retainedUrls }
      .mapNotNull { extractOwnShopImagePath(it, user.id) }
      .distinct()
    if (staleOwnPaths.isNotEmpty()) {
      SupabaseClient.deletePublicFiles(SHOP_IMAGES_BUCKET, staleOwnPaths).getOrThrow()
    }
    return updated
  }

  suspend fun deleteOwnPromotion(promotion: VendorPromotionRecord) {
    require(promotion.id.isNotBlank()) { "Promotion ID is missing." }
    require(!promotion.isPlatformWide) {
      com.example.localization.AppLanguageManager.tr(
        "Platform-wide promotions cannot be deleted from a vendor account.",
        "پلیٹ فارم کی عمومی پروموشنز فروخت کنندہ اکاؤنٹ سے حذف نہیں کی جا سکتیں۔"
      )
    }
    val user = SupabaseClient.currentUser.value ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Please sign in again.", "براہ کرم دوبارہ سائن ان کریں۔")
    )
    val profile = getOwnApplication() ?: throw IOException(
      com.example.localization.AppLanguageManager.tr("Seller profile was not found.", "فروخت کنندہ پروفائل نہیں ملی۔")
    )
    if (promotion.sellerId.isNotBlank() && promotion.sellerId != profile.id) {
      throw IOException(
        com.example.localization.AppLanguageManager.tr(
          "You can only delete promotions owned by your own shop.",
          "آپ صرف اپنی دکان کی پروموشنز حذف کر سکتے ہیں۔"
        )
      )
    }

    val encodedId = URLEncoder.encode(promotion.id.trim(), "UTF-8")
    val encodedSellerId = URLEncoder.encode(profile.id, "UTF-8")
    val deletedRaw = SupabaseClient.deleteReturning(
      "promotions?id=eq.$encodedId&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false"
    ).getOrElse { err ->
      throw IOException(
        com.example.localization.AppLanguageManager.tr(
          "Could not delete promotion from database: ${err.message}",
          "ڈیٹا بیس سے پروموشن حذف نہیں ہو سکی: ${err.message}"
        ),
        err
      )
    }

    val deletedRows = runCatching { JSONArray(deletedRaw) }.getOrNull()
    val deletedObj = deletedRows?.optJSONObject(0) ?: throw IOException(
      com.example.localization.AppLanguageManager.tr(
        "Promotion was not deleted. It may already be removed or belong to another account.",
        "پروموشن حذف نہیں ہوئی۔ ہو سکتا ہے یہ پہلے ہی ہٹائی جا چکی ہو یا کسی اور اکاؤنٹ کی ہو۔"
      )
    )

    val deletedRecord = parseVendorPromotionRecord(deletedObj)
    val candidateUrls = (promotion.allImageUrls() + deletedRecord.allImageUrls()).distinct()
    val storagePaths = candidateUrls
      .mapNotNull { extractOwnShopImagePath(it, user.id) }
      .distinct()

    if (storagePaths.isNotEmpty()) {
      SupabaseClient.deletePublicFiles(SHOP_IMAGES_BUCKET, storagePaths).getOrThrow()
    }
  }

  suspend fun deleteOwnPromotionUploadedImage(imageUrl: String) {
    val user = SupabaseClient.currentUser.value ?: throw IOException("Please sign in again.")
    val path = extractOwnShopImagePath(imageUrl, user.id) ?: return
    SupabaseClient.deletePublicFiles(SHOP_IMAGES_BUCKET, listOf(path)).getOrThrow()
  }
}
