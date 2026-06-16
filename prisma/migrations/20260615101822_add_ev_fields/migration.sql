-- AlterTable
ALTER TABLE "User" ADD COLUMN     "batteryPercent" INTEGER,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "password" TEXT,
ADD COLUMN     "resetToken" TEXT,
ADD COLUMN     "resetTokenExpiry" TIMESTAMP(3),
ADD COLUMN     "vehicleIsElectric" BOOLEAN DEFAULT true;
