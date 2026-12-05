-- AlterTable
ALTER TABLE "daily_usages" ADD COLUMN     "doubt_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "parent_id" TEXT;

-- CreateIndex
CREATE INDEX "messages_user_id_parent_id_idx" ON "messages"("user_id", "parent_id");
