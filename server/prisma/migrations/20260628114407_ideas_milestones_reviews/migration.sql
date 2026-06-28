-- CreateTable
CREATE TABLE "ideas" (
    "id" SERIAL NOT NULL,
    "content" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "ideas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" SERIAL NOT NULL,
    "goal_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "due_date" TEXT,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_reviews" (
    "date" TEXT NOT NULL,
    "mood" INTEGER,
    "content" TEXT,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "daily_reviews_pkey" PRIMARY KEY ("date")
);

-- CreateIndex
CREATE INDEX "ideas_created_at_idx" ON "ideas"("created_at");

-- CreateIndex
CREATE INDEX "milestones_goal_id_idx" ON "milestones"("goal_id");

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
