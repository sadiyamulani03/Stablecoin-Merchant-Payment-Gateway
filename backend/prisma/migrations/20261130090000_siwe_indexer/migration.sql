-- Replace password identity with wallet identity.
ALTER TABLE `Merchant`
  DROP COLUMN `passwordHash`,
  DROP COLUMN `email`,
  MODIFY `name` VARCHAR(191) NULL,
  MODIFY `tradeLicense` VARCHAR(191) NULL,
  MODIFY `emirate` VARCHAR(191) NULL,
  MODIFY `category` VARCHAR(191) NULL,
  ADD COLUMN `walletAddress` VARCHAR(42) NOT NULL,
  ADD UNIQUE INDEX `Merchant_walletAddress_key` (`walletAddress`);

CREATE TABLE `SiweNonce` (
  `nonce` VARCHAR(64) NOT NULL,
  `address` VARCHAR(42) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `usedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`nonce`),
  INDEX `SiweNonce_address_idx` (`address`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `Deal` (
  `dealId` VARCHAR(66) NOT NULL,
  `chainId` INTEGER NOT NULL,
  `exporter` VARCHAR(42) NOT NULL,
  `importer` VARCHAR(42) NOT NULL,
  `arbiter` VARCHAR(42) NOT NULL,
  `treasury` VARCHAR(42) NOT NULL,
  `amountRaw` VARCHAR(78) NOT NULL,
  `feeBps` INTEGER NOT NULL,
  `exportDeadline` INTEGER NOT NULL,
  `disputeWindow` INTEGER NOT NULL,
  `shippedAt` INTEGER NOT NULL DEFAULT 0,
  `disputedAt` INTEGER NOT NULL DEFAULT 0,
  `resolutionBps` INTEGER NOT NULL DEFAULT 0,
  `status` INTEGER NOT NULL,
  `statusName` VARCHAR(191) NOT NULL,
  `evidenceHash` VARCHAR(66) NOT NULL,
  `lastBlock` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`dealId`),
  INDEX `Deal_chainId_exporter_idx` (`chainId`, `exporter`),
  INDEX `Deal_chainId_importer_idx` (`chainId`, `importer`),
  INDEX `Deal_chainId_arbiter_idx` (`chainId`, `arbiter`),
  INDEX `Deal_chainId_status_idx` (`chainId`, `status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `DealEvent` (
  `id` VARCHAR(100) NOT NULL,
  `chainId` INTEGER NOT NULL,
  `dealId` VARCHAR(66) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `blockNumber` INTEGER NOT NULL,
  `blockHash` VARCHAR(66) NOT NULL,
  `txHash` VARCHAR(66) NOT NULL,
  `logIndex` INTEGER NOT NULL,
  `args` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `DealEvent_chainId_blockNumber_idx` (`chainId`, `blockNumber`),
  INDEX `DealEvent_dealId_blockNumber_idx` (`dealId`, `blockNumber`),
  CONSTRAINT `DealEvent_dealId_fkey` FOREIGN KEY (`dealId`) REFERENCES `Deal` (`dealId`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `IndexerCursor` (
  `chainId` INTEGER NOT NULL,
  `lastBlock` INTEGER NOT NULL,
  `lastBlockHash` VARCHAR(66) NOT NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`chainId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
