import {
  CommandPermissionLevel,
  CustomCommandParamType,
  CustomCommandStatus,
  system,
  world
} from "@minecraft/server";
import { CONFIG } from "./config.js";
import { isLocationLocked, removeTreeBlocks } from "./blockRemover.js";
import { findTree } from "./treeFinder.js";

const ENABLED_PROPERTY_ID = "treefeller:enabled";

/**
 * อ่านสถานะเปิด/ปิดล่าสุดของ Tree Feller จาก Dynamic Property ของโลก
 * @returns {boolean}
 */
function isTreeFellerEnabled() {
  try {
    const saved = world.getDynamicProperty(ENABLED_PROPERTY_ID);
    if (typeof saved === "boolean") {
      return saved;
    }
  } catch {
    // กรณีอ่านไม่ได้ก่อนโลกโหลดสมบูรณ์ ให้ใช้ค่าเริ่มต้นจาก config
  }
  return Boolean(CONFIG.defaultEnabled);
}

/**
 * ลงทะเบียนคำสั่ง Custom Slash Command:
 * - /treefeller true   -> เปิดใช้งาน Tree Feller
 * - /treefeller false  -> ปิดใช้งาน Tree Feller
 * - /treefeller        -> ตรวจสอบสถานะปัจจุบัน
 * (รองรับทั้งแบบมีและไม่มี namespace: /treefeller:treefeller true|false)
 */
system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    {
      name: "treefeller:treefeller",
      description: "เปิดหรือปิดการทำงานของ Tree Feller (true = เปิด, false = ปิด)",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
      optionalParameters: [
        {
          name: "enabled",
          type: CustomCommandParamType.Boolean
        }
      ]
    },
    (_origin, enabled) => {
      if (typeof enabled !== "boolean") {
        const current = isTreeFellerEnabled();
        return {
          status: CustomCommandStatus.Success,
          message: `Tree Feller ขณะนี้: ${current ? "§aเปิด (true)" : "§cปิด (false)"}§r (ใช้ /treefeller true หรือ /treefeller false)`
        };
      }

      // callback ของ custom command ทำงานใน read-only mode จึงต้องเขียน dynamic property ใน system.run
      system.run(() => {
        world.setDynamicProperty(ENABLED_PROPERTY_ID, enabled);
      });

      return {
        status: CustomCommandStatus.Success,
        message: enabled
          ? "§aTree Feller เปิดใช้งานแล้ว (true)§r"
          : "§cTree Feller ปิดใช้งานแล้ว (false)§r"
      };
    }
  );
});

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
  // ทำงานก็ต่อเมื่อเปิดใช้งานผ่านคำสั่ง /treefeller true เท่านั้น
  if (!isTreeFellerEnabled()) {
    return;
  }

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
