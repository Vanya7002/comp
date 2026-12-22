CREATE TYPE "ComputerStatus" AS ENUM ('available', 'occupied', 'maintenance');

CREATE TABLE "ComputerType" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "pricePerHour" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ComputerType_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Computer" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "status" "ComputerStatus" NOT NULL DEFAULT 'available',
    "typeId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Computer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ComputerType_name_key" ON "ComputerType"("name");
CREATE UNIQUE INDEX "Computer_number_key" ON "Computer"("number");
ALTER TABLE "Computer" ADD CONSTRAINT "Computer_typeId_fkey"
FOREIGN KEY ("typeId") REFERENCES "ComputerType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "ComputerType" ("name", "pricePerHour", "updatedAt")
VALUES ('Обычный', 100, CURRENT_TIMESTAMP), ('VIP', 180, CURRENT_TIMESTAMP);

INSERT INTO "Computer" ("number", "status", "typeId", "updatedAt")
VALUES
('PC01', 'available', 1, CURRENT_TIMESTAMP),
('PC02', 'occupied', 1, CURRENT_TIMESTAMP),
('PC03', 'available', 2, CURRENT_TIMESTAMP),
('PC04', 'maintenance', 1, CURRENT_TIMESTAMP),
('PC05', 'available', 1, CURRENT_TIMESTAMP),
('PC06', 'occupied', 1, CURRENT_TIMESTAMP),
('PC07', 'available', 1, CURRENT_TIMESTAMP),
('PC08', 'available', 1, CURRENT_TIMESTAMP),
('PC09', 'occupied', 1, CURRENT_TIMESTAMP),
('PC10', 'available', 1, CURRENT_TIMESTAMP),
('PC11', 'available', 2, CURRENT_TIMESTAMP),
('PC12', 'occupied', 2, CURRENT_TIMESTAMP),
('PC13', 'available', 2, CURRENT_TIMESTAMP),
('PC14', 'maintenance', 2, CURRENT_TIMESTAMP),
('PC15', 'available', 2, CURRENT_TIMESTAMP);
