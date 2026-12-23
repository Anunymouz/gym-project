-- When someone last opened Activity, and the last "started following you" alert per pair.
ALTER TABLE "users" ADD COLUMN "activitySeenAt" TIMESTAMPTZ(3);
CREATE TABLE "follow_alerts" (
    "followerId" UUID NOT NULL,
    "followedId" UUID NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follow_alerts_pkey" PRIMARY KEY ("followerId","followedId")
);
ALTER TABLE "follow_alerts" ADD CONSTRAINT "follow_alerts_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "follow_alerts" ADD CONSTRAINT "follow_alerts_followedId_fkey" FOREIGN KEY ("followedId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
