CREATE TABLE "matchmaking_tickets" (
  "user_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'WAITING',
  "game_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "matchmaking_tickets_pkey" PRIMARY KEY ("user_id")
);
CREATE INDEX "matchmaking_tickets_status_created_at_idx" ON "matchmaking_tickets"("status", "created_at");

CREATE TABLE "player_blocks" (
  "blocker_id" TEXT NOT NULL,
  "blocked_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "player_blocks_pkey" PRIMARY KEY ("blocker_id", "blocked_id")
);

CREATE TABLE "player_reports" (
  "id" TEXT NOT NULL,
  "game_id" TEXT NOT NULL,
  "reporter_id" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "detail" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "player_reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "player_reports_game_id_reporter_id_target_id_key" ON "player_reports"("game_id", "reporter_id", "target_id");
CREATE INDEX "player_reports_status_created_at_idx" ON "player_reports"("status", "created_at");
