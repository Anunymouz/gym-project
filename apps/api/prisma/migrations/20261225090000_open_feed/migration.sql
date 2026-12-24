-- Members can post and add stories without naming a gym.
ALTER TABLE "posts" ALTER COLUMN "gymId" DROP NOT NULL;
ALTER TABLE "stories" ALTER COLUMN "gymId" DROP NOT NULL;
-- A gym's own posts and stories always belong to it.
ALTER TABLE "posts" ADD CONSTRAINT "posts_gym_author_has_gym" CHECK ("authorKind" <> 'gym' OR "gymId" IS NOT NULL);
ALTER TABLE "stories" ADD CONSTRAINT "stories_gym_author_has_gym" CHECK ("authorKind" <> 'gym' OR "gymId" IS NOT NULL);

-- People who follow a gym.
CREATE TABLE "gym_follows" (
    "gymId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gym_follows_pkey" PRIMARY KEY ("gymId","userId")
);
CREATE INDEX "gym_follows_userId_idx" ON "gym_follows"("userId");
ALTER TABLE "gym_follows" ADD CONSTRAINT "gym_follows_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "gym_follows" ADD CONSTRAINT "gym_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
