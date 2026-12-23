-- Replies to comments: one level deep, under the comment that started the thread.
ALTER TABLE "post_comments" ADD COLUMN "parentId" UUID, ADD COLUMN "replyToUserId" UUID;
CREATE INDEX "post_comments_parentId_status_createdAt_idx" ON "post_comments"("parentId", "status", "createdAt");
CREATE INDEX "post_comments_replyToUserId_createdAt_idx" ON "post_comments"("replyToUserId", "createdAt" DESC);
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "post_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_replyToUserId_fkey" FOREIGN KEY ("replyToUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
