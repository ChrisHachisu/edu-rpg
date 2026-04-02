import { ItemDefinition } from '../utils/types';

/**
 * Resolve an item definition by ID, including dynamically-generated dungeon keys.
 * Dungeon keys use the pattern `dungeonKey_<mapId>` and are created at runtime
 * when the player opens a key chest. They share the base dungeonKey template
 * but carry the dungeon's mapId for display and matching purposes.
 */
export function getItemDef(itemId: string): ItemDefinition | undefined {
  if (items[itemId]) return items[itemId];
  // Dynamic dungeon key: dungeonKey_<mapId>
  if (itemId.startsWith('dungeonKey_')) {
    const mapId = itemId.slice('dungeonKey_'.length);
    return {
      id: itemId,
      nameKey: `item.dungeonKey.${mapId}`,   // resolved at display time with fallback
      descriptionKey: 'item.dungeonKey.desc',
      type: 'key',
      buyPrice: 0,
      sellPrice: 0,
      dungeonMapId: mapId,
    };
  }
  // Dynamic colored crystal shards: redCrystalShard_<mapId>, blueCrystalShard_<mapId>, greenCrystalShard_<mapId>
  for (const color of ['red', 'blue', 'green'] as const) {
    const prefix = `${color}CrystalShard_`;
    if (itemId.startsWith(prefix)) {
      const mapId = itemId.slice(prefix.length);
      return {
        id: itemId,
        nameKey: `item.${color}CrystalShard`,
        descriptionKey: `item.${color}CrystalShard.desc`,
        type: 'key',
        buyPrice: 0,
        sellPrice: 0,
        dungeonMapId: mapId,
      };
    }
  }
  // Dynamic windbreaker stone: windbreakerStone_<mapId>
  if (itemId.startsWith('windbreakerStone_')) {
    const mapId = itemId.slice('windbreakerStone_'.length);
    return {
      id: itemId,
      nameKey: 'item.windbreakerStone',
      descriptionKey: 'item.windbreakerStone.desc',
      type: 'key',
      buyPrice: 0,
      sellPrice: 0,
      dungeonMapId: mapId,
    };
  }
  return undefined;
}

export const items: Record<string, ItemDefinition> = {
  // Consumables
  herb: {
    id: 'herb',
    nameKey: 'item.herb',
    descriptionKey: 'item.herb.desc',
    type: 'consumable',
    effect: { type: 'heal', value: 30 },
    buyPrice: 10,
    sellPrice: 5,
  },
  potion: {
    id: 'potion',
    nameKey: 'item.potion',
    descriptionKey: 'item.potion.desc',
    type: 'consumable',
    effect: { type: 'heal', value: 80 },
    buyPrice: 30,
    sellPrice: 15,
  },
  hiPotion: {
    id: 'hiPotion',
    nameKey: 'item.hiPotion',
    descriptionKey: 'item.hiPotion.desc',
    type: 'consumable',
    effect: { type: 'heal', value: 200 },
    buyPrice: 100,
    sellPrice: 50,
  },
  elixir: {
    id: 'elixir',
    nameKey: 'item.elixir',
    descriptionKey: 'item.elixir.desc',
    type: 'consumable',
    effect: { type: 'heal', value: 500 },
    buyPrice: 300,
    sellPrice: 150,
  },
  smokeBomb: {
    id: 'smokeBomb',
    nameKey: 'item.smokeBomb',
    descriptionKey: 'item.smokeBomb.desc',
    type: 'consumable',
    effect: { type: 'escape', value: 1 },
    buyPrice: 20,
    sellPrice: 10,
  },
  escapeCrystal: {
    id: 'escapeCrystal',
    nameKey: 'item.escapeCrystal',
    descriptionKey: 'item.escapeCrystal.desc',
    type: 'consumable',
    effect: { type: 'dungeonEscape', value: 1 },
    buyPrice: 150,
    sellPrice: 75,
  },

  // ── Weapons (8 tiers) — ~40% nerf ───────────────────────────────────
  woodenSword: {
    id: 'woodenSword',
    nameKey: 'equip.woodenSword',
    descriptionKey: 'equip.woodenSword.desc',
    type: 'weapon',
    stats: { atk: 3 },
    buyPrice: 20,
    sellPrice: 10,
  },
  bronzeSword: {
    id: 'bronzeSword',
    nameKey: 'equip.bronzeSword',
    descriptionKey: 'equip.bronzeSword.desc',
    type: 'weapon',
    stats: { atk: 6 },
    buyPrice: 50,
    sellPrice: 25,
  },
  ironSword: {
    id: 'ironSword',
    nameKey: 'equip.ironSword',
    descriptionKey: 'equip.ironSword.desc',
    type: 'weapon',
    stats: { atk: 9 },
    buyPrice: 100,
    sellPrice: 50,
  },
  steelSword: {
    id: 'steelSword',
    nameKey: 'equip.steelSword',
    descriptionKey: 'equip.steelSword.desc',
    type: 'weapon',
    stats: { atk: 17 },
    buyPrice: 350,
    sellPrice: 175,
  },
  mithrilSword: {
    id: 'mithrilSword',
    nameKey: 'equip.mithrilSword',
    descriptionKey: 'equip.mithrilSword.desc',
    type: 'weapon',
    stats: { atk: 21 },
    buyPrice: 500,
    sellPrice: 250,
  },
  flameSword: {
    id: 'flameSword',
    nameKey: 'equip.flameSword',
    descriptionKey: 'equip.flameSword.desc',
    type: 'weapon',
    stats: { atk: 25 },
    buyPrice: 800,
    sellPrice: 400,
  },
  crystalBlade: {
    id: 'crystalBlade',
    nameKey: 'equip.crystalBlade',
    descriptionKey: 'equip.crystalBlade.desc',
    type: 'weapon',
    stats: { atk: 30 },
    buyPrice: 1200,
    sellPrice: 600,
  },
  holyBlade: {
    id: 'holyBlade',
    nameKey: 'equip.holyBlade',
    descriptionKey: 'equip.holyBlade.desc',
    type: 'weapon',
    stats: { atk: 36 },
    buyPrice: 2000,
    sellPrice: 1000,
  },

  // ── Armor (8 tiers) — ~40% nerf ──────────────────────────────────────
  clothArmor: {
    id: 'clothArmor',
    nameKey: 'equip.clothArmor',
    descriptionKey: 'equip.clothArmor.desc',
    type: 'armor',
    stats: { def: 2 },
    buyPrice: 15,
    sellPrice: 7,
  },
  bronzeArmor: {
    id: 'bronzeArmor',
    nameKey: 'equip.bronzeArmor',
    descriptionKey: 'equip.bronzeArmor.desc',
    type: 'armor',
    stats: { def: 4 },
    buyPrice: 40,
    sellPrice: 20,
  },
  leatherArmor: {
    id: 'leatherArmor',
    nameKey: 'equip.leatherArmor',
    descriptionKey: 'equip.leatherArmor.desc',
    type: 'armor',
    stats: { def: 6 },
    buyPrice: 80,
    sellPrice: 40,
  },
  chainMail: {
    id: 'chainMail',
    nameKey: 'equip.chainMail',
    descriptionKey: 'equip.chainMail.desc',
    type: 'armor',
    stats: { def: 12 },
    buyPrice: 300,
    sellPrice: 150,
  },
  mithrilArmor: {
    id: 'mithrilArmor',
    nameKey: 'equip.mithrilArmor',
    descriptionKey: 'equip.mithrilArmor.desc',
    type: 'armor',
    stats: { def: 17 },
    buyPrice: 500,
    sellPrice: 250,
  },
  plateArmor: {
    id: 'plateArmor',
    nameKey: 'equip.plateArmor',
    descriptionKey: 'equip.plateArmor.desc',
    type: 'armor',
    stats: { def: 21 },
    buyPrice: 700,
    sellPrice: 350,
  },
  dragonscaleArmor: {
    id: 'dragonscaleArmor',
    nameKey: 'equip.dragonscaleArmor',
    descriptionKey: 'equip.dragonscaleArmor.desc',
    type: 'armor',
    stats: { def: 25 },
    buyPrice: 1200,
    sellPrice: 600,
  },
  holyArmor: {
    id: 'holyArmor',
    nameKey: 'equip.holyArmor',
    descriptionKey: 'equip.holyArmor.desc',
    type: 'armor',
    stats: { def: 30 },
    buyPrice: 1800,
    sellPrice: 900,
  },

  // ── Shields (4 tiers) — ~40% nerf ────────────────────────────────────
  woodenShield: {
    id: 'woodenShield',
    nameKey: 'equip.woodenShield',
    descriptionKey: 'equip.woodenShield.desc',
    type: 'shield',
    stats: { def: 2 },
    buyPrice: 30,
    sellPrice: 15,
  },
  ironShield: {
    id: 'ironShield',
    nameKey: 'equip.ironShield',
    descriptionKey: 'equip.ironShield.desc',
    type: 'shield',
    stats: { def: 8 },
    buyPrice: 200,
    sellPrice: 100,
  },
  steelShield: {
    id: 'steelShield',
    nameKey: 'equip.steelShield',
    descriptionKey: 'equip.steelShield.desc',
    type: 'shield',
    stats: { def: 12 },
    buyPrice: 350,
    sellPrice: 175,
  },
  mithrilShield: {
    id: 'mithrilShield',
    nameKey: 'equip.mithrilShield',
    descriptionKey: 'equip.mithrilShield.desc',
    type: 'shield',
    stats: { def: 18 },
    buyPrice: 800,
    sellPrice: 400,
  },

  // ── Helmets (4 tiers) — ~40% nerf ────────────────────────────────────
  leatherCap: {
    id: 'leatherCap',
    nameKey: 'equip.leatherCap',
    descriptionKey: 'equip.leatherCap.desc',
    type: 'helmet',
    stats: { def: 2 },
    buyPrice: 25,
    sellPrice: 12,
  },
  ironHelm: {
    id: 'ironHelm',
    nameKey: 'equip.ironHelm',
    descriptionKey: 'equip.ironHelm.desc',
    type: 'helmet',
    stats: { def: 6 },
    buyPrice: 180,
    sellPrice: 90,
  },
  steelHelm: {
    id: 'steelHelm',
    nameKey: 'equip.steelHelm',
    descriptionKey: 'equip.steelHelm.desc',
    type: 'helmet',
    stats: { def: 10 },
    buyPrice: 300,
    sellPrice: 150,
  },
  mithrilHelm: {
    id: 'mithrilHelm',
    nameKey: 'equip.mithrilHelm',
    descriptionKey: 'equip.mithrilHelm.desc',
    type: 'helmet',
    stats: { def: 14 },
    buyPrice: 700,
    sellPrice: 350,
  },

  // ── Legendary Equipment (unsellable, unremoveable) ──────────────────
  excalibur: {
    id: 'excalibur',
    nameKey: 'equip.excalibur',
    descriptionKey: 'equip.excalibur.desc',
    type: 'weapon',
    stats: { atk: 45 },
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  aegisOfDawn: {
    id: 'aegisOfDawn',
    nameKey: 'equip.aegisOfDawn',
    descriptionKey: 'equip.aegisOfDawn.desc',
    type: 'armor',
    stats: { def: 40 },
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  galeShield: {
    id: 'galeShield',
    nameKey: 'equip.galeShield',
    descriptionKey: 'equip.galeShield.desc',
    type: 'shield',
    stats: { def: 30 },
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  crownOfWisdom: {
    id: 'crownOfWisdom',
    nameKey: 'equip.crownOfWisdom',
    descriptionKey: 'equip.crownOfWisdom.desc',
    type: 'helmet',
    stats: { def: 25 },
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },

  // ── V2 Dungeon Reward Items ────────────────────────────────────────

  toadShield: {
    id: 'toadShield',
    nameKey: 'equip.toadShield',
    descriptionKey: 'equip.toadShield.desc',
    type: 'shield',
    stats: { def: 5 },
    buyPrice: 0,
    sellPrice: 30,
  },
  coralBlade: {
    id: 'coralBlade',
    nameKey: 'equip.coralBlade',
    descriptionKey: 'equip.coralBlade.desc',
    type: 'weapon',
    stats: { atk: 12 },
    buyPrice: 0,
    sellPrice: 40,
  },
  crystalPendant: {
    id: 'crystalPendant',
    nameKey: 'equip.crystalPendant',
    descriptionKey: 'equip.crystalPendant.desc',
    type: 'helmet',
    stats: { def: 8 },
    buyPrice: 0,
    sellPrice: 50,
  },
  galeBow: {
    id: 'galeBow',
    nameKey: 'equip.galeBow',
    descriptionKey: 'equip.galeBow.desc',
    type: 'weapon',
    stats: { atk: 15 },
    buyPrice: 0,
    sellPrice: 80,
  },
  frostbrand: {
    id: 'frostbrand',
    nameKey: 'equip.frostbrand',
    descriptionKey: 'equip.frostbrand.desc',
    type: 'weapon',
    stats: { atk: 16 },
    buyPrice: 0,
    sellPrice: 120,
  },
  dragonheartAmulet: {
    id: 'dragonheartAmulet',
    nameKey: 'equip.dragonheartAmulet',
    descriptionKey: 'equip.dragonheartAmulet.desc',
    type: 'helmet',
    stats: { def: 12 },
    buyPrice: 0,
    sellPrice: 100,
  },
  sandstormCloak: {
    id: 'sandstormCloak',
    nameKey: 'equip.sandstormCloak',
    descriptionKey: 'equip.sandstormCloak.desc',
    type: 'armor',
    stats: { def: 15 },
    buyPrice: 0,
    sellPrice: 150,
  },
  banditDagger: {
    id: 'banditDagger',
    nameKey: 'equip.banditDagger',
    descriptionKey: 'equip.banditDagger.desc',
    type: 'weapon',
    stats: { atk: 20 },
    buyPrice: 0,
    sellPrice: 130,
  },
  magmaBlade: {
    id: 'magmaBlade',
    nameKey: 'equip.magmaBlade',
    descriptionKey: 'equip.magmaBlade.desc',
    type: 'weapon',
    stats: { atk: 24 },
    buyPrice: 0,
    sellPrice: 180,
  },
  moltenGreaves: {
    id: 'moltenGreaves',
    nameKey: 'equip.moltenGreaves',
    descriptionKey: 'equip.moltenGreaves.desc',
    type: 'armor',
    stats: { def: 24 },
    buyPrice: 0,
    sellPrice: 200,
  },

  // ── Dungeon Keys ──────────────────────────────────────────────────
  dungeonKey: {
    id: 'dungeonKey',
    nameKey: 'item.dungeonKey',
    descriptionKey: 'item.dungeonKey.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
  },

  // ── Crystal Shards (Crystal Cave colored barrier keys) ───────────
  redCrystalShard: {
    id: 'redCrystalShard',
    nameKey: 'item.redCrystalShard',
    descriptionKey: 'item.redCrystalShard.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
  },
  blueCrystalShard: {
    id: 'blueCrystalShard',
    nameKey: 'item.blueCrystalShard',
    descriptionKey: 'item.blueCrystalShard.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
  },
  greenCrystalShard: {
    id: 'greenCrystalShard',
    nameKey: 'item.greenCrystalShard',
    descriptionKey: 'item.greenCrystalShard.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
  },

  // ── Windbreaker Stone (Storm Nest wind barrier key) ──────────────
  windbreakerStone: {
    id: 'windbreakerStone',
    nameKey: 'item.windbreakerStone',
    descriptionKey: 'item.windbreakerStone.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
  },

  // ── Quest Key Items ────────────────────────────────────────────────
  ironOre: {
    id: 'ironOre',
    nameKey: 'item.ironOre',
    descriptionKey: 'item.ironOre.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  stolenBook: {
    id: 'stolenBook',
    nameKey: 'item.stolenBook',
    descriptionKey: 'item.stolenBook.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  starMapFragment: {
    id: 'starMapFragment',
    nameKey: 'item.starMapFragment',
    descriptionKey: 'item.starMapFragment.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  flameCloak: {
    id: 'flameCloak',
    nameKey: 'item.flameCloak',
    descriptionKey: 'item.flameCloak.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  lightCrystal: {
    id: 'lightCrystal',
    nameKey: 'item.lightCrystal',
    descriptionKey: 'item.lightCrystal.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },

  // ── Quest Reward Equipment ────────────────────────────────────────
  ancientAmulet: {
    id: 'ancientAmulet',
    nameKey: 'equip.ancientAmulet',
    descriptionKey: 'equip.ancientAmulet.desc',
    type: 'accessory',
    stats: { def: 10 },
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },

  // ── Key Items ──────────────────────────────────────────────────────
  shadowCrystal: {
    id: 'shadowCrystal',
    nameKey: 'item.crystalShard',
    descriptionKey: 'item.crystalShard.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  crystalOfKnowledge: {
    id: 'crystalOfKnowledge',
    nameKey: 'item.crystalOfKnowledge',
    descriptionKey: 'item.crystalOfKnowledge.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
  holyAmulet: {
    id: 'holyAmulet',
    nameKey: 'item.holyAmulet',
    descriptionKey: 'item.holyAmulet.desc',
    type: 'key',
    buyPrice: 0,
    sellPrice: 0,
    unsellable: true,
  },
};
