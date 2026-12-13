-- CreateTable
CREATE TABLE "UsageShare" (
    "id" TEXT NOT NULL,
    "efaId" TEXT NOT NULL,
    "energyType" TEXT NOT NULL,
    "usage" TEXT NOT NULL,
    "percent" DOUBLE PRECISION NOT NULL,
    "auditYear" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'AUDIT',

    CONSTRAINT "UsageShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UsageShare_efaId_energyType_usage_key" ON "UsageShare"("efaId", "energyType", "usage");

-- AddForeignKey
ALTER TABLE "UsageShare" ADD CONSTRAINT "UsageShare_efaId_fkey" FOREIGN KEY ("efaId") REFERENCES "EFA"("id") ON DELETE CASCADE ON UPDATE CASCADE;
