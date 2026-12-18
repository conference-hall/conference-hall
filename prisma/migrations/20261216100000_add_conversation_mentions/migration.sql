-- CreateTable
CREATE TABLE "conversation_mentions" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversation_mentions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversation_mentions_userId_idx" ON "conversation_mentions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_mentions_messageId_userId_key" ON "conversation_mentions"("messageId", "userId");

-- AddForeignKey
ALTER TABLE "conversation_mentions" ADD CONSTRAINT "conversation_mentions_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "conversation_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_mentions" ADD CONSTRAINT "conversation_mentions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

