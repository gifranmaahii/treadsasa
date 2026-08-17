-- AlterTable
ALTER TABLE "AiPersona" ADD COLUMN "jobId" TEXT;

-- AlterTable
ALTER TABLE "AiReferenceAnalysis" ADD COLUMN "jobId" TEXT,
ADD COLUMN "strengths" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "AiPersona_jobId_key" ON "AiPersona"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "AiReferenceAnalysis_jobId_key" ON "AiReferenceAnalysis"("jobId");
