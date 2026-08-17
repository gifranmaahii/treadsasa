-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "connectedAppId" TEXT,
ADD COLUMN     "connectionOrder" INTEGER NOT NULL DEFAULT 0;
