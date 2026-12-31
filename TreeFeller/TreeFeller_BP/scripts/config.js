/**
 * ค่าที่ปรับแต่งได้สำหรับ Tree Feller
 * แก้ไขไฟล์นี้แล้วรีโหลด/รีสตาร์ทโลกเพื่อใช้งานค่าใหม่
 */
export const CONFIG = {
  /** สถานะเริ่มต้นเมื่อเข้าโลกครั้งแรก (false = ปิดไว้จนกว่าจะพิมพ์คำสั่งเปิด) */
  defaultEnabled: false,

  /** จำนวนท่อนไม้สูงสุดที่ตัดได้ต่อ 1 ครั้ง (รวมบล็อกแรกที่ผู้เล่นตัด) */
  maxLogs: 256,

  /** จำนวนบล็อกสูงสุดที่ลบต่อ 1 tick เพื่อป้องกันเกมกระตุก */
  blocksPerTick: 16,

  /** ระยะค้นหาใบไม้ธรรมชาติรอบท่อนไม้ (ค่ามาตรฐานการร่วงของใบไม้ใน Bedrock คือ 4) */
  leafSearchRadius: 4,

  /** จำนวนใบไม้สูงสุดที่ลบได้ต่อ 1 ครั้ง (กันกรณีป่าติดกันหนาแน่น) */
  maxLeaves: 1024,

  /**
   * ต้องมีใบไม้ธรรมชาติ (persistent_bit = false) ติดกับกลุ่มท่อนไม้หรือไม่
   * เปิดไว้ (true) เพื่อป้องกันบ้านไม้หรือสิ่งก่อสร้างไม้พัง
   */
  requireNaturalLeaves: true,

  /** ลบใบไม้ธรรมชาติที่เป็นของต้นที่ตัดด้วยหรือไม่ */
  removeLeaves: true,

  /**
   * รายการท่อนไม้ธรรมชาติที่รองรับ จับคู่กับใบไม้ที่เป็นชนิดเดียวกัน
   * (ไม่รวม planks หรือ stripped_* เพื่อความปลอดภัยของสิ่งก่อสร้าง)
   */
  logToLeavesMap: {
    "minecraft:oak_log": [
      "minecraft:oak_leaves",
      "minecraft:azalea_leaves",
      "minecraft:azalea_leaves_flowered"
    ],
    "minecraft:spruce_log": ["minecraft:spruce_leaves"],
    "minecraft:birch_log": ["minecraft:birch_leaves"],
    "minecraft:jungle_log": ["minecraft:jungle_leaves"],
    "minecraft:acacia_log": ["minecraft:acacia_leaves"],
    "minecraft:dark_oak_log": ["minecraft:dark_oak_leaves"],
    "minecraft:mangrove_log": ["minecraft:mangrove_leaves"],
    "minecraft:cherry_log": ["minecraft:cherry_leaves"],
    "minecraft:pale_oak_log": ["minecraft:pale_oak_leaves"]
  },

  /**
   * รายการขวานวานิลลาที่รองรับ (รองรับเพิ่มเติมผ่านแท็ก minecraft:is_axe ใน main.js)
   */
  axeItemIds: new Set([
    "minecraft:wooden_axe",
    "minecraft:stone_axe",
    "minecraft:copper_axe",
    "minecraft:iron_axe",
    "minecraft:golden_axe",
    "minecraft:diamond_axe",
    "minecraft:netherite_axe"
  ])
};
