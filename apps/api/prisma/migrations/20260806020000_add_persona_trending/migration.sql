-- AlterTable
ALTER TABLE "AiPersona" ADD COLUMN     "trendingCache" JSONB DEFAULT '[]',
ADD COLUMN     "trendingFetchedAt" TIMESTAMP(3);
