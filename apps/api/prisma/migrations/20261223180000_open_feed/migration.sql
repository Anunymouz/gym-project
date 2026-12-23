-- The Home feed and story tray now read across every gym, newest first.
CREATE INDEX "posts_status_createdAt_id_idx" ON "posts"("status", "createdAt" DESC, "id" DESC);
CREATE INDEX "stories_status_expiresAt_idx" ON "stories"("status", "expiresAt");
