-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "reply_to_id" UUID;

-- AlterTable: SERIAL also numbers the doctors who already exist.
ALTER TABLE "doctor_profiles" ADD COLUMN     "doctor_number" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "doctor_profiles_doctor_number_key" ON "doctor_profiles"("doctor_number");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "chat_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
