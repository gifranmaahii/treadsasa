-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "automationId" TEXT;

-- CreateIndex
CREATE INDEX "Post_automationId_idx" ON "Post"("automationId");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "AiAutomation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
