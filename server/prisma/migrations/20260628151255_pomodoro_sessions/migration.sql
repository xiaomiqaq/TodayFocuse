-- CreateTable
CREATE TABLE "pomodoro_sessions" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER,
    "goal_id" INTEGER,
    "started_at" TEXT NOT NULL,
    "completed_at" TEXT,
    "duration_minutes" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "cancelled" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pomodoro_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pomodoro_sessions_started_at_idx" ON "pomodoro_sessions"("started_at");

-- CreateIndex
CREATE INDEX "pomodoro_sessions_task_id_idx" ON "pomodoro_sessions"("task_id");

-- AddForeignKey
ALTER TABLE "pomodoro_sessions" ADD CONSTRAINT "pomodoro_sessions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pomodoro_sessions" ADD CONSTRAINT "pomodoro_sessions_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
