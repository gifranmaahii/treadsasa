-- Mencegah double-post: 1 slot per akun (unique (accountId, scheduledAt)).
CREATE UNIQUE INDEX "ScheduledPost_accountId_scheduledAt_key" ON "ScheduledPost"("accountId", "scheduledAt");
