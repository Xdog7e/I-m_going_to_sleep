import { CONFIG } from "./config.js";

/**
 * ทิศทางทั้ง 26 ทิศรอบบล็อก (รวมแนวทแยง) สำหรับค้นหาลำต้นและกิ่งไม้
 */
const NEIGHBORS_26 = [];
for (let dx = -1; dx <= 1; dx++) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx !== 0 || dy !== 0 || dz !== 0) {
        NEIGHBORS_26.push({ x: dx, y: dy, z: dz });
      }
    }
  }
}

/**
 * ทิศทางทั้ง 6 ทิศ (บน ล่าง ซ้าย ขวา หน้า หลัง) สำหรับค้นหาใบไม้ตามระยะ Bedrock
 */
const NEIGHBORS_6 = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 }
];

/**
 * สร้าง key เฉพาะสำหรับพิกัดบล็อก
 * @param {import("@minecraft/server").Vector3} loc
 * @returns {string}
 */
export function locationKey(loc) {
  return `${loc.x},${loc.y},${loc.z}`;
}

/**
 * ดึงบล็อกอย่างปลอดภัย (กันกรณี chunk ยังไม่โหลดหรือเกินขอบเขตโลก)
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Vector3} loc
 * @returns {import("@minecraft/server").Block | undefined}
 */
function safeGetBlock(dimension, loc) {
  try {
    return dimension.getBlock(loc);
  } catch {
    return undefined;
  }
}

/**
 * ตรวจสอบว่าบล็อกเป็นใบไม้ธรรมชาติ (persistent_bit === false) ที่ตรงกับชนิดต้นไม้หรือไม่
 * @param {import("@minecraft/server").BlockPermutation} permutation
 * @param {Set<string>} allowedLeaves
 * @returns {boolean}
 */
export function isNaturalLeaf(permutation, allowedLeaves) {
  if (!permutation || !allowedLeaves.has(permutation.type.id)) {
    return false;
  }
  try {
    return permutation.getState("persistent_bit") === false;
  } catch {
    return false;
  }
}

/**
 * ค้นหาท่อนไม้ชนิดเดียวกันที่ต่อกัน (รวมแนวทแยง) และใบไม้ธรรมชาติของต้นไม้ที่ถูกตัด
 * คืนค่า null หากไม่พบใบไม้ธรรมชาติติดอยู่ (ป้องกันการตัดบ้านหรือสิ่งก่อสร้างไม้)
 *
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Vector3} originLocation ตำแหน่งท่อนไม้แรกที่ผู้เล่นตัด
 * @param {string} logTypeId ชนิดท่อนไม้ เช่น "minecraft:oak_log"
 * @returns {{ logs: import("@minecraft/server").Vector3[], leaves: import("@minecraft/server").Vector3[], allowedLeaves: Set<string> } | null}
 */
export function findTree(dimension, originLocation, logTypeId) {
  const leafList = CONFIG.logToLeavesMap[logTypeId];
  if (!leafList || leafList.length === 0) {
    return null;
  }
  const allowedLeaves = new Set(leafList);

  const origin = {
    x: originLocation.x,
    y: originLocation.y,
    z: originLocation.z
  };
  const originKey = locationKey(origin);

  // เก็บพิกัดท่อนไม้ทั้งหมดของต้นนี้ (origin นับรวมเป็น 1 บล็อกในขีดจำกัด maxLogs)
  const visitedLogKeys = new Set([originKey]);
  const logs = [];
  const logQueue = [origin];
  const maxAdditionalLogs = Math.max(0, CONFIG.maxLogs - 1);

  let hasNaturalLeaves = false;

  // 1. BFS 26 ทิศทาง ค้นหาท่อนไม้ชนิดเดียวกันที่ต่อกัน
  let head = 0;
  while (head < logQueue.length) {
    const current = logQueue[head++];

    for (const offset of NEIGHBORS_26) {
      const next = {
        x: current.x + offset.x,
        y: current.y + offset.y,
        z: current.z + offset.z
      };
      const nextKey = locationKey(next);
      if (visitedLogKeys.has(nextKey)) {
        continue;
      }

      const block = safeGetBlock(dimension, next);
      if (!block || block.isAir) {
        continue;
      }

      const permutation = block.permutation;
      const typeId = permutation.type.id;

      if (typeId === logTypeId) {
        if (logs.length >= maxAdditionalLogs) {
          continue;
        }
        visitedLogKeys.add(nextKey);
        logs.push(next);
        logQueue.push(next);
      } else if (!hasNaturalLeaves && isNaturalLeaf(permutation, allowedLeaves)) {
        hasNaturalLeaves = true;
      }
    }
  }

  // ถ้าต้องมีใบไม้ธรรมชาติแต่ไม่พบเลย ให้ถือว่าเป็นบ้าน/สิ่งก่อสร้างไม้และยกเลิก
  if (CONFIG.requireNaturalLeaves && !hasNaturalLeaves) {
    return null;
  }

  // หากปิดการลบใบไม้ไว้ ให้คืนค่าเฉพาะท่อนไม้
  if (!CONFIG.removeLeaves) {
    return { logs, leaves: [], allowedLeaves };
  }

  // 2. ค้นหาใบไม้ธรรมชาติของต้นที่ตัดด้วย BFS 6 ทิศทาง (ตามระยะ leaf decay ของ Bedrock)
  const maxRadius = CONFIG.leafSearchRadius;
  const felledDistance = new Map();
  const leafQueue = [];
  const externalLogKeys = new Set();
  const externalLogSeeds = [];

  // เริ่มต้น BFS จากท่อนไม้ทั้งหมดของต้นที่ตัด (รวม origin)
  const allTreeLogs = [origin, ...logs];
  for (const logPos of allTreeLogs) {
    const key = locationKey(logPos);
    felledDistance.set(key, 0);
    leafQueue.push({ pos: logPos, dist: 0 });
  }

  const candidateLeaves = [];

  head = 0;
  while (head < leafQueue.length) {
    const { pos, dist } = leafQueue[head++];
    if (dist >= maxRadius) {
      continue;
    }

    const nextDist = dist + 1;
    for (const offset of NEIGHBORS_6) {
      const next = {
        x: pos.x + offset.x,
        y: pos.y + offset.y,
        z: pos.z + offset.z
      };
      const nextKey = locationKey(next);

      if (visitedLogKeys.has(nextKey)) {
        continue;
      }

      const block = safeGetBlock(dimension, next);
      if (!block || block.isAir) {
        continue;
      }

      const permutation = block.permutation;

      // หากเจอท่อนไม้ชนิดเดียวกันที่ไม่ได้อยู่ในรายการตัด แสดงว่าเป็นต้นไม้ข้างเคียง
      if (permutation.type.id === logTypeId) {
        if (!externalLogKeys.has(nextKey)) {
          externalLogKeys.add(nextKey);
          externalLogSeeds.push(next);
        }
        continue;
      }

      if (felledDistance.has(nextKey)) {
        continue;
      }

      if (isNaturalLeaf(permutation, allowedLeaves)) {
        felledDistance.set(nextKey, nextDist);
        candidateLeaves.push({ pos: next, key: nextKey, dist: nextDist });
        leafQueue.push({ pos: next, dist: nextDist });
      }
    }
  }

  // ตรวจขอบด้านนอกของใบไม้รอบสุดอีก 1 ชั้น เพื่อหาท่อนไม้ของต้นข้างเคียงที่อาจติดอยู่กับปลายพุ่มใบ
  for (const leaf of candidateLeaves) {
    if (leaf.dist < maxRadius) {
      continue;
    }
    for (const offset of NEIGHBORS_6) {
      const next = {
        x: leaf.pos.x + offset.x,
        y: leaf.pos.y + offset.y,
        z: leaf.pos.z + offset.z
      };
      const nextKey = locationKey(next);
      if (visitedLogKeys.has(nextKey) || externalLogKeys.has(nextKey)) {
        continue;
      }
      const block = safeGetBlock(dimension, next);
      if (block && !block.isAir && block.typeId === logTypeId) {
        externalLogKeys.add(nextKey);
        externalLogSeeds.push(next);
      }
    }
  }

  // 3. หากมีต้นไม้ข้างเคียงอยู่ใกล้ คำนวณระยะจากท่อนไม้ข้างเคียงเพื่อไม่ให้ลามไปลบใบไม้ของต้นอื่น
  const externalDistance = new Map();
  if (externalLogSeeds.length > 0) {
    const extQueue = [];
    for (const seed of externalLogSeeds) {
      const key = locationKey(seed);
      externalDistance.set(key, 0);
      extQueue.push({ pos: seed, dist: 0 });
    }

    head = 0;
    while (head < extQueue.length) {
      const { pos, dist } = extQueue[head++];
      if (dist >= maxRadius) {
        continue;
      }

      const nextDist = dist + 1;
      for (const offset of NEIGHBORS_6) {
        const next = {
          x: pos.x + offset.x,
          y: pos.y + offset.y,
          z: pos.z + offset.z
        };
        const nextKey = locationKey(next);
        if (externalDistance.has(nextKey) || visitedLogKeys.has(nextKey)) {
          continue;
        }

        const block = safeGetBlock(dimension, next);
        if (!block || block.isAir) {
          continue;
        }

        if (isNaturalLeaf(block.permutation, allowedLeaves)) {
          externalDistance.set(nextKey, nextDist);
          extQueue.push({ pos: next, dist: nextDist });
        }
      }
    }
  }

  // เก็บเฉพาะใบไม้ที่อยู่ใกล้ต้นที่ตัดมากกว่าต้นข้างเคียงเท่านั้น
  const leaves = [];
  for (const leaf of candidateLeaves) {
    if (leaves.length >= CONFIG.maxLeaves) {
      break;
    }
    const extDist = externalDistance.get(leaf.key);
    if (extDist !== undefined && extDist <= leaf.dist) {
      continue;
    }
    leaves.push(leaf.pos);
  }

  return { logs, leaves, allowedLeaves };
}
