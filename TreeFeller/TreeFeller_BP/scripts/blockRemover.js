import { system, world } from "@minecraft/server";
import { CONFIG } from "./config.js";
import { isNaturalLeaf, locationKey } from "./treeFinder.js";

/** เก็บพิกัดบล็อกที่กำลังถูกลบอยู่ เพื่อป้องกันการประมวลผลซ้ำซ้อน */
const lockedCoordinates = new Set();

/**
 * ตรวจสอบว่าพิกัดนี้กำลังถูกลบโดยงาน Tree Feller อื่นอยู่หรือไม่
 * @param {import("@minecraft/server").Vector3} loc
 * @returns {boolean}
 */
export function isLocationLocked(loc) {
  return lockedCoordinates.has(locationKey(loc));
}

/**
 * ดรอปไอเทมตาม loot table ปกติของบล็อก แล้วเปลี่ยนบล็อกเป็นอากาศ
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Block} block
 * @param {import("@minecraft/server").LootTableManager} lootTableManager
 */
function destroyAndDrop(dimension, block, lootTableManager) {
  const { x, y, z } = block.location;
  const dropPos = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };

  try {
    const drops = lootTableManager.generateLootFromBlock(block);
    if (drops && drops.length > 0) {
      for (const item of drops) {
        dimension.spawnItem(item, dropPos);
      }
    }
  } catch {
    // หากสร้าง loot ไม่ได้ในกรณีพิเศษ ให้ยังคงปล่อยให้การทำงานต่อไม่สะดุด
  }

  block.setType("minecraft:air");
}

/**
 * ลบท่อนไม้และใบไม้แบบกระจายข้ามหลาย tick ด้วย system.runJob
 * ไม่แตะต้อง durability ของขวาน
 *
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Vector3[]} logs
 * @param {import("@minecraft/server").Vector3[]} leaves
 * @param {string} logTypeId
 * @param {Set<string>} allowedLeaves
 */
export function removeTreeBlocks(dimension, logs, leaves, logTypeId, allowedLeaves) {
  const keysToUnlock = [];
  const logTargets = [];
  const leafTargets = [];

  for (const loc of logs) {
    const key = locationKey(loc);
    if (!lockedCoordinates.has(key)) {
      lockedCoordinates.add(key);
      keysToUnlock.push(key);
      logTargets.push(loc);
    }
  }

  for (const loc of leaves) {
    const key = locationKey(loc);
    if (!lockedCoordinates.has(key)) {
      lockedCoordinates.add(key);
      keysToUnlock.push(key);
      leafTargets.push(loc);
    }
  }

  if (logTargets.length === 0 && leafTargets.length === 0) {
    return;
  }

  const lootTableManager = world.getLootTableManager();
  const blocksPerTick = Math.max(1, CONFIG.blocksPerTick);

  function* removalJob() {
    let processedThisTick = 0;

    try {
      // ลบท่อนไม้ก่อน
      for (const loc of logTargets) {
        try {
          const block = dimension.getBlock(loc);
          if (block && !block.isAir && block.typeId === logTypeId) {
            destroyAndDrop(dimension, block, lootTableManager);
            processedThisTick++;
          }
        } catch {
          // ข้ามหาก chunk ไม่ได้โหลดแล้ว
        }

        if (processedThisTick >= blocksPerTick) {
          processedThisTick = 0;
          yield;
        }
      }

      // จากนั้นลบใบไม้ธรรมชาติของต้นนั้น
      for (const loc of leafTargets) {
        try {
          const block = dimension.getBlock(loc);
          if (block && !block.isAir && isNaturalLeaf(block.permutation, allowedLeaves)) {
            destroyAndDrop(dimension, block, lootTableManager);
            processedThisTick++;
          }
        } catch {
          // ข้ามหาก chunk ไม่ได้โหลดแล้ว
        }

        if (processedThisTick >= blocksPerTick) {
          processedThisTick = 0;
          yield;
        }
      }
    } finally {
      // ปลด lock ทุกพิกัดเสมอเมื่อจบงาน
      for (const key of keysToUnlock) {
        lockedCoordinates.delete(key);
      }
    }
  }

  system.runJob(removalJob());
}
