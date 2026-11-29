-- JTBazar production catalog schema snapshot (DDL only; no row data or auth credentials).

-- Not a canonical pg_dump. Review dependencies and restore in a disposable database first.

CREATE SCHEMA IF NOT EXISTS private;

CREATE EXTENSION IF NOT EXISTS pg_stat_statements WITH SCHEMA extensions;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA public;

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE TYPE public.app_role AS ENUM ('customer', 'admin', 'vendor');

CREATE TYPE public.inventory_movement_type AS ENUM ('initial', 'sale', 'restock', 'adjustment', 'return', 'correction');

CREATE TYPE public.notification_kind AS ENUM ('order', 'account', 'store');

CREATE TYPE public.order_status AS ENUM ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'partially_delivered');

CREATE TYPE public.payment_method AS ENUM ('unconfirmed', 'cod', 'card', 'bank_transfer');

CREATE TYPE public.payment_status AS ENUM ('pending', 'authorized', 'paid', 'failed', 'partially_refunded', 'refunded');

CREATE TYPE public.publication_status AS ENUM ('draft', 'published', 'archived');

CREATE TYPE public.seller_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');

CREATE SEQUENCE IF NOT EXISTS public.manual_order_number_seq INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE TABLE IF NOT EXISTS private.vendor_cnic_retention_queue (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  seller_profile_id uuid,
  user_id uuid NOT NULL,
  cnic_front_path text,
  cnic_back_path text,
  reason text NOT NULL,
  scheduled_for timestamp with time zone NOT NULL,
  next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  last_error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  completed_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.account_suspensions (
  user_id uuid NOT NULL,
  reason text NOT NULL,
  suspended_by uuid NOT NULL,
  suspended_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.admin_order_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  created_by uuid DEFAULT auth.uid() NOT NULL,
  note text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.admin_refund_records (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  case_id uuid,
  order_id uuid NOT NULL,
  order_item_id uuid,
  buyer_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL,
  currency text DEFAULT 'PKR'::text NOT NULL,
  method text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  reference text,
  admin_note text NOT NULL,
  created_by uuid NOT NULL,
  completed_by uuid,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.buyer_complaints (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  order_item_id uuid,
  buyer_id uuid NOT NULL,
  seller_id uuid,
  case_type text DEFAULT 'complaint'::text NOT NULL,
  reason text NOT NULL,
  description text NOT NULL,
  evidence_urls text[] DEFAULT '{}'::text[] NOT NULL,
  seller_response text,
  seller_responded_at timestamp with time zone,
  admin_decision text,
  admin_notes text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  status text DEFAULT 'open'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  variant_id uuid,
  quantity integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  parent_id uuid,
  name text NOT NULL,
  slug text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  eyebrow text,
  image_url text,
  is_active boolean DEFAULT false NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  seo_title text,
  seo_description text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_coming_soon boolean DEFAULT false NOT NULL,
  is_food_category boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.commission_settings (
  singleton boolean DEFAULT true NOT NULL,
  default_percent numeric(6,2) DEFAULT 0 NOT NULL,
  category_rates jsonb DEFAULT '{}'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  recipient_name text NOT NULL,
  phone text NOT NULL,
  address_line_1 text NOT NULL,
  address_line_2 text,
  city text NOT NULL,
  province text,
  postal_code text,
  delivery_instructions text,
  is_default boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  location_label text,
  latitude double precision,
  longitude double precision
);

CREATE TABLE IF NOT EXISTS public.customer_driver_access (
  user_id uuid NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  enabled_by uuid,
  enabled_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.customer_support_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_id uuid NOT NULL,
  sender_id uuid NOT NULL,
  sender_role text NOT NULL,
  message text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.customer_support_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  requester_name text NOT NULL,
  requester_email text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  admin_response text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.delivery_batch_items (
  batch_id uuid NOT NULL,
  order_item_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.delivery_batch_orders (
  batch_id uuid NOT NULL,
  order_id uuid NOT NULL,
  fee_allocated numeric(12,2) DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.delivery_batches (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  batch_number text DEFAULT ('DL-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12))) NOT NULL,
  customer_id uuid,
  customer_phone text NOT NULL,
  status text DEFAULT 'scheduled'::text NOT NULL,
  delivery_fee numeric(12,2) DEFAULT 0 NOT NULL,
  fee_adjustment_reason text,
  expected_delivery_date date,
  delivery_window_start time without time zone,
  delivery_window_end time without time zone,
  delivery_note text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.delivery_pricing_settings (
  singleton boolean DEFAULT true NOT NULL,
  origin_lat numeric,
  origin_lng numeric,
  origin_address text,
  slabs jsonb DEFAULT '[]'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.driver_applications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  vehicle_type text,
  status text DEFAULT 'pending'::text NOT NULL,
  admin_note text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  current_address text,
  cnic_front_path text,
  cnic_back_path text,
  vehicle_plate_image_path text,
  company_name text,
  current_lat double precision,
  current_lng double precision
);

CREATE TABLE IF NOT EXISTS public.driver_assignment_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  assignment_id uuid NOT NULL,
  order_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  assigned_by uuid,
  event_type text NOT NULL,
  assignment_status text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.driver_assignments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  assigned_by uuid NOT NULL,
  assigned_at timestamp with time zone DEFAULT now() NOT NULL,
  picked_up_at timestamp with time zone,
  delivered_at timestamp with time zone,
  status text DEFAULT 'assigned'::text NOT NULL,
  failed_reason text,
  failed_note text,
  delivery_proof_path text,
  delivery_otp_hash text,
  delivery_otp_expires_at timestamp with time zone,
  delivery_otp_verified_at timestamp with time zone,
  cod_collected_amount numeric(12,2),
  cod_collected_at timestamp with time zone,
  cash_reconciled_amount numeric(12,2),
  cash_reconciled_at timestamp with time zone,
  cash_reconciled_by uuid,
  delivery_otp_attempts integer DEFAULT 0 NOT NULL,
  cash_reconciliation_note text,
  delivery_batch_id uuid
);

CREATE TABLE IF NOT EXISTS public.driver_delivery_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  assignment_id uuid NOT NULL,
  order_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  event_type text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.email_notification_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  event_key text NOT NULL,
  event_type text NOT NULL,
  entity_id uuid NOT NULL,
  recipient_email text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  sent_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.homepage_heroes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  subtitle text,
  cta_text text,
  cta_destination text,
  image_url text NOT NULL,
  mobile_image_url text,
  image_alt_text text,
  status text DEFAULT 'published'::text NOT NULL,
  display_order integer DEFAULT 0 NOT NULL,
  start_date timestamp with time zone,
  end_date timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  variant_id uuid,
  quantity_delta integer NOT NULL,
  movement_type inventory_movement_type NOT NULL,
  reference_id uuid,
  note text,
  actor_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.jtbazar_food_delivery_settings (
  singleton boolean DEFAULT true NOT NULL,
  hub_lat numeric,
  hub_lng numeric,
  radius_km numeric DEFAULT 5 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.manual_order_delivery_otp_secrets (
  assignment_id uuid NOT NULL,
  manual_order_id uuid NOT NULL,
  otp_code text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.manual_order_driver_assignment_items (
  assignment_id uuid NOT NULL,
  manual_order_item_id uuid NOT NULL,
  cod_due_amount numeric(14,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS public.manual_order_driver_assignment_updates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  assignment_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  event_type text DEFAULT 'updated'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.manual_order_driver_assignments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  manual_order_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  assigned_by uuid NOT NULL,
  status text DEFAULT 'assigned'::text NOT NULL,
  cod_due_amount numeric(14,2) DEFAULT 0 NOT NULL,
  cod_collected_amount numeric(14,2),
  cod_collected_at timestamp with time zone,
  picked_up_at timestamp with time zone,
  delivered_at timestamp with time zone,
  failed_reason text,
  failed_note text,
  delivery_proof_path text,
  cash_reconciled_amount numeric(14,2),
  cash_reconciled_at timestamp with time zone,
  cash_reconciled_by uuid,
  assigned_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  delivery_otp_hash text,
  delivery_otp_expires_at timestamp with time zone,
  delivery_otp_verified_at timestamp with time zone,
  delivery_otp_attempts integer DEFAULT 0 NOT NULL,
  cash_reconciliation_note text
);

CREATE TABLE IF NOT EXISTS public.manual_order_driver_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  assignment_id uuid NOT NULL,
  manual_order_id uuid NOT NULL,
  driver_user_id uuid NOT NULL,
  event_type text NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.manual_order_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  manual_order_id uuid NOT NULL,
  product_id uuid,
  seller_id uuid,
  product_name_snapshot text NOT NULL,
  seller_name_snapshot text,
  sku_snapshot text,
  variant_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric(14,2) NOT NULL,
  line_total numeric(14,2) GENERATED ALWAYS AS (((quantity)::numeric * unit_price)) STORED,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  vendor_approval_status text DEFAULT 'not_required'::text NOT NULL,
  delivery_readiness_status text DEFAULT 'ready'::text NOT NULL,
  vendor_approved_by uuid,
  vendor_approved_at timestamp with time zone,
  vendor_approval_note text
);

CREATE TABLE IF NOT EXISTS public.manual_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  manual_order_number text NOT NULL,
  source text NOT NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_email text,
  shipping_address text NOT NULL,
  customer_note text,
  external_reference text,
  currency text DEFAULT 'PKR'::text NOT NULL,
  subtotal numeric(14,2) DEFAULT 0 NOT NULL,
  delivery_fee numeric(14,2) DEFAULT 0 NOT NULL,
  discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
  total numeric(14,2) DEFAULT 0 NOT NULL,
  payment_method text NOT NULL,
  payment_status text DEFAULT 'unpaid'::text NOT NULL,
  paid_amount numeric(14,2) DEFAULT 0 NOT NULL,
  order_status text DEFAULT 'pending'::text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.marketplace_cases (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  order_item_id uuid,
  buyer_id uuid NOT NULL,
  seller_id uuid,
  case_type text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  reason text NOT NULL,
  evidence_path text,
  seller_response text,
  admin_decision text,
  decided_by uuid,
  decided_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  source text DEFAULT 'storefront'::text NOT NULL,
  subscribed_at timestamp with time zone DEFAULT now() NOT NULL,
  unsubscribed_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  kind notification_kind DEFAULT 'store'::notification_kind NOT NULL,
  title text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  related_order_id uuid,
  read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  audience text DEFAULT 'customer'::text NOT NULL,
  image_url text,
  link_url text
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  product_id uuid,
  variant_id uuid,
  product_name_snapshot text NOT NULL,
  sku_snapshot text,
  variant_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
  product_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric(12,2) NOT NULL,
  line_total numeric(14,2) GENERATED ALWAYS AS ((unit_price * (quantity)::numeric)) STORED,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  seller_id uuid,
  seller_name_snapshot text,
  vendor_fulfillment_status text DEFAULT 'pending'::text NOT NULL,
  tracking_number text,
  tracking_url text,
  vendor_note text,
  vendor_updated_at timestamp with time zone,
  collected_amount numeric(12,2),
  collected_at timestamp with time zone,
  delivery_status text DEFAULT 'pending'::text NOT NULL,
  vendor_base_price_snapshot numeric(12,2),
  commission_percent_snapshot numeric(6,2),
  commission_amount_snapshot numeric(12,2),
  stock_unavailable_at timestamp with time zone,
  stock_arranged_deadline_at timestamp with time zone,
  stock_unavailable_note text
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_number text DEFAULT ('PL-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12))) NOT NULL,
  customer_id uuid,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_email text,
  shipping_address_snapshot jsonb NOT NULL,
  customer_note text,
  currency text DEFAULT 'PKR'::text NOT NULL,
  subtotal numeric(16,2) NOT NULL,
  delivery_fee numeric(16,2) DEFAULT 0 NOT NULL,
  discount_amount numeric(16,2) DEFAULT 0 NOT NULL,
  total numeric(16,2) GENERATED ALWAYS AS (((subtotal + delivery_fee) - discount_amount)) STORED,
  order_status order_status DEFAULT 'pending'::order_status NOT NULL,
  payment_method payment_method DEFAULT 'unconfirmed'::payment_method NOT NULL,
  payment_status payment_status DEFAULT 'pending'::payment_status NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  delivery_lat numeric(10,7),
  delivery_lng numeric(10,7),
  delivery_location_name text,
  delivery_location_captured_at timestamp with time zone,
  idempotency_key text,
  confirmation_status text DEFAULT 'pending'::text NOT NULL,
  confirmed_at timestamp with time zone,
  confirmed_by uuid,
  confirmation_note text,
  expected_delivery_date date,
  delivery_window_start time without time zone,
  delivery_window_end time without time zone,
  delivery_note text,
  delivery_timing_confirmed_at timestamp with time zone,
  delivery_timing_confirmed_by uuid,
  delivered_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  provider text NOT NULL,
  provider_reference text,
  amount numeric(12,2) NOT NULL,
  currency text DEFAULT 'PKR'::text NOT NULL,
  status payment_status DEFAULT 'pending'::payment_status NOT NULL,
  safe_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_campaign_items (
  campaign_id uuid NOT NULL,
  product_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_campaigns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  campaign_type text NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  display_title text NOT NULL,
  description text,
  discount_percent numeric(5,2) DEFAULT 0 NOT NULL,
  buy_quantity integer DEFAULT 1 NOT NULL,
  get_quantity integer DEFAULT 1 NOT NULL,
  bundle_price numeric(12,2),
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_deletion_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  requested_by uuid NOT NULL,
  reason text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  admin_note text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  image_url text,
  storage_path text,
  alt_text text DEFAULT ''::text NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  is_primary boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_inventory (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  variant_id uuid,
  quantity integer DEFAULT 0 NOT NULL,
  low_stock_threshold integer,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  order_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  rating integer NOT NULL,
  title text,
  comment text,
  status text DEFAULT 'approved'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  option_label text NOT NULL,
  option_value text NOT NULL,
  sku text,
  price_override numeric(12,2),
  attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  image_url text
);

CREATE TABLE IF NOT EXISTS public.product_videos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  video_url text NOT NULL,
  storage_path text NOT NULL,
  duration_seconds integer NOT NULL,
  file_size_bytes bigint NOT NULL,
  mime_type text NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  category_id uuid,
  name text NOT NULL,
  slug text NOT NULL,
  sku text,
  short_description text DEFAULT ''::text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  price numeric(12,2) NOT NULL,
  currency text DEFAULT 'PKR'::text NOT NULL,
  specifications jsonb DEFAULT '[]'::jsonb NOT NULL,
  publication_status publication_status DEFAULT 'draft'::publication_status NOT NULL,
  is_featured boolean DEFAULT false NOT NULL,
  track_inventory boolean DEFAULT true NOT NULL,
  weight_grams integer,
  dimensions jsonb DEFAULT '{}'::jsonb NOT NULL,
  seo_title text,
  seo_description text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  seller_id uuid,
  moderation_status text DEFAULT 'approved'::text NOT NULL,
  moderated_by uuid,
  moderated_at timestamp with time zone,
  moderation_reason text,
  supplier_cost numeric(12,2),
  fulfillment_expense numeric(12,2) DEFAULT 0 NOT NULL,
  minimum_profit numeric(12,2) DEFAULT 0 NOT NULL,
  cost_updated_at timestamp with time zone,
  stock_verification_status text DEFAULT 'unverified'::text NOT NULL,
  is_daily_item boolean DEFAULT false NOT NULL,
  daily_available_quantity integer DEFAULT 0 NOT NULL,
  daily_minimum_quantity integer DEFAULT 1 NOT NULL,
  daily_available_on date,
  vendor_hidden boolean DEFAULT false NOT NULL,
  vendor_hidden_at timestamp with time zone,
  food_selling_unit text,
  food_quantity_increment integer,
  food_minimum_quantity integer,
  food_unit_price numeric(12,2),
  discount_percent numeric(5,2) DEFAULT 0 NOT NULL,
  daily_status text DEFAULT 'available'::text NOT NULL,
  food_product_type text,
  food_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  vendor_base_price numeric(12,2) NOT NULL,
  commission_percent numeric(6,2) DEFAULT 0 NOT NULL,
  commission_amount numeric(12,2) DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  full_name text,
  phone text,
  avatar_url text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.promotions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  description text,
  banner_image_url text,
  cta_text text,
  cta_destination text,
  is_platform_wide boolean DEFAULT true NOT NULL,
  seller_id uuid,
  status text DEFAULT 'approved'::text NOT NULL,
  rejection_reason text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  display_position text DEFAULT 'hero_banner'::text,
  priority integer DEFAULT 0 NOT NULL,
  coupon_code text,
  discount_percent numeric(5,2),
  start_date timestamp with time zone,
  end_date timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  banner_image_urls text[] DEFAULT '{}'::text[] NOT NULL,
  target_platform text DEFAULT 'both'::text NOT NULL,
  campaign_type text DEFAULT 'banner'::text NOT NULL,
  show_on_launch boolean DEFAULT false NOT NULL,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.seller_profiles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  shop_name text NOT NULL,
  slug text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  contact_email text,
  status seller_status DEFAULT 'pending'::seller_status NOT NULL,
  rejection_reason text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  phone text,
  document_path text,
  shop_image_url text,
  shop_lat numeric(9,6),
  shop_lng numeric(9,6),
  shop_location_label text DEFAULT ''::text NOT NULL,
  show_shop_on_map boolean DEFAULT false NOT NULL,
  minimum_order_value numeric(12,2) DEFAULT 0 NOT NULL,
  shop_is_open boolean DEFAULT true NOT NULL,
  preparation_minutes integer DEFAULT 30 NOT NULL,
  current_address text,
  complete_address text,
  vendor_locked boolean DEFAULT false NOT NULL,
  vendor_locked_at timestamp with time zone,
  vendor_locked_by uuid,
  vendor_lock_reason text,
  vendor_type text,
  owner_full_name text,
  cnic_number text,
  cnic_front_path text,
  cnic_back_path text,
  shop_location_text text,
  shop_hours jsonb DEFAULT '{"friday": {"end": "22:00", "open": true, "start": "09:00"}, "monday": {"end": "22:00", "open": true, "start": "09:00"}, "sunday": {"end": "22:00", "open": false, "start": "09:00"}, "tuesday": {"end": "22:00", "open": true, "start": "09:00"}, "saturday": {"end": "23:00", "open": true, "start": "10:00"}, "thursday": {"end": "22:00", "open": true, "start": "09:00"}, "wednesday": {"end": "22:00", "open": true, "start": "09:00"}}'::jsonb NOT NULL,
  business_type text DEFAULT 'individual_seller'::text NOT NULL,
  allow_product_publishing_without_review boolean DEFAULT false NOT NULL,
  commission_enabled boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS public.seller_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  seller_id uuid NOT NULL,
  order_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  rating integer NOT NULL,
  comment text,
  status text DEFAULT 'approved'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  id text DEFAULT 'default'::text NOT NULL,
  store_name text DEFAULT 'Meridion Marketplace'::text NOT NULL,
  support_email text,
  support_phone text,
  support_whatsapp text,
  delivery_fee numeric(12,2) DEFAULT 250 NOT NULL,
  cod_enabled boolean DEFAULT true NOT NULL,
  return_window_days integer DEFAULT 7 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  free_delivery_enabled boolean DEFAULT false NOT NULL,
  additional_delivery_fee numeric(12,2) DEFAULT 0 NOT NULL,
  marketplace_hours jsonb DEFAULT '{"friday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}, "monday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}, "sunday": {"open": "07:00", "close": "03:00", "enabled": true, "close_day_offset": 1}, "tuesday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}, "saturday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}, "thursday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}, "wednesday": {"open": "07:00", "close": "00:00", "enabled": true, "close_day_offset": 1}}'::jsonb NOT NULL,
  driver_system_enabled boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_id uuid NOT NULL,
  sender_id uuid NOT NULL,
  sender_role text NOT NULL,
  message text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  seller_id uuid NOT NULL,
  created_by uuid NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  admin_response text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.user_push_tokens (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  token text NOT NULL,
  platform text NOT NULL,
  device_label text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid NOT NULL,
  role app_role NOT NULL,
  assigned_at timestamp with time zone DEFAULT now() NOT NULL,
  assigned_by uuid
);

CREATE TABLE IF NOT EXISTS public.vendor_order_pickups (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  status text DEFAULT 'awaiting_vendor'::text NOT NULL,
  ready_at timestamp with time zone,
  picked_up_at timestamp with time zone,
  vendor_note text,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.vendor_settlement_batches (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  seller_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL,
  currency text DEFAULT 'PKR'::text NOT NULL,
  method text NOT NULL,
  reference text,
  admin_note text NOT NULL,
  status text DEFAULT 'paid'::text NOT NULL,
  created_by uuid NOT NULL,
  paid_at timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.vendor_settlement_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  batch_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  order_item_id uuid NOT NULL,
  order_id uuid NOT NULL,
  product_name_snapshot text NOT NULL,
  quantity integer NOT NULL,
  gross_amount numeric(12,2) NOT NULL,
  commission_amount numeric(12,2) NOT NULL,
  payout_amount numeric(12,2) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  variant_id uuid,
  added_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE products ADD CONSTRAINT products_specifications_check CHECK (jsonb_typeof(specifications) = 'array'::text);

ALTER TABLE products ADD CONSTRAINT products_weight_grams_check CHECK (weight_grams IS NULL OR weight_grams >= 0);

ALTER TABLE products ADD CONSTRAINT products_dimensions_check CHECK (jsonb_typeof(dimensions) = 'object'::text);

ALTER TABLE products ADD CONSTRAINT products_pkey PRIMARY KEY (id);

ALTER TABLE products ADD CONSTRAINT products_slug_key UNIQUE (slug);

ALTER TABLE products ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;

ALTER TABLE product_variants ADD CONSTRAINT product_variants_sort_order_check CHECK (sort_order >= 0);

ALTER TABLE profiles ADD CONSTRAINT profiles_full_name_check CHECK (full_name IS NULL OR char_length(btrim(full_name)) >= 1 AND char_length(btrim(full_name)) <= 150);

ALTER TABLE profiles ADD CONSTRAINT profiles_phone_check CHECK (phone IS NULL OR char_length(btrim(phone)) >= 7 AND char_length(btrim(phone)) <= 32);

ALTER TABLE profiles ADD CONSTRAINT profiles_avatar_url_check CHECK (avatar_url IS NULL OR avatar_url ~ '^https://'::text);

ALTER TABLE profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_id, role);

ALTER TABLE user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE user_roles ADD CONSTRAINT user_roles_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE product_images ADD CONSTRAINT product_images_image_url_check CHECK (image_url IS NULL OR image_url ~ '^https://'::text);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);

ALTER TABLE categories ADD CONSTRAINT categories_name_check CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 160);

ALTER TABLE categories ADD CONSTRAINT categories_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text);

ALTER TABLE categories ADD CONSTRAINT categories_image_url_check CHECK (image_url IS NULL OR image_url ~ '^https://'::text);

ALTER TABLE categories ADD CONSTRAINT categories_sort_order_check CHECK (sort_order >= 0);

ALTER TABLE categories ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE categories ADD CONSTRAINT categories_slug_key UNIQUE (slug);

ALTER TABLE categories ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL;

ALTER TABLE products ADD CONSTRAINT products_name_check CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 240);

ALTER TABLE products ADD CONSTRAINT products_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text);

ALTER TABLE products ADD CONSTRAINT products_price_check CHECK (price >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_currency_check CHECK (currency ~ '^[A-Z]{3}$'::text);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_id_product_id_key UNIQUE (id, product_id);

ALTER TABLE product_images ADD CONSTRAINT product_images_storage_path_check CHECK (storage_path IS NULL OR storage_path !~ '^/'::text AND storage_path !~ '(^|/)\.\.?(/|$)'::text);

ALTER TABLE product_images ADD CONSTRAINT product_images_sort_order_check CHECK (sort_order >= 0);

ALTER TABLE product_images ADD CONSTRAINT product_images_single_source_check CHECK ((image_url IS NOT NULL) <> (storage_path IS NOT NULL));

ALTER TABLE product_images ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);

ALTER TABLE product_images ADD CONSTRAINT product_images_product_id_sort_order_key UNIQUE (product_id, sort_order);

ALTER TABLE product_images ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_variants ADD CONSTRAINT product_variants_option_label_check CHECK (char_length(btrim(option_label)) >= 1 AND char_length(btrim(option_label)) <= 80);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_option_value_check CHECK (char_length(btrim(option_value)) >= 1 AND char_length(btrim(option_value)) <= 120);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_price_override_check CHECK (price_override IS NULL OR price_override >= 0::numeric);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_attributes_check CHECK (jsonb_typeof(attributes) = 'object'::text);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_product_id_option_label_option_value_key UNIQUE (product_id, option_label, option_value);

ALTER TABLE product_variants ADD CONSTRAINT product_variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_inventory ADD CONSTRAINT product_inventory_quantity_check CHECK (quantity >= 0);

ALTER TABLE product_inventory ADD CONSTRAINT product_inventory_low_stock_threshold_check CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0);

ALTER TABLE product_inventory ADD CONSTRAINT product_inventory_pkey PRIMARY KEY (id);

ALTER TABLE product_inventory ADD CONSTRAINT product_inventory_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;

ALTER TABLE product_inventory ADD CONSTRAINT product_inventory_variant_product_fk FOREIGN KEY (variant_id, product_id) REFERENCES product_variants(id, product_id) ON DELETE CASCADE;

ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_quantity_delta_check CHECK (quantity_delta <> 0);

ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);

ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;

ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;

ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_recipient_name_check CHECK (char_length(btrim(recipient_name)) >= 1 AND char_length(btrim(recipient_name)) <= 150);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_phone_check CHECK (char_length(btrim(phone)) >= 7 AND char_length(btrim(phone)) <= 32);

ALTER TABLE orders ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);

ALTER TABLE orders ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_address_line_1_check CHECK (char_length(btrim(address_line_1)) >= 3 AND char_length(btrim(address_line_1)) <= 240);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_address_line_2_check CHECK (address_line_2 IS NULL OR char_length(address_line_2) <= 240);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_city_check CHECK (char_length(btrim(city)) >= 1 AND char_length(btrim(city)) <= 120);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_delivery_instructions_check CHECK (delivery_instructions IS NULL OR char_length(delivery_instructions) <= 500);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_pkey PRIMARY KEY (id);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE wishlist_items ADD CONSTRAINT wishlist_items_pkey PRIMARY KEY (id);

ALTER TABLE wishlist_items ADD CONSTRAINT wishlist_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE wishlist_items ADD CONSTRAINT wishlist_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE wishlist_items ADD CONSTRAINT wishlist_variant_product_fk FOREIGN KEY (variant_id, product_id) REFERENCES product_variants(id, product_id) ON DELETE CASCADE;

ALTER TABLE orders ADD CONSTRAINT orders_check CHECK (discount_amount >= 0::numeric AND discount_amount <= (subtotal + delivery_fee));

ALTER TABLE orders ADD CONSTRAINT orders_customer_name_check CHECK (char_length(btrim(customer_name)) >= 1 AND char_length(btrim(customer_name)) <= 150);

ALTER TABLE orders ADD CONSTRAINT orders_customer_phone_check CHECK (char_length(btrim(customer_phone)) >= 7 AND char_length(btrim(customer_phone)) <= 32);

ALTER TABLE orders ADD CONSTRAINT orders_customer_email_check CHECK (customer_email IS NULL OR customer_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text);

ALTER TABLE orders ADD CONSTRAINT orders_shipping_address_snapshot_check CHECK (jsonb_typeof(shipping_address_snapshot) = 'object'::text);

ALTER TABLE orders ADD CONSTRAINT orders_customer_note_check CHECK (customer_note IS NULL OR char_length(customer_note) <= 1000);

ALTER TABLE orders ADD CONSTRAINT orders_currency_check CHECK (currency ~ '^[A-Z]{3}$'::text);

ALTER TABLE orders ADD CONSTRAINT orders_subtotal_check CHECK (subtotal >= 0::numeric);

ALTER TABLE orders ADD CONSTRAINT orders_delivery_fee_check CHECK (delivery_fee >= 0::numeric);

ALTER TABLE orders ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE order_items ADD CONSTRAINT order_items_variant_snapshot_check CHECK (jsonb_typeof(variant_snapshot) = 'object'::text);

ALTER TABLE order_items ADD CONSTRAINT order_items_product_snapshot_check CHECK (jsonb_typeof(product_snapshot) = 'object'::text);

ALTER TABLE order_items ADD CONSTRAINT order_items_quantity_check CHECK (quantity >= 1 AND quantity <= 99);

ALTER TABLE order_items ADD CONSTRAINT order_items_unit_price_check CHECK (unit_price >= 0::numeric);

ALTER TABLE order_items ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);

ALTER TABLE order_items ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE order_items ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

ALTER TABLE order_items ADD CONSTRAINT order_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL;

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_provider_check CHECK (char_length(btrim(provider)) >= 1 AND char_length(btrim(provider)) <= 80);

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_amount_check CHECK (amount >= 0::numeric);

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_currency_check CHECK (currency ~ '^[A-Z]{3}$'::text);

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_safe_metadata_check CHECK (jsonb_typeof(safe_metadata) = 'object'::text);

ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_pkey PRIMARY KEY (id);

ALTER TABLE admin_order_notes ADD CONSTRAINT admin_order_notes_note_check CHECK (char_length(btrim(note)) >= 1 AND char_length(btrim(note)) <= 4000);

ALTER TABLE admin_order_notes ADD CONSTRAINT admin_order_notes_pkey PRIMARY KEY (id);

ALTER TABLE admin_order_notes ADD CONSTRAINT admin_order_notes_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE admin_order_notes ADD CONSTRAINT admin_order_notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE notifications ADD CONSTRAINT notifications_title_check CHECK (char_length(btrim(title)) >= 1 AND char_length(btrim(title)) <= 180);

ALTER TABLE notifications ADD CONSTRAINT notifications_body_check CHECK (char_length(body) <= 2000);

ALTER TABLE notifications ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE notifications ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE notifications ADD CONSTRAINT notifications_related_order_id_fkey FOREIGN KEY (related_order_id) REFERENCES orders(id) ON DELETE SET NULL;

ALTER TABLE admin_audit_logs ADD CONSTRAINT admin_audit_logs_entity_check CHECK (char_length(btrim(entity)) >= 1 AND char_length(btrim(entity)) <= 80);

ALTER TABLE admin_audit_logs ADD CONSTRAINT admin_audit_logs_details_check CHECK (jsonb_typeof(details) = 'object'::text);

ALTER TABLE admin_audit_logs ADD CONSTRAINT admin_audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE admin_audit_logs ADD CONSTRAINT admin_audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_shop_name_check CHECK (char_length(btrim(shop_name)) >= 2 AND char_length(btrim(shop_name)) <= 160);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_description_check CHECK (char_length(description) <= 2000);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_contact_email_check CHECK (contact_email IS NULL OR contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_rejection_reason_check CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 1000);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_pkey PRIMARY KEY (id);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_user_id_key UNIQUE (user_id);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_slug_key UNIQUE (slug);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE products ADD CONSTRAINT products_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_minimum_order_value_nonnegative CHECK (minimum_order_value >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_moderation_status_check CHECK (moderation_status = ANY (ARRAY['pending_review'::text, 'approved'::text, 'rejected'::text, 'hidden'::text, 'archived'::text]));

ALTER TABLE products ADD CONSTRAINT products_moderated_by_fkey FOREIGN KEY (moderated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE products ADD CONSTRAINT products_moderation_reason_check CHECK (moderation_reason IS NULL OR char_length(moderation_reason) <= 1000);

ALTER TABLE products ADD CONSTRAINT products_supplier_cost_check CHECK (supplier_cost IS NULL OR supplier_cost >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_fulfillment_expense_check CHECK (fulfillment_expense >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_minimum_profit_check CHECK (minimum_profit >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_stock_verification_status_check CHECK (stock_verification_status = ANY (ARRAY['unverified'::text, 'verified'::text, 'stale'::text, 'paused'::text]));

ALTER TABLE order_items ADD CONSTRAINT order_items_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL;

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_evidence_path_check CHECK (evidence_path IS NULL OR evidence_path !~ '^/'::text AND evidence_path !~ '(^|/)\.\.?(/|$)'::text);

ALTER TABLE order_items ADD CONSTRAINT order_items_vendor_fulfillment_status_check CHECK (vendor_fulfillment_status = ANY (ARRAY['pending'::text, 'accepted'::text, 'processing'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text]));

ALTER TABLE order_items ADD CONSTRAINT order_items_tracking_url_check CHECK (tracking_url IS NULL OR tracking_url ~ '^https://'::text);

ALTER TABLE order_items ADD CONSTRAINT order_items_vendor_note_check CHECK (vendor_note IS NULL OR char_length(vendor_note) <= 1000);

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_case_type_check CHECK (case_type = ANY (ARRAY['return'::text, 'refund'::text, 'complaint'::text]));

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_status_check CHECK (status = ANY (ARRAY['open'::text, 'seller_responded'::text, 'under_review'::text, 'approved'::text, 'rejected'::text, 'resolved'::text]));

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_reason_check CHECK (char_length(btrim(reason)) >= 3 AND char_length(btrim(reason)) <= 2000);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_order_id_product_id_buyer_id_key UNIQUE (order_id, product_id, buyer_id);

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_seller_response_check CHECK (seller_response IS NULL OR char_length(seller_response) <= 2000);

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_admin_decision_check CHECK (admin_decision IS NULL OR char_length(admin_decision) <= 2000);

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_pkey PRIMARY KEY (id);

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT;

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE SET NULL;

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL;

ALTER TABLE marketplace_cases ADD CONSTRAINT marketplace_cases_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE homepage_heroes ADD CONSTRAINT homepage_heroes_title_check CHECK (char_length(btrim(title)) > 0);

ALTER TABLE homepage_heroes ADD CONSTRAINT homepage_heroes_status_check CHECK (status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text]));

ALTER TABLE homepage_heroes ADD CONSTRAINT homepage_heroes_pkey PRIMARY KEY (id);

ALTER TABLE homepage_heroes ADD CONSTRAINT homepage_heroes_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE promotions ADD CONSTRAINT promotions_title_check CHECK (char_length(btrim(title)) > 0);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE promotions ADD CONSTRAINT promotions_status_check CHECK (status = ANY (ARRAY['draft'::text, 'pending_review'::text, 'approved'::text, 'rejected'::text, 'hidden'::text, 'archived'::text]));

ALTER TABLE promotions ADD CONSTRAINT promotions_discount_percent_check CHECK (discount_percent IS NULL OR discount_percent >= 0::numeric AND discount_percent <= 100::numeric);

ALTER TABLE promotions ADD CONSTRAINT promotions_pkey PRIMARY KEY (id);

ALTER TABLE promotions ADD CONSTRAINT promotions_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE;

ALTER TABLE promotions ADD CONSTRAINT promotions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_case_type_check CHECK (case_type = ANY (ARRAY['return'::text, 'refund'::text, 'complaint'::text, 'damaged'::text, 'wrong_item'::text]));

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_rating_check CHECK (rating >= 1 AND rating <= 5);

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_status_check CHECK (status = ANY (ARRAY['open'::text, 'seller_responded'::text, 'under_review'::text, 'approved'::text, 'rejected'::text, 'resolved'::text]));

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_pkey PRIMARY KEY (id);

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE;

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL;

ALTER TABLE buyer_complaints ADD CONSTRAINT buyer_complaints_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE orders ADD CONSTRAINT orders_delivery_lat_check CHECK (delivery_lat IS NULL OR delivery_lat >= '-90'::integer::numeric AND delivery_lat <= 90::numeric);

ALTER TABLE orders ADD CONSTRAINT orders_delivery_lng_check CHECK (delivery_lng IS NULL OR delivery_lng >= '-180'::integer::numeric AND delivery_lng <= 180::numeric);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_id_check CHECK (id = 'default'::text);

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_comment_check CHECK (char_length(btrim(comment)) <= 2000);

ALTER TABLE jtbazar_food_delivery_settings ADD CONSTRAINT jtbazar_food_delivery_settings_pkey PRIMARY KEY (singleton);

ALTER TABLE customer_driver_access ADD CONSTRAINT customer_driver_access_pkey PRIMARY KEY (user_id);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_store_name_check CHECK (char_length(btrim(store_name)) >= 1 AND char_length(btrim(store_name)) <= 160);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_support_email_check CHECK (support_email IS NULL OR support_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_delivery_fee_check CHECK (delivery_fee >= 0::numeric);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_return_window_days_check CHECK (return_window_days >= 0);

ALTER TABLE store_settings ADD CONSTRAINT store_settings_pkey PRIMARY KEY (id);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_rating_check CHECK (rating >= 1 AND rating <= 5);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_title_check CHECK (char_length(btrim(title)) <= 120);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_comment_check CHECK (char_length(btrim(comment)) <= 2000);

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]));

ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_pkey PRIMARY KEY (id);

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]));

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_pkey PRIMARY KEY (id);

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_order_id_seller_id_buyer_id_key UNIQUE (order_id, seller_id, buyer_id);

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE;

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE seller_reviews ADD CONSTRAINT seller_reviews_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE newsletter_subscribers ADD CONSTRAINT newsletter_subscribers_email_check CHECK (email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text);

ALTER TABLE newsletter_subscribers ADD CONSTRAINT newsletter_subscribers_source_check CHECK (char_length(source) <= 80);

ALTER TABLE newsletter_subscribers ADD CONSTRAINT newsletter_subscribers_pkey PRIMARY KEY (id);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_phone_check CHECK (phone IS NULL OR char_length(btrim(phone)) >= 7 AND char_length(btrim(phone)) <= 32);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_document_path_check CHECK (document_path IS NULL OR document_path !~ '^/'::text AND document_path !~ '(^|/)\.\.?(/|$)'::text);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_admin_response_check CHECK (admin_response IS NULL OR char_length(admin_response) <= 4000);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_pkey PRIMARY KEY (id);

ALTER TABLE orders ADD CONSTRAINT orders_idempotency_key_check CHECK (idempotency_key IS NULL OR char_length(idempotency_key) >= 8 AND char_length(idempotency_key) <= 120);

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_subject_check CHECK (char_length(btrim(subject)) >= 3 AND char_length(btrim(subject)) <= 180);

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_message_check CHECK (char_length(btrim(message)) >= 3 AND char_length(btrim(message)) <= 4000);

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_status_check CHECK (status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text]));

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_admin_response_check CHECK (admin_response IS NULL OR char_length(admin_response) <= 4000);

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_pkey PRIMARY KEY (id);

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE;

ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE customer_driver_access ADD CONSTRAINT customer_driver_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_shop_location_pair_check CHECK ((shop_lat IS NULL) = (shop_lng IS NULL));

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_shop_location_range_check CHECK (shop_lat IS NULL OR shop_lat >= '-90'::integer::numeric AND shop_lat <= 90::numeric AND shop_lng >= '-180'::integer::numeric AND shop_lng <= 180::numeric);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_shop_map_opt_in_check CHECK (NOT show_shop_on_map OR shop_lat IS NOT NULL AND shop_lng IS NOT NULL AND char_length(btrim(shop_location_label)) >= 2 AND char_length(btrim(shop_location_label)) <= 120);

ALTER TABLE account_suspensions ADD CONSTRAINT account_suspensions_reason_check CHECK (char_length(btrim(reason)) >= 5 AND char_length(btrim(reason)) <= 1000);

ALTER TABLE account_suspensions ADD CONSTRAINT account_suspensions_pkey PRIMARY KEY (user_id);

ALTER TABLE account_suspensions ADD CONSTRAINT account_suspensions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE account_suspensions ADD CONSTRAINT account_suspensions_suspended_by_fkey FOREIGN KEY (suspended_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_requester_name_check CHECK (char_length(btrim(requester_name)) >= 1 AND char_length(btrim(requester_name)) <= 120);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_requester_email_check CHECK (char_length(btrim(requester_email)) >= 3 AND char_length(btrim(requester_email)) <= 254);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_subject_check CHECK (char_length(btrim(subject)) >= 3 AND char_length(btrim(subject)) <= 180);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_message_check CHECK (char_length(btrim(message)) >= 10 AND char_length(btrim(message)) <= 4000);

ALTER TABLE customer_support_tickets ADD CONSTRAINT customer_support_tickets_status_check CHECK (status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text]));

ALTER TABLE email_notification_events ADD CONSTRAINT email_notification_events_pkey PRIMARY KEY (id);

ALTER TABLE email_notification_events ADD CONSTRAINT email_notification_events_event_key_key UNIQUE (event_key);

ALTER TABLE customer_driver_access ADD CONSTRAINT customer_driver_access_enabled_by_fkey FOREIGN KEY (enabled_by) REFERENCES auth.users(id);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_source_check CHECK (source = ANY (ARRAY['whatsapp'::text, 'instagram'::text, 'facebook'::text, 'phone'::text, 'walk_in'::text, 'other'::text]));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_customer_name_check CHECK (char_length(btrim(customer_name)) >= 1 AND char_length(btrim(customer_name)) <= 150);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_customer_phone_check CHECK (char_length(btrim(customer_phone)) >= 7 AND char_length(btrim(customer_phone)) <= 32);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_customer_email_check CHECK (customer_email IS NULL OR customer_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_shipping_address_check CHECK (char_length(btrim(shipping_address)) >= 1 AND char_length(btrim(shipping_address)) <= 2000);

ALTER TABLE products ADD CONSTRAINT products_daily_minimum_positive CHECK (daily_minimum_quantity >= 1);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_customer_note_check CHECK (customer_note IS NULL OR char_length(customer_note) <= 2000);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_external_reference_check CHECK (external_reference IS NULL OR char_length(external_reference) <= 200);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_currency_check CHECK (currency ~ '^[A-Z]{3}$'::text);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_subtotal_check CHECK (subtotal >= 0::numeric);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_delivery_fee_check CHECK (delivery_fee >= 0::numeric);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_check CHECK (discount_amount >= 0::numeric AND discount_amount <= (subtotal + delivery_fee));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_check1 CHECK (total = (subtotal + delivery_fee - discount_amount));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_payment_method_check CHECK (payment_method = ANY (ARRAY['cod'::text, 'bank_transfer'::text, 'card'::text, 'cash'::text, 'other'::text]));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_payment_status_check CHECK (payment_status = ANY (ARRAY['unpaid'::text, 'partially_paid'::text, 'paid'::text]));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_check2 CHECK (paid_amount >= 0::numeric AND paid_amount <= total);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_order_status_check CHECK (order_status = ANY (ARRAY['pending'::text, 'processing'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text]));

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_check3 CHECK (payment_status = 'unpaid'::text AND paid_amount = 0::numeric OR payment_status = 'partially_paid'::text AND paid_amount > 0::numeric AND paid_amount < total OR payment_status = 'paid'::text AND paid_amount = total);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_pkey PRIMARY KEY (id);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_manual_order_number_key UNIQUE (manual_order_number);

ALTER TABLE manual_orders ADD CONSTRAINT manual_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_product_name_snapshot_check CHECK (char_length(btrim(product_name_snapshot)) >= 1 AND char_length(btrim(product_name_snapshot)) <= 200);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_seller_name_snapshot_check CHECK (seller_name_snapshot IS NULL OR char_length(seller_name_snapshot) <= 150);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_sku_snapshot_check CHECK (sku_snapshot IS NULL OR char_length(sku_snapshot) <= 100);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_variant_snapshot_check CHECK (jsonb_typeof(variant_snapshot) = 'object'::text);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_quantity_check CHECK (quantity >= 1 AND quantity <= 999);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_unit_price_check CHECK (unit_price >= 0::numeric);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_pkey PRIMARY KEY (id);

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_manual_order_id_fkey FOREIGN KEY (manual_order_id) REFERENCES manual_orders(id) ON DELETE CASCADE;

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL;

ALTER TABLE cart_items ADD CONSTRAINT cart_items_quantity_check CHECK (quantity >= 1 AND quantity <= 99);

ALTER TABLE cart_items ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);

ALTER TABLE cart_items ADD CONSTRAINT cart_items_user_product_variant_unique UNIQUE NULLS NOT DISTINCT (user_id, product_id, variant_id);

ALTER TABLE cart_items ADD CONSTRAINT cart_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE cart_items ADD CONSTRAINT cart_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE cart_items ADD CONSTRAINT cart_items_variant_product_fk FOREIGN KEY (variant_id, product_id) REFERENCES product_variants(id, product_id) ON DELETE CASCADE;

ALTER TABLE products ADD CONSTRAINT products_daily_quantity_nonnegative CHECK (daily_available_quantity >= 0);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_preparation_minutes_valid CHECK (preparation_minutes >= 0 AND preparation_minutes <= 1440);

ALTER TABLE orders ADD CONSTRAINT orders_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES auth.users(id);

ALTER TABLE orders ADD CONSTRAINT orders_confirmation_status_valid CHECK (confirmation_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'not_reachable'::text, 'cancelled'::text]));

ALTER TABLE vendor_order_pickups ADD CONSTRAINT vendor_order_pickups_status_check CHECK (status = ANY (ARRAY['awaiting_vendor'::text, 'ready_for_pickup'::text, 'picked_up'::text, 'cancelled'::text]));

ALTER TABLE vendor_order_pickups ADD CONSTRAINT vendor_order_pickups_pkey PRIMARY KEY (id);

ALTER TABLE vendor_order_pickups ADD CONSTRAINT vendor_order_pickups_order_id_seller_id_key UNIQUE (order_id, seller_id);

ALTER TABLE vendor_order_pickups ADD CONSTRAINT vendor_order_pickups_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE vendor_order_pickups ADD CONSTRAINT vendor_order_pickups_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE RESTRICT;

ALTER TABLE order_items ADD CONSTRAINT order_items_enforce_vendor_minimum_order_value TRIGGER DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE products ADD CONSTRAINT products_food_selling_unit_check CHECK (food_selling_unit IS NULL OR (food_selling_unit = ANY (ARRAY['kg'::text, 'g'::text, 'l'::text, 'ml'::text, 'piece'::text, 'dozen'::text, 'pack'::text])));

ALTER TABLE products ADD CONSTRAINT products_food_quantity_increment_check CHECK (food_quantity_increment IS NULL OR food_quantity_increment > 0);

ALTER TABLE products ADD CONSTRAINT products_food_minimum_quantity_check CHECK (food_minimum_quantity IS NULL OR food_minimum_quantity > 0);

ALTER TABLE products ADD CONSTRAINT products_food_unit_fields_consistent_check CHECK (food_selling_unit IS NULL AND food_quantity_increment IS NULL AND food_minimum_quantity IS NULL OR food_selling_unit IS NOT NULL AND food_quantity_increment IS NOT NULL AND food_minimum_quantity IS NOT NULL);

ALTER TABLE products ADD CONSTRAINT products_food_unit_price_nonnegative CHECK (food_unit_price IS NULL OR food_unit_price >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_food_fields_complete_check CHECK (food_selling_unit IS NULL AND food_unit_price IS NULL AND food_quantity_increment IS NULL AND food_minimum_quantity IS NULL OR food_selling_unit IS NOT NULL AND food_unit_price IS NOT NULL AND food_quantity_increment IS NOT NULL AND food_minimum_quantity IS NOT NULL);

ALTER TABLE products ADD CONSTRAINT products_discount_percent_range_check CHECK (discount_percent >= 0::numeric AND discount_percent <= 100::numeric);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_shop_name_required CHECK (status = 'rejected'::seller_status OR shop_name IS NOT NULL AND char_length(btrim(shop_name)) >= 2) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_slug_required CHECK (status = 'rejected'::seller_status OR slug IS NOT NULL AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_description_required CHECK (status = 'rejected'::seller_status OR description IS NOT NULL AND char_length(btrim(description)) >= 10) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_email_required CHECK (status = 'rejected'::seller_status OR contact_email IS NOT NULL AND contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'::text) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_phone_required CHECK (status = 'rejected'::seller_status OR phone IS NOT NULL AND phone ~ '^(03[0-9]{9}|[+]923[0-9]{9})$'::text) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_current_address_required CHECK (status = 'rejected'::seller_status OR current_address IS NOT NULL AND char_length(btrim(current_address)) >= 3) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_complete_address_required CHECK (status = 'rejected'::seller_status OR complete_address IS NOT NULL AND char_length(btrim(complete_address)) >= 10) NOT VALID;

ALTER TABLE seller_profiles ADD CONSTRAINT seller_application_document_required CHECK (status = 'rejected'::seller_status OR document_path IS NOT NULL AND char_length(btrim(document_path)) > 0) NOT VALID;

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_reason_check CHECK (char_length(btrim(reason)) >= 3 AND char_length(btrim(reason)) <= 1000);

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]));

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_pkey PRIMARY KEY (id);

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE RESTRICT;

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE product_deletion_requests ADD CONSTRAINT product_deletion_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE products ADD CONSTRAINT products_daily_status_check CHECK (daily_status = ANY (ARRAY['available'::text, 'not_today'::text, 'coming_soon'::text]));

ALTER TABLE jtbazar_food_delivery_settings ADD CONSTRAINT jtbazar_food_delivery_settings_singleton_check CHECK (singleton = true);

ALTER TABLE jtbazar_food_delivery_settings ADD CONSTRAINT jtbazar_food_delivery_settings_radius_km_check CHECK (radius_km > 0::numeric AND radius_km <= 50::numeric);

ALTER TABLE jtbazar_food_delivery_settings ADD CONSTRAINT jtbazar_food_hub_coordinates_pair CHECK (hub_lat IS NULL AND hub_lng IS NULL OR hub_lat >= '-90'::integer::numeric AND hub_lat <= 90::numeric AND hub_lng >= '-180'::integer::numeric AND hub_lng <= 180::numeric);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_vendor_locked_by_fkey FOREIGN KEY (vendor_locked_by) REFERENCES auth.users(id);

ALTER TABLE orders ADD CONSTRAINT orders_delivery_timing_confirmed_by_fkey FOREIGN KEY (delivery_timing_confirmed_by) REFERENCES auth.users(id);

ALTER TABLE orders ADD CONSTRAINT orders_delivery_window_valid CHECK (expected_delivery_date IS NULL AND delivery_window_start IS NULL AND delivery_window_end IS NULL OR expected_delivery_date IS NOT NULL AND delivery_window_start IS NOT NULL AND delivery_window_end IS NOT NULL AND delivery_window_end > delivery_window_start);

ALTER TABLE products ADD CONSTRAINT products_food_metadata_object CHECK (jsonb_typeof(food_metadata) = 'object'::text);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_vendor_type_check CHECK (vendor_type IS NULL OR (vendor_type = ANY (ARRAY['individual_seller'::text, 'registered_business'::text, 'sole_proprietor'::text, 'partnership'::text, 'company'::text])));

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_pending_requires_document_check CHECK (status <> 'pending'::seller_status OR document_path IS NOT NULL AND cnic_front_path IS NOT NULL AND cnic_back_path IS NOT NULL);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_pending_identity_location_check CHECK (status <> 'pending'::seller_status OR vendor_type IS NOT NULL AND length(btrim(COALESCE(owner_full_name, ''::text))) >= 3 AND cnic_number ~ '^[0-9]{13}$'::text AND length(btrim(COALESCE(shop_location_text, ''::text))) >= 10 AND shop_lat IS NOT NULL AND shop_lng IS NOT NULL AND shop_lat >= '-90'::integer::numeric AND shop_lat <= 90::numeric AND shop_lng >= '-180'::integer::numeric AND shop_lng <= 180::numeric) NOT VALID;

ALTER TABLE store_settings ADD CONSTRAINT store_settings_additional_delivery_fee_check CHECK (additional_delivery_fee >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_commission_amount_nonnegative CHECK (commission_amount >= 0::numeric);

ALTER TABLE order_items ADD CONSTRAINT order_items_delivery_status_check CHECK (delivery_status = ANY (ARRAY['pending'::text, 'ready'::text, 'delivered'::text]));

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_status_check CHECK (status = ANY (ARRAY['scheduled'::text, 'in_transit'::text, 'delivered'::text, 'cancelled'::text]));

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_delivery_fee_check CHECK (delivery_fee >= 0::numeric);

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_window_valid CHECK (expected_delivery_date IS NULL AND delivery_window_start IS NULL AND delivery_window_end IS NULL OR expected_delivery_date IS NOT NULL AND delivery_window_start IS NOT NULL AND delivery_window_end IS NOT NULL AND delivery_window_end > delivery_window_start);

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_pkey PRIMARY KEY (id);

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_batch_number_key UNIQUE (batch_number);

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE delivery_batches ADD CONSTRAINT delivery_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE delivery_batch_orders ADD CONSTRAINT delivery_batch_orders_fee_allocated_check CHECK (fee_allocated >= 0::numeric);

ALTER TABLE delivery_batch_orders ADD CONSTRAINT delivery_batch_orders_pkey PRIMARY KEY (batch_id, order_id);

ALTER TABLE delivery_batch_orders ADD CONSTRAINT delivery_batch_orders_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES delivery_batches(id) ON DELETE CASCADE;

ALTER TABLE delivery_batch_orders ADD CONSTRAINT delivery_batch_orders_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE delivery_batch_items ADD CONSTRAINT delivery_batch_items_pkey PRIMARY KEY (batch_id, order_item_id);

ALTER TABLE delivery_batch_items ADD CONSTRAINT delivery_batch_items_order_item_id_key UNIQUE (order_item_id);

ALTER TABLE delivery_batch_items ADD CONSTRAINT delivery_batch_items_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES delivery_batches(id) ON DELETE CASCADE;

ALTER TABLE delivery_batch_items ADD CONSTRAINT delivery_batch_items_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE;

ALTER TABLE promotions ADD CONSTRAINT promotions_target_platform_check CHECK (target_platform = ANY (ARRAY['website'::text, 'android'::text, 'both'::text]));

ALTER TABLE promotions ADD CONSTRAINT promotions_campaign_type_check CHECK (campaign_type = ANY (ARRAY['banner'::text, 'popup'::text]));

ALTER TABLE user_push_tokens ADD CONSTRAINT user_push_tokens_platform_check CHECK (platform = ANY (ARRAY['web'::text, 'android'::text]));

ALTER TABLE user_push_tokens ADD CONSTRAINT user_push_tokens_pkey PRIMARY KEY (id);

ALTER TABLE user_push_tokens ADD CONSTRAINT user_push_tokens_token_key UNIQUE (token);

ALTER TABLE user_push_tokens ADD CONSTRAINT user_push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_name_check CHECK (char_length(btrim(name)) >= 2 AND char_length(btrim(name)) <= 120);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_campaign_type_check CHECK (campaign_type = ANY (ARRAY['flash_sale'::text, 'bogo'::text, 'bundle'::text, 'seasonal'::text, 'custom'::text]));

ALTER TABLE commission_settings ADD CONSTRAINT commission_settings_singleton_check CHECK (singleton);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_status_check CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'paused'::text, 'archived'::text]));

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_display_title_check CHECK (char_length(btrim(display_title)) >= 2 AND char_length(btrim(display_title)) <= 120);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_discount_percent_check CHECK (discount_percent >= 0::numeric AND discount_percent <= 90::numeric);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_buy_quantity_check CHECK (buy_quantity >= 1 AND buy_quantity <= 99);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_get_quantity_check CHECK (get_quantity >= 1 AND get_quantity <= 99);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_bundle_price_check CHECK (bundle_price IS NULL OR bundle_price >= 0::numeric);

ALTER TABLE driver_delivery_events ADD CONSTRAINT driver_delivery_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE driver_delivery_events ADD CONSTRAINT driver_delivery_events_driver_user_id_fkey FOREIGN KEY (driver_user_id) REFERENCES auth.users(id);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_check CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_check1 CHECK (campaign_type <> 'bundle'::text OR bundle_price IS NOT NULL);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_check2 CHECK (campaign_type <> 'bogo'::text OR buy_quantity >= 1 AND get_quantity >= 1);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_pkey PRIMARY KEY (id);

ALTER TABLE product_campaigns ADD CONSTRAINT product_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE product_campaign_items ADD CONSTRAINT product_campaign_items_pkey PRIMARY KEY (campaign_id, product_id);

ALTER TABLE product_campaign_items ADD CONSTRAINT product_campaign_items_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES product_campaigns(id) ON DELETE CASCADE;

ALTER TABLE product_campaign_items ADD CONSTRAINT product_campaign_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE products ADD CONSTRAINT products_vendor_base_price_nonnegative CHECK (vendor_base_price >= 0::numeric);

ALTER TABLE products ADD CONSTRAINT products_commission_percent_range CHECK (commission_percent >= 0::numeric AND commission_percent <= 100::numeric);

ALTER TABLE commission_settings ADD CONSTRAINT commission_settings_default_percent_check CHECK (default_percent >= 0::numeric AND default_percent <= 100::numeric);

ALTER TABLE commission_settings ADD CONSTRAINT commission_settings_category_rates_check CHECK (jsonb_typeof(category_rates) = 'object'::text);

ALTER TABLE commission_settings ADD CONSTRAINT commission_settings_pkey PRIMARY KEY (singleton);

ALTER TABLE commission_settings ADD CONSTRAINT commission_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_sender_role_check CHECK (sender_role = ANY (ARRAY['seller'::text, 'admin'::text]));

ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_message_check CHECK (char_length(btrim(message)) >= 1 AND char_length(btrim(message)) <= 4000);

ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_pkey PRIMARY KEY (id);

ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE;

ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE customer_support_messages ADD CONSTRAINT customer_support_messages_sender_role_check CHECK (sender_role = ANY (ARRAY['customer'::text, 'admin'::text]));

ALTER TABLE manual_order_driver_assignment_items ADD CONSTRAINT manual_order_driver_assignment_items_cod_due_amount_check CHECK (cod_due_amount >= 0::numeric);

ALTER TABLE customer_support_messages ADD CONSTRAINT customer_support_messages_message_check CHECK (char_length(btrim(message)) >= 1 AND char_length(btrim(message)) <= 4000);

ALTER TABLE customer_support_messages ADD CONSTRAINT customer_support_messages_pkey PRIMARY KEY (id);

ALTER TABLE customer_support_messages ADD CONSTRAINT customer_support_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES customer_support_tickets(id) ON DELETE CASCADE;

ALTER TABLE customer_support_messages ADD CONSTRAINT customer_support_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE driver_applications ADD CONSTRAINT driver_applications_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'suspended'::text]));

ALTER TABLE driver_applications ADD CONSTRAINT driver_applications_pkey PRIMARY KEY (id);

ALTER TABLE driver_applications ADD CONSTRAINT driver_applications_user_id_key UNIQUE (user_id);

ALTER TABLE driver_applications ADD CONSTRAINT driver_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE driver_applications ADD CONSTRAINT driver_applications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_pkey PRIMARY KEY (id);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_driver_user_id_fkey FOREIGN KEY (driver_user_id) REFERENCES auth.users(id);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id);

ALTER TABLE driver_delivery_events ADD CONSTRAINT driver_delivery_events_pkey PRIMARY KEY (id);

ALTER TABLE driver_delivery_events ADD CONSTRAINT driver_delivery_events_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES driver_assignments(id) ON DELETE CASCADE;

ALTER TABLE driver_assignment_history ADD CONSTRAINT driver_assignment_history_event_type_check CHECK (event_type = ANY (ARRAY['assigned'::text, 'reassigned'::text, 'cancelled'::text, 'picked_up'::text, 'delivered'::text]));

ALTER TABLE driver_assignment_history ADD CONSTRAINT driver_assignment_history_pkey PRIMARY KEY (id);

ALTER TABLE notifications ADD CONSTRAINT notifications_audience_check CHECK (audience = ANY (ARRAY['customer'::text, 'vendor'::text, 'admin'::text, 'driver'::text]));

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_coordinates_pair_check CHECK (latitude IS NULL AND longitude IS NULL OR latitude >= '-90'::integer::double precision AND latitude <= 90::double precision AND longitude >= '-180'::integer::double precision AND longitude <= 180::double precision);

ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_location_label_length_check CHECK (location_label IS NULL OR char_length(btrim(location_label)) >= 1 AND char_length(btrim(location_label)) <= 60);

ALTER TABLE manual_order_driver_assignment_items ADD CONSTRAINT manual_order_driver_assignment_items_pkey PRIMARY KEY (assignment_id, manual_order_item_id);

ALTER TABLE manual_order_driver_assignment_items ADD CONSTRAINT manual_order_driver_assignment_items_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES manual_order_driver_assignments(id) ON DELETE CASCADE;

ALTER TABLE manual_order_driver_assignment_items ADD CONSTRAINT manual_order_driver_assignment_items_manual_order_item_id_fkey FOREIGN KEY (manual_order_item_id) REFERENCES manual_order_items(id) ON DELETE RESTRICT;

ALTER TABLE product_videos ADD CONSTRAINT product_videos_mime_type_check CHECK (mime_type = ANY (ARRAY['video/mp4'::text, 'video/webm'::text, 'video/quicktime'::text]));

ALTER TABLE product_videos ADD CONSTRAINT product_videos_pkey PRIMARY KEY (id);

ALTER TABLE product_videos ADD CONSTRAINT product_videos_storage_path_key UNIQUE (storage_path);

ALTER TABLE product_videos ADD CONSTRAINT product_videos_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

ALTER TABLE product_videos ADD CONSTRAINT product_videos_file_size_bytes_check CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520);

ALTER TABLE product_videos ADD CONSTRAINT product_videos_duration_seconds_check CHECK (duration_seconds >= 10 AND duration_seconds <= 60);

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_amount_check CHECK (amount > 0::numeric);

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_currency_check CHECK (currency = 'PKR'::text);

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_method_check CHECK (method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'wallet'::text, 'card_gateway'::text, 'other'::text]));

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_status_check CHECK (status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text, 'cancelled'::text]));

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_admin_note_check CHECK (char_length(btrim(admin_note)) >= 3 AND char_length(btrim(admin_note)) <= 2000);

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_pkey PRIMARY KEY (id);

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_case_id_fkey FOREIGN KEY (case_id) REFERENCES marketplace_cases(id) ON DELETE RESTRICT;

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT;

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE RESTRICT;

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE admin_refund_records ADD CONSTRAINT admin_refund_records_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_amount_check CHECK (amount > 0::numeric);

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_currency_check CHECK (currency = 'PKR'::text);

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_method_check CHECK (method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'wallet'::text, 'other'::text]));

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_cash_reconciled_by_fkey FOREIGN KEY (cash_reconciled_by) REFERENCES auth.users(id);

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_admin_note_check CHECK (char_length(btrim(admin_note)) >= 3 AND char_length(btrim(admin_note)) <= 2000);

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_status_check CHECK (status = ANY (ARRAY['paid'::text, 'reversed'::text]));

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_pkey PRIMARY KEY (id);

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_batches ADD CONSTRAINT vendor_settlement_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_quantity_check CHECK (quantity > 0);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_gross_amount_check CHECK (gross_amount >= 0::numeric);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_commission_amount_check CHECK (commission_amount >= 0::numeric);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_payout_amount_check CHECK (payout_amount > 0::numeric);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_pkey PRIMARY KEY (id);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_order_item_id_key UNIQUE (order_item_id);

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES vendor_settlement_batches(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE RESTRICT;

ALTER TABLE vendor_settlement_items ADD CONSTRAINT vendor_settlement_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT;

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_status_check CHECK (status = ANY (ARRAY['assigned'::text, 'picked_up'::text, 'delivered'::text, 'cancelled'::text, 'failed'::text]));

ALTER TABLE driver_delivery_events ADD CONSTRAINT driver_delivery_events_event_type_check CHECK (event_type = ANY (ARRAY['picked_up'::text, 'delivered'::text, 'failed'::text, 'otp_verified'::text, 'proof_uploaded'::text, 'cod_collected'::text, 'cash_reconciled'::text]));

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_failed_reason_check CHECK (failed_reason IS NULL OR (failed_reason = ANY (ARRAY['customer_unavailable'::text, 'address_issue'::text, 'customer_refused'::text, 'delivery_failed'::text])));

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_cod_amount_check CHECK (cod_collected_amount IS NULL OR cod_collected_amount >= 0::numeric);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_reconciled_amount_check CHECK (cash_reconciled_amount IS NULL OR cash_reconciled_amount >= 0::numeric);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_otp_attempts_check CHECK (delivery_otp_attempts >= 0 AND delivery_otp_attempts <= 5);

ALTER TABLE driver_assignments ADD CONSTRAINT driver_assignments_delivery_batch_id_fkey FOREIGN KEY (delivery_batch_id) REFERENCES delivery_batches(id) ON DELETE SET NULL;

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_vendor_approval_status_check CHECK (vendor_approval_status = ANY (ARRAY['not_required'::text, 'pending'::text, 'approved'::text, 'rejected'::text]));

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_delivery_readiness_status_check CHECK (delivery_readiness_status = ANY (ARRAY['not_ready'::text, 'ready'::text, 'assigned'::text, 'picked_up'::text, 'delivered'::text, 'failed'::text]));

ALTER TABLE manual_order_items ADD CONSTRAINT manual_order_items_vendor_approved_by_fkey FOREIGN KEY (vendor_approved_by) REFERENCES auth.users(id);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_status_check CHECK (status = ANY (ARRAY['assigned'::text, 'picked_up'::text, 'delivered'::text, 'failed'::text, 'cancelled'::text]));

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_cod_due_amount_check CHECK (cod_due_amount >= 0::numeric);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_cod_collected_amount_check CHECK (cod_collected_amount IS NULL OR cod_collected_amount >= 0::numeric);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_pkey PRIMARY KEY (id);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_manual_order_id_fkey FOREIGN KEY (manual_order_id) REFERENCES manual_orders(id) ON DELETE CASCADE;

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_driver_user_id_fkey FOREIGN KEY (driver_user_id) REFERENCES auth.users(id);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_cash_reconciled_by_fkey FOREIGN KEY (cash_reconciled_by) REFERENCES auth.users(id);

ALTER TABLE manual_order_driver_assignments ADD CONSTRAINT manual_order_driver_assignments_delivery_otp_attempts_check CHECK (delivery_otp_attempts >= 0 AND delivery_otp_attempts <= 5);

ALTER TABLE manual_order_driver_events ADD CONSTRAINT manual_order_driver_events_pkey PRIMARY KEY (id);

ALTER TABLE manual_order_driver_events ADD CONSTRAINT manual_order_driver_events_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES manual_order_driver_assignments(id) ON DELETE CASCADE;

ALTER TABLE manual_order_driver_events ADD CONSTRAINT manual_order_driver_events_manual_order_id_fkey FOREIGN KEY (manual_order_id) REFERENCES manual_orders(id) ON DELETE CASCADE;

ALTER TABLE manual_order_driver_events ADD CONSTRAINT manual_order_driver_events_driver_user_id_fkey FOREIGN KEY (driver_user_id) REFERENCES auth.users(id);

ALTER TABLE manual_order_driver_assignment_updates ADD CONSTRAINT manual_order_driver_assignment_updates_pkey PRIMARY KEY (id);

ALTER TABLE manual_order_driver_assignment_updates ADD CONSTRAINT manual_order_driver_assignment_updates_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES manual_order_driver_assignments(id) ON DELETE CASCADE;

ALTER TABLE manual_order_driver_assignment_updates ADD CONSTRAINT manual_order_driver_assignment_updates_driver_user_id_fkey FOREIGN KEY (driver_user_id) REFERENCES auth.users(id);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_shop_hours_shape_check CHECK (jsonb_typeof(shop_hours) = 'object'::text AND shop_hours ?& ARRAY['monday'::text, 'tuesday'::text, 'wednesday'::text, 'thursday'::text, 'friday'::text, 'saturday'::text, 'sunday'::text] AND ((shop_hours -> 'monday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'monday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'tuesday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'tuesday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'wednesday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'wednesday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'thursday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'thursday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'friday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'friday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'saturday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'saturday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'sunday'::text) ->> 'start'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text AND ((shop_hours -> 'sunday'::text) ->> 'end'::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text);

ALTER TABLE manual_order_delivery_otp_secrets ADD CONSTRAINT manual_order_delivery_otp_secrets_otp_code_check CHECK (otp_code ~ '^[0-9]{6}$'::text);

ALTER TABLE manual_order_delivery_otp_secrets ADD CONSTRAINT manual_order_delivery_otp_secrets_pkey PRIMARY KEY (assignment_id);

ALTER TABLE manual_order_delivery_otp_secrets ADD CONSTRAINT manual_order_delivery_otp_secrets_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES manual_order_driver_assignments(id) ON DELETE CASCADE;

ALTER TABLE manual_order_delivery_otp_secrets ADD CONSTRAINT manual_order_delivery_otp_secrets_manual_order_id_fkey FOREIGN KEY (manual_order_id) REFERENCES manual_orders(id) ON DELETE CASCADE;

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_pricing_settings_singleton_check CHECK (singleton);

ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_business_type_check CHECK (business_type = ANY (ARRAY['individual_seller'::text, 'retail_store'::text, 'restaurant'::text, 'grocery_store'::text, 'bakery'::text, 'cafe'::text]));

ALTER TABLE private.vendor_cnic_retention_queue ADD CONSTRAINT vendor_cnic_retention_queue_reason_check CHECK (reason = ANY (ARRAY['rejected_application'::text, 'account_closed'::text]));

ALTER TABLE private.vendor_cnic_retention_queue ADD CONSTRAINT vendor_cnic_retention_queue_status_check CHECK (status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'cancelled'::text]));

ALTER TABLE private.vendor_cnic_retention_queue ADD CONSTRAINT vendor_cnic_retention_queue_attempts_check CHECK (attempts >= 0);

ALTER TABLE private.vendor_cnic_retention_queue ADD CONSTRAINT vendor_cnic_retention_queue_pkey PRIMARY KEY (id);

ALTER TABLE admin_audit_logs ADD CONSTRAINT admin_audit_logs_action_check CHECK (action = ANY (ARRAY['INSERT'::text, 'UPDATE'::text, 'DELETE'::text, 'VIEW_VENDOR_DOCUMENT'::text]));

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_origin_lat_range CHECK (origin_lat IS NULL OR origin_lat >= '-90'::integer::numeric AND origin_lat <= 90::numeric);

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_origin_lng_range CHECK (origin_lng IS NULL OR origin_lng >= '-180'::integer::numeric AND origin_lng <= 180::numeric);

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_origin_pair CHECK ((origin_lat IS NULL) = (origin_lng IS NULL));

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_slabs_array CHECK (jsonb_typeof(slabs) = 'array'::text);

ALTER TABLE delivery_pricing_settings ADD CONSTRAINT delivery_pricing_settings_pkey PRIMARY KEY (singleton);

ALTER TABLE promotions ADD CONSTRAINT promotions_display_position_check CHECK (display_position IS NULL OR (display_position = ANY (ARRAY['hero_banner'::text, 'top_promo'::text, 'category_feature'::text, 'product_strip'::text, 'offer_section'::text, 'seller_banner'::text, 'app_download_banner'::text])));

CREATE INDEX notifications_user_created_idx ON public.notifications USING btree (user_id, created_at DESC);

CREATE INDEX product_campaign_items_product_idx ON public.product_campaign_items USING btree (product_id);

CREATE INDEX products_food_selling_unit_idx ON public.products USING btree (food_selling_unit) WHERE (food_selling_unit IS NOT NULL);

CREATE INDEX manual_order_driver_assignment_updates_driver_idx ON public.manual_order_driver_assignment_updates USING btree (driver_user_id, created_at DESC);

CREATE INDEX buyer_complaints_buyer_complaints_order_id_fkey_idx ON public.buyer_complaints USING btree (order_id);

CREATE INDEX idx_product_variants_product_active_sort ON public.product_variants USING btree (product_id, sort_order) WHERE (is_active = true);

CREATE INDEX products_category_id_idx ON public.products USING btree (category_id);

CREATE INDEX products_seller_id_fk_idx ON public.products USING btree (seller_id);

CREATE INDEX product_videos_product_created_idx ON public.product_videos USING btree (product_id, created_at DESC);

CREATE INDEX product_deletion_requests_product_deletion_requests_requested_b ON public.product_deletion_requests USING btree (requested_by);

CREATE UNIQUE INDEX driver_assignments_order_batch_uidx ON public.driver_assignments USING btree (order_id, delivery_batch_id) WHERE (delivery_batch_id IS NOT NULL);

CREATE INDEX admin_order_notes_order_created_idx ON public.admin_order_notes USING btree (order_id, created_at DESC);

CREATE UNIQUE INDEX product_deletion_requests_one_pending_per_product ON public.product_deletion_requests USING btree (product_id) WHERE (status = 'pending'::text);

CREATE INDEX buyer_complaints_buyer_complaints_seller_id_fkey_idx ON public.buyer_complaints USING btree (seller_id);

CREATE INDEX seller_profiles_status_idx ON public.seller_profiles USING btree (status, created_at DESC);

CREATE INDEX idx_products_published_created_at ON public.products USING btree (created_at DESC, id DESC) WHERE ((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (vendor_hidden = false));

CREATE INDEX inventory_movements_actor_id_idx ON public.inventory_movements USING btree (actor_id);

CREATE INDEX delivery_batches_delivery_batches_created_by_fkey_idx ON public.delivery_batches USING btree (created_by);

CREATE INDEX product_reviews_product_reviews_product_id_fkey_idx ON public.product_reviews USING btree (product_id);

CREATE INDEX admin_audit_logs_actor_id_fk_idx ON public.admin_audit_logs USING btree (actor_id);

CREATE INDEX marketplace_cases_buyer_id_fk_idx ON public.marketplace_cases USING btree (buyer_id);

CREATE INDEX delivery_batch_items_batch_id_fk_idx ON public.delivery_batch_items USING btree (batch_id);

CREATE INDEX wishlist_items_variant_product_fk_idx ON public.wishlist_items USING btree (variant_id, product_id);

CREATE INDEX customer_support_tickets_user_id_fk_idx ON public.customer_support_tickets USING btree (user_id);

CREATE INDEX manual_order_driver_events_order_idx ON public.manual_order_driver_events USING btree (manual_order_id, created_at DESC);

CREATE INDEX vendor_settlement_items_batch_idx ON public.vendor_settlement_items USING btree (batch_id);

CREATE INDEX product_inventory_variant_id_product_id_fk_idx ON public.product_inventory USING btree (variant_id, product_id);

CREATE INDEX product_deletion_requests_product_deletion_requests_seller_id_f ON public.product_deletion_requests USING btree (seller_id);

CREATE INDEX notifications_user_id_fk_idx ON public.notifications USING btree (user_id);

CREATE INDEX order_items_seller_id_fk_idx ON public.order_items USING btree (seller_id);

CREATE INDEX cart_items_cart_items_product_id_fkey_idx ON public.cart_items USING btree (product_id);

CREATE INDEX vendor_cnic_retention_due_idx ON private.vendor_cnic_retention_queue USING btree (scheduled_for, next_attempt_at) WHERE (status = 'pending'::text);

CREATE INDEX support_ticket_messages_support_ticket_messages_sender_id_fkey_ ON public.support_ticket_messages USING btree (sender_id);

CREATE INDEX customer_support_messages_ticket_id_fk_idx ON public.customer_support_messages USING btree (ticket_id);

CREATE INDEX idx_product_images_product_primary_sort ON public.product_images USING btree (product_id, is_primary DESC, sort_order);

CREATE INDEX cart_items_user_id_fk_idx ON public.cart_items USING btree (user_id);

CREATE UNIQUE INDEX customer_addresses_one_default_per_user_idx ON public.customer_addresses USING btree (user_id) WHERE is_default;

CREATE INDEX vendor_settlement_batches_seller_paid_idx ON public.vendor_settlement_batches USING btree (seller_id, paid_at DESC);

CREATE INDEX driver_assignment_history_driver_idx ON public.driver_assignment_history USING btree (driver_user_id, occurred_at DESC);

CREATE INDEX manual_order_items_manual_order_id_fk_idx ON public.manual_order_items USING btree (manual_order_id);

CREATE INDEX marketplace_cases_marketplace_cases_order_item_id_fkey_idx ON public.marketplace_cases USING btree (order_item_id);

CREATE INDEX order_items_product_id_fk_idx ON public.order_items USING btree (product_id);

CREATE INDEX buyer_complaints_buyer_complaints_buyer_id_fkey_idx ON public.buyer_complaints USING btree (buyer_id);

CREATE UNIQUE INDEX newsletter_subscribers_email_unique_idx ON public.newsletter_subscribers USING btree (lower(email));

CREATE UNIQUE INDEX payment_transactions_provider_reference_idx ON public.payment_transactions USING btree (provider, provider_reference) WHERE (provider_reference IS NOT NULL);

CREATE INDEX support_ticket_messages_ticket_id_fk_idx ON public.support_ticket_messages USING btree (ticket_id);

CREATE INDEX customer_support_messages_sender_id_idx ON public.customer_support_messages USING btree (sender_id);

CREATE INDEX admin_audit_logs_actor_created_at_idx ON public.admin_audit_logs USING btree (actor_id, created_at DESC);

CREATE INDEX categories_active_sort_idx ON public.categories USING btree (is_active, sort_order, name);

CREATE INDEX product_variants_product_active_idx ON public.product_variants USING btree (product_id, is_active, sort_order);

CREATE INDEX admin_audit_logs_created_at_id_idx ON public.admin_audit_logs USING btree (created_at DESC, id DESC);

CREATE INDEX seller_reviews_order_id_fk_idx ON public.seller_reviews USING btree (order_id);

CREATE INDEX idx_products_published_discount ON public.products USING btree (discount_percent DESC, created_at DESC, id DESC) WHERE ((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (vendor_hidden = false));

CREATE INDEX products_daily_menu_idx ON public.products USING btree (daily_status, daily_available_on) WHERE (is_daily_item = true);

CREATE INDEX admin_order_notes_created_by_idx ON public.admin_order_notes USING btree (created_by);

CREATE INDEX marketplace_cases_buyer_idx ON public.marketplace_cases USING btree (buyer_id, created_at DESC);

CREATE INDEX admin_audit_logs_actor_created_idx ON public.admin_audit_logs USING btree (actor_id, created_at DESC) WHERE (actor_id IS NOT NULL);

CREATE INDEX admin_refund_records_case_idx ON public.admin_refund_records USING btree (case_id);

CREATE INDEX promotions_public_campaign_idx ON public.promotions USING btree (status, target_platform, campaign_type, display_position, priority DESC);

CREATE INDEX wishlist_items_user_id_fk_idx ON public.wishlist_items USING btree (user_id);

CREATE INDEX customer_addresses_user_id_fk_idx ON public.customer_addresses USING btree (user_id);

CREATE INDEX seller_profiles_seller_profiles_vendor_locked_by_fkey_idx ON public.seller_profiles USING btree (vendor_locked_by);

CREATE INDEX seller_reviews_seller_reviews_buyer_id_fkey_idx ON public.seller_reviews USING btree (buyer_id);

CREATE INDEX manual_orders_created_at_idx ON public.manual_orders USING btree (created_at DESC);

CREATE INDEX products_seller_moderation_idx ON public.products USING btree (seller_id, moderation_status, created_at DESC);

CREATE INDEX orders_customer_created_idx ON public.orders USING btree (customer_id, created_at DESC);

CREATE INDEX orders_orders_delivery_timing_confirmed_by_fkey_idx ON public.orders USING btree (delivery_timing_confirmed_by);

CREATE INDEX manual_orders_status_idx ON public.manual_orders USING btree (order_status, created_at DESC);

CREATE INDEX vendor_settlement_items_seller_idx ON public.vendor_settlement_items USING btree (seller_id, created_at DESC);

CREATE UNIQUE INDEX wishlist_user_product_default_variant_idx ON public.wishlist_items USING btree (user_id, product_id) WHERE (variant_id IS NULL);

CREATE INDEX seller_profiles_seller_profiles_reviewed_by_fkey_idx ON public.seller_profiles USING btree (reviewed_by);

CREATE INDEX buyer_complaints_buyer_complaints_order_item_id_fkey_idx ON public.buyer_complaints USING btree (order_item_id);

CREATE INDEX payment_transactions_order_id_fk_idx ON public.payment_transactions USING btree (order_id);

CREATE INDEX driver_assignments_delivery_batch_idx ON public.driver_assignments USING btree (delivery_batch_id) WHERE (delivery_batch_id IS NOT NULL);

CREATE INDEX admin_refund_records_created_idx ON public.admin_refund_records USING btree (created_at DESC);

CREATE INDEX promotions_promotions_reviewed_by_fkey_idx ON public.promotions USING btree (reviewed_by);

CREATE INDEX promotions_promotions_seller_id_fkey_idx ON public.promotions USING btree (seller_id);

CREATE INDEX product_images_product_id_fk_idx ON public.product_images USING btree (product_id);

CREATE INDEX inventory_movements_variant_id_idx ON public.inventory_movements USING btree (variant_id);

CREATE INDEX orders_customer_id_fk_idx ON public.orders USING btree (customer_id);

CREATE INDEX support_tickets_support_tickets_created_by_fkey_idx ON public.support_tickets USING btree (created_by);

CREATE INDEX vendor_order_pickups_order_idx ON public.vendor_order_pickups USING btree (order_id);

CREATE INDEX inventory_movements_product_created_idx ON public.inventory_movements USING btree (product_id, created_at DESC);

CREATE INDEX products_publication_category_idx ON public.products USING btree (publication_status, category_id, created_at DESC);

CREATE INDEX order_items_seller_status_idx ON public.order_items USING btree (seller_id, vendor_fulfillment_status, created_at DESC);

CREATE UNIQUE INDEX vendor_cnic_retention_active_profile_idx ON private.vendor_cnic_retention_queue USING btree (seller_profile_id) WHERE ((seller_profile_id IS NOT NULL) AND (status = ANY (ARRAY['pending'::text, 'processing'::text])));

CREATE INDEX customer_support_tickets_status_updated_idx ON public.customer_support_tickets USING btree (status, updated_at DESC);

CREATE INDEX manual_order_driver_assignments_driver_idx ON public.manual_order_driver_assignments USING btree (driver_user_id, status, assigned_at DESC);

CREATE INDEX driver_assignment_history_order_idx ON public.driver_assignment_history USING btree (order_id, occurred_at DESC);

CREATE INDEX delivery_batch_orders_batch_id_fk_idx ON public.delivery_batch_orders USING btree (batch_id);

CREATE INDEX driver_applications_status_created_idx ON public.driver_applications USING btree (status, created_at DESC);

CREATE INDEX idx_categories_active_parent_sort ON public.categories USING btree (is_active, parent_id, sort_order);

CREATE INDEX vendor_order_pickups_seller_status_idx ON public.vendor_order_pickups USING btree (seller_id, status);

CREATE INDEX user_roles_user_id_fk_idx ON public.user_roles USING btree (user_id);

CREATE INDEX idx_products_published_category_created ON public.products USING btree (category_id, created_at DESC, id DESC) WHERE ((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (vendor_hidden = false));

CREATE INDEX admin_audit_logs_entity_created_idx ON public.admin_audit_logs USING btree (entity, created_at DESC);

CREATE INDEX delivery_batches_delivery_batches_customer_id_fkey_idx ON public.delivery_batches USING btree (customer_id);

CREATE INDEX customer_addresses_user_created_idx ON public.customer_addresses USING btree (user_id, created_at DESC);

CREATE UNIQUE INDEX product_images_one_primary_idx ON public.product_images USING btree (product_id) WHERE is_primary;

CREATE INDEX product_reviews_product_reviews_buyer_id_fkey_idx ON public.product_reviews USING btree (buyer_id);

CREATE INDEX inventory_movements_product_id_fk_idx ON public.inventory_movements USING btree (product_id);

CREATE INDEX delivery_batch_orders_order_id_idx ON public.delivery_batch_orders USING btree (order_id);

CREATE INDEX product_campaigns_active_window_idx ON public.product_campaigns USING btree (status, starts_at, ends_at);

CREATE UNIQUE INDEX product_variants_sku_unique_idx ON public.product_variants USING btree (sku) WHERE (sku IS NOT NULL);

CREATE INDEX admin_refund_records_status_created_idx ON public.admin_refund_records USING btree (status, created_at DESC);

CREATE INDEX admin_audit_logs_entity_created_at_idx ON public.admin_audit_logs USING btree (entity, created_at DESC);

CREATE INDEX customer_support_messages_ticket_created_idx ON public.customer_support_messages USING btree (ticket_id, created_at);

CREATE INDEX customer_support_tickets_user_created_idx ON public.customer_support_tickets USING btree (user_id, created_at DESC);

CREATE INDEX support_tickets_support_tickets_seller_id_fkey_idx ON public.support_tickets USING btree (seller_id);

CREATE UNIQUE INDEX orders_customer_idempotency_unique_idx ON public.orders USING btree (customer_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);

CREATE INDEX driver_assignments_driver_status_idx ON public.driver_assignments USING btree (driver_user_id, status, assigned_at DESC);

CREATE INDEX notifications_related_order_id_idx ON public.notifications USING btree (related_order_id);

CREATE INDEX manual_order_items_manual_order_items_seller_id_fkey_idx ON public.manual_order_items USING btree (seller_id);

CREATE INDEX manual_orders_payment_idx ON public.manual_orders USING btree (payment_status, created_at DESC);

CREATE INDEX manual_order_driver_events_assignment_idx ON public.manual_order_driver_events USING btree (assignment_id, created_at DESC);

CREATE INDEX idx_products_published_price ON public.products USING btree (price, id DESC) WHERE ((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (vendor_hidden = false));

CREATE INDEX admin_audit_logs_action_created_at_idx ON public.admin_audit_logs USING btree (action, created_at DESC);

CREATE INDEX order_items_product_idx ON public.order_items USING btree (product_id) WHERE (product_id IS NOT NULL);

CREATE UNIQUE INDEX products_sku_unique_idx ON public.products USING btree (sku) WHERE (sku IS NOT NULL);

CREATE INDEX manual_order_driver_assignment_items_item_idx ON public.manual_order_driver_assignment_items USING btree (manual_order_item_id);

CREATE INDEX product_campaigns_product_campaigns_created_by_fkey_idx ON public.product_campaigns USING btree (created_by);

CREATE INDEX marketplace_cases_marketplace_cases_decided_by_fkey_idx ON public.marketplace_cases USING btree (decided_by);

CREATE INDEX product_deletion_requests_product_deletion_requests_reviewed_by ON public.product_deletion_requests USING btree (reviewed_by);

CREATE INDEX products_featured_publication_idx ON public.products USING btree (is_featured, publication_status, created_at DESC);

CREATE INDEX order_items_variant_id_idx ON public.order_items USING btree (variant_id);

CREATE INDEX payment_transactions_order_created_idx ON public.payment_transactions USING btree (order_id, created_at DESC);

CREATE INDEX user_roles_assigned_by_idx ON public.user_roles USING btree (assigned_by);

CREATE INDEX buyer_complaints_buyer_complaints_reviewed_by_fkey_idx ON public.buyer_complaints USING btree (reviewed_by);

CREATE INDEX orders_payment_status_created_idx ON public.orders USING btree (payment_status, created_at DESC);

CREATE INDEX manual_order_items_manual_order_items_product_id_fkey_idx ON public.manual_order_items USING btree (product_id);

CREATE INDEX wishlist_items_product_id_idx ON public.wishlist_items USING btree (product_id);

CREATE INDEX manual_orders_manual_orders_created_by_fkey_idx ON public.manual_orders USING btree (created_by);

CREATE INDEX seller_reviews_seller_reviews_seller_id_fkey_idx ON public.seller_reviews USING btree (seller_id);

CREATE INDEX wishlist_items_user_added_idx ON public.wishlist_items USING btree (user_id, added_at DESC);

CREATE INDEX products_products_moderated_by_fkey_idx ON public.products USING btree (moderated_by);

CREATE UNIQUE INDEX wishlist_user_variant_idx ON public.wishlist_items USING btree (user_id, variant_id) WHERE (variant_id IS NOT NULL);

CREATE INDEX manual_order_items_order_idx ON public.manual_order_items USING btree (manual_order_id, created_at);

CREATE INDEX product_videos_active_created_idx ON public.product_videos USING btree (is_active, created_at DESC);

CREATE INDEX user_push_tokens_user_id_idx ON public.user_push_tokens USING btree (user_id);

CREATE INDEX manual_order_driver_assignments_order_idx ON public.manual_order_driver_assignments USING btree (manual_order_id, assigned_at DESC);

CREATE INDEX admin_order_notes_order_id_fk_idx ON public.admin_order_notes USING btree (order_id);

CREATE UNIQUE INDEX product_inventory_one_variant_idx ON public.product_inventory USING btree (variant_id) WHERE (variant_id IS NOT NULL);

CREATE INDEX cart_items_cart_items_variant_product_fk_idx ON public.cart_items USING btree (variant_id, product_id);

CREATE INDEX support_ticket_messages_ticket_created_idx ON public.support_ticket_messages USING btree (ticket_id, created_at);

CREATE INDEX manual_orders_source_idx ON public.manual_orders USING btree (source, created_at DESC);

CREATE INDEX inventory_movements_reference_idx ON public.inventory_movements USING btree (reference_id) WHERE (reference_id IS NOT NULL);

CREATE INDEX cart_items_user_updated_idx ON public.cart_items USING btree (user_id, updated_at DESC);

CREATE INDEX product_reviews_order_id_fk_idx ON public.product_reviews USING btree (order_id);

CREATE INDEX marketplace_cases_marketplace_cases_order_id_fkey_idx ON public.marketplace_cases USING btree (order_id);

CREATE INDEX order_items_order_idx ON public.order_items USING btree (order_id);

CREATE INDEX support_tickets_status_created_at_idx ON public.support_tickets USING btree (status, created_at DESC);

CREATE INDEX marketplace_cases_seller_idx ON public.marketplace_cases USING btree (seller_id, status, created_at DESC);

CREATE INDEX marketplace_cases_seller_id_fk_idx ON public.marketplace_cases USING btree (seller_id);

CREATE INDEX orders_orders_confirmed_by_fkey_idx ON public.orders USING btree (confirmed_by);

CREATE INDEX homepage_heroes_homepage_heroes_created_by_fkey_idx ON public.homepage_heroes USING btree (created_by);

CREATE INDEX categories_parent_id_idx ON public.categories USING btree (parent_id);

CREATE INDEX orders_status_created_idx ON public.orders USING btree (order_status, created_at DESC);

CREATE INDEX commission_settings_commission_settings_updated_by_fkey_idx ON public.commission_settings USING btree (updated_by);

CREATE INDEX idx_products_name_trgm ON public.products USING gin (name gin_trgm_ops);

CREATE INDEX account_suspensions_account_suspensions_suspended_by_fkey_idx ON public.account_suspensions USING btree (suspended_by);

CREATE INDEX product_campaign_items_campaign_id_fk_idx ON public.product_campaign_items USING btree (campaign_id);

CREATE UNIQUE INDEX product_inventory_one_product_idx ON public.product_inventory USING btree (product_id) WHERE (variant_id IS NULL);

CREATE INDEX product_inventory_product_idx ON public.product_inventory USING btree (product_id);

CREATE OR REPLACE FUNCTION public.admin_get_driver_delivery_proof_path(p_assignment_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_path text;
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 select delivery_proof_path into v_path from public.driver_assignments where id=p_assignment_id;
 return v_path;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_vendor_pickup_before_delivery_batch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_seller_id uuid;
begin
  select oi.seller_id
    into v_seller_id
  from public.order_items oi
  where oi.id = new.order_item_id;

  if not found then
    raise exception 'Order item was not found.' using errcode = '23503';
  end if;

  if v_seller_id is not null and not exists (
    select 1
    from public.vendor_order_pickups vp
    where vp.order_id = (select oi.order_id from public.order_items oi where oi.id = new.order_item_id)
      and vp.seller_id = v_seller_id
      and vp.status = 'picked_up'
  ) then
    raise exception 'Vendor product must be collected by JTBazar before it can be scheduled for customer delivery.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.sync_vendor_pickup_status_to_order_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.status = 'picked_up' and old.status is distinct from new.status then
    update public.order_items
       set vendor_fulfillment_status = 'shipped',
           vendor_updated_at = now()
     where order_id = new.order_id
       and seller_id = new.seller_id
       and vendor_fulfillment_status not in ('delivered', 'cancelled');
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.decrement_daily_food_quantity_after_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  UPDATE public.products p
  SET daily_available_quantity = GREATEST(0, p.daily_available_quantity - NEW.quantity),
      daily_status = CASE
        WHEN p.daily_available_quantity - NEW.quantity <= 0 THEN 'not_today'
        ELSE p.daily_status
      END,
      updated_at = now()
  WHERE p.id = NEW.product_id AND p.is_daily_item = true;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.enforce_marketplace_hours_before_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_hours jsonb;
  v_now timestamp without time zone := now() AT TIME ZONE 'Asia/Karachi';
  v_today text;
  v_yesterday text;
  v_today_cfg jsonb;
  v_yesterday_cfg jsonb;
  v_open time;
  v_close time;
  v_offset integer;
  v_open_now boolean := false;
BEGIN
  -- Admin/service-created orders are operational overrides, not customer checkout.
  IF (SELECT auth.uid()) IS NULL
     OR private.has_role('admin'::public.app_role)
     OR (auth.jwt()->>'role')='service_role' THEN
    RETURN NEW;
  END IF;

  SELECT marketplace_hours INTO v_hours
  FROM public.store_settings WHERE id='default';
  IF v_hours IS NULL OR jsonb_typeof(v_hours)<>'object' THEN
    RETURN NEW;
  END IF;

  v_today := lower(to_char(v_now,'FMDay'));
  v_yesterday := lower(to_char(v_now - interval '1 day','FMDay'));
  v_today_cfg := v_hours -> v_today;
  v_yesterday_cfg := v_hours -> v_yesterday;

  IF COALESCE((v_today_cfg->>'enabled')::boolean,false) THEN
    v_open := (v_today_cfg->>'open')::time;
    v_close := (v_today_cfg->>'close')::time;
    v_offset := COALESCE((v_today_cfg->>'close_day_offset')::integer,0);
    IF v_offset=0 AND v_now::time >= v_open AND v_now::time < v_close THEN
      v_open_now := true;
    ELSIF v_offset=1 AND v_now::time >= v_open THEN
      v_open_now := true;
    END IF;
  END IF;

  IF NOT v_open_now AND COALESCE((v_yesterday_cfg->>'enabled')::boolean,false) THEN
    v_close := (v_yesterday_cfg->>'close')::time;
    v_offset := COALESCE((v_yesterday_cfg->>'close_day_offset')::integer,0);
    IF v_offset=1 AND v_now::time < v_close THEN
      v_open_now := true;
    END IF;
  END IF;

  IF NOT v_open_now THEN
    RAISE EXCEPTION USING ERRCODE='55000',
      MESSAGE='JTBazar is currently closed and is not accepting new customer orders.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_jtbazar_owner_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.id = '74f4ccd5-04b0-485e-b776-eab4c2ca1371'::uuid THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The JTBazar owner account cannot be deleted.';
  END IF;
  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.protect_jtbazar_owner_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_target uuid;
BEGIN
  IF TG_OP='DELETE' THEN
    v_target := OLD.user_id;
  ELSE
    v_target := NEW.user_id;
  END IF;
  IF v_target='74f4ccd5-04b0-485e-b776-eab4c2ca1371'::uuid THEN
    RAISE EXCEPTION USING ERRCODE='42501',
      MESSAGE='The JTBazar owner account cannot be suspended or have its role removed.';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_update_food_product_details(p_product_id uuid, p_selling_unit text, p_unit_price numeric, p_quantity_increment integer, p_minimum_quantity integer, p_is_daily_item boolean, p_daily_status text, p_daily_available_quantity integer)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_seller public.seller_profiles%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_category_id uuid;
  v_is_food boolean := false;
  v_divisor numeric;
  v_final_unit_price numeric(12,2);
  v_price_per_increment numeric(12,2);
  v_daily_quantity integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Sign in required.';
  END IF;
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF p_selling_unit NOT IN ('kg','g','l','ml','piece','dozen','pack')
     OR p_unit_price IS NULL OR p_unit_price < 0
     OR p_quantity_increment IS NULL OR p_quantity_increment < 1
     OR p_minimum_quantity IS NULL OR p_minimum_quantity < 1
     OR p_daily_status NOT IN ('available','not_today','coming_soon')
     OR p_daily_available_quantity IS NULL OR p_daily_available_quantity < 0 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Enter valid food unit, price, quantity steps and daily availability.';
  END IF;
  SELECT * INTO v_seller
  FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved' AND NOT COALESCE(vendor_locked,false)
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='An unlocked, approved vendor account is required to edit this product.';
  END IF;
  SELECT * INTO v_product
  FROM public.products
  WHERE id=p_product_id AND seller_id=v_seller.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='This product does not belong to your vendor account.';
  END IF;
  v_category_id:=v_product.category_id;
  WHILE v_category_id IS NOT NULL LOOP
    SELECT c.is_food_category,c.parent_id INTO v_is_food,v_category_id
    FROM public.categories c WHERE c.id=v_category_id;
    EXIT WHEN v_is_food OR v_category_id IS NULL;
  END LOOP;
  IF NOT v_is_food THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Food selling details are only available for Food & Groceries categories.';
  END IF;
  v_divisor:=CASE WHEN p_selling_unit IN ('kg','l') THEN 1000 ELSE 1 END;
  IF p_selling_unit IN ('kg','l') AND (p_quantity_increment>1000 OR 1000 % p_quantity_increment<>0) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='For kg or litre, choose a step that divides 1000, such as 50, 100, 250 or 500.';
  END IF;
  v_daily_quantity:=CASE WHEN p_is_daily_item AND p_daily_status='available' THEN p_daily_available_quantity ELSE 0 END;
  v_final_unit_price:=round(p_unit_price*(1+COALESCE(v_product.commission_percent,0)/100),2);
  v_price_per_increment:=round(v_final_unit_price*p_quantity_increment/v_divisor,2);
  UPDATE public.products
  SET food_selling_unit=p_selling_unit,
      food_unit_price=v_final_unit_price,
      food_quantity_increment=p_quantity_increment,
      food_minimum_quantity=p_minimum_quantity,
      price=v_price_per_increment,
      commission_amount=round(p_unit_price*COALESCE(commission_percent,0)/100,2),
      is_daily_item=p_is_daily_item,
      daily_status=CASE WHEN p_is_daily_item THEN p_daily_status ELSE 'available' END,
      daily_available_quantity=v_daily_quantity,
      daily_minimum_quantity=p_minimum_quantity,
      daily_available_on=CASE WHEN p_is_daily_item AND p_daily_status='available' THEN (now() AT TIME ZONE 'Asia/Karachi')::date ELSE NULL END,
      updated_at=now()
  WHERE id=p_product_id
  RETURNING * INTO v_product;
  IF p_is_daily_item THEN
    UPDATE public.product_inventory SET quantity=v_daily_quantity,updated_at=now()
    WHERE product_id=p_product_id AND variant_id IS NULL;
    IF NOT FOUND THEN
      INSERT INTO public.product_inventory(product_id,variant_id,quantity)
      VALUES(p_product_id,NULL,v_daily_quantity);
    END IF;
  END IF;
  RETURN v_product;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.customer_generate_delivery_otp(p_order_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_assignment uuid; v_code text; v_bytes bytea; v_num bigint;
BEGIN
 SELECT a.id INTO v_assignment
 FROM public.driver_assignments a JOIN public.orders o ON o.id=a.order_id
 WHERE a.order_id=p_order_id AND o.customer_id=auth.uid() AND a.status='picked_up'
 ORDER BY a.assigned_at DESC,a.id DESC LIMIT 1 FOR UPDATE OF a;
 IF v_assignment IS NULL THEN
   RAISE EXCEPTION 'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.' USING ERRCODE='22023';
 END IF;
 v_bytes:=extensions.gen_random_bytes(4);
 v_num:=(get_byte(v_bytes,0)::bigint*16777216+get_byte(v_bytes,1)::bigint*65536+
   get_byte(v_bytes,2)::bigint*256+get_byte(v_bytes,3)::bigint)%1000000;
 v_code:=lpad(v_num::text,6,'0');
 UPDATE public.driver_assignments SET delivery_otp_hash=encode(extensions.digest(v_code,'sha256'),'hex'),
   delivery_otp_expires_at=now()+interval '30 minutes',delivery_otp_verified_at=NULL,delivery_otp_attempts=0
 WHERE id=v_assignment;
 RETURN v_code;
END $function$
;

CREATE OR REPLACE FUNCTION private.auto_complete_driver_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_batch_id uuid;
BEGIN
 IF NEW.status<>'picked_up' OR NEW.delivery_otp_verified_at IS NULL OR nullif(NEW.delivery_proof_path,'') IS NULL THEN
   RETURN NEW;
 END IF;
 IF OLD.status='delivered' THEN RETURN NEW; END IF;

 UPDATE public.driver_assignments
 SET status='delivered',delivered_at=coalesce(delivered_at,now())
 WHERE id=NEW.id AND status='picked_up';

 IF NOT FOUND THEN RETURN NEW; END IF;

 v_batch_id:=NEW.delivery_batch_id;
 IF v_batch_id IS NOT NULL THEN
   UPDATE public.order_items oi SET delivery_status='delivered'
   FROM public.delivery_batch_items bi
   WHERE bi.batch_id=v_batch_id AND bi.order_item_id=oi.id
     AND oi.order_id=NEW.order_id AND oi.delivery_status<>'delivered';

   IF NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi
     JOIN public.order_items oi ON oi.id=bi.order_item_id
     WHERE bi.batch_id=v_batch_id AND oi.delivery_status<>'delivered') THEN
     UPDATE public.delivery_batches SET status='delivered',updated_at=now()
       WHERE id=v_batch_id AND status IN ('scheduled','in_transit');
   ELSE
     UPDATE public.delivery_batches SET status='in_transit',updated_at=now()
       WHERE id=v_batch_id AND status='scheduled';
   END IF;
 ELSE
   UPDATE public.order_items SET delivery_status='delivered'
   WHERE order_id=NEW.order_id AND delivery_status='ready';
 END IF;

 INSERT INTO public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
 VALUES(NEW.id,NEW.order_id,NEW.driver_user_id,'delivered')
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_overdue_vendor_pickups()
 RETURNS TABLE(pickup_id uuid, order_id uuid, order_number text, seller_id uuid, shop_name text, shop_phone text, waiting_since timestamp with time zone, deadline timestamp with time zone, minutes_overdue integer, preparation_minutes integer, item_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access required.';
  end if;
  return query
  select p.id, o.id, o.order_number, s.id, s.shop_name, s.phone,
         coalesce(o.confirmed_at, o.created_at),
         coalesce(o.confirmed_at, o.created_at) + (s.preparation_minutes * interval '1 minute'),
         greatest(0, floor(extract(epoch from (pg_catalog.now() - (coalesce(o.confirmed_at, o.created_at) + (s.preparation_minutes * interval '1 minute')))) / 60))::integer,
         s.preparation_minutes,
         count(oi.id)
    from public.vendor_order_pickups p
    join public.orders o on o.id = p.order_id
    join public.seller_profiles s on s.id = p.seller_id
    join public.order_items oi on oi.order_id = p.order_id and oi.seller_id = p.seller_id and oi.vendor_fulfillment_status <> 'cancelled'
   where p.status = 'awaiting_vendor'
     and o.confirmation_status = 'confirmed'
     and o.order_status not in ('cancelled'::public.order_status, 'delivered'::public.order_status)
     and pg_catalog.now() > coalesce(o.confirmed_at, o.created_at) + (s.preparation_minutes * interval '1 minute')
   group by p.id, o.id, s.id
   order by 9 desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_update_product(p_product_id uuid, p_category_id uuid, p_name text, p_slug text, p_sku text, p_short_description text, p_description text, p_price numeric, p_supplier_cost numeric, p_fulfillment_expense numeric, p_minimum_profit numeric, p_discount_percent numeric DEFAULT 0, p_weight_grams integer DEFAULT NULL::integer, p_specifications jsonb DEFAULT '[]'::jsonb, p_dimensions jsonb DEFAULT '{}'::jsonb, p_seo_title text DEFAULT NULL::text, p_seo_description text DEFAULT NULL::text)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result_row public.products; v_seller public.seller_profiles;
  v_commission_percent numeric(6,2):=0; v_commission_amount numeric(12,2):=0; v_customer_price numeric(12,2);
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  SELECT * INTO v_seller FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='An approved seller account is required.'; END IF;
  IF p_price IS NULL OR p_price<coalesce(p_supplier_cost,0)+coalesce(p_fulfillment_expense,0)+coalesce(p_minimum_profit,0)
    OR coalesce(p_discount_percent,0)<0 OR coalesce(p_discount_percent,0)>100
    OR (p_weight_grams IS NOT NULL AND p_weight_grams<0)
    OR jsonb_typeof(coalesce(p_specifications,'[]'::jsonb))<>'array'
    OR jsonb_typeof(coalesce(p_dimensions,'{}'::jsonb))<>'object' THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Product fields, base price, discount, weight or profit values are invalid.';
  END IF;
  IF coalesce(v_seller.commission_enabled,true) THEN
    SELECT coalesce((s.category_rates->>p_category_id::text)::numeric,s.default_percent,0)
    INTO v_commission_percent FROM public.commission_settings s WHERE s.singleton=true;
  ELSE v_commission_percent:=0;
  END IF;
  v_commission_percent:=coalesce(v_commission_percent,0);
  v_commission_amount:=round(p_price*v_commission_percent/100,2);
  v_customer_price:=round(p_price+v_commission_amount,2);
  UPDATE public.products p SET
    category_id=p_category_id,name=p_name,slug=p_slug,sku=nullif(p_sku,''),
    short_description=coalesce(p_short_description,''),description=coalesce(p_description,''),
    price=v_customer_price,vendor_base_price=p_price,commission_percent=v_commission_percent,
    commission_amount=v_commission_amount,supplier_cost=p_supplier_cost,
    fulfillment_expense=coalesce(p_fulfillment_expense,0),minimum_profit=coalesce(p_minimum_profit,0),
    cost_updated_at=now(),discount_percent=coalesce(p_discount_percent,0),weight_grams=p_weight_grams,
    specifications=coalesce(p_specifications,'[]'::jsonb),dimensions=coalesce(p_dimensions,'{}'::jsonb),
    seo_title=nullif(btrim(p_seo_title),''),seo_description=nullif(btrim(p_seo_description),''),
    moderation_status=CASE WHEN p.moderation_status IN ('hidden','rejected','archived') THEN p.moderation_status ELSE 'pending_review' END,
    publication_status='draft'::public.publication_status,
    moderation_reason=CASE WHEN p.moderation_status IN ('hidden','rejected','archived') THEN p.moderation_reason ELSE NULL END,
    moderated_by=CASE WHEN p.moderation_status IN ('hidden','rejected','archived') THEN p.moderated_by ELSE NULL END,
    moderated_at=CASE WHEN p.moderation_status IN ('hidden','rejected','archived') THEN p.moderated_at ELSE NULL END,
    updated_at=now()
  WHERE p.id=p_product_id AND p.seller_id=v_seller.id
  RETURNING p.* INTO result_row;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Product access was denied.'; END IF;
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_assign_driver_to_manual_order(p_manual_order_id uuid, p_driver_user_id uuid, p_item_ids uuid[])
 RETURNS TABLE(assignment_id uuid, cod_due_amount numeric, assigned_item_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order public.manual_orders%ROWTYPE; v_assignment_id uuid; v_order_subtotal numeric(14,2);
  v_first_assignment boolean; v_item record; v_item_due numeric(14,2); v_first_item boolean:=true;
  v_item_count integer:=0; v_cod_due numeric(14,2):=0; v_total_due numeric(14,2):=0;
  v_merchandise_due numeric(14,2):=0; v_delivery_due numeric(14,2):=0; v_user_id uuid:=auth.uid();
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF v_user_id IS NULL OR NOT(SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  IF p_manual_order_id IS NULL OR p_driver_user_id IS NULL OR coalesce(array_length(p_item_ids,1),0)=0 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Choose an order, approved driver and at least one ready item.';
  END IF;
  SELECT * INTO v_order FROM public.manual_orders WHERE id=p_manual_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Manual order not found.'; END IF;
  IF v_order.order_status NOT IN ('processing','shipped') THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Confirm this manual order first by setting its status to Processing or Shipped.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.driver_applications d
    JOIN public.customer_driver_access cda ON cda.user_id=d.user_id AND cda.enabled
    WHERE d.user_id=p_driver_user_id AND d.status='approved'
  ) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Selected driver is not approved or driver access is disabled.'; END IF;
  IF cardinality(p_item_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_item_ids) x) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Duplicate items were selected.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_item_ids) chosen(item_id)
    LEFT JOIN public.manual_order_items moi ON moi.id=chosen.item_id AND moi.manual_order_id=p_manual_order_id
    LEFT JOIN public.manual_order_driver_assignment_items ai ON ai.manual_order_item_id=moi.id
    LEFT JOIN public.manual_order_driver_assignments a ON a.id=ai.assignment_id
    WHERE moi.id IS NULL OR moi.delivery_readiness_status NOT IN ('ready','failed')
      OR (a.id IS NOT NULL AND a.status IN ('assigned','picked_up','delivered'))
  ) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Only ready or previously failed items from this order can be assigned.'; END IF;
  v_order_subtotal:=coalesce(v_order.subtotal,0);
  v_first_assignment:=NOT EXISTS(SELECT 1 FROM public.manual_order_driver_assignments a WHERE a.manual_order_id=p_manual_order_id);
  IF v_order.payment_method IN ('cod','cash') THEN
    v_total_due:=greatest(0,v_order.total-v_order.paid_amount);
    v_delivery_due:=least(v_order.delivery_fee,v_total_due);
    v_merchandise_due:=greatest(0,v_total_due-v_delivery_due);
  END IF;
  INSERT INTO public.manual_order_driver_assignments(manual_order_id,driver_user_id,assigned_by,status)
    VALUES(p_manual_order_id,p_driver_user_id,v_user_id,'assigned') RETURNING id INTO v_assignment_id;
  FOR v_item IN SELECT moi.id,moi.line_total FROM public.manual_order_items moi
    WHERE moi.id=ANY(p_item_ids) AND moi.manual_order_id=p_manual_order_id ORDER BY moi.created_at,moi.id
  LOOP
    IF EXISTS(SELECT 1 FROM public.manual_order_driver_assignment_items ai WHERE ai.manual_order_item_id=v_item.id) THEN
      SELECT ai.cod_due_amount INTO v_item_due FROM public.manual_order_driver_assignment_items ai
      JOIN public.manual_order_driver_assignments a ON a.id=ai.assignment_id
      WHERE ai.manual_order_item_id=v_item.id ORDER BY a.assigned_at DESC LIMIT 1;
    ELSIF v_order.payment_method IN ('cod','cash') AND v_order_subtotal>0 THEN
      v_item_due:=round(v_merchandise_due*v_item.line_total/v_order_subtotal,2);
      IF v_first_assignment AND v_first_item THEN v_item_due:=v_item_due+v_delivery_due; END IF;
    ELSE v_item_due:=0;
    END IF;
    INSERT INTO public.manual_order_driver_assignment_items(assignment_id,manual_order_item_id,cod_due_amount)
      VALUES(v_assignment_id,v_item.id,v_item_due);
    UPDATE public.manual_order_items SET delivery_readiness_status='assigned' WHERE id=v_item.id;
    v_item_count:=v_item_count+1; v_first_item:=false;
  END LOOP;
  SELECT coalesce(sum(ai.cod_due_amount),0)::numeric(14,2) INTO v_cod_due
    FROM public.manual_order_driver_assignment_items ai WHERE ai.assignment_id=v_assignment_id;
  UPDATE public.manual_order_driver_assignments SET cod_due_amount=v_cod_due,updated_at=now() WHERE id=v_assignment_id;
  RETURN QUERY SELECT v_assignment_id,v_cod_due,v_item_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.prevent_customer_support_reply_when_resolved()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_status text;
BEGIN
  SELECT lower(status)
    INTO v_status
    FROM public.customer_support_tickets
   WHERE id = NEW.ticket_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Customer support ticket does not exist.';
  END IF;

  IF v_status IN ('resolved', 'closed') THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'This support ticket is resolved. Reopen it before sending a reply.';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_reconcile_driver_cash(p_assignment_id uuid, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_id uuid;
  v_collected numeric;
  v_status text;
  v_driver uuid;
  v_total numeric;
  v_order_reconciled_total numeric;
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode='42501';
  end if;

  select a.order_id, a.cod_collected_amount, a.status, a.driver_user_id, o.total
    into v_order_id, v_collected, v_status, v_driver, v_total
  from public.driver_assignments a
  join public.orders o on o.id = a.order_id
  where a.id = p_assignment_id
  for update of a;

  if v_order_id is null then
    raise exception 'Driver assignment not found' using errcode='P0002';
  end if;
  if v_status <> 'delivered' or v_collected is null then
    raise exception 'Driver COD collection must be recorded before reconciliation' using errcode='22023';
  end if;
  if p_amount is null or p_amount < 0 or p_amount > v_total then
    raise exception 'Reconciled cash must be between zero and the order total' using errcode='22023';
  end if;
  if p_note is not null and char_length(p_note) > 1000 then
    raise exception 'Reconciliation note is too long' using errcode='22023';
  end if;

  update public.driver_assignments
  set cash_reconciled_amount = p_amount,
      cash_reconciled_at = now(),
      cash_reconciled_by = auth.uid(),
      cash_reconciliation_note = nullif(btrim(p_note), '')
  where id = p_assignment_id;

  -- Multiple delivery batches can belong to one order. Evaluate the sum
  -- of all admin-confirmed, delivered assignment cash, not this assignment alone.
  select coalesce(sum(a.cash_reconciled_amount), 0)
    into v_order_reconciled_total
  from public.driver_assignments a
  where a.order_id = v_order_id
    and a.status = 'delivered'
    and a.cash_reconciled_at is not null
    and a.cash_reconciled_by is not null;

  -- COD is recorded in whole PKR in the admin workflow; allow up to PKR 1
  -- total sub-rupee/whole-rupee rounding difference after all batches are reconciled.
  if v_order_reconciled_total >= v_total - 1.00 then
    update public.orders
    set payment_status = 'paid'::public.payment_status,
        updated_at = now()
    where id = v_order_id;
  end if;

  insert into public.driver_delivery_events(assignment_id, order_id, driver_user_id, event_type)
  values (p_assignment_id, v_order_id, v_driver, 'cash_reconciled');
end;
$function$
;

CREATE OR REPLACE FUNCTION private.marketplace_is_open_at(p_instant timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  v_hours jsonb;
  v_local timestamp without time zone;
  v_day jsonb;
  v_previous_day jsonb;
  v_open time;
  v_close time;
  v_offset integer;
  v_start timestamp without time zone;
  v_end timestamp without time zone;
BEGIN
  SELECT s.marketplace_hours INTO v_hours
  FROM public.store_settings AS s
  WHERE s.id = 'default';

  IF NOT FOUND OR pg_catalog.jsonb_typeof(v_hours) <> 'object' THEN
    RETURN false;
  END IF;

  v_local := p_instant AT TIME ZONE 'Asia/Karachi';
  v_day := v_hours -> pg_catalog.lower(pg_catalog.to_char(v_local, 'FMDay'));

  IF COALESCE((v_day ->> 'enabled')::boolean, false) THEN
    v_open := NULLIF(v_day ->> 'open', '')::time;
    v_close := NULLIF(v_day ->> 'close', '')::time;
    v_offset := GREATEST(COALESCE(NULLIF(v_day ->> 'close_day_offset', '')::integer, 0), 0);

    IF v_open IS NOT NULL AND v_close IS NOT NULL THEN
      IF v_close <= v_open AND v_offset = 0 THEN
        v_offset := 1;
      END IF;
      v_start := pg_catalog.date_trunc('day', v_local) + v_open;
      v_end := pg_catalog.date_trunc('day', v_local) + v_close + pg_catalog.make_interval(days => v_offset);
      IF v_local >= v_start AND v_local < v_end THEN
        RETURN true;
      END IF;
    END IF;
  END IF;

  -- A previous day's schedule may remain open after midnight when
  -- close_day_offset = 1 (for example, Sunday's 03:00 Monday close).
  v_previous_day := v_hours -> pg_catalog.lower(pg_catalog.to_char(v_local - interval '1 day', 'FMDay'));

  IF COALESCE((v_previous_day ->> 'enabled')::boolean, false) THEN
    v_open := NULLIF(v_previous_day ->> 'open', '')::time;
    v_close := NULLIF(v_previous_day ->> 'close', '')::time;
    v_offset := GREATEST(COALESCE(NULLIF(v_previous_day ->> 'close_day_offset', '')::integer, 0), 0);

    IF v_open IS NOT NULL AND v_close IS NOT NULL THEN
      IF v_close <= v_open AND v_offset = 0 THEN
        v_offset := 1;
      END IF;
      v_start := pg_catalog.date_trunc('day', v_local - interval '1 day') + v_open;
      v_end := pg_catalog.date_trunc('day', v_local - interval '1 day') + v_close + pg_catalog.make_interval(days => v_offset);
      IF v_local >= v_start AND v_local < v_end THEN
        RETURN true;
      END IF;
    END IF;
  END IF;

  RETURN false;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.enforce_marketplace_hours_for_checkout()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Only the shared customer place_order RPC sets this transaction-local value.
  -- Admin/manual order flows remain governed by their own confirmation workflow.
  IF NULLIF(pg_catalog.current_setting('jtbazar.checkout_items', true), '') IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT private.marketplace_is_open_at(pg_catalog.now()) THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'JTBazar marketplace is currently closed. Please place your order during opening hours.';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_food_product_order_quantity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
  v_amount integer;
  v_label text;
BEGIN
  SELECT * INTO v_product FROM public.products WHERE id=NEW.product_id;
  IF v_product.food_selling_unit IS NULL THEN RETURN NEW; END IF;
  IF NEW.quantity < COALESCE(v_product.food_minimum_quantity,1) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='The minimum purchase quantity for this food product has not been met.';
  END IF;
  v_amount := NEW.quantity * COALESCE(v_product.food_quantity_increment,1);
  v_label := CASE
    WHEN v_product.food_selling_unit='kg' AND v_amount % 1000=0 THEN (v_amount/1000)::text || ' kg'
    WHEN v_product.food_selling_unit IN ('kg','g') THEN v_amount::text || ' g'
    WHEN v_product.food_selling_unit='l' AND v_amount % 1000=0 THEN (v_amount/1000)::text || ' L'
    WHEN v_product.food_selling_unit IN ('l','ml') THEN v_amount::text || ' ml'
    WHEN v_product.food_selling_unit='piece' THEN v_amount::text || CASE WHEN v_amount=1 THEN ' piece' ELSE ' pieces' END
    WHEN v_product.food_selling_unit='dozen' THEN v_amount::text || ' dozen'
    ELSE v_amount::text || CASE WHEN v_amount=1 THEN ' pack' ELSE ' packs' END
  END;
  NEW.product_snapshot := COALESCE(NEW.product_snapshot,'{}'::jsonb) || jsonb_build_object(
    'food_selling_unit',v_product.food_selling_unit,
    'food_unit_price',v_product.food_unit_price,
    'food_quantity_increment',v_product.food_quantity_increment,
    'food_minimum_quantity',v_product.food_minimum_quantity,
    'display_quantity',v_label
  );
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_contact_format()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  arg text;
  field_name text;
  field_kind text;
  raw_value text;
  normalized_value text;
  row_data jsonb;
begin
  row_data := to_jsonb(new);

  foreach arg in array tg_argv loop
    field_kind := split_part(arg, ':', 1);
    field_name := split_part(arg, ':', 2);
    raw_value := row_data ->> field_name;

    if raw_value is null or btrim(raw_value) = '' then
      continue;
    end if;

    if field_kind = 'phone' then
      if raw_value !~ '^(03[0-9]{9}|\+923[0-9]{9})$' then
        raise exception 'Invalid Pakistani mobile number. Use exactly 03001234567 or +923001234567.'
          using errcode = '22023';
      end if;

      normalized_value := case
        when left(raw_value, 2) = '03' then '+92' || substring(raw_value from 2)
        else raw_value
      end;
      row_data := jsonb_set(row_data, array[field_name], to_jsonb(normalized_value), true);

    elsif field_kind = 'email' then
      if length(raw_value) > 254
        or raw_value !~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9]([A-Z0-9-]{0,61}[A-Z0-9])?([.][A-Z0-9]([A-Z0-9-]{0,61}[A-Z0-9])?)+$'
      then
        raise exception 'Invalid email address format.'
          using errcode = '22023';
      end if;
    else
      raise exception 'Unsupported contact field validator: %', field_kind;
    end if;
  end loop;

  new := jsonb_populate_record(new, row_data);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_food_delivery_radius()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_seller public.seller_profiles%ROWTYPE;
  v_hub public.jtbazar_food_delivery_settings%ROWTYPE;
  v_category_id uuid;
  v_is_food boolean := false;
  v_distance_km numeric;
BEGIN
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO v_product FROM public.products WHERE id = NEW.product_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_category_id := v_product.category_id;
  WHILE v_category_id IS NOT NULL LOOP
    SELECT c.is_food_category, c.parent_id INTO v_is_food, v_category_id
    FROM public.categories c WHERE c.id = v_category_id;
    EXIT WHEN v_is_food OR v_category_id IS NULL;
  END LOOP;
  IF NOT v_is_food THEN
    RETURN NEW;
  END IF;

  IF v_product.is_daily_item AND (
    v_product.daily_status <> 'available'
    OR v_product.daily_available_on <> (now() AT TIME ZONE 'Asia/Karachi')::date
    OR v_product.daily_available_quantity < NEW.quantity
  ) THEN
    RAISE EXCEPTION USING ERRCODE='22023',
      MESSAGE='This daily food item is not available in the requested quantity today.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.delivery_lat IS NULL OR v_order.delivery_lng IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='22023',
      MESSAGE='Food delivery requires a confirmed delivery location. Select your location at checkout.';
  END IF;

  IF v_product.seller_id IS NULL THEN
    SELECT * INTO v_hub
    FROM public.jtbazar_food_delivery_settings
    WHERE singleton = true;
    IF NOT FOUND OR v_hub.hub_lat IS NULL OR v_hub.hub_lng IS NULL THEN
      RAISE EXCEPTION USING ERRCODE='55000',
        MESSAGE='JTBazar food delivery hub location is not configured. Please contact support.';
    END IF;
    v_distance_km := 6371 * 2 * asin(sqrt(
      power(sin(radians(v_order.delivery_lat - v_hub.hub_lat) / 2), 2) +
      cos(radians(v_hub.hub_lat)) * cos(radians(v_order.delivery_lat)) *
      power(sin(radians(v_order.delivery_lng - v_hub.hub_lng) / 2), 2)
    ));
    IF v_distance_km > v_hub.radius_km THEN
      RAISE EXCEPTION USING ERRCODE='22023',
        MESSAGE='JTBazar food delivery is available only within the configured nearby delivery radius.';
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO v_seller FROM public.seller_profiles WHERE id = v_product.seller_id;
  IF v_seller.shop_lat IS NULL OR v_seller.shop_lng IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='22023',
      MESSAGE='This food shop has not configured its delivery location yet.';
  END IF;

  v_distance_km := 6371 * 2 * asin(sqrt(
    power(sin(radians(v_order.delivery_lat - v_seller.shop_lat) / 2), 2) +
    cos(radians(v_seller.shop_lat)) * cos(radians(v_order.delivery_lat)) *
    power(sin(radians(v_order.delivery_lng - v_seller.shop_lng) / 2), 2)
  ));

  IF v_distance_km > 5 THEN
    RAISE EXCEPTION USING ERRCODE='22023',
      MESSAGE='This food shop delivers only within 5 km of its location.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.enforce_vendor_commission_admin_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF coalesce(auth.jwt()->>'role','') <> 'service_role'
     AND NOT private.has_role('admin'::public.app_role) THEN
    IF TG_OP='INSERT' AND NEW.commission_enabled IS DISTINCT FROM true THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Only administrators can change vendor commission settings.';
    END IF;
    IF TG_OP='UPDATE' AND NEW.commission_enabled IS DISTINCT FROM OLD.commission_enabled THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Only administrators can change vendor commission settings.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.protect_jtbazar_owner_auth_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner_id uuid := '74f4ccd5-04b0-485e-b776-eab4c2ca1371'::uuid;
BEGIN
  IF TG_TABLE_SCHEMA = 'auth' AND TG_TABLE_NAME = 'users' THEN
    IF OLD.id = v_owner_id
       AND (
         (NEW.banned_until IS NOT NULL AND NEW.banned_until IS DISTINCT FROM OLD.banned_until)
         OR (NEW.deleted_at IS NOT NULL AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
       ) THEN
      RAISE EXCEPTION USING ERRCODE='42501',
        MESSAGE='The JTBazar owner account cannot be banned or soft-deleted.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_SCHEMA = 'auth' AND TG_TABLE_NAME = 'mfa_factors' THEN
    IF OLD.user_id = v_owner_id
       AND OLD.status::text = 'verified'
       AND (
         TG_OP = 'DELETE'
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.status::text IS DISTINCT FROM 'verified'
       )
       AND NOT EXISTS (
         SELECT 1 FROM auth.mfa_factors AS f
         WHERE f.user_id = v_owner_id
           AND f.id <> OLD.id
           AND f.status::text = 'verified'
       ) THEN
      RAISE EXCEPTION USING ERRCODE='42501',
        MESSAGE='The JTBazar owner must retain at least one verified MFA factor. Add another factor before removing this one.';
    END IF;

    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_mark_delivery_failed(p_assignment_id uuid, p_reason text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_order_id uuid; v_status text;
begin
  if not coalesce((select a.enabled from public.customer_driver_access a where a.user_id=auth.uid()),false)
     or not exists(select 1 from public.driver_applications d where d.user_id=auth.uid() and d.status='approved') then
    raise exception 'Approved active driver access required' using errcode='42501';
  end if;
  if p_reason not in ('customer_unavailable','address_issue','customer_refused','delivery_failed') then
    raise exception 'Select a valid delivery failure reason' using errcode='22023';
  end if;
  if p_note is not null and char_length(p_note)>1000 then
    raise exception 'Failure note is too long' using errcode='22023';
  end if;
  select a.order_id,a.status into v_order_id,v_status
  from public.driver_assignments a
  where a.id=p_assignment_id and a.driver_user_id=auth.uid()
  for update;
  if v_order_id is null then raise exception 'Assigned delivery not found' using errcode='42501'; end if;
  if v_status not in ('assigned','picked_up') then raise exception 'This delivery cannot be marked failed' using errcode='22023'; end if;
  update public.driver_assignments
    set status='failed', failed_reason=p_reason, failed_note=nullif(btrim(p_note),'')
    where id=p_assignment_id;
  insert into public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
    values(p_assignment_id,v_order_id,auth.uid(),'failed');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_review_driver_application(p_application_id uuid, p_decision text, p_admin_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_decision text;
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  v_decision := case lower(btrim(p_decision))
    when 'approve' then 'approved'
    when 'approved' then 'approved'
    when 'reject' then 'rejected'
    when 'rejected' then 'rejected'
    when 'suspend' then 'suspended'
    when 'suspended' then 'suspended'
    else null
  end;

  if v_decision is null then
    raise exception 'Invalid driver decision' using errcode = '22023';
  end if;

  update public.driver_applications
  set status = v_decision,
      admin_note = nullif(btrim(p_admin_note), ''),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = p_application_id;

  if not found then
    raise exception 'Driver application not found' using errcode = 'P0002';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_list_assigned_orders()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, order_status order_status, customer_name text, customer_phone text, delivery_address jsonb, delivery_lat numeric, delivery_lng numeric, delivery_location_name text, assigned_at timestamp with time zone, assignment_status text, items jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not coalesce((select x.enabled from public.customer_driver_access x where x.user_id=auth.uid()),false) then
   raise exception 'Driver access is disabled for this account' using errcode='42501';
 end if;
 if not exists(select 1 from public.driver_applications d where d.user_id=auth.uid() and d.status='approved') then
   raise exception 'Approved active driver access required' using errcode='42501';
 end if;
 return query
 select a.id,o.id,o.order_number,o.order_status,o.customer_name,o.customer_phone,
        case when a.status in ('delivered','cancelled') then null::jsonb else o.shipping_address_snapshot end,
        case when a.status in ('delivered','cancelled') then null::numeric else o.delivery_lat end,
        case when a.status in ('delivered','cancelled') then null::numeric else o.delivery_lng end,
        case when a.status in ('delivered','cancelled') then null::text else o.delivery_location_name end,
        a.assigned_at,a.status,
        coalesce((select jsonb_agg(jsonb_build_object('name',i.product_name_snapshot,'quantity',i.quantity,'variant',i.variant_snapshot) order by i.created_at)
          from public.order_items i where i.order_id=o.id),'[]'::jsonb)
 from public.driver_assignments a join public.orders o on o.id=a.order_id
 where a.driver_user_id=auth.uid() and a.status in ('assigned','picked_up','delivered','cancelled','failed')
 order by case when a.status in ('delivered','cancelled','failed') then 1 else 0 end,a.assigned_at desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_verify_delivery_otp(p_assignment_id uuid, p_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_order_id uuid; v_hash text; v_expiry timestamptz; v_status text; v_attempts integer;
begin
  if not coalesce((select a.enabled from public.customer_driver_access a where a.user_id=auth.uid()),false)
     or not exists(select 1 from public.driver_applications d where d.user_id=auth.uid() and d.status='approved') then
    raise exception 'Approved active driver access required' using errcode='42501';
  end if;
  select a.order_id,a.delivery_otp_hash,a.delivery_otp_expires_at,a.status,a.delivery_otp_attempts
    into v_order_id,v_hash,v_expiry,v_status,v_attempts
  from public.driver_assignments a where a.id=p_assignment_id and a.driver_user_id=auth.uid() for update;
  if v_order_id is null then raise exception 'Assigned delivery not found' using errcode='42501'; end if;
  if v_status <> 'picked_up' then raise exception 'Parcel must be picked up before OTP verification' using errcode='22023'; end if;
  if v_attempts >= 5 then raise exception 'OTP attempts limit reached. Ask customer to generate a new code.' using errcode='22023'; end if;
  if p_code !~ '^[0-9]{6}$' or v_hash is null or v_expiry is null or v_expiry < now()
     or v_hash <> encode(extensions.digest(p_code,'sha256'),'hex') then
    update public.driver_assignments set delivery_otp_attempts=least(delivery_otp_attempts+1,5) where id=p_assignment_id;
    return false;
  end if;
  update public.driver_assignments set delivery_otp_verified_at=now() where id=p_assignment_id;
  insert into public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
    values(p_assignment_id,v_order_id,auth.uid(),'otp_verified');
  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_assign_driver_to_order(p_order_id uuid, p_driver_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 RAISE EXCEPTION 'Direct order assignment is retired. Create or select a ready delivery batch and assign the driver to that batch from Orders.' USING ERRCODE='0A000';
END $function$
;

CREATE OR REPLACE FUNCTION public.get_driver_system_enabled()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select s.driver_system_enabled from public.store_settings s limit 1), false);
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_manual_order_drivers()
 RETURNS TABLE(driver_user_id uuid, driver_name text, driver_phone text, company_name text, vehicle_type text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  RETURN QUERY SELECT d.user_id,d.full_name,d.phone,d.company_name,d.vehicle_type
    FROM public.driver_applications d
    JOIN public.customer_driver_access cda ON cda.user_id=d.user_id AND cda.enabled
    WHERE d.status='approved' ORDER BY d.full_name;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_driver_system_enabled(p_enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  update public.store_settings
     set driver_system_enabled = p_enabled
   where id = (select s.id from public.store_settings s order by s.id limit 1);

  if not found then
    raise exception 'Store settings row not found' using errcode = 'P0002';
  end if;

  return p_enabled;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.log_manual_order_driver_assignment_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO public.manual_order_driver_assignment_updates(assignment_id,driver_user_id,event_type)
  VALUES(NEW.id,NEW.driver_user_id,'updated');
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_customer_driver_access(p_user_id uuid, p_enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user_id and ur.role = 'customer'::public.app_role
  ) then
    raise exception 'Only customer accounts can receive driver access' using errcode = '22023';
  end if;

  if p_enabled then
    insert into public.customer_driver_access(user_id, enabled, enabled_by, enabled_at, updated_at)
    values (p_user_id, true, auth.uid(), now(), now())
    on conflict (user_id) do update
      set enabled = true, enabled_by = auth.uid(), enabled_at = now(), updated_at = now();
  else
    update public.customer_driver_access
    set enabled = false, updated_at = now()
    where user_id = p_user_id;
  end if;

  return p_enabled;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_my_driver_access()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select coalesce((select a.enabled from public.customer_driver_access a where a.user_id=auth.uid()),false); $function$
;

CREATE OR REPLACE FUNCTION public.normalize_launch_promotion()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(new.show_on_launch, false) then
    new.campaign_type := 'popup';
    new.display_position := null;
  else
    -- A campaign that is not configured as a launch popup must be a homepage banner.
    new.campaign_type := 'banner';
    -- Recover safely if an earlier popup edit cleared the homepage position.
    if new.display_position is null then
      new.display_position := 'hero_banner';
    end if;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  safe_name text;
BEGIN
  safe_name := NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), 150), '');

  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, safe_name)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_set_delivery_proof_path(p_assignment_id uuid, p_storage_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_order_id uuid; v_status text; v_uid text;
begin
  v_uid := auth.uid()::text;
  if not coalesce((select a.enabled from public.customer_driver_access a where a.user_id=auth.uid()),false)
     or not exists(select 1 from public.driver_applications d where d.user_id=auth.uid() and d.status='approved') then
    raise exception 'Approved active driver access required' using errcode='42501';
  end if;
  if p_storage_path is null or p_storage_path !~ ('^' || v_uid || '/delivery_proofs/[A-Za-z0-9_.-]+$') then
    raise exception 'Delivery proof must be uploaded to your own private driver folder' using errcode='22023';
  end if;
  select a.order_id,a.status into v_order_id,v_status from public.driver_assignments a
   where a.id=p_assignment_id and a.driver_user_id=auth.uid() for update;
  if v_order_id is null then raise exception 'Assigned delivery not found' using errcode='42501'; end if;
  if v_status <> 'picked_up' then raise exception 'Proof can only be added after parcel pickup' using errcode='22023'; end if;
  update public.driver_assignments set delivery_proof_path=p_storage_path where id=p_assignment_id;
  insert into public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
    values(p_assignment_id,v_order_id,auth.uid(),'proof_uploaded');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_driver_customers()
 RETURNS TABLE(user_id uuid, email text, full_name text, phone text, driver_enabled boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    coalesce(u.email::text, ''),
    coalesce(p.full_name::text, ''),
    coalesce(p.phone::text, ''),
    coalesce(a.enabled, false)
  from auth.users u
  join public.user_roles ur on ur.user_id = u.id and ur.role = 'customer'::public.app_role
  left join public.profiles p on p.id = u.id
  left join public.customer_driver_access a on a.user_id = u.id
  order by coalesce(p.full_name, ''), coalesce(u.email, '');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_jtbazar_owner_suspension()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.user_id = '74f4ccd5-04b0-485e-b776-eab4c2ca1371'::uuid THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The JTBazar owner account cannot be suspended.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.has_role(requested_role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS role_row
    WHERE role_row.user_id = (SELECT auth.uid())
      AND role_row.role = requested_role
  );
$function$
;

CREATE OR REPLACE FUNCTION private.record_inventory_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  delta integer;
  movement public.inventory_movement_type;
  requested_type text;
  reference_value uuid;
  movement_note text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    delta := NEW.quantity;
    movement := 'initial'::public.inventory_movement_type;
  ELSE
    delta := NEW.quantity - OLD.quantity;
    movement := CASE WHEN delta > 0
      THEN 'restock'::public.inventory_movement_type
      ELSE 'adjustment'::public.inventory_movement_type
    END;
  END IF;

  IF delta = 0 THEN
    RETURN NEW;
  END IF;

  requested_type := NULLIF(pg_catalog.current_setting('paperloom.inventory_movement_type', true), '');
  IF requested_type IS NOT NULL AND requested_type IN ('initial', 'sale', 'restock', 'adjustment', 'return', 'correction') THEN
    movement := requested_type::public.inventory_movement_type;
  END IF;

  reference_value := NULLIF(pg_catalog.current_setting('paperloom.inventory_reference_id', true), '')::uuid;
  movement_note := NULLIF(pg_catalog.current_setting('paperloom.inventory_note', true), '');

  INSERT INTO public.inventory_movements (
    product_id, variant_id, quantity_delta, movement_type, reference_id, note, actor_id
  ) VALUES (
    NEW.product_id, NEW.variant_id, delta, movement, reference_value, movement_note, (SELECT auth.uid())
  );

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_availability(product_ids uuid[])
 RETURNS TABLE(product_id uuid, variant_id uuid, is_available boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF COALESCE(pg_catalog.cardinality(product_ids),0) > 100 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='At most 100 product IDs may be requested.';
  END IF;
  RETURN QUERY
  SELECT p.id, v.id,
    CASE
      WHEN p.is_daily_item THEN
        p.daily_status = 'available'
        AND p.daily_available_on = (now() AT TIME ZONE 'Asia/Karachi')::date
        AND p.daily_available_quantity > 0
      WHEN NOT p.track_inventory THEN true
      ELSE COALESCE(i.quantity > 0, false)
    END
  FROM public.products p
  LEFT JOIN public.product_variants v ON v.product_id = p.id AND v.is_active
  LEFT JOIN public.product_inventory i
    ON i.product_id = p.id AND i.variant_id IS NOT DISTINCT FROM v.id
  WHERE p.publication_status = 'published'::public.publication_status
    AND p.moderation_status = 'approved'
    AND p.stock_verification_status <> 'paused'
    AND p.id = ANY(COALESCE(product_ids, ARRAY[]::uuid[]))
    AND (v.id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM public.product_variants av WHERE av.product_id = p.id AND av.is_active
    ));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.current_user_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT private.has_role('admin'::public.app_role);
$function$
;

CREATE OR REPLACE FUNCTION private.audit_admin_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  target_id uuid;
  details_value jsonb := '{}'::jsonb;
  action_value text := TG_OP;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    IF TG_OP <> 'UPDATE' OR (OLD.order_status = NEW.order_status AND OLD.payment_status = NEW.payment_status) THEN
      RETURN NEW;
    END IF;
    target_id := NEW.id;
    details_value := pg_catalog.jsonb_build_object(
      'old_order_status', OLD.order_status,
      'new_order_status', NEW.order_status,
      'old_payment_status', OLD.payment_status,
      'new_payment_status', NEW.payment_status
    );
  ELSIF TG_TABLE_NAME = 'admin_order_notes' THEN
    target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.order_id ELSE NEW.order_id END;
    details_value := pg_catalog.jsonb_build_object('note_record_id', CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END);
  ELSIF TG_TABLE_NAME = 'product_inventory' THEN
    target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    details_value := pg_catalog.jsonb_build_object(
      'product_id', CASE WHEN TG_OP = 'DELETE' THEN OLD.product_id ELSE NEW.product_id END,
      'old_quantity', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.quantity END,
      'new_quantity', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.quantity END
    );
  ELSIF TG_TABLE_NAME = 'product_variants' THEN
    target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    details_value := pg_catalog.jsonb_build_object(
      'product_id', CASE WHEN TG_OP = 'DELETE' THEN OLD.product_id ELSE NEW.product_id END,
      'option_label', CASE WHEN TG_OP = 'DELETE' THEN OLD.option_label ELSE NEW.option_label END,
      'option_value', CASE WHEN TG_OP = 'DELETE' THEN OLD.option_value ELSE NEW.option_value END
    );
  ELSIF TG_TABLE_NAME = 'products' THEN
    target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    details_value := pg_catalog.jsonb_build_object(
      'slug', CASE WHEN TG_OP = 'DELETE' THEN OLD.slug ELSE NEW.slug END,
      'category_id', CASE WHEN TG_OP = 'DELETE' THEN OLD.category_id ELSE NEW.category_id END,
      'publication_status', CASE WHEN TG_OP = 'DELETE' THEN OLD.publication_status ELSE NEW.publication_status END,
      'price', CASE WHEN TG_OP = 'DELETE' THEN OLD.price ELSE NEW.price END
    );
  ELSIF TG_TABLE_NAME = 'categories' THEN
    target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    details_value := pg_catalog.jsonb_build_object(
      'slug', CASE WHEN TG_OP = 'DELETE' THEN OLD.slug ELSE NEW.slug END,
      'is_active', CASE WHEN TG_OP = 'DELETE' THEN OLD.is_active ELSE NEW.is_active END
    );
  ELSE
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  VALUES ((SELECT auth.uid()), action_value, TG_TABLE_NAME, target_id, details_value);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.enforce_order_status_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE old_rank numeric; new_rank numeric;
BEGIN
  IF NEW.order_status = OLD.order_status THEN RETURN NEW; END IF;
  old_rank := CASE OLD.order_status::text
    WHEN 'pending' THEN 1 WHEN 'confirmed' THEN 2 WHEN 'processing' THEN 3
    WHEN 'shipped' THEN 4 WHEN 'partially_delivered' THEN 4.5 WHEN 'delivered' THEN 5 ELSE 99 END;
  new_rank := CASE NEW.order_status::text
    WHEN 'pending' THEN 1 WHEN 'confirmed' THEN 2 WHEN 'processing' THEN 3
    WHEN 'shipped' THEN 4 WHEN 'partially_delivered' THEN 4.5 WHEN 'delivered' THEN 5 ELSE 99 END;
  IF OLD.order_status::text IN ('delivered','cancelled') THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Delivered or cancelled orders cannot move to another status.';
  END IF;
  IF NEW.order_status::text='cancelled' THEN RETURN NEW; END IF;
  IF new_rank<=old_rank OR new_rank=99 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Order status can only move forward.';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_dashboard_summary()
 RETURNS TABLE(total_products bigint, published_products bigint, active_categories bigint, pending_orders bigint, open_orders bigint, paid_delivered_value numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT pg_catalog.count(*) FROM public.products),
    (SELECT pg_catalog.count(*) FROM public.products WHERE publication_status = 'published'::public.publication_status),
    (SELECT pg_catalog.count(*) FROM public.categories WHERE is_active),
    (SELECT pg_catalog.count(*) FROM public.orders WHERE order_status = 'pending'::public.order_status),
    (SELECT pg_catalog.count(*) FROM public.orders WHERE order_status IN ('pending'::public.order_status, 'confirmed'::public.order_status, 'processing'::public.order_status)),
    COALESCE((
      SELECT pg_catalog.sum(total)
      FROM public.orders
      WHERE order_status = 'delivered'::public.order_status
        AND payment_status = 'paid'::public.payment_status
    ), 0)::numeric;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.log_driver_assignment_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_event text;
begin
  if tg_op = 'INSERT' then
    v_event := 'assigned';
  elsif new.status is distinct from old.status then
    v_event := case new.status
      when 'cancelled' then 'cancelled'
      when 'picked_up' then 'picked_up'
      when 'delivered' then 'delivered'
      else 'reassigned'
    end;
  elsif new.driver_user_id is distinct from old.driver_user_id then
    v_event := 'reassigned';
  else
    return new;
  end if;

  insert into public.driver_assignment_history
    (assignment_id, order_id, driver_user_id, assigned_by, event_type, assignment_status)
  values
    (new.id, new.order_id, new.driver_user_id, new.assigned_by, v_event, new.status);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.create_order(p_customer_id uuid, p_customer_name text, p_customer_phone text, p_shipping_address jsonb, p_items jsonb, p_customer_email text DEFAULT NULL::text, p_delivery_fee numeric DEFAULT 0, p_payment_method payment_method DEFAULT 'unconfirmed'::payment_method, p_customer_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  line record;
  product_lock_id uuid;
  product_row public.products%ROWTYPE;
  variant_row public.product_variants%ROWTYPE;
  inventory_row public.product_inventory%ROWTYPE;
  item_product_id uuid;
  item_variant_id uuid;
  item_quantity integer;
  item_price numeric(12, 2);
  item_snapshot jsonb;
  subtotal_value numeric(16, 2) := 0;
  order_id_value uuid;
BEGIN
  IF p_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = p_customer_id) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Customer account was not found.';
  END IF;
  IF p_customer_name IS NULL OR char_length(btrim(p_customer_name)) NOT BETWEEN 1 AND 150 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer name is required.';
  END IF;
  IF p_customer_phone IS NULL OR char_length(btrim(p_customer_phone)) NOT BETWEEN 7 AND 32 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer phone number is required.';
  END IF;
  IF p_customer_email IS NOT NULL AND p_customer_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer email is required.';
  END IF;
  IF jsonb_typeof(p_shipping_address) <> 'object'
     OR NULLIF(btrim(p_shipping_address ->> 'address_line_1'), '') IS NULL
     OR NULLIF(btrim(p_shipping_address ->> 'city'), '') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A complete shipping address is required.';
  END IF;
  IF p_delivery_fee IS NULL OR p_delivery_fee < 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Delivery fee must be non-negative.';
  END IF;
  IF p_payment_method IS NULL OR p_payment_method = 'unconfirmed'::public.payment_method THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A configured payment method is required.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Between one and fifty order lines are required.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    WHERE input_line.product_id IS NULL OR input_line.quantity IS NULL OR input_line.quantity NOT BETWEEN 1 AND 99
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Order lines require a product and a quantity between one and ninety-nine.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    GROUP BY input_line.product_id, input_line.variant_id
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Duplicate order lines are not accepted.';
  END IF;

  FOR product_lock_id IN
    SELECT DISTINCT input_line.product_id
    FROM jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    ORDER BY input_line.product_id
  LOOP
    PERFORM 1 FROM public.products AS p WHERE p.id = product_lock_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product was not found.';
    END IF;
  END LOOP;

  FOR line IN
    SELECT * FROM jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
  LOOP
    item_product_id := line.product_id;
    item_variant_id := line.variant_id;
    item_quantity := line.quantity;

    SELECT * INTO product_row FROM public.products AS p WHERE p.id = item_product_id;
    IF product_row.seller_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.seller_profiles AS s WHERE s.id = product_row.seller_id AND s.user_id = p_customer_id) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Vendors cannot purchase their own products.';
    END IF;
    IF product_row.publication_status <> 'published'::public.publication_status THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product is no longer published.';
    END IF;
    IF product_row.currency <> 'PKR' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The product currency does not match the configured store currency.';
    END IF;

    IF item_variant_id IS NOT NULL THEN
      SELECT * INTO variant_row
      FROM public.product_variants AS v
      WHERE v.id = item_variant_id
        AND v.product_id = item_product_id
        AND v.is_active
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A selected product variant is unavailable.';
      END IF;
      item_price := COALESCE(variant_row.price_override, product_row.price);
      item_snapshot := pg_catalog.jsonb_build_object(
        'label', variant_row.option_label,
        'value', variant_row.option_value,
        'attributes', variant_row.attributes
      );
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.product_variants AS v
        WHERE v.product_id = item_product_id AND v.is_active
      ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A product variant must be selected.';
      END IF;
      item_price := product_row.price;
      item_snapshot := '{}'::jsonb;
    END IF;

    IF product_row.track_inventory THEN
      SELECT * INTO inventory_row
      FROM public.product_inventory AS i
      WHERE i.product_id = item_product_id
        AND i.variant_id IS NOT DISTINCT FROM item_variant_id
      FOR UPDATE;
      IF NOT FOUND OR inventory_row.quantity < item_quantity THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Insufficient product availability.';
      END IF;
    END IF;

    subtotal_value := subtotal_value + (item_price * item_quantity);
  END LOOP;

  INSERT INTO public.orders (
    customer_id, customer_name, customer_phone, customer_email,
    shipping_address_snapshot, customer_note, currency, subtotal,
    delivery_fee, payment_method, payment_status, order_status
  ) VALUES (
    p_customer_id, btrim(p_customer_name), btrim(p_customer_phone), NULLIF(btrim(COALESCE(p_customer_email, '')), ''),
    p_shipping_address, NULLIF(btrim(COALESCE(p_customer_note, '')), ''), 'PKR',
    subtotal_value, p_delivery_fee, p_payment_method, 'pending'::public.payment_status, 'pending'::public.order_status
  ) RETURNING id INTO order_id_value;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'sale', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_reference_id', order_id_value::text, true);

  FOR line IN
    SELECT * FROM jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
  LOOP
    item_product_id := line.product_id;
    item_variant_id := line.variant_id;
    item_quantity := line.quantity;

    SELECT * INTO product_row FROM public.products AS p WHERE p.id = item_product_id;
    IF item_variant_id IS NOT NULL THEN
      SELECT * INTO variant_row FROM public.product_variants AS v
      WHERE v.id = item_variant_id AND v.product_id = item_product_id AND v.is_active;
      item_price := COALESCE(variant_row.price_override, product_row.price);
      item_snapshot := pg_catalog.jsonb_build_object('label', variant_row.option_label, 'value', variant_row.option_value, 'attributes', variant_row.attributes);
    ELSE
      item_price := product_row.price;
      item_snapshot := '{}'::jsonb;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name_snapshot, sku_snapshot,
      variant_snapshot, product_snapshot, quantity, unit_price
    ) VALUES (
      order_id_value, item_product_id, item_variant_id, product_row.name,
      COALESCE(variant_row.sku, product_row.sku), item_snapshot,
      pg_catalog.jsonb_build_object('slug', product_row.slug, 'short_description', product_row.short_description, 'currency', product_row.currency),
      item_quantity, item_price
    );

    IF product_row.track_inventory THEN
      UPDATE public.product_inventory AS i
      SET quantity = i.quantity - item_quantity
      WHERE i.product_id = item_product_id
        AND i.variant_id IS NOT DISTINCT FROM item_variant_id;
    END IF;

    variant_row := NULL;
  END LOOP;

  RETURN order_id_value;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_decide_marketplace_case(p_case_id uuid, p_status text, p_decision text)
 RETURNS marketplace_cases
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result_row public.marketplace_cases;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.'; END IF;
  IF p_status NOT IN ('approved', 'rejected', 'resolved') THEN RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid marketplace case decision.'; END IF;
  UPDATE public.marketplace_cases SET status = p_status, admin_decision = NULLIF(p_decision, ''), decided_by = (SELECT auth.uid()), decided_at = now(), updated_at = now() WHERE id = p_case_id RETURNING * INTO result_row;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Marketplace case was not found.'; END IF;
  INSERT INTO public.admin_audit_logs (actor_id, action, entity, entity_id, details) VALUES ((SELECT auth.uid()), 'UPDATE', 'marketplace_cases', result_row.id, jsonb_build_object('status', p_status, 'decision', p_decision));
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_cancel_driver_assignment(p_assignment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  update public.driver_assignments
  set status = 'cancelled'
  where id = p_assignment_id and status in ('assigned','picked_up');
  if not found then
    raise exception 'Active assignment not found or already completed' using errcode = 'P0002';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_get_delivery_pricing_settings()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.delivery_pricing_settings%rowtype;
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode='42501', message='Administrator access is required.';
  end if;
  select * into v from public.delivery_pricing_settings where singleton=true;
  return jsonb_build_object('origin_lat',v.origin_lat,'origin_lng',v.origin_lng,
    'origin_address',v.origin_address,'slabs',v.slabs,'updated_at',v.updated_at);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.current_user_is_vendor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.role = 'vendor'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_adjust_inventory(p_inventory_id uuid, p_new_quantity integer, p_note text)
 RETURNS product_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result_row public.product_inventory;
  old_quantity integer;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF p_new_quantity < 0 THEN RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Quantity cannot be negative.'; END IF;
  SELECT i.quantity INTO old_quantity
  FROM public.product_inventory i
  WHERE i.id = p_inventory_id
    AND EXISTS (SELECT 1 FROM public.products p JOIN public.seller_profiles s ON s.id = p.seller_id WHERE p.id = i.product_id AND s.user_id = (SELECT auth.uid()) AND s.status = 'approved')
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Inventory access was denied.'; END IF;
  UPDATE public.product_inventory i
  SET quantity = p_new_quantity, updated_at = now()
  WHERE i.id = p_inventory_id
  RETURNING i.* INTO result_row;
  IF p_new_quantity <> old_quantity THEN
    INSERT INTO public.inventory_movements (product_id, quantity_delta, movement_type, note, actor_id)
    SELECT i.product_id, p_new_quantity - old_quantity, 'adjustment'::public.inventory_movement_type, NULLIF(p_note, ''), (SELECT auth.uid())
    FROM public.product_inventory i WHERE i.id = p_inventory_id;
  END IF;
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_get_commission_preview(p_category_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rate numeric(6,2); v_seller public.seller_profiles;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Sign in required.'; END IF;
  SELECT * INTO v_seller FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved' FOR SHARE;
  IF NOT FOUND OR coalesce(v_seller.vendor_locked,false) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='An unlocked, approved seller account is required.';
  END IF;
  IF NOT coalesce(v_seller.commission_enabled,true) THEN RETURN 0; END IF;
  IF p_category_id IS NULL THEN
    SELECT default_percent INTO v_rate FROM public.commission_settings WHERE singleton=true;
  ELSE
    SELECT coalesce((s.category_rates->>p_category_id::text)::numeric,s.default_percent,0)
    INTO v_rate FROM public.commission_settings s WHERE s.singleton=true;
  END IF;
  RETURN coalesce(v_rate,0);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.capture_order_delivery_timestamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.order_status::text = 'delivered' AND NEW.delivered_at IS NULL THEN
    NEW.delivered_at := now();
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_marketplace_return_window()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order_status text;
  v_delivered_at timestamptz;
  v_return_days integer;
BEGIN
  IF NEW.case_type = 'return' THEN
    SELECT o.order_status::text, o.delivered_at
      INTO v_order_status, v_delivered_at
    FROM public.orders AS o
    WHERE o.id = NEW.order_id
      AND o.customer_id = NEW.buyer_id;

    IF NOT FOUND OR v_order_status <> 'delivered' OR v_delivered_at IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'A return can only be requested for a delivered order.';
    END IF;

    SELECT COALESCE(s.return_window_days, 7)
      INTO v_return_days
    FROM public.store_settings AS s
    WHERE s.id = 'default';

    v_return_days := COALESCE(v_return_days, 7);

    IF now() > v_delivered_at + make_interval(days => v_return_days) THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'The return request period has expired.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_driver_cash_reconciliation()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, customer_name text, driver_user_id uuid, driver_name text, payment_method text, order_total numeric, collected_amount numeric, reconciled_amount numeric, reconciled_at timestamp with time zone, reconciliation_note text, delivered_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query
 select a.id,o.id,o.order_number::text,o.customer_name::text,a.driver_user_id,coalesce(d.full_name::text,'Driver'),
   o.payment_method::text,o.total,a.cod_collected_amount,a.cash_reconciled_amount,a.cash_reconciled_at,
   a.cash_reconciliation_note,a.delivered_at
 from public.driver_assignments a join public.orders o on o.id=a.order_id
 left join public.driver_applications d on d.user_id=a.driver_user_id
 where a.status='delivered' and o.payment_method='cod'::public.payment_method
 order by (a.cash_reconciled_at is null) desc,a.delivered_at desc limit 500;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_confirm_orders_with_delivery_batch(p_order_ids uuid[], p_ready_item_ids uuid[], p_expected_delivery_date date, p_delivery_window_start time without time zone, p_delivery_window_end time without time zone, p_delivery_note text DEFAULT NULL::text, p_delivery_fee_override numeric DEFAULT NULL::numeric, p_fee_adjustment_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_anchor public.orders;v_order public.orders;v_settings public.store_settings;v_batch public.delivery_batches;
  v_batch_id uuid;v_default_fee numeric(12,2);v_fee numeric(12,2);v_id uuid;v_phone text;
  v_count integer;v_existing_count integer;v_existing_batch_id uuid;v_is_first boolean;v_has_food boolean:=false;v_order_has_food boolean:=false;
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception using errcode='42501',message='JTBazar authenticator verification is required.'; end if;
  if not private.has_role('admin'::public.app_role) then raise exception using errcode='42501',message='Administrator access required.'; end if;
  if p_order_ids is null or cardinality(p_order_ids)<1 or cardinality(p_order_ids)>20 then raise exception using errcode='22023',message='Select between one and twenty orders.'; end if;
  if (select count(distinct x) from unnest(p_order_ids) x)<>cardinality(p_order_ids) then raise exception using errcode='22023',message='Duplicate orders are not allowed.'; end if;
  select * into v_anchor from public.orders where id=p_order_ids[1] for update;
  if not found or v_anchor.order_status<>'pending'::public.order_status then raise exception using errcode='22023',message='The primary order must still be pending confirmation.'; end if;
  v_phone:=private.normalize_pk_phone(v_anchor.customer_phone);
  select * into v_settings from public.store_settings where id='default';
  v_default_fee:=case when coalesce(v_settings.free_delivery_enabled,false) then 0 else v_settings.delivery_fee end;
  select count(distinct dbo.batch_id),min(dbo.batch_id::text)::uuid into v_existing_count,v_existing_batch_id
  from public.delivery_batch_orders dbo join public.delivery_batches db on db.id=dbo.batch_id
  where dbo.order_id=any(p_order_ids) and db.status='scheduled';
  if v_existing_count>1 then raise exception using errcode='22023',message='Selected orders belong to different active delivery batches. Please select orders from one batch only.'; end if;
  if v_existing_count=1 then
    select * into v_batch from public.delivery_batches where id=v_existing_batch_id for update;
    v_batch_id:=v_existing_batch_id;v_fee:=v_batch.delivery_fee;
    if p_delivery_fee_override is not null and p_delivery_fee_override<>v_fee then raise exception using errcode='22023',message='This customer already has an active delivery batch. Its delivery fee is already set; adjust the existing batch separately.'; end if;
  else
    v_fee:=coalesce(p_delivery_fee_override,v_default_fee);
    if v_fee<0 then raise exception using errcode='22023',message='Delivery fee cannot be negative.'; end if;
    if v_fee<>v_default_fee and nullif(btrim(coalesce(p_fee_adjustment_reason,'')),'') is null then raise exception using errcode='22023',message='A reason is required when changing the standard delivery fee.'; end if;
    insert into public.delivery_batches(customer_id,customer_phone,delivery_fee,fee_adjustment_reason,expected_delivery_date,delivery_window_start,delivery_window_end,delivery_note,created_by)
    values(v_anchor.customer_id,v_anchor.customer_phone,v_fee,nullif(btrim(p_fee_adjustment_reason),''),case when v_has_food then p_expected_delivery_date else null end,case when v_has_food then p_delivery_window_start else null end,case when v_has_food then p_delivery_window_end else null end,nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),auth.uid()) returning id into v_batch_id;
  end if;
  select count(*) into v_count from public.orders where id=any(p_order_ids) and order_status in ('pending'::public.order_status,'confirmed'::public.order_status,'processing'::public.order_status);
  if v_count<>cardinality(p_order_ids) then raise exception using errcode='22023',message='Every selected order must be active and eligible for delivery.'; end if;
  select exists(
    select 1 from public.order_items oi
    join public.products p on p.id=oi.product_id
    left join public.categories c on c.id=p.category_id
    where oi.order_id=any(p_order_ids)
      and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)
  ) into v_has_food;
  if v_existing_count=1 then
    select v_has_food or exists(
      select 1 from public.delivery_batch_orders dbo
      join public.order_items oi on oi.order_id=dbo.order_id
      join public.products p on p.id=oi.product_id
      left join public.categories c on c.id=p.category_id
      where dbo.batch_id=v_existing_batch_id
        and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)
    ) into v_has_food;
  end if;
  if v_has_food and (p_expected_delivery_date is null or p_delivery_window_start is null or p_delivery_window_end is null or p_delivery_window_end<=p_delivery_window_start) then
    raise exception using errcode='22023',message='Food orders require a valid delivery date and time window.';
  end if;
  if exists(select 1 from public.orders o where o.id=any(p_order_ids) and not ((v_anchor.customer_id is not null and o.customer_id=v_anchor.customer_id) or (private.normalize_pk_phone(o.customer_phone)=v_phone and length(v_phone)>=10))) then raise exception using errcode='22023',message='Selected orders must belong to the same customer.'; end if;
  if v_existing_count=1 then
    update public.delivery_batches set expected_delivery_date=case when v_has_food then p_expected_delivery_date else null end,delivery_window_start=case when v_has_food then p_delivery_window_start else null end,delivery_window_end=case when v_has_food then p_delivery_window_end else null end,delivery_note=nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),updated_at=now() where id=v_batch_id;
    update public.orders o set expected_delivery_date=case when exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=o.id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) then p_expected_delivery_date else null end,
      delivery_window_start=case when exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=o.id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) then p_delivery_window_start else null end,
      delivery_window_end=case when exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=o.id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) then p_delivery_window_end else null end,
      delivery_note=nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),delivery_timing_confirmed_at=case when exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=o.id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) then now() else null end,
      delivery_timing_confirmed_by=case when exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=o.id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) then auth.uid() else null end,updated_at=now()
    where o.id in (select order_id from public.delivery_batch_orders where batch_id=v_batch_id);
  else
    -- The batch was created before the selected order items were classified.
    -- Persist the food-only timing now that v_has_food is known.
    update public.delivery_batches
    set expected_delivery_date=case when v_has_food then p_expected_delivery_date else null end,
        delivery_window_start=case when v_has_food then p_delivery_window_start else null end,
        delivery_window_end=case when v_has_food then p_delivery_window_end else null end,
        updated_at=now()
    where id=v_batch_id;
  end if;
  for v_id in select unnest(p_order_ids) loop
    select * into v_order from public.orders where id=v_id for update;
    if not exists(select 1 from public.delivery_batch_orders where batch_id=v_batch_id and order_id=v_id) then
      v_is_first:=(v_existing_count=0 and v_id=p_order_ids[1]);
      update public.orders set delivery_fee=case when v_is_first then v_fee else 0 end where id=v_id;
      insert into public.delivery_batch_orders(batch_id,order_id,fee_allocated) values(v_batch_id,v_id,case when v_is_first then v_fee else 0 end);
    end if;
    select exists(select 1 from public.order_items oi join public.products p on p.id=oi.product_id left join public.categories c on c.id=p.category_id where oi.order_id=v_id and (coalesce(c.name,'') ilike '%food%' or coalesce(c.name,'') ilike '%grocery%' or p.food_product_type is not null)) into v_order_has_food;
    update public.orders set expected_delivery_date=case when v_order_has_food then p_expected_delivery_date else null end,delivery_window_start=case when v_order_has_food then p_delivery_window_start else null end,delivery_window_end=case when v_order_has_food then p_delivery_window_end else null end,
      delivery_note=nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),delivery_timing_confirmed_at=case when v_order_has_food then now() else null end,delivery_timing_confirmed_by=case when v_order_has_food then auth.uid() else null end,
      confirmation_status='confirmed',confirmed_at=case when order_status='pending'::public.order_status then now() else confirmed_at end,
      confirmed_by=case when order_status='pending'::public.order_status then auth.uid() else confirmed_by end,
      confirmation_note='Delivery grouped in batch '||(select batch_number from public.delivery_batches where id=v_batch_id),
      order_status=case when order_status='pending'::public.order_status then 'confirmed'::public.order_status else order_status end,updated_at=now() where id=v_id;
  end loop;
  if coalesce(cardinality(p_ready_item_ids),0)>0 then
    if exists(select 1 from public.order_items oi where oi.id=any(p_ready_item_ids) and (oi.order_id<>all(p_order_ids) or (oi.delivery_status<>'pending' or oi.vendor_fulfillment_status='cancelled') or exists(select 1 from public.delivery_batch_items bi where bi.order_item_id=oi.id))) then raise exception using errcode='22023',message='Only pending, unassigned items from the selected orders can be added to this delivery.'; end if;
    insert into public.delivery_batch_items(batch_id,order_item_id) select v_batch_id,oi.id from public.order_items oi where oi.id=any(p_ready_item_ids);
    update public.order_items set delivery_status='ready' where id=any(p_ready_item_ids);
  end if;
  insert into public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  values(auth.uid(),'UPDATE','delivery_batches',v_batch_id,jsonb_build_object('batch_id',v_batch_id,'order_ids',p_order_ids,'ready_item_ids',coalesce(p_ready_item_ids,'{}'::uuid[]),'delivery_fee',v_fee,'default_fee',v_default_fee,'fee_adjustment_reason',p_fee_adjustment_reason,'reused_existing_batch',v_existing_count=1));
  return v_batch_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_order_driver_assignments(p_order_ids uuid[])
 RETURNS TABLE(order_id uuid, driver_name text, driver_phone text, assignment_status text, assigned_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select distinct on (a.order_id)
    a.order_id,
    coalesce(d.full_name::text, ''),
    coalesce(d.phone::text, ''),
    a.status,
    a.assigned_at
  from public.driver_assignments a
  left join public.driver_applications d on d.user_id = a.driver_user_id
  where a.order_id = any(coalesce(p_order_ids, '{}'::uuid[]))
  order by a.order_id, a.assigned_at desc, a.id desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.place_order(p_customer_name text, p_customer_phone text, p_customer_email text, p_shipping_address jsonb, p_items jsonb, p_idempotency_key text, p_customer_note text DEFAULT NULL::text, p_delivery_lat numeric DEFAULT NULL::numeric, p_delivery_lng numeric DEFAULT NULL::numeric, p_delivery_location_name text DEFAULT NULL::text, p_delivery_location_captured_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(order_id uuid, order_number text, subtotal numeric, delivery_fee numeric, total numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  line record;
  product_lock_id uuid;
  product_row public.products%ROWTYPE;
  seller_row public.seller_profiles%ROWTYPE;
  inventory_row public.product_inventory%ROWTYPE;
  v_buyer_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_item_quantity integer;
  v_item_price numeric(12, 2);
  v_variant_sku text;
  v_variant_snapshot jsonb;
  v_subtotal numeric(16, 2) := 0;
  v_delivery_fee numeric(16, 2) := 250;
  v_cod_enabled boolean := true;
  v_free_delivery_enabled boolean := false;
  v_seller record;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  v_buyer_id := (SELECT auth.uid());
  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sign in before placing an order.';
  END IF;

  IF p_customer_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_customer_name)) NOT BETWEEN 1 AND 150 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer name is required.';
  END IF;
  IF p_customer_phone IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_customer_phone)) NOT BETWEEN 7 AND 32 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer phone number is required.';
  END IF;
  IF p_customer_email IS NOT NULL AND pg_catalog.btrim(p_customer_email) <> ''
     AND p_customer_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid customer email is required.';
  END IF;
  IF p_shipping_address IS NULL OR pg_catalog.jsonb_typeof(p_shipping_address) <> 'object'
     OR NULLIF(pg_catalog.btrim(p_shipping_address ->> 'address_line_1'), '') IS NULL
     OR NULLIF(pg_catalog.btrim(p_shipping_address ->> 'city'), '') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A complete shipping address is required.';
  END IF;
  IF pg_catalog.octet_length(p_shipping_address::text) > 20000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The shipping address is too long.';
  END IF;
  IF p_idempotency_key IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_idempotency_key)) NOT BETWEEN 8 AND 120 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid checkout key is required.';
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Between one and fifty order lines are required.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    WHERE input_line.product_id IS NULL
       OR input_line.quantity IS NULL
       OR input_line.quantity NOT BETWEEN 1 AND 99
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Order lines require a product and a quantity between one and ninety-nine.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    GROUP BY input_line.product_id, input_line.variant_id
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Duplicate order lines are not accepted.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_buyer_id::text || ':' || pg_catalog.btrim(p_idempotency_key), 0)
  );

  SELECT o.id INTO v_order_id
  FROM public.orders AS o
  WHERE o.customer_id = v_buyer_id
    AND o.idempotency_key = pg_catalog.btrim(p_idempotency_key);

  IF v_order_id IS NOT NULL THEN
    RETURN QUERY
    SELECT o.id, o.order_number, o.subtotal, o.delivery_fee, o.total
    FROM public.orders AS o
    WHERE o.id = v_order_id;
    RETURN;
  END IF;

  SELECT s.delivery_fee, s.cod_enabled, s.free_delivery_enabled
  INTO v_delivery_fee, v_cod_enabled, v_free_delivery_enabled
  FROM public.store_settings AS s
  WHERE s.id = 'default';

  IF NOT FOUND THEN
    v_delivery_fee := 250;
    v_cod_enabled := true;
    v_free_delivery_enabled := false;
  END IF;
  IF v_free_delivery_enabled THEN
    v_delivery_fee := 0;
  END IF;
  IF NOT v_cod_enabled THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cash on delivery is currently unavailable.';
  END IF;

  FOR product_lock_id IN
    SELECT DISTINCT input_line.product_id
    FROM pg_catalog.jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
    ORDER BY input_line.product_id
  LOOP
    PERFORM 1 FROM public.products AS p WHERE p.id = product_lock_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product was not found.';
    END IF;
  END LOOP;

  FOR line IN
    SELECT *
    FROM pg_catalog.jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
  LOOP
    SELECT * INTO product_row FROM public.products AS p WHERE p.id = line.product_id;

    IF product_row.publication_status <> 'published'::public.publication_status THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product is no longer published.';
    END IF;
    IF product_row.moderation_status <> 'approved' OR product_row.stock_verification_status = 'paused' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product is not currently available.';
    END IF;
    IF product_row.currency <> 'PKR' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The product currency does not match the store currency.';
    END IF;

    IF product_row.seller_id IS NOT NULL THEN
      SELECT * INTO seller_row FROM public.seller_profiles AS s WHERE s.id = product_row.seller_id;
      IF NOT FOUND OR seller_row.status <> 'approved' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An order product seller is not currently approved.';
      END IF;
      IF seller_row.user_id = v_buyer_id THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Vendors cannot purchase their own products.';
      END IF;
    END IF;

    IF line.variant_id IS NOT NULL THEN
      PERFORM 1 FROM public.product_variants AS v
      WHERE v.id = line.variant_id AND v.product_id = product_row.id AND v.is_active
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A selected product variant is unavailable.';
      END IF;
      v_item_price := NULL;
      v_variant_snapshot := NULL;
      v_variant_sku := NULL;
      SELECT COALESCE(v.price_override, product_row.price),
             pg_catalog.jsonb_build_object('label', v.option_label, 'value', v.option_value, 'attributes', v.attributes),
             v.sku
      INTO v_item_price, v_variant_snapshot, v_variant_sku
      FROM public.product_variants AS v
      WHERE v.id = line.variant_id AND v.product_id = product_row.id AND v.is_active;
      IF v_item_price IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A selected product variant is unavailable.';
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.product_variants AS v
        WHERE v.product_id = product_row.id AND v.is_active
      ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A product variant must be selected.';
      END IF;
      v_item_price := product_row.price;
      v_variant_snapshot := '{}'::jsonb;
      v_variant_sku := NULL;
    END IF;

    v_item_quantity := line.quantity;

    IF product_row.track_inventory THEN
      SELECT * INTO inventory_row
      FROM public.product_inventory AS i
      WHERE i.product_id = product_row.id
        AND i.variant_id IS NOT DISTINCT FROM line.variant_id
      FOR UPDATE;
      IF NOT FOUND OR inventory_row.quantity < v_item_quantity THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Insufficient product availability.';
      END IF;
    END IF;

    v_subtotal := v_subtotal + (v_item_price * v_item_quantity);
  END LOOP;

  INSERT INTO public.orders (
    customer_id, customer_name, customer_phone, customer_email,
    shipping_address_snapshot, customer_note, currency, subtotal,
    delivery_fee, payment_method, payment_status, order_status,
    delivery_lat, delivery_lng, delivery_location_name, delivery_location_captured_at,
    idempotency_key
  ) VALUES (
    v_buyer_id,
    pg_catalog.btrim(p_customer_name),
    pg_catalog.btrim(p_customer_phone),
    (SELECT u.email FROM auth.users AS u WHERE u.id = v_buyer_id),
    p_shipping_address,
    NULLIF(pg_catalog.btrim(COALESCE(p_customer_note, '')), ''),
    'PKR',
    v_subtotal,
    v_delivery_fee,
    'cod'::public.payment_method,
    'pending'::public.payment_status,
    'pending'::public.order_status,
    p_delivery_lat,
    p_delivery_lng,
    NULLIF(pg_catalog.btrim(COALESCE(p_delivery_location_name, '')), ''),
    p_delivery_location_captured_at,
    pg_catalog.btrim(p_idempotency_key)
  )
  RETURNING id, orders.order_number INTO v_order_id, v_order_number;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'sale', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_reference_id', v_order_id::text, true);
  PERFORM pg_catalog.set_config('jtbazar.checkout_items', p_items::text, true);

  FOR line IN
    SELECT *
    FROM pg_catalog.jsonb_to_recordset(p_items) AS input_line(product_id uuid, variant_id uuid, quantity integer)
  LOOP
    SELECT * INTO product_row FROM public.products AS p WHERE p.id = line.product_id;

    IF line.variant_id IS NOT NULL THEN
      SELECT COALESCE(v.price_override, product_row.price),
             pg_catalog.jsonb_build_object('label', v.option_label, 'value', v.option_value, 'attributes', v.attributes),
             v.sku
      INTO v_item_price, v_variant_snapshot, v_variant_sku
      FROM public.product_variants AS v
      WHERE v.id = line.variant_id AND v.product_id = product_row.id AND v.is_active;
    ELSE
      v_item_price := product_row.price;
      v_variant_snapshot := '{}'::jsonb;
      v_variant_sku := NULL;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, seller_id, seller_name_snapshot,
      product_name_snapshot, sku_snapshot, variant_snapshot, product_snapshot,
      quantity, unit_price
    ) VALUES (
      v_order_id,
      product_row.id,
      line.variant_id,
      product_row.seller_id,
      (SELECT s.shop_name FROM public.seller_profiles AS s WHERE s.id = product_row.seller_id),
      product_row.name,
      COALESCE(v_variant_sku, product_row.sku),
      v_variant_snapshot,
      pg_catalog.jsonb_build_object(
        'slug', product_row.slug,
        'short_description', product_row.short_description,
        'currency', product_row.currency
      ),
      line.quantity,
      v_item_price
    );

    IF product_row.track_inventory THEN
      UPDATE public.product_inventory AS i
      SET quantity = i.quantity - line.quantity
      WHERE i.product_id = product_row.id
        AND i.variant_id IS NOT DISTINCT FROM line.variant_id;
    END IF;
  END LOOP;

  INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
  VALUES (
    v_buyer_id,
    'order',
    'Order ' || v_order_number || ' received',
    'We received your cash-on-delivery order. Track its status from your account.',
    v_order_id
  );

  FOR v_seller IN
    SELECT DISTINCT s.user_id, s.shop_name
    FROM public.order_items AS oi
    JOIN public.seller_profiles AS s ON s.id = oi.seller_id
    WHERE oi.order_id = v_order_id
  LOOP
    INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
    VALUES (
      v_seller.user_id,
      'order',
      'New order for ' || v_seller.shop_name,
      'A buyer placed order ' || v_order_number || '. Review the items in your seller dashboard.',
      v_order_id
    );
  END LOOP;

  RETURN QUERY
  SELECT o.id, o.order_number, o.subtotal, o.delivery_fee, o.total FROM public.orders o WHERE o.id = v_order_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.touch_marketplace_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $function$
;

CREATE OR REPLACE FUNCTION private.enforce_marketplace_order_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE product_row public.products; seller_row public.seller_profiles;
BEGIN
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO product_row FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR product_row.publication_status <> 'published'::public.publication_status OR product_row.moderation_status <> 'approved' OR product_row.stock_verification_status = 'paused' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This product is not currently available for ordering.';
  END IF;
  IF product_row.seller_id IS NOT NULL THEN
    SELECT * INTO seller_row FROM public.seller_profiles WHERE id = product_row.seller_id;
    NEW.seller_id := seller_row.id;
    NEW.seller_name_snapshot := seller_row.shop_name;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_order_status_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  notification_title text;
  notification_body text;
BEGIN
  IF NEW.customer_id IS NOT NULL AND OLD.order_status IS DISTINCT FROM NEW.order_status THEN
    CASE NEW.order_status::text
      WHEN 'pending' THEN
        notification_title := 'Order received';
        notification_body := 'We have received your order ' || NEW.order_number || ' and will contact you to confirm it.';
      WHEN 'confirmed' THEN
        notification_title := 'Your order is confirmed';
        notification_body := 'Your order ' || NEW.order_number || ' has been confirmed. We are getting it ready.';
      WHEN 'processing' THEN
        notification_title := 'Your order is being prepared';
        notification_body := 'Our team is preparing your order ' || NEW.order_number || ' for delivery.';
      WHEN 'shipped' THEN
        notification_title := 'Your order has been shipped';
        notification_body := 'Your order ' || NEW.order_number || ' is on its way. Please keep your phone available for delivery.';
      WHEN 'delivered' THEN
        notification_title := 'Your order has been delivered';
        notification_body := 'Your order ' || NEW.order_number || ' has been delivered. We hope you enjoy your purchase.';
      WHEN 'cancelled' THEN
        notification_title := 'Your order was cancelled';
        notification_body := 'Your order ' || NEW.order_number || ' has been cancelled. Contact JTBazar support if you need help.';
      ELSE
        notification_title := 'Order status changed';
        notification_body := 'The status of order ' || NEW.order_number || ' has changed to ' || pg_catalog.replace(NEW.order_status::text, '_', ' ') || '.';
    END CASE;

    INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
    VALUES (NEW.customer_id, 'order'::public.notification_kind, notification_title, notification_body, NEW.id);
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_adjust_inventory(p_inventory_id uuid, p_new_quantity integer, p_note text DEFAULT NULL::text)
 RETURNS product_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  inventory_row public.product_inventory;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;
  IF p_new_quantity IS NULL OR p_new_quantity < 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Inventory quantity must be zero or greater.';
  END IF;
  IF p_note IS NOT NULL AND pg_catalog.char_length(p_note) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Inventory note is too long.';
  END IF;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'adjustment', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_note', COALESCE(NULLIF(pg_catalog.btrim(p_note), ''), 'Admin adjustment'), true);

  UPDATE public.product_inventory
  SET quantity = p_new_quantity
  WHERE id = p_inventory_id
  RETURNING * INTO inventory_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Inventory record was not found.';
  END IF;
  RETURN inventory_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.touch_store_settings_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.subscribe_newsletter(p_email text, p_source text DEFAULT 'storefront'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  clean_email text;
  clean_source text;
BEGIN
  clean_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
  clean_source := pg_catalog.left(COALESCE(NULLIF(pg_catalog.btrim(p_source), ''), 'storefront'), 80);

  IF clean_email = '' OR clean_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Enter a valid email address.';
  END IF;
  IF pg_catalog.char_length(clean_email) > 254 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'That email address is too long.';
  END IF;

  INSERT INTO public.newsletter_subscribers (email, source)
  VALUES (clean_email, clean_source)
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_update_order_item(p_item_id uuid, p_status text, p_tracking_number text DEFAULT NULL::text, p_tracking_url text DEFAULT NULL::text, p_vendor_note text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  current_status text;
  v_order_id uuid;
BEGIN
  SELECT oi.vendor_fulfillment_status, oi.order_id
    INTO current_status, v_order_id
  FROM public.order_items AS oi
  WHERE oi.id = p_item_id
    AND oi.seller_id IN (
      SELECT s.id
      FROM public.seller_profiles AS s
      WHERE s.user_id = (SELECT auth.uid())
        AND s.status = 'approved'
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Order item access was denied.';
  END IF;

  -- Sellers may accept and prepare their own items, but JTBazar owns
  -- collection, dispatch and final delivery status.
  IF p_status NOT IN ('pending', 'accepted', 'processing', 'cancelled')
     OR (current_status = 'pending' AND p_status NOT IN ('accepted', 'cancelled'))
     OR (current_status = 'accepted' AND p_status NOT IN ('processing', 'cancelled'))
     OR (current_status = 'processing' AND p_status <> 'cancelled')
     OR current_status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid vendor preparation status. JTBazar manages pickup and delivery.';
  END IF;

  UPDATE public.order_items
  SET vendor_fulfillment_status = p_status,
      tracking_number = NULL,
      tracking_url = NULL,
      vendor_note = NULLIF(p_vendor_note, ''),
      vendor_updated_at = now()
  WHERE id = p_item_id;

  INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
  SELECT o.customer_id, 'order'::public.notification_kind,
         'Order ' || o.order_number || ' fulfilment updated',
         'A seller updated an item to ' || p_status || '.', o.id
  FROM public.orders AS o
  WHERE o.id = v_order_id AND o.customer_id IS NOT NULL;

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_store_settings(p_settings jsonb)
 RETURNS store_settings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_row public.store_settings;
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception using errcode='42501',message='JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode='42501',message='Administrator access is required.';
  end if;
  if p_settings is null or pg_catalog.jsonb_typeof(p_settings)<>'object' then
    raise exception using errcode='22023',message='Store settings must be an object.';
  end if;
  if p_settings ? 'marketplace_hours' and pg_catalog.jsonb_typeof(p_settings->'marketplace_hours') <> 'object' then
    raise exception using errcode='22023',message='Marketplace opening hours must be an object.';
  end if;
  update public.store_settings s set
    store_name=coalesce(nullif(pg_catalog.btrim(p_settings->>'store_name'),''),s.store_name),
    support_email=case when p_settings ? 'support_email' then nullif(pg_catalog.btrim(p_settings->>'support_email'),'') else s.support_email end,
    support_phone=case when p_settings ? 'support_phone' then nullif(pg_catalog.btrim(p_settings->>'support_phone'),'') else s.support_phone end,
    support_whatsapp=case when p_settings ? 'support_whatsapp' then nullif(pg_catalog.btrim(p_settings->>'support_whatsapp'),'') else s.support_whatsapp end,
    delivery_fee=case when p_settings ? 'delivery_fee' then (p_settings->>'delivery_fee')::numeric else s.delivery_fee end,
    free_delivery_enabled=case when p_settings ? 'free_delivery_enabled' then (p_settings->>'free_delivery_enabled')::boolean else s.free_delivery_enabled end,
    additional_delivery_fee=case when p_settings ? 'additional_delivery_fee' then (p_settings->>'additional_delivery_fee')::numeric else s.additional_delivery_fee end,
    cod_enabled=case when p_settings ? 'cod_enabled' then (p_settings->>'cod_enabled')::boolean else s.cod_enabled end,
    return_window_days=case when p_settings ? 'return_window_days' then (p_settings->>'return_window_days')::integer else s.return_window_days end,
    marketplace_hours=case when p_settings ? 'marketplace_hours' then p_settings->'marketplace_hours' else s.marketplace_hours end
  where s.id='default' returning * into result_row;
  if not found then raise exception using errcode='22023',message='Store settings were not found.'; end if;
  if result_row.delivery_fee<0 or result_row.additional_delivery_fee<0 or result_row.return_window_days<0 then
    raise exception using errcode='22023',message='Fees and return window must be zero or greater.';
  end if;
  return result_row;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.vendor_list_order_pickup_statuses(p_order_ids uuid[])
 RETURNS TABLE(order_id uuid, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  seller_id_value uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sign in as an approved seller to view pickup status.';
  END IF;

  SELECT s.id
    INTO seller_id_value
  FROM public.seller_profiles AS s
  WHERE s.user_id = (SELECT auth.uid())
    AND s.status = 'approved'
    AND s.vendor_locked IS NOT TRUE;

  IF seller_id_value IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An approved and enabled seller account is required.';
  END IF;

  RETURN QUERY
  SELECT vp.order_id, vp.status::text
  FROM public.vendor_order_pickups AS vp
  WHERE vp.seller_id = seller_id_value
    AND vp.order_id = ANY(COALESCE(p_order_ids, ARRAY[]::uuid[]));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_list_order_pickup_statuses(p_order_ids uuid[])
 RETURNS TABLE(order_id uuid, status text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT * FROM private.vendor_list_order_pickup_statuses(p_order_ids);
$function$
;

CREATE OR REPLACE FUNCTION public.admin_get_manual_order_delivery_otp(p_assignment_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_code text;
BEGIN
  IF auth.uid() IS NULL OR NOT (SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;
  IF (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND NOT coalesce((SELECT private.has_verified_totp_factor()), false) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  SELECT s.otp_code INTO v_code
  FROM public.manual_order_delivery_otp_secrets s
  JOIN public.manual_order_driver_assignments a ON a.id=s.assignment_id
  WHERE s.assignment_id=p_assignment_id AND a.status='picked_up' AND s.expires_at > now();
  RETURN v_code;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.list_public_shops()
 RETURNS TABLE(id uuid, shop_name text, slug text, description text, created_at timestamp with time zone, product_count bigint, shop_image_url text, shop_location_label text, shop_lat double precision, shop_lng double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT s.id, s.shop_name, s.slug, s.description, s.created_at,
         (SELECT pg_catalog.count(*) FROM public.products AS p
          WHERE p.seller_id = s.id AND p.publication_status = 'published'::public.publication_status
            AND p.moderation_status = 'approved' AND p.stock_verification_status <> 'paused'),
         s.shop_image_url,
         CASE WHEN s.show_shop_on_map THEN s.shop_location_label ELSE NULL END,
         CASE WHEN s.show_shop_on_map THEN pg_catalog.round(s.shop_lat, 2)::double precision ELSE NULL END,
         CASE WHEN s.show_shop_on_map THEN pg_catalog.round(s.shop_lng, 2)::double precision ELSE NULL END
  FROM public.seller_profiles AS s WHERE s.status = 'approved' ORDER BY s.shop_name;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_admins_of_marketplace_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  admin_user_id uuid;
  notification_kind public.notification_kind := 'store';
  notification_title text;
  notification_body text;
  notification_order_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'seller_profiles' THEN
    notification_title := 'New seller application'; notification_body := NEW.shop_name || ' submitted a shop for review.';
  ELSIF TG_TABLE_NAME = 'products' THEN
    notification_title := 'Product listing needs review'; notification_body := NEW.name || ' was submitted for moderation.';
  ELSIF TG_TABLE_NAME = 'orders' THEN
    notification_kind := 'order'; notification_title := 'New order ' || NEW.order_number;
    notification_body := 'A new order was placed and is ready for fulfilment.'; notification_order_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'marketplace_cases' THEN
    notification_title := 'Marketplace case opened'; notification_body := 'A buyer opened a ' || NEW.case_type || ' case for review.';
    notification_order_id := NEW.order_id;
  ELSE RETURN NEW;
  END IF;
  FOR admin_user_id IN SELECT ur.user_id FROM public.user_roles AS ur WHERE ur.role = 'admin'::public.app_role LOOP
    INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
    VALUES (admin_user_id, notification_kind, notification_title, notification_body, notification_order_id);
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_count_products_page(p_search text DEFAULT ''::text, p_seller_id uuid DEFAULT NULL::uuid, p_moderation_status text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
  total bigint;
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  select count(*) into total from public.products p
  where (term is null or p.name ilike '%' || term || '%' or p.sku ilike '%' || term || '%' or p.slug ilike '%' || term || '%')
    and (p_seller_id is null or p.seller_id = p_seller_id)
    and (p_moderation_status is null
      or (p_moderation_status = 'approved' and p.moderation_status in ('approved','hidden'))
      or p.moderation_status = p_moderation_status);
  return total;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_order_delivered_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE buyer_user_id uuid;
BEGIN
  IF NEW.order_status = 'delivered' AND OLD.order_status IS DISTINCT FROM 'delivered' THEN
    SELECT u.id INTO buyer_user_id FROM auth.users AS u WHERE u.email = NEW.customer_email LIMIT 1;
    IF buyer_user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
      VALUES (buyer_user_id, 'order'::public.notification_kind,
        'Order delivered — share your review',
        'Your order ' || NEW.order_number || ' has been delivered. You can now share a rating and review.', NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.prevent_vendor_self_purchase()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE order_customer uuid; product_seller_user uuid;
BEGIN
  SELECT o.customer_id INTO order_customer FROM public.orders AS o WHERE o.id = NEW.order_id;
  IF NEW.seller_id IS NULL OR order_customer IS NULL THEN RETURN NEW; END IF;
  SELECT s.user_id INTO product_seller_user FROM public.seller_profiles AS s WHERE s.id = NEW.seller_id;
  IF product_seller_user = order_customer THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'You cannot place an order for your own product.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_admins_of_support_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE admin_user_id uuid;
BEGIN
  FOR admin_user_id IN SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'::public.app_role LOOP
    INSERT INTO public.notifications (user_id, kind, title, body)
    VALUES (admin_user_id, 'store'::public.notification_kind, 'New seller support ticket', NEW.subject);
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_products_page(p_search text DEFAULT ''::text, p_seller_id uuid DEFAULT NULL::uuid, p_moderation_status text DEFAULT NULL::text, p_page integer DEFAULT 0, p_page_size integer DEFAULT 12)
 RETURNS SETOF products
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
  safe_page integer := greatest(coalesce(p_page, 0), 0);
  safe_size integer := least(greatest(coalesce(p_page_size, 12), 1), 50);
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  return query
  select p.* from public.products p
  where (term is null or p.name ilike '%' || term || '%' or p.sku ilike '%' || term || '%' or p.slug ilike '%' || term || '%')
    and (p_seller_id is null or p.seller_id = p_seller_id)
    and (p_moderation_status is null
      or (p_moderation_status = 'approved' and p.moderation_status in ('approved','hidden'))
      or p.moderation_status = p_moderation_status)
  order by p.created_at desc
  limit safe_size offset (safe_page * safe_size);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_create_followup_delivery_batch(p_order_id uuid, p_item_ids uuid[], p_expected_delivery_date date, p_delivery_window_start time without time zone, p_delivery_window_end time without time zone, p_delivery_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order public.orders%ROWTYPE; v_batch uuid; v_has_food boolean:=false; v_reuse boolean:=false;
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
   RAISE EXCEPTION 'JTBazar authenticator verification is required.' USING ERRCODE='42501';
 END IF;
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Administrator access required.' USING ERRCODE='42501'; END IF;
 IF p_item_ids IS NULL OR cardinality(p_item_ids)<1 OR (SELECT count(DISTINCT x) FROM unnest(p_item_ids) x)<>cardinality(p_item_ids) THEN
   RAISE EXCEPTION 'Select one or more different ready products.' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR v_order.order_status IN ('cancelled'::public.order_status,'delivered'::public.order_status) THEN
   RAISE EXCEPTION 'Active order not found.' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(*) FROM public.order_items oi WHERE oi.id=ANY(p_item_ids) AND oi.order_id=p_order_id
      AND oi.delivery_status='ready' AND oi.vendor_fulfillment_status<>'cancelled'
      AND oi.stock_unavailable_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi WHERE bi.order_item_id=oi.id))<>cardinality(p_item_ids) THEN
   RAISE EXCEPTION 'Only ready, available, unassigned products from this order can be added to a follow-up batch.' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.id=ANY(p_item_ids) AND oi.seller_id IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.vendor_order_pickups vp WHERE vp.order_id=oi.order_id AND vp.seller_id=oi.seller_id AND vp.status='picked_up')) THEN
   RAISE EXCEPTION 'Vendor products must be collected by JTBazar before delivery batching.' USING ERRCODE='22023';
 END IF;
 SELECT EXISTS(SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
   LEFT JOIN public.categories cat ON cat.id=p.category_id
   WHERE oi.id=ANY(p_item_ids) AND (coalesce(cat.name,'') ILIKE '%food%' OR coalesce(cat.name,'') ILIKE '%grocery%' OR p.food_product_type IS NOT NULL))
 INTO v_has_food;
 IF v_has_food AND (p_expected_delivery_date IS NULL OR p_delivery_window_start IS NULL
   OR p_delivery_window_end IS NULL OR p_delivery_window_end<=p_delivery_window_start) THEN
   RAISE EXCEPTION 'Food products require a valid delivery date and time window.' USING ERRCODE='22023';
 END IF;
 SELECT dbo.batch_id INTO v_batch FROM public.delivery_batch_orders dbo
   JOIN public.delivery_batches b ON b.id=dbo.batch_id
   WHERE dbo.order_id=p_order_id AND b.status='scheduled'
     AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi WHERE bi.batch_id=b.id)
   ORDER BY b.created_at LIMIT 1 FOR UPDATE OF b;
 v_reuse:=v_batch IS NOT NULL;
 IF v_reuse THEN
   UPDATE public.delivery_batches SET expected_delivery_date=CASE WHEN v_has_food THEN p_expected_delivery_date ELSE NULL END,
     delivery_window_start=CASE WHEN v_has_food THEN p_delivery_window_start ELSE NULL END,
     delivery_window_end=CASE WHEN v_has_food THEN p_delivery_window_end ELSE NULL END,
     delivery_note=nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),updated_at=now() WHERE id=v_batch;
 ELSE
   -- A follow-up delivery for delayed stock never adds another delivery fee.
   INSERT INTO public.delivery_batches(customer_id,customer_phone,delivery_fee,expected_delivery_date,
     delivery_window_start,delivery_window_end,delivery_note,created_by)
   VALUES(v_order.customer_id,v_order.customer_phone,0,
     CASE WHEN v_has_food THEN p_expected_delivery_date ELSE NULL END,
     CASE WHEN v_has_food THEN p_delivery_window_start ELSE NULL END,
     CASE WHEN v_has_food THEN p_delivery_window_end ELSE NULL END,
     nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),auth.uid()) RETURNING id INTO v_batch;
   INSERT INTO public.delivery_batch_orders(batch_id,order_id,fee_allocated) VALUES(v_batch,p_order_id,0);
 END IF;
 INSERT INTO public.delivery_batch_items(batch_id,order_item_id) SELECT v_batch,unnest(p_item_ids);
 IF v_has_food THEN
   UPDATE public.orders SET expected_delivery_date=p_expected_delivery_date,delivery_window_start=p_delivery_window_start,
     delivery_window_end=p_delivery_window_end,delivery_note=nullif(left(btrim(coalesce(p_delivery_note,'')),1000),''),
     delivery_timing_confirmed_at=now(),delivery_timing_confirmed_by=auth.uid(),updated_at=now() WHERE id=p_order_id;
 END IF;
 INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
 VALUES(auth.uid(),CASE WHEN v_reuse THEN 'UPDATE' ELSE 'INSERT' END,'delivery_batches',v_batch,
   jsonb_build_object('order_id',p_order_id,'item_ids',p_item_ids,'followup_delivery_fee',0,'food_timing_required',v_has_food));
 RETURN v_batch;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_count_vendor_directory(p_search text DEFAULT ''::text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
  total bigint;
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  select count(*) into total from public.seller_profiles sp
  where (term is null or sp.shop_name ilike '%' || term || '%'
    or coalesce(sp.contact_email,'') ilike '%' || term || '%'
    or coalesce(sp.phone,'') ilike '%' || term || '%');
  return total;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_finalize_product_submission(p_product_id uuid)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  result_row public.products;
  trusted_vendor boolean := false;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;

  SELECT coalesce(sp.allow_product_publishing_without_review,false)
    INTO trusted_vendor
  FROM public.seller_profiles sp
  JOIN public.products p ON p.seller_id=sp.id
  WHERE p.id=p_product_id
    AND sp.user_id=(SELECT auth.uid())
    AND sp.status='approved'
    AND coalesce(sp.vendor_locked,false)=false;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Approved vendor product access was denied.';
  END IF;

  IF trusted_vendor THEN
    UPDATE public.products
    SET moderation_status='approved',
        publication_status='published'::public.publication_status,
        moderation_reason=NULL,
        moderated_by=NULL,
        moderated_at=NULL,
        updated_at=now()
    WHERE id=p_product_id
      AND moderation_status='pending_review'
    RETURNING * INTO result_row;
  ELSE
    SELECT * INTO result_row
    FROM public.products
    WHERE id=p_product_id
      AND seller_id IN (SELECT id FROM public.seller_profiles WHERE user_id=(SELECT auth.uid()) AND status='approved');
  END IF;

  IF result_row.id IS NULL THEN
    SELECT * INTO result_row FROM public.products WHERE id=p_product_id;
  END IF;
  IF result_row.id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Product was not found.';
  END IF;
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.normalize_pk_phone(p_phone text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when pg_catalog.regexp_replace(coalesce(p_phone,''),'[^0-9]','','g') like '92%'
      then '0' || pg_catalog.substr(pg_catalog.regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),3)
    else pg_catalog.regexp_replace(coalesce(p_phone,''),'[^0-9]','','g')
  end
$function$
;

CREATE OR REPLACE FUNCTION private.assign_notification_audience()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.audience := case
    when new.title in (
      'New seller application',
      'Product listing needs review',
      'Marketplace case opened',
      'New seller support ticket',
      'New customer support ticket'
    )
      or (new.title like 'New order %' and new.title not like 'New order for %') then 'admin'
    when new.title in (
      'New delivery assigned',
      'Driver application approved',
      'Driver application rejected',
      'Driver access suspended',
      'Driver access enabled',
      'Driver access disabled'
    ) then 'driver'
    when new.title like 'New order for %' or new.title like 'Order % cancelled' then 'vendor'
    else 'customer'
  end;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_manual_order_metrics()
 RETURNS TABLE(total_orders bigint, pending_orders bigint, sales_total numeric, unpaid_balance numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  if (select auth.uid()) is null or not (select private.has_role('admin'::public.app_role)) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  return query
  select count(*)::bigint,
    count(*) filter (where mo.order_status in ('pending', 'processing'))::bigint,
    coalesce(sum(mo.total) filter (where mo.order_status <> 'cancelled'), 0),
    coalesce(sum(mo.total - mo.paid_amount) filter (where mo.order_status <> 'cancelled'), 0)
  from public.manual_orders as mo;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.set_customer_support_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'You can only create a support request for your own account.';
  END IF;
  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), u.email), u.email
  INTO NEW.requester_name, NEW.requester_email
  FROM auth.users AS u
  LEFT JOIN public.profiles AS p ON p.id = u.id
  WHERE u.id = NEW.user_id;
  IF NEW.requester_email IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23502', MESSAGE = 'A verified account email is required for support.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.audit_manual_order_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    coalesce((select auth.uid()), new.created_by),
    tg_op,
    'manual_orders',
    new.id,
    jsonb_build_object(
      'manual_order_number', new.manual_order_number,
      'source', new.source,
      'order_status', new.order_status,
      'payment_status', new.payment_status,
      'total', new.total,
      'paid_amount', new.paid_amount
    )
  );
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_save_manual_order(p_order_id uuid, p_order jsonb, p_items jsonb)
 RETURNS TABLE(id uuid, manual_order_number text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_id uuid;
  v_number text;
  v_subtotal numeric(14,2);
  v_delivery numeric(14,2);
  v_discount numeric(14,2);
  v_total numeric(14,2);
  v_paid numeric(14,2);
  v_payment_status text;
  v_source text;
  v_payment_method text;
  v_order_status text;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  if v_user_id is null or not (select private.has_role('admin'::public.app_role)) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if p_order is null or jsonb_typeof(p_order) <> 'object' or p_items is null
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'A manual order must contain between 1 and 100 items.';
  end if;

  v_source := p_order ->> 'source';
  v_payment_method := p_order ->> 'payment_method';
  v_order_status := coalesce(nullif(p_order ->> 'order_status', ''), 'pending');
  if v_source not in ('whatsapp', 'instagram', 'facebook', 'phone', 'walk_in', 'other')
     or v_payment_method not in ('cod', 'bank_transfer', 'card', 'cash', 'other')
     or v_order_status not in ('pending', 'processing', 'shipped', 'delivered', 'cancelled') then
    raise exception using errcode = '22023', message = 'Choose a valid order source, payment method, and order status.';
  end if;
  if nullif(btrim(p_order ->> 'customer_name'), '') is null
     or nullif(btrim(p_order ->> 'customer_phone'), '') is null
     or nullif(btrim(p_order ->> 'shipping_address'), '') is null then
    raise exception using errcode = '22023', message = 'Customer name, phone, and delivery address are required.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_items) as item(
      product_name_snapshot text, seller_name_snapshot text, sku_snapshot text,
      variant_snapshot jsonb, quantity integer, unit_price numeric, product_id uuid, seller_id uuid
    )
    where nullif(btrim(product_name_snapshot), '') is null
       or quantity is null or quantity not between 1 and 999
       or unit_price is null or unit_price < 0
       or (variant_snapshot is not null and jsonb_typeof(variant_snapshot) <> 'object')
  ) then
    raise exception using errcode = '22023', message = 'Each item needs a name, positive quantity, and non-negative price.';
  end if;

  select coalesce(sum(item.quantity::numeric * item.unit_price), 0)::numeric(14,2)
    into v_subtotal
  from jsonb_to_recordset(p_items) as item(quantity integer, unit_price numeric);
  v_delivery := coalesce(nullif(p_order ->> 'delivery_fee', '')::numeric, 0);
  v_discount := coalesce(nullif(p_order ->> 'discount_amount', '')::numeric, 0);
  if v_delivery < 0 or v_discount < 0 or v_discount > v_subtotal + v_delivery then
    raise exception using errcode = '22023', message = 'Delivery and discount amounts are invalid.';
  end if;
  v_total := v_subtotal + v_delivery - v_discount;
  v_paid := coalesce(nullif(p_order ->> 'paid_amount', '')::numeric, 0);
  if v_paid < 0 or v_paid > v_total then
    raise exception using errcode = '22023', message = 'The paid amount must be between zero and the order total.';
  end if;
  v_payment_status := case when v_paid = 0 then 'unpaid' when v_paid = v_total then 'paid' else 'partially_paid' end;

  if p_order_id is null then
    insert into public.manual_orders (
      source, customer_name, customer_phone, customer_email, shipping_address,
      customer_note, external_reference, currency, subtotal, delivery_fee,
      discount_amount, total, payment_method, payment_status, paid_amount,
      order_status, created_by
    ) values (
      v_source, btrim(p_order ->> 'customer_name'), btrim(p_order ->> 'customer_phone'),
      nullif(btrim(coalesce(p_order ->> 'customer_email', '')), ''), btrim(p_order ->> 'shipping_address'),
      nullif(btrim(coalesce(p_order ->> 'customer_note', '')), ''),
      nullif(btrim(coalesce(p_order ->> 'external_reference', '')), ''),
      'PKR', v_subtotal, v_delivery, v_discount, v_total, v_payment_method,
      v_payment_status, v_paid, v_order_status, v_user_id
    ) returning manual_orders.id, manual_orders.manual_order_number into v_id, v_number;
  else
    update public.manual_orders as mo set
      source = v_source,
      customer_name = btrim(p_order ->> 'customer_name'),
      customer_phone = btrim(p_order ->> 'customer_phone'),
      customer_email = nullif(btrim(coalesce(p_order ->> 'customer_email', '')), ''),
      shipping_address = btrim(p_order ->> 'shipping_address'),
      customer_note = nullif(btrim(coalesce(p_order ->> 'customer_note', '')), ''),
      external_reference = nullif(btrim(coalesce(p_order ->> 'external_reference', '')), ''),
      subtotal = v_subtotal, delivery_fee = v_delivery, discount_amount = v_discount,
      total = v_total, payment_method = v_payment_method,
      payment_status = v_payment_status, paid_amount = v_paid,
      order_status = v_order_status, updated_at = now()
    where mo.id = p_order_id
    returning mo.id, mo.manual_order_number into v_id, v_number;
    if v_id is null then
      raise exception using errcode = 'P0002', message = 'Manual order not found.';
    end if;
    delete from public.manual_order_items as moi where moi.manual_order_id = v_id;
  end if;

  insert into public.manual_order_items (
    manual_order_id, product_id, seller_id, product_name_snapshot,
    seller_name_snapshot, sku_snapshot, variant_snapshot, quantity, unit_price
  )
  select v_id, item.product_id, item.seller_id, btrim(item.product_name_snapshot),
    nullif(btrim(coalesce(item.seller_name_snapshot, '')), ''),
    nullif(btrim(coalesce(item.sku_snapshot, '')), ''), coalesce(item.variant_snapshot, '{}'::jsonb),
    item.quantity, item.unit_price
  from jsonb_to_recordset(p_items) as item(
    product_name_snapshot text, seller_name_snapshot text, sku_snapshot text,
    variant_snapshot jsonb, quantity integer, unit_price numeric, product_id uuid, seller_id uuid
  );

  return query select v_id, v_number;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_directory_page(p_search text DEFAULT ''::text, p_page integer DEFAULT 0, p_page_size integer DEFAULT 12)
 RETURNS TABLE(seller_id uuid, shop_name text, contact_email text, phone text, seller_status text, vendor_locked boolean, total_products bigint, pending_products bigint, approved_products bigint, rejected_products bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  term text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
  safe_page integer := greatest(coalesce(p_page, 0), 0);
  safe_size integer := least(greatest(coalesce(p_page_size, 12), 1), 50);
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  return query
  select sp.id, sp.shop_name, sp.contact_email, sp.phone, sp.status::text,
    coalesce(sp.vendor_locked, false),
    count(p.id)::bigint,
    count(p.id) filter (where p.moderation_status = 'pending_review')::bigint,
    count(p.id) filter (where p.moderation_status in ('approved','hidden'))::bigint,
    count(p.id) filter (where p.moderation_status = 'rejected')::bigint
  from public.seller_profiles sp
  left join public.products p on p.seller_id = sp.id
  where (term is null or sp.shop_name ilike '%' || term || '%'
    or coalesce(sp.contact_email,'') ilike '%' || term || '%'
    or coalesce(sp.phone,'') ilike '%' || term || '%')
  group by sp.id
  order by sp.created_at desc
  limit safe_size offset (safe_page * safe_size);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_admins_of_customer_support_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE admin_user_id uuid;
BEGIN
  FOR admin_user_id IN
    SELECT ur.user_id FROM public.user_roles AS ur WHERE ur.role = 'admin'::public.app_role
  LOOP
    INSERT INTO public.notifications (user_id, kind, title, body, audience)
    VALUES (admin_user_id, 'store'::public.notification_kind, 'New customer support ticket', NEW.subject, 'admin');
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_customer_driver_access_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text;
  v_body text;
begin
  if tg_op = 'INSERT' then
    if not new.enabled then
      return new;
    end if;
  elsif old.enabled is not distinct from new.enabled then
    return new;
  end if;

  if new.enabled then
    v_title := 'Driver access enabled';
    v_body := 'Your JTBazar Driver access has been enabled. You can now open Driver Center and submit your driver application.';
  else
    v_title := 'Driver access disabled';
    v_body := 'Your JTBazar Driver access has been disabled by the JTBazar team. If you believe this is a mistake, please contact support.';
  end if;

  insert into public.notifications(user_id, kind, title, body)
  values (new.user_id, 'account'::public.notification_kind, v_title, v_body);

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.generate_manual_order_number()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sequence bigint;
begin
  v_sequence := nextval('public.manual_order_number_seq'::regclass);
  return 'MO-' || lpad(v_sequence::text, greatest(6, pg_catalog.char_length(v_sequence::text)), '0');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.sync_vendor_order_pickups()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.seller_id IS NOT NULL THEN
    INSERT INTO public.vendor_order_pickups(order_id,seller_id)
    VALUES(NEW.order_id,NEW.seller_id)
    ON CONFLICT(order_id,seller_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_product_visibility(p_product_id uuid, p_hidden boolean)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_product public.products;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  UPDATE public.products p
  SET vendor_hidden=p_hidden,
      vendor_hidden_at=CASE WHEN p_hidden THEN now() ELSE NULL END,
      updated_at=now()
  WHERE p.id=p_product_id
    AND p.seller_id IN (SELECT s.id FROM public.seller_profiles s WHERE s.user_id=(SELECT auth.uid()) AND s.status='approved')
    AND p.moderation_status='approved'
  RETURNING p.* INTO v_product;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Approved product access required.'; END IF;
  RETURN v_product;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_seller_account_email_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
declare
  jwt_email text;
begin
  -- Trusted server-side operations may manage seller records independently.
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  if auth.uid() is null or new.user_id is distinct from auth.uid() then
    raise exception 'Seller application must belong to the currently signed-in account.'
      using errcode = '42501';
  end if;

  jwt_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));

  if jwt_email = '' or lower(btrim(coalesce(new.contact_email, ''))) <> jwt_email then
    raise exception 'Seller application email must match the verified email address of your signed-in JTBazar account.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_daily_availability(p_product_id uuid, p_is_daily_item boolean, p_available_quantity integer, p_minimum_quantity integer DEFAULT 1, p_minimum_order_value numeric DEFAULT NULL::numeric, p_shop_is_open boolean DEFAULT NULL::boolean)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_product public.products;
  v_seller_id uuid;
  v_category_id uuid;
  v_is_food boolean := false;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF p_available_quantity < 0 OR p_minimum_quantity < 1 OR p_minimum_order_value < 0 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Daily quantity, minimum quantity or minimum order value is invalid.';
  END IF;

  SELECT s.id INTO v_seller_id
  FROM public.seller_profiles s
  WHERE s.user_id = (SELECT auth.uid()) AND s.status = 'approved'
  FOR UPDATE;
  IF v_seller_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Approved vendor account required.';
  END IF;

  SELECT p.* INTO v_product
  FROM public.products p
  WHERE p.id = p_product_id AND p.seller_id = v_seller_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Product access denied.';
  END IF;

  IF p_is_daily_item THEN
    v_category_id := v_product.category_id;
    WHILE v_category_id IS NOT NULL LOOP
      SELECT c.is_food_category, c.parent_id INTO v_is_food, v_category_id
      FROM public.categories c WHERE c.id = v_category_id;
      EXIT WHEN v_is_food OR v_category_id IS NULL;
    END LOOP;
    IF NOT v_is_food THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Daily stock is only available for Food Category products.';
    END IF;
  END IF;

  UPDATE public.products p
  SET is_daily_item = p_is_daily_item,
      daily_available_quantity = CASE WHEN p_is_daily_item THEN p_available_quantity ELSE 0 END,
      daily_minimum_quantity = p_minimum_quantity,
      daily_available_on = CASE WHEN p_is_daily_item THEN (now() AT TIME ZONE 'Asia/Karachi')::date ELSE NULL END,
      daily_status = CASE
        WHEN NOT p_is_daily_item THEN 'available'
        WHEN p_available_quantity > 0 THEN 'available'
        ELSE 'not_today'
      END,
      updated_at = now()
  WHERE p.id = p_product_id
  RETURNING p.* INTO v_product;

  IF p_is_daily_item THEN
    UPDATE public.product_inventory
    SET quantity = p_available_quantity, updated_at = now()
    WHERE product_id = p_product_id AND variant_id IS NULL;
    IF NOT FOUND THEN
      INSERT INTO public.product_inventory(product_id, variant_id, quantity)
      VALUES (p_product_id, NULL, p_available_quantity);
    END IF;
  END IF;

  IF p_minimum_order_value IS NOT NULL OR p_shop_is_open IS NOT NULL THEN
    UPDATE public.seller_profiles
    SET minimum_order_value = COALESCE(p_minimum_order_value, minimum_order_value),
        shop_is_open = COALESCE(p_shop_is_open, shop_is_open),
        updated_at = now()
    WHERE id = v_seller_id;
  END IF;
  RETURN v_product;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_record_case_refund(p_case_id uuid, p_amount numeric, p_method text, p_admin_note text, p_reference text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.marketplace_cases%ROWTYPE; item_total numeric; order_total numeric; item_refunded numeric; order_refunded numeric; order_payment_status public.payment_status; refund_id uuid;
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_amount IS NULL OR round(p_amount,2)<=0 OR p_method NOT IN ('cash','bank_transfer','wallet','card_gateway','other') OR p_admin_note IS NULL OR char_length(btrim(p_admin_note))<3 THEN RAISE EXCEPTION 'Enter a valid refund amount, method and admin note.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM public.marketplace_cases WHERE id=p_case_id FOR UPDATE;
 IF NOT FOUND OR c.status NOT IN ('approved','resolved') THEN RAISE EXCEPTION 'Only approved or resolved cases can receive a refund.' USING ERRCODE='23514'; END IF;
 SELECT total,payment_status INTO order_total,order_payment_status FROM public.orders WHERE id=c.order_id FOR UPDATE;
 IF order_payment_status NOT IN ('paid'::public.payment_status,'partially_refunded'::public.payment_status) THEN RAISE EXCEPTION 'This order has no collected payment to refund.' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(amount),0) INTO order_refunded FROM public.admin_refund_records WHERE order_id=c.order_id AND status IN ('pending','completed');
 IF round(p_amount,2)>order_total-order_refunded THEN RAISE EXCEPTION 'Refund exceeds the remaining refundable amount for this order.' USING ERRCODE='23514'; END IF;
 IF c.order_item_id IS NOT NULL THEN
  SELECT line_total INTO item_total FROM public.order_items WHERE id=c.order_item_id AND order_id=c.order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Case order item could not be verified.' USING ERRCODE='23503'; END IF;
  SELECT COALESCE(sum(amount),0) INTO item_refunded FROM public.admin_refund_records WHERE order_item_id=c.order_item_id AND status IN ('pending','completed');
  IF round(p_amount,2)>item_total-item_refunded THEN RAISE EXCEPTION 'Refund exceeds remaining refundable amount for this item.' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO public.admin_refund_records(case_id,order_id,order_item_id,buyer_id,amount,method,status,reference,admin_note,created_by)
 VALUES(c.id,c.order_id,c.order_item_id,c.buyer_id,round(p_amount,2),p_method,'pending',nullif(btrim(p_reference),''),btrim(p_admin_note),auth.uid()) RETURNING id INTO refund_id;
 INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),'refund_created','admin_refund_records',refund_id,jsonb_build_object('case_id',c.id,'order_id',c.order_id,'amount',round(p_amount,2),'method',p_method));
 RETURN refund_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_find_customer_delivery_orders(p_order_id uuid)
 RETURNS TABLE(id uuid, order_number text, customer_name text, customer_phone text, subtotal numeric, delivery_fee numeric, total numeric, order_status order_status, created_at timestamp with time zone, expected_delivery_date date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order public.orders%ROWTYPE;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE orders.id=p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Order not found.'; END IF;
  RETURN QUERY
  SELECT o.id,o.order_number,o.customer_name,o.customer_phone,o.subtotal,o.delivery_fee,o.total,
    o.order_status,o.created_at,o.expected_delivery_date
  FROM public.orders o
  WHERE o.id<>p_order_id
    AND o.order_status IN ('pending'::public.order_status,'confirmed'::public.order_status,
      'processing'::public.order_status,'partially_delivered'::public.order_status)
    AND ((v_order.customer_id IS NOT NULL AND o.customer_id=v_order.customer_id)
      OR (private.normalize_pk_phone(o.customer_phone)=private.normalize_pk_phone(v_order.customer_phone)
        AND length(private.normalize_pk_phone(v_order.customer_phone))>=10))
    AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_orders dbo
      JOIN public.delivery_batches db ON db.id=dbo.batch_id
      WHERE dbo.order_id=o.id AND db.status IN ('delivered','cancelled','in_transit'))
  ORDER BY o.created_at DESC LIMIT 50;
END $function$
;

CREATE OR REPLACE FUNCTION private.rollup_order_delivery_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_active integer; v_delivered integer; v_remaining integer;
BEGIN
  SELECT count(*) FILTER (WHERE oi.vendor_fulfillment_status<>'cancelled'),
         count(*) FILTER (WHERE oi.vendor_fulfillment_status<>'cancelled' AND oi.delivery_status='delivered'),
         count(*) FILTER (WHERE oi.vendor_fulfillment_status<>'cancelled' AND oi.delivery_status<>'delivered')
    INTO v_active,v_delivered,v_remaining
  FROM public.order_items oi WHERE oi.order_id=NEW.order_id;

  IF v_active=0 THEN
    UPDATE public.orders SET order_status='cancelled'::public.order_status,updated_at=now()
      WHERE id=NEW.order_id AND order_status NOT IN ('delivered'::public.order_status,'cancelled'::public.order_status);
  ELSIF v_remaining=0 THEN
    UPDATE public.orders SET order_status='delivered'::public.order_status,delivered_at=coalesce(delivered_at,now()),updated_at=now()
      WHERE id=NEW.order_id AND order_status NOT IN ('delivered'::public.order_status,'cancelled'::public.order_status);
  ELSIF v_delivered>0 THEN
    UPDATE public.orders SET order_status='partially_delivered'::public.order_status,delivered_at=NULL,updated_at=now()
      WHERE id=NEW.order_id AND order_status NOT IN ('delivered'::public.order_status,'cancelled'::public.order_status,'partially_delivered'::public.order_status);
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_confirm_customer_order(p_order_id uuid, p_decision text, p_note text DEFAULT NULL::text)
 RETURNS orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order public.orders;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.'; END IF;
  IF p_decision NOT IN ('confirmed','not_reachable','cancelled') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid confirmation decision.'; END IF;
  UPDATE public.orders SET
    confirmation_status=p_decision,
    confirmed_at=CASE WHEN p_decision='confirmed' THEN now() ELSE confirmed_at END,
    confirmed_by=(SELECT auth.uid()),
    confirmation_note=NULLIF(left(COALESCE(p_note,''),1000),''),
    order_status=CASE WHEN p_decision='confirmed' THEN 'confirmed'::public.order_status WHEN p_decision IN ('not_reachable','cancelled') THEN 'cancelled'::public.order_status ELSE order_status END,
    updated_at=now()
  WHERE id=p_order_id AND order_status='pending'::public.order_status
  RETURNING * INTO v_order;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Order not found or no longer pending confirmation.'; END IF;
  RETURN v_order;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_pakistani_mobile_field()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v text;
  optional_field boolean := coalesce(TG_ARGV[1] = 'optional', false);
begin
  v := to_jsonb(NEW) ->> TG_ARGV[0];
  if v is null or v = '' then
    if optional_field then
      NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], null));
      return NEW;
    end if;
    raise exception 'A valid Pakistani mobile number is required. Use 03001234567 or +923001234567.' using errcode = '22023';
  end if;
  if v !~ '^(03[0-9]{9}|\+923[0-9]{9})$' then
    raise exception 'Invalid Pakistani mobile number. Use exactly 03001234567 or +923001234567.' using errcode = '22023';
  end if;
  if v like '03%' then
    v := '+92' || substr(v, 2);
  end if;
  NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], v));
  return NEW;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_valid_email_field()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v text;
begin
  v := to_jsonb(NEW) ->> TG_ARGV[0];
  if v is null or v = '' then
    NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], null));
    return NEW;
  end if;
  if length(v) > 254 or v !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$' then
    raise exception 'Invalid email address.' using errcode = '22023';
  end if;
  NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], lower(v)));
  return NEW;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.customer_list_delivery_otp_orders(p_order_ids uuid[])
 RETURNS TABLE(order_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT o.id
  FROM public.orders o
  WHERE o.customer_id = auth.uid()
    AND o.id = ANY(COALESCE(p_order_ids, ARRAY[]::uuid[]))
    AND EXISTS (
      SELECT 1
      FROM public.driver_assignments a
      WHERE a.order_id = o.id
        AND a.status = 'picked_up'
    );
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_pickups(p_order_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(pickup_id uuid, order_id uuid, order_number text, order_status text, customer_name text, customer_phone text, shipping_address jsonb, delivery_lat numeric, delivery_lng numeric, shop_name text, pickup_status text, ready_at timestamp with time zone, picked_up_at timestamp with time zone, item_count bigint, items jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access required.'; END IF;
  RETURN QUERY
  SELECT p.id,o.id,o.order_number,o.order_status::text,o.customer_name,o.customer_phone,
    o.shipping_address_snapshot,o.delivery_lat,o.delivery_lng,s.shop_name,p.status,p.ready_at,p.picked_up_at,
    count(oi.id),coalesce(jsonb_agg(jsonb_build_object(
      'product_name',oi.product_name_snapshot,'sku',oi.sku_snapshot,
      'variant',oi.variant_snapshot,'quantity',oi.quantity
    ) ORDER BY oi.created_at) FILTER(WHERE oi.id IS NOT NULL),'[]'::jsonb)
  FROM public.vendor_order_pickups p
  JOIN public.orders o ON o.id=p.order_id
  JOIN public.seller_profiles s ON s.id=p.seller_id
  LEFT JOIN public.order_items oi ON oi.order_id=p.order_id AND oi.seller_id=p.seller_id
  WHERE (p_order_id IS NULL OR p.order_id=p_order_id)
  GROUP BY p.id,o.id,s.id
  ORDER BY o.created_at DESC,s.shop_name;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_mark_vendor_picked_up(p_pickup_id uuid)
 RETURNS vendor_order_pickups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_pickup public.vendor_order_pickups;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;

  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access required.';
  END IF;

  UPDATE public.vendor_order_pickups
     SET status = 'picked_up',
         picked_up_at = now(),
         updated_at = now()
   WHERE id = p_pickup_id
     AND status = 'ready_for_pickup'
   RETURNING * INTO v_pickup;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Pickup is not marked ready by the vendor.';
  END IF;

  -- Collection by JTBazar is the hand-off point to the delivery workflow.
  -- Only collected, active vendor items with no stock hold become delivery-ready.
  UPDATE public.order_items
     SET delivery_status = 'ready'
   WHERE order_id = v_pickup.order_id
     AND seller_id = v_pickup.seller_id
     AND delivery_status = 'pending'
     AND vendor_fulfillment_status <> 'cancelled'
     AND stock_unavailable_at IS NULL;

  RETURN v_pickup;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_create_vendor_settlement(p_seller_id uuid, p_order_item_ids uuid[], p_method text, p_admin_note text, p_reference text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE batch_id uuid; total_amount numeric(12,2); selected_count integer; valid_count integer; item record;
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_order_item_ids IS NULL OR cardinality(p_order_item_ids)<1 OR cardinality(p_order_item_ids)>250 OR p_method NOT IN ('cash','bank_transfer','wallet','other') OR p_admin_note IS NULL OR char_length(btrim(p_admin_note))<3 THEN RAISE EXCEPTION 'Select payable items and enter a valid payout method and note.' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO selected_count FROM (SELECT DISTINCT unnest(p_order_item_ids)) q;
 IF selected_count<>cardinality(p_order_item_ids) THEN RAISE EXCEPTION 'Duplicate order items selected.' USING ERRCODE='23505'; END IF;
 PERFORM 1 FROM public.order_items oi WHERE oi.id=ANY(p_order_item_ids) FOR UPDATE;
 SELECT count(*),round(sum(oi.vendor_base_price_snapshot*oi.quantity),2) INTO valid_count,total_amount
 FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
 WHERE oi.id=ANY(p_order_item_ids) AND oi.seller_id=p_seller_id AND o.order_status='delivered'::public.order_status AND o.payment_status='paid'::public.payment_status AND oi.vendor_base_price_snapshot IS NOT NULL AND oi.vendor_base_price_snapshot>0 AND oi.commission_amount_snapshot IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.vendor_settlement_items si WHERE si.order_item_id=oi.id);
 IF valid_count<>cardinality(p_order_item_ids) OR total_amount IS NULL OR total_amount<=0 THEN RAISE EXCEPTION 'Selected lines are not eligible, lack historical commission snapshots, or were already settled.' USING ERRCODE='23514'; END IF;
 INSERT INTO public.vendor_settlement_batches(seller_id,amount,method,reference,admin_note,created_by) VALUES(p_seller_id,total_amount,p_method,nullif(btrim(p_reference),''),btrim(p_admin_note),auth.uid()) RETURNING id INTO batch_id;
 FOR item IN SELECT oi.id,oi.order_id,oi.product_name_snapshot,oi.quantity,oi.line_total,oi.vendor_base_price_snapshot,oi.commission_amount_snapshot FROM public.order_items oi WHERE oi.id=ANY(p_order_item_ids) AND oi.seller_id=p_seller_id LOOP
  INSERT INTO public.vendor_settlement_items(batch_id,seller_id,order_item_id,order_id,product_name_snapshot,quantity,gross_amount,commission_amount,payout_amount) VALUES(batch_id,p_seller_id,item.id,item.order_id,item.product_name_snapshot,item.quantity,round(item.line_total,2),round(item.commission_amount_snapshot*item.quantity,2),round(item.vendor_base_price_snapshot*item.quantity,2));
 END LOOP;
 INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details) VALUES(auth.uid(),'vendor_settlement_paid','vendor_settlement_batches',batch_id,jsonb_build_object('seller_id',p_seller_id,'amount',total_amount,'items',selected_count,'method',p_method));
 RETURN batch_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.enforce_vendor_minimum_order_value()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_minimum numeric; v_total numeric;
BEGIN
  IF NEW.seller_id IS NULL THEN RETURN NEW; END IF;
  SELECT minimum_order_value INTO v_minimum FROM public.seller_profiles WHERE id=NEW.seller_id;
  IF COALESCE(v_minimum,0)<=0 THEN RETURN NEW; END IF;
  SELECT COALESCE(sum(quantity*unit_price),0) INTO v_total
  FROM public.order_items WHERE order_id=NEW.order_id AND seller_id=NEW.seller_id;
  IF v_total < v_minimum THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This shop has a minimum order value of ' || v_minimum::text || '.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_vendor_daily_order_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_product public.products;
  v_seller public.seller_profiles;
BEGIN
  SELECT * INTO v_product FROM public.products WHERE id=NEW.product_id FOR UPDATE;
  IF NOT FOUND OR v_product.seller_id IS NULL THEN RETURN NEW; END IF;

  SELECT * INTO v_seller FROM public.seller_profiles WHERE id=v_product.seller_id;
  IF NOT FOUND OR NOT public.is_vendor_shop_open(v_seller.id) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This shop is currently closed.';
  END IF;

  IF v_product.is_daily_item THEN
    IF v_product.daily_available_on IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Karachi')::date THEN
      RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Today’s availability has not been set by this vendor yet.';
    END IF;
    IF NEW.quantity < v_product.daily_minimum_quantity THEN
      RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This item has a higher minimum order quantity.';
    END IF;
    IF NEW.quantity > v_product.daily_available_quantity THEN
      RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='The requested daily quantity is no longer available.';
    END IF;
    UPDATE public.products SET daily_available_quantity=daily_available_quantity-NEW.quantity,updated_at=now()
    WHERE id=NEW.product_id;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_delete_product(p_product_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=p_product_id) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Product was not found.';
  END IF;
  DELETE FROM public.inventory_movements WHERE product_id=p_product_id;
  DELETE FROM public.product_inventory WHERE product_id=p_product_id;
  DELETE FROM public.products WHERE id=p_product_id;
  UPDATE public.product_deletion_requests SET status='approved',admin_note=COALESCE(admin_note,'Product permanently removed by administrator.'),reviewed_by=(SELECT auth.uid()),reviewed_at=now(),updated_at=now()
    WHERE product_id=p_product_id AND status='pending';
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
    VALUES((SELECT auth.uid()),'DELETE','products',p_product_id,'{}'::jsonb);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_marketplace_case_evidence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.reason is null or length(btrim(new.reason)) < 3 then
    raise exception 'A case reason of at least 3 characters is required.' using errcode = '22023';
  end if;

  if new.case_type::text in ('complaint', 'return') and nullif(btrim(new.evidence_path), '') is null then
    raise exception 'A product evidence image is required for complaints and returns.' using errcode = '22023';
  end if;

  if nullif(btrim(new.evidence_path), '') is not null then
    if new.evidence_path !~ ('^' || new.buyer_id::text || '/' || new.order_id::text || '-[A-Za-z0-9-]+[.](jpg|jpeg|png|webp|avif)$') then
      raise exception 'Evidence image path must belong to the buyer and order.' using errcode = '22023';
    end if;

    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'complaint-evidence' and o.name = new.evidence_path
    ) then
      raise exception 'The evidence image must be uploaded before submitting the case.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.validate_marketplace_case_evidence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  linked_order_id uuid;
  linked_customer_id uuid;
  linked_seller_id uuid;
  evidence_mime text;
BEGIN
  IF NEW.order_item_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Select the exact product involved in this case.';
  END IF;

  IF length(btrim(COALESCE(NEW.reason, ''))) < 3 OR length(NEW.reason) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A case reason between 3 and 2,000 characters is required.';
  END IF;

  IF NEW.case_type IN ('complaint', 'return') AND NEW.evidence_path IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid product evidence image is required for returns and complaints.';
  END IF;

  IF NEW.evidence_path IS NOT NULL AND NEW.evidence_path !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}-[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp|avif)$' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid product evidence image is required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NEW.buyer_id <> auth.uid() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'You can only submit a case for your own account.';
  END IF;

  SELECT o.customer_id INTO linked_customer_id
  FROM public.orders AS o
  WHERE o.id = NEW.order_id;

  IF linked_customer_id IS NULL OR linked_customer_id <> NEW.buyer_id THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The selected order does not belong to this customer.';
  END IF;

  SELECT oi.order_id, oi.seller_id INTO linked_order_id, linked_seller_id
  FROM public.order_items AS oi
  WHERE oi.id = NEW.order_item_id;

  IF linked_order_id IS NULL OR linked_order_id <> NEW.order_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The selected product does not belong to this order.';
  END IF;

  IF NEW.seller_id IS DISTINCT FROM linked_seller_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The case seller does not match the selected order item.';
  END IF;

  IF NEW.evidence_path IS NOT NULL THEN
    IF split_part(NEW.evidence_path, '/', 2) NOT LIKE NEW.order_id::text || '-%' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The evidence image does not belong to the selected order.';
    END IF;

    SELECT so.metadata ->> 'mimetype' INTO evidence_mime
    FROM storage.objects AS so
    WHERE so.bucket_id = 'complaint-evidence'
      AND so.name = NEW.evidence_path;

    IF evidence_mime IS NULL OR evidence_mime NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Upload a valid JPG, PNG, WebP or AVIF evidence image before submitting.';
    END IF;

    IF split_part(NEW.evidence_path, '/', 1) <> NEW.buyer_id::text THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Evidence must belong to the customer submitting this case.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.validate_seller_application_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'pending' THEN
    IF length(btrim(COALESCE(NEW.shop_name, ''))) < 2 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Shop name is required.';
    END IF;
    IF NEW.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid shop URL is required.';
    END IF;
    IF length(btrim(COALESCE(NEW.description, ''))) < 10 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A shop description of at least 10 characters is required.';
    END IF;
    IF NEW.contact_email IS NULL OR NEW.contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid business contact email is required.';
    END IF;
    IF NEW.phone IS NULL OR NEW.phone !~ '^(03[0-9]{9}|[+]923[0-9]{9})$' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid Pakistani business phone number is required.';
    END IF;
    IF length(btrim(COALESCE(NEW.current_address, ''))) < 3 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Current Address is required.';
    END IF;
    IF length(btrim(COALESCE(NEW.complete_address, ''))) < 10 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Complete Address is required.';
    END IF;
    IF NEW.document_path IS NULL OR btrim(NEW.document_path) = ''
      OR NEW.cnic_front_path IS NULL OR btrim(NEW.cnic_front_path) = ''
      OR NEW.cnic_back_path IS NULL OR btrim(NEW.cnic_back_path) = '' THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'CNIC front, CNIC back and identity/business registration documents are required.';
    END IF;
    IF split_part(NEW.document_path, '/', 1) <> NEW.user_id::text
      OR split_part(NEW.cnic_front_path, '/', 1) <> NEW.user_id::text
      OR split_part(NEW.cnic_back_path, '/', 1) <> NEW.user_id::text THEN
      RAISE EXCEPTION USING ERRCODE = '42501',
        MESSAGE = 'All verification documents must belong to the applicant.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects AS so
      WHERE so.bucket_id = 'vendor-documents' AND so.name = NEW.document_path
    ) OR NOT EXISTS (
      SELECT 1 FROM storage.objects AS so
      WHERE so.bucket_id = 'vendor-documents' AND so.name = NEW.cnic_front_path
    ) OR NOT EXISTS (
      SELECT 1 FROM storage.objects AS so
      WHERE so.bucket_id = 'vendor-documents' AND so.name = NEW.cnic_back_path
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Upload all three private verification documents before submitting the application.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_manual_order_delete_after_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.manual_order_driver_assignments a WHERE a.manual_order_id=OLD.id) THEN
    RAISE EXCEPTION USING ERRCODE='55000',
      MESSAGE='This manual order has driver assignment history and cannot be deleted.';
  END IF;
  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_manual_order_item_delete_after_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.manual_order_driver_assignment_items ai WHERE ai.manual_order_item_id=OLD.id) THEN
    RAISE EXCEPTION USING ERRCODE='55000',
      MESSAGE='This manual order item has driver assignment history and cannot be edited or removed. Create a new manual order instead.';
  END IF;
  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.initialize_manual_order_item_fulfillment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.seller_id IS NULL THEN
    NEW.vendor_approval_status := 'not_required';
    NEW.delivery_readiness_status := 'ready';
  ELSE
    NEW.vendor_approval_status := 'pending';
    NEW.delivery_readiness_status := 'not_ready';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.seller_resubmit_application()
 RETURNS seller_profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  resubmitted public.seller_profiles%ROWTYPE;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Sign in before resubmitting a seller application.';
  END IF;

  SELECT *
  INTO resubmitted
  FROM public.seller_profiles AS s
  WHERE s.user_id = v_user_id
    AND s.status = 'rejected'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Only a rejected seller application can be resubmitted.';
  END IF;

  IF length(btrim(COALESCE(resubmitted.shop_name, ''))) < 2
    OR resubmitted.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR length(btrim(COALESCE(resubmitted.description, ''))) < 10
    OR resubmitted.contact_email IS NULL
    OR resubmitted.contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    OR resubmitted.phone IS NULL
    OR resubmitted.phone !~ '^(03[0-9]{9}|[+]923[0-9]{9})$'
    OR length(btrim(COALESCE(resubmitted.current_address, ''))) < 3
    OR length(btrim(COALESCE(resubmitted.complete_address, ''))) < 10
    OR resubmitted.document_path IS NULL
    OR split_part(resubmitted.document_path, '/', 1) <> v_user_id::text
    OR NOT EXISTS (
      SELECT 1
      FROM storage.objects AS so
      WHERE so.bucket_id = 'vendor-documents'
        AND so.name = resubmitted.document_path
    )
  THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Your application is incomplete. Correct every required field and upload a valid private verification document before resubmitting.';
  END IF;

  UPDATE public.seller_profiles AS s
  SET status = 'pending',
      rejection_reason = NULL,
      reviewed_by = NULL,
      reviewed_at = NULL,
      updated_at = now()
  WHERE s.id = resubmitted.id
  RETURNING * INTO resubmitted;

  RETURN resubmitted;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.list_active_product_campaigns()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'campaign_type', c.campaign_type,
    'display_title', c.display_title, 'description', c.description,
    'discount_percent', c.discount_percent, 'buy_quantity', c.buy_quantity,
    'get_quantity', c.get_quantity, 'bundle_price', c.bundle_price,
    'starts_at', c.starts_at, 'ends_at', c.ends_at,
    'product_ids', coalesce((
      select jsonb_agg(ci.product_id order by ci.product_id)
      from public.product_campaign_items ci where ci.campaign_id = c.id
    ), '[]'::jsonb)
  ) order by c.starts_at nulls first, c.created_at desc), '[]'::jsonb)
  from public.product_campaigns c
  where c.status = 'active'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at > now());
$function$
;

CREATE OR REPLACE FUNCTION public.admin_moderate_product(p_product_id uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result_row public.products; current_status text;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  IF p_status NOT IN ('pending_review','approved','rejected','hidden','archived') THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid moderation status.';
  END IF;
  IF p_status='rejected' AND char_length(btrim(COALESCE(p_reason,'')))<3 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='A rejection reason is required.';
  END IF;
  SELECT moderation_status INTO current_status FROM public.products WHERE id=p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Product was not found.'; END IF;
  UPDATE public.products SET
    moderation_status=p_status,moderation_reason=CASE WHEN p_status='rejected' THEN btrim(p_reason) ELSE NULL END,
    moderated_by=(SELECT auth.uid()),moderated_at=now(),
    publication_status=CASE
      WHEN p_status IN ('pending_review','rejected','archived') THEN 'draft'::public.publication_status
      WHEN p_status='approved' AND current_status='pending_review' THEN 'published'::public.publication_status
      ELSE publication_status END,
    updated_at=now()
  WHERE id=p_product_id RETURNING * INTO result_row;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES((SELECT auth.uid()),'UPDATE','products',result_row.id,
    jsonb_build_object('moderation_status',p_status,'reason',p_reason,'publication_status',result_row.publication_status));
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.submit_driver_application(p_full_name text, p_phone text, p_vehicle_type text, p_current_address text DEFAULT NULL::text, p_cnic_front_path text DEFAULT NULL::text, p_cnic_back_path text DEFAULT NULL::text, p_vehicle_plate_image_path text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_user_id uuid := auth.uid();
  v_paths text[] := array[p_cnic_front_path,p_cnic_back_path,p_vehicle_plate_image_path];
begin
  if v_user_id is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if not coalesce((select a.enabled from public.customer_driver_access a where a.user_id=v_user_id),false) then
    raise exception 'Driver access has not been enabled for this account' using errcode='42501';
  end if;
  if nullif(btrim(p_full_name),'') is null or nullif(btrim(p_phone),'') is null
     or lower(coalesce(nullif(btrim(p_vehicle_type),''),'')) not in ('bike','car','motorcycle') then
    raise exception 'Enter your name, phone number and a valid vehicle type (Bike or Car).' using errcode='22023';
  end if;
  if nullif(btrim(p_current_address),'') is null or p_cnic_front_path is null
     or p_cnic_back_path is null or p_vehicle_plate_image_path is null then
    raise exception 'Current address, CNIC front and back images, and vehicle rear number-plate image are required.' using errcode='22023';
  end if;
  if (select count(distinct p) from unnest(v_paths) p) <> 3
     or exists (
       select 1 from unnest(v_paths) as p(path)
       where p.path not like v_user_id::text || '/%'
          or not exists (
            select 1 from storage.objects o
            where o.bucket_id='driver-documents' and o.name=p.path
              and (storage.foldername(o.name))[1]=v_user_id::text
          )
     ) then
    raise exception 'Upload all three verification images to your own driver documents folder before submitting.' using errcode='22023';
  end if;
  insert into public.driver_applications(
    user_id,full_name,phone,vehicle_type,current_address,cnic_front_path,cnic_back_path,vehicle_plate_image_path,status,admin_note,reviewed_by,reviewed_at
  ) values (
    v_user_id,btrim(p_full_name),btrim(p_phone),initcap(btrim(p_vehicle_type)),btrim(p_current_address),
    p_cnic_front_path,p_cnic_back_path,p_vehicle_plate_image_path,'pending',null,null,null
  )
  on conflict(user_id) do update set
    full_name=excluded.full_name,phone=excluded.phone,vehicle_type=excluded.vehicle_type,current_address=excluded.current_address,
    cnic_front_path=excluded.cnic_front_path,cnic_back_path=excluded.cnic_back_path,vehicle_plate_image_path=excluded.vehicle_plate_image_path,
    status='pending',admin_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
  returning id into v_id;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_driver_applications()
 RETURNS TABLE(id uuid, user_id uuid, full_name text, phone text, vehicle_type text, status text, admin_note text, created_at timestamp with time zone, current_address text, cnic_front_path text, cnic_back_path text, vehicle_plate_image_path text, company_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query select d.id,d.user_id,d.full_name::text,d.phone::text,d.vehicle_type::text,d.status::text,d.admin_note::text,d.created_at,
 d.current_address::text,d.cnic_front_path::text,d.cnic_back_path::text,d.vehicle_plate_image_path::text,d.company_name::text
 from public.driver_applications d order by d.created_at desc limit 200;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_approved_drivers()
 RETURNS TABLE(user_id uuid, full_name text, phone text, company_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query select d.user_id,d.full_name::text,d.phone::text,d.company_name::text
 from public.driver_applications d join public.customer_driver_access a on a.user_id=d.user_id and a.enabled=true
 where d.status='approved' order by d.full_name;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.recalculate_order_campaign_discount()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.orders o set discount_amount=coalesce((
    select sum(greatest(0,coalesce((oi.product_snapshot->>'campaign_original_unit_price')::numeric,oi.unit_price)*oi.quantity-oi.line_total))
    from public.order_items oi where oi.order_id=new.order_id
  ),0) where o.id=new.order_id;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_best_product_campaign_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_items jsonb;
  v_product public.products%rowtype;
  v_base numeric(12,2);
  v_best_rate numeric(8,6):=0;
  v_bogo_rate numeric(8,6):=0;
  v_free_qty integer:=0;
  v_campaign record;
  v_bundle_item record;
  v_bundle_rate numeric(8,6);
  v_bundle_sets integer;
  v_bundle_sum numeric(14,2);
  v_bundle_wins boolean;
  v_item_rate numeric(8,6);
  v_final_total numeric(14,2);
  v_applied_type text:='none';
  v_applied_campaign uuid:=null;
begin
  -- Campaign pricing is server-side and applies equally to website and Android
  -- checkouts. place_order populates checkout_items before order_items are inserted.
  v_items:=nullif(pg_catalog.current_setting('jtbazar.checkout_items',true),'')::jsonb;
  if v_items is null then return new; end if;
  select * into v_product from public.products p where p.id=new.product_id;
  if not found then return new; end if;
  v_base:=new.unit_price;

  select greatest(coalesce(v_product.discount_percent,0),coalesce(max(c.discount_percent),0))/100.0
  into v_best_rate
  from public.product_campaign_items ci join public.product_campaigns c on c.id=ci.campaign_id
  where ci.product_id=new.product_id and c.status='active'
    and c.campaign_type in ('flash_sale','seasonal','custom')
    and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now());

  for v_campaign in
    select c.id,c.buy_quantity,c.get_quantity
    from public.product_campaign_items ci join public.product_campaigns c on c.id=ci.campaign_id
    where ci.product_id=new.product_id and c.status='active' and c.campaign_type='bogo'
      and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
  loop
    v_free_qty:=(new.quantity/(v_campaign.buy_quantity+v_campaign.get_quantity))*v_campaign.get_quantity
      + greatest(0,(new.quantity%(v_campaign.buy_quantity+v_campaign.get_quantity))-v_campaign.buy_quantity);
    if v_free_qty::numeric/greatest(new.quantity,1)>v_bogo_rate then
      v_bogo_rate:=v_free_qty::numeric/greatest(new.quantity,1);
      if v_free_qty>0 then v_applied_type:='bogo'; v_applied_campaign:=v_campaign.id; end if;
    end if;
  end loop;
  if v_bogo_rate>v_best_rate then v_best_rate:=v_bogo_rate;
  elsif v_best_rate>0 then v_applied_type:='percentage'; v_applied_campaign:=null; end if;

  for v_campaign in
    select c.id,c.bundle_price from public.product_campaigns c
    where c.status='active' and c.campaign_type='bundle' and c.bundle_price is not null
      and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
      and not exists (select x.product_id from pg_catalog.jsonb_to_recordset(v_items) x(product_id uuid,variant_id uuid,quantity integer) join public.product_campaign_items ci on ci.product_id=x.product_id where ci.campaign_id=c.id group by x.product_id having count(*)>1)
      and exists(select 1 from public.product_campaign_items ci where ci.campaign_id=c.id and ci.product_id=new.product_id)
      and not exists(select 1 from public.product_campaign_items ci where ci.campaign_id=c.id
        and not exists(select 1 from pg_catalog.jsonb_to_recordset(v_items) x(product_id uuid,variant_id uuid,quantity integer) where x.product_id=ci.product_id))
  loop
    select min(qty),sum(base_price) into v_bundle_sets,v_bundle_sum from (
      select ci.product_id,sum(x.quantity)::integer qty,
        coalesce((select coalesce(v.price_override,p.price)
          from pg_catalog.jsonb_to_recordset(v_items) x2(product_id uuid,variant_id uuid,quantity integer)
          left join public.product_variants v on v.id=x2.variant_id and v.product_id=x2.product_id
          where x2.product_id=ci.product_id order by x2.variant_id nulls first limit 1),p.price)::numeric(12,2) base_price
      from public.product_campaign_items ci join public.products p on p.id=ci.product_id
      join pg_catalog.jsonb_to_recordset(v_items) x(product_id uuid,variant_id uuid,quantity integer) on x.product_id=ci.product_id
      where ci.campaign_id=v_campaign.id group by ci.product_id,p.price
    ) bundle_lines;
    if coalesce(v_bundle_sum,0)<=0 or coalesce(v_bundle_sets,0)<1 then continue; end if;
    v_bundle_rate:=greatest(0,least(1,1-(v_campaign.bundle_price/v_bundle_sum)));
    v_bundle_wins:=v_bundle_rate>0;
    for v_bundle_item in
      select ci.product_id,sum(x.quantity)::integer quantity,p.price::numeric(12,2) base_price,p.discount_percent
      from public.product_campaign_items ci join public.products p on p.id=ci.product_id
      join pg_catalog.jsonb_to_recordset(v_items) x(product_id uuid,variant_id uuid,quantity integer) on x.product_id=ci.product_id
      where ci.campaign_id=v_campaign.id group by ci.product_id,p.price,p.discount_percent
    loop
      v_item_rate:=coalesce(v_bundle_item.discount_percent,0)/100.0;
      select greatest(v_item_rate,coalesce(max(c.discount_percent),0)/100.0) into v_item_rate
      from public.product_campaign_items ci join public.product_campaigns c on c.id=ci.campaign_id
      where ci.product_id=v_bundle_item.product_id and c.status='active'
        and c.campaign_type in ('flash_sale','seasonal','custom')
        and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now());
      select greatest(v_item_rate,coalesce(max(
        (((v_bundle_item.quantity/(c.buy_quantity+c.get_quantity))*c.get_quantity
          + greatest(0,(v_bundle_item.quantity%(c.buy_quantity+c.get_quantity))-c.buy_quantity))::numeric
          / greatest(v_bundle_item.quantity,1))
      ),0)) into v_item_rate
      from public.product_campaign_items ci join public.product_campaigns c on c.id=ci.campaign_id
      where ci.product_id=v_bundle_item.product_id and c.status='active' and c.campaign_type='bogo'
        and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now());
      if v_bundle_rate<=v_item_rate then v_bundle_wins:=false; exit; end if;
    end loop;
    if v_bundle_wins then
      v_final_total:=(least(new.quantity,v_bundle_sets)*v_base*(1-v_bundle_rate))
        +(greatest(0,new.quantity-v_bundle_sets)*v_base*(1-v_best_rate));
      if v_final_total<v_base*new.quantity*(1-v_best_rate) then
        new.unit_price:=round(v_final_total/new.quantity,2);
        v_applied_type:='bundle'; v_applied_campaign:=v_campaign.id;
        v_best_rate:=1-(v_final_total/(v_base*new.quantity));
      end if;
    end if;
  end loop;
  if v_applied_type<>'bundle' then
    if v_bogo_rate>v_best_rate then v_best_rate:=v_bogo_rate; end if;
    new.unit_price:=round(v_base*(1-v_best_rate),2);
  end if;
  new.product_snapshot:=coalesce(new.product_snapshot,'{}'::jsonb)||jsonb_build_object(
    'campaign_original_unit_price',v_base,'campaign_discount_percent',round(v_best_rate*100,2),
    'campaign_discount_type',v_applied_type,'campaign_id',v_applied_campaign);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.validate_seller_identity_location()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'pending' THEN
    IF NEW.vendor_type IS NULL OR NEW.vendor_type NOT IN (
      'individual_seller', 'registered_business', 'sole_proprietor',
      'partnership', 'company'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Select a valid seller or business type.';
    END IF;
    IF length(btrim(COALESCE(NEW.owner_full_name, ''))) < 3 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Owner full legal name is required.';
    END IF;
    IF NEW.cnic_number IS NULL OR NEW.cnic_number !~ '^[0-9]{13}$' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid 13-digit CNIC number without dashes is required.';
    END IF;
    IF length(btrim(COALESCE(NEW.shop_location_text, ''))) < 10 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Complete shop location/address is required.';
    END IF;
    IF NEW.shop_lat IS NULL OR NEW.shop_lng IS NULL
      OR NEW.shop_lat NOT BETWEEN -90 AND 90 OR NEW.shop_lng NOT BETWEEN -180 AND 180 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A valid shop map pin is required.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_daily_food_availability_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
  IF NOT NEW.is_daily_item THEN
    NEW.daily_available_on := NULL;
  ELSIF NEW.daily_status = 'available' AND NEW.daily_available_quantity > 0 THEN
    NEW.daily_available_on := v_today;
  ELSIF NEW.daily_status = 'coming_soon' THEN
    NEW.daily_available_on := NULL;
  ELSE
    NEW.daily_status := 'not_today';
    NEW.daily_available_quantity := 0;
    NEW.daily_available_on := v_today - 1;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.reset_daily_food_availability()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Karachi')::date;
BEGIN
  UPDATE public.products
  SET daily_available_quantity = 0,
      daily_available_on = v_today - 1,
      daily_status = 'not_today',
      updated_at = now()
  WHERE is_daily_item = true;

  UPDATE public.product_inventory i
  SET quantity = 0, updated_at = now()
  FROM public.products p
  WHERE p.id = i.product_id
    AND p.is_daily_item = true
    AND i.variant_id IS NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_driver_company_name(p_user_id uuid, p_company_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_company_name is not null and char_length(btrim(p_company_name))>160 then
   raise exception 'Company name must be 160 characters or fewer.' using errcode='22023';
 end if;
 update public.driver_applications set company_name=nullif(btrim(p_company_name),''),updated_at=now() where user_id=p_user_id;
 if not found then raise exception 'Driver application not found.' using errcode='P0002'; end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_driver_assignments()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, customer_name text, driver_user_id uuid, driver_name text, driver_phone text, assignment_status text, assigned_at timestamp with time zone, picked_up_at timestamp with time zone, delivered_at timestamp with time zone, driver_company_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query select a.id,a.order_id,o.order_number::text,o.customer_name::text,a.driver_user_id,
 coalesce(d.full_name::text,''),coalesce(d.phone::text,''),a.status::text,a.assigned_at,a.picked_up_at,a.delivered_at,d.company_name::text
 from public.driver_assignments a join public.orders o on o.id=a.order_id
 left join public.driver_applications d on d.user_id=a.driver_user_id order by a.assigned_at desc limit 300;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_food_category_toggle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.is_food_category AND NOT NEW.is_food_category THEN
    IF EXISTS (
      WITH RECURSIVE descendants(id) AS (
        SELECT OLD.id
        UNION ALL
        SELECT c.id FROM public.categories c
        JOIN descendants d ON c.parent_id = d.id
      )
      SELECT 1
      FROM public.products p
      JOIN descendants d ON d.id = p.category_id
      WHERE p.food_selling_unit IS NOT NULL OR p.is_daily_item
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Move or clear all food products and daily dishes before disabling Food Category.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_food_product_category()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_category_id uuid;
  v_is_food boolean := false;
BEGIN
  IF NEW.food_selling_unit IS NULL AND NOT NEW.is_daily_item THEN
    RETURN NEW;
  END IF;

  v_category_id := NEW.category_id;
  WHILE v_category_id IS NOT NULL LOOP
    SELECT c.is_food_category, c.parent_id
      INTO v_is_food, v_category_id
    FROM public.categories c
    WHERE c.id = v_category_id;
    EXIT WHEN v_is_food OR v_category_id IS NULL;
  END LOOP;

  IF NOT v_is_food THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Food selling units and daily dishes are only allowed in Food Category.';
  END IF;

  IF NEW.daily_status NOT IN ('available', 'not_today', 'coming_soon') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid daily dish status.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_vendor_cnic_retention_batch(p_limit integer DEFAULT 100)
 RETURNS TABLE(queue_id uuid, seller_profile_id uuid, cnic_front_path text, cnic_back_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 return query with due as(
  select q.id from private.vendor_cnic_retention_queue q where q.status='pending' and q.scheduled_for<=now() and q.next_attempt_at<=now()
  order by q.scheduled_for,q.created_at for update skip locked limit greatest(1,least(coalesce(p_limit,100),500))
 ), claimed as(
  update private.vendor_cnic_retention_queue q set status='processing',attempts=q.attempts+1,updated_at=now()
  from due where q.id=due.id returning q.id,q.seller_profile_id,q.cnic_front_path,q.cnic_back_path
 ) select c.id,c.seller_profile_id,c.cnic_front_path,c.cnic_back_path from claimed c;
end $function$
;

CREATE OR REPLACE FUNCTION public.place_order(p_customer_name text, p_customer_phone text, p_customer_email text, p_shipping_address jsonb, p_items jsonb, p_idempotency_key text, p_platform text, p_customer_note text DEFAULT NULL::text, p_delivery_lat numeric DEFAULT NULL::numeric, p_delivery_lng numeric DEFAULT NULL::numeric, p_delivery_location_name text DEFAULT NULL::text, p_delivery_location_captured_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(order_id uuid, order_number text, subtotal numeric, delivery_fee numeric, total numeric)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if p_platform is distinct from 'website' then
    raise exception using errcode='22023',message='This checkout endpoint is reserved for the website.';
  end if;
  perform pg_catalog.set_config('jtbazar.checkout_platform','website',true);
  return query
  select * from public.place_order(
    p_customer_name,p_customer_phone,p_customer_email,p_shipping_address,p_items,
    p_idempotency_key,p_customer_note,p_delivery_lat,p_delivery_lng,
    p_delivery_location_name,p_delivery_location_captured_at
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_get_jtbazar_food_delivery_settings()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_settings public.jtbazar_food_delivery_settings%ROWTYPE;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;
  SELECT * INTO v_settings FROM public.jtbazar_food_delivery_settings WHERE singleton = true;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='Food delivery settings are not initialized.'; END IF;
  RETURN pg_catalog.jsonb_build_object('hub_lat',v_settings.hub_lat,'hub_lng',v_settings.hub_lng,'radius_km',v_settings.radius_km,'updated_at',v_settings.updated_at);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_jtbazar_food_delivery_settings(p_hub_lat numeric, p_hub_lng numeric, p_radius_km numeric DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_settings public.jtbazar_food_delivery_settings%ROWTYPE;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.'; END IF;
  IF (p_hub_lat IS NULL) <> (p_hub_lng IS NULL)
     OR (p_hub_lat IS NOT NULL AND (p_hub_lat < -90 OR p_hub_lat > 90))
     OR (p_hub_lng IS NOT NULL AND (p_hub_lng < -180 OR p_hub_lng > 180))
     OR p_radius_km IS NULL OR p_radius_km <= 0 OR p_radius_km > 50 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Enter valid latitude/longitude and a radius between 0 and 50 km.';
  END IF;
  UPDATE public.jtbazar_food_delivery_settings
  SET hub_lat=p_hub_lat, hub_lng=p_hub_lng, radius_km=p_radius_km, updated_at=now()
  WHERE singleton=true RETURNING * INTO v_settings;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='Food delivery settings are not initialized.'; END IF;
  RETURN pg_catalog.jsonb_build_object('hub_lat',v_settings.hub_lat,'hub_lng',v_settings.hub_lng,'radius_km',v_settings.radius_km,'updated_at',v_settings.updated_at);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_delete_manual_order(p_order_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  if auth.uid() is null or not (select private.has_role('admin'::public.app_role)) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if p_order_id is null then
    raise exception using errcode = '22023', message = 'Manual order ID is required.';
  end if;
  delete from public.manual_orders where id = p_order_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Manual order was not found.';
  end if;
  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_get_product_by_id(p_product_id uuid)
 RETURNS SETOF products
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  RETURN QUERY SELECT p.* FROM public.products p WHERE p.id=p_product_id LIMIT 1;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_customer_order(p_order_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  order_row public.orders%ROWTYPE;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  SELECT * INTO order_row
  FROM public.orders AS o
  WHERE o.id = p_order_id
    AND o.customer_id = (SELECT auth.uid())
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Order access was denied.';
  END IF;

  PERFORM 1 FROM public.order_items AS oi WHERE oi.order_id = order_row.id FOR UPDATE;

  IF order_row.order_status NOT IN ('pending'::public.order_status, 'confirmed'::public.order_status)
     OR order_row.payment_method <> 'cod'::public.payment_method
     OR order_row.payment_status <> 'pending'::public.payment_status THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This order can no longer be cancelled.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.order_items AS oi WHERE oi.order_id = order_row.id) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This order has no items to cancel.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.order_items AS oi WHERE oi.order_id = order_row.id
      AND oi.vendor_fulfillment_status NOT IN ('pending', 'accepted')) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cancellation is unavailable after fulfilment has started.';
  END IF;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'return', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_reference_id', order_row.id::text, true);
  PERFORM pg_catalog.set_config('paperloom.inventory_note', 'Customer cancelled order ' || order_row.order_number, true);

  UPDATE public.product_inventory AS inventory
  SET quantity = inventory.quantity + item.quantity
  FROM public.order_items AS item
  JOIN public.products AS product ON product.id = item.product_id AND product.track_inventory
  WHERE item.order_id = order_row.id
    AND inventory.product_id = item.product_id
    AND inventory.variant_id IS NOT DISTINCT FROM item.variant_id;

  UPDATE public.order_items SET vendor_fulfillment_status = 'cancelled', vendor_updated_at = pg_catalog.now()
  WHERE order_id = order_row.id;

  UPDATE public.orders SET order_status = 'cancelled'::public.order_status WHERE id = order_row.id;

  INSERT INTO public.notifications (user_id, kind, title, body, related_order_id)
  SELECT DISTINCT seller.user_id, 'order'::public.notification_kind,
         'Order ' || order_row.order_number || ' cancelled',
         'The customer cancelled this order before fulfilment started.', order_row.id
  FROM public.order_items AS item
  JOIN public.seller_profiles AS seller ON seller.id = item.seller_id
  WHERE item.order_id = order_row.id;

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_account_suspensions()
 RETURNS TABLE(user_id uuid, reason text, suspended_at timestamp with time zone, suspended_by uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;
  RETURN QUERY SELECT s.user_id, s.reason, s.suspended_at, s.suspended_by
  FROM public.account_suspensions AS s
  ORDER BY s.suspended_at DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_products_page(p_search text DEFAULT ''::text, p_seller_id uuid DEFAULT NULL::uuid, p_moderation_status text DEFAULT NULL::text, p_page integer DEFAULT 0, p_page_size integer DEFAULT 12, p_platform_only boolean DEFAULT false, p_category_id uuid DEFAULT NULL::uuid)
 RETURNS SETOF products
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 term text := nullif(pg_catalog.btrim(coalesce(p_search,'')),'');
 safe_page integer := greatest(coalesce(p_page,0),0);
 safe_size integer := least(greatest(coalesce(p_page_size,12),1),50);
begin
 if (auth.jwt()->>'role') is distinct from 'service_role'
    and (auth.jwt()->>'aal') is distinct from 'aal2'
    and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
   raise exception using errcode='42501',message='JTBazar authenticator verification is required.';
 end if;
 if not private.has_role('admin'::public.app_role) then
   raise exception using errcode='42501',message='Administrator access is required.';
 end if;
 return query
 select p.* from public.products p
 where (term is null or p.name ilike '%'||term||'%' or p.sku ilike '%'||term||'%' or p.slug ilike '%'||term||'%')
 and (p_seller_id is null or p.seller_id=p_seller_id)
 and ((coalesce(p_platform_only,false) and p.seller_id is null) or (not coalesce(p_platform_only,false) and p.seller_id is not null))
 and (p_category_id is null or p.category_id=p_category_id)
 and (p_moderation_status is null or (p_moderation_status='approved' and p.moderation_status in ('approved','hidden')) or p.moderation_status=p_moderation_status)
 order by p.created_at desc limit safe_size offset (safe_page*safe_size);
end;
$function$
;

CREATE OR REPLACE FUNCTION private.reject_locked_vendor_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private'
AS $function$
DECLARE
  v_seller_id uuid;
  v_product_id uuid;
  v_locked boolean := false;
BEGIN
  IF private.has_role('admin'::app_role) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_TABLE_NAME = 'seller_profiles' THEN
    SELECT vendor_locked INTO v_locked
    FROM public.seller_profiles
    WHERE user_id = auth.uid();
  ELSIF TG_TABLE_NAME IN ('support_tickets', 'vendor_order_pickups', 'product_deletion_requests', 'marketplace_cases') THEN
    v_seller_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.seller_id ELSE NEW.seller_id END;
  ELSIF TG_TABLE_NAME = 'products' THEN
    v_seller_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.seller_id ELSE NEW.seller_id END;
  ELSE
    v_product_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.product_id ELSE NEW.product_id END;
    SELECT seller_id INTO v_seller_id FROM public.products WHERE id = v_product_id;
  END IF;

  IF v_seller_id IS NOT NULL THEN
    SELECT vendor_locked INTO v_locked
    FROM public.seller_profiles
    WHERE id = v_seller_id;
  END IF;

  IF COALESCE(v_locked, false) THEN
    RAISE EXCEPTION 'Your seller account is locked. You cannot change shop, product, inventory or vendor workflow data until an administrator unlocks it.'
      USING ERRCODE = '42501';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.block_google_link_to_password_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  existing_email text;
  existing_email_confirmed_at timestamptz;
  google_email text;
  google_email_verified boolean;
BEGIN
  IF NEW.provider = 'google' AND EXISTS (
    SELECT 1
    FROM auth.identities AS existing
    WHERE existing.user_id = NEW.user_id
      AND existing.provider = 'email'
  ) THEN
    SELECT u.email, u.email_confirmed_at
      INTO existing_email, existing_email_confirmed_at
    FROM auth.users AS u
    WHERE u.id = NEW.user_id;

    google_email := lower(coalesce(NEW.identity_data ->> 'email', ''));
    google_email_verified := lower(coalesce(NEW.identity_data ->> 'email_verified', 'false')) = 'true';

    IF existing_email_confirmed_at IS NULL
       OR lower(coalesce(existing_email, '')) <> google_email
       OR NOT google_email_verified THEN
      RAISE EXCEPTION 'Google sign-in can only be linked to an existing account when both providers confirm the same email address.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_save_product_variants(p_product_id uuid, p_variants jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_seller public.seller_profiles;
  v_product public.products;
  v_item jsonb;
  v_variant_id uuid;
  v_saved public.product_variants;
  v_label text;
  v_value text;
  v_sku text;
  v_price numeric;
  v_stock integer;
  v_image_url text;
  v_sort integer := 0;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sign in to manage product variants.';
  END IF;
  IF jsonb_typeof(COALESCE(p_variants, '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(COALESCE(p_variants, '[]'::jsonb)) > 100 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Variants must be an array containing no more than 100 entries.';
  END IF;

  SELECT * INTO v_seller
  FROM public.seller_profiles
  WHERE user_id = (SELECT auth.uid()) AND status = 'approved'
  FOR SHARE;
  IF NOT FOUND OR COALESCE(v_seller.vendor_locked, false) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An unlocked, approved seller account is required.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND seller_id = v_seller.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'You can only manage variants for your own products.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_variants, '[]'::jsonb))
  LOOP
    v_label := NULLIF(btrim(v_item->>'option_label'), '');
    v_value := NULLIF(btrim(v_item->>'option_value'), '');
    v_sku := NULLIF(btrim(v_item->>'sku'), '');
    v_price := CASE WHEN NULLIF(v_item->>'price_override', '') IS NULL THEN NULL ELSE (v_item->>'price_override')::numeric END;
    v_stock := COALESCE(NULLIF(v_item->>'quantity', '')::integer, 0);
    v_image_url := NULLIF(v_item->>'image_url', '');

    IF v_label IS NULL OR char_length(v_label) > 80
       OR v_value IS NULL OR char_length(v_value) > 160
       OR (v_sku IS NOT NULL AND char_length(v_sku) > 100)
       OR (v_price IS NOT NULL AND v_price < 0)
       OR v_stock < 0 OR v_stock > 2147483647 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each variant needs a valid option name, value, price and stock quantity.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.product_variants pv
      WHERE pv.product_id = p_product_id
        AND lower(pv.option_label) = lower(v_label)
        AND lower(pv.option_value) = lower(v_value)
        AND pv.id <> COALESCE(NULLIF(v_item->>'id', '')::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Duplicate variant option and value. Each variant must be unique.';
    END IF;

    IF NULLIF(v_item->>'id', '') IS NOT NULL THEN
      v_variant_id := (v_item->>'id')::uuid;
      UPDATE public.product_variants
      SET option_label = v_label,
          option_value = v_value,
          sku = v_sku,
          price_override = v_price,
          attributes = CASE WHEN jsonb_typeof(v_item->'attributes') = 'object' THEN v_item->'attributes' ELSE '{}'::jsonb END,
          image_url = v_image_url,
          is_active = true,
          sort_order = v_sort,
          updated_at = now()
      WHERE id = v_variant_id AND product_id = p_product_id
      RETURNING * INTO v_saved;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'A selected variant does not belong to this product.';
      END IF;
    ELSE
      INSERT INTO public.product_variants(product_id, option_label, option_value, sku, price_override, attributes, image_url, is_active, sort_order)
      VALUES (p_product_id, v_label, v_value, v_sku, v_price,
        CASE WHEN jsonb_typeof(v_item->'attributes') = 'object' THEN v_item->'attributes' ELSE '{}'::jsonb END,
        v_image_url, true, v_sort)
      RETURNING * INTO v_saved;
    END IF;

    SELECT id INTO v_variant_id FROM public.product_inventory
    WHERE product_id = p_product_id AND variant_id = v_saved.id
    LIMIT 1;
    IF v_variant_id IS NULL THEN
      INSERT INTO public.product_inventory(product_id, variant_id, quantity, low_stock_threshold)
      VALUES (p_product_id, v_saved.id, v_stock, 5);
    ELSE
      UPDATE public.product_inventory SET quantity = v_stock, updated_at = now()
      WHERE id = v_variant_id;
    END IF;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'id', v_saved.id, 'product_id', v_saved.product_id,
      'option_label', v_saved.option_label, 'option_value', v_saved.option_value,
      'sku', v_saved.sku, 'price_override', v_saved.price_override,
      'attributes', v_saved.attributes, 'image_url', v_saved.image_url, 'is_active', v_saved.is_active,
      'sort_order', v_saved.sort_order
    ));
    v_sort := v_sort + 1;
    v_variant_id := NULL;
  END LOOP;

  -- Keep every row saved in this call, including newly inserted variants.
  -- New variants have no client-side id in p_variants, so comparing against
  -- the request IDs would immediately delete the rows just inserted above.
  DELETE FROM public.product_variants pv
  WHERE pv.product_id = p_product_id
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_result) AS saved(value)
      WHERE (saved.value->>'id')::uuid = pv.id
    );

  IF jsonb_array_length(COALESCE(p_variants, '[]'::jsonb)) > 0 THEN
    -- Variant stock replaces the base-product stock row.
    DELETE FROM public.product_inventory
    WHERE product_id = p_product_id AND variant_id IS NULL;
    UPDATE public.products
    SET track_inventory = true,
        publication_status = 'draft',
        moderation_status = 'pending_review',
        moderation_reason = NULL,
        updated_at = now()
    WHERE id = p_product_id;
  ELSE
    -- Keep simple-SKU products orderable when a vendor removes all variants.
    IF NOT EXISTS (SELECT 1 FROM public.product_inventory WHERE product_id = p_product_id AND variant_id IS NULL) THEN
      INSERT INTO public.product_inventory(product_id, variant_id, quantity, low_stock_threshold)
      VALUES (p_product_id, NULL, 0, 5);
    END IF;
  END IF;

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_admins_of_customer_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  admin_user_id uuid;
  customer_name text;
begin
  if new.role <> 'customer'::public.app_role then
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'A new customer')
  into customer_name
  from public.profiles as p
  where p.id = new.user_id;

  for admin_user_id in
    select ur.user_id
    from public.user_roles as ur
    where ur.role = 'admin'::public.app_role
  loop
    insert into public.notifications (user_id, kind, title, body)
    values (
      admin_user_id,
      'store'::public.notification_kind,
      'New customer account',
      customer_name || ' created a customer account.'
    );
  end loop;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_admins_of_customer_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  admin_user_id uuid;
  review_title text;
  review_body text;
begin
  if tg_table_name = 'product_reviews' then
    review_title := 'New product review';
    review_body := 'A customer submitted a product review for moderation.';
  elsif tg_table_name = 'seller_reviews' then
    review_title := 'New shop review';
    review_body := 'A customer submitted a shop review for moderation.';
  else
    return new;
  end if;

  for admin_user_id in
    select ur.user_id
    from public.user_roles as ur
    where ur.role = 'admin'::public.app_role
  loop
    insert into public.notifications (user_id, kind, title, body)
    values (admin_user_id, 'store'::public.notification_kind, review_title, review_body);
  end loop;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_push_webhook(p_payload jsonb, p_signature text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='jtbazar_push_webhook_secret' limit 1;
  if v_secret is null or p_signature is null then return false; end if;
  return encode(extensions.hmac(p_payload::text,v_secret,'sha256'),'hex')=p_signature;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_customers_of_active_campaign()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_body text;
begin
  if new.status <> 'active' then return new; end if;
  if tg_op='UPDATE' and old.status='active' then return new; end if;
  v_body:=coalesce(nullif(btrim(new.description),''),'A new deal is now available at JTBazar.');
  insert into public.notifications(user_id,kind,title,body)
  select ur.user_id,'store'::public.notification_kind,'New deal: '||new.display_title,v_body
  from public.user_roles ur where ur.role='customer'::public.app_role;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.dispatch_notification_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_payload jsonb; v_secret text; v_signature text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='jtbazar_push_webhook_secret' limit 1;
  if v_secret is null then
    raise warning 'JTBazar push webhook secret is missing; notification % remains in-app only',new.id;
    return new;
  end if;
  v_payload:=jsonb_build_object(
    'action','webhook',
    'user_id',new.user_id,
    'title',new.title,
    'body',new.body,
    'image_url',new.image_url,
    'link',coalesce(new.link_url,case when new.related_order_id is not null then 'https://www.jt-bazar.com/account' else 'https://www.jt-bazar.com/' end),
    'data',jsonb_build_object(
      'notification_id',new.id,
      'kind',new.kind,
      'audience',new.audience,
      'related_order_id',new.related_order_id
    )
  );
  v_signature:=encode(extensions.hmac(v_payload::text,v_secret,'sha256'),'hex');
  perform net.http_post(
    url:='https://xrrhbnnzjqkqnqdvayjw.supabase.co/functions/v1/firebase-push-notifications',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'apikey','sb_publishable_fBu4PTDFMxgcNZ8luVkpOQ_lIIbZUHI',
      'x-jtbazar-signature',v_signature
    ),
    body:=v_payload
  );
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_customer_new_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.customer_id is not null then
    insert into public.notifications(user_id,kind,title,body,related_order_id)
    values(
      new.customer_id,
      'order'::public.notification_kind,
      'Order received',
      'We have received your order '||new.order_number||' and will contact you to confirm it.',
      new.id
    );
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_count_products_page(p_search text DEFAULT ''::text, p_seller_id uuid DEFAULT NULL::uuid, p_moderation_status text DEFAULT NULL::text, p_platform_only boolean DEFAULT false, p_category_id uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 term text := nullif(pg_catalog.btrim(coalesce(p_search,'')),'');
 total bigint;
begin
 if (auth.jwt()->>'role') is distinct from 'service_role'
    and (auth.jwt()->>'aal') is distinct from 'aal2'
    and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
   raise exception using errcode='42501',message='JTBazar authenticator verification is required.';
 end if;
 if not private.has_role('admin'::public.app_role) then
   raise exception using errcode='42501',message='Administrator access is required.';
 end if;
 select count(*) into total from public.products p
 where (term is null or p.name ilike '%'||term||'%' or p.sku ilike '%'||term||'%' or p.slug ilike '%'||term||'%')
 and (p_seller_id is null or p.seller_id=p_seller_id)
 and ((coalesce(p_platform_only,false) and p.seller_id is null) or (not coalesce(p_platform_only,false) and p.seller_id is not null))
 and (p_category_id is null or p.category_id=p_category_id)
 and (p_moderation_status is null or (p_moderation_status='approved' and p.moderation_status in ('approved','hidden')) or p.moderation_status=p_moderation_status);
 return total;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_settlement_candidates(p_seller_id uuid, p_page integer DEFAULT 0, p_page_size integer DEFAULT 12)
 RETURNS TABLE(order_item_id uuid, order_id uuid, order_number text, product_name text, quantity integer, gross_amount numeric, commission_amount numeric, payout_amount numeric, delivered_at timestamp with time zone, total_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 IF p_page<0 OR p_page_size<1 OR p_page_size>100 THEN RAISE EXCEPTION 'Invalid page.' USING ERRCODE='22023'; END IF;
 RETURN QUERY WITH c AS (
  SELECT oi.id,oi.order_id,o.order_number,oi.product_name_snapshot,oi.quantity,round(oi.line_total,2) gross,round(oi.commission_amount_snapshot*oi.quantity,2) commission,round(oi.vendor_base_price_snapshot*oi.quantity,2) payout,o.delivered_at
  FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id
  WHERE oi.seller_id=p_seller_id AND o.order_status='delivered'::public.order_status AND o.payment_status='paid'::public.payment_status AND oi.vendor_base_price_snapshot IS NOT NULL AND oi.vendor_base_price_snapshot>0 AND oi.commission_amount_snapshot IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.vendor_settlement_items si WHERE si.order_item_id=oi.id)
 )
 SELECT c.id,c.order_id,c.order_number,c.product_name_snapshot,c.quantity,c.gross,c.commission,c.payout,c.delivered_at,count(*) OVER() FROM c ORDER BY c.delivered_at DESC NULLS LAST,c.id OFFSET p_page*p_page_size LIMIT p_page_size;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_get_commission_settings()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_row public.commission_settings;
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception using errcode='42501', message='JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode='42501', message='Administrator access is required.';
  end if;
  select * into result_row from public.commission_settings where singleton=true;
  return jsonb_build_object(
    'default_percent', result_row.default_percent,
    'category_rates', result_row.category_rates,
    'updated_at', result_row.updated_at
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_commission_settings(p_default_percent numeric, p_category_rates jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  item record;
  saved public.commission_settings;
  rate numeric;
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception using errcode='42501', message='JTBazar authenticator verification is required.';
  end if;
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode='42501', message='Administrator access is required.';
  end if;
  if p_default_percent is null or p_default_percent < 0 or p_default_percent > 100
     or p_category_rates is null or jsonb_typeof(p_category_rates) <> 'object' then
    raise exception using errcode='22023', message='Commission settings are invalid.';
  end if;
  for item in select key, value from jsonb_each(p_category_rates) loop
    if item.key !~* '^[0-9a-f-]{36}$' or jsonb_typeof(item.value) not in ('number','string') then
      raise exception using errcode='22023', message='A category commission entry is invalid.';
    end if;
    rate := (item.value #>> '{}')::numeric;
    if rate < 0 or rate > 100 then
      raise exception using errcode='22023', message='Category commission must be between 0 and 100 percent.';
    end if;
    if not exists(select 1 from public.categories c where c.id::text=item.key) then
      raise exception using errcode='22023', message='A commission category no longer exists.';
    end if;
  end loop;
  insert into public.commission_settings(singleton, default_percent, category_rates, updated_at, updated_by)
  values(true, p_default_percent, p_category_rates, now(), auth.uid())
  on conflict(singleton) do update set
    default_percent=excluded.default_percent,
    category_rates=excluded.category_rates,
    updated_at=now(),
    updated_by=auth.uid()
  returning * into saved;
  return jsonb_build_object('default_percent',saved.default_percent,'category_rates',saved.category_rates,'updated_at',saved.updated_at);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_create_product(p_category_id uuid, p_name text, p_slug text, p_sku text, p_short_description text, p_description text, p_price numeric, p_supplier_cost numeric, p_fulfillment_expense numeric, p_minimum_profit numeric, p_track_inventory boolean DEFAULT true, p_discount_percent numeric DEFAULT 0, p_weight_grams integer DEFAULT NULL::integer, p_specifications jsonb DEFAULT '[]'::jsonb, p_dimensions jsonb DEFAULT '{}'::jsonb, p_seo_title text DEFAULT NULL::text, p_seo_description text DEFAULT NULL::text, p_initial_stock integer DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE seller public.seller_profiles; product_id uuid;
  v_commission_percent numeric(6,2):=0; v_commission_amount numeric(12,2):=0; v_customer_price numeric(12,2);
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  SELECT * INTO seller FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='An approved seller account is required.'; END IF;
  IF p_price IS NULL OR p_price<coalesce(p_supplier_cost,0)+coalesce(p_fulfillment_expense,0)+coalesce(p_minimum_profit,0) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Your base price does not meet the minimum profit rule.';
  END IF;
  IF coalesce(p_discount_percent,0)<0 OR coalesce(p_discount_percent,0)>100 OR coalesce(p_initial_stock,0)<0
    OR (p_weight_grams IS NOT NULL AND p_weight_grams<0)
    OR jsonb_typeof(coalesce(p_specifications,'[]'::jsonb))<>'array'
    OR jsonb_typeof(coalesce(p_dimensions,'{}'::jsonb))<>'object' THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Product specifications, dimensions, discount, weight or stock are invalid.';
  END IF;
  IF coalesce(seller.commission_enabled,true) THEN
    SELECT coalesce((s.category_rates->>p_category_id::text)::numeric,s.default_percent,0)
    INTO v_commission_percent FROM public.commission_settings s WHERE s.singleton=true;
  ELSE v_commission_percent:=0;
  END IF;
  v_commission_percent:=coalesce(v_commission_percent,0);
  v_commission_amount:=round(p_price*v_commission_percent/100,2);
  v_customer_price:=round(p_price+v_commission_amount,2);
  INSERT INTO public.products(
    seller_id,category_id,name,slug,sku,short_description,description,price,
    vendor_base_price,commission_percent,commission_amount,supplier_cost,fulfillment_expense,
    minimum_profit,cost_updated_at,track_inventory,publication_status,moderation_status,
    discount_percent,weight_grams,specifications,dimensions,seo_title,seo_description
  ) VALUES (
    seller.id,p_category_id,p_name,p_slug,nullif(p_sku,''),coalesce(p_short_description,''),coalesce(p_description,''),
    v_customer_price,p_price,v_commission_percent,v_commission_amount,p_supplier_cost,
    coalesce(p_fulfillment_expense,0),coalesce(p_minimum_profit,0),now(),coalesce(p_track_inventory,true),
    'draft','pending_review',coalesce(p_discount_percent,0),p_weight_grams,
    coalesce(p_specifications,'[]'::jsonb),coalesce(p_dimensions,'{}'::jsonb),
    nullif(btrim(p_seo_title),''),nullif(btrim(p_seo_description),'')
  ) RETURNING id INTO product_id;
  IF coalesce(p_track_inventory,true) THEN
    INSERT INTO public.product_inventory(product_id,variant_id,quantity,low_stock_threshold)
    VALUES(product_id,NULL,coalesce(p_initial_stock,0),5);
  END IF;
  RETURN product_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_product_inventory(p_product_id uuid, p_variant_id uuid, p_new_quantity integer, p_note text)
 RETURNS product_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_existing public.product_inventory; v_saved public.product_inventory; v_old integer:=0;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF p_new_quantity<0 OR p_new_quantity IS NULL OR char_length(btrim(COALESCE(p_note,'')))<2 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Enter a valid stock quantity and adjustment note.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.products p JOIN public.seller_profiles s ON s.id=p.seller_id
    WHERE p.id=p_product_id AND s.user_id=(SELECT auth.uid()) AND s.status='approved') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Product inventory access was denied.';
  END IF;
  IF p_variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=p_variant_id AND product_id=p_product_id) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Selected variant does not belong to this product.';
  END IF;
  SELECT * INTO v_existing FROM public.product_inventory
    WHERE product_id=p_product_id AND variant_id IS NOT DISTINCT FROM p_variant_id FOR UPDATE;
  IF FOUND THEN
    v_old:=v_existing.quantity;
    UPDATE public.product_inventory SET quantity=p_new_quantity,updated_at=now()
      WHERE id=v_existing.id RETURNING * INTO v_saved;
  ELSE
    INSERT INTO public.product_inventory(product_id,variant_id,quantity,low_stock_threshold)
      VALUES(p_product_id,p_variant_id,p_new_quantity,5) RETURNING * INTO v_saved;
  END IF;
  UPDATE public.products SET track_inventory=true,updated_at=now() WHERE id=p_product_id;
  IF p_new_quantity<>v_old OR v_existing.id IS NULL THEN
    INSERT INTO public.inventory_movements(product_id,variant_id,quantity_delta,movement_type,note,actor_id)
      VALUES(p_product_id,p_variant_id,p_new_quantity-v_old,'adjustment',btrim(p_note),(SELECT auth.uid()));
  END IF;
  RETURN v_saved;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_food_product_details(p_product_id uuid, p_selling_unit text, p_unit_price numeric, p_quantity_increment integer, p_minimum_quantity integer)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_product public.products%rowtype;
  v_category_id uuid;
  v_is_food boolean := false;
  v_divisor numeric;
  v_final_unit_price numeric(12,2);
  v_price_per_increment numeric(12,2);
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode='42501', message='JTBazar authenticator verification is required.';
  end if;
  if (select auth.uid()) is null then raise exception using errcode='42501', message='Sign in required.'; end if;
  if p_selling_unit not in ('kg','g','l','ml','piece','dozen','pack')
     or p_unit_price is null or p_unit_price < 0
     or p_quantity_increment is null or p_quantity_increment < 1
     or p_minimum_quantity is null or p_minimum_quantity < 1 then
    raise exception using errcode='22023', message='Enter valid food selling unit, price, increment and minimum quantity.';
  end if;
  select p.* into v_product
  from public.products p join public.seller_profiles s on s.id=p.seller_id
  where p.id=p_product_id and s.user_id=(select auth.uid()) and s.status='approved'
  for update of p;
  if not found then raise exception using errcode='42501', message='This product is not available to your vendor account.'; end if;
  v_category_id:=v_product.category_id;
  while v_category_id is not null loop
    select c.is_food_category,c.parent_id into v_is_food,v_category_id
    from public.categories c where c.id=v_category_id;
    exit when v_is_food or v_category_id is null;
  end loop;
  if not v_is_food then raise exception using errcode='22023', message='Food selling units are only available for Food Category products.'; end if;
  v_divisor:=case when p_selling_unit in ('kg','l') then 1000 else 1 end;
  if p_selling_unit in ('kg','l') and (p_quantity_increment>1000 or 1000 % p_quantity_increment<>0) then
    raise exception using errcode='22023', message='For kg or litre, choose a step that divides 1000 (for example 50, 100, 250 or 500).';
  end if;
  v_final_unit_price:=round(p_unit_price*(1+coalesce(v_product.commission_percent,0)/100),2);
  v_price_per_increment:=round(v_final_unit_price*p_quantity_increment/v_divisor,2);
  update public.products set
    food_selling_unit=p_selling_unit,
    food_unit_price=v_final_unit_price,
    food_quantity_increment=p_quantity_increment,
    food_minimum_quantity=p_minimum_quantity,
    price=v_price_per_increment,
    commission_amount=round(p_unit_price*coalesce(v_product.commission_percent,0)/100,2),
    updated_at=now()
  where id=p_product_id returning * into v_product;
  return v_product;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.mobile_list_public_product_cards(p_category_id uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text, p_after_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 12)
 RETURNS TABLE(id uuid, name text, slug text, category_id uuid, price numeric, currency text, discount_percent numeric, is_featured boolean, thumbnail_url text, in_stock boolean, has_variants boolean, created_at timestamp with time zone, has_more boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 12), 1), 24);
  v_search text := nullif(pg_catalog.btrim(p_search), '');
begin
  if v_search is not null and pg_catalog.char_length(v_search) > 100 then
    raise exception using errcode = '22023', message = 'Search text must be 100 characters or fewer.';
  end if;

  if (p_after_created_at is null) <> (p_after_id is null) then
    raise exception using errcode = '22023', message = 'Both cursor fields must be supplied together.';
  end if;

  return query
  with candidates as (
    select
      p.id,
      p.name,
      p.slug,
      p.category_id,
      p.price,
      p.currency,
      p.discount_percent,
      p.is_featured,
      p.created_at,
      coalesce(img.image_url, '') as thumbnail_url,
      case
        when p.is_daily_item then
          p.daily_status = 'available'
          and p.daily_available_on = (now() at time zone 'Asia/Karachi')::date
          and p.daily_available_quantity >= coalesce(p.daily_minimum_quantity, 1)
        when not p.track_inventory then true
        when exists (
          select 1 from public.product_variants av
          where av.product_id = p.id and av.is_active = true
        ) then exists (
          select 1
          from public.product_variants av
          join public.product_inventory inv
            on inv.variant_id = av.id and inv.product_id = p.id
          where av.product_id = p.id
            and av.is_active = true
            and inv.quantity > 0
        )
        else exists (
          select 1 from public.product_inventory inv
          where inv.product_id = p.id
            and inv.variant_id is null
            and inv.quantity > 0
        )
      end as in_stock,
      exists (
        select 1 from public.product_variants av
        where av.product_id = p.id and av.is_active = true
      ) as has_variants
    from public.products p
    left join lateral (
      select pi.image_url
      from public.product_images pi
      where pi.product_id = p.id
        and pi.image_url is not null
      order by pi.is_primary desc, pi.sort_order asc, pi.created_at asc
      limit 1
    ) img on true
    where p.publication_status = 'published'::public.publication_status
      and p.moderation_status = 'approved'
      and p.vendor_hidden = false
      and p.stock_verification_status <> 'paused'
      and (p_category_id is null or p.category_id = p_category_id)
      and (
        v_search is null
        or p.name ilike ('%' || v_search || '%')
      )
      and (
        p_after_created_at is null
        or (p.created_at, p.id) < (p_after_created_at, p_after_id)
      )
    order by p.created_at desc, p.id desc
    limit (v_limit + 1)
  ),
  numbered as (
    select c.*, pg_catalog.row_number() over (order by c.created_at desc, c.id desc) as rn,
           pg_catalog.count(*) over () > v_limit as page_has_more
    from candidates c
  )
  select n.id, n.name, n.slug, n.category_id, n.price, n.currency,
         n.discount_percent, n.is_featured, n.thumbnail_url, n.in_stock,
         n.has_variants, n.created_at, n.page_has_more
  from numbered n
  where n.rn <= v_limit
  order by n.created_at desc, n.id desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_save_application_location(p_lat double precision, p_lng double precision, p_address text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if not coalesce((select a.enabled from public.customer_driver_access a where a.user_id = auth.uid()), false) then
    raise exception 'Driver access has not been enabled for this account' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Select a valid location on the map' using errcode = '22023';
  end if;
  if nullif(btrim(p_address), '') is null then
    raise exception 'Enter the address for the selected map location' using errcode = '22023';
  end if;

  update public.driver_applications
  set current_lat = p_lat,
      current_lng = p_lng,
      current_address = btrim(p_address),
      updated_at = now()
  where user_id = auth.uid()
    and status <> 'approved';

  if not found then
    raise exception 'A pending driver application was not found' using errcode = 'P0002';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_order_items_page_v2(p_limit integer DEFAULT 12, p_offset integer DEFAULT 0, p_search text DEFAULT NULL::text, p_status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, order_id uuid, order_number text, shop_name text, customer_name text, customer_phone text, shipping_address_snapshot jsonb, delivery_lat numeric, delivery_lng numeric, delivery_location_name text, payment_method text, order_created_at timestamp with time zone, product_name_snapshot text, product_image_url text, sku_snapshot text, variant_snapshot jsonb, quantity integer, unit_price numeric, line_total numeric, vendor_fulfillment_status text, tracking_number text, tracking_url text, vendor_note text, vendor_updated_at timestamp with time zone, created_at timestamp with time zone, order_confirmation_status text, total_orders bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  seller_id_value uuid;
  search_value text := NULLIF(pg_catalog.left(pg_catalog.btrim(p_search), 100), '');
  page_size integer := LEAST(15, GREATEST(1, COALESCE(p_limit, 12)));
  page_offset integer := GREATEST(0, COALESCE(p_offset, 0));
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;

  SELECT s.id INTO seller_id_value
  FROM public.seller_profiles AS s
  WHERE s.user_id = (SELECT auth.uid()) AND s.status = 'approved';
  IF seller_id_value IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An approved seller account is required.';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'delivered', 'not_delivered') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid delivery status filter.';
  END IF;

  RETURN QUERY
  WITH matched_orders AS (
    SELECT o.id, o.created_at
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE oi.seller_id = seller_id_value
      AND (
        p_status IS NULL
        OR (p_status = 'pending' AND o.order_status::text IN ('pending', 'confirmed'))
        OR (p_status = 'delivered' AND o.order_status::text = 'delivered')
        OR (p_status = 'not_delivered' AND o.order_status::text NOT IN ('delivered'))
      )
      AND (
        search_value IS NULL
        OR o.order_number ILIKE '%' || search_value || '%'
        OR EXISTS (
          SELECT 1
          FROM public.order_items AS searched_item
          WHERE searched_item.order_id = o.id
            AND searched_item.seller_id = seller_id_value
            AND searched_item.product_name_snapshot ILIKE '%' || search_value || '%'
        )
      )
    GROUP BY o.id, o.created_at
  ),
  paged_orders AS (
    SELECT matched_orders.id, matched_orders.created_at,
           pg_catalog.count(*) OVER () AS total_orders
    FROM matched_orders
    ORDER BY matched_orders.created_at DESC, matched_orders.id DESC
    LIMIT page_size OFFSET page_offset
  )
  SELECT
    oi.id, oi.order_id, o.order_number, seller.shop_name,
    NULL::text, NULL::text, NULL::jsonb, NULL::numeric, NULL::numeric, NULL::text, NULL::text,
    o.created_at, oi.product_name_snapshot,
    (SELECT pi.image_url FROM public.product_images AS pi
     WHERE pi.product_id = oi.product_id
     ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC
     LIMIT 1),
    oi.sku_snapshot, oi.variant_snapshot,
    oi.quantity, oi.unit_price, oi.line_total,
    CASE
      WHEN o.order_status::text IN ('pending', 'confirmed') THEN 'pending'
      WHEN o.order_status::text = 'delivered' THEN 'delivered'
      WHEN o.order_status::text = 'cancelled' THEN 'cancelled'
      ELSE 'processing'
    END,
    NULL::text, NULL::text, NULL::text, oi.vendor_updated_at, oi.created_at,
    o.confirmation_status::text,
    paged.total_orders
  FROM paged_orders AS paged
  JOIN public.orders AS o ON o.id = paged.id
  JOIN public.order_items AS oi ON oi.order_id = o.id AND oi.seller_id = seller_id_value
  JOIN public.seller_profiles AS seller ON seller.id = seller_id_value
  ORDER BY paged.created_at DESC, o.order_number DESC, oi.created_at ASC;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_record_cod_collection(p_assignment_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order_id uuid;
  v_status text;
  v_method public.payment_method;
  v_total numeric;
  v_verified timestamptz;
  v_proof text;
  v_batch_id uuid;
  v_existing_collected_at timestamptz;
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=auth.uid()),false)
     OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=auth.uid() AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;

  SELECT a.order_id,a.status,o.payment_method,a.delivery_otp_verified_at,a.delivery_proof_path,
         a.delivery_batch_id,a.cod_collected_at
    INTO v_order_id,v_status,v_method,v_verified,v_proof,v_batch_id,v_existing_collected_at
  FROM public.driver_assignments a
  JOIN public.orders o ON o.id=a.order_id
  WHERE a.id=p_assignment_id AND a.driver_user_id=auth.uid()
  FOR UPDATE OF a;

  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned delivery not found' USING ERRCODE='42501'; END IF;
  IF v_method <> 'cod' THEN RAISE EXCEPTION 'Cash collection is only available for COD orders' USING ERRCODE='22023'; END IF;
  IF v_status <> 'delivered' OR v_verified IS NULL OR nullif(v_proof,'') IS NULL THEN
    RAISE EXCEPTION 'Verified delivery and photo proof are required before COD collection' USING ERRCODE='22023';
  END IF;
  IF v_existing_collected_at IS NOT NULL THEN
    RAISE EXCEPTION 'COD has already been recorded for this delivery batch. Contact admin for reconciliation.' USING ERRCODE='23505';
  END IF;

  IF v_batch_id IS NULL THEN
    SELECT o.total INTO v_total FROM public.orders o WHERE o.id=v_order_id;
  ELSE
    SELECT coalesce((SELECT sum(i.line_total)
      FROM public.delivery_batch_items bi
      JOIN public.order_items i ON i.id=bi.order_item_id
      WHERE bi.batch_id=v_batch_id AND i.order_id=v_order_id),0)
      + coalesce((SELECT bo.fee_allocated FROM public.delivery_batch_orders bo
        WHERE bo.batch_id=v_batch_id AND bo.order_id=v_order_id),0)
    INTO v_total;
  END IF;

  IF p_amount IS NULL OR p_amount < 0 OR p_amount > v_total THEN
    RAISE EXCEPTION 'Collected amount must be between zero and this delivery batch COD total (%)',v_total USING ERRCODE='22023';
  END IF;

  UPDATE public.driver_assignments
  SET cod_collected_amount=p_amount,cod_collected_at=now()
  WHERE id=p_assignment_id;

  INSERT INTO public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
  VALUES(p_assignment_id,v_order_id,auth.uid(),'cod_collected');
END
$function$
;

CREATE OR REPLACE FUNCTION private.touch_support_ticket_from_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.support_tickets SET updated_at = now() WHERE id = NEW.ticket_id;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_driver_push_events()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_number text;
  v_customer_id uuid;
  v_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    v_changed := true;
  else
    v_changed := old.status is distinct from new.status
      or old.driver_user_id is distinct from new.driver_user_id;
  end if;

  if not v_changed then
    return new;
  end if;

  select o.order_number, o.customer_id
    into v_order_number, v_customer_id
  from public.orders o
  where o.id = new.order_id;

  if new.status = 'assigned' then
    insert into public.notifications(user_id, kind, title, body, related_order_id)
    values (
      new.driver_user_id,
      'order'::public.notification_kind,
      'New delivery assigned',
      'Order ' || coalesce(v_order_number, '') || ' has been assigned to you. Open JTBazar Driver to view delivery details.',
      new.order_id
    );
  elsif new.status = 'picked_up' and v_customer_id is not null then
    insert into public.notifications(user_id, kind, title, body, related_order_id)
    values (
      v_customer_id,
      'order'::public.notification_kind,
      'Your order has been picked up',
      'Your order ' || coalesce(v_order_number, '') || ' has been picked up and is on its way.',
      new.order_id
    );
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_driver_application_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text;
  v_body text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'approved' then
    v_title := 'Driver application approved';
    v_body := 'Your JTBazar Driver application has been approved. You can now access Driver Center.';
  elsif new.status = 'rejected' then
    v_title := 'Driver application rejected';
    v_body := 'Your JTBazar Driver application was not approved. Open the app to review the admin note.';
  elsif new.status = 'suspended' then
    v_title := 'Driver access suspended';
    v_body := 'Your JTBazar Driver access has been suspended. Contact JTBazar support if you need help.';
  else
    return new;
  end if;

  insert into public.notifications(user_id, kind, title, body)
  values (new.user_id, 'account'::public.notification_kind, v_title, v_body);

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.has_verified_totp_factor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM auth.mfa_factors AS factor
      WHERE factor.user_id = (SELECT auth.uid())
        AND factor.status = 'verified'
    )
  END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_products(p_search text DEFAULT ''::text)
 RETURNS SETOF products
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  term text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;

  RETURN QUERY
  SELECT p.*
  FROM public.products AS p
  WHERE term IS NULL
     OR p.name ILIKE '%' || term || '%'
     OR p.sku ILIKE '%' || term || '%'
     OR p.slug ILIKE '%' || term || '%'
  ORDER BY p.created_at DESC
  LIMIT 200;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_order_items_page(p_limit integer DEFAULT 12, p_offset integer DEFAULT 0, p_search text DEFAULT NULL::text, p_status text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, order_id uuid, order_number text, shop_name text, customer_name text, customer_phone text, shipping_address_snapshot jsonb, delivery_lat numeric, delivery_lng numeric, delivery_location_name text, payment_method text, order_created_at timestamp with time zone, product_name_snapshot text, product_image_url text, sku_snapshot text, variant_snapshot jsonb, quantity integer, unit_price numeric, line_total numeric, vendor_fulfillment_status text, tracking_number text, tracking_url text, vendor_note text, vendor_updated_at timestamp with time zone, created_at timestamp with time zone, total_orders bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  seller_id_value uuid;
  search_value text := NULLIF(pg_catalog.left(pg_catalog.btrim(p_search), 100), '');
  page_size integer := LEAST(15, GREATEST(1, COALESCE(p_limit, 12)));
  page_offset integer := GREATEST(0, COALESCE(p_offset, 0));
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  SELECT s.id INTO seller_id_value
  FROM public.seller_profiles AS s
  WHERE s.user_id = (SELECT auth.uid()) AND s.status = 'approved';

  IF seller_id_value IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An approved seller account is required.';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'delivered', 'not_delivered') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid delivery status filter.';
  END IF;

  RETURN QUERY
  WITH matched_orders AS (
    SELECT o.id, o.created_at
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE oi.seller_id = seller_id_value
      AND (
        p_status IS NULL
        OR (p_status = 'pending' AND o.order_status::text IN ('pending', 'confirmed'))
        OR (p_status = 'delivered' AND o.order_status::text = 'delivered')
        OR (p_status = 'not_delivered' AND o.order_status::text NOT IN ('delivered'))
      )
      AND (
        search_value IS NULL
        OR o.order_number ILIKE '%' || search_value || '%'
        OR EXISTS (
          SELECT 1
          FROM public.order_items AS searched_item
          WHERE searched_item.order_id = o.id
            AND searched_item.seller_id = seller_id_value
            AND searched_item.product_name_snapshot ILIKE '%' || search_value || '%'
        )
      )
    GROUP BY o.id, o.created_at
  ),
  paged_orders AS (
    SELECT matched_orders.id, matched_orders.created_at,
           pg_catalog.count(*) OVER () AS total_orders
    FROM matched_orders
    ORDER BY matched_orders.created_at DESC, matched_orders.id DESC
    LIMIT page_size OFFSET page_offset
  )
  SELECT
    oi.id, oi.order_id, o.order_number, seller.shop_name,
    NULL::text, NULL::text, NULL::jsonb, NULL::numeric, NULL::numeric, NULL::text, NULL::text,
    o.created_at, oi.product_name_snapshot,
    (SELECT pi.image_url FROM public.product_images AS pi WHERE pi.product_id = oi.product_id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC LIMIT 1),
    oi.sku_snapshot, oi.variant_snapshot,
    oi.quantity, oi.unit_price, oi.line_total,
    CASE
      WHEN o.order_status::text IN ('pending', 'confirmed') THEN 'pending'
      WHEN o.order_status::text = 'delivered' THEN 'delivered'
      WHEN o.order_status::text = 'cancelled' THEN 'cancelled'
      ELSE 'processing'
    END,
    NULL::text, NULL::text, NULL::text, oi.vendor_updated_at, oi.created_at,
    paged.total_orders
  FROM paged_orders AS paged
  JOIN public.orders AS o ON o.id = paged.id
  JOIN public.order_items AS oi ON oi.order_id = o.id AND oi.seller_id = seller_id_value
  JOIN public.seller_profiles AS seller ON seller.id = seller_id_value
  ORDER BY paged.created_at DESC, o.order_number DESC, oi.created_at ASC;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.prevent_vendor_self_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.user_id = (SELECT auth.uid())
     AND NOT private.has_role('admin'::public.app_role)
     AND (
       NEW.status IS DISTINCT FROM OLD.status
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     ) THEN
    RAISE EXCEPTION USING ERRCODE='42501',
      MESSAGE='Only JTBazar administrators can change vendor approval status.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.prevent_support_reply_when_resolved()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status
  FROM public.support_tickets
  WHERE id=NEW.ticket_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='23503', MESSAGE='Support ticket does not exist.';
  END IF;
  IF lower(v_status) IN ('resolved','closed') THEN
    RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='This support ticket is resolved. Reopen it before sending a reply.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.snapshot_order_item_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_product public.products%ROWTYPE;
BEGIN
  IF NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_product FROM public.products WHERE id=NEW.product_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  NEW.vendor_base_price_snapshot := v_product.vendor_base_price;
  NEW.commission_percent_snapshot := COALESCE(v_product.commission_percent,0);
  NEW.commission_amount_snapshot := COALESCE(v_product.commission_amount,0);
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_product_deletion_requests()
 RETURNS TABLE(id uuid, product_id uuid, product_name text, product_image_url text, seller_id uuid, shop_name text, reason text, status text, admin_note text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.product_id,
    COALESCE(p.name, 'Deleted product'),
    COALESCE(pi.image_url, ''),
    r.seller_id,
    s.shop_name,
    r.reason,
    r.status,
    r.admin_note,
    r.created_at
  FROM public.product_deletion_requests AS r
  JOIN public.seller_profiles AS s ON s.id = r.seller_id
  LEFT JOIN public.products AS p ON p.id = r.product_id
  LEFT JOIN LATERAL (
    SELECT product_image.image_url
    FROM public.product_images AS product_image
    WHERE product_image.product_id = r.product_id
    ORDER BY product_image.is_primary DESC, product_image.sort_order
    LIMIT 1
  ) AS pi ON true
  ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
  LIMIT 200;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_request_product_deletion(p_product_id uuid, p_reason text)
 RETURNS product_deletion_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_seller public.seller_profiles; v_request public.product_deletion_requests;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF char_length(btrim(COALESCE(p_reason,'')))<3 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Please provide a reason for the product deletion request.';
  END IF;
  SELECT * INTO v_seller FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='An approved seller account is required.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=p_product_id AND seller_id=v_seller.id) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='You can only request deletion of your own product.';
  END IF;
  INSERT INTO public.product_deletion_requests(product_id,seller_id,requested_by,reason)
  VALUES(p_product_id,v_seller.id,(SELECT auth.uid()),btrim(p_reason))
  RETURNING * INTO v_request;
  RETURN v_request;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_review_product_deletion(p_request_id uuid, p_approve boolean, p_admin_note text DEFAULT NULL::text)
 RETURNS product_deletion_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_request public.product_deletion_requests;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  SELECT * INTO v_request FROM public.product_deletion_requests WHERE id=p_request_id AND status='pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Pending deletion request was not found.'; END IF;
  IF p_approve THEN
    PERFORM public.admin_delete_product(v_request.product_id);
    UPDATE public.product_deletion_requests SET status='approved',admin_note=NULLIF(btrim(p_admin_note),''),reviewed_by=(SELECT auth.uid()),reviewed_at=now(),updated_at=now()
      WHERE id=p_request_id RETURNING * INTO v_request;
  ELSE
    IF char_length(btrim(COALESCE(p_admin_note,'')))<3 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='A reason is required when declining a deletion request.'; END IF;
    UPDATE public.product_deletion_requests SET status='rejected',admin_note=btrim(p_admin_note),reviewed_by=(SELECT auth.uid()),reviewed_at=now(),updated_at=now()
      WHERE id=p_request_id RETURNING * INTO v_request;
  END IF;
  RETURN v_request;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_vendor_lock(p_seller_id uuid, p_locked boolean, p_reason text DEFAULT NULL::text)
 RETURNS seller_profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE
  v_row public.seller_profiles;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::app_role) THEN
    RAISE EXCEPTION 'Only administrators can lock or unlock vendors' USING ERRCODE = '42501';
  END IF;

  UPDATE public.seller_profiles
  SET vendor_locked = p_locked,
      vendor_locked_at = CASE WHEN p_locked THEN now() ELSE NULL END,
      vendor_locked_by = CASE WHEN p_locked THEN auth.uid() ELSE NULL END,
      vendor_lock_reason = CASE WHEN p_locked THEN NULLIF(btrim(p_reason), '') ELSE NULL END,
      updated_at = now()
  WHERE id = p_seller_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seller profile not found';
  END IF;
  RETURN v_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_customer_reviews()
 RETURNS TABLE(review_type text, review_id uuid, target_name text, buyer_name text, rating integer, title text, comment text, status text, order_number text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;

  RETURN QUERY
  SELECT
    'product'::text,
    pr.id,
    p.name,
    COALESCE(NULLIF(btrim(prof.full_name), ''), 'Customer'),
    pr.rating,
    pr.title,
    pr.comment,
    pr.status,
    o.order_number,
    pr.created_at
  FROM public.product_reviews pr
  JOIN public.products p ON p.id = pr.product_id
  JOIN public.profiles prof ON prof.id = pr.buyer_id
  JOIN public.orders o ON o.id = pr.order_id

  UNION ALL

  SELECT
    'seller'::text,
    sr.id,
    sp.shop_name,
    COALESCE(NULLIF(btrim(prof.full_name), ''), 'Customer'),
    sr.rating,
    NULL::text,
    sr.comment,
    sr.status,
    o.order_number,
    sr.created_at
  FROM public.seller_reviews sr
  JOIN public.seller_profiles sp ON sp.id = sr.seller_id
  JOIN public.profiles prof ON prof.id = sr.buyer_id
  JOIN public.orders o ON o.id = sr.order_id
  ORDER BY created_at DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_list_products()
 RETURNS SETOF products
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  seller_id_value uuid;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  SELECT s.id INTO seller_id_value
  FROM public.seller_profiles AS s
  WHERE s.user_id = (SELECT auth.uid()) AND s.status = 'approved';

  IF seller_id_value IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An approved seller account is required.';
  END IF;

  RETURN QUERY
  SELECT p.*
  FROM public.products AS p
  WHERE p.seller_id = seller_id_value
  ORDER BY p.created_at DESC
  LIMIT 200;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_customer_summary()
 RETURNS TABLE(id uuid, full_name text, phone text, avatar_url text, email text, order_count bigint, lifetime_value numeric, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;

  RETURN QUERY
  SELECT p.id, p.full_name, p.phone, p.avatar_url, u.email::text,
         COALESCE((SELECT pg_catalog.count(*) FROM public.orders AS o WHERE o.customer_id = p.id), 0)::bigint,
         COALESCE((SELECT pg_catalog.sum(o.total) FROM public.orders AS o WHERE o.customer_id = p.id
                   AND o.order_status = 'delivered'::public.order_status
                   AND o.payment_status = 'paid'::public.payment_status), 0)::numeric,
         p.created_at, p.updated_at
  FROM public.profiles AS p
  JOIN auth.users AS u ON u.id = p.id
  ORDER BY p.created_at DESC
  LIMIT 500;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_mark_order_ready(p_order_id uuid, p_vendor_note text DEFAULT NULL::text)
 RETURNS vendor_order_pickups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_pickup public.vendor_order_pickups; v_seller_id uuid;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  SELECT s.id INTO v_seller_id FROM public.seller_profiles s
  WHERE s.user_id=(SELECT auth.uid()) AND s.status='approved';
  IF v_seller_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Approved vendor account required.'; END IF;
  UPDATE public.vendor_order_pickups p
  SET status='ready_for_pickup',ready_at=COALESCE(p.ready_at,now()),
      vendor_note=COALESCE(NULLIF(left(COALESCE(p_vendor_note,''),500),''),p.vendor_note),
      updated_at=now()
  WHERE p.order_id=p_order_id AND p.seller_id=v_seller_id
    AND p.status IN ('awaiting_vendor','ready_for_pickup')
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id=p.order_id AND o.confirmation_status='confirmed'
        AND o.order_status NOT IN ('cancelled'::public.order_status,'delivered'::public.order_status)
    )
  RETURNING p.* INTO v_pickup;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Only customer-confirmed orders can be marked ready for pickup.'; END IF;
  RETURN v_pickup;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_review_seller(p_seller_id uuid, p_status seller_status, p_reason text DEFAULT NULL::text)
 RETURNS seller_profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  result_row public.seller_profiles;
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;

  IF p_status NOT IN ('approved', 'rejected', 'suspended') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid seller review status.';
  END IF;

  IF p_status IN ('rejected', 'suspended') AND (clean_reason IS NULL OR length(clean_reason) < 3 OR length(clean_reason) > 1000) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A review reason between 3 and 1,000 characters is required.';
  END IF;

  IF p_status = 'approved' THEN
    SELECT * INTO result_row FROM public.seller_profiles WHERE id = p_seller_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seller application was not found.';
    END IF;
    IF length(btrim(COALESCE(result_row.shop_name, ''))) < 2
      OR result_row.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      OR length(btrim(COALESCE(result_row.description, ''))) < 10
      OR result_row.contact_email IS NULL
      OR result_row.contact_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      OR result_row.phone IS NULL
      OR result_row.phone !~ '^(03[0-9]{9}|[+]923[0-9]{9})$'
      OR length(btrim(COALESCE(result_row.current_address, ''))) < 3
      OR length(btrim(COALESCE(result_row.complete_address, ''))) < 10
      OR result_row.document_path IS NULL
      OR split_part(result_row.document_path, '/', 1) <> result_row.user_id::text
      OR NOT EXISTS (SELECT 1 FROM storage.objects so WHERE so.bucket_id = 'vendor-documents' AND so.name = result_row.document_path)
    THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This vendor application is incomplete. Ask the vendor to correct all required fields and upload a valid verification document before approval.';
    END IF;
  END IF;

  UPDATE public.seller_profiles
  SET status = p_status,
      rejection_reason = CASE WHEN p_status = 'approved' THEN NULL ELSE clean_reason END,
      reviewed_by = (SELECT auth.uid()),
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_seller_id
  RETURNING * INTO result_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Seller application was not found.';
  END IF;

  IF result_row.user_id = (SELECT auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Self-approval is not permitted.';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  VALUES ((SELECT auth.uid()), 'UPDATE', 'seller_profiles', result_row.id,
    jsonb_build_object('status', p_status, 'reason', clean_reason));

  IF p_status = 'approved' THEN
    INSERT INTO public.user_roles (user_id, role, assigned_by)
    VALUES (result_row.user_id, 'vendor'::public.app_role, (SELECT auth.uid()))
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    DELETE FROM public.user_roles
    WHERE user_id = result_row.user_id AND role = 'vendor'::public.app_role;
  END IF;

  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_customer_review_status(p_review_type text, p_review_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  affected integer;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_status NOT IN ('approved', 'rejected', 'pending') THEN
    RAISE EXCEPTION 'Invalid review status';
  END IF;

  IF p_review_type = 'product' THEN
    UPDATE public.product_reviews
       SET status = p_status, updated_at = now()
     WHERE id = p_review_id;
    GET DIAGNOSTICS affected = ROW_COUNT;
  ELSIF p_review_type = 'seller' THEN
    UPDATE public.seller_reviews
       SET status = p_status, updated_at = now()
     WHERE id = p_review_id;
    GET DIAGNOSTICS affected = ROW_COUNT;
  ELSE
    RAISE EXCEPTION 'Invalid review type';
  END IF;

  IF affected = 0 THEN
    RAISE EXCEPTION 'Review not found';
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_clear_food_product_details(p_product_id uuid)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_product public.products%rowtype;
  v_category_id uuid;
  v_is_food boolean := false;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  select p.* into v_product
  from public.products p
  join public.seller_profiles s on s.id = p.seller_id
  where p.id = p_product_id
    and s.user_id = (select auth.uid())
    and s.status = 'approved'
  for update of p;

  if not found then
    raise exception using errcode = '42501',
      message = 'This product is not available to your vendor account.';
  end if;

  v_category_id := v_product.category_id;
  while v_category_id is not null loop
    select coalesce(c.is_food_category, false), c.parent_id
      into v_is_food, v_category_id
    from public.categories c
    where c.id = v_category_id;
    exit when v_is_food or v_category_id is null;
  end loop;

  if v_is_food then
    raise exception using errcode = '22023',
      message = 'Food product settings cannot be cleared while the product remains in a food category.';
  end if;

  update public.products
  set price = coalesce(food_unit_price, price),
      food_selling_unit = null,
      food_unit_price = null,
      food_quantity_increment = null,
      food_minimum_quantity = null,
      updated_at = now()
  where id = p_product_id
  returning * into v_product;

  return v_product;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_inventory(product_ids uuid[])
 RETURNS TABLE(product_id uuid, variant_id uuid, available_quantity integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF COALESCE(pg_catalog.cardinality(product_ids), 0) > 100 THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'At most 100 product IDs may be requested.';
  END IF;

  RETURN QUERY
  SELECT
    p.id AS product_id,
    v.id AS variant_id,
    CASE
      WHEN p.is_daily_item THEN
        CASE
          WHEN p.daily_status = 'available'
            THEN NULLIF(p.daily_available_quantity, 0)
          ELSE 0
        END
      WHEN NOT p.track_inventory THEN NULL
      ELSE COALESCE(i.quantity, 0)
    END AS available_quantity
  FROM public.products AS p
  LEFT JOIN public.product_variants AS v
    ON v.product_id = p.id
   AND v.is_active = true
  LEFT JOIN public.product_inventory AS i
    ON i.product_id = p.id
   AND i.variant_id IS NOT DISTINCT FROM v.id
  WHERE p.id = ANY(COALESCE(product_ids, ARRAY[]::uuid[]))
    AND p.publication_status = 'published'::public.publication_status
    AND p.moderation_status = 'approved'
    AND p.stock_verification_status <> 'paused'
    AND p.vendor_hidden = false
    AND (
      v.id IS NOT NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.product_variants AS active_variant
        WHERE active_variant.product_id = p.id
          AND active_variant.is_active = true
      )
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_order_items()
 RETURNS TABLE(id uuid, order_id uuid, order_number text, shop_name text, customer_name text, customer_phone text, shipping_address_snapshot jsonb, delivery_location_name text, payment_method text, order_created_at timestamp with time zone, product_name_snapshot text, product_image_url text, sku_snapshot text, variant_snapshot jsonb, quantity integer, unit_price numeric, line_total numeric, vendor_fulfillment_status text, tracking_number text, tracking_url text, vendor_note text, vendor_updated_at timestamp with time zone, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    oi.id, oi.order_id, o.order_number, seller.shop_name,
    NULL::text, NULL::text, NULL::jsonb, NULL::text, NULL::text,
    o.created_at, oi.product_name_snapshot,
    (SELECT pi.image_url FROM public.product_images AS pi
      WHERE pi.product_id = oi.product_id
      ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC LIMIT 1),
    oi.sku_snapshot, oi.variant_snapshot, oi.quantity, oi.unit_price, oi.line_total,
    CASE
      WHEN o.order_status::text IN ('pending', 'confirmed') THEN 'pending'
      WHEN o.order_status::text = 'delivered' THEN 'delivered'
      WHEN o.order_status::text = 'cancelled' THEN 'cancelled'
      ELSE 'processing'
    END,
    NULL::text, NULL::text, NULL::text, oi.vendor_updated_at, oi.created_at
  FROM public.order_items AS oi
  JOIN public.orders AS o ON o.id = oi.order_id
  JOIN public.seller_profiles AS seller ON seller.id = oi.seller_id
  WHERE (
      (auth.jwt() ->> 'role') = 'service_role'
      OR (auth.jwt() ->> 'aal') = 'aal2'
      OR (
        NOT private.has_role('admin'::public.app_role)
        AND NOT private.has_verified_totp_factor()
      )
    )
    AND seller.user_id = (SELECT auth.uid())
    AND seller.status = 'approved';
$function$
;

CREATE OR REPLACE FUNCTION public.driver_list_assigned_orders_v2()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, order_status order_status, customer_name text, customer_phone text, delivery_address jsonb, delivery_lat numeric, delivery_lng numeric, delivery_location_name text, assigned_at timestamp with time zone, assignment_status text, items jsonb, delivery_batch_id uuid, delivery_batch_number text, delivery_proof_path text, otp_verified boolean, cod_collected_amount numeric, payment_method text, order_total numeric, failed_reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT coalesce((SELECT x.enabled FROM public.customer_driver_access x WHERE x.user_id=auth.uid()),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=auth.uid() AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;

  RETURN QUERY
  SELECT a.id,o.id,o.order_number,o.order_status,o.customer_name,o.customer_phone,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::jsonb ELSE o.shipping_address_snapshot END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::numeric ELSE o.delivery_lat END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::numeric ELSE o.delivery_lng END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::text ELSE o.delivery_location_name END,
    a.assigned_at,a.status,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.product_name_snapshot,'quantity',i.quantity,
      'variant',i.variant_snapshot,'vendor_fulfillment_status',i.vendor_fulfillment_status,'delivery_status',i.delivery_status)
      ORDER BY i.created_at) FROM public.order_items i
      WHERE i.order_id=o.id AND (a.delivery_batch_id IS NULL OR EXISTS(
        SELECT 1 FROM public.delivery_batch_items bi WHERE bi.batch_id=a.delivery_batch_id AND bi.order_item_id=i.id))), '[]'::jsonb),
    a.delivery_batch_id,b.batch_number,a.delivery_proof_path,(a.delivery_otp_verified_at IS NOT NULL),
    a.cod_collected_amount,o.payment_method::text,
    CASE WHEN a.delivery_batch_id IS NULL THEN o.total
      ELSE coalesce((SELECT sum(i.line_total) FROM public.delivery_batch_items bi
        JOIN public.order_items i ON i.id=bi.order_item_id
        WHERE bi.batch_id=a.delivery_batch_id AND i.order_id=o.id),0)
        + coalesce((SELECT bo.fee_allocated FROM public.delivery_batch_orders bo
          WHERE bo.batch_id=a.delivery_batch_id AND bo.order_id=o.id),0)
    END,
    a.failed_reason
  FROM public.driver_assignments a
  JOIN public.orders o ON o.id=a.order_id
  LEFT JOIN public.delivery_batches b ON b.id=a.delivery_batch_id
  WHERE a.driver_user_id=auth.uid()
  ORDER BY CASE WHEN a.status IN ('delivered','cancelled','failed') THEN 1 ELSE 0 END,a.assigned_at DESC;
END
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_driver_assignments_v2()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, customer_name text, driver_user_id uuid, driver_name text, driver_phone text, assignment_status text, assigned_at timestamp with time zone, picked_up_at timestamp with time zone, delivered_at timestamp with time zone, driver_company_name text, failed_reason text, failed_note text, delivery_proof_path text, cod_collected_amount numeric, cash_reconciled_amount numeric, delivery_batch_number text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query
 select a.id,a.order_id,o.order_number::text,o.customer_name::text,a.driver_user_id,
   coalesce(d.full_name::text,''),coalesce(d.phone::text,''),a.status::text,a.assigned_at,a.picked_up_at,a.delivered_at,
   d.company_name::text,a.failed_reason,a.failed_note,a.delivery_proof_path,a.cod_collected_amount,a.cash_reconciled_amount,b.batch_number
 from public.driver_assignments a join public.orders o on o.id=a.order_id
 left join public.driver_applications d on d.user_id=a.driver_user_id
 left join public.delivery_batches b on b.id=a.delivery_batch_id
 order by a.assigned_at desc limit 300;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_refund_method(p_refund_id uuid, p_method text, p_reference text DEFAULT NULL::text)
 RETURNS admin_refund_records
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.admin_refund_records%ROWTYPE;
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
  IF p_method NOT IN ('cash','bank_transfer','wallet','card_gateway','other') THEN RAISE EXCEPTION 'Invalid refund method.' USING ERRCODE='22023'; END IF;
  UPDATE public.admin_refund_records SET method=p_method,reference=coalesce(nullif(btrim(p_reference),''),reference),updated_at=now()
    WHERE id=p_refund_id AND status='pending' RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only pending refunds can be edited.' USING ERRCODE='22023'; END IF;
  RETURN r;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_mark_order_item_stock_unavailable(p_item_id uuid, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order public.orders%ROWTYPE; v_item public.order_items%ROWTYPE; v_deadline timestamptz;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION 'JTBazar authenticator verification is required.' USING ERRCODE='42501';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Administrator access required.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_item FROM public.order_items WHERE id=p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order item not found.' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=v_item.order_id FOR UPDATE;
  IF v_order.order_status IN ('delivered'::public.order_status,'cancelled'::public.order_status)
     OR v_item.delivery_status='delivered' OR v_item.vendor_fulfillment_status='cancelled' THEN
    RAISE EXCEPTION 'This item is already closed and cannot be put on stock hold.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.driver_assignments da
      JOIN public.delivery_batch_items bi ON bi.batch_id=da.delivery_batch_id
      WHERE bi.order_item_id=p_item_id AND da.status IN ('assigned','picked_up')) THEN
    RAISE EXCEPTION 'This item is already assigned to a driver.' USING ERRCODE='22023';
  END IF;
  DELETE FROM public.delivery_batch_items WHERE order_item_id=p_item_id;
  UPDATE public.delivery_batches SET status='cancelled',updated_at=now() WHERE status='scheduled' AND id IN (SELECT id FROM public.delivery_batches WHERE id IN (SELECT batch_id FROM public.delivery_batch_orders WHERE order_id=v_item.order_id)) AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi WHERE bi.batch_id=public.delivery_batches.id);
  v_deadline:=now()+interval '7 days';
  UPDATE public.order_items SET delivery_status='pending',stock_unavailable_at=now(),
    stock_arranged_deadline_at=v_deadline,stock_unavailable_note=nullif(left(btrim(coalesce(p_note,'')),500),'')
  WHERE id=p_item_id;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'UPDATE','order_items',p_item_id,
    jsonb_build_object('order_id',v_order.id,'deadline_at',v_deadline,'note',p_note));
  RETURN jsonb_build_object('item_id',p_item_id,'stock_unavailable_at',now(),'deadline_at',v_deadline);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_clear_order_item_stock_unavailable(p_item_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION 'JTBazar authenticator verification is required.' USING ERRCODE='42501';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Administrator access required.' USING ERRCODE='42501'; END IF;
  IF EXISTS(
    SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
    LEFT JOIN public.product_inventory inv ON inv.product_id=oi.product_id
      AND inv.variant_id IS NOT DISTINCT FROM oi.variant_id
    WHERE oi.id=p_item_id AND (
      (p.is_daily_item AND (p.daily_status<>'available' OR coalesce(p.daily_available_quantity,0)<oi.quantity))
      OR (p.track_inventory AND coalesce(inv.quantity,0)<oi.quantity)
    )
  ) THEN
    RAISE EXCEPTION 'The required quantity is not available in live inventory yet. Update stock first, then mark it arranged.' USING ERRCODE='22023';
  END IF;
  UPDATE public.order_items oi SET stock_unavailable_at=NULL,stock_arranged_deadline_at=NULL,stock_unavailable_note=NULL,
    delivery_status=CASE
      WHEN oi.seller_id IS NULL THEN 'ready'
      WHEN oi.vendor_fulfillment_status='ready' AND EXISTS(
        SELECT 1 FROM public.vendor_order_pickups vp WHERE vp.order_id=oi.order_id
          AND vp.seller_id=oi.seller_id AND vp.status='picked_up') THEN 'ready'
      ELSE 'pending' END
  WHERE oi.id=p_item_id AND oi.vendor_fulfillment_status<>'cancelled' AND oi.delivery_status<>'delivered';
  IF NOT FOUND THEN RAISE EXCEPTION 'Active undelivered item not found.' USING ERRCODE='22023'; END IF;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'UPDATE','order_items',p_item_id,jsonb_build_object('action','clear_stock_hold'));
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_assignable_delivery_batches()
 RETURNS TABLE(batch_id uuid, batch_number text, customer_id uuid, customer_name text, customer_phone text, order_count bigint, delivery_fee numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_role('admin'::public.app_role) then raise exception 'Admin access required' using errcode='42501'; end if;
 return query
 select b.id,b.batch_number,b.customer_id,coalesce(min(o.customer_name),'Customer')::text,coalesce(b.customer_phone,''),count(*)::bigint,b.delivery_fee
 from public.delivery_batches b join public.delivery_batch_orders bo on bo.batch_id=b.id join public.orders o on o.id=bo.order_id
 where b.customer_id is not null and b.status='scheduled'
 group by b.id,b.batch_number,b.customer_id,b.customer_phone,b.delivery_fee
 having count(*)>1 and bool_and(o.order_status='confirmed'::public.order_status) and count(distinct o.shipping_address_snapshot)=1
   and not exists(select 1 from public.delivery_batch_orders bo2 join public.orders o2 on o2.id=bo2.order_id join public.order_items oi on oi.order_id=o2.id
     where bo2.batch_id=b.id and oi.delivery_status<>'delivered' and oi.vendor_fulfillment_status<>'cancelled' and not exists(select 1 from public.delivery_batch_items bi where bi.batch_id=b.id and bi.order_item_id=oi.id))
   and not exists(select 1 from public.delivery_batch_orders bo2 join public.driver_assignments a on a.order_id=bo2.order_id where bo2.batch_id=b.id and a.status in ('assigned','picked_up'))
 order by max(b.created_at) desc limit 200;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_cancel_order_item(p_item_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order_id uuid; v_order public.orders%ROWTYPE; v_item public.order_items%ROWTYPE;
  v_reason text:=nullif(btrim(coalesce(p_reason,'')),''); v_remaining integer; v_delivered integer;
  v_sub numeric(12,2); v_disc numeric(12,2); v_old_total numeric(12,2); v_refund numeric(12,2);
  v_batch_id uuid; v_seller_user uuid; v_order_cancelled boolean:=false; v_refund_id uuid;
  v_picked_up boolean:=false; v_fee_to_refund numeric(12,2):=0;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION 'JTBazar authenticator verification is required.' USING ERRCODE='42501';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Administrator access required.' USING ERRCODE='42501'; END IF;
  IF v_reason IS NULL OR char_length(v_reason)<3 THEN RAISE EXCEPTION 'A cancellation reason (at least 3 characters) is required.' USING ERRCODE='22023'; END IF;
  v_reason:=left(v_reason,500);

  SELECT order_id INTO v_order_id FROM public.order_items WHERE id=p_item_id;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Order item not found.' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=v_order_id FOR UPDATE;
  PERFORM 1 FROM public.order_items WHERE order_id=v_order_id FOR UPDATE;
  SELECT * INTO v_item FROM public.order_items WHERE id=p_item_id;
  IF v_order.order_status IN ('delivered'::public.order_status,'cancelled'::public.order_status) THEN
    RAISE EXCEPTION 'This order is already closed.' USING ERRCODE='22023';
  END IF;
  IF v_item.vendor_fulfillment_status='cancelled' OR v_item.delivery_status='delivered' THEN
    RAISE EXCEPTION 'This item is already cancelled or delivered.' USING ERRCODE='22023';
  END IF;
  IF v_item.stock_unavailable_at IS NULL OR v_item.stock_arranged_deadline_at IS NULL THEN
    RAISE EXCEPTION 'Mark this item stock unavailable first. The 7-day arrangement period starts from that time.' USING ERRCODE='22023';
  END IF;
  IF now()<v_item.stock_arranged_deadline_at THEN
    RAISE EXCEPTION 'The 7-day stock arrangement period has not expired yet.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.driver_assignments da JOIN public.delivery_batch_items bi ON bi.batch_id=da.delivery_batch_id
      WHERE bi.order_item_id=p_item_id AND da.status IN ('assigned','picked_up')) THEN
    RAISE EXCEPTION 'This item is already with a driver. Resolve the active driver assignment first.' USING ERRCODE='22023';
  END IF;

  v_old_total:=v_order.total;
  v_picked_up:=EXISTS(SELECT 1 FROM public.vendor_order_pickups vp
    WHERE vp.order_id=v_order_id AND vp.seller_id=v_item.seller_id AND vp.status='picked_up');
  DELETE FROM public.delivery_batch_items WHERE order_item_id=p_item_id RETURNING batch_id INTO v_batch_id;
  IF v_batch_id IS NOT NULL THEN
    UPDATE public.delivery_batches SET status='cancelled',updated_at=now()
    WHERE id=v_batch_id AND status='scheduled'
      AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items WHERE batch_id=v_batch_id);
  END IF;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type','return',true);
  PERFORM pg_catalog.set_config('paperloom.inventory_reference_id',v_item.id::text,true);
  PERFORM pg_catalog.set_config('paperloom.inventory_note','Admin cancelled unavailable item on order '||v_order.order_number,true);
  UPDATE public.product_inventory inv SET quantity=inv.quantity+v_item.quantity
    FROM public.products pr
    WHERE pr.id=v_item.product_id AND pr.track_inventory AND inv.product_id=v_item.product_id
      AND inv.variant_id IS NOT DISTINCT FROM v_item.variant_id;

  UPDATE public.order_items SET vendor_fulfillment_status='cancelled',
    delivery_status=CASE WHEN delivery_status='delivered' THEN 'delivered' ELSE 'pending' END,
    vendor_updated_at=now() WHERE id=p_item_id;

  IF v_item.seller_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order_id AND oi.seller_id=v_item.seller_id
      AND oi.vendor_fulfillment_status<>'cancelled') THEN
    UPDATE public.vendor_order_pickups SET status='cancelled',updated_at=now()
      WHERE order_id=v_order_id AND seller_id=v_item.seller_id AND status IN ('awaiting_vendor','ready_for_pickup');
  END IF;

  SELECT count(*) FILTER(WHERE vendor_fulfillment_status<>'cancelled'),
         count(*) FILTER(WHERE delivery_status='delivered')
    INTO v_remaining,v_delivered FROM public.order_items WHERE order_id=v_order_id;
  SELECT coalesce(sum(coalesce((oi.product_snapshot->>'campaign_original_unit_price')::numeric,oi.unit_price)*oi.quantity),0),
         coalesce(sum(greatest(0,coalesce((oi.product_snapshot->>'campaign_original_unit_price')::numeric,oi.unit_price)*oi.quantity-oi.line_total)),0)
    INTO v_sub,v_disc FROM public.order_items oi
    WHERE oi.order_id=v_order_id AND oi.vendor_fulfillment_status<>'cancelled';

  IF v_remaining=0 THEN
    v_order_cancelled:=v_delivered=0;
    IF v_order_cancelled THEN v_fee_to_refund:=v_order.delivery_fee; END IF;
    UPDATE public.orders SET subtotal=0,discount_amount=0,
      delivery_fee=CASE WHEN v_order_cancelled THEN 0 ELSE delivery_fee END,
      order_status=CASE WHEN v_order_cancelled THEN 'cancelled'::public.order_status ELSE 'delivered'::public.order_status END,
      updated_at=now() WHERE id=v_order_id;
  ELSE
    UPDATE public.orders SET subtotal=v_sub,discount_amount=v_disc,updated_at=now() WHERE id=v_order_id;
  END IF;

  v_refund:=round(coalesce(v_item.line_total,v_item.unit_price*v_item.quantity)+v_fee_to_refund,2);
  IF v_order.payment_status IN ('paid'::public.payment_status,'partially_refunded'::public.payment_status) AND v_refund>0 THEN
    IF v_order.customer_id IS NULL THEN
      RAISE EXCEPTION 'Paid guest order has no buyer account for refund tracking. Resolve buyer identity before cancelling this paid item.' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.admin_refund_records(case_id,order_id,order_item_id,buyer_id,amount,currency,method,status,admin_note,created_by)
    VALUES(NULL,v_order_id,p_item_id,v_order.customer_id,v_refund,'PKR','other','pending',
      left('Stock unavailable beyond 7-day limit. '||v_reason,2000),auth.uid())
    RETURNING id INTO v_refund_id;
  END IF;

  IF v_item.seller_id IS NOT NULL THEN
    SELECT user_id INTO v_seller_user FROM public.seller_profiles WHERE id=v_item.seller_id;
    IF v_seller_user IS NOT NULL THEN
      INSERT INTO public.notifications(user_id,kind,title,body,related_order_id)
      VALUES(v_seller_user,'order'::public.notification_kind,'Item cancelled in order '||v_order.order_number,
        left(v_item.product_name_snapshot||' was cancelled by JTBazar admin. Reason: '||v_reason,2000),v_order_id);
    END IF;
  END IF;
  IF v_order.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id,kind,title,body,related_order_id)
    VALUES(v_order.customer_id,'order'::public.notification_kind,'Item cancelled in order '||v_order.order_number,
      left(v_item.product_name_snapshot||' was cancelled after the 7-day stock arrangement period. '||
      CASE WHEN v_refund_id IS NOT NULL THEN 'A refund is pending admin processing.' ELSE 'Your updated order total is PKR '||(SELECT total::text FROM public.orders WHERE id=v_order_id)||'.' END,2000),v_order_id);
  END IF;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'UPDATE','order_items',p_item_id,jsonb_build_object('action','admin_cancel_order_item','order_id',v_order_id,
    'reason',v_reason,'old_order_total',v_old_total,'new_order_total',(SELECT total FROM public.orders WHERE id=v_order_id),
    'order_cancelled',v_order_cancelled,'refund_record_id',v_refund_id,'refund_amount',v_refund,'goods_already_picked_up',v_picked_up));

  RETURN jsonb_build_object('item_id',p_item_id,'order_id',v_order_id,'order_number',v_order.order_number,
    'order_status',(SELECT order_status FROM public.orders WHERE id=v_order_id),'order_cancelled',v_order_cancelled,
    'subtotal',(SELECT subtotal FROM public.orders WHERE id=v_order_id),'discount_amount',(SELECT discount_amount FROM public.orders WHERE id=v_order_id),
    'delivery_fee',(SELECT delivery_fee FROM public.orders WHERE id=v_order_id),'total',(SELECT total FROM public.orders WHERE id=v_order_id),
    'amount_reduced',v_old_total-(SELECT total FROM public.orders WHERE id=v_order_id),
    'refund_record_id',v_refund_id,'refund_amount',CASE WHEN v_refund_id IS NOT NULL THEN v_refund ELSE 0 END,
    'refund_status',CASE WHEN v_refund_id IS NOT NULL THEN 'pending' ELSE NULL END,'goods_already_picked_up',v_picked_up);
END $function$
;

CREATE OR REPLACE FUNCTION private.prevent_unavailable_stock_batch_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.id=NEW.order_item_id AND oi.stock_unavailable_at IS NOT NULL) THEN
   RAISE EXCEPTION 'An item marked out of stock cannot be added to a delivery batch.' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_order_driver_assignments_v2(p_order_ids uuid[])
 RETURNS TABLE(order_id uuid, driver_name text, driver_phone text, assignment_status text, assigned_at timestamp with time zone, delivery_batch_number text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT a.order_id,coalesce(d.full_name::text,''),coalesce(d.phone::text,''),
   a.status,a.assigned_at,b.batch_number
 FROM public.driver_assignments a
 LEFT JOIN public.driver_applications d ON d.user_id=a.driver_user_id
 LEFT JOIN public.delivery_batches b ON b.id=a.delivery_batch_id
 WHERE a.order_id=ANY(coalesce(p_order_ids,'{}'::uuid[]))
 ORDER BY a.order_id,a.assigned_at DESC,a.id DESC;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_assign_driver_to_delivery_batch(p_batch_id uuid, p_driver_user_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_order record; v_count integer:=0; v_rows integer;
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.customer_driver_access a JOIN public.driver_applications d ON d.user_id=a.user_id
    WHERE a.user_id=p_driver_user_id AND a.enabled AND d.status='approved') THEN
    RAISE EXCEPTION 'Driver is not approved or driver access is disabled' USING ERRCODE='42501';
  END IF;
  SELECT customer_id INTO v_customer FROM public.delivery_batches WHERE id=p_batch_id AND status='scheduled' FOR UPDATE;
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Scheduled delivery batch not found.' USING ERRCODE='P0002'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.delivery_batch_items WHERE batch_id=p_batch_id) THEN
    RAISE EXCEPTION 'This delivery batch has no ready products.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_batch_orders bo JOIN public.orders o ON o.id=bo.order_id
    WHERE bo.batch_id=p_batch_id AND (o.customer_id IS DISTINCT FROM v_customer
      OR o.order_status NOT IN ('confirmed'::public.order_status,'processing'::public.order_status,'shipped'::public.order_status,'partially_delivered'::public.order_status))) THEN
    RAISE EXCEPTION 'Batch orders must belong to the same customer and remain active.' USING ERRCODE='22023';
  END IF;
  IF (SELECT count(DISTINCT o.shipping_address_snapshot) FROM public.delivery_batch_orders bo
      JOIN public.orders o ON o.id=bo.order_id WHERE bo.batch_id=p_batch_id)<>1 THEN
    RAISE EXCEPTION 'All orders in one driver batch must have the same delivery address.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_batch_items bi JOIN public.order_items oi ON oi.id=bi.order_item_id
    WHERE bi.batch_id=p_batch_id AND (oi.delivery_status<>'ready' OR oi.vendor_fulfillment_status='cancelled'
      OR oi.stock_unavailable_at IS NOT NULL
      OR NOT EXISTS(SELECT 1 FROM public.delivery_batch_orders bo WHERE bo.batch_id=p_batch_id AND bo.order_id=oi.order_id))) THEN
    RAISE EXCEPTION 'Every batch product must be ready, active, available and linked to an order in this batch.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_batch_items bi JOIN public.order_items oi ON oi.id=bi.order_item_id
    WHERE bi.batch_id=p_batch_id AND oi.seller_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.vendor_order_pickups vp WHERE vp.order_id=oi.order_id AND vp.seller_id=oi.seller_id AND vp.status='picked_up')) THEN
    RAISE EXCEPTION 'A vendor product is still waiting for JTBazar collection.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_batch_orders bo JOIN public.driver_assignments da
      ON da.order_id=bo.order_id AND da.status IN ('assigned','picked_up')
    WHERE bo.batch_id=p_batch_id AND da.delivery_batch_id IS DISTINCT FROM p_batch_id) THEN
    RAISE EXCEPTION 'An order already has an active delivery with another driver. Finish it before assigning the next batch.' USING ERRCODE='23505';
  END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_batch_orders bo JOIN public.driver_assignments da
      ON da.order_id=bo.order_id AND da.delivery_batch_id=p_batch_id
    WHERE bo.batch_id=p_batch_id AND da.status IN ('assigned','picked_up','delivered')) THEN
    RAISE EXCEPTION 'This batch already has an active or completed driver assignment.' USING ERRCODE='23505';
  END IF;

  FOR v_order IN SELECT bo.order_id FROM public.delivery_batch_orders bo WHERE bo.batch_id=p_batch_id LOOP
    INSERT INTO public.driver_assignments(order_id,driver_user_id,assigned_by,delivery_batch_id,status,assigned_at,
      picked_up_at,delivered_at,failed_reason,failed_note,delivery_proof_path,delivery_otp_hash,
      delivery_otp_expires_at,delivery_otp_verified_at,delivery_otp_attempts,cod_collected_amount,cod_collected_at,
      cash_reconciled_amount,cash_reconciled_at,cash_reconciled_by,cash_reconciliation_note)
    VALUES(v_order.order_id,p_driver_user_id,auth.uid(),p_batch_id,'assigned',now(),NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL)
    ON CONFLICT(order_id,delivery_batch_id) WHERE delivery_batch_id IS NOT NULL
    DO UPDATE SET driver_user_id=EXCLUDED.driver_user_id,assigned_by=EXCLUDED.assigned_by,status='assigned',
      assigned_at=now(),picked_up_at=NULL,delivered_at=NULL,failed_reason=NULL,failed_note=NULL,delivery_proof_path=NULL,
      delivery_otp_hash=NULL,delivery_otp_expires_at=NULL,delivery_otp_verified_at=NULL,delivery_otp_attempts=0,
      cod_collected_amount=NULL,cod_collected_at=NULL,cash_reconciled_amount=NULL,cash_reconciled_at=NULL,
      cash_reconciled_by=NULL,cash_reconciliation_note=NULL
    WHERE public.driver_assignments.status IN ('failed','cancelled');
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    IF v_rows=0 THEN RAISE EXCEPTION 'A driver assignment already exists for one of these order batches.' USING ERRCODE='23505'; END IF;
    v_count:=v_count+1;
  END LOOP;
  RETURN v_count;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_create_combined_driver_batch(p_order_ids uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_batch uuid; v_customer uuid; v_phone text; v_fee numeric(12,2); v_count integer;
  v_has_food boolean:=false; v_food_date date; v_window_start time; v_window_end time; v_note text; v_prior_orders uuid[]:='{}'::uuid[];
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
  IF p_order_ids IS NULL OR cardinality(p_order_ids)<2 OR cardinality(p_order_ids)>20
    OR (SELECT count(DISTINCT x) FROM unnest(p_order_ids) x)<>cardinality(p_order_ids) THEN
    RAISE EXCEPTION 'Select 2–20 different orders to combine.' USING ERRCODE='22023';
  END IF;

  SELECT (array_agg(o.customer_id))[1],min(o.customer_phone),count(*)
    INTO v_customer,v_phone,v_count
  FROM public.orders o WHERE o.id=ANY(p_order_ids)
    AND o.order_status IN ('confirmed'::public.order_status,'processing'::public.order_status,
      'shipped'::public.order_status,'partially_delivered'::public.order_status);
  IF v_count<>cardinality(p_order_ids) OR v_customer IS NULL
    OR EXISTS(SELECT 1 FROM public.orders o WHERE o.id=ANY(p_order_ids) AND o.customer_id IS DISTINCT FROM v_customer) THEN
    RAISE EXCEPTION 'All selected orders must belong to the same customer and be active.' USING ERRCODE='22023';
  END IF;
  IF (SELECT count(DISTINCT o.shipping_address_snapshot) FROM public.orders o WHERE o.id=ANY(p_order_ids))<>1 THEN
    RAISE EXCEPTION 'All selected orders must have the same delivery address.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.driver_assignments da WHERE da.order_id=ANY(p_order_ids)
      AND da.status IN ('assigned','picked_up')) THEN
    RAISE EXCEPTION 'One selected order already has an active driver delivery.' USING ERRCODE='23505';
  END IF;
  -- A shared scheduled batch can only be regrouped if every order in it is part of this combined selection.
  IF EXISTS(
    SELECT 1 FROM public.delivery_batch_orders selected
    JOIN public.delivery_batches b ON b.id=selected.batch_id AND b.status='scheduled'
    JOIN public.delivery_batch_orders other_order ON other_order.batch_id=b.id
    WHERE selected.order_id=ANY(p_order_ids) AND NOT (other_order.order_id=ANY(p_order_ids))
  ) THEN
    RAISE EXCEPTION 'A selected order shares a scheduled batch with another order. Select all orders in that batch or assign it first.' USING ERRCODE='23505';
  END IF;
  -- Every order must contribute at least one ready item. Items already sitting in a scheduled confirmation batch are eligible too.
  IF (SELECT count(DISTINCT oi.order_id) FROM public.order_items oi
      WHERE oi.order_id=ANY(p_order_ids) AND oi.delivery_status='ready'
        AND oi.vendor_fulfillment_status<>'cancelled' AND oi.stock_unavailable_at IS NULL)
      <> cardinality(p_order_ids) THEN
    RAISE EXCEPTION 'Every selected order must have at least one ready, available product to combine.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(
    SELECT 1 FROM public.order_items oi
    JOIN public.delivery_batch_items bi ON bi.order_item_id=oi.id
    JOIN public.delivery_batches b ON b.id=bi.batch_id
    WHERE oi.order_id=ANY(p_order_ids) AND oi.delivery_status='ready'
      AND oi.vendor_fulfillment_status<>'cancelled' AND oi.stock_unavailable_at IS NULL
      AND b.status<>'scheduled'
  ) THEN
    RAISE EXCEPTION 'A ready product is still linked to a non-scheduled delivery batch. Resolve that batch before combining orders.' USING ERRCODE='23505';
  END IF;
  IF EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.order_id=ANY(p_order_ids)
      AND oi.delivery_status='ready' AND oi.seller_id IS NOT NULL
      AND oi.vendor_fulfillment_status<>'cancelled' AND oi.stock_unavailable_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.vendor_order_pickups vp
        WHERE vp.order_id=oi.order_id AND vp.seller_id=oi.seller_id AND vp.status='picked_up')) THEN
    RAISE EXCEPTION 'A vendor product is still waiting for JTBazar collection.' USING ERRCODE='22023';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
    LEFT JOIN public.categories cat ON cat.id=p.category_id
    WHERE oi.order_id=ANY(p_order_ids) AND oi.delivery_status='ready'
      AND (coalesce(cat.name,'') ILIKE '%food%' OR coalesce(cat.name,'') ILIKE '%grocery%' OR p.food_product_type IS NOT NULL)
  ) INTO v_has_food;
  IF v_has_food THEN
    IF EXISTS(SELECT 1 FROM public.orders o WHERE o.id=ANY(p_order_ids)
      AND (o.expected_delivery_date IS NULL OR o.delivery_window_start IS NULL OR o.delivery_window_end IS NULL)) THEN
      RAISE EXCEPTION 'Food orders need a confirmed delivery date and time window before combining.' USING ERRCODE='22023';
    END IF;
    IF (SELECT count(DISTINCT (o.expected_delivery_date,o.delivery_window_start,o.delivery_window_end))
        FROM public.orders o WHERE o.id=ANY(p_order_ids))<>1 THEN
      RAISE EXCEPTION 'Food orders can only be combined when their delivery date and time windows match.' USING ERRCODE='22023';
    END IF;
    SELECT min(expected_delivery_date),min(delivery_window_start),min(delivery_window_end),
      min(nullif(delivery_note,'')) INTO v_food_date,v_window_start,v_window_end,v_note
    FROM public.orders WHERE id=ANY(p_order_ids);
  END IF;

  -- The first batch fee was already charged on any order with a previous batch mapping; regrouping adds no new fee.
  SELECT coalesce(array_agg(DISTINCT bo.order_id),'{}'::uuid[])
    INTO v_prior_orders FROM public.delivery_batch_orders bo WHERE bo.order_id=ANY(p_order_ids);
  SELECT coalesce(sum(CASE WHEN o.id=ANY(v_prior_orders) THEN 0 ELSE o.delivery_fee END),0)
    INTO v_fee FROM public.orders o WHERE o.id=ANY(p_order_ids);

  INSERT INTO public.delivery_batches(customer_id,customer_phone,delivery_fee,status,created_by,
    expected_delivery_date,delivery_window_start,delivery_window_end,delivery_note)
  VALUES(v_customer,v_phone,v_fee,'scheduled',auth.uid(),
    CASE WHEN v_has_food THEN v_food_date ELSE NULL END,
    CASE WHEN v_has_food THEN v_window_start ELSE NULL END,
    CASE WHEN v_has_food THEN v_window_end ELSE NULL END,
    CASE WHEN v_has_food THEN v_note ELSE NULL END)
  RETURNING id INTO v_batch;

  -- Remove only scheduled, unassigned prior batch rows for the selected orders, preserving other order history.
  DELETE FROM public.delivery_batch_items bi
  USING public.delivery_batch_orders bo,public.delivery_batches old_batch
  WHERE bo.batch_id=old_batch.id AND bi.batch_id=old_batch.id
    AND bo.order_id=ANY(p_order_ids) AND old_batch.status='scheduled'
    AND EXISTS(SELECT 1 FROM public.order_items oi
      WHERE oi.id=bi.order_item_id AND oi.order_id=bo.order_id);
  DELETE FROM public.delivery_batch_orders bo
  USING public.delivery_batches old_batch
  WHERE bo.batch_id=old_batch.id AND bo.order_id=ANY(p_order_ids)
    AND old_batch.status='scheduled';
  UPDATE public.delivery_batches b SET status='cancelled',updated_at=now()
    WHERE b.status='scheduled'
      AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi WHERE bi.batch_id=b.id)
      AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_orders bo WHERE bo.batch_id=b.id);

  INSERT INTO public.delivery_batch_orders(batch_id,order_id,fee_allocated)
  SELECT v_batch,o.id,CASE WHEN o.id=ANY(v_prior_orders) THEN 0 ELSE o.delivery_fee END
  FROM public.orders o WHERE o.id=ANY(p_order_ids);

  INSERT INTO public.delivery_batch_items(batch_id,order_item_id)
  SELECT v_batch,oi.id FROM public.order_items oi
  WHERE oi.order_id=ANY(p_order_ids) AND oi.delivery_status='ready'
    AND oi.vendor_fulfillment_status<>'cancelled' AND oi.stock_unavailable_at IS NULL;

  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'INSERT','delivery_batches',v_batch,
    jsonb_build_object('order_ids',p_order_ids,'partial_ready_batch',true,'delivery_fee',v_fee,
      'moved_from_scheduled_batches',true,'food_timing_required',v_has_food));
  RETURN v_batch;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_assignable_driver_orders()
 RETURNS TABLE(id uuid, order_number text, customer_name text, customer_phone text, order_status order_status, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
 RETURN QUERY
 SELECT o.id,o.order_number::text,o.customer_name::text,o.customer_phone::text,o.order_status,o.created_at
 FROM public.orders o
 WHERE o.order_status IN ('confirmed'::public.order_status,'processing'::public.order_status,
   'shipped'::public.order_status,'partially_delivered'::public.order_status)
   AND EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.order_id=o.id
     AND oi.delivery_status='ready' AND oi.vendor_fulfillment_status<>'cancelled'
     AND oi.stock_unavailable_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_items bi WHERE bi.order_item_id=oi.id))
   AND NOT EXISTS(SELECT 1 FROM public.driver_assignments da WHERE da.order_id=o.id AND da.status IN ('assigned','picked_up'))
   AND NOT EXISTS(SELECT 1 FROM public.delivery_batch_orders bo JOIN public.delivery_batches b ON b.id=bo.batch_id
     WHERE bo.order_id=o.id AND b.status='scheduled')
 ORDER BY o.created_at DESC LIMIT 250;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_update_refund_status(p_refund_id uuid, p_status text, p_reference text DEFAULT NULL::text, p_admin_note text DEFAULT NULL::text)
 RETURNS admin_refund_records
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.admin_refund_records%ROWTYPE; v_order_total numeric; v_refunded numeric; v_original_paid numeric;
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
  IF p_status NOT IN ('completed','failed','cancelled') THEN RAISE EXCEPTION 'Unsupported refund status.' USING ERRCODE='22023'; END IF;
  SELECT * INTO r FROM public.admin_refund_records WHERE id=p_refund_id FOR UPDATE;
  IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Only pending refunds can be updated.' USING ERRCODE='23514'; END IF;
  IF p_status='completed' AND r.method IN ('bank_transfer','wallet','card_gateway') AND nullif(btrim(coalesce(p_reference,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Enter the transfer or gateway reference before completing this refund.' USING ERRCODE='22023';
  END IF;
  SELECT total INTO v_order_total FROM public.orders WHERE id=r.order_id FOR UPDATE;
  UPDATE public.admin_refund_records SET status=p_status,reference=coalesce(nullif(btrim(p_reference),''),reference),
    admin_note=coalesce(nullif(btrim(p_admin_note),''),admin_note),
    completed_by=CASE WHEN p_status='completed' THEN auth.uid() ELSE NULL END,
    completed_at=CASE WHEN p_status='completed' THEN now() ELSE NULL END,updated_at=now()
  WHERE id=p_refund_id RETURNING * INTO r;
  IF p_status='completed' THEN
    SELECT coalesce(sum(amount),0) INTO v_refunded FROM public.admin_refund_records
      WHERE order_id=r.order_id AND status='completed';
    SELECT coalesce(sum(pt.amount),0) INTO v_original_paid FROM public.payment_transactions pt
      WHERE pt.order_id=r.order_id AND pt.status='paid'::public.payment_status;
    IF v_original_paid<=0 THEN
      SELECT v_order_total+coalesce(sum(amount),0) INTO v_original_paid FROM public.admin_refund_records
        WHERE order_id=r.order_id AND status IN ('pending','completed');
    END IF;
    UPDATE public.orders SET payment_status=CASE WHEN v_refunded>=v_original_paid THEN 'refunded'::public.payment_status
      ELSE 'partially_refunded'::public.payment_status END,updated_at=now()
      WHERE id=r.order_id AND payment_status IN ('paid'::public.payment_status,'partially_refunded'::public.payment_status);
  END IF;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'UPDATE','admin_refund_records',p_refund_id,
    jsonb_build_object('amount',r.amount,'reference',r.reference,'method',r.method));
  RETURN r;
END $function$
;

CREATE OR REPLACE FUNCTION public.driver_update_delivery_status(p_assignment_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_status text;
BEGIN
 IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=auth.uid()),false)
   OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=auth.uid() AND d.status='approved') THEN
   RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
 END IF;
 IF p_action='delivered' THEN
   SELECT status INTO v_status FROM public.driver_assignments
   WHERE id=p_assignment_id AND driver_user_id=auth.uid();
   IF v_status='delivered' THEN RETURN; END IF;
   RAISE EXCEPTION 'Delivery completes automatically after both OTP verification and delivery proof are saved.' USING ERRCODE='0A000';
 END IF;
 IF p_action<>'picked_up' THEN RAISE EXCEPTION 'Invalid delivery action.' USING ERRCODE='22023'; END IF;
 SELECT status INTO v_status FROM public.driver_assignments
 WHERE id=p_assignment_id AND driver_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Assigned delivery not found.' USING ERRCODE='42501'; END IF;
 IF v_status<>'assigned' THEN RAISE EXCEPTION 'Only assigned deliveries can be picked up.' USING ERRCODE='22023'; END IF;
 UPDATE public.driver_assignments SET status='picked_up',picked_up_at=coalesce(picked_up_at,now())
 WHERE id=p_assignment_id;
 INSERT INTO public.driver_delivery_events(assignment_id,order_id,driver_user_id,event_type)
 SELECT id,order_id,auth.uid(),'picked_up' FROM public.driver_assignments WHERE id=p_assignment_id
 ON CONFLICT DO NOTHING;
 UPDATE public.delivery_batches SET status='in_transit',updated_at=now()
 WHERE id=(SELECT delivery_batch_id FROM public.driver_assignments WHERE id=p_assignment_id)
   AND status='scheduled';
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_mark_delivery_batch_delivered(p_batch_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (auth.jwt()->>'role') is distinct from 'service_role' and (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception using errcode='42501',message='JTBazar authenticator verification is required.'; end if;
  if not private.has_role('admin'::public.app_role) then raise exception using errcode='42501',message='Administrator access required.'; end if;
  if not exists(select 1 from public.delivery_batch_items where batch_id=p_batch_id) then raise exception using errcode='22023',message='This delivery batch has no products assigned yet.'; end if;
  update public.delivery_batches set status='delivered',updated_at=now() where id=p_batch_id and status<>'cancelled';
  if not found then raise exception using errcode='22023',message='Delivery batch not found or cancelled.'; end if;
  update public.order_items oi set delivery_status='delivered' from public.delivery_batch_items bi where bi.batch_id=p_batch_id and bi.order_item_id=oi.id;
  insert into public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  values(auth.uid(),'UPDATE','delivery_batches',p_batch_id,jsonb_build_object('status','delivered','note','Item delivery recorded; order-level COD collection remains a separate admin action.'));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_vendor_settlement_balances()
 RETURNS TABLE(seller_id uuid, shop_name text, eligible_items bigint, eligible_amount numeric, paid_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH eligible AS (
    SELECT
      oi.seller_id,
      count(*) AS item_count,
      round(sum(oi.vendor_base_price_snapshot * oi.quantity), 2) AS eligible_amount
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE oi.seller_id IS NOT NULL
      AND o.order_status = 'delivered'::public.order_status
      AND o.payment_status = 'paid'::public.payment_status
      AND oi.vendor_base_price_snapshot IS NOT NULL
      AND oi.commission_amount_snapshot IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.vendor_settlement_items AS si
        WHERE si.order_item_id = oi.id
      )
    GROUP BY oi.seller_id
  ), paid AS (
    SELECT
      batches.seller_id,
      round(sum(batches.amount), 2) AS amount
    FROM public.vendor_settlement_batches AS batches
    WHERE batches.status = 'paid'
    GROUP BY batches.seller_id
  )
  SELECT
    sp.id,
    sp.shop_name,
    coalesce(eligible.item_count, 0),
    coalesce(eligible.eligible_amount, 0),
    coalesce(paid.amount, 0)
  FROM public.seller_profiles AS sp
  LEFT JOIN eligible ON eligible.seller_id = sp.id
  LEFT JOIN paid ON paid.seller_id = sp.id
  WHERE coalesce(eligible.item_count, 0) > 0
     OR coalesce(paid.amount, 0) > 0
  ORDER BY coalesce(eligible.eligible_amount, 0) DESC, sp.shop_name;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_manual_order_item_fulfillment(p_item_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS TABLE(item_id uuid, vendor_approval_status text, delivery_readiness_status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_item public.manual_order_items%ROWTYPE; v_user_id uuid:=auth.uid();
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF v_user_id IS NULL OR NOT (SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  SELECT * INTO v_item FROM public.manual_order_items WHERE id=p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Manual order item not found.'; END IF;
  IF EXISTS (SELECT 1 FROM public.manual_order_driver_assignment_items ai JOIN public.manual_order_driver_assignments a ON a.id=ai.assignment_id
    WHERE ai.manual_order_item_id=p_item_id AND a.status IN ('assigned','picked_up','delivered')) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='This item already has an active or completed driver assignment.';
  END IF;
  IF p_action='vendor_approved' THEN
    IF v_item.seller_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This item does not require vendor approval.'; END IF;
    UPDATE public.manual_order_items SET vendor_approval_status='approved',vendor_approved_by=v_user_id,
      vendor_approved_at=now(),vendor_approval_note=nullif(btrim(coalesce(p_note,'')),'') WHERE id=p_item_id;
  ELSIF p_action='vendor_rejected' THEN
    IF v_item.seller_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This item does not require vendor approval.'; END IF;
    UPDATE public.manual_order_items SET vendor_approval_status='rejected',vendor_approved_by=v_user_id,
      vendor_approved_at=now(),vendor_approval_note=nullif(btrim(coalesce(p_note,'')),''),
      delivery_readiness_status='not_ready' WHERE id=p_item_id;
  ELSIF p_action='mark_ready' THEN
    IF v_item.seller_id IS NOT NULL AND v_item.vendor_approval_status<>'approved' THEN
      RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Vendor approval must be recorded before this item can be marked ready.';
    END IF;
    UPDATE public.manual_order_items SET delivery_readiness_status='ready' WHERE id=p_item_id;
  ELSE
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unsupported manual order item action.';
  END IF;
  RETURN QUERY SELECT moi.id,moi.vendor_approval_status,moi.delivery_readiness_status FROM public.manual_order_items moi WHERE moi.id=p_item_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_manual_order_driver_assignments(p_order_id uuid)
 RETURNS TABLE(assignment_id uuid, driver_user_id uuid, driver_name text, driver_phone text, assignment_status text, cod_due_amount numeric, cod_collected_amount numeric, assigned_at timestamp with time zone, picked_up_at timestamp with time zone, delivered_at timestamp with time zone, failed_reason text, failed_note text, item_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT (SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.';
  END IF;
  RETURN QUERY SELECT a.id,a.driver_user_id,d.full_name,d.phone,a.status,a.cod_due_amount,a.cod_collected_amount,
    a.assigned_at,a.picked_up_at,a.delivered_at,a.failed_reason,a.failed_note,
    (SELECT count(*) FROM public.manual_order_driver_assignment_items ai WHERE ai.assignment_id=a.id)
  FROM public.manual_order_driver_assignments a LEFT JOIN public.driver_applications d ON d.user_id=a.driver_user_id
  WHERE a.manual_order_id=p_order_id ORDER BY a.assigned_at DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION private.auto_complete_manual_order_driver_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status<>'picked_up' OR NEW.delivery_otp_verified_at IS NULL OR nullif(NEW.delivery_proof_path,'') IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.status='delivered' THEN RETURN NEW; END IF;

  UPDATE public.manual_order_driver_assignments
    SET status='delivered',delivered_at=coalesce(delivered_at,now()),updated_at=now()
    WHERE id=NEW.id AND status='picked_up';
  IF NOT FOUND THEN RETURN NEW; END IF;

  UPDATE public.manual_order_items moi
    SET delivery_readiness_status='delivered'
    FROM public.manual_order_driver_assignment_items ai
    WHERE ai.assignment_id=NEW.id AND ai.manual_order_item_id=moi.id
      AND moi.delivery_readiness_status<>'delivered';

  IF NOT EXISTS (
    SELECT 1 FROM public.manual_order_items moi
    WHERE moi.manual_order_id=NEW.manual_order_id
      AND moi.delivery_readiness_status<>'delivered'
  ) THEN
    UPDATE public.manual_orders
      SET order_status='delivered',updated_at=now()
      WHERE id=NEW.manual_order_id AND order_status IN ('processing','shipped');
  END IF;

  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type)
    VALUES(NEW.id,NEW.manual_order_id,NEW.driver_user_id,'delivered');
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_list_assigned_orders_v3()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, order_status text, customer_name text, customer_phone text, delivery_address jsonb, delivery_lat numeric, delivery_lng numeric, delivery_location_name text, assigned_at timestamp with time zone, assignment_status text, items jsonb, delivery_batch_id uuid, delivery_batch_number text, delivery_proof_path text, otp_verified boolean, cod_collected_amount numeric, payment_method text, order_total numeric, failed_reason text, order_type text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT coalesce((SELECT x.enabled FROM public.customer_driver_access x WHERE x.user_id=auth.uid()),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=auth.uid() AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;

  RETURN QUERY
  SELECT a.id,o.id,o.order_number::text,o.order_status::text,o.customer_name::text,o.customer_phone::text,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::jsonb ELSE o.shipping_address_snapshot END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::numeric ELSE o.delivery_lat END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::numeric ELSE o.delivery_lng END,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::text ELSE o.delivery_location_name END,
    a.assigned_at,a.status,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',i.product_name_snapshot,'quantity',i.quantity,
      'variant',i.variant_snapshot,'vendor_fulfillment_status',i.vendor_fulfillment_status,'delivery_status',i.delivery_status)
      ORDER BY i.created_at) FROM public.order_items i
      WHERE i.order_id=o.id AND (a.delivery_batch_id IS NULL OR EXISTS(
        SELECT 1 FROM public.delivery_batch_items bi WHERE bi.batch_id=a.delivery_batch_id AND bi.order_item_id=i.id))), '[]'::jsonb),
    a.delivery_batch_id,b.batch_number,a.delivery_proof_path,(a.delivery_otp_verified_at IS NOT NULL),
    a.cod_collected_amount,o.payment_method::text,
    CASE WHEN a.delivery_batch_id IS NULL THEN o.total
      ELSE coalesce((SELECT sum(i.line_total) FROM public.delivery_batch_items bi
        JOIN public.order_items i ON i.id=bi.order_item_id
        WHERE bi.batch_id=a.delivery_batch_id AND i.order_id=o.id),0)
        + coalesce((SELECT bo.fee_allocated FROM public.delivery_batch_orders bo
          WHERE bo.batch_id=a.delivery_batch_id AND bo.order_id=o.id),0)
    END,
    a.failed_reason,'online'::text
  FROM public.driver_assignments a
  JOIN public.orders o ON o.id=a.order_id
  LEFT JOIN public.delivery_batches b ON b.id=a.delivery_batch_id
  WHERE a.driver_user_id=auth.uid();

  RETURN QUERY
  SELECT a.id,mo.id,mo.manual_order_number,mo.order_status,mo.customer_name,mo.customer_phone,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::jsonb
      ELSE jsonb_build_object('address_line_1',mo.shipping_address) END,
    NULL::numeric,NULL::numeric,
    CASE WHEN a.status IN ('delivered','cancelled','failed') THEN NULL::text ELSE mo.shipping_address END,
    a.assigned_at,a.status,
    coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',moi.id,'name',moi.product_name_snapshot,'quantity',moi.quantity,
      'variant',moi.variant_snapshot,
      'vendor_fulfillment_status',CASE WHEN moi.seller_id IS NULL THEN 'accepted'
        WHEN moi.vendor_approval_status='approved' THEN 'accepted' ELSE 'pending' END,
      'delivery_status',moi.delivery_readiness_status,'status','active'
    ) ORDER BY moi.created_at)
    FROM public.manual_order_driver_assignment_items ai
    JOIN public.manual_order_items moi ON moi.id=ai.manual_order_item_id
    WHERE ai.assignment_id=a.id),'[]'::jsonb),
    NULL::uuid,NULL::text,a.delivery_proof_path,(a.delivery_otp_verified_at IS NOT NULL),
    a.cod_collected_amount,
    CASE WHEN mo.payment_method IN ('cod','cash') THEN 'cod' ELSE mo.payment_method END,
    a.cod_due_amount,a.failed_reason,'manual'::text
  FROM public.manual_order_driver_assignments a
  JOIN public.manual_orders mo ON mo.id=a.manual_order_id
  WHERE a.driver_user_id=auth.uid()
  ORDER BY CASE WHEN assignment_status IN ('delivered','cancelled','failed') THEN 1 ELSE 0 END,assigned_at DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_verify_manual_order_delivery_otp(p_assignment_id uuid, p_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order_id uuid; v_hash text; v_expiry timestamptz; v_status text; v_attempts integer; v_driver uuid:=auth.uid();
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=v_driver),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=v_driver AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;
  SELECT a.manual_order_id,a.delivery_otp_hash,a.delivery_otp_expires_at,a.status,a.delivery_otp_attempts
    INTO v_order_id,v_hash,v_expiry,v_status,v_attempts
    FROM public.manual_order_driver_assignments a
    WHERE a.id=p_assignment_id AND a.driver_user_id=v_driver FOR UPDATE;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned manual delivery not found' USING ERRCODE='42501'; END IF;
  IF v_status<>'picked_up' THEN RAISE EXCEPTION 'Parcel must be picked up before OTP verification' USING ERRCODE='22023'; END IF;
  IF v_attempts>=5 THEN RAISE EXCEPTION 'OTP attempts limit reached. Ask admin to generate a new code.' USING ERRCODE='22023'; END IF;
  IF p_code !~ '^[0-9]{6}$' OR v_hash IS NULL OR v_expiry IS NULL OR v_expiry<now()
    OR v_hash<>encode(extensions.digest(p_code,'sha256'),'hex') THEN
    UPDATE public.manual_order_driver_assignments
      SET delivery_otp_attempts=least(delivery_otp_attempts+1,5),updated_at=now()
      WHERE id=p_assignment_id;
    RETURN false;
  END IF;
  UPDATE public.manual_order_driver_assignments
    SET delivery_otp_verified_at=now(),updated_at=now()
    WHERE id=p_assignment_id;
  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type)
    VALUES(p_assignment_id,v_order_id,v_driver,'otp_verified');
  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_set_manual_order_delivery_proof_path(p_assignment_id uuid, p_storage_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order_id uuid; v_status text; v_uid text:=auth.uid()::text; v_driver uuid:=auth.uid();
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=v_driver),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=v_driver AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;
  IF p_storage_path IS NULL OR p_storage_path !~ ('^'||v_uid||'/delivery_proofs/[A-Za-z0-9_.-]+$') THEN
    RAISE EXCEPTION 'Delivery proof must be uploaded to your own private driver folder' USING ERRCODE='22023';
  END IF;
  SELECT a.manual_order_id,a.status INTO v_order_id,v_status
    FROM public.manual_order_driver_assignments a
    WHERE a.id=p_assignment_id AND a.driver_user_id=v_driver FOR UPDATE;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned manual delivery not found' USING ERRCODE='42501'; END IF;
  IF v_status<>'picked_up' THEN RAISE EXCEPTION 'Proof can only be added after parcel pickup' USING ERRCODE='22023'; END IF;
  UPDATE public.manual_order_driver_assignments
    SET delivery_proof_path=p_storage_path,updated_at=now()
    WHERE id=p_assignment_id;
  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type,details)
    VALUES(p_assignment_id,v_order_id,v_driver,'proof_uploaded',jsonb_build_object('storage_path',p_storage_path));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_mark_manual_order_delivery_failed(p_assignment_id uuid, p_reason text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order_id uuid; v_status text; v_driver uuid:=auth.uid();
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=v_driver),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=v_driver AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;
  IF p_reason NOT IN ('customer_unavailable','address_issue','customer_refused','delivery_failed') THEN
    RAISE EXCEPTION 'Select a valid delivery failure reason' USING ERRCODE='22023';
  END IF;
  IF p_note IS NOT NULL AND char_length(p_note)>1000 THEN RAISE EXCEPTION 'Failure note is too long' USING ERRCODE='22023'; END IF;
  SELECT a.manual_order_id,a.status INTO v_order_id,v_status
    FROM public.manual_order_driver_assignments a
    WHERE a.id=p_assignment_id AND a.driver_user_id=v_driver FOR UPDATE;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned manual delivery not found' USING ERRCODE='42501'; END IF;
  IF v_status NOT IN ('assigned','picked_up') THEN RAISE EXCEPTION 'This delivery cannot be marked failed' USING ERRCODE='22023'; END IF;
  UPDATE public.manual_order_driver_assignments
    SET status='failed',failed_reason=p_reason,failed_note=nullif(btrim(p_note),''),updated_at=now()
    WHERE id=p_assignment_id;
  UPDATE public.manual_order_items moi SET delivery_readiness_status='failed'
    FROM public.manual_order_driver_assignment_items ai
    WHERE ai.assignment_id=p_assignment_id AND ai.manual_order_item_id=moi.id;
  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type,details)
    VALUES(p_assignment_id,v_order_id,v_driver,'failed',jsonb_build_object('reason',p_reason,'note',nullif(btrim(p_note),'')));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_record_manual_order_cod_collection(p_assignment_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order_id uuid; v_status text; v_method text; v_due numeric; v_verified timestamptz;
  v_proof text; v_collected_at timestamptz; v_driver uuid:=auth.uid();
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=v_driver),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=v_driver AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;
  SELECT a.manual_order_id,a.status,mo.payment_method,a.cod_due_amount,a.delivery_otp_verified_at,
    a.delivery_proof_path,a.cod_collected_at
    INTO v_order_id,v_status,v_method,v_due,v_verified,v_proof,v_collected_at
    FROM public.manual_order_driver_assignments a JOIN public.manual_orders mo ON mo.id=a.manual_order_id
    WHERE a.id=p_assignment_id AND a.driver_user_id=v_driver FOR UPDATE OF a;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned manual delivery not found' USING ERRCODE='42501'; END IF;
  IF v_method NOT IN ('cod','cash') THEN RAISE EXCEPTION 'Cash collection is only available for COD orders' USING ERRCODE='22023'; END IF;
  IF v_status<>'delivered' OR v_verified IS NULL OR nullif(v_proof,'') IS NULL THEN
    RAISE EXCEPTION 'Verified delivery and photo proof are required before COD collection' USING ERRCODE='22023';
  END IF;
  IF v_collected_at IS NOT NULL THEN RAISE EXCEPTION 'COD has already been recorded for this delivery' USING ERRCODE='23505'; END IF;
  IF p_amount IS NULL OR p_amount<0 OR p_amount>v_due THEN
    RAISE EXCEPTION 'Collected amount must be between zero and this delivery COD total (%)',v_due USING ERRCODE='22023';
  END IF;
  UPDATE public.manual_order_driver_assignments
    SET cod_collected_amount=p_amount,cod_collected_at=now(),updated_at=now()
    WHERE id=p_assignment_id;
  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type,details)
    VALUES(p_assignment_id,v_order_id,v_driver,'cod_collected',jsonb_build_object('amount',p_amount));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_get_manual_order_delivery_proof_path(p_assignment_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_path text;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  SELECT delivery_proof_path INTO v_path FROM public.manual_order_driver_assignments WHERE id=p_assignment_id;
  RETURN v_path;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_push_customer_summary()
 RETURNS TABLE(id uuid, full_name text, phone text, avatar_url text, email text, order_count bigint, lifetime_value numeric, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null and (auth.jwt() ->> 'role') is distinct from 'service_role' then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;

  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;

  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and not private.has_role('admin'::public.app_role) then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  return query
  select p.id,
         p.full_name,
         p.phone,
         p.avatar_url,
         u.email::text,
         coalesce((select count(*) from public.orders o where o.customer_id = p.id), 0)::bigint,
         coalesce((select sum(o.total) from public.orders o
                   where o.customer_id = p.id
                     and o.order_status = 'delivered'::public.order_status
                     and o.payment_status = 'paid'::public.payment_status), 0)::numeric,
         p.created_at,
         p.updated_at
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.user_roles ur on ur.user_id = p.id
  where ur.role = 'customer'::public.app_role
  order by p.created_at desc
  limit 5000;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_all_manual_order_driver_assignments()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, customer_name text, driver_user_id uuid, driver_name text, driver_phone text, driver_company_name text, assignment_status text, assigned_at timestamp with time zone, picked_up_at timestamp with time zone, delivered_at timestamp with time zone, failed_reason text, failed_note text, delivery_batch_number text, delivery_proof_path text, cod_collected_amount numeric, cash_reconciled_amount numeric, order_type text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  RETURN QUERY SELECT a.id,mo.id,mo.manual_order_number,mo.customer_name,a.driver_user_id,
    coalesce(d.full_name,'Driver'),d.phone,d.company_name,a.status,a.assigned_at,a.picked_up_at,a.delivered_at,
    a.failed_reason,a.failed_note,NULL::text,a.delivery_proof_path,a.cod_collected_amount,a.cash_reconciled_amount,'manual'::text
  FROM public.manual_order_driver_assignments a JOIN public.manual_orders mo ON mo.id=a.manual_order_id
  LEFT JOIN public.driver_applications d ON d.user_id=a.driver_user_id
  ORDER BY a.assigned_at DESC LIMIT 500;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_manual_order_driver_assignments_v2(p_order_id uuid)
 RETURNS TABLE(assignment_id uuid, driver_user_id uuid, driver_name text, driver_phone text, assignment_status text, cod_due_amount numeric, cod_collected_amount numeric, cash_reconciled_amount numeric, cash_reconciled_at timestamp with time zone, cash_reconciliation_note text, delivery_proof_path text, assigned_at timestamp with time zone, picked_up_at timestamp with time zone, delivered_at timestamp with time zone, failed_reason text, failed_note text, item_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  RETURN QUERY SELECT a.id,a.driver_user_id,d.full_name,d.phone,a.status,a.cod_due_amount,a.cod_collected_amount,
    a.cash_reconciled_amount,a.cash_reconciled_at,a.cash_reconciliation_note,a.delivery_proof_path,
    a.assigned_at,a.picked_up_at,a.delivered_at,a.failed_reason,a.failed_note,
    (SELECT count(*) FROM public.manual_order_driver_assignment_items ai WHERE ai.assignment_id=a.id)
  FROM public.manual_order_driver_assignments a LEFT JOIN public.driver_applications d ON d.user_id=a.driver_user_id
  WHERE a.manual_order_id=p_order_id ORDER BY a.assigned_at DESC;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_manual_order_driver_cash_reconciliation()
 RETURNS TABLE(assignment_id uuid, order_id uuid, order_number text, customer_name text, driver_user_id uuid, driver_name text, payment_method text, order_total numeric, collected_amount numeric, reconciled_amount numeric, reconciled_at timestamp with time zone, reconciliation_note text, delivered_at timestamp with time zone, delivery_proof_path text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  RETURN QUERY SELECT a.id,mo.id,mo.manual_order_number,mo.customer_name,a.driver_user_id,
    coalesce(d.full_name,'Driver'),CASE WHEN mo.payment_method IN('cod','cash') THEN 'cod' ELSE mo.payment_method END,
    a.cod_due_amount,a.cod_collected_amount,a.cash_reconciled_amount,a.cash_reconciled_at,
    a.cash_reconciliation_note,a.delivered_at,a.delivery_proof_path
  FROM public.manual_order_driver_assignments a JOIN public.manual_orders mo ON mo.id=a.manual_order_id
  LEFT JOIN public.driver_applications d ON d.user_id=a.driver_user_id
  WHERE a.status='delivered' AND mo.payment_method IN('cod','cash') AND a.cod_collected_at IS NOT NULL
  ORDER BY (a.cash_reconciled_at IS NULL) DESC,a.delivered_at DESC LIMIT 500;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_reconcile_manual_order_driver_cash(p_assignment_id uuid, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_order_id uuid; v_collected numeric; v_status text; v_total numeric; v_paid numeric; v_reconciled timestamptz;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND (SELECT private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT(SELECT private.has_role('admin'::public.app_role)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Administrator access is required.'; END IF;
  SELECT a.manual_order_id,a.cod_collected_amount,a.status,mo.total,mo.paid_amount,a.cash_reconciled_at
    INTO v_order_id,v_collected,v_status,v_total,v_paid,v_reconciled
  FROM public.manual_order_driver_assignments a JOIN public.manual_orders mo ON mo.id=a.manual_order_id
  WHERE a.id=p_assignment_id FOR UPDATE OF a,mo;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Manual driver assignment not found' USING ERRCODE='P0002'; END IF;
  IF v_status<>'delivered' OR v_collected IS NULL THEN RAISE EXCEPTION 'Driver COD collection must be recorded before reconciliation' USING ERRCODE='22023'; END IF;
  IF v_reconciled IS NOT NULL THEN RAISE EXCEPTION 'This manual delivery cash is already reconciled' USING ERRCODE='23505'; END IF;
  IF p_amount IS NULL OR p_amount<0 OR p_amount>v_collected THEN RAISE EXCEPTION 'Reconciled cash must be between zero and the driver collected amount' USING ERRCODE='22023'; END IF;
  IF p_amount<>v_collected AND nullif(btrim(coalesce(p_note,'')),'') IS NULL THEN RAISE EXCEPTION 'Add a note when the cash amount does not match the driver collection' USING ERRCODE='22023'; END IF;
  IF p_note IS NOT NULL AND char_length(p_note)>1000 THEN RAISE EXCEPTION 'Reconciliation note is too long' USING ERRCODE='22023'; END IF;
  UPDATE public.manual_order_driver_assignments SET cash_reconciled_amount=p_amount,cash_reconciled_at=now(),
    cash_reconciled_by=auth.uid(),cash_reconciliation_note=nullif(btrim(p_note),''),updated_at=now() WHERE id=p_assignment_id;
  UPDATE public.manual_orders SET paid_amount=least(total,paid_amount+p_amount),
    payment_status=CASE WHEN least(total,paid_amount+p_amount)>=total THEN 'paid'
      WHEN least(total,paid_amount+p_amount)>0 THEN 'partially_paid' ELSE 'unpaid' END,
    updated_at=now() WHERE id=v_order_id;
  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type,details)
    SELECT id,manual_order_id,driver_user_id,'cash_reconciled',jsonb_build_object('amount',p_amount,'note',nullif(btrim(p_note),'')) 
    FROM public.manual_order_driver_assignments WHERE id=p_assignment_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_vendor_shop_open(p_seller_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_hours jsonb;
  v_enabled boolean;
  v_day text;
  v_slot jsonb;
  v_now time;
  v_start time;
  v_end time;
BEGIN
  SELECT shop_hours, shop_is_open INTO v_hours, v_enabled
  FROM public.seller_profiles
  WHERE id = p_seller_id AND status = 'approved';

  IF NOT FOUND OR NOT coalesce(v_enabled, false) THEN RETURN false; END IF;

  v_day := CASE extract(isodow FROM (now() AT TIME ZONE 'Asia/Karachi'))::integer
    WHEN 1 THEN 'monday' WHEN 2 THEN 'tuesday' WHEN 3 THEN 'wednesday'
    WHEN 4 THEN 'thursday' WHEN 5 THEN 'friday' WHEN 6 THEN 'saturday'
    ELSE 'sunday' END;
  v_slot := v_hours->v_day;
  IF coalesce((v_slot->>'open')::boolean, false) IS NOT TRUE THEN RETURN false; END IF;

  v_now := (now() AT TIME ZONE 'Asia/Karachi')::time;
  v_start := (v_slot->>'start')::time;
  v_end := (v_slot->>'end')::time;

  IF v_end > v_start THEN
    RETURN v_now >= v_start AND v_now < v_end;
  END IF;
  -- Supports overnight opening windows, e.g. 18:00–02:00.
  RETURN v_now >= v_start OR v_now < v_end;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_shop_schedule(p_seller_id uuid)
 RETURNS TABLE(shop_hours jsonb, is_open boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  SELECT s.shop_hours, public.is_vendor_shop_open(s.id)
  FROM public.seller_profiles s
  WHERE s.id = p_seller_id AND s.status = 'approved';
$function$
;

CREATE OR REPLACE FUNCTION public.admin_generate_manual_order_delivery_otp(p_assignment_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE v_code text; v_bytes bytea; v_num bigint; v_order_id uuid; v_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT (SELECT private.has_role('admin'::public.app_role)) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;
  IF (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND NOT coalesce((SELECT private.has_verified_totp_factor()), false) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  SELECT a.manual_order_id,a.status INTO v_order_id,v_status
  FROM public.manual_order_driver_assignments a WHERE a.id=p_assignment_id FOR UPDATE;
  IF v_order_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Manual driver assignment not found.'; END IF;
  IF v_status<>'picked_up' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='OTP can only be generated after the driver picks up the parcel.'; END IF;

  v_bytes:=extensions.gen_random_bytes(4);
  v_num:=(get_byte(v_bytes,0)::bigint*16777216+get_byte(v_bytes,1)::bigint*65536+
    get_byte(v_bytes,2)::bigint*256+get_byte(v_bytes,3)::bigint)%1000000;
  v_code:=lpad(v_num::text,6,'0');

  UPDATE public.manual_order_driver_assignments
  SET delivery_otp_hash=encode(extensions.digest(v_code,'sha256'),'hex'),
      delivery_otp_expires_at=now()+interval '30 minutes',
      delivery_otp_verified_at=NULL,delivery_otp_attempts=0,updated_at=now()
  WHERE id=p_assignment_id;

  INSERT INTO public.manual_order_delivery_otp_secrets(assignment_id,manual_order_id,otp_code,expires_at)
  VALUES(p_assignment_id,v_order_id,v_code,now()+interval '30 minutes')
  ON CONFLICT(assignment_id) DO UPDATE
    SET manual_order_id=EXCLUDED.manual_order_id,otp_code=EXCLUDED.otp_code,
        expires_at=EXCLUDED.expires_at,created_at=now();

  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type)
  SELECT p_assignment_id,v_order_id,a.driver_user_id,'otp_generated'
  FROM public.manual_order_driver_assignments a WHERE a.id=p_assignment_id;
  RETURN v_code;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.driver_update_manual_order_delivery_status(p_assignment_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_order_id uuid;
  v_status text;
  v_driver uuid:=auth.uid();
  v_code text;
  v_bytes bytea;
  v_num bigint;
BEGIN
  IF NOT coalesce((SELECT a.enabled FROM public.customer_driver_access a WHERE a.user_id=v_driver),false)
    OR NOT EXISTS(SELECT 1 FROM public.driver_applications d WHERE d.user_id=v_driver AND d.status='approved') THEN
    RAISE EXCEPTION 'Approved active driver access required' USING ERRCODE='42501';
  END IF;
  IF p_action<>'picked_up' THEN RAISE EXCEPTION 'Invalid manual delivery action.' USING ERRCODE='22023'; END IF;

  SELECT a.manual_order_id,a.status INTO v_order_id,v_status
  FROM public.manual_order_driver_assignments a
  WHERE a.id=p_assignment_id AND a.driver_user_id=v_driver FOR UPDATE;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'Assigned manual delivery not found' USING ERRCODE='42501'; END IF;
  IF v_status<>'assigned' THEN RAISE EXCEPTION 'Only assigned manual deliveries can be picked up.' USING ERRCODE='22023'; END IF;

  UPDATE public.manual_order_driver_assignments
  SET status='picked_up',picked_up_at=coalesce(picked_up_at,now()),updated_at=now()
  WHERE id=p_assignment_id;

  UPDATE public.manual_order_items moi SET delivery_readiness_status='picked_up'
  FROM public.manual_order_driver_assignment_items ai
  WHERE ai.assignment_id=p_assignment_id AND ai.manual_order_item_id=moi.id;

  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type)
  VALUES(p_assignment_id,v_order_id,v_driver,'picked_up');

  v_bytes:=extensions.gen_random_bytes(4);
  v_num:=(get_byte(v_bytes,0)::bigint*16777216+get_byte(v_bytes,1)::bigint*65536+
    get_byte(v_bytes,2)::bigint*256+get_byte(v_bytes,3)::bigint)%1000000;
  v_code:=lpad(v_num::text,6,'0');

  UPDATE public.manual_order_driver_assignments
  SET delivery_otp_hash=encode(extensions.digest(v_code,'sha256'),'hex'),
      delivery_otp_expires_at=now()+interval '30 minutes',
      delivery_otp_verified_at=NULL,delivery_otp_attempts=0,updated_at=now()
  WHERE id=p_assignment_id;

  INSERT INTO public.manual_order_delivery_otp_secrets(assignment_id,manual_order_id,otp_code,expires_at)
  VALUES(p_assignment_id,v_order_id,v_code,now()+interval '30 minutes')
  ON CONFLICT(assignment_id) DO UPDATE
    SET manual_order_id=EXCLUDED.manual_order_id,otp_code=EXCLUDED.otp_code,
        expires_at=EXCLUDED.expires_at,created_at=now();

  INSERT INTO public.manual_order_driver_events(assignment_id,manual_order_id,driver_user_id,event_type)
  VALUES(p_assignment_id,v_order_id,v_driver,'otp_generated');
END;
$function$
;

CREATE OR REPLACE FUNCTION private.queue_vendor_cnic_retention()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.seller_profiles%rowtype; due timestamptz; why text;
begin
 if tg_op='DELETE' then p:=old;due:=now()+interval '90 days';why:='account_closed';
 else
  p:=new;
  if new.status='rejected' then due:=coalesce(new.reviewed_at,now())+interval '90 days';why:='rejected_application';
  else
   update private.vendor_cnic_retention_queue set status='cancelled',updated_at=now() where seller_profile_id=new.id and status in('pending','processing');
   return new;
  end if;
 end if;
 insert into private.vendor_cnic_retention_queue(seller_profile_id,user_id,cnic_front_path,cnic_back_path,reason,scheduled_for,next_attempt_at,status,updated_at)
 values(p.id,p.user_id,p.cnic_front_path,p.cnic_back_path,why,due,now(),'pending',now())
 on conflict(seller_profile_id) where seller_profile_id is not null and status in('pending','processing')
 do update set user_id=excluded.user_id,cnic_front_path=excluded.cnic_front_path,cnic_back_path=excluded.cnic_back_path,
 reason=excluded.reason,scheduled_for=excluded.scheduled_for,next_attempt_at=now(),status='pending',attempts=0,last_error=null,updated_at=now();
 if tg_op='DELETE' then return old;end if;return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_set_vendor_product_publishing_permission(p_seller_id uuid, p_enabled boolean)
 RETURNS seller_profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  result_row public.seller_profiles;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;
  UPDATE public.seller_profiles
  SET allow_product_publishing_without_review = coalesce(p_enabled,false),
      updated_at = now()
  WHERE id = p_seller_id
  RETURNING * INTO result_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Seller profile was not found.';
  END IF;
  INSERT INTO public.admin_audit_logs(actor_id,action,entity,entity_id,details)
  VALUES ((SELECT auth.uid()),'UPDATE','seller_profiles',result_row.id,
    jsonb_build_object('allow_product_publishing_without_review',result_row.allow_product_publishing_without_review));
  RETURN result_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_vendor_cnic_retention_cron_token(p_token text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select coalesce(p_token,'')<>'' and exists(select 1 from vault.decrypted_secrets where name='vendor_cnic_retention_cron_token' and decrypted_secret=p_token) $function$
;

CREATE OR REPLACE FUNCTION public.complete_vendor_cnic_retention_item(p_queue_id uuid, p_success boolean, p_error text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q private.vendor_cnic_retention_queue%rowtype;
begin
 select * into q from private.vendor_cnic_retention_queue where id=p_queue_id and status='processing' for update;
 if not found then return false;end if;
 if p_success then
  if q.seller_profile_id is not null then
   update public.seller_profiles set cnic_number=null,cnic_front_path=null,cnic_back_path=null,updated_at=now()
   where id=q.seller_profile_id and cnic_front_path is not distinct from q.cnic_front_path and cnic_back_path is not distinct from q.cnic_back_path;
  end if;
  update private.vendor_cnic_retention_queue set status='completed',cnic_front_path=null,cnic_back_path=null,last_error=null,completed_at=now(),updated_at=now() where id=p_queue_id;
 else
  update private.vendor_cnic_retention_queue set status='pending',next_attempt_at=now()+interval '1 day',last_error=left(coalesce(p_error,'Storage deletion failed'),500),updated_at=now() where id=p_queue_id;
 end if;return true;
end $function$
;

CREATE OR REPLACE FUNCTION public.get_auth_method_for_email(p_email text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  normalized_email text := lower(btrim(coalesce(p_email, '')));
  has_google boolean := false;
  has_password boolean := false;
begin
  if normalized_email = '' or length(normalized_email) > 320 or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid email address is required.' using errcode = '22023';
  end if;

  select
    exists (
      select 1
      from auth.identities i
      join auth.users u on u.id = i.user_id
      where lower(u.email) = normalized_email
        and i.provider = 'google'
        and u.deleted_at is null
    ),
    exists (
      select 1
      from auth.users u
      where lower(u.email) = normalized_email
        and u.deleted_at is null
        and (
          coalesce(u.encrypted_password, '') <> ''
          or exists (
            select 1
            from auth.identities i
            where i.user_id = u.id and i.provider = 'email'
          )
        )
    )
  into has_google, has_password;

  if has_google and has_password then return 'mixed'; end if;
  if has_google then return 'google'; end if;
  if has_password then return 'password'; end if;
  return 'none';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_set_vendor_commission(p_seller_id uuid, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_seller public.seller_profiles;
  v_product public.products;
  v_old_multiplier numeric;
  v_rate numeric(6,2);
  v_commission_amount numeric(12,2);
  v_customer_price numeric(12,2);
  v_base_food_unit numeric(12,4);
  v_food_unit_price numeric(12,2);
  v_divisor numeric;
  v_products_updated integer := 0;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Administrator access is required.';
  END IF;
  IF p_seller_id IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='A vendor and commission state are required.';
  END IF;
  SELECT * INTO v_seller FROM public.seller_profiles WHERE id=p_seller_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Vendor was not found.'; END IF;
  IF v_seller.commission_enabled = p_enabled THEN
    RETURN jsonb_build_object('seller_id',v_seller.id,'commission_enabled',v_seller.commission_enabled,'products_updated',0,'changed',false);
  END IF;

  FOR v_product IN
    SELECT * FROM public.products WHERE seller_id=p_seller_id ORDER BY id FOR UPDATE
  LOOP
    v_old_multiplier := 1 + coalesce(v_product.commission_percent,0)/100;
    IF p_enabled THEN
      SELECT coalesce((s.category_rates->>v_product.category_id::text)::numeric,s.default_percent,0)
      INTO v_rate FROM public.commission_settings s WHERE s.singleton=true;
      v_rate := coalesce(v_rate,0);
    ELSE
      v_rate := 0;
    END IF;

    UPDATE public.product_variants pv
    SET price_override=round((pv.price_override/v_old_multiplier)*(1+v_rate/100),2),updated_at=now()
    WHERE pv.product_id=v_product.id AND pv.price_override IS NOT NULL;

    IF v_product.food_selling_unit IS NOT NULL AND v_product.food_unit_price IS NOT NULL THEN
      v_base_food_unit := v_product.food_unit_price/v_old_multiplier;
      v_food_unit_price := round(v_base_food_unit*(1+v_rate/100),2);
      v_divisor := CASE WHEN v_product.food_selling_unit IN ('kg','l') THEN 1000 ELSE 1 END;
      v_customer_price := round(v_food_unit_price*coalesce(v_product.food_quantity_increment,1)/v_divisor,2);
      v_commission_amount := round(v_base_food_unit*v_rate/100,2);
      UPDATE public.products SET price=v_customer_price,food_unit_price=v_food_unit_price,
        commission_percent=v_rate,commission_amount=v_commission_amount,updated_at=now()
      WHERE id=v_product.id;
    ELSE
      v_commission_amount := round(v_product.vendor_base_price*v_rate/100,2);
      v_customer_price := round(v_product.vendor_base_price+v_commission_amount,2);
      UPDATE public.products SET price=v_customer_price,commission_percent=v_rate,
        commission_amount=v_commission_amount,updated_at=now()
      WHERE id=v_product.id;
    END IF;
    v_products_updated := v_products_updated+1;
  END LOOP;

  UPDATE public.seller_profiles SET commission_enabled=p_enabled,updated_at=now()
  WHERE id=p_seller_id RETURNING * INTO v_seller;
  RETURN jsonb_build_object('seller_id',v_seller.id,'commission_enabled',v_seller.commission_enabled,
    'products_updated',v_products_updated,'changed',true);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_distance_delivery_fee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q jsonb;
begin
  if new.delivery_lat is not null and new.delivery_lng is not null then
    q := public.get_delivery_fee_quote(new.delivery_lat,new.delivery_lng);
    if (q->>'pricing_mode') = 'distance' then
      new.delivery_fee := (q->>'delivery_fee')::numeric;
    end if;
  end if;
  if exists(select 1 from public.store_settings where id='default' and free_delivery_enabled=true) then
    new.delivery_fee := 0;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_delivery_pricing_settings(p_origin_lat numeric, p_origin_lng numeric, p_origin_address text, p_slabs jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.delivery_pricing_settings%rowtype; item jsonb; prev numeric := 0; mx numeric; fee numeric;
begin
  if not private.has_role('admin'::public.app_role) then
    raise exception using errcode='42501', message='Administrator access is required.';
  end if;
  if (p_origin_lat is null) <> (p_origin_lng is null)
     or (p_origin_lat is not null and p_origin_lat not between -90 and 90)
     or (p_origin_lng is not null and p_origin_lng not between -180 and 180) then
    raise exception using errcode='22023', message='Select a valid delivery starting point on the map.';
  end if;
  if p_slabs is null or jsonb_typeof(p_slabs) <> 'array' or jsonb_array_length(p_slabs) < 1 or jsonb_array_length(p_slabs) > 30 then
    raise exception using errcode='22023', message='Add between 1 and 30 delivery distance slabs.';
  end if;
  for item in select value from jsonb_array_elements(p_slabs) loop
    if not (item ? 'max_km') or not (item ? 'fee') then
      raise exception using errcode='22023', message='Each delivery slab needs maximum KM and fee.';
    end if;
    mx := (item->>'max_km')::numeric; fee := (item->>'fee')::numeric;
    if mx <= prev or mx > 500 or fee < 0 or fee > 100000 then
      raise exception using errcode='22023', message='Distance limits must increase and fees must be valid.';
    end if;
    prev := mx;
  end loop;
  insert into public.delivery_pricing_settings(singleton,origin_lat,origin_lng,origin_address,slabs,updated_at)
  values(true,p_origin_lat,p_origin_lng,nullif(btrim(p_origin_address),''),p_slabs,now())
  on conflict(singleton) do update set origin_lat=excluded.origin_lat,origin_lng=excluded.origin_lng,
    origin_address=excluded.origin_address,slabs=excluded.slabs,updated_at=now()
  returning * into v;
  return jsonb_build_object('origin_lat',v.origin_lat,'origin_lng',v.origin_lng,
    'origin_address',v.origin_address,'slabs',v.slabs,'updated_at',v.updated_at);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_delivery_fee_quote(p_delivery_lat numeric, p_delivery_lng numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.delivery_pricing_settings%rowtype; item jsonb; km numeric; fee numeric; matched boolean := false;
begin
  if p_delivery_lat is null or p_delivery_lng is null or p_delivery_lat not between -90 and 90 or p_delivery_lng not between -180 and 180 then
    raise exception using errcode='22023', message='A valid delivery map pin is required.';
  end if;
  select * into v from public.delivery_pricing_settings where singleton=true;
  if not found or v.origin_lat is null then
    select delivery_fee into fee from public.store_settings where id='default';
    return jsonb_build_object('distance_km',null,'delivery_fee',coalesce(fee,250),'pricing_mode','standard');
  end if;
  km := 6371 * 2 * asin(sqrt(
    power(sin(radians((p_delivery_lat-v.origin_lat)/2)),2) +
    cos(radians(v.origin_lat))*cos(radians(p_delivery_lat))*
    power(sin(radians((p_delivery_lng-v.origin_lng)/2)),2)
  ));
  for item in select value from jsonb_array_elements(v.slabs) loop
    if km <= (item->>'max_km')::numeric then
      fee := (item->>'fee')::numeric; matched := true; exit;
    end if;
  end loop;
  if not matched then fee := (v.slabs->(jsonb_array_length(v.slabs)-1)->>'fee')::numeric; end if;
  return jsonb_build_object('distance_km',round(km,2),'delivery_fee',fee,'pricing_mode','distance');
end;
$function$
;

ALTER TABLE IF EXISTS public.manual_orders ALTER COLUMN manual_order_number SET DEFAULT public.generate_manual_order_number();

CREATE TRIGGER reject_locked_vendor_deletion_request_mutation BEFORE INSERT OR DELETE OR UPDATE ON product_deletion_requests FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION private.handle_new_auth_user();

CREATE TRIGGER protect_jtbazar_owner_auth_ban BEFORE UPDATE OF banned_until, deleted_at ON auth.users FOR EACH ROW EXECUTE FUNCTION private.protect_jtbazar_owner_auth_identity();

CREATE TRIGGER protect_jtbazar_owner_auth_delete BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION prevent_jtbazar_owner_delete();

CREATE TRIGGER block_google_link_to_password_account BEFORE INSERT ON auth.identities FOR EACH ROW EXECUTE FUNCTION block_google_link_to_password_account();

CREATE TRIGGER protect_jtbazar_owner_last_mfa_factor BEFORE DELETE OR UPDATE OF user_id, status ON auth.mfa_factors FOR EACH ROW EXECUTE FUNCTION private.protect_jtbazar_owner_auth_identity();

CREATE TRIGGER delivery_batch_items_require_vendor_pickup BEFORE INSERT ON delivery_batch_items FOR EACH ROW EXECUTE FUNCTION private.guard_vendor_pickup_before_delivery_batch();

CREATE TRIGGER prevent_unavailable_stock_batch_item BEFORE INSERT OR UPDATE OF order_item_id ON delivery_batch_items FOR EACH ROW EXECUTE FUNCTION private.prevent_unavailable_stock_batch_item();

CREATE TRIGGER support_ticket_message_touch_ticket AFTER INSERT ON support_ticket_messages FOR EACH ROW EXECUTE FUNCTION private.touch_support_ticket_from_message();

CREATE TRIGGER support_ticket_messages_block_resolved BEFORE INSERT ON support_ticket_messages FOR EACH ROW EXECUTE FUNCTION private.prevent_support_reply_when_resolved();

CREATE TRIGGER protect_objects_delete BEFORE DELETE ON storage.objects FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();

CREATE TRIGGER update_objects_updated_at BEFORE UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION storage.update_updated_at_column();

CREATE TRIGGER enforce_bucket_name_length_trigger BEFORE INSERT OR UPDATE OF name ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_name_length();

CREATE TRIGGER enforce_versioning_status_transition BEFORE UPDATE OF versioning_status ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_versioning_status_transition();

CREATE TRIGGER protect_active_lifecycle_states BEFORE DELETE ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_active_lifecycle_states();

CREATE TRIGGER protect_bucket_control_insert BEFORE INSERT ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns('service_role');

CREATE TRIGGER protect_bucket_control_update BEFORE UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns();

CREATE TRIGGER protect_bucket_control_update_role AFTER UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_lifecycle_service_role('service_role');

CREATE TRIGGER protect_buckets_delete BEFORE DELETE ON storage.buckets FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();

CREATE TRIGGER wake_lifecycle_on_policy_write AFTER INSERT OR UPDATE OF lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.wake_lifecycle_state();

CREATE TRIGGER wake_lifecycle_on_versioning_enable AFTER UPDATE OF versioning_status ON storage.buckets FOR EACH ROW WHEN (new.lifecycle_configuration IS NOT NULL) EXECUTE FUNCTION storage.wake_lifecycle_state();

CREATE TRIGGER customer_support_messages_block_resolved BEFORE INSERT ON customer_support_messages FOR EACH ROW EXECUTE FUNCTION private.prevent_customer_support_reply_when_resolved();

CREATE TRIGGER enforce_email_store_settings_support_email BEFORE INSERT OR UPDATE ON store_settings FOR EACH ROW EXECUTE FUNCTION enforce_valid_email_field('support_email');

CREATE TRIGGER enforce_mobile_store_settings_support_phone BEFORE INSERT OR UPDATE ON store_settings FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('support_phone', 'optional');

CREATE TRIGGER enforce_mobile_store_settings_support_whatsapp BEFORE INSERT OR UPDATE ON store_settings FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('support_whatsapp', 'optional');

CREATE TRIGGER store_settings_touch_updated_at BEFORE UPDATE ON store_settings FOR EACH ROW EXECUTE FUNCTION private.touch_store_settings_updated_at();

CREATE TRIGGER validate_store_settings_contact BEFORE INSERT OR UPDATE OF support_phone, support_whatsapp, support_email ON store_settings FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:support_phone', 'phone:support_whatsapp', 'email:support_email');

CREATE TRIGGER enforce_mobile_profiles_phone BEFORE INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('phone', 'optional');

CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER validate_profiles_contact BEFORE INSERT OR UPDATE OF phone ON profiles FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:phone');

CREATE TRIGGER customer_signup_admin_notification AFTER INSERT ON user_roles FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_customer_signup();

CREATE TRIGGER protect_jtbazar_owner_role BEFORE DELETE OR UPDATE OF user_id, role ON user_roles FOR EACH ROW EXECUTE FUNCTION private.protect_jtbazar_owner_identity();

CREATE TRIGGER categories_admin_audit AFTER INSERT OR DELETE OR UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER categories_guard_food_toggle BEFORE UPDATE OF is_food_category ON categories FOR EACH ROW EXECUTE FUNCTION guard_food_category_toggle();

CREATE TRIGGER categories_touch_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER reject_locked_vendor_product_images_mutation BEFORE INSERT OR DELETE OR UPDATE ON product_images FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER inventory_admin_audit AFTER INSERT OR DELETE OR UPDATE ON product_inventory FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER product_inventory_record_movement AFTER INSERT OR UPDATE OF quantity ON product_inventory FOR EACH ROW EXECUTE FUNCTION private.record_inventory_movement();

CREATE TRIGGER product_inventory_touch_updated_at BEFORE UPDATE ON product_inventory FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER reject_locked_vendor_inventory_mutation BEFORE INSERT OR DELETE OR UPDATE ON product_inventory FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER reject_locked_vendor_inventory_movements_mutation BEFORE INSERT OR DELETE OR UPDATE ON inventory_movements FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER product_variants_touch_updated_at BEFORE UPDATE ON product_variants FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER reject_locked_vendor_variants_mutation BEFORE INSERT OR DELETE OR UPDATE ON product_variants FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER variants_admin_audit AFTER INSERT OR DELETE OR UPDATE ON product_variants FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER payment_transactions_touch_updated_at BEFORE UPDATE ON payment_transactions FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER admin_order_notes_audit AFTER INSERT OR DELETE OR UPDATE ON admin_order_notes FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER notifications_assign_audience BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION private.assign_notification_audience();

CREATE TRIGGER notifications_dispatch_fcm_push AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION private.dispatch_notification_push();

CREATE TRIGGER products_admin_audit AFTER INSERT OR DELETE OR UPDATE ON products FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER products_enforce_food_category BEFORE INSERT OR UPDATE OF category_id, food_selling_unit, food_unit_price, food_quantity_increment, food_minimum_quantity, is_daily_item, daily_status ON products FOR EACH ROW EXECUTE FUNCTION enforce_food_product_category();

CREATE TRIGGER products_set_daily_food_date BEFORE INSERT OR UPDATE OF is_daily_item, daily_status, daily_available_quantity ON products FOR EACH ROW EXECUTE FUNCTION set_daily_food_availability_date();

CREATE TRIGGER products_touch_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER reject_locked_vendor_product_mutation BEFORE INSERT OR DELETE OR UPDATE ON products FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER vendor_product_admin_notification AFTER INSERT ON products FOR EACH ROW WHEN (new.seller_id IS NOT NULL AND new.moderation_status = 'pending_review'::text) EXECUTE FUNCTION private.notify_admins_of_marketplace_activity();

CREATE TRIGGER vendor_product_resubmission_admin_notification AFTER UPDATE OF moderation_status ON products FOR EACH ROW WHEN (new.seller_id IS NOT NULL AND new.moderation_status = 'pending_review'::text AND old.moderation_status IS DISTINCT FROM new.moderation_status) EXECUTE FUNCTION private.notify_admins_of_marketplace_activity();

CREATE TRIGGER enforce_marketplace_case_evidence BEFORE INSERT OR UPDATE OF order_id, buyer_id, case_type, reason, evidence_path ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION enforce_marketplace_case_evidence();

CREATE TRIGGER marketplace_case_admin_notification AFTER INSERT ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_marketplace_activity();

CREATE TRIGGER marketplace_cases_enforce_return_window BEFORE INSERT ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION enforce_marketplace_return_window();

CREATE TRIGGER marketplace_cases_require_evidence BEFORE INSERT OR UPDATE OF order_id, order_item_id, buyer_id, reason, evidence_path ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION private.validate_marketplace_case_evidence();

CREATE TRIGGER marketplace_cases_touch_updated_at BEFORE UPDATE ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION private.touch_marketplace_updated_at();

CREATE TRIGGER reject_locked_vendor_case_mutation BEFORE INSERT OR DELETE OR UPDATE ON marketplace_cases FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER order_items_apply_campaign_price BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION apply_best_product_campaign_price();

CREATE TRIGGER order_items_decrement_daily_food_quantity AFTER INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION decrement_daily_food_quantity_after_order();

CREATE TRIGGER order_items_enforce_food_delivery_radius BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION enforce_food_delivery_radius();

CREATE TRIGGER order_items_enforce_marketplace_hours BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION private.enforce_marketplace_hours_for_checkout();

CREATE TRIGGER order_items_enforce_vendor_daily_rules BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION enforce_vendor_daily_order_rules();

CREATE CONSTRAINT TRIGGER order_items_enforce_vendor_minimum_order_value AFTER INSERT ON order_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_vendor_minimum_order_value();

CREATE TRIGGER order_items_food_quantity_snapshot BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION enforce_food_product_order_quantity();

CREATE TRIGGER order_items_marketplace_visibility BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION private.enforce_marketplace_order_item();

CREATE TRIGGER order_items_recalculate_campaign_discount AFTER INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION recalculate_order_campaign_discount();

CREATE TRIGGER order_items_rollup_order_delivery AFTER UPDATE OF delivery_status, vendor_fulfillment_status ON order_items FOR EACH ROW WHEN (old.delivery_status IS DISTINCT FROM new.delivery_status OR old.vendor_fulfillment_status IS DISTINCT FROM new.vendor_fulfillment_status) EXECUTE FUNCTION private.rollup_order_delivery_status();

CREATE TRIGGER order_items_snapshot_commission BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION private.snapshot_order_item_commission();

CREATE TRIGGER order_items_sync_vendor_pickups AFTER INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION sync_vendor_order_pickups();

CREATE TRIGGER prevent_vendor_self_purchase BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION private.prevent_vendor_self_purchase();

CREATE TRIGGER product_review_admin_notification AFTER INSERT ON product_reviews FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_customer_review();

CREATE TRIGGER reject_locked_vendor_support_ticket_mutation BEFORE INSERT OR DELETE OR UPDATE ON support_tickets FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER support_ticket_admin_notification AFTER INSERT ON support_tickets FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_support_ticket();

CREATE TRIGGER seller_review_admin_notification AFTER INSERT ON seller_reviews FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_customer_review();

CREATE TRIGGER protect_jtbazar_owner_suspension BEFORE INSERT OR DELETE OR UPDATE ON account_suspensions FOR EACH ROW EXECUTE FUNCTION private.protect_jtbazar_owner_identity();

CREATE TRIGGER promotions_normalize_launch_promotion BEFORE INSERT OR UPDATE OF show_on_launch, campaign_type, display_position ON promotions FOR EACH ROW EXECUTE FUNCTION normalize_launch_promotion();

CREATE TRIGGER customer_support_identity_before_insert BEFORE INSERT ON customer_support_tickets FOR EACH ROW EXECUTE FUNCTION private.set_customer_support_identity();

CREATE TRIGGER customer_support_ticket_admin_notification AFTER INSERT ON customer_support_tickets FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_customer_support_ticket();

CREATE TRIGGER enforce_email_manual_orders_customer_email BEFORE INSERT OR UPDATE ON manual_orders FOR EACH ROW EXECUTE FUNCTION enforce_valid_email_field('customer_email');

CREATE TRIGGER enforce_mobile_manual_orders_customer_phone BEFORE INSERT OR UPDATE ON manual_orders FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('customer_phone', 'required');

CREATE TRIGGER manual_order_assignment_delete_guard BEFORE DELETE ON manual_orders FOR EACH ROW EXECUTE FUNCTION guard_manual_order_delete_after_assignment();

CREATE TRIGGER manual_orders_audit_after_change AFTER INSERT OR UPDATE ON manual_orders FOR EACH ROW EXECUTE FUNCTION audit_manual_order_change();

CREATE TRIGGER validate_manual_orders_contact BEFORE INSERT OR UPDATE OF customer_phone, customer_email ON manual_orders FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:customer_phone', 'email:customer_email');

CREATE TRIGGER manual_order_item_assignment_delete_guard BEFORE DELETE ON manual_order_items FOR EACH ROW EXECUTE FUNCTION guard_manual_order_item_delete_after_assignment();

CREATE TRIGGER manual_order_item_fulfillment_init BEFORE INSERT ON manual_order_items FOR EACH ROW EXECUTE FUNCTION initialize_manual_order_item_fulfillment();

CREATE TRIGGER customer_new_order_notification AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION private.notify_customer_new_order();

CREATE TRIGGER enforce_email_orders_customer_email BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION enforce_valid_email_field('customer_email');

CREATE TRIGGER enforce_mobile_orders_customer_phone BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('customer_phone', 'required');

CREATE TRIGGER new_order_admin_notification AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION private.notify_admins_of_marketplace_activity();

CREATE TRIGGER order_delivered_review_notify AFTER UPDATE OF order_status ON orders FOR EACH ROW EXECUTE FUNCTION private.notify_order_delivered_review();

CREATE TRIGGER orders_admin_audit AFTER UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION private.audit_admin_change();

CREATE TRIGGER orders_apply_distance_delivery_fee BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION apply_distance_delivery_fee();

CREATE TRIGGER orders_capture_delivered_at BEFORE INSERT OR UPDATE OF order_status ON orders FOR EACH ROW EXECUTE FUNCTION capture_order_delivery_timestamp();

CREATE TRIGGER orders_enforce_marketplace_hours BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION private.enforce_marketplace_hours_before_order();

CREATE TRIGGER orders_enforce_status_transition BEFORE UPDATE OF order_status ON orders FOR EACH ROW EXECUTE FUNCTION private.enforce_order_status_transition();

CREATE TRIGGER orders_notify_status_change AFTER UPDATE OF order_status ON orders FOR EACH ROW EXECUTE FUNCTION private.notify_order_status_change();

CREATE TRIGGER orders_touch_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER validate_orders_contact BEFORE INSERT OR UPDATE OF customer_phone, customer_email ON orders FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:customer_phone', 'email:customer_email');

CREATE TRIGGER reject_locked_vendor_pickup_mutation BEFORE INSERT OR DELETE OR UPDATE ON vendor_order_pickups FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER vendor_pickup_sync_order_item_status AFTER UPDATE OF status ON vendor_order_pickups FOR EACH ROW EXECUTE FUNCTION private.sync_vendor_pickup_status_to_order_items();

CREATE TRIGGER cart_items_touch_updated_at BEFORE UPDATE ON cart_items FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER product_campaign_customer_push AFTER INSERT OR UPDATE OF status ON product_campaigns FOR EACH ROW EXECUTE FUNCTION private.notify_customers_of_active_campaign();

CREATE TRIGGER customer_addresses_touch_updated_at BEFORE UPDATE ON customer_addresses FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TRIGGER enforce_mobile_customer_addresses_phone BEFORE INSERT OR UPDATE ON customer_addresses FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('phone', 'required');

CREATE TRIGGER validate_customer_addresses_contact BEFORE INSERT OR UPDATE OF phone ON customer_addresses FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:phone');

CREATE TRIGGER customer_driver_access_push_status AFTER INSERT OR UPDATE OF enabled ON customer_driver_access FOR EACH ROW EXECUTE FUNCTION private.notify_customer_driver_access_status();

CREATE TRIGGER driver_application_push_status AFTER UPDATE OF status ON driver_applications FOR EACH ROW EXECUTE FUNCTION private.notify_driver_application_status();

CREATE TRIGGER driver_assignment_auto_complete_delivery AFTER UPDATE OF delivery_proof_path, delivery_otp_verified_at ON driver_assignments FOR EACH ROW WHEN (new.status = 'picked_up'::text AND new.delivery_otp_verified_at IS NOT NULL AND new.delivery_proof_path IS NOT NULL) EXECUTE FUNCTION private.auto_complete_driver_assignment();

CREATE TRIGGER driver_assignments_push_events AFTER INSERT OR UPDATE OF driver_user_id, status ON driver_assignments FOR EACH ROW EXECUTE FUNCTION private.notify_driver_push_events();

CREATE TRIGGER trg_log_driver_assignment_history AFTER INSERT OR UPDATE ON driver_assignments FOR EACH ROW EXECUTE FUNCTION log_driver_assignment_history();

CREATE TRIGGER manual_order_driver_assignment_updates_log AFTER UPDATE ON manual_order_driver_assignments FOR EACH ROW EXECUTE FUNCTION log_manual_order_driver_assignment_update();

CREATE TRIGGER manual_order_driver_auto_complete AFTER UPDATE OF status, delivery_otp_verified_at, delivery_proof_path ON manual_order_driver_assignments FOR EACH ROW EXECUTE FUNCTION private.auto_complete_manual_order_driver_assignment();

CREATE TRIGGER enforce_email_seller_profiles_contact_email BEFORE INSERT OR UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION enforce_valid_email_field('contact_email');

CREATE TRIGGER enforce_mobile_seller_profiles_phone BEFORE INSERT OR UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION enforce_pakistani_mobile_field('phone', 'optional');

CREATE TRIGGER enforce_vendor_commission_admin_only BEFORE INSERT OR UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.enforce_vendor_commission_admin_only();

CREATE TRIGGER reject_locked_vendor_profile_mutation BEFORE DELETE OR UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.reject_locked_vendor_mutation();

CREATE TRIGGER seller_application_admin_notification AFTER INSERT ON seller_profiles FOR EACH ROW WHEN (new.status = 'pending'::seller_status) EXECUTE FUNCTION private.notify_admins_of_marketplace_activity();

CREATE TRIGGER seller_profiles_account_email_match BEFORE INSERT OR UPDATE OF user_id, contact_email ON seller_profiles FOR EACH ROW EXECUTE FUNCTION enforce_seller_account_email_match();

CREATE TRIGGER seller_profiles_cnic_retention_delete BEFORE DELETE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.queue_vendor_cnic_retention();

CREATE TRIGGER seller_profiles_cnic_retention_update AFTER UPDATE OF status, reviewed_at, cnic_front_path, cnic_back_path ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.queue_vendor_cnic_retention();

CREATE TRIGGER seller_profiles_prevent_self_approval BEFORE UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.prevent_vendor_self_approval();

CREATE TRIGGER seller_profiles_touch_updated_at BEFORE UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.touch_marketplace_updated_at();

CREATE TRIGGER seller_profiles_validate_application_fields BEFORE INSERT OR UPDATE ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.validate_seller_application_fields();

CREATE TRIGGER seller_profiles_validate_identity_location BEFORE INSERT OR UPDATE OF status, vendor_type, owner_full_name, cnic_number, shop_location_text, shop_lat, shop_lng ON seller_profiles FOR EACH ROW EXECUTE FUNCTION private.validate_seller_identity_location();

CREATE TRIGGER validate_seller_profiles_contact BEFORE INSERT OR UPDATE OF phone, contact_email ON seller_profiles FOR EACH ROW EXECUTE FUNCTION enforce_contact_format('phone:phone', 'email:contact_email');

ALTER TABLE public.product_deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_deletion_requests_admin_delete ON public.product_deletion_requests AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_deletion_requests_vendor_read ON public.product_deletion_requests AS PERMISSIVE FOR SELECT TO authenticated USING (((requested_by = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.product_deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.product_deletion_requests AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.delivery_batch_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage delivery batch orders" ON public.delivery_batch_orders AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.delivery_batch_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage delivery batch items" ON public.delivery_batch_items AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.jtbazar_food_delivery_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.jtbazar_food_delivery_settings AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.delivery_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage delivery batches" ON public.delivery_batches AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_ticket_messages_insert_participants ON public.support_ticket_messages AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((sender_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (support_tickets t
     JOIN seller_profiles s ON ((s.id = t.seller_id)))
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (lower(t.status) <> ALL (ARRAY['resolved'::text, 'closed'::text])) AND (((support_ticket_messages.sender_role = 'admin'::text) AND private.has_role('admin'::app_role)) OR ((support_ticket_messages.sender_role = 'seller'::text) AND (s.user_id = ( SELECT auth.uid() AS uid)))))))));

ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_ticket_messages_read_participants ON public.support_ticket_messages AS PERMISSIVE FOR SELECT TO authenticated USING ((current_user_is_admin() OR (EXISTS ( SELECT 1
   FROM (support_tickets t
     JOIN seller_profiles s ON ((s.id = t.seller_id)))
  WHERE ((t.id = support_ticket_messages.ticket_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY complaint_evidence_insert_own ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'complaint-evidence'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (lower(storage.extension(name)) = ANY (ARRAY['jpg'::text, 'jpeg'::text, 'png'::text, 'webp'::text, 'avif'::text]))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY complaint_evidence_owner_or_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'complaint-evidence'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_role('admin'::app_role) AS has_role))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY complaint_evidence_select_owner_or_admin ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'complaint-evidence'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR private.has_role('admin'::app_role))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_avatars_delete_own ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'customer-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_avatars_insert_own ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'customer-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_avatars_select_own ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'customer-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_avatars_update_own ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'customer-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) WITH CHECK (((bucket_id = 'customer-avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_proofs_driver_delete_own ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'delivery-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ((storage.foldername(name))[2] = 'delivery_proofs'::text) AND (EXISTS ( SELECT 1
   FROM (customer_driver_access a
     JOIN driver_applications d ON ((d.user_id = a.user_id)))
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.enabled = true) AND (d.status = 'approved'::text))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_proofs_driver_insert_own ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'delivery-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ((storage.foldername(name))[2] = 'delivery_proofs'::text) AND (lower(storage.extension(name)) = ANY (ARRAY['jpg'::text, 'jpeg'::text, 'png'::text, 'webp'::text])) AND (EXISTS ( SELECT 1
   FROM (customer_driver_access a
     JOIN driver_applications d ON ((d.user_id = a.user_id)))
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.enabled = true) AND (d.status = 'approved'::text))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_proofs_driver_update_own ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'delivery-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ((storage.foldername(name))[2] = 'delivery_proofs'::text) AND (EXISTS ( SELECT 1
   FROM (customer_driver_access a
     JOIN driver_applications d ON ((d.user_id = a.user_id)))
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.enabled = true) AND (d.status = 'approved'::text)))))) WITH CHECK (((bucket_id = 'delivery-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ((storage.foldername(name))[2] = 'delivery_proofs'::text) AND (lower(storage.extension(name)) = ANY (ARRAY['jpg'::text, 'jpeg'::text, 'png'::text, 'webp'::text])) AND (EXISTS ( SELECT 1
   FROM (customer_driver_access a
     JOIN driver_applications d ON ((d.user_id = a.user_id)))
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.enabled = true) AND (d.status = 'approved'::text))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_proofs_owner_admin_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'delivery-proofs'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_role('admin'::app_role) AS has_role))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_documents_owner_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'driver-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_documents_owner_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'driver-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM customer_driver_access a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.enabled = true))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_documents_owner_or_admin_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'driver-documents'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_role('admin'::app_role) AS has_role))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_admin_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-drafts'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_admin_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_admin_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role))) WITH CHECK (((bucket_id = 'product-drafts'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_vendor_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ( SELECT private.has_role('vendor'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_vendor_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-drafts'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ( SELECT private.has_role('vendor'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_vendor_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ( SELECT private.has_role('vendor'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_drafts_storage_vendor_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'product-drafts'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ( SELECT private.has_role('vendor'::app_role) AS has_role))) WITH CHECK (((bucket_id = 'product-drafts'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ( SELECT private.has_role('vendor'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-images'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_admin_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-images'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_admin_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'product-images'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_admin_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'product-images'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role))) WITH CHECK (((bucket_id = 'product-images'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_vendor_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM (products p
     JOIN seller_profiles s ON ((s.id = p.seller_id)))
  WHERE (((p.id)::text = (storage.foldername(objects.name))[2]) AND (s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_storage_vendor_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM (products p
     JOIN seller_profiles s ON ((s.id = p.seller_id)))
  WHERE (((p.id)::text = (storage.foldername(objects.name))[2]) AND (s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_storage_admin_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-videos'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_storage_admin_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-videos'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_storage_admin_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'product-videos'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role))) WITH CHECK (((bucket_id = 'product-videos'::text) AND ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_storage_public_read ON storage.objects AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((bucket_id = 'product-videos'::text));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY shop_images_public_read ON storage.objects AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((bucket_id = 'shop-images'::text));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY shop_images_vendor_delete_own ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'shop-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY shop_images_vendor_insert_own ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'shop-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = ANY (ARRAY['pending'::seller_status, 'approved'::seller_status, 'rejected'::seller_status])))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY shop_images_vendor_update_own ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'shop-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) WITH CHECK (((bucket_id = 'shop-images'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_documents_owner_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'vendor-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (NOT (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_documents_owner_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'vendor-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (NOT (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))))));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_documents_owner_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'vendor-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_documents_owner_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'vendor-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (NOT (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status))))))) WITH CHECK (((bucket_id = 'vendor-documents'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (NOT (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))))));

ALTER TABLE public.customer_support_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_support_messages_insert_participants ON public.customer_support_messages AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((sender_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM customer_support_tickets t
  WHERE ((t.id = customer_support_messages.ticket_id) AND (lower(t.status) <> ALL (ARRAY['resolved'::text, 'closed'::text])) AND (((customer_support_messages.sender_role = 'admin'::text) AND private.has_role('admin'::app_role)) OR ((customer_support_messages.sender_role = 'customer'::text) AND (t.user_id = ( SELECT auth.uid() AS uid)))))))));

ALTER TABLE public.customer_support_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_support_messages_read_participants ON public.customer_support_messages AS PERMISSIVE FOR SELECT TO authenticated USING ((private.has_role('admin'::app_role) OR (EXISTS ( SELECT 1
   FROM customer_support_tickets t
  WHERE ((t.id = customer_support_messages.ticket_id) AND (t.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.store_settings AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_settings_public_read ON public.store_settings AS PERMISSIVE FOR SELECT TO anon, authenticated USING (true);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_insert_own ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_select_own ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING ((id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_update_own ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((id = ( SELECT auth.uid() AS uid))) WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.user_roles AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_roles_deny_client_access ON public.user_roles AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_admin_delete ON public.categories AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_admin_insert ON public.categories AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_admin_update ON public.categories AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_anon_read ON public.categories AS PERMISSIVE FOR SELECT TO anon USING (is_active);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_authenticated_read ON public.categories AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.categories AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_admin_delete ON public.product_images AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_admin_insert ON public.product_images AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_admin_update ON public.product_images AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_anon_read ON public.product_images AS PERMISSIVE FOR SELECT TO anon USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_images.product_id) AND (p.publication_status = 'published'::publication_status) AND (p.moderation_status = 'approved'::text) AND (p.stock_verification_status <> 'paused'::text)))));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_authenticated_read ON public.product_images AS PERMISSIVE FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_images.product_id) AND (p.publication_status = 'published'::publication_status) AND (p.moderation_status = 'approved'::text) AND (p.stock_verification_status <> 'paused'::text)))) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_vendor_delete ON public.product_images AS PERMISSIVE FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM (products p
     JOIN seller_profiles s ON ((s.id = p.seller_id)))
  WHERE ((p.id = product_images.product_id) AND (s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_vendor_insert ON public.product_images AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM (products p
     JOIN seller_profiles s ON ((s.id = p.seller_id)))
  WHERE ((p.id = product_images.product_id) AND (s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_vendor_read_own ON public.product_images AS PERMISSIVE FOR SELECT TO authenticated USING ((product_id IN ( SELECT products.id
   FROM products
  WHERE (products.seller_id IN ( SELECT seller_profiles.id
           FROM seller_profiles
          WHERE ((seller_profiles.user_id = ( SELECT auth.uid() AS uid)) AND (seller_profiles.status = 'approved'::seller_status)))))));

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.product_images AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_inventory_admin_delete ON public.product_inventory AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_inventory_admin_insert ON public.product_inventory AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_inventory_admin_read ON public.product_inventory AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_inventory_admin_update ON public.product_inventory AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_inventory_vendor_read_own ON public.product_inventory AS PERMISSIVE FOR SELECT TO authenticated USING ((product_id IN ( SELECT products.id
   FROM products
  WHERE (products.seller_id IN ( SELECT seller_profiles.id
           FROM seller_profiles
          WHERE ((seller_profiles.user_id = ( SELECT auth.uid() AS uid)) AND (seller_profiles.status = 'approved'::seller_status)))))));

ALTER TABLE public.product_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.product_inventory AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY inventory_movements_admin_read ON public.inventory_movements AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY inventory_movements_vendor_read_own ON public.inventory_movements AS PERMISSIVE FOR SELECT TO authenticated USING ((product_id IN ( SELECT products.id
   FROM products
  WHERE (products.seller_id IN ( SELECT seller_profiles.id
           FROM seller_profiles
          WHERE ((seller_profiles.user_id = ( SELECT auth.uid() AS uid)) AND (seller_profiles.status = 'approved'::seller_status)))))));

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.inventory_movements AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_admin_delete ON public.product_variants AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_admin_insert ON public.product_variants AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_admin_update ON public.product_variants AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_anon_read ON public.product_variants AS PERMISSIVE FOR SELECT TO anon USING ((is_active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND (p.publication_status = 'published'::publication_status) AND (p.moderation_status = 'approved'::text) AND (p.stock_verification_status <> 'paused'::text))))));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_authenticated_read ON public.product_variants AS PERMISSIVE FOR SELECT TO authenticated USING (((is_active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND (p.publication_status = 'published'::publication_status) AND (p.moderation_status = 'approved'::text) AND (p.stock_verification_status <> 'paused'::text))))) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_vendor_read_own ON public.product_variants AS PERMISSIVE FOR SELECT TO authenticated USING ((product_id IN ( SELECT products.id
   FROM products
  WHERE (products.seller_id IN ( SELECT seller_profiles.id
           FROM seller_profiles
          WHERE ((seller_profiles.user_id = ( SELECT auth.uid() AS uid)) AND (seller_profiles.status = 'approved'::seller_status)))))));

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.product_variants AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.wishlist_items AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY wishlist_items_delete_own ON public.wishlist_items AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY wishlist_items_insert_own_published ON public.wishlist_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = wishlist_items.product_id) AND (p.publication_status = 'published'::publication_status)))) AND ((variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM product_variants v
  WHERE ((v.id = wishlist_items.variant_id) AND (v.product_id = wishlist_items.product_id) AND v.is_active))))));

ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY wishlist_items_select_own ON public.wishlist_items AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_audit_logs_admin_read ON public.admin_audit_logs AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.admin_audit_logs AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_transactions_admin_read ON public.payment_transactions AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.payment_transactions AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.admin_order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_order_notes_admin_delete ON public.admin_order_notes AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.admin_order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_order_notes_admin_insert ON public.admin_order_notes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT private.has_role('admin'::app_role) AS has_role) AND (created_by = ( SELECT auth.uid() AS uid))));

ALTER TABLE public.admin_order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_order_notes_admin_read ON public.admin_order_notes AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.admin_order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_order_notes_admin_update ON public.admin_order_notes AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.admin_order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.admin_order_notes AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_admin_delete ON public.notifications AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_admin_insert ON public.notifications AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_owner_mark_read ON public.notifications AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_owner_read ON public.notifications AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_admin_delete ON public.products AS PERMISSIVE FOR DELETE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_admin_insert ON public.products AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_admin_update ON public.products AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_anon_read ON public.products AS PERMISSIVE FOR SELECT TO anon USING (((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (stock_verification_status <> 'paused'::text) AND (NOT vendor_hidden)));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_authenticated_read ON public.products AS PERMISSIVE FOR SELECT TO authenticated USING ((((publication_status = 'published'::publication_status) AND (moderation_status = 'approved'::text) AND (stock_verification_status <> 'paused'::text) AND (NOT vendor_hidden)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_vendor_read_own ON public.products AS PERMISSIVE FOR SELECT TO authenticated USING ((seller_id IN ( SELECT seller_profiles.id
   FROM seller_profiles
  WHERE ((seller_profiles.user_id = ( SELECT auth.uid() AS uid)) AND (seller_profiles.status = 'approved'::seller_status)))));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.products AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.marketplace_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY marketplace_cases_admin_manage ON public.marketplace_cases AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.marketplace_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY marketplace_cases_buyer_insert ON public.marketplace_cases AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((buyer_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = marketplace_cases.order_id) AND (o.customer_id = ( SELECT auth.uid() AS uid))))) AND ((order_item_id IS NULL) OR (EXISTS ( SELECT 1
   FROM order_items oi
  WHERE ((oi.id = marketplace_cases.order_item_id) AND (oi.order_id = marketplace_cases.order_id))))) AND ((seller_id IS NULL) OR (seller_id = ( SELECT oi.seller_id
   FROM order_items oi
  WHERE (oi.id = marketplace_cases.order_item_id))))));

ALTER TABLE public.marketplace_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY marketplace_cases_buyer_read ON public.marketplace_cases AS PERMISSIVE FOR SELECT TO authenticated USING (((buyer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role) OR (seller_id IN ( SELECT seller_profiles.id
   FROM seller_profiles
  WHERE (seller_profiles.user_id = ( SELECT auth.uid() AS uid))))));

ALTER TABLE public.marketplace_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY marketplace_cases_seller_update ON public.marketplace_cases AS PERMISSIVE FOR UPDATE TO authenticated USING (((seller_id IN ( SELECT seller_profiles.id
   FROM seller_profiles
  WHERE (seller_profiles.user_id = ( SELECT auth.uid() AS uid)))) AND (status = ANY (ARRAY['open'::text, 'seller_responded'::text])))) WITH CHECK (((seller_id IN ( SELECT seller_profiles.id
   FROM seller_profiles
  WHERE (seller_profiles.user_id = ( SELECT auth.uid() AS uid)))) AND (status = ANY (ARRAY['seller_responded'::text, 'under_review'::text]))));

ALTER TABLE public.marketplace_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.marketplace_cases AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_complaints_admin_all ON public.buyer_complaints AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_complaints_buyer_insert ON public.buyer_complaints AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((buyer_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_complaints_buyer_read ON public.buyer_complaints AS PERMISSIVE FOR SELECT TO authenticated USING ((buyer_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_complaints_seller_read ON public.buyer_complaints AS PERMISSIVE FOR SELECT TO authenticated USING (((seller_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = buyer_complaints.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_complaints_seller_update ON public.buyer_complaints AS PERMISSIVE FOR UPDATE TO authenticated USING (((seller_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = buyer_complaints.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid))))))) WITH CHECK (((seller_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = buyer_complaints.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.buyer_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.buyer_complaints AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY order_items_admin_record_collection ON public.order_items AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY order_items_customer_or_admin_read ON public.order_items AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND ((o.customer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role))))));

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.order_items AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.homepage_heroes ENABLE ROW LEVEL SECURITY;
CREATE POLICY homepage_heroes_admin_all ON public.homepage_heroes AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.homepage_heroes ENABLE ROW LEVEL SECURITY;
CREATE POLICY homepage_heroes_public_read ON public.homepage_heroes AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((status = 'published'::text) AND ((start_date IS NULL) OR (start_date <= now())) AND ((end_date IS NULL) OR (end_date >= now()))));

ALTER TABLE public.homepage_heroes ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.homepage_heroes AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_reviews_buyer_insert ON public.product_reviews AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((buyer_id = ( SELECT ( SELECT auth.uid() AS uid) AS uid)) AND (EXISTS ( SELECT 1
   FROM (orders o
     JOIN order_items oi ON ((oi.order_id = o.id)))
  WHERE ((o.id = product_reviews.order_id) AND (o.order_status = 'delivered'::order_status) AND ((o.customer_id = ( SELECT ( SELECT auth.uid() AS uid) AS uid)) OR (o.customer_email = ( SELECT (( SELECT auth.jwt() AS jwt) ->> 'email'::text)))) AND (oi.product_id = product_reviews.product_id))))));

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_reviews_public_read ON public.product_reviews AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((status = 'approved'::text));

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.product_reviews AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins update support tickets" ON public.support_tickets AS PERMISSIVE FOR UPDATE TO authenticated USING (current_user_is_admin()) WITH CHECK (current_user_is_admin());

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Sellers and admins read support tickets" ON public.support_tickets AS PERMISSIVE FOR SELECT TO authenticated USING ((current_user_is_admin() OR (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = support_tickets.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Sellers create their own support tickets" ON public.support_tickets AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = support_tickets.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.support_tickets AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.newsletter_subscribers AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.seller_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.seller_reviews AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.seller_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_reviews_buyer_insert ON public.seller_reviews AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((buyer_id = ( SELECT ( SELECT auth.uid() AS uid) AS uid)) AND (EXISTS ( SELECT 1
   FROM (orders o
     JOIN order_items oi ON ((oi.order_id = o.id)))
  WHERE ((o.id = seller_reviews.order_id) AND (o.order_status = 'delivered'::order_status) AND ((o.customer_id = ( SELECT ( SELECT auth.uid() AS uid) AS uid)) OR (o.customer_email = ( SELECT (( SELECT auth.jwt() AS jwt) ->> 'email'::text)))) AND (oi.seller_id = seller_reviews.seller_id))))));

ALTER TABLE public.seller_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_reviews_public_read ON public.seller_reviews AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((status = 'approved'::text));

ALTER TABLE public.account_suspensions ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.account_suspensions AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotions_admin_all ON public.promotions AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotions_public_read ON public.promotions AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((status = 'approved'::text) AND ((start_date IS NULL) OR (start_date <= now())) AND ((end_date IS NULL) OR (end_date >= now()))));

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotions_vendor_insert_own ON public.promotions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((is_platform_wide = false) AND (seller_id IS NOT NULL) AND (status = 'pending_review'::text) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = promotions.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status))))));

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotions_vendor_read_own ON public.promotions AS PERMISSIVE FOR SELECT TO authenticated USING (((seller_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM seller_profiles s
  WHERE ((s.id = promotions.seller_id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.promotions AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.customer_support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_support_tickets_admin_update ON public.customer_support_tickets AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.customer_support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_support_tickets_owner_insert ON public.customer_support_tickets AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.customer_support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_support_tickets_owner_or_admin_read ON public.customer_support_tickets AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.customer_support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.customer_support_tickets AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.manual_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_orders_admin_read ON public.manual_orders AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_orders_admin_status_update ON public.manual_orders AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT private.has_role('admin'::app_role) AS has_role) AND (( SELECT (auth.jwt() ->> 'aal'::text)) = 'aal2'::text))) WITH CHECK ((( SELECT private.has_role('admin'::app_role) AS has_role) AND (( SELECT (auth.jwt() ->> 'aal'::text)) = 'aal2'::text)));

ALTER TABLE public.manual_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.manual_orders AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.email_notification_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.email_notification_events AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.manual_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_items_admin_read ON public.manual_order_items AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.manual_order_items AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_admin_update ON public.orders AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_customer_or_admin_read ON public.orders AS PERMISSIVE FOR SELECT TO authenticated USING (((customer_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.orders AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.vendor_order_pickups ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.vendor_order_pickups AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.vendor_order_pickups ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_pickups_admin_read ON public.vendor_order_pickups AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.vendor_order_pickups ENABLE ROW LEVEL SECURITY;
CREATE POLICY vendor_pickups_vendor_read_own ON public.vendor_order_pickups AS PERMISSIVE FOR SELECT TO authenticated USING ((seller_id IN ( SELECT s.id
   FROM seller_profiles s
  WHERE ((s.user_id = ( SELECT auth.uid() AS uid)) AND (s.status = 'approved'::seller_status)))));

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY cart_items_delete_own ON public.cart_items AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY cart_items_insert_own_published ON public.cart_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = cart_items.product_id) AND (p.publication_status = 'published'::publication_status)))) AND ((variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM product_variants v
  WHERE ((v.id = cart_items.variant_id) AND (v.product_id = cart_items.product_id) AND v.is_active))))));

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY cart_items_select_own ON public.cart_items AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY cart_items_update_own ON public.cart_items AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND ((quantity >= 1) AND (quantity <= 99)) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = cart_items.product_id) AND (p.publication_status = 'published'::publication_status)))) AND ((variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM product_variants v
  WHERE ((v.id = cart_items.variant_id) AND (v.product_id = cart_items.product_id) AND v.is_active))))));

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.cart_items AS RESTRICTIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.product_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_campaigns_admin_manage ON public.product_campaigns AS PERMISSIVE FOR ALL TO authenticated USING (private.has_role('admin'::app_role)) WITH CHECK (private.has_role('admin'::app_role));

ALTER TABLE public.product_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_campaigns_public_active_read ON public.product_campaigns AS PERMISSIVE FOR SELECT TO anon, authenticated USING (((status = 'active'::text) AND ((starts_at IS NULL) OR (starts_at <= now())) AND ((ends_at IS NULL) OR (ends_at > now()))));

ALTER TABLE public.product_campaign_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_campaign_items_admin_manage ON public.product_campaign_items AS PERMISSIVE FOR ALL TO authenticated USING (private.has_role('admin'::app_role)) WITH CHECK (private.has_role('admin'::app_role));

ALTER TABLE public.product_campaign_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_campaign_items_public_active_read ON public.product_campaign_items AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((EXISTS ( SELECT 1
   FROM product_campaigns c
  WHERE ((c.id = product_campaign_items.campaign_id) AND (c.status = 'active'::text) AND ((c.starts_at IS NULL) OR (c.starts_at <= now())) AND ((c.ends_at IS NULL) OR (c.ends_at > now()))))));

ALTER TABLE public.commission_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY commission_settings_no_client_access ON public.commission_settings AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.driver_assignment_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read driver assignment history" ON public.driver_assignment_history AS PERMISSIVE FOR SELECT TO authenticated USING (private.has_role('admin'::app_role));

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_addresses_delete_own ON public.customer_addresses AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_addresses_insert_own ON public.customer_addresses AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_addresses_select_own ON public.customer_addresses AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_addresses_update_own ON public.customer_addresses AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.customer_addresses AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.customer_driver_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_driver_access_admin_read ON public.customer_driver_access AS PERMISSIVE FOR SELECT TO authenticated USING (private.has_role('admin'::app_role));

ALTER TABLE public.customer_driver_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_driver_access_self_read ON public.customer_driver_access AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));

ALTER TABLE public.driver_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_applications_admin_manage ON public.driver_applications AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.driver_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_applications_read_own_or_admin ON public.driver_applications AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

ALTER TABLE public.driver_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_applications_submit_own ON public.driver_applications AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (status = 'pending'::text) AND (reviewed_by IS NULL) AND (reviewed_at IS NULL)));

ALTER TABLE public.product_videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_admin_all ON public.product_videos AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.product_videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_videos_public_read ON public.product_videos AS PERMISSIVE FOR SELECT TO anon, authenticated USING ((is_active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_videos.product_id) AND (p.publication_status = 'published'::publication_status) AND (p.moderation_status = 'approved'::text) AND (p.stock_verification_status <> 'paused'::text) AND (NOT p.vendor_hidden))))));

ALTER TABLE public.admin_refund_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_read_refund_records ON public.admin_refund_records AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.vendor_settlement_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_read_vendor_settlement_batches ON public.vendor_settlement_batches AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.vendor_settlement_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_read_vendor_settlement_items ON public.vendor_settlement_items AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.driver_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_assignments_admin_read ON public.driver_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.driver_delivery_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_delivery_events_admin_read ON public.driver_delivery_events AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_order_delivery_otp_secrets ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_delivery_otp_secrets_deny_clients ON public.manual_order_delivery_otp_secrets AS PERMISSIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.manual_order_driver_assignment_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_driver_assignment_items_admin_read ON public.manual_order_driver_assignment_items AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_order_driver_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_driver_assignments_admin_read ON public.manual_order_driver_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_order_driver_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_driver_assignments_driver_read ON public.manual_order_driver_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (((driver_user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM customer_driver_access cda
  WHERE ((cda.user_id = ( SELECT auth.uid() AS uid)) AND (cda.enabled = true)))) AND (EXISTS ( SELECT 1
   FROM driver_applications da
  WHERE ((da.user_id = ( SELECT auth.uid() AS uid)) AND (da.status = 'approved'::text))))));

ALTER TABLE public.manual_order_driver_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_driver_events_admin_read ON public.manual_order_driver_events AS PERMISSIVE FOR SELECT TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.manual_order_driver_assignment_updates ENABLE ROW LEVEL SECURITY;
CREATE POLICY manual_order_driver_assignment_updates_driver_read ON public.manual_order_driver_assignment_updates AS PERMISSIVE FOR SELECT TO authenticated USING (((driver_user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM customer_driver_access cda
  WHERE ((cda.user_id = auth.uid()) AND cda.enabled))) AND (EXISTS ( SELECT 1
   FROM driver_applications d
  WHERE ((d.user_id = auth.uid()) AND (d.status = 'approved'::text))))));

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY require_admin_aal2_for_authenticated_access ON public.seller_profiles AS RESTRICTIVE FOR ALL TO authenticated USING ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor))))) WITH CHECK ((((( SELECT ( SELECT auth.jwt() AS jwt) AS jwt) ->> 'aal'::text) = 'aal2'::text) OR ((NOT ( SELECT private.has_role('admin'::app_role) AS has_role)) AND (NOT ( SELECT private.has_verified_totp_factor() AS has_verified_totp_factor)))));

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_profiles_admin_manage ON public.seller_profiles AS PERMISSIVE FOR ALL TO authenticated USING (( SELECT private.has_role('admin'::app_role) AS has_role)) WITH CHECK (( SELECT private.has_role('admin'::app_role) AS has_role));

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_profiles_own_apply ON public.seller_profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (status = 'pending'::seller_status) AND (reviewed_by IS NULL)));

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_profiles_own_profile_update ON public.seller_profiles AS PERMISSIVE FOR UPDATE TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['pending'::seller_status, 'approved'::seller_status, 'rejected'::seller_status])))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['pending'::seller_status, 'approved'::seller_status, 'rejected'::seller_status]))));

ALTER TABLE public.seller_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY seller_profiles_own_read ON public.seller_profiles AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_role('admin'::app_role) AS has_role)));

GRANT INSERT ON TABLE public.product_deletion_requests TO postgres;

GRANT SELECT ON TABLE public.product_deletion_requests TO postgres;

GRANT UPDATE ON TABLE public.product_deletion_requests TO postgres;

GRANT DELETE ON TABLE public.product_deletion_requests TO postgres;

GRANT TRUNCATE ON TABLE public.product_deletion_requests TO postgres;

GRANT REFERENCES ON TABLE public.product_deletion_requests TO postgres;

GRANT TRIGGER ON TABLE public.product_deletion_requests TO postgres;

GRANT MAINTAIN ON TABLE public.product_deletion_requests TO postgres;

GRANT INSERT ON TABLE public.product_deletion_requests TO service_role;

GRANT SELECT ON TABLE public.product_deletion_requests TO service_role;

GRANT UPDATE ON TABLE public.product_deletion_requests TO service_role;

GRANT DELETE ON TABLE public.product_deletion_requests TO service_role;

GRANT TRUNCATE ON TABLE public.product_deletion_requests TO service_role;

GRANT REFERENCES ON TABLE public.product_deletion_requests TO service_role;

GRANT TRIGGER ON TABLE public.product_deletion_requests TO service_role;

GRANT MAINTAIN ON TABLE public.product_deletion_requests TO service_role;

GRANT SELECT ON TABLE public.product_deletion_requests TO authenticated;

GRANT DELETE ON TABLE public.product_deletion_requests TO authenticated;

GRANT INSERT ON TABLE public.delivery_batch_orders TO postgres;

GRANT SELECT ON TABLE public.delivery_batch_orders TO postgres;

GRANT UPDATE ON TABLE public.delivery_batch_orders TO postgres;

GRANT DELETE ON TABLE public.delivery_batch_orders TO postgres;

GRANT TRUNCATE ON TABLE public.delivery_batch_orders TO postgres;

GRANT REFERENCES ON TABLE public.delivery_batch_orders TO postgres;

GRANT TRIGGER ON TABLE public.delivery_batch_orders TO postgres;

GRANT MAINTAIN ON TABLE public.delivery_batch_orders TO postgres;

GRANT INSERT ON TABLE public.delivery_batch_orders TO anon;

GRANT SELECT ON TABLE public.delivery_batch_orders TO anon;

GRANT UPDATE ON TABLE public.delivery_batch_orders TO anon;

GRANT DELETE ON TABLE public.delivery_batch_orders TO anon;

GRANT TRUNCATE ON TABLE public.delivery_batch_orders TO anon;

GRANT REFERENCES ON TABLE public.delivery_batch_orders TO anon;

GRANT TRIGGER ON TABLE public.delivery_batch_orders TO anon;

GRANT MAINTAIN ON TABLE public.delivery_batch_orders TO anon;

GRANT INSERT ON TABLE public.delivery_batch_orders TO authenticated;

GRANT SELECT ON TABLE public.delivery_batch_orders TO authenticated;

GRANT UPDATE ON TABLE public.delivery_batch_orders TO authenticated;

GRANT DELETE ON TABLE public.delivery_batch_orders TO authenticated;

GRANT TRUNCATE ON TABLE public.delivery_batch_orders TO authenticated;

GRANT REFERENCES ON TABLE public.delivery_batch_orders TO authenticated;

GRANT TRIGGER ON TABLE public.delivery_batch_orders TO authenticated;

GRANT MAINTAIN ON TABLE public.delivery_batch_orders TO authenticated;

GRANT INSERT ON TABLE public.delivery_batch_orders TO service_role;

GRANT SELECT ON TABLE public.delivery_batch_orders TO service_role;

GRANT UPDATE ON TABLE public.delivery_batch_orders TO service_role;

GRANT DELETE ON TABLE public.delivery_batch_orders TO service_role;

GRANT TRUNCATE ON TABLE public.delivery_batch_orders TO service_role;

GRANT REFERENCES ON TABLE public.delivery_batch_orders TO service_role;

GRANT TRIGGER ON TABLE public.delivery_batch_orders TO service_role;

GRANT MAINTAIN ON TABLE public.delivery_batch_orders TO service_role;

GRANT INSERT ON TABLE public.delivery_batch_items TO postgres;

GRANT SELECT ON TABLE public.delivery_batch_items TO postgres;

GRANT UPDATE ON TABLE public.delivery_batch_items TO postgres;

GRANT DELETE ON TABLE public.delivery_batch_items TO postgres;

GRANT TRUNCATE ON TABLE public.delivery_batch_items TO postgres;

GRANT REFERENCES ON TABLE public.delivery_batch_items TO postgres;

GRANT TRIGGER ON TABLE public.delivery_batch_items TO postgres;

GRANT MAINTAIN ON TABLE public.delivery_batch_items TO postgres;

GRANT INSERT ON TABLE public.delivery_batch_items TO anon;

GRANT SELECT ON TABLE public.delivery_batch_items TO anon;

GRANT UPDATE ON TABLE public.delivery_batch_items TO anon;

GRANT DELETE ON TABLE public.delivery_batch_items TO anon;

GRANT TRUNCATE ON TABLE public.delivery_batch_items TO anon;

GRANT REFERENCES ON TABLE public.delivery_batch_items TO anon;

GRANT TRIGGER ON TABLE public.delivery_batch_items TO anon;

GRANT MAINTAIN ON TABLE public.delivery_batch_items TO anon;

GRANT INSERT ON TABLE public.delivery_batch_items TO authenticated;

GRANT SELECT ON TABLE public.delivery_batch_items TO authenticated;

GRANT UPDATE ON TABLE public.delivery_batch_items TO authenticated;

GRANT DELETE ON TABLE public.delivery_batch_items TO authenticated;

GRANT TRUNCATE ON TABLE public.delivery_batch_items TO authenticated;

GRANT REFERENCES ON TABLE public.delivery_batch_items TO authenticated;

GRANT TRIGGER ON TABLE public.delivery_batch_items TO authenticated;

GRANT MAINTAIN ON TABLE public.delivery_batch_items TO authenticated;

GRANT INSERT ON TABLE public.delivery_batch_items TO service_role;

GRANT SELECT ON TABLE public.delivery_batch_items TO service_role;

GRANT UPDATE ON TABLE public.delivery_batch_items TO service_role;

GRANT DELETE ON TABLE public.delivery_batch_items TO service_role;

GRANT TRUNCATE ON TABLE public.delivery_batch_items TO service_role;

GRANT REFERENCES ON TABLE public.delivery_batch_items TO service_role;

GRANT TRIGGER ON TABLE public.delivery_batch_items TO service_role;

GRANT MAINTAIN ON TABLE public.delivery_batch_items TO service_role;

GRANT INSERT ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT SELECT ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT UPDATE ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT DELETE ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT TRUNCATE ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT REFERENCES ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT TRIGGER ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT MAINTAIN ON TABLE public.jtbazar_food_delivery_settings TO postgres;

GRANT INSERT ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT SELECT ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT UPDATE ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT DELETE ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT TRUNCATE ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT REFERENCES ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT TRIGGER ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT MAINTAIN ON TABLE public.jtbazar_food_delivery_settings TO service_role;

GRANT INSERT ON TABLE public.delivery_batches TO postgres;

GRANT SELECT ON TABLE public.delivery_batches TO postgres;

GRANT UPDATE ON TABLE public.delivery_batches TO postgres;

GRANT DELETE ON TABLE public.delivery_batches TO postgres;

GRANT TRUNCATE ON TABLE public.delivery_batches TO postgres;

GRANT REFERENCES ON TABLE public.delivery_batches TO postgres;

GRANT TRIGGER ON TABLE public.delivery_batches TO postgres;

GRANT MAINTAIN ON TABLE public.delivery_batches TO postgres;

GRANT INSERT ON TABLE public.delivery_batches TO anon;

GRANT SELECT ON TABLE public.delivery_batches TO anon;

GRANT UPDATE ON TABLE public.delivery_batches TO anon;

GRANT DELETE ON TABLE public.delivery_batches TO anon;

GRANT TRUNCATE ON TABLE public.delivery_batches TO anon;

GRANT REFERENCES ON TABLE public.delivery_batches TO anon;

GRANT TRIGGER ON TABLE public.delivery_batches TO anon;

GRANT MAINTAIN ON TABLE public.delivery_batches TO anon;

GRANT INSERT ON TABLE public.delivery_batches TO authenticated;

GRANT SELECT ON TABLE public.delivery_batches TO authenticated;

GRANT UPDATE ON TABLE public.delivery_batches TO authenticated;

GRANT DELETE ON TABLE public.delivery_batches TO authenticated;

GRANT TRUNCATE ON TABLE public.delivery_batches TO authenticated;

GRANT REFERENCES ON TABLE public.delivery_batches TO authenticated;

GRANT TRIGGER ON TABLE public.delivery_batches TO authenticated;

GRANT MAINTAIN ON TABLE public.delivery_batches TO authenticated;

GRANT INSERT ON TABLE public.delivery_batches TO service_role;

GRANT SELECT ON TABLE public.delivery_batches TO service_role;

GRANT UPDATE ON TABLE public.delivery_batches TO service_role;

GRANT DELETE ON TABLE public.delivery_batches TO service_role;

GRANT TRUNCATE ON TABLE public.delivery_batches TO service_role;

GRANT REFERENCES ON TABLE public.delivery_batches TO service_role;

GRANT TRIGGER ON TABLE public.delivery_batches TO service_role;

GRANT MAINTAIN ON TABLE public.delivery_batches TO service_role;

GRANT INSERT ON TABLE public.support_ticket_messages TO postgres;

GRANT SELECT ON TABLE public.support_ticket_messages TO postgres;

GRANT UPDATE ON TABLE public.support_ticket_messages TO postgres;

GRANT DELETE ON TABLE public.support_ticket_messages TO postgres;

GRANT TRUNCATE ON TABLE public.support_ticket_messages TO postgres;

GRANT REFERENCES ON TABLE public.support_ticket_messages TO postgres;

GRANT TRIGGER ON TABLE public.support_ticket_messages TO postgres;

GRANT MAINTAIN ON TABLE public.support_ticket_messages TO postgres;

GRANT INSERT ON TABLE public.support_ticket_messages TO authenticated;

GRANT SELECT ON TABLE public.support_ticket_messages TO authenticated;

GRANT UPDATE ON TABLE public.support_ticket_messages TO authenticated;

GRANT DELETE ON TABLE public.support_ticket_messages TO authenticated;

GRANT TRUNCATE ON TABLE public.support_ticket_messages TO authenticated;

GRANT REFERENCES ON TABLE public.support_ticket_messages TO authenticated;

GRANT TRIGGER ON TABLE public.support_ticket_messages TO authenticated;

GRANT MAINTAIN ON TABLE public.support_ticket_messages TO authenticated;

GRANT INSERT ON TABLE public.support_ticket_messages TO service_role;

GRANT SELECT ON TABLE public.support_ticket_messages TO service_role;

GRANT UPDATE ON TABLE public.support_ticket_messages TO service_role;

GRANT DELETE ON TABLE public.support_ticket_messages TO service_role;

GRANT TRUNCATE ON TABLE public.support_ticket_messages TO service_role;

GRANT REFERENCES ON TABLE public.support_ticket_messages TO service_role;

GRANT TRIGGER ON TABLE public.support_ticket_messages TO service_role;

GRANT MAINTAIN ON TABLE public.support_ticket_messages TO service_role;

GRANT INSERT ON TABLE public.customer_support_messages TO postgres;

GRANT SELECT ON TABLE public.customer_support_messages TO postgres;

GRANT UPDATE ON TABLE public.customer_support_messages TO postgres;

GRANT DELETE ON TABLE public.customer_support_messages TO postgres;

GRANT TRUNCATE ON TABLE public.customer_support_messages TO postgres;

GRANT REFERENCES ON TABLE public.customer_support_messages TO postgres;

GRANT TRIGGER ON TABLE public.customer_support_messages TO postgres;

GRANT MAINTAIN ON TABLE public.customer_support_messages TO postgres;

GRANT INSERT ON TABLE public.customer_support_messages TO authenticated;

GRANT SELECT ON TABLE public.customer_support_messages TO authenticated;

GRANT UPDATE ON TABLE public.customer_support_messages TO authenticated;

GRANT DELETE ON TABLE public.customer_support_messages TO authenticated;

GRANT TRUNCATE ON TABLE public.customer_support_messages TO authenticated;

GRANT REFERENCES ON TABLE public.customer_support_messages TO authenticated;

GRANT TRIGGER ON TABLE public.customer_support_messages TO authenticated;

GRANT MAINTAIN ON TABLE public.customer_support_messages TO authenticated;

GRANT INSERT ON TABLE public.customer_support_messages TO service_role;

GRANT SELECT ON TABLE public.customer_support_messages TO service_role;

GRANT UPDATE ON TABLE public.customer_support_messages TO service_role;

GRANT DELETE ON TABLE public.customer_support_messages TO service_role;

GRANT TRUNCATE ON TABLE public.customer_support_messages TO service_role;

GRANT REFERENCES ON TABLE public.customer_support_messages TO service_role;

GRANT TRIGGER ON TABLE public.customer_support_messages TO service_role;

GRANT MAINTAIN ON TABLE public.customer_support_messages TO service_role;

GRANT INSERT ON TABLE public.store_settings TO postgres;

GRANT SELECT ON TABLE public.store_settings TO postgres;

GRANT UPDATE ON TABLE public.store_settings TO postgres;

GRANT DELETE ON TABLE public.store_settings TO postgres;

GRANT TRUNCATE ON TABLE public.store_settings TO postgres;

GRANT REFERENCES ON TABLE public.store_settings TO postgres;

GRANT TRIGGER ON TABLE public.store_settings TO postgres;

GRANT MAINTAIN ON TABLE public.store_settings TO postgres;

GRANT INSERT ON TABLE public.store_settings TO service_role;

GRANT SELECT ON TABLE public.store_settings TO service_role;

GRANT UPDATE ON TABLE public.store_settings TO service_role;

GRANT DELETE ON TABLE public.store_settings TO service_role;

GRANT TRUNCATE ON TABLE public.store_settings TO service_role;

GRANT REFERENCES ON TABLE public.store_settings TO service_role;

GRANT TRIGGER ON TABLE public.store_settings TO service_role;

GRANT MAINTAIN ON TABLE public.store_settings TO service_role;

GRANT SELECT ON TABLE public.store_settings TO anon;

GRANT SELECT ON TABLE public.store_settings TO authenticated;

GRANT INSERT ON TABLE public.profiles TO postgres;

GRANT SELECT ON TABLE public.profiles TO postgres;

GRANT UPDATE ON TABLE public.profiles TO postgres;

GRANT DELETE ON TABLE public.profiles TO postgres;

GRANT TRUNCATE ON TABLE public.profiles TO postgres;

GRANT REFERENCES ON TABLE public.profiles TO postgres;

GRANT TRIGGER ON TABLE public.profiles TO postgres;

GRANT MAINTAIN ON TABLE public.profiles TO postgres;

GRANT INSERT ON TABLE public.profiles TO service_role;

GRANT SELECT ON TABLE public.profiles TO service_role;

GRANT UPDATE ON TABLE public.profiles TO service_role;

GRANT DELETE ON TABLE public.profiles TO service_role;

GRANT TRUNCATE ON TABLE public.profiles TO service_role;

GRANT REFERENCES ON TABLE public.profiles TO service_role;

GRANT TRIGGER ON TABLE public.profiles TO service_role;

GRANT MAINTAIN ON TABLE public.profiles TO service_role;

GRANT SELECT ON TABLE public.profiles TO authenticated;

GRANT UPDATE ON TABLE public.profiles TO authenticated;

GRANT INSERT ON TABLE public.user_roles TO postgres;

GRANT SELECT ON TABLE public.user_roles TO postgres;

GRANT UPDATE ON TABLE public.user_roles TO postgres;

GRANT DELETE ON TABLE public.user_roles TO postgres;

GRANT TRUNCATE ON TABLE public.user_roles TO postgres;

GRANT REFERENCES ON TABLE public.user_roles TO postgres;

GRANT TRIGGER ON TABLE public.user_roles TO postgres;

GRANT MAINTAIN ON TABLE public.user_roles TO postgres;

GRANT INSERT ON TABLE public.user_roles TO service_role;

GRANT SELECT ON TABLE public.user_roles TO service_role;

GRANT UPDATE ON TABLE public.user_roles TO service_role;

GRANT DELETE ON TABLE public.user_roles TO service_role;

GRANT TRUNCATE ON TABLE public.user_roles TO service_role;

GRANT REFERENCES ON TABLE public.user_roles TO service_role;

GRANT TRIGGER ON TABLE public.user_roles TO service_role;

GRANT MAINTAIN ON TABLE public.user_roles TO service_role;

GRANT INSERT ON TABLE public.user_push_tokens TO postgres;

GRANT SELECT ON TABLE public.user_push_tokens TO postgres;

GRANT UPDATE ON TABLE public.user_push_tokens TO postgres;

GRANT DELETE ON TABLE public.user_push_tokens TO postgres;

GRANT TRUNCATE ON TABLE public.user_push_tokens TO postgres;

GRANT REFERENCES ON TABLE public.user_push_tokens TO postgres;

GRANT TRIGGER ON TABLE public.user_push_tokens TO postgres;

GRANT MAINTAIN ON TABLE public.user_push_tokens TO postgres;

GRANT INSERT ON TABLE public.user_push_tokens TO service_role;

GRANT SELECT ON TABLE public.user_push_tokens TO service_role;

GRANT UPDATE ON TABLE public.user_push_tokens TO service_role;

GRANT DELETE ON TABLE public.user_push_tokens TO service_role;

GRANT TRUNCATE ON TABLE public.user_push_tokens TO service_role;

GRANT REFERENCES ON TABLE public.user_push_tokens TO service_role;

GRANT TRIGGER ON TABLE public.user_push_tokens TO service_role;

GRANT MAINTAIN ON TABLE public.user_push_tokens TO service_role;

GRANT INSERT ON TABLE public.categories TO postgres;

GRANT SELECT ON TABLE public.categories TO postgres;

GRANT UPDATE ON TABLE public.categories TO postgres;

GRANT DELETE ON TABLE public.categories TO postgres;

GRANT TRUNCATE ON TABLE public.categories TO postgres;

GRANT REFERENCES ON TABLE public.categories TO postgres;

GRANT TRIGGER ON TABLE public.categories TO postgres;

GRANT MAINTAIN ON TABLE public.categories TO postgres;

GRANT INSERT ON TABLE public.categories TO service_role;

GRANT SELECT ON TABLE public.categories TO service_role;

GRANT UPDATE ON TABLE public.categories TO service_role;

GRANT DELETE ON TABLE public.categories TO service_role;

GRANT TRUNCATE ON TABLE public.categories TO service_role;

GRANT REFERENCES ON TABLE public.categories TO service_role;

GRANT TRIGGER ON TABLE public.categories TO service_role;

GRANT MAINTAIN ON TABLE public.categories TO service_role;

GRANT SELECT ON TABLE public.categories TO anon;

GRANT INSERT ON TABLE public.categories TO authenticated;

GRANT SELECT ON TABLE public.categories TO authenticated;

GRANT UPDATE ON TABLE public.categories TO authenticated;

GRANT DELETE ON TABLE public.categories TO authenticated;

GRANT INSERT ON TABLE public.product_images TO postgres;

GRANT SELECT ON TABLE public.product_images TO postgres;

GRANT UPDATE ON TABLE public.product_images TO postgres;

GRANT DELETE ON TABLE public.product_images TO postgres;

GRANT TRUNCATE ON TABLE public.product_images TO postgres;

GRANT REFERENCES ON TABLE public.product_images TO postgres;

GRANT TRIGGER ON TABLE public.product_images TO postgres;

GRANT MAINTAIN ON TABLE public.product_images TO postgres;

GRANT INSERT ON TABLE public.product_images TO service_role;

GRANT SELECT ON TABLE public.product_images TO service_role;

GRANT UPDATE ON TABLE public.product_images TO service_role;

GRANT DELETE ON TABLE public.product_images TO service_role;

GRANT TRUNCATE ON TABLE public.product_images TO service_role;

GRANT REFERENCES ON TABLE public.product_images TO service_role;

GRANT TRIGGER ON TABLE public.product_images TO service_role;

GRANT MAINTAIN ON TABLE public.product_images TO service_role;

GRANT SELECT ON TABLE public.product_images TO anon;

GRANT INSERT ON TABLE public.product_images TO authenticated;

GRANT SELECT ON TABLE public.product_images TO authenticated;

GRANT UPDATE ON TABLE public.product_images TO authenticated;

GRANT DELETE ON TABLE public.product_images TO authenticated;

GRANT INSERT ON TABLE public.product_inventory TO postgres;

GRANT SELECT ON TABLE public.product_inventory TO postgres;

GRANT UPDATE ON TABLE public.product_inventory TO postgres;

GRANT DELETE ON TABLE public.product_inventory TO postgres;

GRANT TRUNCATE ON TABLE public.product_inventory TO postgres;

GRANT REFERENCES ON TABLE public.product_inventory TO postgres;

GRANT TRIGGER ON TABLE public.product_inventory TO postgres;

GRANT MAINTAIN ON TABLE public.product_inventory TO postgres;

GRANT INSERT ON TABLE public.product_inventory TO service_role;

GRANT SELECT ON TABLE public.product_inventory TO service_role;

GRANT UPDATE ON TABLE public.product_inventory TO service_role;

GRANT DELETE ON TABLE public.product_inventory TO service_role;

GRANT TRUNCATE ON TABLE public.product_inventory TO service_role;

GRANT REFERENCES ON TABLE public.product_inventory TO service_role;

GRANT TRIGGER ON TABLE public.product_inventory TO service_role;

GRANT MAINTAIN ON TABLE public.product_inventory TO service_role;

GRANT INSERT ON TABLE public.product_inventory TO authenticated;

GRANT SELECT ON TABLE public.product_inventory TO authenticated;

GRANT UPDATE ON TABLE public.product_inventory TO authenticated;

GRANT INSERT ON TABLE public.inventory_movements TO postgres;

GRANT SELECT ON TABLE public.inventory_movements TO postgres;

GRANT UPDATE ON TABLE public.inventory_movements TO postgres;

GRANT DELETE ON TABLE public.inventory_movements TO postgres;

GRANT TRUNCATE ON TABLE public.inventory_movements TO postgres;

GRANT REFERENCES ON TABLE public.inventory_movements TO postgres;

GRANT TRIGGER ON TABLE public.inventory_movements TO postgres;

GRANT MAINTAIN ON TABLE public.inventory_movements TO postgres;

GRANT INSERT ON TABLE public.inventory_movements TO service_role;

GRANT SELECT ON TABLE public.inventory_movements TO service_role;

GRANT UPDATE ON TABLE public.inventory_movements TO service_role;

GRANT DELETE ON TABLE public.inventory_movements TO service_role;

GRANT TRUNCATE ON TABLE public.inventory_movements TO service_role;

GRANT REFERENCES ON TABLE public.inventory_movements TO service_role;

GRANT TRIGGER ON TABLE public.inventory_movements TO service_role;

GRANT MAINTAIN ON TABLE public.inventory_movements TO service_role;

GRANT SELECT ON TABLE public.inventory_movements TO authenticated;

GRANT INSERT ON TABLE public.product_variants TO postgres;

GRANT SELECT ON TABLE public.product_variants TO postgres;

GRANT UPDATE ON TABLE public.product_variants TO postgres;

GRANT DELETE ON TABLE public.product_variants TO postgres;

GRANT TRUNCATE ON TABLE public.product_variants TO postgres;

GRANT REFERENCES ON TABLE public.product_variants TO postgres;

GRANT TRIGGER ON TABLE public.product_variants TO postgres;

GRANT MAINTAIN ON TABLE public.product_variants TO postgres;

GRANT INSERT ON TABLE public.product_variants TO service_role;

GRANT SELECT ON TABLE public.product_variants TO service_role;

GRANT UPDATE ON TABLE public.product_variants TO service_role;

GRANT DELETE ON TABLE public.product_variants TO service_role;

GRANT TRUNCATE ON TABLE public.product_variants TO service_role;

GRANT REFERENCES ON TABLE public.product_variants TO service_role;

GRANT TRIGGER ON TABLE public.product_variants TO service_role;

GRANT MAINTAIN ON TABLE public.product_variants TO service_role;

GRANT SELECT ON TABLE public.product_variants TO anon;

GRANT INSERT ON TABLE public.product_variants TO authenticated;

GRANT SELECT ON TABLE public.product_variants TO authenticated;

GRANT UPDATE ON TABLE public.product_variants TO authenticated;

GRANT DELETE ON TABLE public.product_variants TO authenticated;

GRANT INSERT ON TABLE public.wishlist_items TO postgres;

GRANT SELECT ON TABLE public.wishlist_items TO postgres;

GRANT UPDATE ON TABLE public.wishlist_items TO postgres;

GRANT DELETE ON TABLE public.wishlist_items TO postgres;

GRANT TRUNCATE ON TABLE public.wishlist_items TO postgres;

GRANT REFERENCES ON TABLE public.wishlist_items TO postgres;

GRANT TRIGGER ON TABLE public.wishlist_items TO postgres;

GRANT MAINTAIN ON TABLE public.wishlist_items TO postgres;

GRANT INSERT ON TABLE public.wishlist_items TO service_role;

GRANT SELECT ON TABLE public.wishlist_items TO service_role;

GRANT UPDATE ON TABLE public.wishlist_items TO service_role;

GRANT DELETE ON TABLE public.wishlist_items TO service_role;

GRANT TRUNCATE ON TABLE public.wishlist_items TO service_role;

GRANT REFERENCES ON TABLE public.wishlist_items TO service_role;

GRANT TRIGGER ON TABLE public.wishlist_items TO service_role;

GRANT MAINTAIN ON TABLE public.wishlist_items TO service_role;

GRANT INSERT ON TABLE public.wishlist_items TO authenticated;

GRANT SELECT ON TABLE public.wishlist_items TO authenticated;

GRANT DELETE ON TABLE public.wishlist_items TO authenticated;

GRANT INSERT ON TABLE public.admin_audit_logs TO postgres;

GRANT SELECT ON TABLE public.admin_audit_logs TO postgres;

GRANT UPDATE ON TABLE public.admin_audit_logs TO postgres;

GRANT DELETE ON TABLE public.admin_audit_logs TO postgres;

GRANT TRUNCATE ON TABLE public.admin_audit_logs TO postgres;

GRANT REFERENCES ON TABLE public.admin_audit_logs TO postgres;

GRANT TRIGGER ON TABLE public.admin_audit_logs TO postgres;

GRANT MAINTAIN ON TABLE public.admin_audit_logs TO postgres;

GRANT INSERT ON TABLE public.admin_audit_logs TO service_role;

GRANT SELECT ON TABLE public.admin_audit_logs TO service_role;

GRANT UPDATE ON TABLE public.admin_audit_logs TO service_role;

GRANT DELETE ON TABLE public.admin_audit_logs TO service_role;

GRANT TRUNCATE ON TABLE public.admin_audit_logs TO service_role;

GRANT REFERENCES ON TABLE public.admin_audit_logs TO service_role;

GRANT TRIGGER ON TABLE public.admin_audit_logs TO service_role;

GRANT MAINTAIN ON TABLE public.admin_audit_logs TO service_role;

GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

GRANT INSERT ON TABLE public.payment_transactions TO postgres;

GRANT SELECT ON TABLE public.payment_transactions TO postgres;

GRANT UPDATE ON TABLE public.payment_transactions TO postgres;

GRANT DELETE ON TABLE public.payment_transactions TO postgres;

GRANT TRUNCATE ON TABLE public.payment_transactions TO postgres;

GRANT REFERENCES ON TABLE public.payment_transactions TO postgres;

GRANT TRIGGER ON TABLE public.payment_transactions TO postgres;

GRANT MAINTAIN ON TABLE public.payment_transactions TO postgres;

GRANT INSERT ON TABLE public.payment_transactions TO service_role;

GRANT SELECT ON TABLE public.payment_transactions TO service_role;

GRANT UPDATE ON TABLE public.payment_transactions TO service_role;

GRANT DELETE ON TABLE public.payment_transactions TO service_role;

GRANT TRUNCATE ON TABLE public.payment_transactions TO service_role;

GRANT REFERENCES ON TABLE public.payment_transactions TO service_role;

GRANT TRIGGER ON TABLE public.payment_transactions TO service_role;

GRANT MAINTAIN ON TABLE public.payment_transactions TO service_role;

GRANT SELECT ON TABLE public.payment_transactions TO authenticated;

GRANT INSERT ON TABLE public.admin_order_notes TO postgres;

GRANT SELECT ON TABLE public.admin_order_notes TO postgres;

GRANT UPDATE ON TABLE public.admin_order_notes TO postgres;

GRANT DELETE ON TABLE public.admin_order_notes TO postgres;

GRANT TRUNCATE ON TABLE public.admin_order_notes TO postgres;

GRANT REFERENCES ON TABLE public.admin_order_notes TO postgres;

GRANT TRIGGER ON TABLE public.admin_order_notes TO postgres;

GRANT MAINTAIN ON TABLE public.admin_order_notes TO postgres;

GRANT INSERT ON TABLE public.admin_order_notes TO service_role;

GRANT SELECT ON TABLE public.admin_order_notes TO service_role;

GRANT UPDATE ON TABLE public.admin_order_notes TO service_role;

GRANT DELETE ON TABLE public.admin_order_notes TO service_role;

GRANT TRUNCATE ON TABLE public.admin_order_notes TO service_role;

GRANT REFERENCES ON TABLE public.admin_order_notes TO service_role;

GRANT TRIGGER ON TABLE public.admin_order_notes TO service_role;

GRANT MAINTAIN ON TABLE public.admin_order_notes TO service_role;

GRANT INSERT ON TABLE public.admin_order_notes TO authenticated;

GRANT SELECT ON TABLE public.admin_order_notes TO authenticated;

GRANT DELETE ON TABLE public.admin_order_notes TO authenticated;

GRANT INSERT ON TABLE public.notifications TO postgres;

GRANT SELECT ON TABLE public.notifications TO postgres;

GRANT UPDATE ON TABLE public.notifications TO postgres;

GRANT DELETE ON TABLE public.notifications TO postgres;

GRANT TRUNCATE ON TABLE public.notifications TO postgres;

GRANT REFERENCES ON TABLE public.notifications TO postgres;

GRANT TRIGGER ON TABLE public.notifications TO postgres;

GRANT MAINTAIN ON TABLE public.notifications TO postgres;

GRANT INSERT ON TABLE public.notifications TO service_role;

GRANT SELECT ON TABLE public.notifications TO service_role;

GRANT UPDATE ON TABLE public.notifications TO service_role;

GRANT DELETE ON TABLE public.notifications TO service_role;

GRANT TRUNCATE ON TABLE public.notifications TO service_role;

GRANT REFERENCES ON TABLE public.notifications TO service_role;

GRANT TRIGGER ON TABLE public.notifications TO service_role;

GRANT MAINTAIN ON TABLE public.notifications TO service_role;

GRANT INSERT ON TABLE public.notifications TO authenticated;

GRANT SELECT ON TABLE public.notifications TO authenticated;

GRANT DELETE ON TABLE public.notifications TO authenticated;

GRANT INSERT ON TABLE public.products TO postgres;

GRANT SELECT ON TABLE public.products TO postgres;

GRANT UPDATE ON TABLE public.products TO postgres;

GRANT DELETE ON TABLE public.products TO postgres;

GRANT TRUNCATE ON TABLE public.products TO postgres;

GRANT REFERENCES ON TABLE public.products TO postgres;

GRANT TRIGGER ON TABLE public.products TO postgres;

GRANT MAINTAIN ON TABLE public.products TO postgres;

GRANT INSERT ON TABLE public.products TO service_role;

GRANT SELECT ON TABLE public.products TO service_role;

GRANT UPDATE ON TABLE public.products TO service_role;

GRANT DELETE ON TABLE public.products TO service_role;

GRANT TRUNCATE ON TABLE public.products TO service_role;

GRANT REFERENCES ON TABLE public.products TO service_role;

GRANT TRIGGER ON TABLE public.products TO service_role;

GRANT MAINTAIN ON TABLE public.products TO service_role;

GRANT INSERT ON TABLE public.products TO authenticated;

GRANT SELECT ON TABLE public.products TO authenticated;

GRANT UPDATE ON TABLE public.products TO authenticated;

GRANT DELETE ON TABLE public.products TO authenticated;

GRANT SELECT ON TABLE public.products TO anon;

GRANT INSERT ON TABLE public.marketplace_cases TO postgres;

GRANT SELECT ON TABLE public.marketplace_cases TO postgres;

GRANT UPDATE ON TABLE public.marketplace_cases TO postgres;

GRANT DELETE ON TABLE public.marketplace_cases TO postgres;

GRANT TRUNCATE ON TABLE public.marketplace_cases TO postgres;

GRANT REFERENCES ON TABLE public.marketplace_cases TO postgres;

GRANT TRIGGER ON TABLE public.marketplace_cases TO postgres;

GRANT MAINTAIN ON TABLE public.marketplace_cases TO postgres;

GRANT INSERT ON TABLE public.marketplace_cases TO service_role;

GRANT SELECT ON TABLE public.marketplace_cases TO service_role;

GRANT UPDATE ON TABLE public.marketplace_cases TO service_role;

GRANT DELETE ON TABLE public.marketplace_cases TO service_role;

GRANT TRUNCATE ON TABLE public.marketplace_cases TO service_role;

GRANT REFERENCES ON TABLE public.marketplace_cases TO service_role;

GRANT TRIGGER ON TABLE public.marketplace_cases TO service_role;

GRANT MAINTAIN ON TABLE public.marketplace_cases TO service_role;

GRANT INSERT ON TABLE public.marketplace_cases TO authenticated;

GRANT SELECT ON TABLE public.marketplace_cases TO authenticated;

GRANT INSERT ON TABLE public.buyer_complaints TO postgres;

GRANT SELECT ON TABLE public.buyer_complaints TO postgres;

GRANT UPDATE ON TABLE public.buyer_complaints TO postgres;

GRANT DELETE ON TABLE public.buyer_complaints TO postgres;

GRANT TRUNCATE ON TABLE public.buyer_complaints TO postgres;

GRANT REFERENCES ON TABLE public.buyer_complaints TO postgres;

GRANT TRIGGER ON TABLE public.buyer_complaints TO postgres;

GRANT MAINTAIN ON TABLE public.buyer_complaints TO postgres;

GRANT INSERT ON TABLE public.buyer_complaints TO anon;

GRANT SELECT ON TABLE public.buyer_complaints TO anon;

GRANT UPDATE ON TABLE public.buyer_complaints TO anon;

GRANT DELETE ON TABLE public.buyer_complaints TO anon;

GRANT TRUNCATE ON TABLE public.buyer_complaints TO anon;

GRANT REFERENCES ON TABLE public.buyer_complaints TO anon;

GRANT TRIGGER ON TABLE public.buyer_complaints TO anon;

GRANT MAINTAIN ON TABLE public.buyer_complaints TO anon;

GRANT INSERT ON TABLE public.buyer_complaints TO authenticated;

GRANT SELECT ON TABLE public.buyer_complaints TO authenticated;

GRANT UPDATE ON TABLE public.buyer_complaints TO authenticated;

GRANT DELETE ON TABLE public.buyer_complaints TO authenticated;

GRANT TRUNCATE ON TABLE public.buyer_complaints TO authenticated;

GRANT REFERENCES ON TABLE public.buyer_complaints TO authenticated;

GRANT TRIGGER ON TABLE public.buyer_complaints TO authenticated;

GRANT MAINTAIN ON TABLE public.buyer_complaints TO authenticated;

GRANT INSERT ON TABLE public.buyer_complaints TO service_role;

GRANT SELECT ON TABLE public.buyer_complaints TO service_role;

GRANT UPDATE ON TABLE public.buyer_complaints TO service_role;

GRANT DELETE ON TABLE public.buyer_complaints TO service_role;

GRANT TRUNCATE ON TABLE public.buyer_complaints TO service_role;

GRANT REFERENCES ON TABLE public.buyer_complaints TO service_role;

GRANT TRIGGER ON TABLE public.buyer_complaints TO service_role;

GRANT MAINTAIN ON TABLE public.buyer_complaints TO service_role;

GRANT INSERT ON TABLE public.order_items TO postgres;

GRANT SELECT ON TABLE public.order_items TO postgres;

GRANT UPDATE ON TABLE public.order_items TO postgres;

GRANT DELETE ON TABLE public.order_items TO postgres;

GRANT TRUNCATE ON TABLE public.order_items TO postgres;

GRANT REFERENCES ON TABLE public.order_items TO postgres;

GRANT TRIGGER ON TABLE public.order_items TO postgres;

GRANT MAINTAIN ON TABLE public.order_items TO postgres;

GRANT INSERT ON TABLE public.order_items TO service_role;

GRANT SELECT ON TABLE public.order_items TO service_role;

GRANT UPDATE ON TABLE public.order_items TO service_role;

GRANT DELETE ON TABLE public.order_items TO service_role;

GRANT TRUNCATE ON TABLE public.order_items TO service_role;

GRANT REFERENCES ON TABLE public.order_items TO service_role;

GRANT TRIGGER ON TABLE public.order_items TO service_role;

GRANT MAINTAIN ON TABLE public.order_items TO service_role;

GRANT SELECT ON TABLE public.order_items TO authenticated;

GRANT INSERT ON TABLE public.homepage_heroes TO postgres;

GRANT SELECT ON TABLE public.homepage_heroes TO postgres;

GRANT UPDATE ON TABLE public.homepage_heroes TO postgres;

GRANT DELETE ON TABLE public.homepage_heroes TO postgres;

GRANT TRUNCATE ON TABLE public.homepage_heroes TO postgres;

GRANT REFERENCES ON TABLE public.homepage_heroes TO postgres;

GRANT TRIGGER ON TABLE public.homepage_heroes TO postgres;

GRANT MAINTAIN ON TABLE public.homepage_heroes TO postgres;

GRANT INSERT ON TABLE public.homepage_heroes TO anon;

GRANT SELECT ON TABLE public.homepage_heroes TO anon;

GRANT UPDATE ON TABLE public.homepage_heroes TO anon;

GRANT DELETE ON TABLE public.homepage_heroes TO anon;

GRANT TRUNCATE ON TABLE public.homepage_heroes TO anon;

GRANT REFERENCES ON TABLE public.homepage_heroes TO anon;

GRANT TRIGGER ON TABLE public.homepage_heroes TO anon;

GRANT MAINTAIN ON TABLE public.homepage_heroes TO anon;

GRANT INSERT ON TABLE public.homepage_heroes TO authenticated;

GRANT SELECT ON TABLE public.homepage_heroes TO authenticated;

GRANT UPDATE ON TABLE public.homepage_heroes TO authenticated;

GRANT DELETE ON TABLE public.homepage_heroes TO authenticated;

GRANT TRUNCATE ON TABLE public.homepage_heroes TO authenticated;

GRANT REFERENCES ON TABLE public.homepage_heroes TO authenticated;

GRANT TRIGGER ON TABLE public.homepage_heroes TO authenticated;

GRANT MAINTAIN ON TABLE public.homepage_heroes TO authenticated;

GRANT INSERT ON TABLE public.homepage_heroes TO service_role;

GRANT SELECT ON TABLE public.homepage_heroes TO service_role;

GRANT UPDATE ON TABLE public.homepage_heroes TO service_role;

GRANT DELETE ON TABLE public.homepage_heroes TO service_role;

GRANT TRUNCATE ON TABLE public.homepage_heroes TO service_role;

GRANT REFERENCES ON TABLE public.homepage_heroes TO service_role;

GRANT TRIGGER ON TABLE public.homepage_heroes TO service_role;

GRANT MAINTAIN ON TABLE public.homepage_heroes TO service_role;

GRANT INSERT ON TABLE public.product_reviews TO postgres;

GRANT SELECT ON TABLE public.product_reviews TO postgres;

GRANT UPDATE ON TABLE public.product_reviews TO postgres;

GRANT DELETE ON TABLE public.product_reviews TO postgres;

GRANT TRUNCATE ON TABLE public.product_reviews TO postgres;

GRANT REFERENCES ON TABLE public.product_reviews TO postgres;

GRANT TRIGGER ON TABLE public.product_reviews TO postgres;

GRANT MAINTAIN ON TABLE public.product_reviews TO postgres;

GRANT INSERT ON TABLE public.product_reviews TO anon;

GRANT SELECT ON TABLE public.product_reviews TO anon;

GRANT UPDATE ON TABLE public.product_reviews TO anon;

GRANT DELETE ON TABLE public.product_reviews TO anon;

GRANT TRUNCATE ON TABLE public.product_reviews TO anon;

GRANT REFERENCES ON TABLE public.product_reviews TO anon;

GRANT TRIGGER ON TABLE public.product_reviews TO anon;

GRANT MAINTAIN ON TABLE public.product_reviews TO anon;

GRANT INSERT ON TABLE public.product_reviews TO authenticated;

GRANT SELECT ON TABLE public.product_reviews TO authenticated;

GRANT UPDATE ON TABLE public.product_reviews TO authenticated;

GRANT DELETE ON TABLE public.product_reviews TO authenticated;

GRANT TRUNCATE ON TABLE public.product_reviews TO authenticated;

GRANT REFERENCES ON TABLE public.product_reviews TO authenticated;

GRANT TRIGGER ON TABLE public.product_reviews TO authenticated;

GRANT MAINTAIN ON TABLE public.product_reviews TO authenticated;

GRANT INSERT ON TABLE public.product_reviews TO service_role;

GRANT SELECT ON TABLE public.product_reviews TO service_role;

GRANT UPDATE ON TABLE public.product_reviews TO service_role;

GRANT DELETE ON TABLE public.product_reviews TO service_role;

GRANT TRUNCATE ON TABLE public.product_reviews TO service_role;

GRANT REFERENCES ON TABLE public.product_reviews TO service_role;

GRANT TRIGGER ON TABLE public.product_reviews TO service_role;

GRANT MAINTAIN ON TABLE public.product_reviews TO service_role;

GRANT INSERT ON TABLE public.support_tickets TO postgres;

GRANT SELECT ON TABLE public.support_tickets TO postgres;

GRANT UPDATE ON TABLE public.support_tickets TO postgres;

GRANT DELETE ON TABLE public.support_tickets TO postgres;

GRANT TRUNCATE ON TABLE public.support_tickets TO postgres;

GRANT REFERENCES ON TABLE public.support_tickets TO postgres;

GRANT TRIGGER ON TABLE public.support_tickets TO postgres;

GRANT MAINTAIN ON TABLE public.support_tickets TO postgres;

GRANT INSERT ON TABLE public.support_tickets TO anon;

GRANT SELECT ON TABLE public.support_tickets TO anon;

GRANT UPDATE ON TABLE public.support_tickets TO anon;

GRANT DELETE ON TABLE public.support_tickets TO anon;

GRANT TRUNCATE ON TABLE public.support_tickets TO anon;

GRANT REFERENCES ON TABLE public.support_tickets TO anon;

GRANT TRIGGER ON TABLE public.support_tickets TO anon;

GRANT MAINTAIN ON TABLE public.support_tickets TO anon;

GRANT INSERT ON TABLE public.support_tickets TO authenticated;

GRANT SELECT ON TABLE public.support_tickets TO authenticated;

GRANT UPDATE ON TABLE public.support_tickets TO authenticated;

GRANT DELETE ON TABLE public.support_tickets TO authenticated;

GRANT TRUNCATE ON TABLE public.support_tickets TO authenticated;

GRANT REFERENCES ON TABLE public.support_tickets TO authenticated;

GRANT TRIGGER ON TABLE public.support_tickets TO authenticated;

GRANT MAINTAIN ON TABLE public.support_tickets TO authenticated;

GRANT INSERT ON TABLE public.support_tickets TO service_role;

GRANT SELECT ON TABLE public.support_tickets TO service_role;

GRANT UPDATE ON TABLE public.support_tickets TO service_role;

GRANT DELETE ON TABLE public.support_tickets TO service_role;

GRANT TRUNCATE ON TABLE public.support_tickets TO service_role;

GRANT REFERENCES ON TABLE public.support_tickets TO service_role;

GRANT TRIGGER ON TABLE public.support_tickets TO service_role;

GRANT MAINTAIN ON TABLE public.support_tickets TO service_role;

GRANT INSERT ON TABLE public.newsletter_subscribers TO postgres;

GRANT SELECT ON TABLE public.newsletter_subscribers TO postgres;

GRANT UPDATE ON TABLE public.newsletter_subscribers TO postgres;

GRANT DELETE ON TABLE public.newsletter_subscribers TO postgres;

GRANT TRUNCATE ON TABLE public.newsletter_subscribers TO postgres;

GRANT REFERENCES ON TABLE public.newsletter_subscribers TO postgres;

GRANT TRIGGER ON TABLE public.newsletter_subscribers TO postgres;

GRANT MAINTAIN ON TABLE public.newsletter_subscribers TO postgres;

GRANT INSERT ON TABLE public.newsletter_subscribers TO service_role;

GRANT SELECT ON TABLE public.newsletter_subscribers TO service_role;

GRANT UPDATE ON TABLE public.newsletter_subscribers TO service_role;

GRANT DELETE ON TABLE public.newsletter_subscribers TO service_role;

GRANT TRUNCATE ON TABLE public.newsletter_subscribers TO service_role;

GRANT REFERENCES ON TABLE public.newsletter_subscribers TO service_role;

GRANT TRIGGER ON TABLE public.newsletter_subscribers TO service_role;

GRANT MAINTAIN ON TABLE public.newsletter_subscribers TO service_role;

GRANT INSERT ON TABLE public.seller_reviews TO postgres;

GRANT SELECT ON TABLE public.seller_reviews TO postgres;

GRANT UPDATE ON TABLE public.seller_reviews TO postgres;

GRANT DELETE ON TABLE public.seller_reviews TO postgres;

GRANT TRUNCATE ON TABLE public.seller_reviews TO postgres;

GRANT REFERENCES ON TABLE public.seller_reviews TO postgres;

GRANT TRIGGER ON TABLE public.seller_reviews TO postgres;

GRANT MAINTAIN ON TABLE public.seller_reviews TO postgres;

GRANT INSERT ON TABLE public.seller_reviews TO anon;

GRANT SELECT ON TABLE public.seller_reviews TO anon;

GRANT UPDATE ON TABLE public.seller_reviews TO anon;

GRANT DELETE ON TABLE public.seller_reviews TO anon;

GRANT TRUNCATE ON TABLE public.seller_reviews TO anon;

GRANT REFERENCES ON TABLE public.seller_reviews TO anon;

GRANT TRIGGER ON TABLE public.seller_reviews TO anon;

GRANT MAINTAIN ON TABLE public.seller_reviews TO anon;

GRANT INSERT ON TABLE public.seller_reviews TO authenticated;

GRANT SELECT ON TABLE public.seller_reviews TO authenticated;

GRANT UPDATE ON TABLE public.seller_reviews TO authenticated;

GRANT DELETE ON TABLE public.seller_reviews TO authenticated;

GRANT TRUNCATE ON TABLE public.seller_reviews TO authenticated;

GRANT REFERENCES ON TABLE public.seller_reviews TO authenticated;

GRANT TRIGGER ON TABLE public.seller_reviews TO authenticated;

GRANT MAINTAIN ON TABLE public.seller_reviews TO authenticated;

GRANT INSERT ON TABLE public.seller_reviews TO service_role;

GRANT SELECT ON TABLE public.seller_reviews TO service_role;

GRANT UPDATE ON TABLE public.seller_reviews TO service_role;

GRANT DELETE ON TABLE public.seller_reviews TO service_role;

GRANT TRUNCATE ON TABLE public.seller_reviews TO service_role;

GRANT REFERENCES ON TABLE public.seller_reviews TO service_role;

GRANT TRIGGER ON TABLE public.seller_reviews TO service_role;

GRANT MAINTAIN ON TABLE public.seller_reviews TO service_role;

GRANT INSERT ON TABLE public.account_suspensions TO postgres;

GRANT SELECT ON TABLE public.account_suspensions TO postgres;

GRANT UPDATE ON TABLE public.account_suspensions TO postgres;

GRANT DELETE ON TABLE public.account_suspensions TO postgres;

GRANT TRUNCATE ON TABLE public.account_suspensions TO postgres;

GRANT REFERENCES ON TABLE public.account_suspensions TO postgres;

GRANT TRIGGER ON TABLE public.account_suspensions TO postgres;

GRANT MAINTAIN ON TABLE public.account_suspensions TO postgres;

GRANT INSERT ON TABLE public.account_suspensions TO service_role;

GRANT SELECT ON TABLE public.account_suspensions TO service_role;

GRANT UPDATE ON TABLE public.account_suspensions TO service_role;

GRANT DELETE ON TABLE public.account_suspensions TO service_role;

GRANT TRUNCATE ON TABLE public.account_suspensions TO service_role;

GRANT REFERENCES ON TABLE public.account_suspensions TO service_role;

GRANT TRIGGER ON TABLE public.account_suspensions TO service_role;

GRANT MAINTAIN ON TABLE public.account_suspensions TO service_role;

GRANT INSERT ON TABLE public.promotions TO postgres;

GRANT SELECT ON TABLE public.promotions TO postgres;

GRANT UPDATE ON TABLE public.promotions TO postgres;

GRANT DELETE ON TABLE public.promotions TO postgres;

GRANT TRUNCATE ON TABLE public.promotions TO postgres;

GRANT REFERENCES ON TABLE public.promotions TO postgres;

GRANT TRIGGER ON TABLE public.promotions TO postgres;

GRANT MAINTAIN ON TABLE public.promotions TO postgres;

GRANT INSERT ON TABLE public.promotions TO anon;

GRANT SELECT ON TABLE public.promotions TO anon;

GRANT UPDATE ON TABLE public.promotions TO anon;

GRANT DELETE ON TABLE public.promotions TO anon;

GRANT TRUNCATE ON TABLE public.promotions TO anon;

GRANT REFERENCES ON TABLE public.promotions TO anon;

GRANT TRIGGER ON TABLE public.promotions TO anon;

GRANT MAINTAIN ON TABLE public.promotions TO anon;

GRANT INSERT ON TABLE public.promotions TO authenticated;

GRANT SELECT ON TABLE public.promotions TO authenticated;

GRANT UPDATE ON TABLE public.promotions TO authenticated;

GRANT DELETE ON TABLE public.promotions TO authenticated;

GRANT TRUNCATE ON TABLE public.promotions TO authenticated;

GRANT REFERENCES ON TABLE public.promotions TO authenticated;

GRANT TRIGGER ON TABLE public.promotions TO authenticated;

GRANT MAINTAIN ON TABLE public.promotions TO authenticated;

GRANT INSERT ON TABLE public.promotions TO service_role;

GRANT SELECT ON TABLE public.promotions TO service_role;

GRANT UPDATE ON TABLE public.promotions TO service_role;

GRANT DELETE ON TABLE public.promotions TO service_role;

GRANT TRUNCATE ON TABLE public.promotions TO service_role;

GRANT REFERENCES ON TABLE public.promotions TO service_role;

GRANT TRIGGER ON TABLE public.promotions TO service_role;

GRANT MAINTAIN ON TABLE public.promotions TO service_role;

GRANT INSERT ON TABLE public.customer_support_tickets TO postgres;

GRANT SELECT ON TABLE public.customer_support_tickets TO postgres;

GRANT UPDATE ON TABLE public.customer_support_tickets TO postgres;

GRANT DELETE ON TABLE public.customer_support_tickets TO postgres;

GRANT TRUNCATE ON TABLE public.customer_support_tickets TO postgres;

GRANT REFERENCES ON TABLE public.customer_support_tickets TO postgres;

GRANT TRIGGER ON TABLE public.customer_support_tickets TO postgres;

GRANT MAINTAIN ON TABLE public.customer_support_tickets TO postgres;

GRANT INSERT ON TABLE public.customer_support_tickets TO authenticated;

GRANT SELECT ON TABLE public.customer_support_tickets TO authenticated;

GRANT UPDATE ON TABLE public.customer_support_tickets TO authenticated;

GRANT DELETE ON TABLE public.customer_support_tickets TO authenticated;

GRANT TRUNCATE ON TABLE public.customer_support_tickets TO authenticated;

GRANT REFERENCES ON TABLE public.customer_support_tickets TO authenticated;

GRANT TRIGGER ON TABLE public.customer_support_tickets TO authenticated;

GRANT MAINTAIN ON TABLE public.customer_support_tickets TO authenticated;

GRANT INSERT ON TABLE public.customer_support_tickets TO service_role;

GRANT SELECT ON TABLE public.customer_support_tickets TO service_role;

GRANT UPDATE ON TABLE public.customer_support_tickets TO service_role;

GRANT DELETE ON TABLE public.customer_support_tickets TO service_role;

GRANT TRUNCATE ON TABLE public.customer_support_tickets TO service_role;

GRANT REFERENCES ON TABLE public.customer_support_tickets TO service_role;

GRANT TRIGGER ON TABLE public.customer_support_tickets TO service_role;

GRANT MAINTAIN ON TABLE public.customer_support_tickets TO service_role;

GRANT INSERT ON TABLE public.manual_orders TO postgres;

GRANT SELECT ON TABLE public.manual_orders TO postgres;

GRANT UPDATE ON TABLE public.manual_orders TO postgres;

GRANT DELETE ON TABLE public.manual_orders TO postgres;

GRANT TRUNCATE ON TABLE public.manual_orders TO postgres;

GRANT REFERENCES ON TABLE public.manual_orders TO postgres;

GRANT TRIGGER ON TABLE public.manual_orders TO postgres;

GRANT MAINTAIN ON TABLE public.manual_orders TO postgres;

GRANT INSERT ON TABLE public.manual_orders TO service_role;

GRANT SELECT ON TABLE public.manual_orders TO service_role;

GRANT UPDATE ON TABLE public.manual_orders TO service_role;

GRANT DELETE ON TABLE public.manual_orders TO service_role;

GRANT TRUNCATE ON TABLE public.manual_orders TO service_role;

GRANT REFERENCES ON TABLE public.manual_orders TO service_role;

GRANT TRIGGER ON TABLE public.manual_orders TO service_role;

GRANT MAINTAIN ON TABLE public.manual_orders TO service_role;

GRANT SELECT ON TABLE public.manual_orders TO authenticated;

GRANT INSERT ON TABLE public.email_notification_events TO postgres;

GRANT SELECT ON TABLE public.email_notification_events TO postgres;

GRANT UPDATE ON TABLE public.email_notification_events TO postgres;

GRANT DELETE ON TABLE public.email_notification_events TO postgres;

GRANT TRUNCATE ON TABLE public.email_notification_events TO postgres;

GRANT REFERENCES ON TABLE public.email_notification_events TO postgres;

GRANT TRIGGER ON TABLE public.email_notification_events TO postgres;

GRANT MAINTAIN ON TABLE public.email_notification_events TO postgres;

GRANT INSERT ON TABLE public.email_notification_events TO service_role;

GRANT SELECT ON TABLE public.email_notification_events TO service_role;

GRANT UPDATE ON TABLE public.email_notification_events TO service_role;

GRANT DELETE ON TABLE public.email_notification_events TO service_role;

GRANT TRUNCATE ON TABLE public.email_notification_events TO service_role;

GRANT REFERENCES ON TABLE public.email_notification_events TO service_role;

GRANT TRIGGER ON TABLE public.email_notification_events TO service_role;

GRANT MAINTAIN ON TABLE public.email_notification_events TO service_role;

GRANT SELECT ON SEQUENCE public.manual_order_number_seq TO postgres;

GRANT UPDATE ON SEQUENCE public.manual_order_number_seq TO postgres;

GRANT USAGE ON SEQUENCE public.manual_order_number_seq TO postgres;

GRANT SELECT ON SEQUENCE public.manual_order_number_seq TO anon;

GRANT UPDATE ON SEQUENCE public.manual_order_number_seq TO anon;

GRANT USAGE ON SEQUENCE public.manual_order_number_seq TO anon;

GRANT SELECT ON SEQUENCE public.manual_order_number_seq TO authenticated;

GRANT UPDATE ON SEQUENCE public.manual_order_number_seq TO authenticated;

GRANT USAGE ON SEQUENCE public.manual_order_number_seq TO authenticated;

GRANT SELECT ON SEQUENCE public.manual_order_number_seq TO service_role;

GRANT UPDATE ON SEQUENCE public.manual_order_number_seq TO service_role;

GRANT USAGE ON SEQUENCE public.manual_order_number_seq TO service_role;

GRANT INSERT ON TABLE public.manual_order_items TO postgres;

GRANT SELECT ON TABLE public.manual_order_items TO postgres;

GRANT UPDATE ON TABLE public.manual_order_items TO postgres;

GRANT DELETE ON TABLE public.manual_order_items TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_items TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_items TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_items TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_items TO postgres;

GRANT INSERT ON TABLE public.manual_order_items TO service_role;

GRANT SELECT ON TABLE public.manual_order_items TO service_role;

GRANT UPDATE ON TABLE public.manual_order_items TO service_role;

GRANT DELETE ON TABLE public.manual_order_items TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_items TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_items TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_items TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_items TO service_role;

GRANT SELECT ON TABLE public.manual_order_items TO authenticated;

GRANT INSERT ON TABLE public.orders TO postgres;

GRANT SELECT ON TABLE public.orders TO postgres;

GRANT UPDATE ON TABLE public.orders TO postgres;

GRANT DELETE ON TABLE public.orders TO postgres;

GRANT TRUNCATE ON TABLE public.orders TO postgres;

GRANT REFERENCES ON TABLE public.orders TO postgres;

GRANT TRIGGER ON TABLE public.orders TO postgres;

GRANT MAINTAIN ON TABLE public.orders TO postgres;

GRANT INSERT ON TABLE public.orders TO service_role;

GRANT SELECT ON TABLE public.orders TO service_role;

GRANT UPDATE ON TABLE public.orders TO service_role;

GRANT DELETE ON TABLE public.orders TO service_role;

GRANT TRUNCATE ON TABLE public.orders TO service_role;

GRANT REFERENCES ON TABLE public.orders TO service_role;

GRANT TRIGGER ON TABLE public.orders TO service_role;

GRANT MAINTAIN ON TABLE public.orders TO service_role;

GRANT SELECT ON TABLE public.orders TO authenticated;

GRANT UPDATE ON TABLE public.orders TO authenticated;

GRANT INSERT ON TABLE public.vendor_order_pickups TO postgres;

GRANT SELECT ON TABLE public.vendor_order_pickups TO postgres;

GRANT UPDATE ON TABLE public.vendor_order_pickups TO postgres;

GRANT DELETE ON TABLE public.vendor_order_pickups TO postgres;

GRANT TRUNCATE ON TABLE public.vendor_order_pickups TO postgres;

GRANT REFERENCES ON TABLE public.vendor_order_pickups TO postgres;

GRANT TRIGGER ON TABLE public.vendor_order_pickups TO postgres;

GRANT MAINTAIN ON TABLE public.vendor_order_pickups TO postgres;

GRANT INSERT ON TABLE public.vendor_order_pickups TO service_role;

GRANT SELECT ON TABLE public.vendor_order_pickups TO service_role;

GRANT UPDATE ON TABLE public.vendor_order_pickups TO service_role;

GRANT DELETE ON TABLE public.vendor_order_pickups TO service_role;

GRANT TRUNCATE ON TABLE public.vendor_order_pickups TO service_role;

GRANT REFERENCES ON TABLE public.vendor_order_pickups TO service_role;

GRANT TRIGGER ON TABLE public.vendor_order_pickups TO service_role;

GRANT MAINTAIN ON TABLE public.vendor_order_pickups TO service_role;

GRANT SELECT ON TABLE public.vendor_order_pickups TO authenticated;

GRANT INSERT ON TABLE public.cart_items TO postgres;

GRANT SELECT ON TABLE public.cart_items TO postgres;

GRANT UPDATE ON TABLE public.cart_items TO postgres;

GRANT DELETE ON TABLE public.cart_items TO postgres;

GRANT TRUNCATE ON TABLE public.cart_items TO postgres;

GRANT REFERENCES ON TABLE public.cart_items TO postgres;

GRANT TRIGGER ON TABLE public.cart_items TO postgres;

GRANT MAINTAIN ON TABLE public.cart_items TO postgres;

GRANT INSERT ON TABLE public.cart_items TO service_role;

GRANT SELECT ON TABLE public.cart_items TO service_role;

GRANT UPDATE ON TABLE public.cart_items TO service_role;

GRANT DELETE ON TABLE public.cart_items TO service_role;

GRANT TRUNCATE ON TABLE public.cart_items TO service_role;

GRANT REFERENCES ON TABLE public.cart_items TO service_role;

GRANT TRIGGER ON TABLE public.cart_items TO service_role;

GRANT MAINTAIN ON TABLE public.cart_items TO service_role;

GRANT INSERT ON TABLE public.cart_items TO authenticated;

GRANT SELECT ON TABLE public.cart_items TO authenticated;

GRANT UPDATE ON TABLE public.cart_items TO authenticated;

GRANT DELETE ON TABLE public.cart_items TO authenticated;

GRANT INSERT ON TABLE public.product_campaigns TO postgres;

GRANT SELECT ON TABLE public.product_campaigns TO postgres;

GRANT UPDATE ON TABLE public.product_campaigns TO postgres;

GRANT DELETE ON TABLE public.product_campaigns TO postgres;

GRANT TRUNCATE ON TABLE public.product_campaigns TO postgres;

GRANT REFERENCES ON TABLE public.product_campaigns TO postgres;

GRANT TRIGGER ON TABLE public.product_campaigns TO postgres;

GRANT MAINTAIN ON TABLE public.product_campaigns TO postgres;

GRANT INSERT ON TABLE public.product_campaigns TO service_role;

GRANT SELECT ON TABLE public.product_campaigns TO service_role;

GRANT UPDATE ON TABLE public.product_campaigns TO service_role;

GRANT DELETE ON TABLE public.product_campaigns TO service_role;

GRANT TRUNCATE ON TABLE public.product_campaigns TO service_role;

GRANT REFERENCES ON TABLE public.product_campaigns TO service_role;

GRANT TRIGGER ON TABLE public.product_campaigns TO service_role;

GRANT MAINTAIN ON TABLE public.product_campaigns TO service_role;

GRANT INSERT ON TABLE public.product_campaigns TO authenticated;

GRANT SELECT ON TABLE public.product_campaigns TO authenticated;

GRANT UPDATE ON TABLE public.product_campaigns TO authenticated;

GRANT DELETE ON TABLE public.product_campaigns TO authenticated;

GRANT SELECT ON TABLE public.product_campaigns TO anon;

GRANT INSERT ON TABLE public.product_campaign_items TO postgres;

GRANT SELECT ON TABLE public.product_campaign_items TO postgres;

GRANT UPDATE ON TABLE public.product_campaign_items TO postgres;

GRANT DELETE ON TABLE public.product_campaign_items TO postgres;

GRANT TRUNCATE ON TABLE public.product_campaign_items TO postgres;

GRANT REFERENCES ON TABLE public.product_campaign_items TO postgres;

GRANT TRIGGER ON TABLE public.product_campaign_items TO postgres;

GRANT MAINTAIN ON TABLE public.product_campaign_items TO postgres;

GRANT INSERT ON TABLE public.product_campaign_items TO service_role;

GRANT SELECT ON TABLE public.product_campaign_items TO service_role;

GRANT UPDATE ON TABLE public.product_campaign_items TO service_role;

GRANT DELETE ON TABLE public.product_campaign_items TO service_role;

GRANT TRUNCATE ON TABLE public.product_campaign_items TO service_role;

GRANT REFERENCES ON TABLE public.product_campaign_items TO service_role;

GRANT TRIGGER ON TABLE public.product_campaign_items TO service_role;

GRANT MAINTAIN ON TABLE public.product_campaign_items TO service_role;

GRANT INSERT ON TABLE public.product_campaign_items TO authenticated;

GRANT SELECT ON TABLE public.product_campaign_items TO authenticated;

GRANT UPDATE ON TABLE public.product_campaign_items TO authenticated;

GRANT DELETE ON TABLE public.product_campaign_items TO authenticated;

GRANT SELECT ON TABLE public.product_campaign_items TO anon;

GRANT INSERT ON TABLE public.commission_settings TO postgres;

GRANT SELECT ON TABLE public.commission_settings TO postgres;

GRANT UPDATE ON TABLE public.commission_settings TO postgres;

GRANT DELETE ON TABLE public.commission_settings TO postgres;

GRANT TRUNCATE ON TABLE public.commission_settings TO postgres;

GRANT REFERENCES ON TABLE public.commission_settings TO postgres;

GRANT TRIGGER ON TABLE public.commission_settings TO postgres;

GRANT MAINTAIN ON TABLE public.commission_settings TO postgres;

GRANT INSERT ON TABLE public.commission_settings TO service_role;

GRANT SELECT ON TABLE public.commission_settings TO service_role;

GRANT UPDATE ON TABLE public.commission_settings TO service_role;

GRANT DELETE ON TABLE public.commission_settings TO service_role;

GRANT TRUNCATE ON TABLE public.commission_settings TO service_role;

GRANT REFERENCES ON TABLE public.commission_settings TO service_role;

GRANT TRIGGER ON TABLE public.commission_settings TO service_role;

GRANT MAINTAIN ON TABLE public.commission_settings TO service_role;

GRANT INSERT ON TABLE public.driver_assignment_history TO postgres;

GRANT SELECT ON TABLE public.driver_assignment_history TO postgres;

GRANT UPDATE ON TABLE public.driver_assignment_history TO postgres;

GRANT DELETE ON TABLE public.driver_assignment_history TO postgres;

GRANT TRUNCATE ON TABLE public.driver_assignment_history TO postgres;

GRANT REFERENCES ON TABLE public.driver_assignment_history TO postgres;

GRANT TRIGGER ON TABLE public.driver_assignment_history TO postgres;

GRANT MAINTAIN ON TABLE public.driver_assignment_history TO postgres;

GRANT INSERT ON TABLE public.driver_assignment_history TO service_role;

GRANT SELECT ON TABLE public.driver_assignment_history TO service_role;

GRANT UPDATE ON TABLE public.driver_assignment_history TO service_role;

GRANT DELETE ON TABLE public.driver_assignment_history TO service_role;

GRANT TRUNCATE ON TABLE public.driver_assignment_history TO service_role;

GRANT REFERENCES ON TABLE public.driver_assignment_history TO service_role;

GRANT TRIGGER ON TABLE public.driver_assignment_history TO service_role;

GRANT MAINTAIN ON TABLE public.driver_assignment_history TO service_role;

GRANT SELECT ON TABLE public.driver_assignment_history TO authenticated;

GRANT INSERT ON TABLE public.customer_addresses TO postgres;

GRANT SELECT ON TABLE public.customer_addresses TO postgres;

GRANT UPDATE ON TABLE public.customer_addresses TO postgres;

GRANT DELETE ON TABLE public.customer_addresses TO postgres;

GRANT TRUNCATE ON TABLE public.customer_addresses TO postgres;

GRANT REFERENCES ON TABLE public.customer_addresses TO postgres;

GRANT TRIGGER ON TABLE public.customer_addresses TO postgres;

GRANT MAINTAIN ON TABLE public.customer_addresses TO postgres;

GRANT INSERT ON TABLE public.customer_addresses TO service_role;

GRANT SELECT ON TABLE public.customer_addresses TO service_role;

GRANT UPDATE ON TABLE public.customer_addresses TO service_role;

GRANT DELETE ON TABLE public.customer_addresses TO service_role;

GRANT TRUNCATE ON TABLE public.customer_addresses TO service_role;

GRANT REFERENCES ON TABLE public.customer_addresses TO service_role;

GRANT TRIGGER ON TABLE public.customer_addresses TO service_role;

GRANT MAINTAIN ON TABLE public.customer_addresses TO service_role;

GRANT INSERT ON TABLE public.customer_addresses TO authenticated;

GRANT SELECT ON TABLE public.customer_addresses TO authenticated;

GRANT UPDATE ON TABLE public.customer_addresses TO authenticated;

GRANT DELETE ON TABLE public.customer_addresses TO authenticated;

GRANT INSERT ON TABLE public.customer_driver_access TO postgres;

GRANT SELECT ON TABLE public.customer_driver_access TO postgres;

GRANT UPDATE ON TABLE public.customer_driver_access TO postgres;

GRANT DELETE ON TABLE public.customer_driver_access TO postgres;

GRANT TRUNCATE ON TABLE public.customer_driver_access TO postgres;

GRANT REFERENCES ON TABLE public.customer_driver_access TO postgres;

GRANT TRIGGER ON TABLE public.customer_driver_access TO postgres;

GRANT MAINTAIN ON TABLE public.customer_driver_access TO postgres;

GRANT INSERT ON TABLE public.customer_driver_access TO anon;

GRANT SELECT ON TABLE public.customer_driver_access TO anon;

GRANT UPDATE ON TABLE public.customer_driver_access TO anon;

GRANT DELETE ON TABLE public.customer_driver_access TO anon;

GRANT TRUNCATE ON TABLE public.customer_driver_access TO anon;

GRANT REFERENCES ON TABLE public.customer_driver_access TO anon;

GRANT TRIGGER ON TABLE public.customer_driver_access TO anon;

GRANT MAINTAIN ON TABLE public.customer_driver_access TO anon;

GRANT INSERT ON TABLE public.customer_driver_access TO authenticated;

GRANT SELECT ON TABLE public.customer_driver_access TO authenticated;

GRANT UPDATE ON TABLE public.customer_driver_access TO authenticated;

GRANT DELETE ON TABLE public.customer_driver_access TO authenticated;

GRANT TRUNCATE ON TABLE public.customer_driver_access TO authenticated;

GRANT REFERENCES ON TABLE public.customer_driver_access TO authenticated;

GRANT TRIGGER ON TABLE public.customer_driver_access TO authenticated;

GRANT MAINTAIN ON TABLE public.customer_driver_access TO authenticated;

GRANT INSERT ON TABLE public.customer_driver_access TO service_role;

GRANT SELECT ON TABLE public.customer_driver_access TO service_role;

GRANT UPDATE ON TABLE public.customer_driver_access TO service_role;

GRANT DELETE ON TABLE public.customer_driver_access TO service_role;

GRANT TRUNCATE ON TABLE public.customer_driver_access TO service_role;

GRANT REFERENCES ON TABLE public.customer_driver_access TO service_role;

GRANT TRIGGER ON TABLE public.customer_driver_access TO service_role;

GRANT MAINTAIN ON TABLE public.customer_driver_access TO service_role;

GRANT INSERT ON TABLE public.driver_applications TO postgres;

GRANT SELECT ON TABLE public.driver_applications TO postgres;

GRANT UPDATE ON TABLE public.driver_applications TO postgres;

GRANT DELETE ON TABLE public.driver_applications TO postgres;

GRANT TRUNCATE ON TABLE public.driver_applications TO postgres;

GRANT REFERENCES ON TABLE public.driver_applications TO postgres;

GRANT TRIGGER ON TABLE public.driver_applications TO postgres;

GRANT MAINTAIN ON TABLE public.driver_applications TO postgres;

GRANT INSERT ON TABLE public.driver_applications TO anon;

GRANT SELECT ON TABLE public.driver_applications TO anon;

GRANT UPDATE ON TABLE public.driver_applications TO anon;

GRANT DELETE ON TABLE public.driver_applications TO anon;

GRANT TRUNCATE ON TABLE public.driver_applications TO anon;

GRANT REFERENCES ON TABLE public.driver_applications TO anon;

GRANT TRIGGER ON TABLE public.driver_applications TO anon;

GRANT MAINTAIN ON TABLE public.driver_applications TO anon;

GRANT SELECT ON TABLE public.driver_applications TO authenticated;

GRANT UPDATE ON TABLE public.driver_applications TO authenticated;

GRANT DELETE ON TABLE public.driver_applications TO authenticated;

GRANT TRUNCATE ON TABLE public.driver_applications TO authenticated;

GRANT REFERENCES ON TABLE public.driver_applications TO authenticated;

GRANT TRIGGER ON TABLE public.driver_applications TO authenticated;

GRANT MAINTAIN ON TABLE public.driver_applications TO authenticated;

GRANT INSERT ON TABLE public.driver_applications TO service_role;

GRANT SELECT ON TABLE public.driver_applications TO service_role;

GRANT UPDATE ON TABLE public.driver_applications TO service_role;

GRANT DELETE ON TABLE public.driver_applications TO service_role;

GRANT TRUNCATE ON TABLE public.driver_applications TO service_role;

GRANT REFERENCES ON TABLE public.driver_applications TO service_role;

GRANT TRIGGER ON TABLE public.driver_applications TO service_role;

GRANT MAINTAIN ON TABLE public.driver_applications TO service_role;

GRANT INSERT ON TABLE public.product_videos TO postgres;

GRANT SELECT ON TABLE public.product_videos TO postgres;

GRANT UPDATE ON TABLE public.product_videos TO postgres;

GRANT DELETE ON TABLE public.product_videos TO postgres;

GRANT TRUNCATE ON TABLE public.product_videos TO postgres;

GRANT REFERENCES ON TABLE public.product_videos TO postgres;

GRANT TRIGGER ON TABLE public.product_videos TO postgres;

GRANT MAINTAIN ON TABLE public.product_videos TO postgres;

GRANT INSERT ON TABLE public.product_videos TO anon;

GRANT SELECT ON TABLE public.product_videos TO anon;

GRANT UPDATE ON TABLE public.product_videos TO anon;

GRANT DELETE ON TABLE public.product_videos TO anon;

GRANT TRUNCATE ON TABLE public.product_videos TO anon;

GRANT REFERENCES ON TABLE public.product_videos TO anon;

GRANT TRIGGER ON TABLE public.product_videos TO anon;

GRANT MAINTAIN ON TABLE public.product_videos TO anon;

GRANT INSERT ON TABLE public.product_videos TO authenticated;

GRANT SELECT ON TABLE public.product_videos TO authenticated;

GRANT UPDATE ON TABLE public.product_videos TO authenticated;

GRANT DELETE ON TABLE public.product_videos TO authenticated;

GRANT TRUNCATE ON TABLE public.product_videos TO authenticated;

GRANT REFERENCES ON TABLE public.product_videos TO authenticated;

GRANT TRIGGER ON TABLE public.product_videos TO authenticated;

GRANT MAINTAIN ON TABLE public.product_videos TO authenticated;

GRANT INSERT ON TABLE public.product_videos TO service_role;

GRANT SELECT ON TABLE public.product_videos TO service_role;

GRANT UPDATE ON TABLE public.product_videos TO service_role;

GRANT DELETE ON TABLE public.product_videos TO service_role;

GRANT TRUNCATE ON TABLE public.product_videos TO service_role;

GRANT REFERENCES ON TABLE public.product_videos TO service_role;

GRANT TRIGGER ON TABLE public.product_videos TO service_role;

GRANT MAINTAIN ON TABLE public.product_videos TO service_role;

GRANT INSERT ON TABLE public.admin_refund_records TO postgres;

GRANT SELECT ON TABLE public.admin_refund_records TO postgres;

GRANT UPDATE ON TABLE public.admin_refund_records TO postgres;

GRANT DELETE ON TABLE public.admin_refund_records TO postgres;

GRANT TRUNCATE ON TABLE public.admin_refund_records TO postgres;

GRANT REFERENCES ON TABLE public.admin_refund_records TO postgres;

GRANT TRIGGER ON TABLE public.admin_refund_records TO postgres;

GRANT MAINTAIN ON TABLE public.admin_refund_records TO postgres;

GRANT INSERT ON TABLE public.admin_refund_records TO service_role;

GRANT SELECT ON TABLE public.admin_refund_records TO service_role;

GRANT UPDATE ON TABLE public.admin_refund_records TO service_role;

GRANT DELETE ON TABLE public.admin_refund_records TO service_role;

GRANT TRUNCATE ON TABLE public.admin_refund_records TO service_role;

GRANT REFERENCES ON TABLE public.admin_refund_records TO service_role;

GRANT TRIGGER ON TABLE public.admin_refund_records TO service_role;

GRANT MAINTAIN ON TABLE public.admin_refund_records TO service_role;

GRANT SELECT ON TABLE public.admin_refund_records TO authenticated;

GRANT INSERT ON TABLE public.vendor_settlement_batches TO postgres;

GRANT SELECT ON TABLE public.vendor_settlement_batches TO postgres;

GRANT UPDATE ON TABLE public.vendor_settlement_batches TO postgres;

GRANT DELETE ON TABLE public.vendor_settlement_batches TO postgres;

GRANT TRUNCATE ON TABLE public.vendor_settlement_batches TO postgres;

GRANT REFERENCES ON TABLE public.vendor_settlement_batches TO postgres;

GRANT TRIGGER ON TABLE public.vendor_settlement_batches TO postgres;

GRANT MAINTAIN ON TABLE public.vendor_settlement_batches TO postgres;

GRANT INSERT ON TABLE public.vendor_settlement_batches TO service_role;

GRANT SELECT ON TABLE public.vendor_settlement_batches TO service_role;

GRANT UPDATE ON TABLE public.vendor_settlement_batches TO service_role;

GRANT DELETE ON TABLE public.vendor_settlement_batches TO service_role;

GRANT TRUNCATE ON TABLE public.vendor_settlement_batches TO service_role;

GRANT REFERENCES ON TABLE public.vendor_settlement_batches TO service_role;

GRANT TRIGGER ON TABLE public.vendor_settlement_batches TO service_role;

GRANT MAINTAIN ON TABLE public.vendor_settlement_batches TO service_role;

GRANT SELECT ON TABLE public.vendor_settlement_batches TO authenticated;

GRANT INSERT ON TABLE public.vendor_settlement_items TO postgres;

GRANT SELECT ON TABLE public.vendor_settlement_items TO postgres;

GRANT UPDATE ON TABLE public.vendor_settlement_items TO postgres;

GRANT DELETE ON TABLE public.vendor_settlement_items TO postgres;

GRANT TRUNCATE ON TABLE public.vendor_settlement_items TO postgres;

GRANT REFERENCES ON TABLE public.vendor_settlement_items TO postgres;

GRANT TRIGGER ON TABLE public.vendor_settlement_items TO postgres;

GRANT MAINTAIN ON TABLE public.vendor_settlement_items TO postgres;

GRANT INSERT ON TABLE public.vendor_settlement_items TO service_role;

GRANT SELECT ON TABLE public.vendor_settlement_items TO service_role;

GRANT UPDATE ON TABLE public.vendor_settlement_items TO service_role;

GRANT DELETE ON TABLE public.vendor_settlement_items TO service_role;

GRANT TRUNCATE ON TABLE public.vendor_settlement_items TO service_role;

GRANT REFERENCES ON TABLE public.vendor_settlement_items TO service_role;

GRANT TRIGGER ON TABLE public.vendor_settlement_items TO service_role;

GRANT MAINTAIN ON TABLE public.vendor_settlement_items TO service_role;

GRANT SELECT ON TABLE public.vendor_settlement_items TO authenticated;

GRANT INSERT ON TABLE public.driver_assignments TO postgres;

GRANT SELECT ON TABLE public.driver_assignments TO postgres;

GRANT UPDATE ON TABLE public.driver_assignments TO postgres;

GRANT DELETE ON TABLE public.driver_assignments TO postgres;

GRANT TRUNCATE ON TABLE public.driver_assignments TO postgres;

GRANT REFERENCES ON TABLE public.driver_assignments TO postgres;

GRANT TRIGGER ON TABLE public.driver_assignments TO postgres;

GRANT MAINTAIN ON TABLE public.driver_assignments TO postgres;

GRANT INSERT ON TABLE public.driver_assignments TO anon;

GRANT SELECT ON TABLE public.driver_assignments TO anon;

GRANT UPDATE ON TABLE public.driver_assignments TO anon;

GRANT DELETE ON TABLE public.driver_assignments TO anon;

GRANT TRUNCATE ON TABLE public.driver_assignments TO anon;

GRANT REFERENCES ON TABLE public.driver_assignments TO anon;

GRANT TRIGGER ON TABLE public.driver_assignments TO anon;

GRANT MAINTAIN ON TABLE public.driver_assignments TO anon;

GRANT INSERT ON TABLE public.driver_assignments TO authenticated;

GRANT SELECT ON TABLE public.driver_assignments TO authenticated;

GRANT UPDATE ON TABLE public.driver_assignments TO authenticated;

GRANT DELETE ON TABLE public.driver_assignments TO authenticated;

GRANT TRUNCATE ON TABLE public.driver_assignments TO authenticated;

GRANT REFERENCES ON TABLE public.driver_assignments TO authenticated;

GRANT TRIGGER ON TABLE public.driver_assignments TO authenticated;

GRANT MAINTAIN ON TABLE public.driver_assignments TO authenticated;

GRANT INSERT ON TABLE public.driver_assignments TO service_role;

GRANT SELECT ON TABLE public.driver_assignments TO service_role;

GRANT UPDATE ON TABLE public.driver_assignments TO service_role;

GRANT DELETE ON TABLE public.driver_assignments TO service_role;

GRANT TRUNCATE ON TABLE public.driver_assignments TO service_role;

GRANT REFERENCES ON TABLE public.driver_assignments TO service_role;

GRANT TRIGGER ON TABLE public.driver_assignments TO service_role;

GRANT MAINTAIN ON TABLE public.driver_assignments TO service_role;

GRANT INSERT ON TABLE public.driver_delivery_events TO postgres;

GRANT SELECT ON TABLE public.driver_delivery_events TO postgres;

GRANT UPDATE ON TABLE public.driver_delivery_events TO postgres;

GRANT DELETE ON TABLE public.driver_delivery_events TO postgres;

GRANT TRUNCATE ON TABLE public.driver_delivery_events TO postgres;

GRANT REFERENCES ON TABLE public.driver_delivery_events TO postgres;

GRANT TRIGGER ON TABLE public.driver_delivery_events TO postgres;

GRANT MAINTAIN ON TABLE public.driver_delivery_events TO postgres;

GRANT INSERT ON TABLE public.driver_delivery_events TO anon;

GRANT SELECT ON TABLE public.driver_delivery_events TO anon;

GRANT UPDATE ON TABLE public.driver_delivery_events TO anon;

GRANT DELETE ON TABLE public.driver_delivery_events TO anon;

GRANT TRUNCATE ON TABLE public.driver_delivery_events TO anon;

GRANT REFERENCES ON TABLE public.driver_delivery_events TO anon;

GRANT TRIGGER ON TABLE public.driver_delivery_events TO anon;

GRANT MAINTAIN ON TABLE public.driver_delivery_events TO anon;

GRANT INSERT ON TABLE public.driver_delivery_events TO authenticated;

GRANT SELECT ON TABLE public.driver_delivery_events TO authenticated;

GRANT UPDATE ON TABLE public.driver_delivery_events TO authenticated;

GRANT DELETE ON TABLE public.driver_delivery_events TO authenticated;

GRANT TRUNCATE ON TABLE public.driver_delivery_events TO authenticated;

GRANT REFERENCES ON TABLE public.driver_delivery_events TO authenticated;

GRANT TRIGGER ON TABLE public.driver_delivery_events TO authenticated;

GRANT MAINTAIN ON TABLE public.driver_delivery_events TO authenticated;

GRANT INSERT ON TABLE public.driver_delivery_events TO service_role;

GRANT SELECT ON TABLE public.driver_delivery_events TO service_role;

GRANT UPDATE ON TABLE public.driver_delivery_events TO service_role;

GRANT DELETE ON TABLE public.driver_delivery_events TO service_role;

GRANT TRUNCATE ON TABLE public.driver_delivery_events TO service_role;

GRANT REFERENCES ON TABLE public.driver_delivery_events TO service_role;

GRANT TRIGGER ON TABLE public.driver_delivery_events TO service_role;

GRANT MAINTAIN ON TABLE public.driver_delivery_events TO service_role;

GRANT INSERT ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT SELECT ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT UPDATE ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT DELETE ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_delivery_otp_secrets TO postgres;

GRANT INSERT ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT SELECT ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT UPDATE ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT DELETE ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_delivery_otp_secrets TO service_role;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_items TO postgres;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_items TO anon;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_items TO authenticated;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_items TO service_role;

GRANT INSERT ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT SELECT ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT UPDATE ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT DELETE ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignments TO postgres;

GRANT INSERT ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT SELECT ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT UPDATE ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT DELETE ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignments TO authenticated;

GRANT INSERT ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT SELECT ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT UPDATE ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT DELETE ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignments TO service_role;

GRANT INSERT ON TABLE public.manual_order_driver_events TO postgres;

GRANT SELECT ON TABLE public.manual_order_driver_events TO postgres;

GRANT UPDATE ON TABLE public.manual_order_driver_events TO postgres;

GRANT DELETE ON TABLE public.manual_order_driver_events TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_driver_events TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_driver_events TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_driver_events TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_driver_events TO postgres;

GRANT INSERT ON TABLE public.manual_order_driver_events TO anon;

GRANT SELECT ON TABLE public.manual_order_driver_events TO anon;

GRANT UPDATE ON TABLE public.manual_order_driver_events TO anon;

GRANT DELETE ON TABLE public.manual_order_driver_events TO anon;

GRANT TRUNCATE ON TABLE public.manual_order_driver_events TO anon;

GRANT REFERENCES ON TABLE public.manual_order_driver_events TO anon;

GRANT TRIGGER ON TABLE public.manual_order_driver_events TO anon;

GRANT MAINTAIN ON TABLE public.manual_order_driver_events TO anon;

GRANT INSERT ON TABLE public.manual_order_driver_events TO authenticated;

GRANT SELECT ON TABLE public.manual_order_driver_events TO authenticated;

GRANT UPDATE ON TABLE public.manual_order_driver_events TO authenticated;

GRANT DELETE ON TABLE public.manual_order_driver_events TO authenticated;

GRANT TRUNCATE ON TABLE public.manual_order_driver_events TO authenticated;

GRANT REFERENCES ON TABLE public.manual_order_driver_events TO authenticated;

GRANT TRIGGER ON TABLE public.manual_order_driver_events TO authenticated;

GRANT MAINTAIN ON TABLE public.manual_order_driver_events TO authenticated;

GRANT INSERT ON TABLE public.manual_order_driver_events TO service_role;

GRANT SELECT ON TABLE public.manual_order_driver_events TO service_role;

GRANT UPDATE ON TABLE public.manual_order_driver_events TO service_role;

GRANT DELETE ON TABLE public.manual_order_driver_events TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_driver_events TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_driver_events TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_driver_events TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_driver_events TO service_role;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_updates TO postgres;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_updates TO anon;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_updates TO authenticated;

GRANT INSERT ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT SELECT ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT UPDATE ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT DELETE ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT TRUNCATE ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT REFERENCES ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT TRIGGER ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT MAINTAIN ON TABLE public.manual_order_driver_assignment_updates TO service_role;

GRANT INSERT ON TABLE public.seller_profiles TO postgres;

GRANT SELECT ON TABLE public.seller_profiles TO postgres;

GRANT UPDATE ON TABLE public.seller_profiles TO postgres;

GRANT DELETE ON TABLE public.seller_profiles TO postgres;

GRANT TRUNCATE ON TABLE public.seller_profiles TO postgres;

GRANT REFERENCES ON TABLE public.seller_profiles TO postgres;

GRANT TRIGGER ON TABLE public.seller_profiles TO postgres;

GRANT MAINTAIN ON TABLE public.seller_profiles TO postgres;

GRANT INSERT ON TABLE public.seller_profiles TO service_role;

GRANT SELECT ON TABLE public.seller_profiles TO service_role;

GRANT UPDATE ON TABLE public.seller_profiles TO service_role;

GRANT DELETE ON TABLE public.seller_profiles TO service_role;

GRANT TRUNCATE ON TABLE public.seller_profiles TO service_role;

GRANT REFERENCES ON TABLE public.seller_profiles TO service_role;

GRANT TRIGGER ON TABLE public.seller_profiles TO service_role;

GRANT MAINTAIN ON TABLE public.seller_profiles TO service_role;

GRANT INSERT ON TABLE public.seller_profiles TO authenticated;

GRANT SELECT ON TABLE public.seller_profiles TO authenticated;

GRANT UPDATE ON TABLE public.seller_profiles TO authenticated;

GRANT INSERT ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT SELECT ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT UPDATE ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT DELETE ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT TRUNCATE ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT REFERENCES ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT TRIGGER ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT MAINTAIN ON TABLE private.vendor_cnic_retention_queue TO postgres;

GRANT INSERT ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT SELECT ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT UPDATE ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT DELETE ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT TRUNCATE ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT REFERENCES ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT TRIGGER ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT MAINTAIN ON TABLE private.vendor_cnic_retention_queue TO service_role;

GRANT INSERT ON TABLE public.delivery_pricing_settings TO postgres;

GRANT SELECT ON TABLE public.delivery_pricing_settings TO postgres;

GRANT UPDATE ON TABLE public.delivery_pricing_settings TO postgres;

GRANT DELETE ON TABLE public.delivery_pricing_settings TO postgres;

GRANT TRUNCATE ON TABLE public.delivery_pricing_settings TO postgres;

GRANT REFERENCES ON TABLE public.delivery_pricing_settings TO postgres;

GRANT TRIGGER ON TABLE public.delivery_pricing_settings TO postgres;

GRANT MAINTAIN ON TABLE public.delivery_pricing_settings TO postgres;

GRANT INSERT ON TABLE public.delivery_pricing_settings TO service_role;

GRANT SELECT ON TABLE public.delivery_pricing_settings TO service_role;

GRANT UPDATE ON TABLE public.delivery_pricing_settings TO service_role;

GRANT DELETE ON TABLE public.delivery_pricing_settings TO service_role;

GRANT TRUNCATE ON TABLE public.delivery_pricing_settings TO service_role;

GRANT REFERENCES ON TABLE public.delivery_pricing_settings TO service_role;

GRANT TRIGGER ON TABLE public.delivery_pricing_settings TO service_role;

GRANT MAINTAIN ON TABLE public.delivery_pricing_settings TO service_role;
