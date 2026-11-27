-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "full_name" TEXT,
    "phone" TEXT,
    "password_hash" TEXT,
    "avatar_url" TEXT,
    "device_token" TEXT,
    "tier" TEXT NOT NULL DEFAULT 'FREE',
    "credits" INTEGER NOT NULL DEFAULT 100,
    "default_lat" DOUBLE PRECISION,
    "default_lng" DOUBLE PRECISION,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scarcity_targets" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "name" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'POPMART',
    "spu_ext_id" TEXT,
    "sku_id" TEXT,
    "target_url" TEXT NOT NULL,
    "image_url" TEXT,
    "price" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "stock_status" TEXT NOT NULL DEFAULT 'OUT_OF_STOCK',
    "available_boxes" INTEGER NOT NULL DEFAULT 0,
    "check_interval_sec" INTEGER NOT NULL DEFAULT 30,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_http_status" INTEGER,
    "last_checked_at" TIMESTAMP(3),
    "last_restock_at" TIMESTAMP(3),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scarcity_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "smart_queues" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "priority_score" INTEGER NOT NULL DEFAULT 0,
    "credits_staked" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "auto_reserve" BOOLEAN NOT NULL DEFAULT false,
    "reserved_box_no" TEXT,
    "checkout_url" TEXT,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notified_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "smart_queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drop_alert_logs" (
    "id" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "user_id" TEXT,
    "alert_type" TEXT NOT NULL DEFAULT 'RESTOCK',
    "channel" TEXT NOT NULL DEFAULT 'PUSH',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "checkout_url" TEXT,
    "payload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drop_alert_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_venues" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "category" TEXT NOT NULL DEFAULT 'CAFE',
    "address" TEXT NOT NULL,
    "district" TEXT,
    "city" TEXT NOT NULL DEFAULT 'Ho Chi Minh',
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.5,
    "price_range" TEXT,
    "open_hours" TEXT,
    "image_url" TEXT,
    "is_partner" BOOLEAN NOT NULL DEFAULT true,
    "commission_rate" DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    "amenities" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partner_venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_transactions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "reference_id" TEXT,
    "description" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "scarcity_targets_platform_spu_ext_id_idx" ON "scarcity_targets"("platform", "spu_ext_id");

-- CreateIndex
CREATE INDEX "scarcity_targets_stock_status_is_active_idx" ON "scarcity_targets"("stock_status", "is_active");

-- CreateIndex
CREATE INDEX "smart_queues_target_id_status_priority_score_idx" ON "smart_queues"("target_id", "status", "priority_score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "smart_queues_user_id_target_id_key" ON "smart_queues"("user_id", "target_id");

-- CreateIndex
CREATE INDEX "drop_alert_logs_target_id_detected_at_idx" ON "drop_alert_logs"("target_id", "detected_at");

-- CreateIndex
CREATE INDEX "drop_alert_logs_user_id_sent_at_idx" ON "drop_alert_logs"("user_id", "sent_at");

-- CreateIndex
CREATE INDEX "partner_venues_city_category_is_active_idx" ON "partner_venues"("city", "category", "is_active");

-- CreateIndex
CREATE INDEX "partner_venues_latitude_longitude_idx" ON "partner_venues"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "credit_transactions_user_id_created_at_idx" ON "credit_transactions"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "scarcity_targets" ADD CONSTRAINT "scarcity_targets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_queues" ADD CONSTRAINT "smart_queues_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_queues" ADD CONSTRAINT "smart_queues_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "scarcity_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drop_alert_logs" ADD CONSTRAINT "drop_alert_logs_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "scarcity_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drop_alert_logs" ADD CONSTRAINT "drop_alert_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_transactions" ADD CONSTRAINT "credit_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
