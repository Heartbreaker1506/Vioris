-- CreateEnum
CREATE TYPE "CurrencyCode" AS ENUM ('USD', 'GBP', 'VND');

-- CreateEnum
CREATE TYPE "CountryCode" AS ENUM ('US', 'UK', 'VN');

-- AlterTable
ALTER TABLE "credit_transactions" ADD COLUMN     "amount_fiat" DECIMAL(14,2),
ADD COLUMN     "currency" "CurrencyCode" NOT NULL DEFAULT 'VND',
ADD COLUMN     "payos_order_code" TEXT;

-- AlterTable
ALTER TABLE "partner_venues" ADD COLUMN     "country_code" "CountryCode" NOT NULL DEFAULT 'VN',
ADD COLUMN     "currency" "CurrencyCode" NOT NULL DEFAULT 'VND',
ADD COLUMN     "google_maps_url" TEXT,
ADD COLUMN     "google_place_id" TEXT,
ADD COLUMN     "review_count" INTEGER,
ADD COLUMN     "security_note" TEXT;

-- AlterTable
ALTER TABLE "scarcity_targets" ADD COLUMN     "base_price_usd" DECIMAL(12,2),
ADD COLUMN     "category" TEXT,
ADD COLUMN     "country_code" "CountryCode" NOT NULL DEFAULT 'US',
ADD COLUMN     "resale_ref_vnd" DECIMAL(14,2),
ADD COLUMN     "retail_price_vnd" DECIMAL(14,2),
ADD COLUMN     "shopify_domain" TEXT,
ADD COLUMN     "shopify_handle" TEXT,
ADD COLUMN     "source_channel" TEXT,
DROP COLUMN "currency",
ADD COLUMN     "currency" "CurrencyCode" NOT NULL DEFAULT 'USD';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "country_code" "CountryCode" NOT NULL DEFAULT 'VN',
ADD COLUMN     "preferred_currency" "CurrencyCode" NOT NULL DEFAULT 'USD';

-- CreateTable
CREATE TABLE "trade_listings" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "target_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "listing_type" TEXT NOT NULL DEFAULT 'SELL',
    "condition" TEXT NOT NULL DEFAULT 'SEALED',
    "base_price_usd" DECIMAL(12,2) NOT NULL,
    "original_amount" DECIMAL(14,2) NOT NULL,
    "currency" "CurrencyCode" NOT NULL DEFAULT 'USD',
    "country_code" "CountryCode" NOT NULL DEFAULT 'VN',
    "wanted_note" TEXT,
    "images" JSONB,
    "meetup_lat" DOUBLE PRECISION,
    "meetup_lng" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trade_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meetup_bookings" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "venue_id" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "deposit_credits_each" INTEGER NOT NULL DEFAULT 30,
    "buyer_deposit_locked" BOOLEAN NOT NULL DEFAULT true,
    "seller_deposit_locked" BOOLEAN NOT NULL DEFAULT true,
    "escrow_status" TEXT NOT NULL DEFAULT 'LOCKED_BOTH',
    "buyer_lat" DOUBLE PRECISION,
    "buyer_lng" DOUBLE PRECISION,
    "seller_lat" DOUBLE PRECISION,
    "seller_lng" DOUBLE PRECISION,
    "fairness_score" DOUBLE PRECISION,
    "route_geojson" JSONB,
    "google_maps_url" TEXT,
    "notes" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meetup_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trade_listings_status_country_code_idx" ON "trade_listings"("status", "country_code");

-- CreateIndex
CREATE INDEX "trade_listings_seller_id_status_idx" ON "trade_listings"("seller_id", "status");

-- CreateIndex
CREATE INDEX "meetup_bookings_buyer_id_escrow_status_idx" ON "meetup_bookings"("buyer_id", "escrow_status");

-- CreateIndex
CREATE INDEX "meetup_bookings_seller_id_escrow_status_idx" ON "meetup_bookings"("seller_id", "escrow_status");

-- CreateIndex
CREATE INDEX "meetup_bookings_listing_id_idx" ON "meetup_bookings"("listing_id");

-- CreateIndex
CREATE INDEX "credit_transactions_payos_order_code_idx" ON "credit_transactions"("payos_order_code");

-- CreateIndex
CREATE UNIQUE INDEX "partner_venues_google_place_id_key" ON "partner_venues"("google_place_id");

-- CreateIndex
CREATE INDEX "partner_venues_country_code_city_is_active_idx" ON "partner_venues"("country_code", "city", "is_active");

-- CreateIndex
CREATE INDEX "scarcity_targets_country_code_platform_idx" ON "scarcity_targets"("country_code", "platform");

-- AddForeignKey
ALTER TABLE "trade_listings" ADD CONSTRAINT "trade_listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_listings" ADD CONSTRAINT "trade_listings_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "scarcity_targets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetup_bookings" ADD CONSTRAINT "meetup_bookings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "trade_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetup_bookings" ADD CONSTRAINT "meetup_bookings_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetup_bookings" ADD CONSTRAINT "meetup_bookings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetup_bookings" ADD CONSTRAINT "meetup_bookings_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "partner_venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

