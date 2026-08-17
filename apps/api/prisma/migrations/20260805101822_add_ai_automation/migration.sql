-- CreateTable
CREATE TABLE "AiPersona" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "personaType" VARCHAR(20) NOT NULL DEFAULT 'other',
    "displayName" VARCHAR(80) NOT NULL,
    "niche" VARCHAR(200),
    "voiceStyle" VARCHAR(300),
    "bio" VARCHAR(500),
    "language" VARCHAR(10) NOT NULL DEFAULT 'id',
    "targetAudience" JSONB DEFAULT '{}',
    "learningNotes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiPersona_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAutomation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "postsPerDay" INTEGER NOT NULL DEFAULT 1,
    "preferredTimes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta',
    "topicsPool" JSONB,
    "lastRunAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAutomation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiLearningRun" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "personaId" TEXT,
    "metricsSummary" JSONB NOT NULL,
    "insights" TEXT NOT NULL,
    "promptDelta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiLearningRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiReferenceAnalysis" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "sourceType" VARCHAR(20) NOT NULL,
    "sourceMeta" JSONB NOT NULL DEFAULT '{}',
    "rawExcerpt" TEXT,
    "analysis" TEXT NOT NULL,
    "recommendations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiReferenceAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiPersona_userId_idx" ON "AiPersona"("userId");

-- CreateIndex
CREATE INDEX "AiPersona_accountId_idx" ON "AiPersona"("accountId");

-- CreateIndex
CREATE INDEX "AiPersona_isActive_idx" ON "AiPersona"("isActive");

-- CreateIndex
CREATE INDEX "AiAutomation_userId_idx" ON "AiAutomation"("userId");

-- CreateIndex
CREATE INDEX "AiAutomation_accountId_idx" ON "AiAutomation"("accountId");

-- CreateIndex
CREATE INDEX "AiAutomation_enabled_idx" ON "AiAutomation"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "AiAutomation_userId_accountId_key" ON "AiAutomation"("userId", "accountId");

-- CreateIndex
CREATE INDEX "AiLearningRun_accountId_idx" ON "AiLearningRun"("accountId");

-- CreateIndex
CREATE INDEX "AiLearningRun_personaId_idx" ON "AiLearningRun"("personaId");

-- CreateIndex
CREATE INDEX "AiLearningRun_createdAt_idx" ON "AiLearningRun"("createdAt");

-- CreateIndex
CREATE INDEX "AiReferenceAnalysis_userId_idx" ON "AiReferenceAnalysis"("userId");

-- CreateIndex
CREATE INDEX "AiReferenceAnalysis_accountId_idx" ON "AiReferenceAnalysis"("accountId");

-- CreateIndex
CREATE INDEX "AiReferenceAnalysis_createdAt_idx" ON "AiReferenceAnalysis"("createdAt");

-- AddForeignKey
ALTER TABLE "AiPersona" ADD CONSTRAINT "AiPersona_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiPersona" ADD CONSTRAINT "AiPersona_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiAutomation" ADD CONSTRAINT "AiAutomation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiAutomation" ADD CONSTRAINT "AiAutomation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiAutomation" ADD CONSTRAINT "AiAutomation_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AiPersona"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiLearningRun" ADD CONSTRAINT "AiLearningRun_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiLearningRun" ADD CONSTRAINT "AiLearningRun_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AiPersona"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiReferenceAnalysis" ADD CONSTRAINT "AiReferenceAnalysis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiReferenceAnalysis" ADD CONSTRAINT "AiReferenceAnalysis_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
