CREATE TABLE "party_nights" (
  "id" TEXT NOT NULL,
  "created_by" TEXT NOT NULL,
  "creation_request_id" TEXT NOT NULL,
  "creation_hash" TEXT NOT NULL,
  "facilitator_id" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "party_nights_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "party_nights_created_by_creation_request_id_key" ON "party_nights"("created_by", "creation_request_id");
ALTER TABLE "party_nights" ADD CONSTRAINT "party_nights_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "games" ADD COLUMN "party_night_id" TEXT;
CREATE INDEX "games_party_night_id_idx" ON "games"("party_night_id");
ALTER TABLE "games" ADD CONSTRAINT "games_party_night_id_fkey" FOREIGN KEY ("party_night_id") REFERENCES "party_nights"("id") ON DELETE SET NULL ON UPDATE CASCADE;
