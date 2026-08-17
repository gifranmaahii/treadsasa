-- AlterTable
ALTER TABLE "Media" ADD COLUMN "personaId" TEXT,
ADD COLUMN "title" TEXT,
ADD COLUMN "description" TEXT;

-- CreateIndex
CREATE INDEX "Media_personaId_idx" ON "Media"("personaId");

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AiPersona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
