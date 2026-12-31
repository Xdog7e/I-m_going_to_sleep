import { world } from "@minecraft/server";
import { CONFIG } from "./config.js";
import { isLocationLocked, removeTreeBlocks } from "./blockRemover.js";
import { findTree } from "./treeFinder.js";

/**
 * ตรวจสอบว่าไอเทมที่ผู้เล่นใช้ตัดบล็อกเป็นขวานหรือไม่
 * รองรับขวานวานิลลาทุกชนิด รวมถึงขวานที่มีแท็ก minecraft:is_axe
 *
 * @param {import("@minecraft/server").ItemStack | undefined} itemStack
 * @returns {boolean}
 */
function isAxe(itemStack) {
  if (!itemStack) {
    return false;
  }

  if (CONFIG.axeItemIds.has(itemStack.typeId)) {
    return true;
  }

  try {
    return itemStack.hasTag("minecraft:is_axe");
  } catch {
    return false;
  }
}

/**
 * ใช้ afterEvents.playerBreakBlock เพื่อให้เกมหัก durability ของบล็อกแรกตามปกติแค่ 1 หน่วย
 * และ script จะไม่หัก durability เพิ่มเติมเลย
 */
world.afterEvents.playerBreakBlock.subscribe((event) => {
  const { player, block, dimension, brokenBlockPermutation, itemStackBeforeBreak } = event;

  // เงื่อนไขที่ 2: ถ้าผู้เล่นย่อตัว ให้ตัดแบบปกติ
  if (player.isSneaking) {
    return;
  }

  // เงื่อนไขที่ 1: ทำงานเฉพาะเมื่อใช้ขวาน (ดูจาก itemStackBeforeBreak เผื่อขวานพังที่บล็อกแรก)
  if (!isAxe(itemStackBeforeBreak)) {
    return;
  }

  // ตรวจสอบว่าเป็นท่อนไม้ธรรมชาติที่รองรับหรือไม่
  const logTypeId = brokenBlockPermutation.type.id;
  if (!CONFIG.logToLeavesMap[logTypeId]) {
    return;
  }

  // ป้องกันการตัดซ้ำในพิกัดที่กำลังมีงานลบบล็อกอยู่
  if (isLocationLocked(block.location)) {
    return;
  }

  // ค้นหาท่อนไม้และใบไม้ธรรมชาติของต้นนี้
  const tree = findTree(dimension, block.location, logTypeId);
  if (!tree) {
    return;
  }

  if (tree.logs.length === 0 && tree.leaves.length === 0) {
    return;
  }

  // ลบบล็อกแบบกระจายหลาย tick พร้อมดรอปไอเทมตามปกติ
  removeTreeBlocks(dimension, tree.logs, tree.leaves, logTypeId, tree.allowedLeaves);
});
