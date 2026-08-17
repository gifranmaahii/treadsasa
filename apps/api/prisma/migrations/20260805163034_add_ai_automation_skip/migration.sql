-- CreateTable
CREATE TABLE "AiAutomationSkip" (
    "id" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "slotTime" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiAutomationSkip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiAutomationSkip_accountId_idx" ON "AiAutomationSkip"("accountId");

-- CreateIndex
CREATE INDEX "AiAutomationSkip_slotTime_idx" ON "AiAutomationSkip"("slotTime");

-- CreateIndex
CREATE UNIQUE INDEX "AiAutomationSkip_automationId_slotTime_key" ON "AiAutomationSkip"("automationId", "slotTime");

-- AddForeignKey
ALTER TABLE "AiAutomationSkip" ADD CONSTRAINT "AiAutomationSkip_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "AiAutomation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
