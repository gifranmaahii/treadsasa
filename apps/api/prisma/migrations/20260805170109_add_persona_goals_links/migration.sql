-- AlterTable
ALTER TABLE "AiPersona" ADD COLUMN     "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "links" JSONB DEFAULT '[]';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "ctaLink" JSONB;
