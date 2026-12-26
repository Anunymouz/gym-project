-- Gym challenges: train on so many days between two dates.
CREATE TABLE "challenges" (
    "id" UUID NOT NULL,
    "gymId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "prize" TEXT,
    "goalDays" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "challenges_goal_fits" CHECK ("goalDays" BETWEEN 1 AND "endsOn" - "startsOn" + 1)
);
CREATE INDEX "challenges_gymId_endsOn_idx" ON "challenges"("gymId", "endsOn");
CREATE INDEX "challenges_endsOn_idx" ON "challenges"("endsOn");

CREATE TABLE "challenge_entries" (
    "challengeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "challenge_entries_pkey" PRIMARY KEY ("challengeId","userId")
);
CREATE INDEX "challenge_entries_userId_idx" ON "challenge_entries"("userId");

-- Days people said they trained. Guided workouts and gym check-ins count from their own tables.
CREATE TABLE "training_days" (
    "userId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_days_pkey" PRIMARY KEY ("userId","day")
);

ALTER TABLE "challenges" ADD CONSTRAINT "challenges_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_days" ADD CONSTRAINT "training_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
