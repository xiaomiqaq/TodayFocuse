-- AlterTable: backfill uid with gen_random_uuid() so existing rows are populated,
-- then drop the DB-level default so Prisma's app-level default(uuid()) stays authoritative.
ALTER TABLE "daily_focus" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "daily_focus" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "daily_reviews" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "daily_reviews" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "goals" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "goals" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ideas" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "ideas" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "milestones" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "milestones" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "pomodoro_sessions" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "pomodoro_sessions" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "task_completions" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "task_completions" ALTER COLUMN "uid" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "deleted_at" TEXT,
ADD COLUMN     "uid" TEXT NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "tasks" ALTER COLUMN "uid" DROP DEFAULT;

-- CreateTable
CREATE TABLE "sync_state" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "sync_state_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "daily_focus_deleted_at_idx" ON "daily_focus"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_focus_uid_key" ON "daily_focus"("uid");

-- CreateIndex
CREATE INDEX "daily_reviews_deleted_at_idx" ON "daily_reviews"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_reviews_uid_key" ON "daily_reviews"("uid");

-- CreateIndex
CREATE INDEX "goals_deleted_at_idx" ON "goals"("deleted_at");

-- CreateIndex
CREATE INDEX "goals_updated_at_idx" ON "goals"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "goals_uid_key" ON "goals"("uid");

-- CreateIndex
CREATE INDEX "ideas_deleted_at_idx" ON "ideas"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "ideas_uid_key" ON "ideas"("uid");

-- CreateIndex
CREATE INDEX "milestones_deleted_at_idx" ON "milestones"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "milestones_uid_key" ON "milestones"("uid");

-- CreateIndex
CREATE INDEX "pomodoro_sessions_deleted_at_idx" ON "pomodoro_sessions"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "pomodoro_sessions_uid_key" ON "pomodoro_sessions"("uid");

-- CreateIndex
CREATE INDEX "task_completions_deleted_at_idx" ON "task_completions"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "task_completions_uid_key" ON "task_completions"("uid");

-- CreateIndex
CREATE INDEX "tasks_deleted_at_idx" ON "tasks"("deleted_at");

-- CreateIndex
CREATE INDEX "tasks_updated_at_idx" ON "tasks"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_uid_key" ON "tasks"("uid");
