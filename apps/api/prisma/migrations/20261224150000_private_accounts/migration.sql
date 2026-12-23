-- Private accounts, and requests to follow them.
ALTER TABLE "users" ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "follow_requests" (
    "followerId" UUID NOT NULL,
    "followedId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follow_requests_pkey" PRIMARY KEY ("followerId","followedId")
);
CREATE INDEX "follow_requests_followedId_createdAt_idx" ON "follow_requests"("followedId", "createdAt" DESC);
ALTER TABLE "follow_requests" ADD CONSTRAINT "follow_requests_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "follow_requests" ADD CONSTRAINT "follow_requests_followedId_fkey" FOREIGN KEY ("followedId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
