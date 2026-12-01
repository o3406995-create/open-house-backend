-- AlterTable
ALTER TABLE `AgentProfile` ADD COLUMN `contact_email` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `AgentProfile` ADD COLUMN `published` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `AgentProfile` MODIFY `bio` VARCHAR(2000) NULL;

-- CreateTable
CREATE TABLE `AgentServiceArea` (
    `area_id` INTEGER NOT NULL AUTO_INCREMENT,
    `agent_id` INTEGER NOT NULL,
    `area` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `AgentServiceArea_agent_id_area_key`(`agent_id`, `area`),
    PRIMARY KEY (`area_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AgentServiceArea` ADD CONSTRAINT `AgentServiceArea_agent_id_fkey` FOREIGN KEY (`agent_id`) REFERENCES `AgentProfile`(`agent_id`) ON DELETE CASCADE ON UPDATE CASCADE;
