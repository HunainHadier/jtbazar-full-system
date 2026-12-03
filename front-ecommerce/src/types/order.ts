import type { Json } from './database'

export interface CheckoutFormValues {
  fullName: string
  phone: string
  email: string
  city: string
  area: string
  address: string
  instructions: string
}

export interface CheckoutLineInput {
  product_id: string
  variant_id: string | null
  quantity: number
  food_configuration?: { selections: Array<{ group_id: string; option_ids: string[] }>; special_instructions?: string }
}

export interface CheckoutExpectedLine extends CheckoutLineInput {
  unit_price?: number | null
}

export interface CheckoutBreakdown {
  item_subtotal: number
  discount_amount: number
  delivery_fee: number
  total: number
  currency: string
  delivery: {
    distance_km: number | null
    delivery_fee: number
    pricing_mode: string
    currency?: string
  }
  lines: Array<{
    product_id: string
    variant_id: string | null
    seller_id: string | null
    suborder_number: string
    quantity: number
    unit_price: number
    gross_line_total: number
    discount: number
    line_total: number
  }>
  suborders: Array<{
    suborder_number: string
    seller_id: string | null
    item_subtotal: number
    discount_amount: number
    delivery_fee_allocated: number
    cod_expected_amount: number
    total: number
    item_count: number
  }>
}

export interface PlaceOrderInput {
  customerName: string
  customerPhone: string
  customerEmail: string | null
  shippingAddress: Json
  addressId?: string
  items: CheckoutLineInput[]
  expectedLines?: CheckoutExpectedLine[]
  idempotencyKey: string
  customerNote: string | null
  deliveryLat: number | null
  deliveryLng: number | null
  deliveryLocationName: string | null
  deliveryLocationCapturedAt: string | null
  deliveryQuoteToken?: string | null
  couponCode?: string | null
}

export interface PlacedOrder {
  orderId: string
  orderNumber: string
  subtotal: number
  discountAmount: number
  deliveryFee: number
  total: number
  isNewOrder?: boolean
  breakdown?: CheckoutBreakdown
}

export type OrderStatus =
  | 'pending'
  | 'pending_confirmation'
  | 'confirmed'
  | 'processing'
  | 'ready_for_dispatch'
  | 'out_for_delivery'
  | 'shipped'
  | 'partially_delivered'
  | 'delivered'
  | 'partially_cancelled'
  | 'cancelled'
  | 'failed'
  | 'returned'

export interface OrderRecord {
  id: string
  order_number: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  shipping_address_snapshot: Json
  customer_note: string | null
  currency: string
  subtotal: number
  delivery_fee: number
  discount_amount: number
  total: number
  order_status: OrderStatus
  payment_method: string
  payment_status: string
  delivery_lat: number | null
  delivery_lng: number | null
  delivery_location_name: string | null
  delivery_location_captured_at: string | null
  expected_delivery_date: string | null
  delivery_window_start: string | null
  delivery_window_end: string | null
  delivery_note: string | null
  delivery_timing_confirmed_at: string | null
  created_at: string
  updated_at: string
  pricing_breakdown?: CheckoutBreakdown | null
  items?: OrderItemRecord[]
}

export interface OrderItemRecord {
  id: string
  order_id: string
  product_id: string | null
  product_image_url: string | null
  variant_id: string | null
  seller_id: string | null
  seller_name_snapshot: string | null
  product_name_snapshot: string
  sku_snapshot: string | null
  variant_snapshot: Json
  product_snapshot: Json
  quantity: number
  unit_price: number
  line_total: number
  vendor_fulfillment_status: string
  delivery_status: string | null
}

export interface SuborderRecord {
  id?: string
  order_id?: string
  suborder_number: string
  seller_id: string | null
  seller_name_snapshot?: string | null
  owner_type?: string | null
  owner_key?: string | null
  status?: string | null
  fulfillment_status?: string | null
  acceptance_status?: string | null
  accepted_at?: string | null
  acceptance_note?: string | null
  decline_reason?: string | null
  subtotal?: number
  item_subtotal?: number
  discount_amount?: number
  delivery_fee_allocated?: number
  cod_expected_amount?: number
  total: number
  item_count?: number
  created_at?: string
  updated_at?: string
}

export interface OrderTimelineEvent {
  id?: string
  action?: string
  event_type?: string
  type?: string
  status?: string | null
  title?: string
  label?: string
  description?: string | null
  note?: string | null
  reason?: string | null
  actor_type?: string | null
  created_at: string
}

export interface CancellationRequestRecord {
  id: string
  order_id: string
  reason: string
  status: string
  items: Json | null
  admin_note?: string | null
  decision_note?: string | null
  created_at: string
  updated_at?: string
}

export interface StockReportRecord {
  id: string
  order_id?: string
  order_item_id: string
  product_id?: string | null
  product_name?: string | null
  sku?: string | null
  quantity: number
  reason: string
  status: string
  customer_decision: string | null
  decision_note: string | null
  replacement_product_id: string | null
  replacement_variant_id: string | null
  replacement_quantity: number | null
  replacement_unit_price: number | null
  restock_eta: string | null
  created_at?: string
  updated_at?: string
}

export interface OrderManagementItem extends OrderItemRecord {
  remaining_quantity: number
  cancelled_quantity: number
  gross_line_total: number
  discount_amount: number
  suborder_id?: string | null
  suborder_number?: string | null
  suborder?: SuborderRecord | null
  can_cancel: boolean
  stock_report?: StockReportRecord | null
  stock_report_id?: string | null
  stock_report_status?: string | null
  stock_report_reason?: string | null
  stock_report_quantity?: number | null
  stock_report_customer_decision?: string | null
  restock_eta?: string | null
}

export interface CustomerConfirmationRecord {
  status: string
  confirmed_at?: string | null
  note?: string | null
}

export interface PlatformTakeoverRecord {
  id: string
  order_item_id: string
  from_suborder_id?: string | null
  to_suborder_id?: string | null
  quantity: number
  reason: string
  source_reference: string
  source_product_id: string | null
  source_variant_id?: string | null
  sourcing_cost: number
  original_unit_price: number
  approved_unit_price: number
  margin: number
  specification_changed: boolean
  price_changed: boolean
  customer_approval_required: boolean
  status: string
  customer_decision_note?: string | null
  customer_decided_at?: string | null
  created_at?: string
  completed_at?: string | null
}

export interface OrderManagementDetail {
  order: OrderRecord
  suborders: SuborderRecord[]
  items: OrderManagementItem[]
  timeline: OrderTimelineEvent[]
  cancellation_requests: CancellationRequestRecord[]
  stock_reports: StockReportRecord[]
  customer_confirmation?: CustomerConfirmationRecord | null
  platform_takeovers: PlatformTakeoverRecord[]
}

export interface PlatformTakeoverDecisionInput {
  decision: 'approve' | 'decline'
  note?: string
  idempotency_key?: string
}

export interface PlatformTakeoverDecisionResponse {
  replayed: boolean
  takeover: {
    id: string
    status: string
    customer_decision_note?: string | null
    customer_decided_at?: string | null
    completed_at?: string | null
  }
}

export interface CancelOrderLineInput {
  order_item_id: string
  quantity?: number
}

export interface CancelOrderInput {
  reason?: string
  items?: CancelOrderLineInput[]
  idempotency_key?: string
}

export interface CancelledOrderLine {
  order_item_id: string
  quantity: number
  [key: string]: unknown
}

export interface CancelOrderResponse {
  cancelled: boolean
  replayed: boolean
  parent_status: string
  cancelled_lines: CancelledOrderLine[]
  totals?: {
    subtotal?: number
    discount_amount?: number
    delivery_fee?: number
    total?: number
    [key: string]: unknown
  } | null
}

export interface CancellationRequestInput {
  reason: string
  items?: CancelOrderLineInput[]
  idempotency_key?: string
}

export interface CancellationRequestResponse {
  replayed: boolean
  request: CancellationRequestRecord
}

export interface ReplacementQuote {
  product_id: string
  variant_id: string | null
  product_name: string
  sku: string | null
  unit_price: number
  currency: string
}

export type StockReportDecision = 'remove' | 'replace' | 'wait' | 'cancel_all'

export interface StockReportDecisionInput {
  decision: StockReportDecision
  note?: string
  quantity?: number
  replacement_product_id?: string
  replacement_variant_id?: string
  approved_unit_price?: number
  accept_price_change?: boolean
  restock_eta?: string
  idempotency_key?: string
}

export interface StockReportDecisionResponse {
  report?: StockReportRecord | null
  stock_report?: StockReportRecord | null
  order?: OrderRecord | null
  cancelled?: boolean
  replayed?: boolean
  parent_status?: string
}

export interface MarketplaceCaseRecord {
  id: string
  order_id: string
  order_item_id: string | null
  buyer_id: string
  seller_id: string | null
  case_type: 'return' | 'refund' | 'complaint'
  status: string
  reason: string
  evidence_path: string | null
  seller_response: string | null
  admin_decision: string | null
  created_at: string
  updated_at: string
  order_number?: string
  product_name?: string | null
  product_sku?: string | null
  product_variant?: Json | null
  product_quantity?: number | null
  product_unit_price?: number | null
  product_line_total?: number | null
  product_image_url?: string | null
  evidence_url?: string | null
}

export interface NotificationRecord {
  id: string
  kind: string
  title: string
  body: string
  related_order_id: string | null
  link_url?: string | null
  read_at: string | null
  created_at: string
  audience?: 'customer' | 'vendor' | 'admin'
}
