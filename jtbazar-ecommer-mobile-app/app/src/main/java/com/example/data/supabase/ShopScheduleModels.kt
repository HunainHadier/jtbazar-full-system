package com.example.data.supabase

import com.example.data.model.CategoryItem
import com.example.data.model.Product
import com.example.data.repository.FoodCategoryResolver
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

data class PublicShopOpenStatus(
  val sellerId: String,
  val shopIsOpen: Boolean = true,
  val shopName: String? = null
) {
  companion object {
    fun fromRpcResponse(sellerId: String, rawJson: String): PublicShopOpenStatus {
      val trimmed = rawJson.trim()
      val obj = when {
        trimmed.startsWith("[") -> JSONArray(trimmed).optJSONObject(0)
        trimmed.startsWith("{") -> JSONObject(trimmed)
        else -> null
      } ?: JSONObject()

      val resolvedSellerId = obj.optString("seller_id", "").takeIf { it.isNotBlank() && it != "null" }
        ?: obj.optString("id", "").takeIf { it.isNotBlank() && it != "null" }
        ?: sellerId

      val shopIsOpen = when {
        obj.has("shop_is_open") && !obj.isNull("shop_is_open") -> obj.optBoolean("shop_is_open", true)
        obj.has("shopIsOpen") && !obj.isNull("shopIsOpen") -> obj.optBoolean("shopIsOpen", true)
        obj.has("is_shop_open") && !obj.isNull("is_shop_open") -> obj.optBoolean("is_shop_open", true)
        obj.has("is_open") && !obj.isNull("is_open") -> obj.optBoolean("is_open", true)
        else -> true
      }

      return PublicShopOpenStatus(
        sellerId = resolvedSellerId,
        shopIsOpen = shopIsOpen,
        shopName = obj.optString("shop_name", "").takeIf { it.isNotBlank() && it != "null" }
      )
    }
  }
}

data class VendorShopCategoryOption(
  val id: String,
  val title: String,
  val productCount: Int,
  val displayOrder: Int = Int.MAX_VALUE
)

object VendorShopCatalogFilter {
  private val inactiveStatuses = setOf("paused", "inactive", "archived", "rejected", "draft", "hidden")

  fun filterActiveVendorProducts(products: List<Product>): List<Product> {
    return products.filter { product ->
      val daily = product.dailyStatus?.trim()?.lowercase(Locale.US)
      val stockText = product.inStockText.trim().lowercase(Locale.US)
      (daily == null || daily !in inactiveStatuses) && !stockText.contains("paused")
    }
  }

  fun buildCategoriesForProducts(
    products: List<Product>,
    allCategories: List<CategoryItem>
  ): List<VendorShopCategoryOption> {
    val activeProducts = filterActiveVendorProducts(products)
    if (activeProducts.isEmpty()) return emptyList()

    val categoriesById = allCategories.associateBy { it.id }
    val categoriesByTitle = allCategories.associateBy { it.title.trim().lowercase(Locale.US) }

    val grouped = linkedMapOf<String, MutableList<Product>>()
    val resolvedTitles = mutableMapOf<String, String>()
    val resolvedOrder = mutableMapOf<String, Int>()

    activeProducts.forEach { product ->
      val matchedById = product.categoryId.takeIf { it.isNotBlank() }?.let { categoriesById[it] }
      val matchedByName = if (matchedById == null) {
        product.category.trim().takeIf { it.isNotBlank() }?.let { categoriesByTitle[it.lowercase(Locale.US)] }
      } else null
      val matchedCategory = matchedById ?: matchedByName

      val catId = matchedCategory?.id ?: product.categoryId.takeIf { it.isNotBlank() }
        ?: product.category.trim().lowercase(Locale.US).takeIf { it.isNotBlank() }
        ?: return@forEach
      val catTitle = matchedCategory?.title?.takeIf { it.isNotBlank() }
        ?: product.category.trim().takeIf { it.isNotBlank() }
        ?: return@forEach

      grouped.getOrPut(catId) { mutableListOf() }.add(product)
      resolvedTitles.putIfAbsent(catId, catTitle)
      resolvedOrder.putIfAbsent(catId, matchedCategory?.displayOrder ?: Int.MAX_VALUE)
    }

    return grouped.entries
      .filter { it.value.isNotEmpty() }
      .map { (id, items) ->
        VendorShopCategoryOption(
          id = id,
          title = resolvedTitles[id].orEmpty(),
          productCount = items.size,
          displayOrder = resolvedOrder[id] ?: Int.MAX_VALUE
        )
      }
      .sortedWith(compareBy<VendorShopCategoryOption> { it.displayOrder }.thenBy { it.title.lowercase(Locale.US) })
  }

  fun filterProductsByCategory(
    products: List<Product>,
    selectedCategoryId: String?,
    allCategories: List<CategoryItem>
  ): List<Product> {
    val active = filterActiveVendorProducts(products)
    if (selectedCategoryId.isNullOrBlank()) return active
    val selectedCategory = allCategories.firstOrNull { it.id == selectedCategoryId }
    val descendantIds = if (selectedCategory != null) {
      FoodCategoryResolver.collectDescendantIds(selectedCategory.id, allCategories).toSet()
    } else {
      setOf(selectedCategoryId)
    }
    val selectedTitleLower = selectedCategory?.title?.trim()?.lowercase(Locale.US)
    return active.filter { product ->
      val matchesId = product.categoryId.isNotBlank() && product.categoryId in descendantIds
      val matchesFallbackKey = product.category.trim().lowercase(Locale.US) == selectedCategoryId.trim().lowercase(Locale.US)
      val matchesTitle = selectedTitleLower != null && product.category.trim().lowercase(Locale.US) == selectedTitleLower
      matchesId || matchesFallbackKey || matchesTitle
    }
  }
}
