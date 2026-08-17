-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "locationId" TEXT,
ADD COLUMN     "locationName" TEXT,
ADD COLUMN     "pollOptions" TEXT[],
ADD COLUMN     "textEntities" JSONB,
ADD COLUMN     "threadId" TEXT,
ADD COLUMN     "threadIndex" INTEGER DEFAULT 0,
ADD COLUMN     "topicTag" TEXT;

-- CreateIndex
CREATE INDEX "Post_threadId_threadIndex_idx" ON "Post"("threadId", "threadIndex");
