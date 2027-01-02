-- AlterTable
ALTER TABLE "Provider" ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" UUID,
ADD COLUMN     "suspensionReason" TEXT;

-- AlterTable
ALTER TABLE "ProviderDocument" ADD COLUMN     "fileFormat" TEXT NOT NULL,
ADD COLUMN     "mimeType" TEXT NOT NULL,
ADD COLUMN     "originalName" TEXT NOT NULL,
ADD COLUMN     "sizeBytes" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "moderatedAt" TIMESTAMP(3),
ADD COLUMN     "moderatedById" UUID,
ADD COLUMN     "moderationReason" TEXT,
ADD COLUMN     "photos" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "email" TEXT;

-- CreateIndex
CREATE INDEX "Provider_reviewedById_reviewedAt_idx" ON "Provider"("reviewedById", "reviewedAt");

-- CreateIndex
CREATE INDEX "Service_moderatedById_moderatedAt_idx" ON "Service"("moderatedById", "moderatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- AddForeignKey
ALTER TABLE "Provider" ADD CONSTRAINT "Provider_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
