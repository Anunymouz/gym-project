-- When a post author's phone was last told about likes.
ALTER TABLE "posts" ADD COLUMN "likesAlertedAt" TIMESTAMPTZ(3);
