-- AlterTable
ALTER TABLE "gyms" ADD COLUMN     "ratingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ratingSum" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "ratingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ratingSum" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "trainers" ADD COLUMN     "ratingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ratingSum" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "gymId" UUID,
    "trainerId" UUID,
    "productId" UUID,
    "rating" INTEGER NOT NULL,
    "body" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'published',
    "reply" TEXT,
    "repliedAt" TIMESTAMPTZ(3),
    "repliedById" UUID,
    "editedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reviews_gymId_status_createdAt_idx" ON "reviews"("gymId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "reviews_trainerId_status_createdAt_idx" ON "reviews"("trainerId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "reviews_productId_status_createdAt_idx" ON "reviews"("productId", "status", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reviews_userId_gymId_key" ON "reviews"("userId", "gymId");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_userId_trainerId_key" ON "reviews"("userId", "trainerId");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_userId_productId_key" ON "reviews"("userId", "productId");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_repliedById_fkey" FOREIGN KEY ("repliedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- A review is about exactly one thing, with 1 to 5 whole stars.
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_one_target" CHECK (num_nonnulls("gymId", "trainerId", "productId") = 1);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_range" CHECK (rating BETWEEN 1 AND 5);

-- Keeps ratingCount and ratingSum right on the gym, trainer or product whatever changes a review
-- (written, edited, removed by the BGYM team, or deleted with its author), including at the same time.
CREATE FUNCTION reviews_update_rating() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target reviews%ROWTYPE;
  d_count integer := 0;
  d_sum integer := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    target := OLD;
    IF OLD.status = 'published' THEN d_count := d_count - 1; d_sum := d_sum - OLD.rating; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    target := NEW;
    IF NEW.status = 'published' THEN d_count := d_count + 1; d_sum := d_sum + NEW.rating; END IF;
  END IF;
  IF d_count = 0 AND d_sum = 0 THEN RETURN NULL; END IF;
  IF target."gymId" IS NOT NULL THEN
    UPDATE gyms SET "ratingCount" = "ratingCount" + d_count, "ratingSum" = "ratingSum" + d_sum WHERE id = target."gymId";
  ELSIF target."trainerId" IS NOT NULL THEN
    UPDATE trainers SET "ratingCount" = "ratingCount" + d_count, "ratingSum" = "ratingSum" + d_sum WHERE id = target."trainerId";
  ELSE
    UPDATE products SET "ratingCount" = "ratingCount" + d_count, "ratingSum" = "ratingSum" + d_sum WHERE id = target."productId";
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER reviews_rating AFTER INSERT OR DELETE OR UPDATE OF rating, status ON "reviews"
  FOR EACH ROW EXECUTE FUNCTION reviews_update_rating();
