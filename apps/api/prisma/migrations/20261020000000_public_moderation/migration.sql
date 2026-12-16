CREATE TABLE "public_restrictions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL CHECK ("kind" IN ('PUBLIC_QUEUE', 'PUBLIC_CHAT')),
    "reason" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "public_restrictions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "public_restrictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "public_restrictions_user_id_kind_expires_at_idx" ON "public_restrictions"("user_id", "kind", "expires_at");

CREATE TABLE "moderation_actions" (
    "request_id" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "report_id" TEXT,
    "target_id" TEXT,
    "restriction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("request_id")
);

CREATE INDEX "moderation_actions_report_id_created_at_idx" ON "moderation_actions"("report_id", "created_at");
