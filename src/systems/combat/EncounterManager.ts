import { EncounterZone, MonsterTemplate } from '../../utils/types';
import { encounterZones } from '../../data/encounterTables';
import { monsters } from '../../data/monsters';
import { MAX_ENCOUNTER_RATE, ENCOUNTER_RATE_GROWTH } from '../../utils/constants';

/** Dungeon encounter rate multiplier — applied on top of zone rate + difficulty multiplier */
const DUNGEON_RATE_FACTOR = 0.5;   // halve base rate in dungeons (~0.035 effective)
const DUNGEON_MIN_STEPS_BONUS = 5; // extra guaranteed safe steps in dungeons

export class EncounterManager {
  private stepsSinceLastEncounter = 0;
  /** Multiplier applied to encounter rates. Lower = fewer encounters. Set by GameState based on difficulty. */
  encounterRateMultiplier = 1;
  /** Set to true when inside a dungeon map to reduce encounter frequency. */
  isDungeon = false;

  onStep(zoneId: string): MonsterTemplate | null {
    const zone = encounterZones[zoneId];
    if (!zone) return null;

    this.stepsSinceLastEncounter++;

    // Scale minimum steps inversely with multiplier (lower multiplier = more steps between fights)
    const baseMinSteps = zone.minStepsBetween + (this.isDungeon ? DUNGEON_MIN_STEPS_BONUS : 0);
    const adjustedMinSteps = Math.ceil(baseMinSteps / Math.max(0.1, this.encounterRateMultiplier));
    if (this.stepsSinceLastEncounter < adjustedMinSteps) return null;

    const stepsOver = this.stepsSinceLastEncounter - adjustedMinSteps;
    const dungeonFactor = this.isDungeon ? DUNGEON_RATE_FACTOR : 1;
    const adjustedRate = zone.encounterRate * this.encounterRateMultiplier * dungeonFactor;
    const probability = Math.min(
      adjustedRate * (1 + stepsOver * ENCOUNTER_RATE_GROWTH),
      MAX_ENCOUNTER_RATE
    );

    if (Math.random() < probability) {
      this.stepsSinceLastEncounter = 0;
      return this.rollEncounter(zone);
    }

    return null;
  }

  reset(): void {
    this.stepsSinceLastEncounter = 0;
  }

  /** Force an encounter from the given zone (used by sand trap pits, etc.) */
  forceEncounter(zoneId: string): MonsterTemplate | null {
    const zone = encounterZones[zoneId];
    if (!zone) return null;
    this.stepsSinceLastEncounter = 0;
    return this.rollEncounter(zone);
  }

  private rollEncounter(zone: EncounterZone): MonsterTemplate | null {
    const totalWeight = zone.monsters.reduce((sum, m) => sum + m.weight, 0);
    let roll = Math.random() * totalWeight;

    for (const entry of zone.monsters) {
      roll -= entry.weight;
      if (roll <= 0) {
        const monster = monsters[entry.monsterId];
        if (!monster) { console.warn(`Missing monster: ${entry.monsterId}`); return null; }
        return monster;
      }
    }

    // Fallback
    const fallback = monsters[zone.monsters[0].monsterId];
    if (!fallback) { console.warn(`Missing fallback monster: ${zone.monsters[0].monsterId}`); return null; }
    return fallback;
  }
}
