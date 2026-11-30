export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]
export type PublicationStatus = 'draft' | 'published' | 'archived'
export type AppRole = 'customer' | 'admin' | 'vendor'
export type OrderStatus = 'pending' | 'pending_confirmation' | 'confirmed' | 'processing' | 'ready_for_dispatch' | 'shipped' | 'out_for_delivery' | 'partially_delivered' | 'delivered' | 'failed' | 'returned' | 'cancelled' | 'partially_cancelled'
export type PaymentMethod = 'unconfirmed' | 'cod' | 'card' | 'bank_transfer'
export type PaymentStatus = 'pending' | 'authorized' | 'paid' | 'failed' | 'partially_refunded' | 'refunded'
export type InventoryMovementType = 'initial' | 'sale' | 'restock' | 'adjustment' | 'return' | 'correction'
export type NotificationKind = 'order' | 'account' | 'store'
export type SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type ModerationStatus = 'pending_review' | 'approved' | 'rejected' | 'hidden' | 'archived'
export type VendorFulfillmentStatus = 'pending' | 'accepted' | 'processing' | 'ready_for_dispatch' | 'shipped' | 'out_for_delivery' | 'delivered' | 'failed' | 'returned' | 'cancelled' | 'partially_cancelled'

type Table<Row, Required extends keyof Row = never> = {
  Row: Row
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>
  Update: Partial<Row>
  Relationships: []
}

type ProfileRow = { id: string; full_name: string | null; phone: string | null; avatar_url: string | null; created_at: string; updated_at: string }
type UserRoleRow = { user_id: string; role: AppRole; assigned_at: string; assigned_by: string | null }
type CategoryRow = { id: string; parent_id: string | null; name: string; slug: string; description: string; eyebrow: string | null; image_url: string | null; is_active: boolean; is_coming_soon: boolean; is_food_category: boolean; sort_order: number; seo_title: string | null; seo_description: string | null; created_at: string; updated_at: string }
type ProductRow = { id: string; category_id: string | null; seller_id: string | null; name: string; slug: string; sku: string | null; short_description: string; description: string; price: number; discount_percent: number; currency: string; specifications: Json; publication_status: PublicationStatus; moderation_status: ModerationStatus; moderated_by: string | null; moderated_at: string | null; moderation_reason: string | null; vendor_base_price: number; supplier_cost: number | null; fulfillment_expense: number; minimum_profit: number; cost_updated_at: string | null; food_product_type: 'grocery' | 'fast_food' | 'homemade' | null; food_metadata: Json; food_selling_unit: string | null; food_unit_price: number | null; food_quantity_increment: number | null; food_minimum_quantity: number | null; is_daily_item: boolean; daily_available_quantity: number; daily_minimum_quantity: number; daily_available_on: string | null; daily_status: 'available' | 'not_today' | 'coming_soon'; vendor_hidden: boolean; vendor_hidden_at: string | null; stock_verification_status: 'unverified' | 'verified' | 'stale' | 'paused'; is_featured: boolean; track_inventory: boolean; weight_grams: number | null; dimensions: Json; seo_title: string | null; seo_description: string | null; created_at: string; updated_at: string }
type ProductImageRow = { id: string; product_id: string; image_url: string | null; storage_path: string | null; alt_text: string; sort_order: number; is_primary: boolean; created_at: string }
type ProductVariantRow = { id: string; product_id: string; option_label: string; option_value: string; sku: string | null; price_override: number | null; attributes: Json; image_url: string | null; is_active: boolean; sort_order: number; created_at: string; updated_at: string }
type ProductInventoryRow = { id: string; product_id: string; variant_id: string | null; quantity: number; low_stock_threshold: number | null; updated_at: string }
type InventoryMovementRow = { id: string; product_id: string; variant_id: string | null; quantity_delta: number; movement_type: InventoryMovementType; reference_id: string | null; note: string | null; actor_id: string | null; created_at: string }
type CustomerAddressRow = { id: string; user_id: string; recipient_name: string; phone: string; address_line_1: string; address_line_2: string | null; city: string; province: string | null; postal_code: string | null; delivery_instructions: string | null; is_default: boolean; created_at: string; updated_at: string }
type WishlistItemRow = { id: string; user_id: string; product_id: string; variant_id: string | null; added_at: string }
type OrderRow = { id: string; order_number: string; customer_id: string | null; customer_name: string; customer_phone: string; customer_email: string | null; shipping_address_snapshot: Json; customer_note: string | null; currency: string; subtotal: number; delivery_fee: number; discount_amount: number; total: number; order_status: OrderStatus; payment_method: PaymentMethod; payment_status: PaymentStatus; delivery_lat: number | null; delivery_lng: number | null; delivery_location_name: string | null; delivery_location_captured_at: string | null; expected_delivery_date: string | null; delivery_window_start: string | null; delivery_window_end: string | null; delivery_note: string | null; delivery_timing_confirmed_at: string | null; delivery_timing_confirmed_by: string | null; created_at: string; updated_at: string }
type OrderItemRow = { id: string; order_id: string; product_id: string | null; variant_id: string | null; seller_id: string | null; seller_name_snapshot: string | null; vendor_fulfillment_status: VendorFulfillmentStatus; tracking_number: string | null; tracking_url: string | null; vendor_note: string | null; vendor_updated_at: string | null; delivery_status: 'pending' | 'ready' | 'delivered' | 'cancelled'; stock_unavailable_at: string | null; stock_arranged_deadline_at: string | null; stock_unavailable_note: string | null; product_name_snapshot: string; sku_snapshot: string | null; variant_snapshot: Json; product_snapshot: Json; quantity: number; unit_price: number; line_total: number; created_at: string }
type PaymentTransactionRow = { id: string; order_id: string; provider: string; provider_reference: string | null; amount: number; currency: string; status: PaymentStatus; safe_metadata: Json; created_at: string; updated_at: string }
type AdminOrderNoteRow = { id: string; order_id: string; created_by: string; note: string; created_at: string }
type NotificationRow = { id: string; user_id: string; kind: NotificationKind; title: string; body: string; related_order_id: string | null; image_url: string | null; link_url: string | null; read_at: string | null; created_at: string }
type AdminAuditLogRow = { id: string; actor_id: string | null; action: 'INSERT' | 'UPDATE' | 'DELETE'; entity: string; entity_id: string | null; details: Json; created_at: string }
type SellerProfileRow = { id: string; user_id: string; shop_name: string; slug: string; description: string; current_address: string | null; complete_address: string | null; shop_lat: number | null; shop_lng: number | null; shop_location_label: string; show_shop_on_map: boolean; business_type: 'individual_seller' | 'retail_store' | 'restaurant' | 'grocery_store' | 'bakery' | 'cafe'; allow_product_publishing_without_review: boolean; contact_email: string | null; phone: string | null; document_path: string | null; shop_image_url: string | null; vendor_type: 'individual_seller' | 'registered_business' | 'sole_proprietor' | 'partnership' | 'company' | null; owner_full_name: string | null; cnic_number: string | null; cnic_front_path: string | null; cnic_back_path: string | null; shop_location_text: string | null; vendor_locked: boolean; vendor_locked_at: string | null; vendor_locked_by: string | null; vendor_lock_reason: string | null; status: SellerStatus; rejection_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string; updated_at: string }
type HomepageHeroRow = { id: string; title: string; subtitle: string | null; cta_text: string | null; cta_destination: string | null; image_url: string; mobile_image_url: string | null; image_alt_text: string | null; status: 'draft' | 'published' | 'archived'; display_order: number; start_date: string | null; end_date: string | null; created_at: string; updated_at: string }
type PromotionRow = { id: string; title: string; description: string | null; banner_image_url: string | null; banner_image_urls: string[]; cta_text: string | null; cta_destination: string | null; is_platform_wide: boolean; seller_id: string | null; status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'hidden' | 'archived'; rejection_reason: string | null; display_position: string; priority: number; coupon_code: string | null; discount_percent: number | null; target_platform: 'website' | 'android' | 'both'; campaign_type: 'banner' | 'popup'; show_on_launch: boolean; starts_at: string | null; ends_at: string | null; created_at: string; updated_at: string }
type StoreSettingsRow = { id: string; store_name: string; support_email: string | null; support_phone: string | null; support_whatsapp: string | null; delivery_fee: number; free_delivery_enabled: boolean; additional_delivery_fee: number; cod_enabled: boolean; return_window_days: number; updated_at: string }
type MarketplaceCaseRow = { id: string; order_id: string; order_item_id: string | null; buyer_id: string; seller_id: string | null; case_type: 'return' | 'refund' | 'complaint'; status: 'open' | 'seller_responded' | 'under_review' | 'approved' | 'rejected' | 'resolved'; reason: string; evidence_path: string | null; seller_response: string | null; admin_decision: string | null; decided_by: string | null; decided_at: string | null; created_at: string; updated_at: string }
type SupportTicketRow = { id: string; seller_id: string; created_by: string; subject: string; message: string; status: 'open' | 'in_progress' | 'resolved'; admin_response: string | null; created_at: string; updated_at: string }
type SupportTicketMessageRow = { id: string; ticket_id: string; sender_id: string; sender_role: 'seller' | 'admin'; message: string; created_at: string }
type CustomerSupportTicketRow = { id: string; user_id: string; requester_name: string; requester_email: string; subject: string; message: string; status: 'open' | 'in_progress' | 'resolved'; admin_response: string | null; created_at: string; updated_at: string }
type VendorOrderItemRow = { id: string; order_id: string; order_number: string; product_name_snapshot: string; sku_snapshot: string | null; variant_snapshot: Json; quantity: number; unit_price: number; line_total: number; vendor_fulfillment_status: VendorFulfillmentStatus; tracking_number: string | null; tracking_url: string | null; vendor_note: string | null; vendor_updated_at: string | null; created_at: string }

export interface Database {
  public: {
    Tables: {
      profiles: Table<ProfileRow, 'id'>
      user_roles: Table<UserRoleRow, 'user_id' | 'role'>
      seller_profiles: Table<SellerProfileRow, 'user_id' | 'shop_name' | 'slug'>
      categories: Table<CategoryRow, 'name' | 'slug'>
      products: Table<ProductRow, 'name' | 'slug' | 'price'>
      product_images: Table<ProductImageRow, 'product_id'>
      product_variants: Table<ProductVariantRow, 'product_id' | 'option_label' | 'option_value'>
      product_inventory: Table<ProductInventoryRow, 'product_id'>
      inventory_movements: Table<InventoryMovementRow, 'product_id' | 'quantity_delta' | 'movement_type'>
      customer_addresses: Table<CustomerAddressRow, 'user_id' | 'recipient_name' | 'phone' | 'address_line_1' | 'city'>
      wishlist_items: Table<WishlistItemRow, 'user_id' | 'product_id'>
      orders: Table<OrderRow, 'customer_name' | 'customer_phone' | 'shipping_address_snapshot' | 'subtotal'>
      order_items: Table<OrderItemRow, 'order_id' | 'product_name_snapshot' | 'quantity' | 'unit_price'>
      marketplace_cases: Table<MarketplaceCaseRow, 'order_id' | 'buyer_id' | 'case_type' | 'reason'>
      support_tickets: Table<SupportTicketRow, 'seller_id' | 'created_by' | 'subject' | 'message'>
      support_ticket_messages: Table<SupportTicketMessageRow, 'ticket_id' | 'sender_id' | 'sender_role' | 'message'>
      customer_support_tickets: Table<CustomerSupportTicketRow, 'user_id' | 'subject' | 'message'>
      payment_transactions: Table<PaymentTransactionRow, 'order_id' | 'provider' | 'amount'>
      admin_order_notes: Table<AdminOrderNoteRow, 'order_id' | 'created_by' | 'note'>
      notifications: Table<NotificationRow, 'user_id' | 'title'>
      admin_audit_logs: Table<AdminAuditLogRow, 'action' | 'entity'>
      homepage_heroes: Table<HomepageHeroRow, 'title' | 'image_url'>
      promotions: Table<PromotionRow, 'title'>
      store_settings: Table<StoreSettingsRow, 'id' | 'store_name'>
    }
    Views: Record<string, never>
    Functions: {
      current_user_is_admin: { Args: Record<string, never>; Returns: boolean }
      get_public_availability: { Args: { product_ids: string[] }; Returns: { product_id: string; variant_id: string | null; is_available: boolean }[] }
      admin_dashboard_summary: { Args: Record<string, never>; Returns: { total_products: number; published_products: number; active_categories: number; pending_orders: number; open_orders: number; paid_delivered_value: number }[] }
      admin_adjust_inventory: { Args: { p_inventory_id: string; p_new_quantity: number; p_note: string }; Returns: ProductInventoryRow }
      admin_adjust_inventory_batch: { Args: { p_changes: Json; p_note: string }; Returns: { affected_count: number; inventory_ids: string[] }[] }
      admin_create_inventory_with_note: { Args: { p_product_id: string; p_variant_id: string | null; p_quantity: number; p_note: string; p_low_stock_threshold?: number }; Returns: ProductInventoryRow }
      admin_unread_notification_count: { Args: Record<string, never>; Returns: number }
      create_order: { Args: { p_customer_id: string | null; p_customer_name: string; p_customer_phone: string; p_shipping_address: Json; p_items: Json; p_customer_email?: string | null; p_delivery_fee?: number; p_payment_method?: PaymentMethod; p_customer_note?: string | null }; Returns: string }
      vendor_create_product: { Args: { p_category_id: string | null; p_name: string; p_slug: string; p_sku: string | null; p_short_description: string; p_description: string; p_price: number; p_supplier_cost: number | null; p_fulfillment_expense: number; p_minimum_profit: number; p_track_inventory?: boolean; p_discount_percent?: number; p_weight_grams?: number | null; p_specifications?: Json; p_dimensions?: Json; p_seo_title?: string | null; p_seo_description?: string | null; p_initial_stock?: number }; Returns: string }
      vendor_adjust_inventory: { Args: { p_inventory_id: string; p_new_quantity: number; p_note: string }; Returns: ProductInventoryRow }
      vendor_set_product_inventory: { Args: { p_product_id: string; p_variant_id: string | null; p_new_quantity: number; p_note: string }; Returns: ProductInventoryRow }
      vendor_request_product_deletion: { Args: { p_product_id: string; p_reason: string }; Returns: Json }
      admin_list_product_deletion_requests: { Args: Record<string, never>; Returns: { id: string; product_id: string; product_name: string; product_image_url: string | null; seller_id: string; shop_name: string; reason: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string }[] }
      admin_delete_product: { Args: { p_product_id: string }; Returns: undefined }
      admin_review_product_deletion: { Args: { p_request_id: string; p_approve: boolean; p_admin_note?: string | null }; Returns: Json }
      vendor_update_product: { Args: { p_product_id: string; p_category_id: string | null; p_name: string; p_slug: string; p_sku: string | null; p_short_description: string; p_description: string; p_price: number; p_supplier_cost: number | null; p_fulfillment_expense: number; p_minimum_profit: number; p_discount_percent?: number; p_weight_grams?: number | null; p_specifications?: Json; p_dimensions?: Json; p_seo_title?: string | null; p_seo_description?: string | null }; Returns: ProductRow }
      vendor_order_items: { Args: Record<string, never>; Returns: VendorOrderItemRow[] }
      vendor_update_order_item: { Args: { p_item_id: string; p_status: string; p_tracking_number?: string | null; p_tracking_url?: string | null; p_vendor_note?: string | null }; Returns: boolean }
      admin_review_seller: { Args: { p_seller_id: string; p_status: SellerStatus; p_reason?: string | null }; Returns: SellerProfileRow }
      admin_set_vendor_lock: { Args: { p_seller_id: string; p_locked: boolean; p_reason?: string | null }; Returns: SellerProfileRow }
      admin_set_vendor_product_publishing_permission: { Args: { p_seller_id: string; p_enabled: boolean }; Returns: SellerProfileRow }
      admin_decide_marketplace_case: { Args: { p_case_id: string; p_status: string; p_decision: string }; Returns: MarketplaceCaseRow }
      admin_moderate_product: { Args: { p_product_id: string; p_status: ModerationStatus; p_reason?: string | null }; Returns: ProductRow }
      admin_list_vendor_directory_page: { Args: { p_search?: string; p_page?: number; p_page_size?: number }; Returns: { seller_id: string; shop_name: string; contact_email: string | null; phone: string | null; seller_status: string; vendor_locked: boolean; total_products: number; pending_products: number; approved_products: number; rejected_products: number }[] }
      admin_count_vendor_directory: { Args: { p_search?: string }; Returns: number }
      admin_list_products_page: { Args: { p_search?: string; p_seller_id?: string | null; p_moderation_status?: string | null; p_page?: number; p_page_size?: number; p_platform_only?: boolean; p_category_id?: string | null }; Returns: ProductRow[] }
      admin_count_products_page: { Args: { p_search?: string; p_seller_id?: string | null; p_moderation_status?: string | null; p_platform_only?: boolean; p_category_id?: string | null }; Returns: number }
      admin_list_products: { Args: { p_search?: string }; Returns: ProductRow[] }
      admin_get_product_by_id: { Args: { p_product_id: string }; Returns: ProductRow[] }
      admin_customer_summary: { Args: Record<string, never>; Returns: { id: string; full_name: string | null; phone: string | null; avatar_url: string | null; email: string | null; order_count: number; lifetime_value: number; created_at: string; updated_at: string }[] }
      admin_push_customer_summary: { Args: Record<string, never>; Returns: { id: string; full_name: string | null; phone: string | null; avatar_url: string | null; email: string | null; order_count: number; lifetime_value: number; created_at: string; updated_at: string }[] }
      admin_account_suspensions: { Args: Record<string, never>; Returns: { user_id: string; reason: string; suspended_at: string; suspended_by: string }[] }
      admin_update_store_settings: { Args: { p_settings: Json }; Returns: StoreSettingsRow }
      admin_get_jtbazar_food_delivery_settings: { Args: Record<string, never>; Returns: Json }
      admin_update_jtbazar_food_delivery_settings: { Args: { p_hub_lat: number | null; p_hub_lng: number | null; p_radius_km?: number }; Returns: Json }
      list_public_shops: { Args: Record<string, never>; Returns: { id: string; shop_name: string; slug: string; description: string; created_at: string; product_count: number; shop_image_url: string | null }[] }
      seller_resubmit_application: { Args: Record<string, never>; Returns: SellerProfileRow }
    }
    Enums: {
      app_role: AppRole
      publication_status: PublicationStatus
      inventory_movement_type: InventoryMovementType
      order_status: OrderStatus
      payment_method: PaymentMethod
      payment_status: PaymentStatus
      notification_kind: NotificationKind
      seller_status: SellerStatus
    }
    CompositeTypes: Record<string, never>
  }
}
