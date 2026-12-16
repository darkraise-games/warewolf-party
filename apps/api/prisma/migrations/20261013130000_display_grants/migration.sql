CREATE TABLE "display_grants" (
    "id" TEXT NOT NULL,
    "game_id" TEXT NOT NULL,
    "grant_hash" TEXT,
    "session_hash" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "display_grants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "display_grants_game_id_key" ON "display_grants"("game_id");
CREATE UNIQUE INDEX "display_grants_grant_hash_key" ON "display_grants"("grant_hash");
CREATE UNIQUE INDEX "display_grants_session_hash_key" ON "display_grants"("session_hash");
ALTER TABLE "display_grants" ADD CONSTRAINT "display_grants_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;
