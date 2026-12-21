-- CreateTable
CREATE TABLE "OrderWorkspace" (
    "id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "OrderWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Stock" (
    "scope" TEXT NOT NULL,
    "product" INTEGER NOT NULL,
    "sku" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL,

    CONSTRAINT "Stock_pkey" PRIMARY KEY ("scope","product")
);

-- CreateTable
CREATE TABLE "SalesOrder" (
    "scope" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "customer" INTEGER NOT NULL,
    "destination" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SalesOrder_pkey" PRIMARY KEY ("scope","number")
);

-- CreateTable
CREATE TABLE "SalesItem" (
    "scope" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "line" INTEGER NOT NULL,
    "product" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "priceCad" INTEGER NOT NULL,

    CONSTRAINT "SalesItem_pkey" PRIMARY KEY ("scope","number","line")
);

-- CreateTable
CREATE TABLE "OrderActivity" (
    "scope" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "number" INTEGER,
    "message" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OrderActivity_pkey" PRIMARY KEY ("scope","requestId")
);

-- CreateTable
CREATE TABLE "Extraction" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "customer" INTEGER,
    "lines" JSONB NOT NULL,
    "warnings" TEXT[],
    "durationMs" INTEGER NOT NULL,
    "tokens" INTEGER,
    "orderNumber" INTEGER,
    "corrected" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Extraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Stock_scope_sku_key" ON "Stock"("scope", "sku");

-- CreateIndex
CREATE INDEX "SalesOrder_scope_state_idx" ON "SalesOrder"("scope", "state");

-- CreateIndex
CREATE INDEX "OrderActivity_scope_at_idx" ON "OrderActivity"("scope", "at");

-- CreateIndex
CREATE INDEX "Extraction_scope_createdAt_idx" ON "Extraction"("scope", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Extraction_scope_orderNumber_key" ON "Extraction"("scope", "orderNumber");

-- AddForeignKey
ALTER TABLE "Stock" ADD CONSTRAINT "Stock_scope_fkey" FOREIGN KEY ("scope") REFERENCES "OrderWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_scope_fkey" FOREIGN KEY ("scope") REFERENCES "OrderWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesItem" ADD CONSTRAINT "SalesItem_scope_number_fkey" FOREIGN KEY ("scope", "number") REFERENCES "SalesOrder"("scope", "number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderActivity" ADD CONSTRAINT "OrderActivity_scope_fkey" FOREIGN KEY ("scope") REFERENCES "OrderWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Extraction" ADD CONSTRAINT "Extraction_scope_fkey" FOREIGN KEY ("scope") REFERENCES "OrderWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Stock" ADD CHECK ("onHand" >= 0);
ALTER TABLE "SalesItem" ADD CHECK ("quantity" BETWEEN 1 AND 999);
ALTER TABLE "SalesItem" ADD CONSTRAINT "SalesItem_scope_product_fkey" FOREIGN KEY ("scope","product") REFERENCES "Stock"("scope","product");
ALTER TABLE "SalesOrder" ADD CHECK ("state" IN ('Received','On hold','Entered','Released'));
CREATE INDEX "SalesItem_scope_product_idx" ON "SalesItem"("scope","product");
