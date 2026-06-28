-- CreateTable
CREATE TABLE "tasks" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "goal_id" INTEGER,
    "milestone_id" INTEGER,
    "due_date" TEXT,
    "scheduled_date" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "completed_at" TEXT,
    "estimated_pomodoros" INTEGER NOT NULL DEFAULT 0,
    "actual_pomodoros" INTEGER NOT NULL DEFAULT 0,
    "parent_increment" INTEGER NOT NULL DEFAULT 0,
    "repeat_type" TEXT NOT NULL DEFAULT 'none',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_completions" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER NOT NULL,
    "completed_date" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "task_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_focus" (
    "date" TEXT NOT NULL,
    "task_id" INTEGER NOT NULL,
    "is_manual" INTEGER NOT NULL DEFAULT 0,
    "set_at" TEXT NOT NULL,

    CONSTRAINT "daily_focus_pkey" PRIMARY KEY ("date")
);

-- CreateIndex
CREATE INDEX "tasks_scheduled_date_idx" ON "tasks"("scheduled_date");

-- CreateIndex
CREATE INDEX "tasks_goal_id_idx" ON "tasks"("goal_id");

-- CreateIndex
CREATE INDEX "tasks_status_idx" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "tasks_due_date_idx" ON "tasks"("due_date");

-- CreateIndex
CREATE INDEX "tasks_repeat_type_idx" ON "tasks"("repeat_type");

-- CreateIndex
CREATE INDEX "task_completions_task_id_idx" ON "task_completions"("task_id");

-- CreateIndex
CREATE INDEX "task_completions_completed_date_idx" ON "task_completions"("completed_date");

-- CreateIndex
CREATE UNIQUE INDEX "task_completions_task_id_completed_date_key" ON "task_completions"("task_id", "completed_date");

-- CreateIndex
CREATE INDEX "daily_focus_task_id_idx" ON "daily_focus"("task_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_focus" ADD CONSTRAINT "daily_focus_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
