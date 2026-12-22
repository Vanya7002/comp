ALTER TABLE "User" ADD COLUMN "balance" INTEGER NOT NULL DEFAULT 1500;

CREATE TYPE "SessionStatus" AS ENUM ('active', 'completed');

CREATE TABLE "Session" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "computerId" INTEGER NOT NULL,
    "durationHours" INTEGER NOT NULL,
    "cost" INTEGER NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'active',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Session_userId_status_idx" ON "Session"("userId", "status");
CREATE INDEX "Session_computerId_status_idx" ON "Session"("computerId", "status");

ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Session" ADD CONSTRAINT "Session_computerId_fkey"
FOREIGN KEY ("computerId") REFERENCES "Computer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "User" ("id", "email", "name", "balance")
VALUES ('user_ivan', 'ivan@example.com', 'Иван Петров', 1500)
ON CONFLICT ("email") DO NOTHING;
