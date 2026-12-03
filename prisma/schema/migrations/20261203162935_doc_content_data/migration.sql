-- AlterTable
ALTER TABLE "docs" ADD COLUMN     "content_data" JSONB;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "content_item_id" TEXT;
