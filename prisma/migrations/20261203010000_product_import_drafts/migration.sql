CREATE TABLE "ProductImportDraft" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "progress" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductImportDraft_pkey" PRIMARY KEY ("userId", "key")
);
CREATE INDEX "ProductImportDraft_userId_updatedAt_idx" ON "ProductImportDraft"("userId", "updatedAt");
ALTER TABLE "ProductImportDraft" ADD CONSTRAINT "ProductImportDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
