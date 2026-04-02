// Procedural tilemap generator — creates maps at runtime
// Returns 2D arrays of tile indices matching our generated tilesets

// Overworld tiles: 0=grass, 1=path, 2=water, 3=tree, 4=mountain, 5=bridge, 6=town, 7=cave, 8=castle, 11=sign
//   12=tower, 13=wind, 14=dense-forest, 15=crystal-cave, 16=frozen-cave, 17=snow, 18=sand, 19=pyramid
// Town tiles: 0=floor, 1=wall, 2=house-roof, 3=grass, 4=water, 5=path, 6=save, 7=exit
//   8=shop-awning, 9=house-wall-window, 10=house-wall-door, 11=shop-wall-display, 12=shop-wall-door
// Dungeon tiles: 0=floor, 1=wall, 2=cracked, 3=door, 4=treasure, 5=lava, 6=stairs-up, 7=boss
//   8=opened-chest, 9=stairs-down, 10=boss-exit-portal, 11=boss-warp-portal, 12=boss-exit-stairs
//   14=save-crystal, 15=locked-door, 16=floor-key, 17=hidden-wall, 18=entrance-plaque, 19=wind-barrier
//   20=red-barrier, 21=blue-barrier, 22=green-barrier, 23=crystal-pillar, 24=torch, 25=ice, 26=sand-pit
//   27=quicksand, 28=ice-block, 29=shadow-portal

/** Directional signpost data populated by generateOverworldMap. */
export type SignBranch = { arrow: string; mapIds: string[] };
export const overworldSigns: { x: number; y: number; textKey: string; branches?: SignBranch[] }[] = [];

function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

// Perlin-like noise helper for organic terrain
function noiseAt(x: number, y: number, scale: number, seed: number): number {
  const nx = x * scale + seed;
  const ny = y * scale + seed * 0.7;
  return Math.sin(nx * 1.3 + ny * 0.7) * Math.cos(ny * 1.1 + nx * 0.3)
       + Math.sin(nx * 0.4 + ny * 1.6) * 0.5
       + Math.cos(nx * 2.1 - ny * 0.9) * 0.3;
}

export function generateOverworldMap(width: number, height: number): number[][] {
  const rand = seededRandom(42);
  const map: number[][] = [];

  // ═══════════════════════════════════════════════════════════════════
  //  320×400 map with 4 landmasses surrounded by ocean
  //
  //  LM1 (SW, Act 1):   x≈20-150, y≈230-380  — plains, forests, coast
  //  LM2 (SE, Act 2):   x≈170-300, y≈230-380 — mountains split into S/N zones, frozen lake
  //  LM3 (NE, Act 3-4): x≈170-300, y≈20-200  — desert east, volcanic west
  //  LM4 (NW, Act 5):   x≈20-150, y≈20-200   — corrupted, demon territory
  //
  //  Gate straits (5-8 tile ocean gaps):
  //    Crystal Cave:   x≈149-171, y≈290-310  (LM1↔LM2)
  //    Shadow Cave:    x≈253-267, y≈199-234  (LM2↔LM3)
  //    Volcanic Forge: x≈149-171, y≈95-125   (LM3↔LM4)
  // ═══════════════════════════════════════════════════════════════════

  // ── Landmass shape function using noise for organic coastlines ──
  // Returns true if (x,y) is "land" for a given landmass center/bounds
  const isLandLM = (x: number, y: number,
    cx: number, cy: number,   // center of landmass
    hw: number, hh: number,   // half-width, half-height of landmass
    seed: number): boolean => {
    // Normalized distance from center (0 at center, 1 at edge)
    const nx = (x - cx) / hw;
    const ny = (y - cy) / hh;
    const baseDist = nx * nx + ny * ny; // elliptical distance
    // Noise-based coastline wobble
    const coastNoise = noiseAt(x, y, 0.04, seed) * 0.25
                     + noiseAt(x, y, 0.08, seed + 100) * 0.15;
    return baseDist + coastNoise < 1.0;
  };

  // Landmass definitions: center, half-extents
  const lm1 = { cx: 85, cy: 305, hw: 65, hh: 75, seed: 1.0 };   // SW
  const lm2 = { cx: 235, cy: 305, hw: 65, hh: 75, seed: 2.0 };  // SE
  const lm3 = { cx: 235, cy: 110, hw: 65, hh: 90, seed: 3.0 };  // NE
  const lm4 = { cx: 85, cy: 110, hw: 65, hh: 90, seed: 4.0 };   // NW

  // ── Phase 1: Fill with ocean, carve landmasses ──
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) {
      // Map border is always water
      if (x <= 1 || x >= width - 2 || y <= 1 || y >= height - 2) {
        row.push(2); continue;
      }

      // Check if inside any landmass
      const inLM1 = isLandLM(x, y, lm1.cx, lm1.cy, lm1.hw, lm1.hh, lm1.seed);
      const inLM2 = isLandLM(x, y, lm2.cx, lm2.cy, lm2.hw, lm2.hh, lm2.seed);
      const inLM3 = isLandLM(x, y, lm3.cx, lm3.cy, lm3.hw, lm3.hh, lm3.seed);
      const inLM4 = isLandLM(x, y, lm4.cx, lm4.cy, lm4.hw, lm4.hh, lm4.seed);

      if (!inLM1 && !inLM2 && !inLM3 && !inLM4) {
        row.push(2); // ocean
        continue;
      }

      // ── LM1 terrain: Lush plains, forests, coastline, ponds ──
      if (inLM1) {
        // Dense forests between Greenhollow and Millbrook
        if (x > 60 && x < 90 && y > 310 && y < 340) {
          if (rand() > 0.35) { row.push(3); continue; }
        }
        // Light forests between Millbrook and Port Sapphire
        if (x > 100 && x < 135 && y > 290 && y < 320) {
          if (rand() > 0.7) { row.push(3); continue; }
        }
        // Coastal cliffs (eastern edge — some mountains near coast)
        if (x > 135 && y > 260 && y < 360) {
          const coastMtNoise = noiseAt(x, y, 0.12, 10.0);
          if (coastMtNoise > 0.8 && rand() > 0.5) { row.push(4); continue; }
        }
        // Small pond
        const pondDist = Math.sqrt((x - 95) ** 2 + (y - 330) ** 2);
        if (pondDist < 5 + noiseAt(x, y, 0.4, 4.0) * 2) {
          row.push(2); continue;
        }
        // Scattered trees
        if (rand() > 0.9) { row.push(3); continue; }
        row.push(0); continue;
      }

      // ── LM2 terrain: Mountains, frozen peaks, iron deposits, dense forests ──
      // Layout: organic mountain range at y≈275-298 splits LM2 into:
      //   South zone (entry): Crystal Cave exit → Ironkeep → Iron Mine, Storm Nest
      //   North zone (exploration): Frostwatch → Frozen Lake, Haunted Forest barrier → Haunted Village → Shadow Cave
      //   Mountain pass gap at x≈218-226 connects the two zones (with wind barrier)
      if (inLM2) {
        // ── Organic mountain range (impassable, with natural variation) ──
        if (y >= 275 && y <= 298 && x >= 170 && x <= 300) {
          const isPass = x >= 221 && x <= 222;
          if (!isPass) {
            const mtCenterY = 286 + noiseAt(x, 0, 0.08, 5.5) * 3;
            const mtThickness = 3.5 + noiseAt(x, 0, 0.12, 6.5) * 2.5;
            const distFromCenter = Math.abs(y - mtCenterY);
            if (distFromCenter < mtThickness) { row.push(4); continue; }
            if (distFromCenter < mtThickness + 2) {
              if (noiseAt(x, y, 0.2, 3.3) > 0.3 && rand() > 0.4) { row.push(4); continue; }
            }
          }
        }
        // (mixed barrier removed — replaced by new north zone terrain below)
        // ── South zone terrain (y > 294): plains with some trees ──
        if (y > 294) {
          // Light forests south of Ironkeep
          if (x > 210 && x < 270 && y > 330 && y < 365) {
            if (rand() > 0.5) { row.push(3); continue; }
          }
          // Scattered trees
          if (rand() > 0.88) { row.push(3); continue; }
          row.push(0); continue;
        }
        // ── NEW North Zone Terrain (y < 275) ──

        // ── Vertical dense forest barrier (blocks access to Shadow Cave) ──
        // Runs x:238-242, from water (~y=230) to mountain range (y=280, overlapping for no gaps)
        if (x >= 238 && x <= 242 && y >= 230 && y <= 280) {
          const isHFWest = x <= 239 && Math.abs(y - 248) <= 1;
          const isHFEast = x >= 241 && Math.abs(y - 248) <= 1;
          if (!isHFWest && !isHFEast) {
            row.push(14); continue;  // dense forest tile
          }
        }
        // Scatter regular trees around barrier for natural blending
        if (((x >= 234 && x <= 237) || (x >= 243 && x <= 246)) && y >= 230 && y <= 280) {
          if (rand() > 0.4) { row.push(3); continue; }
        }

        // Frozen lake (WEST of Frostwatch, centered at 200, 265)
        const fLakeDist = Math.sqrt((x - 200) ** 2 + (y - 265) ** 2);
        const fLakeNoise = noiseAt(x, y, 0.25, 6.0);
        if (fLakeDist < 8 + fLakeNoise * 2.5 && fLakeDist > 1.5) {
          row.push(2); continue;
        }

        // Frozen peaks near lake (west area)
        if (x > 185 && x < 215 && y > 258 && y < 275) {
          const fpn = noiseAt(x, y, 0.12, 7.0);
          if (fpn > 0.45 && rand() > 0.4) { row.push(4); continue; }
        }

        // Light forests in north zone open areas
        if (y < 275 && y > 230) {
          if (rand() > 0.88) { row.push(3); continue; }
        }

        // Scattered trees
        if (rand() > 0.85) { row.push(3); continue; }
        row.push(0); continue;
      }

      // ── LM3 terrain: Desert (south/east + all interior), volcanic (west/north), oasis ──
      if (inLM3) {
        // Volcanic mountains (west side, x < 210) — dense clusters
        if (x < 210) {
          const volcNoise = noiseAt(x, y, 0.1, 3.0);
          if (volcNoise > 0.5 && rand() > 0.3) { row.push(4); continue; }
          // Lava pools — only far north volcanic area, away from main paths
          if (x < 200 && y < 75) {
            const lavaNoise = noiseAt(x, y, 0.2, 5.0);
            if (lavaNoise > 0.9 && rand() > 0.4) { row.push(2); continue; }
          }
        }
        // Oasis clearing (keep open + vegetated around Oasis Haven)
        const oasisDist = Math.sqrt((x - 220) ** 2 + (y - 150) ** 2);
        if (oasisDist < 12) {
          if (oasisDist > 8 && rand() > 0.6) { row.push(3); continue; } // palm trees
          if (oasisDist > 5 && oasisDist < 8 && rand() > 0.5) { row.push(2); continue; } // oasis water
          row.push(0); continue;
        }
        // ── Act 3→4 gate mountain range — banked south on west end to close bypass ──
        // Western end curves south so players can't cut through without using the ruinsCamp path
        if (y >= 75 && y <= 130 && x >= 165 && x <= 290) {
          const westBank = x < 230 ? (230 - x) * 0.35 : 0; // shifts range ~12 tiles south at x=195
          const rangeCY = 87 + westBank + noiseAt(x, 0, 0.09, 17.0) * 3;
          const rangeHH = 5 + noiseAt(x, 0, 0.11, 18.0) * 2;
          const distC = Math.abs(y - rangeCY);
          if (distC < rangeHH) { row.push(4); continue; }
          if (distC < rangeHH + 2) {
            if (noiseAt(x, y, 0.22, 19.0) > 0.2 && rand() > 0.35) { row.push(4); continue; }
          }
        }
        // ── East ridge — organic vertical cliff wall (blocks east shortcuts to oasis) ──
        if (y >= 112 && y <= 194 && x >= 248 && x <= 292) {
          const ridgeCX = 268 + noiseAt(0, y, 0.09, 20.0) * 5;
          const ridgeHW = 11 + noiseAt(0, y, 0.11, 21.0) * 4;
          const distR = Math.abs(x - ridgeCX);
          if (distR < ridgeHW) { row.push(4); continue; }
          if (distR < ridgeHW + 3) {
            if (noiseAt(x, y, 0.22, 22.0) > 0.2 && rand() > 0.35) { row.push(4); continue; }
          }
        }
        // ── Forge-Magma corridor blocker — dense organic mountains closing the gap ──
        // between the Act3/4 gate range (y≈87-100) and the path-north wall (y≈112-123)
        // in the x=165-245 zone. Blocks overworld passage between magmaTunnels and
        // volcanicForge. Paths at x=195 (vertical) and y=110 (forge entry) stamp through.
        if (y >= 85 && y <= 117 && x >= 165 && x <= 245) {
          const gapNoise = noiseAt(x, y, 0.13, 36.0);
          if (gapNoise > 0.25 && rand() > 0.15) { row.push(4); continue; }
          if (gapNoise > 0.08 && rand() > 0.65) { row.push(4); continue; }
        }
        // ── Path-north wall — continuous organic barrier along the north side of the ──
        // ruinsCamp→oasisHaven path. Runs the full width (x=165-290) so:
        //   • West portion seals the south/east approach to volcanic forge
        //   • East portion blocks any shortcut north without using the ruinsCamp path
        // The drawn paths (forge at y=110, ruinsCamp path at y=120, scorchedRuins at x=278)
        // all carve organic passes through it via stampPaths.
        if (y >= 107 && y <= 128 && x >= 165 && x <= 290) {
          const wallCY = 117 + noiseAt(x, 0, 0.09, 33.0) * 3;
          const wallHH = 6 + noiseAt(x, 0, 0.11, 34.0) * 2;
          const distW = Math.abs(y - wallCY);
          if (distW < wallHH) { row.push(4); continue; }
          if (distW < wallHH + 2 && noiseAt(x, y, 0.2, 35.0) > 0.2 && rand() > 0.35) { row.push(4); continue; }
        }
        // ── North ridge — organic horizontal wall (blocks direct north from oasisHaven area) ──
        // Sits south of the path-north wall; players exiting oasisHaven northward are funnelled
        // back through the ruinsCamp path opening. West edge tapers organically (x=193-225).
        if (y >= 124 && y <= 152 && x >= 193 && x <= 268) {
          const ridgeCY = 137 + noiseAt(x, 0, 0.1, 23.0) * 4;
          const ridgeHH = 6 + noiseAt(x, 0, 0.12, 24.0) * 3;
          const distN = Math.abs(y - ridgeCY);
          // West taper: ridge fades from 0 at x=193 to full height at x=225
          const westTaper = x < 225 ? Math.max(0, (x - 193) / 32.0) : 1.0;
          if (westTaper > 0.1 && distN < ridgeHH * westTaper) { row.push(4); continue; }
          // Scattered fringe — denser on east side, fades to sparse on west
          const scatterThresh = 0.25 + (1.0 - westTaper) * 0.45;
          if (distN < ridgeHH + 3 && noiseAt(x, y, 0.18, 37.0) > scatterThresh && rand() > 0.35) { row.push(4); continue; }
        }
        // ── Desert zone — all of LM3 interior south of the Act3/4 range ──
        // No grass patches; oasis clearing above already handles the vegetated area
        if (y > 90 && y < 200) {
          const ruinNoise = noiseAt(x, y, 0.15, 9.0);
          if (ruinNoise > 0.7 && rand() > 0.5) { row.push(4); continue; } // rock outcrops
          row.push(18); continue; // sand
        }
        row.push(0); continue;
      }

      // ── LM4 terrain: Dark corrupted land, dead forests, demon territory ──
      if (inLM4) {
        // Mountain maze (similar to old Act 5) — fill with mountains, carve later
        if (y < 80) {
          row.push(4); continue;
        }
        // Dead forest patches
        if (x > 40 && x < 130 && y > 90 && y < 170) {
          if (rand() > 0.7) { row.push(3); continue; }
        }
        // Corrupted mountain clusters
        const corruptNoise = noiseAt(x, y, 0.08, 6.0);
        if (corruptNoise > 0.7 && rand() > 0.4) { row.push(4); continue; }
        // Scattered dead trees
        if (rand() > 0.88) { row.push(3); continue; }
        row.push(0); continue;
      }

      row.push(0); // fallback grass
    }
    map.push(row);
  }

  // ── Phase 2: Carve paths between key locations ──

  // Helper: stamp path tiles (always path, no bridge distinction)
  const stampPaths = (pathPoints: [number, number][]) => {
    for (const [px, py] of pathPoints) {
      if (px >= 0 && px < width && py >= 0 && py < height) {
        if (map[py][px] === 6 || map[py][px] === 7 || map[py][px] === 8 || map[py][px] === 9 || map[py][px] === 10 || map[py][px] === 12) continue;
        map[py][px] = 1; // Always path tile
      }
    }
  };

  // ── LM1 paths (Act 1) ──
  stampPaths([
    ...pathBetween(60, 340, 45, 350),   // greenhollow → sunkenCellar
    ...pathBetween(60, 340, 80, 310),   // greenhollow → whisperingWoodsCave
    ...pathBetween(60, 340, 100, 320),  // greenhollow → millbrook
    ...pathBetween(100, 320, 130, 290), // millbrook → portSapphire
    ...pathBetween(130, 290, 140, 350), // portSapphire → coastalReef
    ...pathBetween(130, 290, 120, 260), // portSapphire → mistyGrotto
    ...pathBetween(130, 290, 148, 295), // portSapphire → crystalCave (LM1 entrance)
  ]);

  // ── LM2 paths (Act 2) — guided linear progression ──
  // South zone: Crystal Cave exit → Ironkeep → Iron Mine, Storm Nest, mountain pass
  stampPaths([
    ...pathBetween(172, 305, 200, 320), // crystalCave exit → ironkeep
    ...pathBetween(200, 320, 185, 335), // ironkeep → ironMine
    ...pathBetween(200, 320, 280, 295), // ironkeep → stormNest
    ...pathBetween(200, 320, 222, 295), // ironkeep → mountain pass (south approach)
  ]);
  // Mountain pass corridor
  stampPaths([
    ...pathBetween(222, 295, 222, 275), // through mountain pass to north side
  ]);
  // North zone paths (redesigned)
  stampPaths([
    ...pathBetween(222, 275, 222, 262), // pass exit → frostwatch
    ...pathBetween(222, 262, 200, 265), // frostwatch → frozenLake (WEST)
    ...pathBetween(222, 262, 238, 248), // frostwatch → HF west entry
    ...pathBetween(242, 248, 252, 242), // HF east exit → ravenhollow
    ...pathBetween(252, 242, 260, 234), // ravenhollow → shadowCave
  ]);

  // ── LM3 paths (Act 3/4) ──
  stampPaths([
    ...pathBetween(260, 198, 270, 120), // shadowCave exit → ruinsCamp (carves through east ridge)
    ...pathBetween(270, 120, 220, 150), // ruinsCamp → oasisHaven (carves through north ridge)
    ...pathBetween(220, 150, 225, 160), // oasisHaven → oasisDepths
    ...pathBetween(220, 150, 250, 140), // oasisHaven → desertTomb
    // banditHideout: no direct path — players must explore east from ruinsCamp
    ...pathBetween(270, 120, 278, 93),  // ruinsCamp → north fork (at x=278,y=93)
    ...pathBetween(278, 93, 242, 93),   // fork → magmaTunnels south entrance (west branch)
    ...pathBetween(278, 93, 278, 82),   // fork → scorchedRuins (north branch, close to mountains)
    ...pathBetween(242, 81, 195, 80),   // magmaTunnels north exit → embersRest (Act4 side)
    ...pathBetween(195, 80, 202, 48),   // embersRest → emberMines
    ...pathBetween(195, 80, 185, 48),   // embersRest → obsidianCavern
    ...pathBetween(195, 80, 195, 110),  // embersRest south (stays inland at x=195)
    ...pathBetween(195, 110, 172, 110), // west at y=110 to volcanicForge entrance
  ]);

  // ── LM4 paths (Act 5) — carved into mountain maze ──
  stampPaths([
    ...pathBetween(148, 110, 100, 150), // volcanicForge exit → lastBastion
    ...pathBetween(100, 150, 70, 100),  // lastBastion → havensEdge
    ...pathBetween(70, 100, 80, 60),    // havensEdge → demonBarracks
    ...pathBetween(70, 100, 120, 70),   // havensEdge → voidRift
    ...pathBetween(70, 100, 85, 30),    // havensEdge → demonCastle approach
  ]);

  // ── Phase 3: LM4 mountain maze (y < 80 region) ──
  // Collect path/grass seeds and carve random corridors
  const lm4MazeTop = 22;
  const lm4MazeBot = 79;
  const lm4MazeLeft = 22;
  const lm4MazeRight = 148;

  const mazeSeeds: [number, number][] = [];
  for (let y = lm4MazeTop; y <= lm4MazeBot; y++) {
    for (let x = lm4MazeLeft; x < lm4MazeRight; x++) {
      if (map[y][x] === 1 || map[y][x] === 0) {
        mazeSeeds.push([x, y]);
      }
    }
  }

  // Random-walk corridors branching from the main paths
  for (let branch = 0; branch < 200; branch++) {
    if (mazeSeeds.length === 0) break;
    const startIdx = Math.floor(rand() * mazeSeeds.length);
    let [mx, my] = mazeSeeds[startIdx];
    const primaryDir = Math.floor(rand() * 4);
    const walkLen = 10 + Math.floor(rand() * 40);

    for (let step = 0; step < walkLen; step++) {
      const dir = rand() > 0.45 ? primaryDir : Math.floor(rand() * 4);
      const ddx = [0, 0, -1, 1][dir];
      const ddy = [-1, 1, 0, 0][dir];
      const nmx = mx + ddx;
      const nmy = my + ddy;
      if (nmx >= lm4MazeLeft && nmx < lm4MazeRight && nmy >= lm4MazeTop && nmy <= lm4MazeBot) {
        mx = nmx; my = nmy;
        if (map[my][mx] === 4) {
          map[my][mx] = 0;
          mazeSeeds.push([mx, my]);
        }
      }
    }
  }

  // Winding maze paths to portal locations
  const carveMaze = (cx: number, cy: number) => {
    if (cx >= lm4MazeLeft && cx < lm4MazeRight && cy >= lm4MazeTop && cy <= lm4MazeBot) {
      if (map[cy][cx] === 4) map[cy][cx] = 0;
    }
  };

  const carveMazePath = (sx: number, sy: number, ex: number, ey: number) => {
    let x = sx, y = sy;
    let safety = 0;
    while ((x !== ex || y !== ey) && safety++ < 800) {
      carveMaze(x, y);
      if (rand() < 0.6) {
        if (Math.abs(x - ex) >= Math.abs(y - ey)) x += x < ex ? 1 : -1;
        else y += y < ey ? 1 : -1;
      } else {
        if (Math.abs(x - ex) >= Math.abs(y - ey)) y += rand() > 0.5 ? 1 : -1;
        else x += rand() > 0.5 ? 1 : -1;
      }
      x = Math.max(lm4MazeLeft, Math.min(lm4MazeRight - 1, x));
      y = Math.max(lm4MazeTop, Math.min(lm4MazeBot, y));
    }
    carveMaze(ex, ey);
  };

  // Portal locations in LM4 maze
  carveMazePath(70, 70, 40, 50);   // havensEdge area → Stormreach
  carveMazePath(100, 70, 130, 40); // near voidRift → Frostfall
  carveMazePath(70, 100, 50, 130); // near havensEdge → Sunken Temple (south, not in maze)
  carveMazePath(100, 100, 120, 140); // near lastBastion → Twilight (south, not in maze)

  // ── Phase 4: Demon Castle island in LM4 ──
  const castleX = 85, castleY = 30;
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const ix = castleX + dx;
      const iy = castleY + dy;
      if (ix >= 2 && ix < width - 2 && iy >= 2 && iy < height - 2) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= 5 && dist <= 7.5) {
          map[iy][ix] = 2; // water moat
        } else if (dist < 5) {
          map[iy][ix] = 0; // island ground
        }
      }
    }
  }
  // Land bridge south of castle
  for (let y = 35; y <= 50; y++) {
    if (y >= 2 && y < height - 2) {
      if (map[y][castleX] === 4 || map[y][castleX] === 2) map[y][castleX] = 1;
      if (map[y][castleX + 1] === 4 || map[y][castleX + 1] === 2) map[y][castleX + 1] = 1;
    }
  }

  // ── Phase 5: Narrow strait land bridges at gate dungeons ──
  // These ensure the gate dungeon entrances on each shore are accessible.
  // Crystal Cave strait: x≈149-171, y≈290-310
  // Ensure land tiles on LM1 east coast at (148,295) and LM2 west coast at (172,305)
  for (let dy = -3; dy <= 3; dy++) {
    const sy1 = 295 + dy;
    if (sy1 >= 2 && sy1 < height - 2) {
      for (let dx = -2; dx <= 0; dx++) {
        const sx = 148 + dx;
        if (sx >= 2 && map[sy1][sx] === 2) map[sy1][sx] = 0;
      }
    }
    const sy2 = 305 + dy;
    if (sy2 >= 2 && sy2 < height - 2) {
      for (let dx = 0; dx <= 2; dx++) {
        const sx = 172 + dx;
        if (sx < width - 2 && map[sy2][sx] === 2) map[sy2][sx] = 0;
      }
    }
  }

  // Shadow Cave strait: x≈253-267, y≈199-234
  for (let dx = -3; dx <= 3; dx++) {
    const sx = 260 + dx;
    if (sx >= 2 && sx < width - 2) {
      // LM2 shore (bottom)
      for (let dy = 0; dy <= 2; dy++) {
        const sy = 235 - dy;
        if (sy >= 2 && map[sy][sx] === 2) map[sy][sx] = 0;
      }
      // LM3 shore (top)
      for (let dy = 0; dy <= 2; dy++) {
        const sy = 198 + dy;
        if (sy < height - 2 && map[sy][sx] === 2) map[sy][sx] = 0;
      }
    }
  }

  // Volcanic Forge strait: x≈149-171, y≈105-115
  for (let dy = -3; dy <= 3; dy++) {
    const sy = 110 + dy;
    if (sy >= 2 && sy < height - 2) {
      // LM3 shore (east)
      for (let dx = 0; dx <= 2; dx++) {
        const sx = 172 + dx;
        if (sx < width - 2 && map[sy][sx] === 2) map[sy][sx] = 0;
      }
      // LM4 shore (west)
      for (let dx = -2; dx <= 0; dx++) {
        const sx = 148 + dx;
        if (sx >= 2 && map[sy][sx] === 2) map[sy][sx] = 0;
      }
    }
  }

  // ── Phase 6: Town markers ──
  const towns: [number, number][] = [
    // LM1
    [60, 340], [100, 320], [130, 290],
    // LM2
    [200, 320], [222, 262], [252, 242],
    // LM3
    [220, 150], [270, 120],
    [195, 80],
    // LM4
    [100, 150], [70, 100],
  ];
  for (const [tx, ty] of towns) {
    if (ty >= 0 && ty < height && tx >= 0 && tx < width) map[ty][tx] = 6;
  }

  // ── Phase 7: Dungeon entrance markers ──
  const caveDungeons: [number, number][] = [
    // LM1
    [45, 350], [80, 310], [140, 350], [120, 260],       // sunkenCellar, whisperingWoods, coastalReef, mistyGrotto
    // crystalCave uses tile 15 (crystal cave icon) — see crystalCaveDungeons below
    // LM2
    [185, 335],                                               // ironMine
    [260, 234],                                               // shadowCave LM2 entrance (north, near strait)
    // LM3
    [225, 160], [298, 133], [278, 82],                     // oasisDepths, banditHideout (far east, moved south), scorchedRuins
    [202, 48], [242, 93], [242, 81], [185, 48],            // emberMines, magmaTunnels south+north, obsidianCavern
    [172, 110], [148, 110],                                // volcanicForge LM3/LM4 entrances
    // LM4
    [80, 60], [120, 70],                                   // demonBarracks, voidRift
  ];
  for (const [dx, dy] of caveDungeons) {
    if (dy >= 0 && dy < height && dx >= 0 && dx < width) map[dy][dx] = 7;
  }

  // Pyramid dungeon entrance (tile 19) — desert tomb icon
  const pyramidDungeons: [number, number][] = [
    [250, 140],  // desertTomb
  ];
  for (const [px, py] of pyramidDungeons) {
    if (py >= 0 && py < height && px >= 0 && px < width) map[py][px] = 19;
  }

  // Demon Castle uses castle tile (8)
  map[castleY][castleX] = 8;

  // Portal tiles (tile 9) for 4 portal lands in LM4
  const portals: [number, number][] = [
    [40, 50],    // Stormreach Isles
    [130, 40],   // Frostfall Peaks
    [50, 130],   // Sunken Temple Isle
    [120, 140],  // Twilight Realm
  ];
  for (const [px, py] of portals) {
    if (py >= 0 && py < height && px >= 0 && px < width) map[py][px] = 9;
  }

  // Forest dungeon entrance (tile 10) — dark gap between trees
  const forestDungeons: [number, number][] = [
    [238, 248],  // hauntedForest west entrance
    [242, 248],  // hauntedForest east exit
  ];
  for (const [fx, fy] of forestDungeons) {
    if (fy >= 0 && fy < height && fx >= 0 && fx < width) map[fy][fx] = 10;
  }

  // Tower dungeon entrance (tile 12) — stone tower icon
  const towerDungeons: [number, number][] = [
    [280, 295],  // stormNest
  ];
  for (const [tx, ty] of towerDungeons) {
    if (ty >= 0 && ty < height && tx >= 0 && tx < width) map[ty][tx] = 12;
  }

  // Crystal Cave dungeon entrance (tile 15) — crystal cave icon
  const crystalCaveDungeons: [number, number][] = [
    [148, 295],  // crystalCave LM1 entrance
    [172, 305],  // crystalCave LM2 entrance
  ];
  for (const [cx, cy] of crystalCaveDungeons) {
    if (cy >= 0 && cy < height && cx >= 0 && cx < width) map[cy][cx] = 15;
  }

  // Frozen Lake dungeon entrance (tile 16) — frozen cave icon
  const frozenDungeons: [number, number][] = [
    [200, 265],  // frozenLake
  ];
  for (const [fx, fy] of frozenDungeons) {
    if (fy >= 0 && fy < height && fx >= 0 && fx < width) map[fy][fx] = 16;
  }

  // (Snow terrain placed after Phase 10 re-stamp — see below)

  // ── Phase 8: Ensure tiles within radius 2 around all markers are walkable ──
  const allMarkers: [number, number][] = [...towns, ...caveDungeons, ...pyramidDungeons, [castleX, castleY], ...portals, ...forestDungeons, ...towerDungeons, ...crystalCaveDungeons, ...frozenDungeons];
  for (const [mx, my] of allMarkers) {
    for (let adjDy = -2; adjDy <= 2; adjDy++) {
      for (let adjDx = -2; adjDx <= 2; adjDx++) {
        if (adjDx === 0 && adjDy === 0) continue; // skip the marker itself
        const ax = mx + adjDx, ay = my + adjDy;
        if (ax >= 2 && ax < width - 2 && ay >= 2 && ay < height - 2) {
          // Don't overwrite other markers (towns, dungeons, portals, castle)
          const t = map[ay][ax];
          if (t === 6 || t === 7 || t === 8 || t === 9 || t === 10 || t === 12 || t === 15 || t === 16 || t === 19) continue;
          if (t === 4 || t === 2) {
            map[ay][ax] = 1; // path
          }
        }
      }
    }
  }

  // ── Phase 8b: Fix rogue bridge tiles on land ──
  // Scan area south of Millbrook (100,320) and paths from Port Sapphire
  // to Coastal Reef and Crystal Cave — convert bridge tiles (5) that are NOT
  // over water back to path tiles (1).
  // Region: y 270..360, x 90..155 covers Millbrook→Port Sapphire→coastalReef→crystalCave
  for (let ry = 270; ry <= 360; ry++) {
    for (let rx = 90; rx <= 155; rx++) {
      if (ry >= 0 && ry < height && rx >= 0 && rx < width) {
        if (map[ry][rx] === 5) {
          // Bridge tile on land — should be path. Only keep bridges over water.
          // Check if this was originally water (surrounding tiles are water) — if not, convert.
          let overWater = false;
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nx = rx + dx, ny = ry + dy;
            if (ny >= 0 && ny < height && nx >= 0 && nx < width && map[ny][nx] === 2) {
              overWater = true;
              break;
            }
          }
          if (!overWater) {
            map[ry][rx] = 1;
          }
        }
      }
    }
  }

  // ── Phase 9: Gate dungeon water barriers ──
  // Ensure ocean between gate dungeon entrance pairs can't be walked around

  // Crystal Cave: water band between LM1(148,295) and LM2(172,305)
  // The strait runs diagonally: LM1 at y≈295, LM2 at y≈305
  for (let wy = 290; wy <= 310; wy++) {
    for (let wx = 150; wx <= 170; wx++) {
      if (wy >= 2 && wy < height - 2 && wx >= 2 && wx < width - 2) {
        if (map[wy][wx] !== 7 && map[wy][wx] !== 6 && map[wy][wx] !== 8) {
          map[wy][wx] = 2;
        }
      }
    }
  }
  // Re-stamp gate entrances and ensure approach
  map[295][148] = 7; map[305][172] = 7;
  map[296][148] = 1; map[294][148] = 1; map[306][172] = 1; map[304][172] = 1;

  // Shadow Cave: water strait between LM2 and LM3 — irregular coastline shape
  // Core water band (narrower, centered on the strait)
  for (let wy = 202; wy <= 231; wy++) {
    // Vary width per row for natural coastline (wider in middle, narrower at edges)
    const midY = 216;
    const distFromMid = Math.abs(wy - midY);
    const halfW = Math.max(3, 7 - Math.floor(distFromMid / 4));
    for (let wx = 260 - halfW; wx <= 260 + halfW; wx++) {
      if (wy >= 2 && wy < height - 2 && wx >= 2 && wx < width - 2) {
        if (map[wy][wx] !== 7 && map[wy][wx] !== 6 && map[wy][wx] !== 8) {
          map[wy][wx] = 2;
        }
      }
    }
  }
  // Shadow Cave entrance at (260,234) — sits on the south coastline
  // Water directly behind (north of) the cave
  for (let wx = 257; wx <= 263; wx++) {
    if (map[232]?.[wx] !== undefined && map[232][wx] !== 7) map[232][wx] = 2;
    if (map[233]?.[wx] !== undefined && map[233][wx] !== 7) map[233][wx] = 2;
  }
  // Mountain cliffs flanking the cave (natural coastline)
  for (let wy = 232; wy <= 235; wy++) {
    for (const wx of [256, 257, 263, 264]) {
      if (map[wy]?.[wx] !== undefined && map[wy][wx] !== 7 && map[wy][wx] !== 2) {
        map[wy][wx] = 4; // mountain
      }
    }
  }
  // Ensure path tile ONLY directly south of cave (approach from below)
  if (map[235]?.[260] !== undefined) map[235][260] = 1; // path south of cave

  // LM3 exit (260,198) — cave icon so player can re-enter from Act 3 side
  // Clear a 5-tile north corridor so the player isn't immediately blocked
  if (map[198]?.[260] !== undefined) map[198][260] = 7;
  for (let cy = 194; cy <= 202; cy++) {
    for (let cx = 258; cx <= 262; cx++) {
      if (map[cy]?.[cx] !== undefined && map[cy][cx] !== 7 && map[cy][cx] !== 6 && map[cy][cx] !== 8 && map[cy][cx] !== 10) {
        map[cy][cx] = 1; // walkable path
      }
    }
  }
  map[198][260] = 7; // re-stamp icon after clearing

  // Volcanic Forge: water band between LM3(172,110) and LM4(148,110)
  for (let wy = 105; wy <= 115; wy++) {
    for (let wx = 150; wx <= 170; wx++) {
      if (wy >= 2 && wy < height - 2 && wx >= 2 && wx < width - 2) {
        if (map[wy][wx] !== 7 && map[wy][wx] !== 6 && map[wy][wx] !== 8) {
          map[wy][wx] = 2;
        }
      }
    }
  }
  // Re-stamp gate entrances and ensure approach
  map[110][172] = 7; map[110][148] = 7;
  map[111][172] = 1; map[109][172] = 1; map[111][148] = 1; map[109][148] = 1;

  // Re-stamp scorchedRuins — moved north to (278,82), inside the Act3/4 gate mountain range,
  // so paths carving through may overwrite the tile; restore it here after stampPaths.
  if (map[82]?.[278] !== undefined) {
    map[82][278] = 7; // scorchedRuins entrance marker
    if (map[83]?.[278] !== undefined && map[83][278] !== 7 && map[83][278] !== 6) map[83][278] = 1;
  }
  // Block passage north and sides of scorchedRuins — seal with mountains so players can't slip past
  for (let ny = 78; ny <= 81; ny++) {
    for (let nx = 275; nx <= 282; nx++) {
      if (map[ny]?.[nx] !== undefined && map[ny][nx] !== 7 && map[ny][nx] !== 6) map[ny][nx] = 4;
    }
  }
  // Place sand tiles around banditHideout entrance so cave icon blends with desert terrain
  for (let ny = 131; ny <= 135; ny++) {
    for (let nx = 296; nx <= 300; nx++) {
      if (map[ny]?.[nx] !== undefined && map[ny][nx] !== 7 && map[ny][nx] !== 6 && map[ny][nx] !== 1) {
        map[ny][nx] = 18; // sand
      }
    }
  }

  // ── Lake barrier between Millbrook and Whispering Woods Cave ──
  // Centered at (90, 298), far enough east to NOT touch the cave at (80, 310).
  // Only covers x:85-100 to block the direct east-west shortcut.
  {
    const lakeCX = 92;
    const lakeCY = 300;
    const lakeHW = 8;   // x range ~84-100
    const lakeHH = 25;  // y range ~275-325
    for (let wy = 275; wy <= 325; wy++) {
      for (let wx = 84; wx <= 100; wx++) {
        if (wy < 2 || wy >= height - 2 || wx < 2 || wx >= width - 2) continue;
        const nx = (wx - lakeCX) / lakeHW;
        const ny = (wy - lakeCY) / lakeHH;
        const dist = nx * nx + ny * ny;
        const shoreNoise = noiseAt(wx, wy, 0.15, 77.0) * 0.18;
        if (dist + shoreNoise < 1.0) {
          if (map[wy][wx] !== 7 && map[wy][wx] !== 6 && map[wy][wx] !== 8 && map[wy][wx] !== 9 && map[wy][wx] !== 10) {
            map[wy][wx] = 2;
          }
        }
      }
    }
  }

  // Path from south connects to cave with trees surrounding it
  // Only stamp path tiles from south approach, leave trees on other sides
  for (let py = 311; py <= 315; py++) {
    if (py < height) map[py][80] = 1; // path connecting south
    if (py < height && 81 < width) map[py][81] = 1;
  }

  // ── Phase 10: Re-stamp ALL markers (final pass) ──
  for (const [tx, ty] of towns) {
    if (ty >= 0 && ty < height && tx >= 0 && tx < width) map[ty][tx] = 6;
  }
  for (const [dx, dy] of caveDungeons) {
    if (dy >= 0 && dy < height && dx >= 0 && dx < width) map[dy][dx] = 7;
  }
  map[castleY][castleX] = 8;
  for (const [px, py] of portals) {
    if (py >= 0 && py < height && px >= 0 && px < width) map[py][px] = 9;
  }
  for (const [fx, fy] of forestDungeons) {
    if (fy >= 0 && fy < height && fx >= 0 && fx < width) map[fy][fx] = 10;
  }
  for (const [tx2, ty2] of towerDungeons) {
    if (ty2 >= 0 && ty2 < height && tx2 >= 0 && tx2 < width) map[ty2][tx2] = 12;
  }
  for (const [cx, cy] of crystalCaveDungeons) {
    if (cy >= 0 && cy < height && cx >= 0 && cx < width) map[cy][cx] = 15;
  }
  for (const [fx, fy] of frozenDungeons) {
    if (fy >= 0 && fy < height && fx >= 0 && fx < width) map[fy][fx] = 16;
  }
  for (const [px, py] of pyramidDungeons) {
    if (py >= 0 && py < height && px >= 0 && px < width) map[py][px] = 19;
  }

  // ── Snow terrain (tile 17) — gradual transition around frozen lake ──
  // Inner zone (r<8): always snow. Mid zone (8-14): high chance. Outer zone (14-20): scattered patches.
  const snowCX = 200, snowCY = 265;
  const snowInner = 8, snowMid = 14, snowOuter = 20;
  for (let sy = snowCY - snowOuter; sy <= snowCY + snowOuter; sy++) {
    for (let sx = snowCX - snowOuter; sx <= snowCX + snowOuter; sx++) {
      if (sx < 2 || sx >= width - 2 || sy < 2 || sy >= height - 2) continue;
      const dist = Math.sqrt((sx - snowCX) ** 2 + (sy - snowCY) ** 2);
      if (dist > snowOuter) continue;
      const t = map[sy][sx];
      if (t !== 0 && t !== 1 && t !== 3) continue; // only convert grass, path, tree

      // Probability of snow based on distance — smooth gradient
      let snowChance: number;
      if (dist <= snowInner) {
        snowChance = 1.0; // always snow near lake
      } else if (dist <= snowMid) {
        snowChance = 1.0 - (dist - snowInner) / (snowMid - snowInner) * 0.4; // 100% → 60%
      } else {
        snowChance = 0.6 - (dist - snowMid) / (snowOuter - snowMid) * 0.6; // 60% → 0%
      }
      if (rand() < snowChance) {
        map[sy][sx] = 17;
      }
    }
  }

  // ── Phase 11: Path-data-driven signposts ──
  // Work from the actual pathBetween definitions to find where paths diverge.
  // For each hub with multiple outgoing paths, compute where each pair of paths
  // first diverges. Place a sign at each divergence point.
  overworldSigns.length = 0;

  // Define the path network: each hub and its destinations
  // pathBetween goes X-first then Y, so we can compute exact tile arrays
  type PathDest = { mapId: string; dest: [number, number] };
  type Hub = { origin: [number, number]; paths: PathDest[] };

  const hubs: Hub[] = [
    { origin: [60, 340], paths: [
      { mapId: 'sunkenCellar', dest: [45, 350] },
      { mapId: 'whisperingWoodsCave', dest: [80, 310] },
      { mapId: 'millbrook', dest: [100, 320] },
    ]},
    { origin: [100, 320], paths: [
      { mapId: 'greenhollow', dest: [60, 340] },
      { mapId: 'portSapphire', dest: [130, 290] },
    ]},
    { origin: [130, 290], paths: [
      { mapId: 'millbrook', dest: [100, 320] },
      { mapId: 'coastalReef', dest: [140, 350] },
      { mapId: 'mistyGrotto', dest: [120, 260] },
      { mapId: 'crystalCave', dest: [148, 295] },
    ]},
    // LM2 south zone hub: Ironkeep
    { origin: [200, 320], paths: [
      { mapId: 'ironMine', dest: [185, 335] },
      { mapId: 'stormNest', dest: [280, 295] },
      { mapId: 'frostwatch', dest: [222, 295] },  // toward mountain pass
    ]},
    // LM2 north zone hub: Frostwatch
    { origin: [222, 262], paths: [
      { mapId: 'frozenLake', dest: [200, 265] },
      { mapId: 'hauntedForest', dest: [238, 248] },
    ]},
    // LM2 Haunted Village hub (Ravenhollow)
    { origin: [252, 242], paths: [
      { mapId: 'shadowCave', dest: [260, 234] },
    ]},
    // LM3 ruinsCamp — paths west (oasisHaven) and north (toward scorchedRuins/magmaTunnels fork)
    { origin: [270, 120], paths: [
      { mapId: 'oasisHaven', dest: [220, 150] },
      { mapId: 'scorchedRuins', dest: [278, 82] },
    ]},
    // LM3 north fork — where ruinsCamp north path splits: scorchedRuins (north) vs magmaTunnels (west)
    { origin: [278, 93], paths: [
      { mapId: 'scorchedRuins', dest: [278, 82] },
      { mapId: 'magmaTunnels', dest: [242, 93] },
    ]},
    // LM3 oasisHaven — only oasisDepths south (desertTomb sign removed; ruinsCamp direction wrong)
    // Single-path hubs produce no sign — removing to keep only meaningful splits
    // LM3/4 embersRest — paths north-east (emberMines), north-west (obsidianCavern), south (volcanicForge)
    { origin: [195, 80], paths: [
      { mapId: 'emberMines', dest: [202, 48] },
      { mapId: 'obsidianCavern', dest: [185, 48] },
      { mapId: 'volcanicForge', dest: [195, 110] }, // south leg of the path
    ]},
    { origin: [100, 150], paths: [
      { mapId: 'havensEdge', dest: [70, 100] },
      { mapId: 'volcanicForge', dest: [148, 110] },
    ]},
    { origin: [70, 100], paths: [
      { mapId: 'lastBastion', dest: [100, 150] },
      { mapId: 'demonBarracks', dest: [80, 60] },
      { mapId: 'voidRift', dest: [120, 70] },
      { mapId: 'demonCastle', dest: [85, 30] },
    ]},
  ];

  // Generate actual path tile arrays for comparison
  const getPathTiles = (x1: number, y1: number, x2: number, y2: number): [number, number][] => {
    return pathBetween(x1, y1, x2, y2);
  };

  // For each hub, find divergence points between path pairs
  const signPositions = new Set<string>();
  const cardinalDirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const PATH_TILES = new Set([1, 6, 7, 8, 9, 10, 11, 20]); // 20 = sand-variant sign
  const isPath = (px: number, py: number) =>
    px >= 0 && px < width && py >= 0 && py < height && PATH_TILES.has(map[py][px]);

  // Manual arrow overrides for paths that bend (arrow should reflect perceived direction, not first tile)
  const arrowOverrides: Record<string, { nearHub: string; arrow: string }[]> = {
    'greenhollow': [{ nearHub: '100,320', arrow: '↓' }],
    'millbrook': [{ nearHub: '130,290', arrow: '↓' }],
    // scorchedRuins path from ruinsCamp goes east briefly then north — show ↑ (north)
    'scorchedRuins': [{ nearHub: '270,120', arrow: '↑' }],
    // volcanicForge path from embersRest goes south — show ↓
    'volcanicForge': [{ nearHub: '195,80', arrow: '↓' }],
  };

  // Collect all divergence info per hub
  type DivPoint = { x: number; y: number; branches: { arrow: string; mapIds: string[] }[] };
  const divPoints: DivPoint[] = [];

  for (const hub of hubs) {
    const [hx, hy] = hub.origin;
    const pathArrays = hub.paths.map(p => ({
      mapId: p.mapId,
      tiles: getPathTiles(hx, hy, p.dest[0], p.dest[1]),
    }));

    if (pathArrays.length < 2) continue;

    // For each pair of paths, find where they diverge
    // Then collect all divergence points for this hub
    const divergences: Map<string, { x: number; y: number; dirPerDest: Map<string, string> }> = new Map();

    for (let i = 0; i < pathArrays.length; i++) {
      for (let j = i + 1; j < pathArrays.length; j++) {
        const pA = pathArrays[i].tiles;
        const pB = pathArrays[j].tiles;

        // Find last shared tile
        let lastShared = 0;
        const minLen = Math.min(pA.length, pB.length);
        for (let k = 0; k < minLen; k++) {
          if (pA[k][0] === pB[k][0] && pA[k][1] === pB[k][1]) {
            lastShared = k;
          } else break;
        }

        const [sx, sy] = pA[lastShared];
        const key = `${sx},${sy}`;

        if (!divergences.has(key)) {
          divergences.set(key, { x: sx, y: sy, dirPerDest: new Map() });
        }
        const div = divergences.get(key)!;

        // Direction from split point for path A
        if (lastShared + 1 < pA.length) {
          const [nx, ny] = pA[lastShared + 1];
          const dx = Math.sign(nx - sx), dy = Math.sign(ny - sy);
          const arrow = dx === 1 ? '→' : dx === -1 ? '←' : dy === -1 ? '↑' : '↓';
          div.dirPerDest.set(pathArrays[i].mapId, arrow);
        }
        // Direction from split point for path B
        if (lastShared + 1 < pB.length) {
          const [nx, ny] = pB[lastShared + 1];
          const dx = Math.sign(nx - sx), dy = Math.sign(ny - sy);
          const arrow = dx === 1 ? '→' : dx === -1 ? '←' : dy === -1 ? '↑' : '↓';
          div.dirPerDest.set(pathArrays[j].mapId, arrow);
        }
      }
    }

    // Convert divergences to sign data
    for (const [_, div] of divergences) {
      if (div.dirPerDest.size < 2) continue;

      // Skip if this is the hub itself (signs right at towns are redundant)
      if (div.x === hx && div.y === hy) continue;

      // Skip near Darkfang Grotto (120,260) — rogue signs in this area
      if (Math.abs(div.x - 120) + Math.abs(div.y - 260) < 12) continue;

      // Skip if too close to existing sign
      const posKey = `${div.x},${div.y}`;
      let tooClose = false;
      for (const used of signPositions) {
        const [ux, uy] = used.split(',').map(Number);
        if (Math.abs(div.x - ux) + Math.abs(div.y - uy) < 10) { tooClose = true; break; }
      }
      if (tooClose) continue;

      // Apply arrow overrides BEFORE grouping
      for (const [mapId, currentArrow] of div.dirPerDest) {
        const overrides = arrowOverrides[mapId];
        if (overrides) {
          for (const override of overrides) {
            const [ohx, ohy] = override.nearHub.split(',').map(Number);
            if (Math.abs(div.x - ohx) + Math.abs(div.y - ohy) < 15) {
              div.dirPerDest.set(mapId, override.arrow);
            }
          }
        }
      }

      // Group destinations by arrow direction
      const byArrow: Record<string, string[]> = {};
      for (const [mapId, arrow] of div.dirPerDest) {
        if (!byArrow[arrow]) byArrow[arrow] = [];
        byArrow[arrow].push(mapId);
      }

      const arrowEntries = Object.entries(byArrow);
      if (arrowEntries.length < 2) continue; // Need diverging directions (same arrow = bend, not split)

      // Extra filter: skip if this is just a 2-destination bend
      // (A bend has exactly 2 destinations and they're the hub + the endpoint of a single path)
      if (div.dirPerDest.size === 2) {
        const destIds = [...div.dirPerDest.keys()];
        // Check if both destinations are just origin+endpoint of one path from this hub
        const hubMapIds = hub.paths.map(p => p.mapId);
        const isHubOrigin = (id: string) => {
          // Check if this destination is another hub that connects back
          for (const h of hubs) {
            const [ox, oy] = h.origin;
            if (ox === hx && oy === hy) continue;
            if (h.paths.some(p => p.mapId === id || `map.${p.mapId}` === id)) return false;
          }
          return false;
        };
        // If both destinations are on the same path (one forward, one backward), skip
        const arrows = [...div.dirPerDest.values()];
        // Opposite arrows on a single path = bend, not split
        const isOpposite = (a: string, b: string) =>
          (a === '←' && b === '→') || (a === '→' && b === '←') ||
          (a === '↑' && b === '↓') || (a === '↓' && b === '↑');
        if (arrows.length === 2 && isOpposite(arrows[0], arrows[1])) {
          // This is likely a path bend — only 2 paths going in opposite directions
          // Only keep if at least one destination is NOT the hub itself
          // Actually, skip these entirely — a split should have perpendicular divergence
          continue;
        }
      }

      divPoints.push({ x: div.x, y: div.y, branches: arrowEntries.map(([a, ids]) => ({ arrow: a, mapIds: ids })) });
      signPositions.add(posKey);
    }
  }

  // Arrow overrides are applied before grouping (inside the divergence loop above)

  // Place signs adjacent to divergence points
  // Store mapIds so WorldMapScene can resolve names via i18n at display time
  for (let si = 0; si < divPoints.length; si++) {
    const dp = divPoints[si];
    // Build sign data with arrow + mapId list (resolved to names at display time)
    const signBranches = dp.branches.map(b => ({ arrow: b.arrow, mapIds: b.mapIds }));

    // Find a non-path tile adjacent to the divergence point, touching path
    for (const [sdx, sdy] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const sx = dp.x + sdx, sy = dp.y + sdy;
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
      const t = map[sy][sx];
      if (PATH_TILES.has(t) || t === 2 || t === 11 || t === 20) continue;
      let touches = false;
      for (const [tdx, tdy] of cardinalDirs) {
        if (isPath(sx + tdx, sy + tdy)) { touches = true; break; }
      }
      if (!touches) continue;
      // Use sand sign (tile 20) when majority of cardinal neighbours are sand (18)
      const sandNeighbours = cardinalDirs.filter(([dx, dy]) => map[sy + dy]?.[sx + dx] === 18).length;
      const signTile = sandNeighbours >= 2 ? 20 : 11;
      map[sy][sx] = signTile;
      overworldSigns.push({ x: sx, y: sy, textKey: `sign.auto.${si}`, branches: signBranches });
      break;
    }
  }

  // Greenhollow sign is now handled by the algorithmic system above

  // Ruins camp: replace auto-generated sign with a mountain corner decoration.
  // The sign near (270,120) is algorithmically placed — remove it and put a mountain at upper-right corner.
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const sx = 270 + dx, sy = 120 + dy;
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
      if (map[sy][sx] === 11 || map[sy][sx] === 20) {
        map[sy][sx] = 4; // mountain instead of sign post
        const idx = overworldSigns.findIndex(s => s.x === sx && s.y === sy);
        if (idx >= 0) overworldSigns.splice(idx, 1);
      }
    }
  }
  // Place decorative mountain tile at upper-right corner of ruins camp
  if (map[119]?.[271] !== undefined && map[119][271] !== 6 && map[119][271] !== 7) map[119][271] = 4;

  // ── Final: Convert any remaining bridge tiles (5) to path tiles (1) ──
  for (let fy = 0; fy < height; fy++) {
    for (let fx = 0; fx < width; fx++) {
      if (map[fy][fx] === 5) map[fy][fx] = 1;
    }
  }

  // ── Enforce 2-wide mountain pass: fill anything outside x:221-222 back to mountains ──
  for (let fy = 275; fy <= 298; fy++) {
    for (let fx = 218; fx <= 226; fx++) {
      if (fx < 221 || fx > 222) {
        const t = map[fy]?.[fx];
        if (t === 0 || t === 1) {
          map[fy][fx] = 4; // mountain
        }
      }
    }
  }

  // ── Surround Haunted Forest entries with regular trees for natural look ──
  // Must replace BOTH grass (0) AND path tiles (1) since paths run through here
  for (const [ex, ey] of [[238, 248], [242, 248]]) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = ex + dx, ty = ey + dy;
        if (tx === ex && ty === ey) continue; // skip entry tile itself
        const t = map[ty]?.[tx];
        if (t === 0 || t === 1) map[ty][tx] = 3; // grass/path → regular tree
      }
    }
  }

  // ── Wind tiles at mountain pass (ABSOLUTELY LAST — covers full pass height) ──
  for (let wx = 221; wx <= 222; wx++) {
    for (let wy = 275; wy <= 298; wy++) {
      const t = map[wy]?.[wx];
      if (t !== undefined && t !== 2 && t !== 4 && t !== 14) {
        map[wy][wx] = 13;
      }
    }
  }

  return map;
}

function pathBetween(x1: number, y1: number, x2: number, y2: number): [number, number][] {
  const points: [number, number][] = [];
  let x = x1, y = y1;

  while (x !== x2 || y !== y2) {
    points.push([x, y]);
    if (x !== x2) {
      x += x2 > x ? 1 : -1;
    } else {
      y += y2 > y ? 1 : -1;
    }
  }
  points.push([x2, y2]);

  // Add path width
  const wide: [number, number][] = [];
  for (const [px, py] of points) {
    wide.push([px, py]);
    wide.push([px + 1, py]);
    wide.push([px, py + 1]);
  }
  return wide;
}

/**
 * Generate a 40×40 portal land mini-overworld.
 * Layout: grass with paths, village entrance (tile 6), dungeon entrance (tile 7), portal exit (tile 9).
 * Uses overworld tile set (ow-*).
 */
export function generatePortalLandMap(width: number, height: number, seed: number): number[][] {
  const rand = seededRandom(seed);

  // Fill with grass (0) and scatter some terrain
  const map: number[][] = Array.from({ length: height }, () => new Array(width).fill(0));

  // Border: mountains (4)
  for (let x = 0; x < width; x++) {
    map[0][x] = 4;
    map[height - 1][x] = 4;
  }
  for (let y = 0; y < height; y++) {
    map[y][0] = 4;
    map[y][width - 1] = 4;
  }

  // Random forest patches (3)
  for (let i = 0; i < Math.floor(width * height * 0.12); i++) {
    const fx = 2 + Math.floor(rand() * (width - 4));
    const fy = 2 + Math.floor(rand() * (height - 4));
    if (map[fy][fx] === 0) map[fy][fx] = 3;
  }

  // Random mountain patches (4) in clusters
  for (let i = 0; i < 6; i++) {
    const cx = 5 + Math.floor(rand() * (width - 10));
    const cy = 5 + Math.floor(rand() * (height - 10));
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (rand() < 0.5 && cy + dy > 0 && cy + dy < height - 1 && cx + dx > 0 && cx + dx < width - 1) {
          map[cy + dy][cx + dx] = 4;
        }
      }
    }
  }

  // Village entrance (tile 6) — center-left area
  const villageX = 10, villageY = 20;
  map[villageY][villageX] = 6;

  // Dungeon entrance (tile 7) — upper-right area
  const dungeonX = 25, dungeonY = 10;
  map[dungeonY][dungeonX] = 7;

  // Portal exit (tile 9) — bottom center
  const portalX = Math.floor(width / 2), portalY = height - 2;
  map[portalY][portalX] = 9;

  // Carve paths between key locations using pathBetween
  const carvePortalPath = (x1: number, y1: number, x2: number, y2: number) => {
    for (const [px, py] of pathBetween(x1, y1, x2, y2)) {
      if (py > 0 && py < height - 1 && px > 0 && px < width - 1) {
        if (map[py][px] !== 6 && map[py][px] !== 7 && map[py][px] !== 9) {
          map[py][px] = 1; // path
        }
      }
    }
  };

  // Connect portal → village → dungeon
  carvePortalPath(portalX, portalY, villageX, villageY);
  carvePortalPath(villageX, villageY, dungeonX, dungeonY);

  return map;
}

export function generateTownMap(width: number, height: number, seed: number): number[][] {
  const rand = seededRandom(seed);
  const cx = Math.floor(width / 2);

  // Fill with grass
  const map: number[][] = Array.from({ length: height }, () => new Array(width).fill(3));

  // Border walls
  for (let x = 0; x < width; x++) {
    map[0][x] = 1;
    map[height - 1][x] = (x >= cx - 1 && x <= cx) ? 7 : 1;
  }
  for (let y = 0; y < height; y++) {
    map[y][0] = 1;
    map[y][width - 1] = 1;
  }

  // Main north-south road (2 tiles wide)
  for (let y = 2; y < height - 1; y++) {
    map[y][cx - 1] = 5;
    map[y][cx] = 5;
  }

  // East-west crossroad at y=5
  for (let x = 2; x < width - 2; x++) {
    map[5][x] = 5;
  }

  // Plaza around intersection
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const py = 5 + dy, px = cx + dx;
      if (py > 0 && py < height - 1 && px > 0 && px < width - 1) {
        map[py][px] = 0;
      }
    }
  }

  // Helper: place a 3×2 house (row 0 = roof, row 1 = wall with window/door/window)
  function placeHouse(hx: number, hy: number): void {
    for (let dx = 0; dx < 3; dx++) {
      const px = hx + dx, ry = hy;
      if (ry > 0 && ry < height - 1 && px > 0 && px < width - 1) {
        map[ry][px] = 2; // roof
      }
      const wy = hy + 1;
      if (wy > 0 && wy < height - 1 && px > 0 && px < width - 1) {
        map[wy][px] = dx === 1 ? 10 : 9; // center=door, sides=window
      }
    }
    // Floor in front
    for (let dx = 0; dx < 3; dx++) {
      const fy = hy + 2, fx = hx + dx;
      if (fy > 0 && fy < height - 1 && fx > 0 && fx < width - 1) {
        if (map[fy][fx] === 3) map[fy][fx] = 0;
      }
    }
  }

  // Helper: place a 3×2 shop (row 0 = awning, row 1 = display/door/display)
  function placeShop(sx: number, sy: number): void {
    for (let dx = 0; dx < 3; dx++) {
      const px = sx + dx;
      if (sy > 0 && sy < height - 1 && px > 0 && px < width - 1) {
        map[sy][px] = 8; // awning
      }
      const wy = sy + 1;
      if (wy > 0 && wy < height - 1 && px > 0 && px < width - 1) {
        map[wy][px] = dx === 1 ? 12 : 11; // center=door, sides=display
      }
    }
    // Floor in front
    for (let dx = 0; dx < 3; dx++) {
      const fy = sy + 2, fx = sx + dx;
      if (fy > 0 && fy < height - 1 && fx > 0 && fx < width - 1) {
        if (map[fy][fx] === 3) map[fy][fx] = 0;
      }
    }
  }

  // Helper: place a 3×2 clinic (row 0 = green roof with cross, row 1 = wall/counter/wall)
  function placeClinic(cx: number, cy: number): void {
    for (let dx = 0; dx < 3; dx++) {
      const px = cx + dx;
      if (cy > 0 && cy < height - 1 && px > 0 && px < width - 1) {
        map[cy][px] = 13; // clinic roof
      }
      const wy = cy + 1;
      if (wy > 0 && wy < height - 1 && px > 0 && px < width - 1) {
        map[wy][px] = dx === 1 ? 15 : 14; // center=counter, sides=window
      }
    }
    // Floor in front
    for (let dx = 0; dx < 3; dx++) {
      const fy = cy + 2, fx = cx + dx;
      if (fy > 0 && fy < height - 1 && fx > 0 && fx < width - 1) {
        if (map[fy][fx] === 3) map[fy][fx] = 0;
      }
    }
  }

  // Place houses
  const houses: { x: number; y: number }[] = [
    { x: 2, y: 2 },
    { x: width - 5, y: 2 },
    { x: 2, y: 7 },
    { x: width - 5, y: 7 },
  ];
  for (const h of houses) placeHouse(h.x, h.y);

  // Place clinic (5 blocks west of shop, bottom row)
  const clinicX = width - 14;
  const clinicY = 11;
  placeClinic(clinicX, clinicY);

  // Place shop (bottom-right)
  const shopX = width - 5;
  const shopY = 11;
  placeShop(shopX, shopY);

  // Side paths
  const allBuildings = [...houses, { x: clinicX + 1, y: clinicY }, { x: shopX + 1, y: shopY }];
  for (const b of allBuildings) {
    const frontY = b.y + 2;
    const startX = Math.min(b.x, cx - 1);
    const endX = Math.max(b.x + 2, cx);
    for (let x = startX; x <= endX; x++) {
      if (frontY > 0 && frontY < height - 1 && x > 0 && x < width - 1) {
        if (map[frontY][x] === 3) map[frontY][x] = 0;
      }
    }
  }

  // Save point
  map[10][cx] = 6;

  // Water feature
  if (rand() > 0.4) {
    const wx = cx + (rand() > 0.5 ? 2 : -3);
    if (wx > 1 && wx < width - 2 && map[4][wx] === 3) {
      map[4][wx] = 4;
    }
  }

  return map;
}

interface Room {
  x: number; y: number; w: number; h: number;
  cx: number; cy: number;
}

/**
 * Generate a corridor-based dungeon floor map.
 * Layout: a winding main corridor from entrance to exit, with branch corridors
 * splitting off to dead-ends containing treasure, keys, locked doors, and specials.
 *
 * Corridors are 2 tiles wide (max). No open rooms except mechanic-specific
 * puzzle rooms (ice 8×8, sand-trap 10×10, mirror 6×6) and boss rooms on the
 * final floor.
 */
export interface DungeonMapResult {
  map: number[][];
  keyChests: { x: number; y: number }[]; // Treasure chests that contain dungeon keys
  pillarPositions?: { x: number; y: number; colorIdx: number }[]; // Crystal resonance pillar positions with color
  pillarSequence?: number[]; // Correct activation order (indices into pillarPositions)
  pillarSequenceColors?: string[]; // Color names in activation order (for plaque hint)
  correctExitY?: number; // Forest-maze: Y position of the correct east-edge exit
  patrolWaypoints?: { x: number; y: number }[][]; // Darkness-pulse: array of patrol paths (each patrol = array of waypoints)
  mimicChests?: string[]; // "x,y" positions of mimic chests (Act 3+)
  hiddenRoomChests?: string[]; // "x,y" positions of chests inside hidden rooms (always real treasure)
  windCorridorDir?: { dx: number; dy: number }; // wind-tower: wind blow direction (exit → entrance)
  portalPairs?: { a: { x: number; y: number }; b: { x: number; y: number } }[]; // Shadow-portal: linked portal pairs
  goldenChestPos?: { x: number; y: number }; // Maze-hunter: position of the holy amulet chest on final floor
}

export function generateDungeonMap(
  width: number, height: number, seed: number,
  floor: number = 1, totalFloors: number = 1,
  gate: boolean = false,
  gateFinalFloor: boolean = false,
  castle: boolean = false,
  mechanic?: string,
  dungeonId?: string,
): DungeonMapResult {
  const floorSeed = seed + (floor - 1) * 997;
  const rand = seededRandom(floorSeed);

  const isFirstFloor = floor === 1;
  const isFinalFloor = floor === totalFloors;

  // ═══════════════════════════════════════════════════════════════════
  //   FOREST-MAZE: completely different layout — maze with east-edge exits
  // ═══════════════════════════════════════════════════════════════════
  if (mechanic === 'forest-maze') {
    // Floor sizing: smaller mazes, F1=13, scaling up to F5=25 (must be odd for maze grid)
    const sizes = [13, 15, 19, 21, 25];
    const mazeW = sizes[Math.min(floor - 1, sizes.length - 1)];
    const mazeH = mazeW; // square
    const map: number[][] = Array.from({ length: mazeH }, () => new Array(mazeW).fill(1));

    // Entrance position: F1 = south center, F2+ = west center
    const entX = isFirstFloor ? Math.floor(mazeW / 2) : 1;
    const entY = isFirstFloor ? mazeH - 2 : Math.floor(mazeH / 2);

    // ── Generate maze using recursive backtracker ──
    // Cell grid: each cell = 1 path tile, separated by 1 wall tile
    const cellW = Math.floor((mazeW - 1) / 2);
    const cellH = Math.floor((mazeH - 1) / 2);
    const cellToMap = (cx: number, cy: number): [number, number] => [1 + cx * 2, 1 + cy * 2];
    const visited = new Set<number>();
    const mazeStack: [number, number][] = [];

    // Start from the cell nearest the entrance
    const startCX = isFirstFloor ? Math.floor(cellW / 2) : 0;
    const startCY = isFirstFloor ? cellH - 1 : Math.floor(cellH / 2);
    visited.add(startCY * cellW + startCX);
    mazeStack.push([startCX, startCY]);
    const [smx, smy] = cellToMap(startCX, startCY);
    map[smy][smx] = 0;

    const mazeDirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];

    while (mazeStack.length > 0) {
      const [cx, cy] = mazeStack[mazeStack.length - 1];
      const neighbors: [number, number, number, number][] = [];
      for (const [dx, dy] of mazeDirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= cellW || ny < 0 || ny >= cellH) continue;
        if (visited.has(ny * cellW + nx)) continue;
        const [mx, my] = cellToMap(cx, cy);
        neighbors.push([nx, ny, mx + dx, my + dy]);
      }
      if (neighbors.length === 0) { mazeStack.pop(); continue; }
      const [nx, ny, wallMX, wallMY] = neighbors[Math.floor(rand() * neighbors.length)];
      visited.add(ny * cellW + nx);
      mazeStack.push([nx, ny]);
      if (wallMY >= 0 && wallMY < mazeH && wallMX >= 0 && wallMX < mazeW) map[wallMY][wallMX] = 0;
      const [nmx, nmy] = cellToMap(nx, ny);
      if (nmy >= 0 && nmy < mazeH && nmx >= 0 && nmx < mazeW) map[nmy][nmx] = 0;
    }

    // ── Connect entrance to the maze ──
    // Carve from entrance position inward until reaching a maze path
    if (isFirstFloor) {
      // South entrance: open south wall and carve north to maze
      map[mazeH - 1][entX] = 0;
      for (let cy = mazeH - 2; cy > 0; cy--) {
        map[cy][entX] = 0;
        // Check if adjacent to existing maze path (left or right)
        if ((entX > 1 && map[cy][entX - 1] === 0) || (entX < mazeW - 2 && map[cy][entX + 1] === 0)) break;
        // Also check if this tile IS a maze path
        if (cy <= smy) break;
      }
    } else {
      // West entrance: open west wall and carve east to maze
      map[entY][0] = 0;
      for (let cx = 1; cx < mazeW - 1; cx++) {
        map[entY][cx] = 0;
        if ((entY > 1 && map[entY - 1][cx] === 0) || (entY < mazeH - 2 && map[entY + 1][cx] === 0)) break;
      }
    }

    // ── East edge exits (not on final floor — boss guards south exit instead) ──
    let correctExitY = -1;
    if (!isFinalFloor) {
      const numExits = 3 + Math.min(floor - 1, 2); // 3, 4, 5, 5
      const exitYPositions: number[] = [];
      const exitSpacing = Math.max(3, Math.floor((mazeH - 4) / (numExits + 1)));
      for (let i = 0; i < numExits; i++) {
        const ey = 2 + exitSpacing * (i + 1);
        const clampedY = Math.max(2, Math.min(mazeH - 3, ey));
        const snappedY = clampedY % 2 === 0 ? clampedY + 1 : clampedY;
        const finalY = Math.min(snappedY, mazeH - 3);
        exitYPositions.push(finalY);
        map[finalY][mazeW - 1] = 0;
        for (let cx = mazeW - 2; cx > 0; cx--) {
          if (map[finalY][cx] === 0) break;
          map[finalY][cx] = 0;
        }
      }
      const correctIdx = Math.floor(rand() * exitYPositions.length);
      correctExitY = exitYPositions[correctIdx];
    }

    // ── Boss on final floor ──
    if (isFinalFloor) {
      const bossX = Math.floor(mazeW / 2);
      // Boss at south edge row (mazeH-1), touching the wall
      map[mazeH - 1][bossX] = 7;
      // Clear area above boss so player can reach it
      for (let dy = -3; dy <= -1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bx = bossX + dx, by = (mazeH - 1) + dy;
          if (bx > 0 && bx < mazeW - 1 && by > 0 && by < mazeH - 1 && map[by][bx] === 1) map[by][bx] = 0;
        }
      }
      // Carve path from boss area northward to connect to maze
      for (let cy = mazeH - 4; cy > 0; cy--) { if (map[cy][bossX] === 0) break; map[cy][bossX] = 0; }
      // After boss defeated: boss tile becomes floor (0), revealing 1-tile south exit behind it
      // The south exit is NOT opened yet — it stays as wall until boss is defeated.
      // When boss tile (7) is replaced with floor (0) after defeat, the player walks onto it
      // and presses south to go out of bounds → triggers overworld exit.
    }

    // (No torches — fog mechanic not used in forest-maze)

    // ── Chests at dead ends ──
    const chestCount = 1 + Math.floor(floor / 2);
    let chestsPlaced = 0;
    for (let attempt = 0; attempt < 300 && chestsPlaced < chestCount; attempt++) {
      const tx = 1 + Math.floor(rand() * (mazeW - 2));
      const ty = 1 + Math.floor(rand() * (mazeH - 2));
      if (map[ty][tx] !== 0) continue;
      let adj = 0;
      for (const [dx, dy] of mazeDirs) { if (map[ty + dy]?.[tx + dx] === 0 || map[ty + dy]?.[tx + dx] === 24) adj++; }
      if (adj === 1) { map[ty][tx] = 4; chestsPlaced++; }
    }

    // ── Plaque on F1 — directly beside entrance opening on the south wall ──
    if (isFirstFloor) {
      // Place on the wall tile immediately left or right of the south entrance opening
      // The entrance is at (entX, mazeH-1). The wall tiles beside it are at (entX±1, mazeH-1).
      for (const dx of [1, -1]) {
        const px = entX + dx, py = mazeH - 1;
        if (px > 0 && px < mazeW - 1 && map[py][px] === 1) {
          map[py][px] = 18;
          break;
        }
      }
    }

    return { map, keyChests: [], correctExitY };
  }

  // ═══════════════════════════════════════════════════════════════════
  //   MAZE-HUNTER: maze with a boss that hunts the player
  // ═══════════════════════════════════════════════════════════════════
  if (mechanic === 'maze-hunter') {
    // Floor sizes (odd numbers for maze grid): F1=19, F2=21, F3=23, F4=25, F5=27, F6=29
    const sizes = [19, 21, 23, 25, 27, 29];
    const mazeW = sizes[Math.min(floor - 1, sizes.length - 1)];
    const mazeH = mazeW; // square
    const map: number[][] = Array.from({ length: mazeH }, () => new Array(mazeW).fill(1));

    // Entrance at bottom-center (tower theme: enter from bottom, stairs-up tile 6)
    const entX = Math.floor(mazeW / 2);
    const entY = mazeH - 2;

    // ── Generate maze using recursive backtracker ──
    const cellW = Math.floor((mazeW - 1) / 2);
    const cellH = Math.floor((mazeH - 1) / 2);
    const cellToMap = (cx: number, cy: number): [number, number] => [1 + cx * 2, 1 + cy * 2];
    const visited = new Set<number>();
    const mazeStack: [number, number][] = [];

    // Start from cell nearest entrance (bottom-center)
    const startCX = Math.floor(cellW / 2);
    const startCY = cellH - 1;
    visited.add(startCY * cellW + startCX);
    mazeStack.push([startCX, startCY]);
    const [smx, smy] = cellToMap(startCX, startCY);
    map[smy][smx] = 0;

    const mazeDirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];

    while (mazeStack.length > 0) {
      const [cx, cy] = mazeStack[mazeStack.length - 1];
      const neighbors: [number, number, number, number][] = [];
      for (const [dx, dy] of mazeDirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= cellW || ny < 0 || ny >= cellH) continue;
        if (visited.has(ny * cellW + nx)) continue;
        const [mx, my] = cellToMap(cx, cy);
        neighbors.push([nx, ny, mx + dx, my + dy]);
      }
      if (neighbors.length === 0) { mazeStack.pop(); continue; }
      const [nx, ny, wallMX, wallMY] = neighbors[Math.floor(rand() * neighbors.length)];
      visited.add(ny * cellW + nx);
      mazeStack.push([nx, ny]);
      if (wallMY >= 0 && wallMY < mazeH && wallMX >= 0 && wallMX < mazeW) map[wallMY][wallMX] = 0;
      const [nmx, nmy] = cellToMap(nx, ny);
      if (nmy >= 0 && nmy < mazeH && nmx >= 0 && nmx < mazeW) map[nmy][nmx] = 0;
    }

    // ── Connect entrance to the maze ──
    // Bottom entrance: carve upward from entrance position
    map[mazeH - 1][entX] = 6; // stairs-up at bottom wall
    for (let cy = mazeH - 2; cy > 0; cy--) {
      if (map[cy][entX] === 0) break;
      map[cy][entX] = 0;
    }

    // ── BFS to find distances from entrance ──
    const bfsQueue: [number, number][] = [];
    const bfsDist: number[][] = Array.from({ length: mazeH }, () => new Array(mazeW).fill(-1));
    // Start BFS from the walkable tile just inside the entrance
    bfsDist[entY][entX] = 0;
    bfsQueue.push([entX, entY]);
    let bfsMaxDist = 0;
    while (bfsQueue.length > 0) {
      const [bx, by] = bfsQueue.shift()!;
      for (const [dx, dy] of mazeDirs) {
        const nx2 = bx + dx, ny2 = by + dy;
        if (nx2 < 0 || nx2 >= mazeW || ny2 < 0 || ny2 >= mazeH) continue;
        if (bfsDist[ny2][nx2] >= 0) continue;
        if (map[ny2][nx2] !== 0) continue;
        bfsDist[ny2][nx2] = bfsDist[by][bx] + 1;
        if (bfsDist[ny2][nx2] > bfsMaxDist) bfsMaxDist = bfsDist[ny2][nx2];
        bfsQueue.push([nx2, ny2]);
      }
    }

    let goldenChestPos: { x: number; y: number } | undefined;

    if (!isFinalFloor) {
      // ── F1-F5: Place stairs-down deep in the maze ──
      const minDist = Math.floor(bfsMaxDist * 0.7);
      const candidates: [number, number][] = [];
      for (let y = 1; y < mazeH - 1; y++) {
        for (let x = 1; x < mazeW - 1; x++) {
          if (map[y][x] === 0 && bfsDist[y][x] >= minDist) candidates.push([x, y]);
        }
      }
      if (candidates.length > 0) {
        const [sx, sy] = candidates[Math.floor(rand() * candidates.length)];
        map[sy][sx] = 9; // stairs-down
      } else {
        // Fallback: top-center area
        map[1][entX] = 9;
      }
    } else {
      // ── F6 (final floor): Place golden chest, boss tile, and sealed exit portal ──

      // Golden chest deep in the maze
      const minDistChest = Math.floor(bfsMaxDist * 0.6);
      const chestCandidates: [number, number][] = [];
      for (let y = 1; y < mazeH - 1; y++) {
        for (let x = 1; x < mazeW - 1; x++) {
          if (map[y][x] === 0 && bfsDist[y][x] >= minDistChest) chestCandidates.push([x, y]);
        }
      }
      if (chestCandidates.length > 0) {
        const [cx, cy] = chestCandidates[Math.floor(rand() * chestCandidates.length)];
        map[cy][cx] = 4; // golden chest (treasure tile)
        goldenChestPos = { x: cx, y: cy };
      }

      // Boss tile near the top of the maze
      const bossX = Math.floor(mazeW / 2);
      let bossY = 2;
      // Find a suitable position near top-center
      for (let searchY = 1; searchY < Math.floor(mazeH / 3); searchY++) {
        if (map[searchY][bossX] === 0) { bossY = searchY; break; }
        // Check neighbors
        for (const ddx of [-1, 1]) {
          if (bossX + ddx > 0 && bossX + ddx < mazeW - 1 && map[searchY][bossX + ddx] === 0) {
            bossY = searchY; break;
          }
        }
        if (map[bossY][bossX] === 0 || bossY !== 2) break;
      }
      map[bossY][bossX] = 7; // boss tile
      // Clear area around boss
      for (let dy2 = -1; dy2 <= 1; dy2++) {
        for (let dx2 = -1; dx2 <= 1; dx2++) {
          const bx2 = bossX + dx2, by2 = bossY + dy2;
          if (bx2 > 0 && bx2 < mazeW - 1 && by2 > 0 && by2 < mazeH - 1 && map[by2][bx2] === 1) {
            map[by2][bx2] = 0;
          }
        }
      }
      // Carve path from boss area toward maze
      for (let cy2 = bossY + 2; cy2 < mazeH - 1; cy2++) {
        if (map[cy2][bossX] === 0) break;
        map[cy2][bossX] = 0;
      }

      // Exit portal behind boss (above boss, sealed with wall)
      const portalY = Math.max(1, bossY - 2);
      map[portalY][bossX] = 10; // exit portal
      // Seal wall between boss and portal
      const sealY = bossY - 1;
      if (sealY > 0 && sealY < mazeH - 1) {
        map[sealY][bossX] = 1; // wall seal
      }
    }

    // ── Plaque on F1 near entrance ──
    if (isFirstFloor) {
      for (const dx of [1, -1]) {
        const px = entX + dx, py = mazeH - 1;
        if (px > 0 && px < mazeW - 1 && map[py][px] === 1) {
          map[py][px] = 18; // entrance plaque
          break;
        }
      }
    }

    // ── Regular treasure chests at dead ends (2-3 per floor) ──
    const chestCount = 2 + (rand() > 0.5 ? 1 : 0);
    let chestsPlaced = 0;
    for (let attempt = 0; attempt < 300 && chestsPlaced < chestCount; attempt++) {
      const tx = 1 + Math.floor(rand() * (mazeW - 2));
      const ty = 1 + Math.floor(rand() * (mazeH - 2));
      if (map[ty][tx] !== 0) continue;
      // Check it's a dead end (only 1 adjacent floor tile)
      let adj = 0;
      for (const [dx, dy] of mazeDirs) {
        const nt = map[ty + dy]?.[tx + dx];
        if (nt === 0 || nt === 24 || nt === 4 || nt === 6 || nt === 9) adj++;
      }
      if (adj === 1) { map[ty][tx] = 4; chestsPlaced++; }
    }

    // ── Torches every ~8 tiles along maze paths ──
    let torchCounter = 0;
    for (let y = 1; y < mazeH - 1; y++) {
      for (let x = 1; x < mazeW - 1; x++) {
        if (map[y][x] !== 0) continue;
        torchCounter++;
        if (torchCounter % 8 === 0) {
          // Place torch on adjacent wall if available
          for (const [dx, dy] of mazeDirs) {
            const wx = x + dx, wy = y + dy;
            if (wx > 0 && wx < mazeW - 1 && wy > 0 && wy < mazeH - 1 && map[wy][wx] === 1) {
              map[wy][wx] = 24; // torch
              break;
            }
          }
        }
      }
    }

    return { map, keyChests: [], goldenChestPos };
  }

  const map: number[][] = Array.from({ length: height }, () => new Array(width).fill(1));
  const keyChests: { x: number; y: number }[] = []; // Track which treasure chests contain keys
  const hiddenRoomChests: string[] = []; // Track chests inside hidden rooms (excluded from mimics)

  // ── Constants ──
  const CORRIDOR_WIDTH = 2;
  const MIN_BRANCH_LENGTH = 16;
  const MAX_BRANCH_LENGTH = 40;
  const MAIN_CORRIDOR_WINDING = 0.3;
  const TARGET_BRANCH_COUNT = 7; // 6-8 branches per floor (longer, not more)

  // ── Helper: carve a rectangular area ──
  const carveRect = (x1: number, y1: number, w: number, h: number, tile: number = 0) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const px = x1 + dx, py = y1 + dy;
        if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
          map[py][px] = tile;
        }
      }
    }
  };

  // ── Helper: carve a single tile ──
  const carve1 = (px: number, py: number) => {
    if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
      if (map[py][px] === 1) map[py][px] = 0;
    }
  };

  // ── Helper: carve 2-wide corridor tile ──
  const carve2Wide = (px: number, py: number, horizontal: boolean) => {
    if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
      if (map[py][px] === 1) map[py][px] = 0;
    }
    if (horizontal) {
      const py2 = py + 1;
      if (px > 0 && px < width - 1 && py2 > 0 && py2 < height - 1) {
        if (map[py2][px] === 1) map[py2][px] = 0;
      }
    } else {
      const px2 = px + 1;
      if (px2 > 0 && px2 < width - 1 && py > 0 && py < height - 1) {
        if (map[py][px2] === 1) map[py][px2] = 0;
      }
    }
  };

  // ── Helper: carve corridor between two points using winding random walk ──
  // Returns center-line path points and the dominant direction at each point
  const carveWindingPath = (
    startX: number, startY: number,
    endX: number, endY: number,
    windChance: number = MAIN_CORRIDOR_WINDING
  ): { path: [number, number][]; dirs: ('h' | 'v')[] } => {
    const path: [number, number][] = [];
    const dirs: ('h' | 'v')[] = [];
    let cx = startX, cy = startY;
    let maxSteps = (Math.abs(endX - startX) + Math.abs(endY - startY)) * 3 + 50;
    let lastDir: 'h' | 'v' = Math.abs(endX - startX) >= Math.abs(endY - startY) ? 'h' : 'v';

    while ((cx !== endX || cy !== endY) && maxSteps-- > 0) {
      // Carve 2-wide corridor at current position
      carve2Wide(cx, cy, lastDir === 'h');
      path.push([cx, cy]);
      dirs.push(lastDir);

      // Decide direction: mostly toward goal, sometimes wander
      const dx = endX - cx;
      const dy = endY - cy;

      if (rand() < windChance && Math.abs(dx) + Math.abs(dy) > 6) {
        // Random perpendicular wander
        if (Math.abs(dx) > Math.abs(dy)) {
          cy += rand() > 0.5 ? 1 : -1;
          lastDir = 'v';
        } else {
          cx += rand() > 0.5 ? 1 : -1;
          lastDir = 'h';
        }
      } else {
        // Move toward goal — prefer the axis with greater distance
        if (Math.abs(dx) > Math.abs(dy) || (Math.abs(dx) === Math.abs(dy) && rand() > 0.5)) {
          cx += dx > 0 ? 1 : -1;
          lastDir = 'h';
        } else {
          cy += dy > 0 ? 1 : -1;
          lastDir = 'v';
        }
      }
      // Clamp to bounds (leave room for 2-wide corridors)
      cx = Math.max(2, Math.min(width - 3, cx));
      cy = Math.max(2, Math.min(height - 3, cy));
    }
    // Final position
    carve2Wide(cx, cy, lastDir === 'h');
    path.push([cx, cy]);
    dirs.push(lastDir);
    return { path, dirs };
  };

  // ── Determine entrance and exit positions ──
  let entranceX: number;
  let entranceY: number;
  let exitX: number;
  let exitY: number;

  // Tower dungeons (e.g. stormNest) enter from south (bottom), boss at top
  const isTower = dungeonId === 'stormNest';

  if (gate) {
    entranceX = Math.floor(width / 2);
    entranceY = height - 2;
    exitX = entranceX;
    exitY = 2;
  } else if (castle || isTower) {
    entranceX = Math.floor(width / 2);
    entranceY = height - 2;
    exitX = entranceX;
    exitY = 3;
  } else {
    // Entrance always at top-center (fixed).
    entranceX = Math.floor(width / 2);
    entranceY = 2;

    // Exit position RANDOMIZED across 4 sides (top/bottom/left/right) so
    // players must explore to find stairs to the next floor.
    // Use a deterministic seed based on mapId-like floorSeed so the same
    // floor always generates the same exit position.
    const exitRand = seededRandom(floorSeed + 7777);
    // Exit only on bottom/left/right (never top — entrance is always at top)
    const exitSide = 1 + Math.floor(exitRand() * 3); // 1=bottom, 2=left, 3=right
    switch (exitSide) {
      case 1: // bottom
        exitX = Math.floor(width * 0.3) + Math.floor(exitRand() * Math.floor(width * 0.4));
        exitY = height - 3;
        break;
      case 2: // left
        exitX = 2;
        exitY = Math.floor(height * 0.3) + Math.floor(exitRand() * Math.floor(height * 0.4));
        break;
      case 3: // right
        exitX = width - 3;
        exitY = Math.floor(height * 0.3) + Math.floor(exitRand() * Math.floor(height * 0.4));
        break;
      default: // fallback to bottom
        exitX = Math.floor(width / 2);
        exitY = height - 3;
        break;
    }
    // Ensure exit doesn't overlap entrance (same tile)
    if (exitX === entranceX && exitY === entranceY) {
      exitX = Math.floor(width / 2);
      exitY = height - 3;
    }
  }

  // ── Carve entrance and exit areas (3×3 for 2-wide corridors) ──
  carveRect(entranceX - 1, entranceY - 1, 3, 3);
  carveRect(exitX - 1, exitY - 1, 3, 3);

  // ── Carve main winding corridor from entrance to exit ──
  const { path: mainPath, dirs: mainDirs } = carveWindingPath(entranceX, entranceY, exitX, exitY, MAIN_CORRIDOR_WINDING);

  // ── Place entrance/exit tiles AND stairs-up on every non-first floor ──
  if (gate) {
    // Gate dungeon: entrance at bottom, exit at top
    map[height - 1][entranceX] = 6; // stairs-up (entrance from previous area)
    carveRect(entranceX - 1, 1, 3, 3);
    if (isFinalFloor) {
      map[1][entranceX] = 7; // boss
    } else {
      map[1][entranceX] = 9; // stairs down (to next floor) — row 1 not row 0 (border)
    }
    // On non-first floors, ensure stairs-up tile exists for going back
    if (!isFirstFloor) {
      // The entrance tile (6) at bottom already serves as stairs-up
    }
  } else if (castle || isTower) {
    // Castle / Tower: entrance at bottom, exit at top
    if (isTower && isFirstFloor) {
      // Tower floor 1: open south entrance — walk through gap, bump south edge to exit
      // NO tile 6 (stairs) — exit is handled by walking off the south edge (like towns)
      // Carve 3-wide opening at south rows
      for (let dx = -1; dx <= 1; dx++) {
        const wx = entranceX + dx;
        if (wx > 0 && wx < width - 1) {
          map[height - 1][wx] = 0; // bottom edge = walkable floor
          map[height - 2][wx] = 0;
          map[height - 3][wx] = 0;
        }
      }
    } else {
      map[height - 1][entranceX] = 6; // stairs-up for returning / entering from below
    }
    carveRect(entranceX - 1, height - 4, 3, 3);
    if (isFinalFloor) {
      // Grand throne room at top (boss room — allowed open space)
      const throneY = 2;
      carveRect(entranceX - 6, throneY, 13, 9);
      // Decorative pillars (castles only — towers skip them)
      if (castle) {
        for (const pdx of [-4, 4]) {
          for (const pdy of [0, 2, 4]) {
            const px = entranceX + pdx;
            const py = throneY + pdy;
            if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
              map[py][px] = 1;
            }
          }
        }
      }
      map[throneY + 1][entranceX] = 7; // boss
    } else {
      // Carve 3×3 area first, THEN place tile 9 (carveRect overwrites everything to floor)
      carveRect(entranceX - 1, 1, 3, 3);
      map[1][entranceX] = 9; // stairs to next floor up — row 1
      // Ensure corridor connects exit area to tile 9 (carve from row 2 to exitY)
      for (let cy = 2; cy <= exitY; cy++) {
        if (map[cy][entranceX] === 1) map[cy][entranceX] = 0;
        if (entranceX > 0 && map[cy][entranceX - 1] === 1) map[cy][entranceX - 1] = 0;
      }
    }
  } else {
    // Standard dungeon: entrance (tile 6) and exit on randomized sides
    // Place stairs-up at entrance edge
    const entEdgeX = Math.max(0, Math.min(width - 1, entranceX));
    const entEdgeY = Math.max(0, Math.min(height - 1, entranceY));
    // Determine the actual edge tile for stairs-up
    let stairsUpX = entEdgeX, stairsUpY = entEdgeY;
    if (entranceY <= 2) stairsUpY = 0;
    else if (entranceY >= height - 3) stairsUpY = height - 1;
    else if (entranceX <= 2) stairsUpX = 0;
    else if (entranceX >= width - 3) stairsUpX = width - 1;
    map[stairsUpY][stairsUpX] = 6; // stairs-up / dungeon entrance
    // Carve area around entrance (offset inward from edge)
    const entCarveX = Math.max(1, Math.min(width - 4, entranceX - 1));
    const entCarveY = Math.max(1, Math.min(height - 4, entranceY - 1));
    carveRect(entCarveX, entCarveY, 3, 3);
    // Ensure clear path from stairs tile (6) to carved entrance area
    if (stairsUpY !== entranceY) {
      const stepY = stairsUpY < entranceY ? 1 : -1;
      for (let py = stairsUpY + stepY; py !== entranceY; py += stepY) {
        if (py > 0 && py < height - 1 && stairsUpX > 0 && stairsUpX < width - 1) {
          if (map[py][stairsUpX] === 1) map[py][stairsUpX] = 0;
        }
      }
    }
    if (stairsUpX !== entranceX) {
      const stepX = stairsUpX < entranceX ? 1 : -1;
      for (let px = stairsUpX + stepX; px !== entranceX; px += stepX) {
        if (px > 0 && px < width - 1 && entranceY > 0 && entranceY < height - 1) {
          if (map[entranceY][px] === 1) map[entranceY][px] = 0;
        }
      }
    }

    // ── Place exit tile in a 3×3 room at exitX/exitY ──
    // Carve 3×3 room around exit (boss or stairs)
    for (let ry = exitY - 1; ry <= exitY + 1; ry++) {
      for (let rx = exitX - 1; rx <= exitX + 1; rx++) {
        if (rx > 0 && rx < width - 1 && ry > 0 && ry < height - 1) {
          map[ry][rx] = 0;
        }
      }
    }
    if (isFinalFloor || gateFinalFloor) {
      map[exitY][exitX] = 7; // boss at center
    } else {
      map[exitY][exitX] = 9; // stairs down at center
    }
  }

  // ── Generate branch corridors ──
  const branchCount = Math.max(6, Math.min(8, Math.floor(TARGET_BRANCH_COUNT + (rand() > 0.5 ? 1 : -1))));
  const branchSpacing = Math.max(1, Math.floor(mainPath.length / (branchCount + 1)));

  type BranchType = 'treasure' | 'empty' | 'locked' | 'key' | 'save' | 'hidden';
  interface BranchInfo {
    endX: number; endY: number;
    startX: number; startY: number; // where branch leaves main corridor
    type: BranchType;
    originIdx: number;
    branchDir: 'h' | 'v'; // dominant direction of the branch corridor
  }
  const branches: BranchInfo[] = [];

  // ── Assign branch types (redesigned key/door system) ──
  // Locked doors are now placed ONLY on the main corridor blocking stairs/boss.
  // Keys are placed inside treasure chests in side branches.
  // 1. 1 key branch (treasure chest containing a dungeon key) — only if floor has locked door
  // 2. Up to 3 treasure chests total per floor (key chest counts as one)
  // 3. Save crystal on midpoint floor (Math.ceil(totalFloors/2))
  // 4. Remaining: hidden or empty
  const branchTypes: BranchType[] = new Array(branchCount).fill('empty');

  // Decide if this floor gets a locked door on the main corridor
  // Non-first, non-final floors with enough branches get a locked door ~85% of the time
  // Final floor always gets one to guard the boss
  // Crystal Cave (colored-keys) always needs a locked door on every floor (converted to crystal wall later)
  const noLockedDoorMechanics = new Set(['ice', 'forest-maze', 'darkness-pulse', 'wind-tower', 'shadow-portal', 'maze-hunter']);
  const wantsLockedDoor = !noLockedDoorMechanics.has(mechanic ?? '') && ((mechanic === 'colored-keys' && branchCount >= 2) || (isFinalFloor && branchCount >= 3) || (branchCount >= 4 && !isFirstFloor && rand() < 0.85));

  // Key branch assignment is deferred until after branches are carved,
  // so we can pick the branch FARTHEST from the exit (where the door will be).
  // For now, just mark that we need a key.
  let needsKeyBranch = wantsLockedDoor && branchCount >= 2;

  // Pre-assign treasure branches (max 3 total including eventual key chest).
  // NOTE: branches haven't been carved yet, so we can't check endpoint positions.
  // Instead, assign based on branch index spacing to ensure scatter.
  // Actual distance enforcement happens after branches are carved (deferred pass below).
  const keyCount = needsKeyBranch ? 1 : 0;
  const maxExtraChests = Math.max(2, 3 - keyCount); // Always at least 2 non-key treasures
  let extraChests = 0;
  // Collect empty branch indices and shuffle for randomized assignment
  const emptyIndices: number[] = [];
  for (let i = 0; i < branchCount; i++) {
    if (branchTypes[i] === 'empty') emptyIndices.push(i);
  }
  for (let i = emptyIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [emptyIndices[i], emptyIndices[j]] = [emptyIndices[j], emptyIndices[i]];
  }
  // Assign treasure branches from the shuffled list
  // First pass: assign with spacing. Second pass: fill remaining if needed.
  for (const idx of emptyIndices) {
    if (extraChests >= maxExtraChests) break;
    if (branchTypes[idx] !== 'empty') continue;
    branchTypes[idx] = 'treasure';
    extraChests++;
  }

  // Save crystal — deferred placement near exit stairs (see after branches are carved)

  // Hidden rooms only appear in Act 3+ dungeons (1 per dungeon max)
  const ACT3_PLUS_DUNGEONS = new Set([
    'ironMine', 'hauntedForest', 'shadowCave', 'oasisDepths', 'scorchedRuins',
    'emberMines', 'obsidianCavern', 'volcanicForge', 'demonBarracks', 'voidRift',
    'magmaTunnels', 'demonCastle',
    // Portal dungeons
    'portalStormreach', 'portalFrostfall', 'portalSunkenTemple', 'portalTwilight',
  ]);
  const isAct3Plus = dungeonId ? ACT3_PLUS_DUNGEONS.has(dungeonId) : false;
  let hiddenCount = 0;
  if (isAct3Plus && !noLockedDoorMechanics.has(mechanic ?? '')) {
    for (let i = 0; i < branchCount; i++) {
      if (branchTypes[i] !== 'empty') continue;
      if (hiddenCount < 1 && rand() < 0.4) {
        branchTypes[i] = 'hidden';
        hiddenCount++;
      }
    }
  }

  // ── Carve each branch ──
  for (let bi = 0; bi < branchCount; bi++) {
    const pathIdx = Math.min(mainPath.length - 1, (bi + 1) * branchSpacing);
    const [ox, oy] = mainPath[pathIdx];
    const bType = branchTypes[bi] || 'empty';

    // Try all 4 directions for the branch
    const dirs = shuffleArray([[0, -1], [0, 1], [-1, 0], [1, 0]] as [number, number][], rand);
    let carved = false;

    for (const [ddx, ddy] of dirs) {
      const branchLen = MIN_BRANCH_LENGTH + Math.floor(rand() * (MAX_BRANCH_LENGTH - MIN_BRANCH_LENGTH));

      // Check if we can carve without hitting map edges or merging
      let canCarve = true;
      for (let step = 3; step < branchLen && canCarve; step++) {
        const tx = ox + ddx * step;
        const ty = oy + ddy * step;
        // Check bounds (leave room for 2-wide corridors)
        if (tx <= 1 || tx >= width - 3 || ty <= 1 || ty >= height - 3) { canCarve = false; break; }
        // Strong anti-merge: after first 3 steps, check 2 tiles out in each direction
        // (since corridors are 2 wide, check farther to prevent merges)
        if (step > 3) {
          for (const [nx, ny] of [[0, -1], [0, 1], [-1, 0], [1, 0], [0, -2], [0, 2], [-2, 0], [2, 0]] as [number, number][]) {
            // Skip the direction we came from (opposite of travel direction)
            if (nx === -ddx && ny === -ddy) continue;
            if (nx === -ddx * 2 && ny === -ddy * 2) continue;
            const checkX = tx + nx, checkY = ty + ny;
            if (checkX > 0 && checkX < width && checkY > 0 && checkY < height) {
              if (map[checkY][checkX] === 0) { canCarve = false; break; }
            }
          }
        }
      }

      if (!canCarve) continue;

      // Carve the branch with an L-shape for visual interest
      const windPoint = Math.floor(branchLen * (0.4 + rand() * 0.3));
      const perpX = ddy !== 0 ? 1 : 0;
      const perpY = ddx !== 0 ? 1 : 0;
      const windDir = rand() > 0.5 ? 1 : -1;

      let endX = ox, endY = oy;
      let branchDirDom: 'h' | 'v' = ddx !== 0 ? 'h' : 'v';

      for (let step = 0; step < branchLen; step++) {
        let tx: number, ty: number;
        if (step < windPoint) {
          tx = ox + ddx * step;
          ty = oy + ddy * step;
        } else {
          const shifted = step - windPoint;
          tx = ox + ddx * windPoint + perpX * windDir * shifted;
          ty = oy + ddy * windPoint + perpY * windDir * shifted;
          // After the wind point, direction changes
          if (perpX !== 0) branchDirDom = 'h';
          else branchDirDom = 'v';
        }

        // Anti-merge check during carving: check 2 tiles out (2-wide corridors)
        if (step > 3 && tx > 0 && tx < width - 1 && ty > 0 && ty < height - 1) {
          let mergeDetected = false;
          for (const [nx, ny] of [[0, -1], [0, 1], [-1, 0], [1, 0], [0, -2], [0, 2], [-2, 0], [2, 0]] as [number, number][]) {
            if (nx === -ddx && ny === -ddy) continue; // skip direction we came from
            if (nx === -ddx * 2 && ny === -ddy * 2) continue;
            const cx2 = tx + nx, cy2 = ty + ny;
            if (cx2 > 0 && cx2 < width && cy2 > 0 && cy2 < height && map[cy2][cx2] === 0) {
              mergeDetected = true; break;
            }
          }
          if (mergeDetected) break; // stop branch here — dead end
        }

        // Carve 2-wide corridor
        const isHoriz = ddx !== 0 || (step >= windPoint && perpX !== 0);
        carve2Wide(tx, ty, isHoriz);

        endX = Math.max(2, Math.min(width - 2, tx));
        endY = Math.max(2, Math.min(height - 2, ty));
      }

      // Dead-end: just ensure the single endpoint tile is floor (1×1 alcove)
      if (endX > 0 && endX < width - 1 && endY > 0 && endY < height - 1) {
        if (map[endY][endX] === 1) map[endY][endX] = 0;
      }

      branches.push({ endX, endY, startX: ox, startY: oy, type: bType, originIdx: pathIdx, branchDir: branchDirDom });
      carved = true;
      break;
    }

    if (!carved) {
      // Fallback: simple horizontal branch (2-tile wide)
      const dx2 = rand() > 0.5 ? 1 : -1;
      let ex = ox;
      for (let step = 0; step < 16; step++) {
        const tx = ox + dx2 * step;
        if (tx > 1 && tx < width - 3) {
          carve2Wide(tx, oy, true);
          ex = tx;
        }
      }
      // Dead-end
      if (ex > 0 && ex < width - 1 && oy > 0 && oy < height - 1 && map[oy][ex] === 1) map[oy][ex] = 0;
      branches.push({ endX: ex, endY: oy, startX: ox, startY: oy, type: bType, originIdx: pathIdx, branchDir: 'h' });
    }
  }


  // ── Place locked door at NARROWEST CORRIDOR POINT ──
  // 1. BFS shortest path from entrance to exit
  // 2. Walk backward from exit along the path
  // 3. At each tile, measure perpendicular corridor width
  // 4. Find the narrowest point (1-2 tiles wide) and place doors to fill it
  // 5. Verify with BFS that exit is truly blocked
  let mainCorridorLocked = false;
  let doorCenterX = exitX, doorCenterY = exitY; // Track locked door position for key placement
  if (wantsLockedDoor && needsKeyBranch) {
    // BFS to find shortest path from entrance to exit
    const prev = new Map<number, number>();
    const bfsQ: number[] = [entranceY * width + entranceX];
    let bqi3 = 0;
    prev.set(entranceY * width + entranceX, -1);
    const exitKey = exitY * width + exitX;
    while (bqi3 < bfsQ.length) {
      const cur = bfsQ[bqi3++];
      if (cur === exitKey) break;
      const cx3 = cur % width, cy3 = Math.floor(cur / width);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx3 = cx3 + dx, ny3 = cy3 + dy;
        if (nx3 < 0 || nx3 >= width || ny3 < 0 || ny3 >= height) continue;
        const nk = ny3 * width + nx3;
        if (prev.has(nk)) continue;
        const t = map[ny3][nx3];
        if (t === 1 || t === 5) continue;
        prev.set(nk, cur);
        bfsQ.push(nk);
      }
    }

    // Reconstruct path from exit to entrance
    const shortPath: [number, number][] = [];
    let curKey = exitKey;
    while (curKey !== -1 && prev.has(curKey)) {
      shortPath.push([curKey % width, Math.floor(curKey / width)]);
      curKey = prev.get(curKey)!;
    }
    shortPath.reverse(); // now entrance → exit

    // Walk from 70% → 40% of path, find narrowest perpendicular cross-section
    // Door at 40-75% along path (where narrow points reliably exist)
    const pathStart = Math.floor(shortPath.length * 0.40);
    const pathEnd = Math.min(shortPath.length - 2, Math.floor(shortPath.length * 0.75));

    type DoorCandidate = { tiles: [number, number][]; pathIdx: number; width: number };
    const candidates: DoorCandidate[] = [];

    for (let pi = pathEnd; pi >= pathStart; pi--) {
      const [px, py] = shortPath[pi];
      if (px <= 1 || px >= width - 2 || py <= 1 || py >= height - 2) continue;
      if (map[py][px] !== 0) continue;

      // Determine corridor direction from path
      const [prevX, prevY] = pi > 0 ? shortPath[pi - 1] : shortPath[pi];
      const [nextX, nextY] = pi < shortPath.length - 1 ? shortPath[pi + 1] : shortPath[pi];
      const isHorizontal = Math.abs(nextX - prevX) > Math.abs(nextY - prevY);

      // Measure perpendicular width
      const doorTiles: [number, number][] = [[px, py]];
      if (isHorizontal) {
        // Corridor goes left-right, measure up-down width
        for (let dy = 1; py + dy < height && map[py + dy][px] === 0; dy++) doorTiles.push([px, py + dy]);
        for (let dy = 1; py - dy >= 0 && map[py - dy][px] === 0; dy++) doorTiles.push([px, py - dy]);
      } else {
        // Corridor goes up-down, measure left-right width
        for (let dx = 1; px + dx < width && map[py][px + dx] === 0; dx++) doorTiles.push([px + dx, py]);
        for (let dx = 1; px - dx >= 0 && map[py][px - dx] === 0; dx++) doorTiles.push([px - dx, py]);
      }

      // Only consider narrow points (1-3 tiles wide)
      if (doorTiles.length >= 1 && doorTiles.length <= 3) {
        candidates.push({ tiles: doorTiles, pathIdx: pi, width: doorTiles.length });
      }
    }

    // Sort by width (prefer narrowest), then closer to exit (prefer later on path)
    candidates.sort((a, b) => a.width - b.width || b.pathIdx - a.pathIdx);

    // Try each candidate — place doors, verify with BFS
    for (const cand of candidates) {
      if (mainCorridorLocked) break;

      // Save map state for all door tiles
      const saved: { x: number; y: number; v: number }[] = [];
      for (const [tx, ty] of cand.tiles) {
        saved.push({ x: tx, y: ty, v: map[ty][tx] });
        map[ty][tx] = 15; // Place door
      }

      // BFS from entrance — exit should NOT be reachable
      const valReach = new Set<number>();
      const valQ: number[] = [entranceY * width + entranceX];
      let vq = 0;
      valReach.add(entranceY * width + entranceX);
      while (vq < valQ.length) {
        const vc = valQ[vq++];
        const vcx = vc % width, vcy = Math.floor(vc / width);
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const vnx = vcx + dx, vny = vcy + dy;
          if (vnx < 0 || vnx >= width || vny < 0 || vny >= height) continue;
          const vk = vny * width + vnx;
          if (valReach.has(vk)) continue;
          const vt = map[vny][vnx];
          if (vt === 1 || vt === 5 || vt === 15) continue; // Doors block
          valReach.add(vk);
          valQ.push(vk);
        }
      }

      if (!valReach.has(exitKey)) {
        // SUCCESS — doors block the path
        mainCorridorLocked = true;
        // Track door center for key placement scoring
        const doorTiles = cand.tiles;
        doorCenterX = Math.round(doorTiles.reduce((s, t) => s + t[0], 0) / doorTiles.length);
        doorCenterY = Math.round(doorTiles.reduce((s, t) => s + t[1], 0) / doorTiles.length);

        // ── RELOCATE STAIRS adjacent to door ──
        // Entrance stairs on a WALL tile beside the corridor (doesn't block path)
        // ~10 steps before door (just off-screen so player walks a bit first)
        // Exit stairs 3 steps after door

        // Clear original stairs (convert to WALL so no orphan floor tiles)
        // Save original positions to convert to walls after new placement
        const origStairs: [number, number, number][] = [];
        for (let sy2 = 0; sy2 < height; sy2++) {
          for (let sx2 = 0; sx2 < width; sx2++) {
            if (map[sy2][sx2] === 6) { origStairs.push([sx2, sy2, 6]); map[sy2][sx2] = 1; }
            if (map[sy2][sx2] === 9) { origStairs.push([sx2, sy2, 9]); map[sy2][sx2] = 1; }
          }
        }

        // ── RELOCATE ENTRANCE STAIRS ──
        // ~18 steps before door (off-screen), surrounded by 3×3 floor
        const stairsUpIdx = Math.max(0, cand.pathIdx - 18);
        const [su6x, su6y] = shortPath[stairsUpIdx];

        // Find a wall tile adjacent to corridor, then carve 3×3 around it
        let placed6 = false;
        for (const [wdx, wdy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const wx = su6x + wdx, wy = su6y + wdy;
          if (wx <= 2 || wx >= width - 3 || wy <= 2 || wy >= height - 3) continue;
          if (map[wy][wx] !== 1) continue;
          // Carve 3×3 area around this wall tile so stairs have 8 walkable neighbors
          for (let dy3 = -1; dy3 <= 1; dy3++) {
            for (let dx3 = -1; dx3 <= 1; dx3++) {
              const cx = wx + dx3, cy = wy + dy3;
              if (map[cy][cx] === 1) map[cy][cx] = 0;
            }
          }
          map[wy][wx] = 6;
          entranceX = wx;
          entranceY = wy;
          placed6 = true;
          break;
        }
        // Fallback: carve 3×3 at corridor position
        if (!placed6) {
          for (let dy3 = -1; dy3 <= 1; dy3++) {
            for (let dx3 = -1; dx3 <= 1; dx3++) {
              const cx = su6x + dx3, cy = su6y + dy3;
              if (cx >= 0 && cx < width && cy >= 0 && cy < height && map[cy][cx] === 1) {
                map[cy][cx] = 0;
              }
            }
          }
          map[su6y][su6x] = 6;
          entranceX = su6x;
          entranceY = su6y;
        }

        // ── EXIT: restore at original end-of-path position ──
        if (isFinalFloor || gateFinalFloor) {
          // Final floor: boss tile (7), NOT stairs
          map[exitY][exitX] = 7;
          // Carve 3×3 around boss so room isn't walled off
          for (let dy3 = -1; dy3 <= 1; dy3++) {
            for (let dx3 = -1; dx3 <= 1; dx3++) {
              const cx = exitX + dx3, cy = exitY + dy3;
              if (cx > 0 && cx < width - 1 && cy > 0 && cy < height - 1 && map[cy][cx] === 1) {
                map[cy][cx] = 0;
              }
            }
          }
        } else {
          // Non-final: stairs down (9)
          map[exitY][exitX] = 9;
          // Carve 3×3 around stairs
          for (let dy3 = -1; dy3 <= 1; dy3++) {
            for (let dx3 = -1; dx3 <= 1; dx3++) {
              const cx = exitX + dx3, cy = exitY + dy3;
              if (cx > 0 && cx < width - 1 && cy > 0 && cy < height - 1 && map[cy][cx] === 1) {
                map[cy][cx] = 0;
              }
            }
          }
        }
      } else {
        // FAILED — revert
        for (const s of saved) map[s.y][s.x] = s.v;
      }
    }
  }

  // ── Deferred key branch: pick the branch FARTHEST from the locked door ──
  // The key must be far from the door so the player has to explore before they can unlock it.
  // Score by distance from door (primary) + distance from relocated entrance stairs (secondary).
  if (needsKeyBranch && branches.length >= 2) {
    let bestScore = -1;
    let bestIdx = -1;
    for (let i = 0; i < branches.length; i++) {
      if (branches[i].type !== 'empty' && branches[i].type !== 'treasure') continue;
      const distFromDoor = Math.abs(branches[i].endX - doorCenterX) + Math.abs(branches[i].endY - doorCenterY);
      const distFromEntrance = Math.abs(branches[i].endX - entranceX) + Math.abs(branches[i].endY - entranceY);
      // Prioritize distance from door; use entrance distance as tiebreak
      const score = distFromDoor * 3 + distFromEntrance;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx >= 0) {
      // Safety check: if the chosen branch is too close to the door, try harder
      const chosenDistFromDoor = Math.abs(branches[bestIdx].endX - doorCenterX) + Math.abs(branches[bestIdx].endY - doorCenterY);
      if (chosenDistFromDoor < 15) {
        let altBest = -1;
        let altBestDist = -1;
        for (let i = 0; i < branches.length; i++) {
          if (i === bestIdx) continue;
          if (branches[i].type !== 'empty' && branches[i].type !== 'treasure') continue;
          const d = Math.abs(branches[i].endX - doorCenterX) + Math.abs(branches[i].endY - doorCenterY);
          if (d > altBestDist) { altBestDist = d; altBest = i; }
        }
        if (altBest >= 0 && altBestDist > chosenDistFromDoor) {
          bestIdx = altBest;
        }
      }
      branches[bestIdx].type = 'key';
      branchTypes[bestIdx] = 'key';
    }
  }

  // ── Deferred save crystal: place on midpoint floor (Math.ceil(totalFloors/2)) ──
  const midpointFloor = Math.ceil(totalFloors / 2);
  if (floor === midpointFloor && floor >= 2 && branches.length > 0) {
    let closestToExit = -1;
    let closestDist = Infinity;
    // First try empty branches
    for (let i = 0; i < branches.length; i++) {
      if (branches[i].type !== 'empty') continue;
      const dist = Math.abs(branches[i].endX - exitX) + Math.abs(branches[i].endY - exitY);
      if (dist < closestDist) { closestDist = dist; closestToExit = i; }
    }
    // If no empty branch, override a treasure branch (crystal is more important)
    if (closestToExit < 0) {
      closestDist = Infinity;
      for (let i = 0; i < branches.length; i++) {
        if (branches[i].type !== 'treasure') continue;
        const dist = Math.abs(branches[i].endX - exitX) + Math.abs(branches[i].endY - exitY);
        if (dist < closestDist) { closestDist = dist; closestToExit = i; }
      }
    }
    if (closestToExit >= 0) {
      branches[closestToExit].type = 'save';
      branchTypes[closestToExit] = 'save';
    }
  }


  // ── Place content at branch endpoints ──
  for (const br of branches) {
    const { endX: bx, endY: by } = br;
    if (bx <= 0 || bx >= width - 1 || by <= 0 || by >= height - 1) continue;

    switch (br.type) {
      case 'treasure':
        if (map[by][bx] === 0) map[by][bx] = 4;
        break;

      case 'key':
        // Key inside a treasure chest — place chest and track as key-containing
        if (map[by][bx] === 0) {
          map[by][bx] = 4; // treasure chest (key inside — tracked via keyChests)
          keyChests.push({ x: bx, y: by });
        }
        break;

      case 'save':
        if (map[by][bx] === 0) {
          carveRect(bx - 1, by - 1, 3, 3); // clear 3×3 area so player doesn't get stuck
          map[by][bx] = 14; // save crystal
        }
        break;

      case 'hidden': {
        // Hidden wall + 3×3 treasure room behind it
        for (const [wdx, wdy] of shuffleArray([[0, -1], [0, 1], [-1, 0], [1, 0]] as [number, number][], rand)) {
          const wx = bx + wdx, wy = by + wdy;
          if (wx <= 0 || wx >= width - 1 || wy <= 0 || wy >= height - 1) continue;
          if (map[wy][wx] !== 1) continue;
          // 3×3 room center is 2 tiles beyond the hidden wall
          const rcx = wx + wdx * 2, rcy = wy + wdy * 2;
          if (rcx - 1 <= 0 || rcx + 1 >= width - 1 || rcy - 1 <= 0 || rcy + 1 >= height - 1) continue;
          // Verify 3×3 area is all walls
          let ok = true;
          for (let ry = rcy - 1; ry <= rcy + 1 && ok; ry++) {
            for (let rx = rcx - 1; rx <= rcx + 1; rx++) {
              if (map[ry][rx] !== 1) { ok = false; break; }
            }
          }
          if (!ok) continue;
          // Carve 3×3 room
          for (let ry = rcy - 1; ry <= rcy + 1; ry++) {
            for (let rx = rcx - 1; rx <= rcx + 1; rx++) {
              map[ry][rx] = 0;
            }
          }
          // Carve corridor tile between hidden wall and room
          const corrX = wx + wdx, corrY = wy + wdy;
          if (corrX >= 1 && corrX < width - 1 && corrY >= 1 && corrY < height - 1) {
            map[corrY][corrX] = 0;
          }
          map[wy][wx] = 17; // hidden wall entrance
          // Act 4+ dungeons: hidden rooms can contain stairs (secret shortcut)
          const ACT4_PLUS = new Set([
            'shadowCave', 'oasisDepths', 'scorchedRuins', 'emberMines', 'obsidianCavern',
            'volcanicForge', 'demonBarracks', 'voidRift', 'magmaTunnels', 'demonCastle',
            'portalStormreach', 'portalFrostfall', 'portalSunkenTemple', 'portalTwilight',
          ]);
          const canHaveStairs = dungeonId && ACT4_PLUS.has(dungeonId) && floor < totalFloors;
          if (canHaveStairs && rand() < 0.5) {
            map[rcy][rcx] = 9; // hidden stairs-down
          } else {
            map[rcy][rcx] = 4; // treasure at center
            hiddenRoomChests.push(`${rcx},${rcy}`);
          }
          break;
        }
        break;
      }

      case 'empty':
        if (map[by][bx] === 0 && rand() > 0.5) map[by][bx] = 2; // cracked floor
        break;
    }
  }

  // If no locked door was placed, clear key chests (they become regular treasure)
  if (!mainCorridorLocked) {
    keyChests.length = 0;
  }

  // ── Key chest reachability check ──
  // BFS from entrance treating locked doors (tile 15) as walls.
  // If a key chest is behind the locked door, move it to a reachable branch.
  if (keyChests.length > 0 && mainCorridorLocked) {
    const entY = entranceY;
    const reachable = new Set<number>();
    const bfsQueue: [number, number][] = [[entranceX, entY]];
    let bqi2 = 0;
    reachable.add(entY * width + entranceX);
    while (bqi2 < bfsQueue.length) {
      const [cx, cy] = bfsQueue[bqi2++];
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const idx = ny * width + nx;
        if (reachable.has(idx)) continue;
        const t = map[ny][nx];
        if (t === 1 || t === 5 || t === 15) continue;
        reachable.add(idx);
        bfsQueue.push([nx, ny]);
      }
    }
    for (let ki = 0; ki < keyChests.length; ki++) {
      const kc = keyChests[ki];
      if (!reachable.has(kc.y * width + kc.x)) {
        const candidateBranches = branches
          .filter(br => reachable.has(br.endY * width + br.endX)
            && br.endX > 0 && br.endX < width - 1 && br.endY > 0 && br.endY < height - 1)
          .sort((a, b) => {
            const distA = Math.abs(a.endX - entranceX) + Math.abs(a.endY - entY);
            const distB = Math.abs(b.endX - entranceX) + Math.abs(b.endY - entY);
            return distB - distA;
          });
        let moved = false;
        for (const br of candidateBranches) {
          const tile = map[br.endY][br.endX];
          if (tile === 0 || tile === 2) {
            map[br.endY][br.endX] = 4;
            keyChests[ki] = { x: br.endX, y: br.endY };
            moved = true;
            break;
          }
        }
        if (!moved) {
          for (let sy = 0; sy < height; sy++) {
            for (let sx = 0; sx < width; sx++) {
              if (map[sy][sx] === 15) map[sy][sx] = 0;
            }
          }
          mainCorridorLocked = false;
          keyChests.length = 0;
        }
      }
    }
  }

  // ── Enforce max 3 treasure chests per floor ──
  // Key chests have highest priority (never removed).
  const MAX_CHESTS_PER_FLOOR = 4; // 1 key + 2-3 treasure
  const keyChestSet = new Set(keyChests.map(kc => `${kc.x},${kc.y}`));
  const chestPositions: { x: number; y: number; dist: number; priority: number }[] = [];
  for (let cy2 = 0; cy2 < height; cy2++) {
    for (let cx2 = 0; cx2 < width; cx2++) {
      if (map[cy2][cx2] === 4) {
        const dist = Math.abs(cx2 - entranceX) + Math.abs(cy2 - entranceY);
        const isKeyChest = keyChestSet.has(`${cx2},${cy2}`);
        let isHidden = false;
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx2 = cx2 + dx, ny2 = cy2 + dy;
          if (nx2 >= 0 && nx2 < width && ny2 >= 0 && ny2 < height && map[ny2][nx2] === 17) {
            isHidden = true; break;
          }
        }
        // Priority: keyChest=3, hidden=2, regular=0
        const priority = isKeyChest ? 3 : isHidden ? 2 : 0;
        chestPositions.push({ x: cx2, y: cy2, dist, priority });
      }
    }
  }
  if (chestPositions.length > MAX_CHESTS_PER_FLOOR) {
    // Sort: highest priority first, then farthest distance (keep hardest to reach)
    chestPositions.sort((a, b) => b.priority - a.priority || b.dist - a.dist);
    for (let i = MAX_CHESTS_PER_FLOOR; i < chestPositions.length; i++) {
      const cp = chestPositions[i];
      map[cp.y][cp.x] = 0; // convert back to floor
      // If this was hidden treasure, also remove the hidden wall
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx2 = cp.x + dx, ny2 = cp.y + dy;
        if (nx2 >= 0 && nx2 < width && ny2 >= 0 && ny2 < height && map[ny2][nx2] === 17) {
          map[ny2][nx2] = 1; // revert hidden wall back to regular wall
        }
      }
    }
  }

  // ── Guarantee minimum 2 non-key treasure chests per floor ──
  // If branch carving didn't produce enough chests, force-place on dead-end floor tiles
  {
    let nonKeyChests = 0;
    const keySet = new Set(keyChests.map(kc => `${kc.x},${kc.y}`));
    for (let gy = 0; gy < height; gy++) {
      for (let gx = 0; gx < width; gx++) {
        if (map[gy][gx] === 4 && !keySet.has(`${gx},${gy}`)) nonKeyChests++;
      }
    }
    const MIN_NON_KEY_CHESTS = 2;
    if (nonKeyChests < MIN_NON_KEY_CHESTS) {
      // Find dead-end floor tiles (1 floor neighbor) far from existing chests
      const deadEnds: { x: number; y: number; dist: number }[] = [];
      for (let gy = 1; gy < height - 1; gy++) {
        for (let gx = 1; gx < width - 1; gx++) {
          if (map[gy][gx] !== 0) continue;
          let floorNeighbors = 0;
          for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
            const t = map[gy+dy]?.[gx+dx];
            if (t !== undefined && t !== 1 && t !== 5) floorNeighbors++;
          }
          if (floorNeighbors <= 2) {
            // Distance from entrance (prefer far-away dead ends)
            const dist = Math.abs(gx - entranceX) + Math.abs(gy - entranceY);
            deadEnds.push({ x: gx, y: gy, dist });
          }
        }
      }
      // Sort by distance from entrance (farthest first) for better scatter
      deadEnds.sort((a, b) => b.dist - a.dist);
      let placed = 0;
      const MIN_DIST_BETWEEN = 20;
      const placedPositions: { x: number; y: number }[] = [];
      for (const de of deadEnds) {
        if (nonKeyChests + placed >= MIN_NON_KEY_CHESTS) break;
        // Check distance from all existing chests and newly placed ones
        let tooClose = false;
        for (let gy2 = 0; gy2 < height && !tooClose; gy2++) {
          for (let gx2 = 0; gx2 < width && !tooClose; gx2++) {
            if (map[gy2][gx2] === 4 && Math.abs(de.x - gx2) + Math.abs(de.y - gy2) < MIN_DIST_BETWEEN) {
              tooClose = true;
            }
          }
        }
        for (const pp of placedPositions) {
          if (Math.abs(de.x - pp.x) + Math.abs(de.y - pp.y) < MIN_DIST_BETWEEN) tooClose = true;
        }
        if (tooClose) continue;
        map[de.y][de.x] = 4;
        placedPositions.push({ x: de.x, y: de.y });
        placed++;
      }
      // If scatter distance is too strict, relax and try again
      if (nonKeyChests + placed < MIN_NON_KEY_CHESTS) {
        for (const de of deadEnds) {
          if (nonKeyChests + placed >= MIN_NON_KEY_CHESTS) break;
          if (map[de.y][de.x] === 4) continue; // already placed
          map[de.y][de.x] = 4;
          placed++;
        }
      }
    }
  }

  // ── Place save crystal on floor 1 near entrance ──
  if (isFirstFloor && totalFloors > 1 && !gate) {
    // Place crystal 2 tiles away from entrance along a floor tile
    for (const [cdx, cdy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const crystalX = entranceX + cdx;
      const crystalY = entranceY + cdy;
      if (crystalX > 0 && crystalX < width - 1 && crystalY > 0 && crystalY < height - 1) {
        if (map[crystalY][crystalX] === 0 || map[crystalY][crystalX] === 2) {
          carveRect(crystalX - 1, crystalY - 1, 3, 3); // clear 3×3 area so player doesn't get stuck
          map[crystalY][crystalX] = 14;
          break;
        }
      }
    }
  }

  // ── Place save crystal near exit (stairs/boss) on midpoint floor ──
  if (!gate && floor === midpointFloor && floor >= 2) {
    let crystalPlaced = branches.some(b => b.type === 'save' && map[b.endY]?.[b.endX] === 14);
    if (!crystalPlaced) {
      // Place near the exit — search backward from exit along main path
      const searchStart = Math.max(0, mainPath.length - 10);
      for (let si = searchStart; si < mainPath.length && !crystalPlaced; si++) {
        const [mx, my] = mainPath[si];
        for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const cx2 = mx + ddx, cy2 = my + ddy;
          if (cx2 > 1 && cx2 < width - 2 && cy2 > 1 && cy2 < height - 2 && map[cy2][cx2] === 0) {
            carveRect(cx2 - 1, cy2 - 1, 3, 3);
            map[cy2][cx2] = 14;
            crystalPlaced = true;
            break;
          }
        }
      }
    }
  }

  // ── Strip rogue save crystals from floors that shouldn't have them ──
  // Only floor 1 (entrance crystal) and the midpoint floor (Math.ceil(totalFloors/2)) get crystals.
  const shouldHaveCrystal = (isFirstFloor && totalFloors > 1 && !gate) || (!gate && floor === midpointFloor && floor >= 2);
  if (!shouldHaveCrystal) {
    for (let ry = 0; ry < height; ry++) {
      for (let rx = 0; rx < width; rx++) {
        if (map[ry][rx] === 14) {
          map[ry][rx] = 0; // revert to floor
        }
      }
    }
  }

  // ── Place entrance plaque (tile 18) on floor 1 — on wall adjacent to entrance ──
  // Only place plaques in dungeons that have a mechanic OR the first hidden-room dungeon (ironMine).
  // Dungeons with no special gimmick don't need a plaque.
  const FIRST_HIDDEN_ROOM_DUNGEON = 'ironMine';
  const hasMechanic = !!mechanic;
  const isFirstHiddenRoomDungeon = dungeonId === FIRST_HIDDEN_ROOM_DUNGEON;
  const shouldPlacePlaque = hasMechanic || isFirstHiddenRoomDungeon;
  if (isFirstFloor && shouldPlacePlaque) {
    // Search near entrance for a wall adjacent to a floor tile
    const plaqueSearchY = castle || gate ? entranceY - 2 : entranceY;
    let plaquePlaced = false;
    for (let dx = -3; dx <= 3 && !plaquePlaced; dx++) {
      for (let dy = -2; dy <= 2 && !plaquePlaced; dy++) {
        const px = entranceX + dx;
        const py = plaqueSearchY + dy;
        if (px <= 0 || px >= width - 1 || py <= 0 || py >= height - 1) continue;
        if (map[py][px] !== 1) continue;
        // Must be a wall FACE: exactly 1 adjacent floor tile (embedded in wall, not floating)
        let adjFloorCount = 0;
        for (const [adx, ady] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const ax = px + adx, ay = py + ady;
          if (ax > 0 && ax < width - 1 && ay > 0 && ay < height - 1) {
            const t = map[ay][ax];
            if (t === 0 || t === 2 || t === 6) adjFloorCount++;
          }
        }
        // Exactly 1 adjacent floor = proper wall face. Player faces the wall to read it.
        if (adjFloorCount === 1) {
          map[py][px] = 18;
          plaquePlaced = true;
        }
      }
    }
  }

  // ── Place additional hidden walls in empty branches (Act 3+ only) ──
  // Reuse the isAct3Plus flag from earlier in the function.
  if (isAct3Plus && !noLockedDoorMechanics.has(mechanic ?? '')) {
  const hiddenWallTarget = 1; // max 1 per floor
  let hiddenWallsPlaced = 0;
  for (const br of shuffleArray([...branches], rand)) {
    if (hiddenWallsPlaced >= hiddenWallTarget) break;
    if (br.type !== 'empty') continue;
    const { endX: dex, endY: dey } = br;
    for (const [wdx, wdy] of shuffleArray([[0, -1], [0, 1], [-1, 0], [1, 0]] as [number, number][], rand)) {
      const wx = dex + wdx, wy = dey + wdy;
      if (wx <= 0 || wx >= width - 1 || wy <= 0 || wy >= height - 1) continue;
      if (map[wy][wx] !== 1) continue;
      // Calculate 3×3 hidden room center: 2 tiles beyond the hidden wall
      const roomCX = wx + wdx * 2;
      const roomCY = wy + wdy * 2;
      const roomHalf = 1; // 3×3 means ±1 from center
      // Check bounds for the 3×3 room
      if (roomCX - roomHalf <= 0 || roomCX + roomHalf >= width - 1 ||
          roomCY - roomHalf <= 0 || roomCY + roomHalf >= height - 1) continue;
      // Verify the 3×3 area is all walls (don't carve into existing rooms)
      let canPlace = true;
      for (let ry = roomCY - roomHalf; ry <= roomCY + roomHalf && canPlace; ry++) {
        for (let rx = roomCX - roomHalf; rx <= roomCX + roomHalf; rx++) {
          if (map[ry][rx] !== 1) { canPlace = false; break; }
        }
      }
      if (!canPlace) continue;
      // Carve the 3×3 hidden room
      for (let ry = roomCY - roomHalf; ry <= roomCY + roomHalf; ry++) {
        for (let rx = roomCX - roomHalf; rx <= roomCX + roomHalf; rx++) {
          map[ry][rx] = 0;
        }
      }
      // Carve corridor tile between hidden wall and room (if needed)
      const corrX = wx + wdx, corrY = wy + wdy;
      if (corrX >= 1 && corrX < width - 1 && corrY >= 1 && corrY < height - 1) {
        map[corrY][corrX] = 0;
      }
      // Place hidden wall tile (entrance to the 3×3 room)
      map[wy][wx] = 17;
      // Place treasure chest at center of the 3×3 room
      map[roomCY][roomCX] = 4;
      hiddenRoomChests.push(`${roomCX},${roomCY}`);
      // Act 4+ dungeons: also place stairs-down as a secret shortcut
      const ACT4_PLUS_SET = new Set([
        'shadowCave', 'oasisDepths', 'scorchedRuins', 'emberMines', 'obsidianCavern',
        'volcanicForge', 'demonBarracks', 'voidRift', 'magmaTunnels', 'demonCastle',
        'portalStormreach', 'portalFrostfall', 'portalSunkenTemple', 'portalTwilight',
      ]);
      const isAct4Plus2 = dungeonId ? ACT4_PLUS_SET.has(dungeonId) : false;
      if (isAct4Plus2 && !isFinalFloor) {
        // Place stairs in an adjacent cell within the 3×3 room
        const stairsX = roomCX + (wdx === 0 ? 1 : 0);
        const stairsY = roomCY + (wdy === 0 ? 1 : 0);
        if (stairsX >= 1 && stairsX < width - 1 && stairsY >= 1 && stairsY < height - 1) {
          map[stairsY][stairsX] = 9;
        }
      }
      hiddenWallsPlaced++;
      break;
    }
  }
  } // end if (isAct3Plus) for additional hidden walls


  // ── BFS reachability validation ──
  let goalTileX = exitX, goalTileY = exitY;
  for (let y2 = height - 1; y2 >= 0; y2--) {
    for (let x2 = 0; x2 < width; x2++) {
      const tile = map[y2][x2];
      if (tile === 9 || tile === 7) {
        goalTileX = x2;
        goalTileY = y2;
      }
    }
  }

  const entranceStartY = entranceY;
  {
    // Use index-based queue (avoid O(n) shift on large arrays)
    const visited = new Set<number>();
    const queue: [number, number][] = [[entranceX, entranceStartY]];
    let qi = 0;
    visited.add(entranceStartY * width + entranceX);
    let reached = false;
    while (qi < queue.length) {
      const [cx, cy] = queue[qi++];
      if (cx === goalTileX && cy === goalTileY) { reached = true; break; }
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const idx = ny * width + nx;
        if (visited.has(idx)) continue;
        const t = map[ny][nx];
        if (t === 1 || t === 5) continue;
        visited.add(idx);
        queue.push([nx, ny]);
      }
    }
    if (!reached) {
      let bestX = entranceX, bestY = entranceStartY, bestDist = Infinity;
      for (const idx of visited) {
        const vx = idx % width, vy = Math.floor(idx / width);
        const dist = Math.abs(vx - goalTileX) + Math.abs(vy - goalTileY);
        if (dist < bestDist) { bestDist = dist; bestX = vx; bestY = vy; }
      }
      carveLCorridor(map, bestX, bestY, goalTileX, goalTileY, rand);
    }
  }

  // ── Collect virtual rooms for mechanic compatibility ──
  const rooms: Room[] = [];

  // Set of protected tiles that mechanic rooms must never overwrite
  const PROTECTED_TILES = new Set([6, 7, 9, 15]); // stairs-up, boss, stairs-down, locked-door

  // ── Helper: safe-carve a room, skipping protected tiles ──
  const safeCarveRoom = (rx: number, ry: number, rw: number, rh: number, tile: number = 0) => {
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        const px = rx + dx, py = ry + dy;
        if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
          if (!PROTECTED_TILES.has(map[py][px])) {
            map[py][px] = tile;
          }
        }
      }
    }
  };

  // ── Helper: safe-set a single tile, skipping protected tiles ──
  const safeSet = (px: number, py: number, tile: number) => {
    if (px > 0 && px < width - 1 && py > 0 && py < height - 1) {
      if (!PROTECTED_TILES.has(map[py][px])) {
        map[py][px] = tile;
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════════
  //   MECHANIC-SPECIFIC ROOM CARVING + TILE PLACEMENT
  // ═══════════════════════════════════════════════════════════════════

  if (mechanic === 'ice') {
    // ── Ice sliding puzzle rooms ──
    // Rooms placed along main path with ice floor + ice blocks (tile 28).
    // Difficulty scales with floor: smaller rooms and fewer blocks on early floors.
    const TILE_ICE = 25;
    const TILE_ICE_BLOCK = 28;
    const iceRoomCount = 1; // 1 room per floor for reliable connectivity
    const iceSpacing = Math.max(1, Math.floor(mainPath.length / (iceRoomCount + 1)));

    // Progressive difficulty by floor (1-5/6):
    // Frostfall Cavern gets harder puzzles (larger rooms, more steps, more blocks)
    const isHardIce = dungeonId === 'frostfallCavern';
    const floorDifficulty = Math.min(floor, isHardIce ? 6 : 5);
    const puzzleRoomSize = isHardIce
      ? Math.min(16 + floorDifficulty * 2, 28)   // 18, 20, 22, 24, 26, 28
      : Math.min(12 + floorDifficulty * 3, 24);  // 15, 18, 21, 24, 24
    const puzzleSteps = isHardIce
      ? 5 + floorDifficulty                       // 6, 7, 8, 9, 10, 11
      : 3 + floorDifficulty;                      // 4, 5, 6, 7, 8
    const puzzleExtraBlocks = isHardIce
      ? 4 + floorDifficulty                       // 5, 6, 7, 8, 9, 10
      : 2 + floorDifficulty;                      // 3, 4, 5, 6, 7

    // Simulate a slide: player slides until hitting wall (1) or block (28).
    const slide = (grid: number[][], sx: number, sy: number, ddx: number, ddy: number, gw: number, gh: number): [number, number] => {
      let cx = sx, cy = sy;
      for (let i = 0; i < 50; i++) {
        const nx = cx + ddx, ny = cy + ddy;
        if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) break;
        if (grid[ny][nx] === 1 || grid[ny][nx] === TILE_ICE_BLOCK) break;
        cx = nx; cy = ny;
      }
      return [cx, cy];
    };

    // BFS over slide-states to find shortest solution (or check reachability)
    const slideBFS = (grid: number[][], sx: number, sy: number, gx: number, gy: number, gw: number, gh: number): boolean => {
      const visited = new Set<number>();
      const queue: [number, number][] = [[sx, sy]];
      visited.add(sy * gw + sx);
      let qi = 0;
      while (qi < queue.length) {
        const [cx, cy] = queue[qi++];
        if (cx === gx && cy === gy) return true;
        for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as [number, number][]) {
          const [ex, ey] = slide(grid, cx, cy, ddx, ddy, gw, gh);
          if (ex === cx && ey === cy) continue; // didn't move
          const key = ey * gw + ex;
          if (!visited.has(key)) { visited.add(key); queue.push([ex, ey]); }
        }
      }
      return false;
    };

    // ── Ice puzzle generator: plan waypoints, place rocks ──
    // Given fixed entry and exit on opposite walls (offset columns/rows),
    // plan a zigzag path and place a rock after each waypoint to create stops.
    // The path alternates horizontal/vertical slides.
    // Guaranteed solvable because we build the solution forward.
    const generateIcePuzzle = (gw: number, gh: number, numTurns: number, _extra: number,
      entryX: number, entryY: number, exitX: number, exitY: number,
    ): { grid: number[][]; entryX: number; entryY: number; exitX: number; exitY: number } | null => {
      const grid: number[][] = Array.from({ length: gh }, (_, y) =>
        Array.from({ length: gw }, (_, x) =>
          (x === 0 || x === gw - 1 || y === 0 || y === gh - 1) ? 1 : 0
        )
      );

      // Plan waypoints: zigzag from entry to exit.
      // Entry/exit are on opposite walls with different columns.
      const eX = entryX, eY = entryY, xX = exitX, xY = exitY;
      const isVert = Math.abs(xY - eY) > Math.abs(xX - eX);

      // Grid stays all-ice (0) for the puzzle solver. Floor tiles for entry/exit
      // and the block-ahead are added during room stamping (Step F), not here.
      const waypoints: [number, number][] = [[eX, eY]];

      // Generate intermediate waypoints between entry and exit
      // Split the along-axis distance into (numTurns/2 + 1) segments
      const turns = Math.max(2, numTurns);
      const segments = Math.floor(turns / 2) + 1;

      // Build zigzag waypoints that ALWAYS progress toward exit.
      // Each waypoint alternates between left/right (or up/down) sides
      // while advancing 1 step closer to exit row/col.
      // Hard ice (frostfallCavern): non-uniform steps, wider position variance, occasional L-shapes
      const totalStops = turns + 1; // entry + turns + exit
      if (isVert) {
        const dirY = xY > eY ? 1 : -1;
        const baseRowStep = Math.max(2, Math.floor(Math.abs(xY - eY) / totalStops));
        let cy = eY;
        let right = eX < gw / 2; // start toward far wall

        for (let t = 0; t < turns; t++) {
          // Hard ice: vary step size (±1 from base) for non-uniform progression
          const stepVar = isHardIce ? Math.floor(rand() * 3) - 1 : 0;
          cy += (baseRowStep + stepVar) * dirY;
          cy = dirY > 0 ? Math.min(cy, xY - 1) : Math.max(cy, xY + 1);
          // Hard ice: wider X position range (not just far walls)
          const wpX = isHardIce
            ? (right ? (gw - 3 - Math.floor(rand() * 4)) : (2 + Math.floor(rand() * 4)))
            : (right ? (gw - 3 - Math.floor(rand() * 2)) : (2 + Math.floor(rand() * 2)));
          waypoints.push([wpX, cy]);
          // Hard ice: don't always alternate — 30% chance to repeat same side (L-shape)
          if (!isHardIce || rand() > 0.3) right = !right;
        }
      } else {
        const dirX = xX > eX ? 1 : -1;
        const baseColStep = Math.max(2, Math.floor(Math.abs(xX - eX) / totalStops));
        let cx = eX;
        let down = eY < gh / 2;

        for (let t = 0; t < turns; t++) {
          const stepVar = isHardIce ? Math.floor(rand() * 3) - 1 : 0;
          cx += (baseColStep + stepVar) * dirX;
          cx = dirX > 0 ? Math.min(cx, xX - 1) : Math.max(cx, xX + 1);
          const wpY = isHardIce
            ? (down ? (gh - 3 - Math.floor(rand() * 4)) : (2 + Math.floor(rand() * 4)))
            : (down ? (gh - 3 - Math.floor(rand() * 2)) : (2 + Math.floor(rand() * 2)));
          waypoints.push([cx, wpY]);
          if (!isHardIce || rand() > 0.3) down = !down;
        }
      }

      waypoints.push([xX, xY]); // final waypoint = exit

      // Now place rocks to make each slide stop at the right waypoint.
      // For each consecutive pair (A → B), the player slides from A in the
      // direction of B. We place a rock 1 tile PAST B to stop them there.
      for (let i = 0; i < waypoints.length - 1; i++) {
        const [ax, ay] = waypoints[i];
        const [bx, by] = waypoints[i + 1];

        // Determine slide direction from A to B
        // May need 2 sub-slides (horizontal then vertical) if not axis-aligned
        const slides: { fx: number; fy: number; tx: number; ty: number; dx: number; dy: number }[] = [];

        if (ax === bx) {
          // Same column: single vertical slide
          slides.push({ fx: ax, fy: ay, tx: bx, ty: by, dx: 0, dy: by > ay ? 1 : -1 });
        } else if (ay === by) {
          // Same row: single horizontal slide
          slides.push({ fx: ax, fy: ay, tx: bx, ty: by, dx: bx > ax ? 1 : -1, dy: 0 });
        } else {
          // Different row AND column: need intermediate point
          // Go horizontal first, then vertical
          const midX = bx, midY = ay;
          slides.push({ fx: ax, fy: ay, tx: midX, ty: midY, dx: bx > ax ? 1 : -1, dy: 0 });
          slides.push({ fx: midX, fy: midY, tx: bx, ty: by, dx: 0, dy: by > ay ? 1 : -1 });
          // Insert intermediate waypoint
          waypoints.splice(i + 1, 0, [midX, midY]);
        }

        for (const s of slides) {
          // Place rock 1 tile past the target to stop the player
          const rockX = s.tx + s.dx;
          const rockY = s.ty + s.dy;
          if (rockX >= 1 && rockX < gw - 1 && rockY >= 1 && rockY < gh - 1) {
            if (grid[rockY][rockX] === 0) {
              grid[rockY][rockX] = TILE_ICE_BLOCK;
            }
          }
          // else: wall serves as stopper
        }
      }

      // Verify: simulate the actual slides forward and confirm we reach exit
      let cx = eX, cy = eY;
      for (let i = 1; i < waypoints.length; i++) {
        const [wx, wy] = waypoints[i];
        // Determine direction
        const dx = wx > cx ? 1 : wx < cx ? -1 : 0;
        const dy = wy > cy ? 1 : wy < cy ? -1 : 0;
        if (dx === 0 && dy === 0) continue;
        const [rx, ry] = slide(grid, cx, cy, dx, dy, gw, gh);
        if (rx !== wx || ry !== wy) {
          return null; // slide didn't land where expected
        }
        cx = rx; cy = ry;
      }
      if (cx !== xX || cy !== xY) return null;

      // Final safety: BFS confirms reachability
      if (!slideBFS(grid, eX, eY, xX, xY, gw, gh)) return null;

      return { grid, entryX: eX, entryY: eY, exitX: xX, exitY: xY };
    };

    // ── Step A: BFS on the carved map to find the walking path from entrance to exit ──
    // This is the path the player MUST take; the ice room will block it.
    let stairsUpX = entranceX, stairsUpY = entranceY;
    let stairsDnX = exitX, stairsDnY = exitY;
    // Find actual tile 6 (stairs-up) and tile 9/7 (stairs-down/boss) positions
    for (let sy = 0; sy < height; sy++) {
      for (let sx = 0; sx < width; sx++) {
        if (map[sy][sx] === 6) { stairsUpX = sx; stairsUpY = sy; }
        if (map[sy][sx] === 9 || map[sy][sx] === 7) { stairsDnX = sx; stairsDnY = sy; }
      }
    }

    // BFS from stairs-up to stairs-down, recording the path
    const bfsParent = new Map<number, number>();
    const bfsQ: number[] = [stairsUpY * width + stairsUpX];
    bfsParent.set(stairsUpY * width + stairsUpX, -1);
    let reachedExit = false;
    while (bfsQ.length > 0) {
      const idx = bfsQ.shift()!;
      const bx = idx % width, by = Math.floor(idx / width);
      if (bx === stairsDnX && by === stairsDnY) { reachedExit = true; break; }
      for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = bx + ddx, ny = by + ddy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (bfsParent.has(nIdx)) continue;
        const t = map[ny][nx];
        if (t === 1 || t === 5) continue; // wall/lava blocks
        bfsParent.set(nIdx, idx);
        bfsQ.push(nIdx);
      }
    }

    // Reconstruct path
    const criticalPath: [number, number][] = [];
    if (reachedExit) {
      let cur = stairsDnY * width + stairsDnX;
      while (cur !== -1) {
        criticalPath.push([cur % width, Math.floor(cur / width)]);
        cur = bfsParent.get(cur) ?? -1;
      }
      criticalPath.reverse();
    }

    // ── Step B: Pick a point ~40-60% along the critical path to place the room ──
    if (criticalPath.length > 10) {
      const placePct = 0.4 + rand() * 0.2;
      const placeIdx = Math.floor(criticalPath.length * placePct);
      const [cpX, cpY] = criticalPath[placeIdx];

      // Determine the direction the path is traveling at this point
      const prevIdx = Math.max(0, placeIdx - 3);
      const nextIdx = Math.min(criticalPath.length - 1, placeIdx + 3);
      const [prevX, prevY] = criticalPath[prevIdx];
      const [nextX, nextY] = criticalPath[nextIdx];
      // Dominant direction: is the path mostly horizontal or vertical here?
      const dxPath = nextX - prevX, dyPath = nextY - prevY;
      const pathIsVertical = Math.abs(dyPath) >= Math.abs(dxPath);

      const roomW = puzzleRoomSize;
      const roomH = puzzleRoomSize;
      const halfW = Math.floor(roomW / 2);
      const halfH = Math.floor(roomH / 2);
      const roomX = cpX - halfW;
      const roomY = cpY - halfH;

      if (roomX > 1 && roomX + roomW < width - 2 && roomY > 1 && roomY + roomH < height - 2) {
        // ── Step C: Determine entry and exit sides based on path direction ──
        // Entry = side the path comes FROM, Exit = side the path goes TO
        let entrySide: string, exitSide: string;
        if (pathIsVertical) {
          entrySide = dyPath > 0 ? 'N' : 'S'; // path goes down → enters from north
          exitSide = dyPath > 0 ? 'S' : 'N';
        } else {
          entrySide = dxPath > 0 ? 'W' : 'E'; // path goes right → enters from west
          exitSide = dxPath > 0 ? 'E' : 'W';
        }

        // Entry/exit wall openings — OFFSET so they're not on the same column/row
        // Entry: slightly left of center. Exit: slightly right of center (or vice versa).
        const entOff = -2; // 2 tiles left of center
        const exOff = 2;   // 2 tiles right of center
        const entGX = entrySide === 'W' ? 0 : entrySide === 'E' ? roomW - 1 : Math.max(1, Math.min(roomW - 2, halfW + entOff));
        const entGY = entrySide === 'N' ? 0 : entrySide === 'S' ? roomH - 1 : Math.max(1, Math.min(roomH - 2, halfH + entOff));
        const exGX = exitSide === 'W' ? 0 : exitSide === 'E' ? roomW - 1 : Math.max(1, Math.min(roomW - 2, halfW + exOff));
        const exGY = exitSide === 'N' ? 0 : exitSide === 'S' ? roomH - 1 : Math.max(1, Math.min(roomH - 2, halfH + exOff));

        // Local positions (1 tile inside wall from opening)
        const entLX = entGX === 0 ? 1 : entGX === roomW - 1 ? roomW - 2 : entGX;
        const entLY = entGY === 0 ? 1 : entGY === roomH - 1 ? roomH - 2 : entGY;
        const exLX = exGX === 0 ? 1 : exGX === roomW - 1 ? roomW - 2 : exGX;
        const exLY = exGY === 0 ? 1 : exGY === roomH - 1 ? roomH - 2 : exGY;

        // ── Step D: Generate puzzle with known entry AND exit ──
        let puzzle: ReturnType<typeof generateIcePuzzle> = null;
        for (let attempt = 0; attempt < 30; attempt++) {
          puzzle = generateIcePuzzle(roomW, roomH, puzzleSteps, 0, entLX, entLY, exLX, exLY);
          if (puzzle) break;
        }

        // ── Step E: Place room — walls on border, ice inside ──
        rooms.push({ x: roomX, y: roomY, w: roomW, h: roomH, cx: cpX, cy: cpY });
        for (let gy = 0; gy < roomH; gy++) {
          for (let gx = 0; gx < roomW; gx++) {
            const mx = roomX + gx, my = roomY + gy;
            if (mx <= 0 || mx >= width - 1 || my <= 0 || my >= height - 1) continue;
            if (PROTECTED_TILES.has(map[my][mx])) continue;
            if (gx === 0 || gx === roomW - 1 || gy === 0 || gy === roomH - 1) {
              map[my][mx] = 1; // wall border — seals the room
            } else {
              map[my][mx] = TILE_ICE; // ice fill
            }
          }
        }

        // ── Step F: Stamp puzzle blocks (all ice, no floor tiles inside) ──
        if (puzzle) {
          for (let gy = 1; gy < roomH - 1; gy++) {
            for (let gx = 1; gx < roomW - 1; gx++) {
              const mx = roomX + gx, my = roomY + gy;
              if (mx <= 0 || mx >= width - 1 || my <= 0 || my >= height - 1) continue;
              if (PROTECTED_TILES.has(map[my][mx])) continue;
              if (puzzle.grid[gy][gx] === TILE_ICE_BLOCK) {
                map[my][mx] = TILE_ICE_BLOCK;
              }
            }
          }
        }

        // ── Step G: Carve corridors from OUTSIDE the room to stairs ──
        // Start carving 1 tile outside each opening so L-corridor never touches the room border.
        const entMX = roomX + entGX, entMY = roomY + entGY;
        const exMX = roomX + exGX, exMY = roomY + exGY;
        // Direction outward from each opening
        const entOutDX = entrySide === 'W' ? -1 : entrySide === 'E' ? 1 : 0;
        const entOutDY = entrySide === 'N' ? -1 : entrySide === 'S' ? 1 : 0;
        const exOutDX = exitSide === 'W' ? -1 : exitSide === 'E' ? 1 : 0;
        const exOutDY = exitSide === 'N' ? -1 : exitSide === 'S' ? 1 : 0;
        // Start point: 1 tile outside the room wall
        const entStartX = entMX + entOutDX, entStartY = entMY + entOutDY;
        const exStartX = exMX + exOutDX, exStartY = exMY + exOutDY;
        // Carve the tile just outside the opening
        if (entStartX > 0 && entStartX < width - 1 && entStartY > 0 && entStartY < height - 1) map[entStartY][entStartX] = 0;
        if (exStartX > 0 && exStartX < width - 1 && exStartY > 0 && exStartY < height - 1) map[exStartY][exStartX] = 0;
        // Carve L-corridors from outside points to stairs
        carveLCorridor(map, entStartX, entStartY, stairsUpX, stairsUpY, rand);
        carveLCorridor(map, exStartX, exStartY, stairsDnX, stairsDnY, rand);
        // Ensure tiles around stairs are walkable
        for (const [sx, sy] of [[stairsUpX, stairsUpY], [stairsDnX, stairsDnY]]) {
          for (const [ddx2, ddy2] of [[0,-1],[0,1],[-1,0],[1,0]]) {
            const nx = sx+ddx2, ny = sy+ddy2;
            if (nx>0&&nx<width-1&&ny>0&&ny<height-1&&map[ny][nx]===1) map[ny][nx]=0;
          }
        }

        // ── Step H: RE-SEAL the room border — walls everywhere except 2 openings ──
        for (let gy = 0; gy < roomH; gy++) {
          for (let gx = 0; gx < roomW; gx++) {
            if (gy > 0 && gy < roomH - 1 && gx > 0 && gx < roomW - 1) continue;
            const mx = roomX + gx, my = roomY + gy;
            if (mx <= 0 || mx >= width - 1 || my <= 0 || my >= height - 1) continue;
            if (mx === entMX && my === entMY) continue;
            if (mx === exMX && my === exMY) continue;
            map[my][mx] = 1;
          }
        }
        // Openings = floor (0). Player walks through opening onto ice inside.
        if (entMX > 0 && entMX < width - 1 && entMY > 0 && entMY < height - 1) map[entMY][entMX] = 0;
        if (exMX > 0 && exMX < width - 1 && exMY > 0 && exMY < height - 1) map[exMY][exMX] = 0;

        // ── Step I: VERIFY puzzle on actual map with game-accurate slide physics ──
        // Slide: from ice, keep going until wall/block/edge. Stop ON non-ice tiles.
        // From floor, stepping onto ice triggers slide in that direction.
        const mapSlide = (sx: number, sy: number, ddx: number, ddy: number): [number, number] => {
          let cx2 = sx, cy2 = sy;
          for (let i = 0; i < 50; i++) {
            const nx = cx2 + ddx, ny = cy2 + ddy;
            if (ny < 0 || ny >= height || nx < 0 || nx >= width) break;
            const t = map[ny][nx];
            if (t === 1 || t === 28 || t === 5 || t === 4 || t === 7) break;
            cx2 = nx; cy2 = ny;
            if (t !== 25) break; // non-ice stops ON it
          }
          return [cx2, cy2];
        };

        const SLIDE_DIRS: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];

        // BFS slide from entry OPENING to exit OPENING
        const slideBFSMap = (fromX: number, fromY: number, toX: number, toY: number): number => {
          const vis = new Map<number, number>();
          const q: [number, number, number][] = [[fromX, fromY, 0]];
          vis.set(fromY * width + fromX, 0);
          while (q.length > 0) {
            const [cx2, cy2, mv] = q.shift()!;
            if (cx2 === toX && cy2 === toY) return mv;
            for (const [ddx, ddy] of SLIDE_DIRS) {
              const [rx, ry] = mapSlide(cx2, cy2, ddx, ddy);
              if (rx === cx2 && ry === cy2) continue;
              const key = ry * width + rx;
              if (!vis.has(key)) { vis.set(key, mv + 1); q.push([rx, ry, mv + 1]); }
            }
          }
          return -1; // unreachable
        };

        // Test 1: Can player reach exit from entry? (minimum moves for difficulty)
        const forwardMoves = slideBFSMap(entMX, entMY, exMX, exMY);

        // Require: forward solvable with at least 2 moves (no trivial 1-slide solves)
        const minMoves = 2;
        const mapSolved = forwardMoves >= minMoves;

        if (mapSolved) {
          // ── Step J: Place escape blocks so player can return to entrance ──
          // Try adding blocks until the return path (exit→entry) works.
          // Each block must not break the forward solution.
          for (let escAttempt = 0; escAttempt < 5; escAttempt++) {
            // Check if return path already works
            const retCheck = slideBFSMap(exMX, exMY, entMX, entMY);
            if (retCheck >= 0) break; // return path exists

            // Try placing a block at various positions inside the room
            let placed = false;
            for (let dist = 1; dist <= Math.floor(roomW / 2) && !placed; dist++) {
              for (const offset of [1, -1, 2, -2, 3, -3]) {
                let bx: number, by: number;
                if (entrySide === 'N' || entrySide === 'S') {
                  bx = entMX + offset;
                  by = entMY + (entrySide === 'N' ? dist : -dist);
                } else {
                  bx = entMX + (entrySide === 'W' ? dist : -dist);
                  by = entMY + offset;
                }
                if (bx <= roomX || bx >= roomX + roomW - 1 || by <= roomY || by >= roomY + roomH - 1) continue;
                if (map[by][bx] !== TILE_ICE) continue;
                map[by][bx] = TILE_ICE_BLOCK;
                // Must still be forward-solvable AND now have return path
                const fwdTest = slideBFSMap(entMX, entMY, exMX, exMY);
                const retTest = slideBFSMap(exMX, exMY, entMX, entMY);
                if (fwdTest >= minMoves && retTest >= 0) { placed = true; break; }
                map[by][bx] = TILE_ICE; // revert
              }
            }
            if (!placed) break; // couldn't find a valid position
          }
        }

        if (!mapSolved) {
          // Puzzle failed verification — undo room and try without ice room
          for (let gy2 = 0; gy2 < roomH; gy2++) {
            for (let gx2 = 0; gx2 < roomW; gx2++) {
              const mx2 = roomX + gx2, my2 = roomY + gy2;
              if (mx2 <= 0 || mx2 >= width - 1 || my2 <= 0 || my2 >= height - 1) continue;
              if (map[my2][mx2] === TILE_ICE || map[my2][mx2] === TILE_ICE_BLOCK) map[my2][mx2] = 0;
              if (gx2 === 0 || gx2 === roomW - 1 || gy2 === 0 || gy2 === roomH - 1) {
                if (map[my2][mx2] === 1) map[my2][mx2] = 0; // revert walls
              }
            }
          }
        }
      }
    }
  }

  if (mechanic === 'sand-trap') {
    // Carve 1 sand pit room (10×10) at ~50% along the main path
    const SAND_SIZE = 10;
    const halfSand = Math.floor(SAND_SIZE / 2);
    const sandIdx = Math.min(mainPath.length - 1, Math.floor(mainPath.length * 0.5));
    const [sx, sy] = mainPath[sandIdx];

    if (sx - halfSand > 1 && sx + halfSand < width - 2 && sy - halfSand > 1 && sy + halfSand < height - 2) {
      // Carve the 10×10 room as regular floor
      safeCarveRoom(sx - halfSand, sy - halfSand, SAND_SIZE, SAND_SIZE, 0);
      rooms.push({ x: sx - halfSand, y: sy - halfSand, w: SAND_SIZE, h: SAND_SIZE, cx: sx, cy: sy });

      // Place pit tiles (26) at center (2×2 cluster)
      for (let dy = -1; dy <= 0; dy++) {
        for (let dx = -1; dx <= 0; dx++) {
          safeSet(sx + dx, sy + dy, 26);
        }
      }

      // Place quicksand tiles (27) in a ring pattern around the pit
      const qsRadius = 3;
      for (let ry = sy - halfSand + 1; ry < sy + halfSand - 1; ry++) {
        for (let rx = sx - halfSand + 1; rx < sx + halfSand - 1; rx++) {
          if (PROTECTED_TILES.has(map[ry][rx])) continue;
          if (map[ry][rx] === 26) continue; // don't overwrite pit
          const dist = Math.abs(rx - sx) + Math.abs(ry - sy);
          if (dist >= 2 && dist <= qsRadius) {
            safeSet(rx, ry, 27); // quicksand
          } else if (dist > qsRadius && rand() < 0.15) {
            // Scattered safe stone islands (tile 0 = floor) — already floor, skip
            // But add some extra quicksand patches further out
            safeSet(rx, ry, 27);
          }
        }
      }

      // Place a few safe stone island spots (convert quicksand back to floor)
      // at cardinal directions from center (stepping stones)
      for (const [idx2, idy] of [[qsRadius, 0], [-qsRadius, 0], [0, qsRadius], [0, -qsRadius]]) {
        const islandX = sx + idx2, islandY = sy + idy;
        if (islandX > 0 && islandX < width - 1 && islandY > 0 && islandY < height - 1) {
          if (!PROTECTED_TILES.has(map[islandY][islandX])) {
            map[islandY][islandX] = 0; // safe floor island
          }
        }
      }
    }
  }

  if (mechanic === 'mirror') {
    // Carve 2-3 rooms (6×6) at branch junctions (where branches leave the main path)
    const mirrorRoomCount = 2 + Math.floor(rand() * 2); // 2-3 rooms
    const MIRROR_SIZE = 6;
    const halfMirror = Math.floor(MIRROR_SIZE / 2);

    // Use branch junction points (where branches connect to main path)
    const junctionIndices = branches
      .map((br, i) => ({ idx: br.originIdx, branchIdx: i }))
      .sort((a, b) => a.idx - b.idx);

    // Pick spread-out junctions
    const junctionSpacing = Math.max(1, Math.floor(junctionIndices.length / (mirrorRoomCount + 1)));
    let mirrorPlaced = 0;

    for (let ji = 0; ji < junctionIndices.length && mirrorPlaced < mirrorRoomCount; ji += junctionSpacing) {
      const jInfo = junctionIndices[ji];
      if (!jInfo) continue;
      const pathIdx = Math.min(mainPath.length - 1, jInfo.idx);
      const [mx, my] = mainPath[pathIdx];

      if (mx - halfMirror <= 1 || mx + halfMirror >= width - 2 ||
          my - halfMirror <= 1 || my + halfMirror >= height - 2) continue;

      // Carve 6×6 room as regular floor (mirror effect handled in WorldMapScene.ts)
      safeCarveRoom(mx - halfMirror, my - halfMirror, MIRROR_SIZE, MIRROR_SIZE, 0);
      rooms.push({ x: mx - halfMirror, y: my - halfMirror, w: MIRROR_SIZE, h: MIRROR_SIZE, cx: mx, cy: my });
      mirrorPlaced++;
    }
  }

  // Branch endpoints as tiny rooms (for mechanic compatibility)
  for (const br of branches) {
    rooms.push({ x: br.endX, y: br.endY, w: 2, h: 2, cx: br.endX, cy: br.endY });
  }

  if (mechanic === 'lava-course') {
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        if (map[y][x] !== 0) continue;
        const isHCorr = (map[y-1][x] === 1 || map[y-1][x] === 5) &&
                        (map[y+1][x] === 1 || map[y+1][x] === 5) &&
                        (map[y][x-1] === 0 || map[y][x-1] === 5) &&
                        (map[y][x+1] === 0 || map[y][x+1] === 5);
        const isVCorr = (map[y][x-1] === 1 || map[y][x-1] === 5) &&
                        (map[y][x+1] === 1 || map[y][x+1] === 5) &&
                        (map[y-1][x] === 0 || map[y-1][x] === 5) &&
                        (map[y+1][x] === 0 || map[y+1][x] === 5);
        if (!isHCorr && !isVCorr) continue;
        const pos = isHCorr ? x : y;
        if (pos % 3 !== 2 && rand() < 0.6) map[y][x] = 5;
      }
    }
  }

  if (mechanic === 'mirror') {
    // Rooms carved above; movement modification handled in WorldMapScene
  }

  if (mechanic === 'fog') {
    let torchesPlaced = 0;
    const maxTorches = isFirstFloor ? 3 : 2;
    // CRITICAL: On floor 1, place first torch within 3 tiles of entrance so player can see it
    // (floor starts completely dark with fogRadius=0, player can only see their own tile)
    if (isFirstFloor) {
      for (let dist = 2; dist <= 5; dist++) {
        if (torchesPlaced >= 1) break;
        for (const [dx, dy] of [[dist, 0], [-dist, 0], [0, dist], [0, -dist]]) {
          const tx = entranceX + dx, ty = entranceY + dy;
          if (tx > 0 && tx < width - 1 && ty > 0 && ty < height - 1 && map[ty][tx] === 0) {
            map[ty][tx] = 24;
            torchesPlaced++;
            break;
          }
        }
      }
    }
    // Place remaining torches at branch endpoints
    for (const br of shuffleArray([...branches], rand)) {
      if (torchesPlaced >= maxTorches) break;
      const { endX: tx, endY: ty } = br;
      if (tx > 0 && tx < width - 1 && ty > 0 && ty < height - 1 && map[ty][tx] === 0) {
        map[ty][tx] = 24;
        torchesPlaced++;
      }
    }
    if (torchesPlaced < maxTorches) {
      for (let i = 0; i < mainPath.length && torchesPlaced < maxTorches; i += Math.floor(mainPath.length / 3)) {
        const [tx, ty] = mainPath[i];
        if (map[ty][tx] === 0) { map[ty][tx] = 24; torchesPlaced++; }
      }
    }
  }

  // ── FINAL treasure cap (Bug 6) — absolute last pass before returning ──
  // Scan the ENTIRE grid for tile 4, enforce max 3, remove extras.
  // Key chests have highest priority and are never removed.
  {
    const FINAL_MAX_CHESTS = 4; // 1 key + 2-3 treasure
    const finalChests: { x: number; y: number; dist: number; priority: number }[] = [];
    const entRefY = entranceY;
    const finalKeySet = new Set(keyChests.map(kc => `${kc.x},${kc.y}`));
    for (let fy = 0; fy < height; fy++) {
      for (let fx = 0; fx < width; fx++) {
        if (map[fy][fx] === 4) {
          const dist = Math.abs(fx - entranceX) + Math.abs(fy - entRefY);
          const isKey = finalKeySet.has(`${fx},${fy}`);
          let isHidden = false;
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const ax = fx + dx, ay = fy + dy;
            if (ax >= 0 && ax < width && ay >= 0 && ay < height) {
              if (map[ay][ax] === 17) isHidden = true;
            }
          }
          // Priority: key=3, hidden=2, regular=0
          const priority = isKey ? 3 : isHidden ? 2 : 0;
          finalChests.push({ x: fx, y: fy, dist, priority });
        }
      }
    }
    if (finalChests.length > FINAL_MAX_CHESTS) {
      // Sort: highest priority first, then farthest distance
      finalChests.sort((a, b) => b.priority - a.priority || b.dist - a.dist);
      for (let i = FINAL_MAX_CHESTS; i < finalChests.length; i++) {
        const cp = finalChests[i];
        map[cp.y][cp.x] = 0;
        // If hidden treasure, also revert the hidden wall
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const ax = cp.x + dx, ay = cp.y + dy;
          if (ax >= 0 && ax < width && ay >= 0 && ay < height && map[ay][ax] === 17) {
            map[ay][ax] = 1;
          }
        }
      }
    }
  }

  // (No post-mechanic BFS hack — ice room handles its own connectivity via punchAndCarve)

  // ── Fix: Remove treasure chests (4) not reachable from entrance ──
  // BFS from entrance to find all reachable tiles, then remove chests not in that set
  {
    const chestReach = new Set<number>();
    const crQ: [number, number][] = [[entranceX, entranceY]];
    chestReach.add(entranceY * width + entranceX);
    let cri = 0;
    while (cri < crQ.length) {
      const [cx, cy] = crQ[cri++];
      for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + ddx, ny = cy + ddy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const idx = ny * width + nx;
        if (chestReach.has(idx)) continue;
        const t = map[ny][nx];
        if (t === 1 || t === 5 || t === 28) continue;
        chestReach.add(idx);
        crQ.push([nx, ny]);
      }
    }
    for (let fy = 1; fy < height - 1; fy++) {
      for (let fx = 1; fx < width - 1; fx++) {
        if (map[fy][fx] === 4 && !chestReach.has(fy * width + fx)) {
          map[fy][fx] = 1;
        }
      }
    }
  }

  // ── Issue 2: BFS flood-fill — remove inaccessible floor tiles ──
  // Any floor tile (0) not reachable from entrance via BFS is converted to wall (1).
  // This prevents rogue inaccessible floor patches that confuse the minimap / player.
  {
    const reachableSet = new Set<number>();
    const bfsQ: [number, number][] = [[entranceX, entranceY]];
    let bqi = 0;
    reachableSet.add(entranceY * width + entranceX);
    while (bqi < bfsQ.length) {
      const [bx, by] = bfsQ[bqi++];
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx2 = bx + dx, ny2 = by + dy;
        if (nx2 < 0 || nx2 >= width || ny2 < 0 || ny2 >= height) continue;
        const idx = ny2 * width + nx2;
        if (reachableSet.has(idx)) continue;
        const t = map[ny2][nx2];
        if (t === 1 || t === 5) continue;
        reachableSet.add(idx);
        bfsQ.push([nx2, ny2]);
      }
    }
    // Convert unreachable floor tiles to walls
    for (let fy = 0; fy < height; fy++) {
      for (let fx = 0; fx < width; fx++) {
        const t = map[fy][fx];
        // Only convert floor (0) and cracked (2) tiles — not special tiles
        if ((t === 0 || t === 2) && !reachableSet.has(fy * width + fx)) {
          map[fy][fx] = 1;
        }
      }
    }
  }

  // ── Issue 8: Remove rogue locked doors embedded in walls ──
  // A locked door (tile 15) or wind barrier (tile 19) with wall (1) on BOTH sides
  // horizontally AND both sides vertically is unreachable and should be reverted to wall.
  for (let fy = 1; fy < height - 1; fy++) {
    for (let fx = 1; fx < width - 1; fx++) {
      if (map[fy][fx] !== 15) continue;
      const wallLeft = map[fy][fx - 1] === 1;
      const wallRight = map[fy][fx + 1] === 1;
      const wallUp = map[fy - 1][fx] === 1;
      const wallDown = map[fy + 1][fx] === 1;
      if (wallLeft && wallRight && wallUp && wallDown) {
        map[fy][fx] = 1;
      }
    }
  }

  // ── Wind mechanic: convert locked doors (15) to wind barriers (19) ──
  if (mechanic === 'wind') {
    for (let fy = 0; fy < height; fy++) {
      for (let fx = 0; fx < width; fx++) {
        if (map[fy][fx] === 15) map[fy][fx] = 19;
      }
    }
  }

  // ── Crystal Cave mechanic: crystal pillar sequence puzzle ──
  // Each floor has floor-count pillars of 5 colors. Player must activate in correct order.
  // Locked doors (tile 15) become crystal walls (tile 20) — impassable until pillars solved.
  if (mechanic === 'colored-keys') {
    // Convert locked doors (tile 15) to crystal walls (tile 20)
    for (let fy = 0; fy < height; fy++) {
      for (let fx = 0; fx < width; fx++) {
        if (map[fy][fx] === 15) {
          map[fy][fx] = 20; // crystal wall
        }
      }
    }

    // Crystal Cave doesn't use key chests — pillar puzzle opens the way
    keyChests.length = 0;

    // ── Crystal Resonance Pillars ──
    // Place floor-count pillars (floor 1 = 1, floor 2 = 2, ..., floor 5 = 5)
    const CRYSTAL_COLORS = ['red', 'blue', 'green', 'gold', 'purple'];
    const pillarCount = Math.min(floor, 5);
    const pillarPositions: { x: number; y: number; colorIdx: number }[] = [];

    // BFS from entrance to find all floor tiles reachable WITHOUT crossing crystal wall (tile 20)
    const reachable = new Set<string>();
    const bfsQueue: [number, number][] = [[entranceX, entranceY]];
    reachable.add(`${entranceX},${entranceY}`);
    while (bfsQueue.length > 0) {
      const [cx, cy] = bfsQueue.shift()!;
      for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + ddx, ny = cy + ddy;
        const key = `${nx},${ny}`;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        if (reachable.has(key)) continue;
        const t = map[ny][nx];
        if (t === 20) continue; // crystal wall blocks BFS
        if (t === 1) continue; // regular wall
        reachable.add(key);
        bfsQueue.push([nx, ny]);
      }
    }

    // Collect crystal wall positions for distance checks
    const crystalWallPositions: { x: number; y: number }[] = [];
    for (let wy = 0; wy < height; wy++) {
      for (let wx = 0; wx < width; wx++) {
        if (map[wy][wx] === 20) crystalWallPositions.push({ x: wx, y: wy });
      }
    }

    // Collect candidate positions: dead-end floor tiles (exactly 1 cardinal floor neighbor)
    // Must be reachable, far from entrance (>=15) and far from crystal wall (>=10)
    const pillarCandidates: { x: number; y: number; dist: number }[] = [];
    for (let py = 1; py < height - 1; py++) {
      for (let px = 1; px < width - 1; px++) {
        if (map[py][px] !== 0) continue;
        if (!reachable.has(`${px},${py}`)) continue;
        // Dead end check: exactly 1 cardinal floor neighbor
        let floorN = 0;
        for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nt = map[py + ddy]?.[px + ddx];
          if (nt !== undefined && nt !== 1 && nt !== 20) floorN++;
        }
        if (floorN !== 1) continue;
        const distFromEntrance = Math.abs(px - entranceX) + Math.abs(py - entranceY);
        if (distFromEntrance < 15) continue;
        // Check distance from crystal walls (min 10)
        const minWallDist = crystalWallPositions.length > 0
          ? Math.min(...crystalWallPositions.map(w => Math.abs(px - w.x) + Math.abs(py - w.y)))
          : 999;
        if (minWallDist < 10) continue;
        pillarCandidates.push({ x: px, y: py, dist: distFromEntrance });
      }
    }

    // If not enough dead ends found, relax to tiles with <=2 floor neighbors, dist >= 10 from entrance, >= 5 from walls
    if (pillarCandidates.length < pillarCount) {
      for (let py = 1; py < height - 1; py++) {
        for (let px = 1; px < width - 1; px++) {
          if (map[py][px] !== 0) continue;
          if (!reachable.has(`${px},${py}`)) continue;
          if (pillarCandidates.some(c => c.x === px && c.y === py)) continue;
          let floorN = 0;
          for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nt = map[py + ddy]?.[px + ddx];
            if (nt !== undefined && nt !== 1 && nt !== 20) floorN++;
          }
          if (floorN > 2) continue;
          const distFromEntrance = Math.abs(px - entranceX) + Math.abs(py - entranceY);
          if (distFromEntrance < 10) continue;
          const minWallDist = crystalWallPositions.length > 0
            ? Math.min(...crystalWallPositions.map(w => Math.abs(px - w.x) + Math.abs(py - w.y)))
            : 999;
          if (minWallDist < 5) continue;
          pillarCandidates.push({ x: px, y: py, dist: distFromEntrance });
        }
      }
    }

    // Sort by distance from entrance (farthest first)
    pillarCandidates.sort((a, b) => b.dist - a.dist);
    const MIN_PILLAR_DIST = 8;
    for (let ci = 0; ci < pillarCandidates.length && pillarPositions.length < pillarCount; ci++) {
      const cand = pillarCandidates[ci];
      const tooClose = pillarPositions.some(p =>
        Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) < MIN_PILLAR_DIST
      );
      if (!tooClose) {
        pillarPositions.push({ x: cand.x, y: cand.y, colorIdx: 0 }); // colorIdx assigned below
      }
    }

    // Fallback: if not enough spread positions, relax distance constraint
    if (pillarPositions.length < pillarCount) {
      const pillarStep = Math.floor(pillarCandidates.length / (pillarCount + 1));
      for (let pi = pillarPositions.length; pi < pillarCount && pillarCandidates.length > 0; pi++) {
        const idx = Math.min(pillarCandidates.length - 1, (pi + 1) * Math.max(1, pillarStep));
        const pos = pillarCandidates[idx];
        if (pos && !pillarPositions.some(p => p.x === pos.x && p.y === pos.y)) {
          pillarPositions.push({ x: pos.x, y: pos.y, colorIdx: 0 });
        }
      }
    }

    // Generate unique color sequence of pillarCount colors (indices 0-4, no duplicates)
    const availColors = [0, 1, 2, 3, 4]; // red, blue, green, yellow, purple
    // Shuffle available colors using seeded random
    for (let si = availColors.length - 1; si > 0; si--) {
      const sj = Math.floor(rand() * (si + 1));
      [availColors[si], availColors[sj]] = [availColors[sj], availColors[si]];
    }
    const colorSequence = availColors.slice(0, pillarCount);

    // Assign colors to pillars and place them on the map
    for (let pi = 0; pi < pillarPositions.length; pi++) {
      pillarPositions[pi].colorIdx = colorSequence[pi];
      map[pillarPositions[pi].y][pillarPositions[pi].x] = 23; // crystal pillar tile
    }

    // Generate correct activation sequence (shuffled order of pillar indices)
    const pillarSequence = pillarPositions.map((_, i) => i);
    for (let si = pillarSequence.length - 1; si > 0; si--) {
      const sj = Math.floor(rand() * (si + 1));
      [pillarSequence[si], pillarSequence[sj]] = [pillarSequence[sj], pillarSequence[si]];
    }

    // Build the color name sequence for the plaque hint
    const pillarSequenceColors = pillarSequence.map(idx => CRYSTAL_COLORS[pillarPositions[idx].colorIdx]);

    // Place plaque in a WALL tile near the crystal wall (floor 2+ only)
    if (floor >= 2) {
      let plaquePlaced = false;
      for (let py = 0; py < height && !plaquePlaced; py++) {
        for (let px = 0; px < width && !plaquePlaced; px++) {
          if (map[py][px] === 20) {
            // Search wall tiles within 3 tiles of crystal wall, on entrance side
            for (let ry = Math.max(1, py - 3); ry <= Math.min(height - 2, py + 3) && !plaquePlaced; ry++) {
              for (let rx = Math.max(1, px - 3); rx <= Math.min(width - 2, px + 3) && !plaquePlaced; rx++) {
                if (map[ry][rx] !== 1) continue; // must be wall
                const dE = Math.abs(rx - entranceX) + Math.abs(ry - entranceY);
                const dW = Math.abs(px - entranceX) + Math.abs(py - entranceY);
                if (dE >= dW) continue; // must be closer to entrance than wall
                // Must have adjacent floor tile (player can face it)
                let hasFloor = false;
                for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
                  const t = map[ry + dy]?.[rx + dx];
                  if (t === 0 || t === 2) { hasFloor = true; break; }
                }
                if (hasFloor) {
                  map[ry][rx] = 18;
                  plaquePlaced = true;
                }
              }
            }
          }
        }
      }
    }

    return { map, keyChests, pillarPositions, pillarSequence, pillarSequenceColors };
  }

  // ── Darkness-pulse mechanic: generate shadow patrol waypoints ──
  let patrolWaypoints: { x: number; y: number }[][] | undefined;
  if (mechanic === 'darkness-pulse') {
    patrolWaypoints = [];
    // Find corridor junction points (floor tiles with 3+ cardinal floor neighbors)
    const junctions: { x: number; y: number }[] = [];
    for (let jy = 2; jy < height - 2; jy++) {
      for (let jx = 2; jx < width - 2; jx++) {
        if (map[jy][jx] !== 0) continue;
        let floorN = 0;
        for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nt = map[jy + ddy]?.[jx + ddx];
          if (nt !== undefined && nt !== 1) floorN++;
        }
        if (floorN >= 3) junctions.push({ x: jx, y: jy });
      }
    }
    // Shuffle junctions and pick up to 5, spaced at least 8 tiles apart
    for (let si = junctions.length - 1; si > 0; si--) {
      const sj = Math.floor(rand() * (si + 1));
      [junctions[si], junctions[sj]] = [junctions[sj], junctions[si]];
    }
    const patrolCount = Math.min(3 + floor, 5); // 4 on F1, 5 on F2+
    for (const junc of junctions) {
      if (patrolWaypoints.length >= patrolCount) break;
      // Must be far enough from entrance (>= 6 tiles)
      if (Math.abs(junc.x - entranceX) + Math.abs(junc.y - entranceY) < 6) continue;
      // Must be far from other patrols (>= 8 tiles)
      const tooClose = patrolWaypoints.some(pw =>
        Math.abs(pw[0].x - junc.x) + Math.abs(pw[0].y - junc.y) < 8
      );
      if (tooClose) continue;
      // Build a short waypoint path: walk in a random cardinal direction until hitting wall
      const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      // Shuffle dirs
      for (let di = dirs.length - 1; di > 0; di--) {
        const dj = Math.floor(rand() * (di + 1));
        [dirs[di], dirs[dj]] = [dirs[dj], dirs[di]];
      }
      const waypoints: { x: number; y: number }[] = [{ x: junc.x, y: junc.y }];
      // Walk up to 4 tiles in the first valid direction
      for (const [ddx, ddy] of dirs) {
        let cx = junc.x, cy = junc.y;
        let steps = 0;
        while (steps < 4) {
          const nx = cx + ddx, ny = cy + ddy;
          if (nx < 1 || nx >= width - 1 || ny < 1 || ny >= height - 1) break;
          if (map[ny][nx] === 1) break;
          cx = nx; cy = ny;
          steps++;
        }
        if (steps >= 2) {
          waypoints.push({ x: cx, y: cy });
          break;
        }
      }
      if (waypoints.length >= 2) {
        patrolWaypoints.push(waypoints);
      }
    }
    // Fallback: if < 3 patrols from junctions, use random floor tiles
    if (patrolWaypoints.length < 3) {
      const floorTiles: { x: number; y: number }[] = [];
      for (let fy = 2; fy < height - 2; fy++) {
        for (let fx = 2; fx < width - 2; fx++) {
          if (map[fy][fx] === 0 && Math.abs(fx - entranceX) + Math.abs(fy - entranceY) >= 8) {
            floorTiles.push({ x: fx, y: fy });
          }
        }
      }
      for (let si = floorTiles.length - 1; si > 0; si--) {
        const sj = Math.floor(rand() * (si + 1));
        [floorTiles[si], floorTiles[sj]] = [floorTiles[sj], floorTiles[si]];
      }
      for (const ft of floorTiles) {
        if (patrolWaypoints.length >= patrolCount) break;
        const tooClose = patrolWaypoints.some(pw =>
          Math.abs(pw[0].x - ft.x) + Math.abs(pw[0].y - ft.y) < 8
        );
        if (tooClose) continue;
        // Just use a single tile (patrol stays in place)
        const wp: { x: number; y: number }[] = [{ x: ft.x, y: ft.y }];
        // Try to find a neighbor floor tile for a short path
        for (const [ddx, ddy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = ft.x + ddx * 3, ny = ft.y + ddy * 3;
          if (nx >= 1 && nx < width - 1 && ny >= 1 && ny < height - 1 && map[ny][nx] !== 1) {
            wp.push({ x: nx, y: ny });
            break;
          }
        }
        patrolWaypoints.push(wp);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  //   SHADOW-PORTAL: divide floor into sections connected by portal pairs
  // ═══════════════════════════════════════════════════════════════════
  let portalPairs: { a: { x: number; y: number }; b: { x: number; y: number } }[] | undefined;
  if (mechanic === 'shadow-portal') {
    portalPairs = [];
    const TILE_PORTAL = 29;
    // Determine section count by floor: F1-F2=2 sections, F3-F4=3, F5-F6=4
    const sectionCount = floor <= 2 ? 2 : floor <= 4 ? 3 : 4;
    // Number of portal pairs = sectionCount (one correct chain + decoys)
    const totalPairs = sectionCount;

    // Find division points along the main corridor (30-50% spacing between each)
    const divisionPoints: number[] = []; // indices into mainPath
    for (let s = 1; s < sectionCount; s++) {
      const frac = s / sectionCount;
      const idx = Math.floor(mainPath.length * (frac * 0.6 + 0.2)); // range 20%-80% of path
      divisionPoints.push(Math.min(mainPath.length - 2, Math.max(2, idx)));
    }

    // Place walls across corridor at each division point
    const wallPositions: { x: number; y: number }[] = []; // center of each wall
    for (const dpIdx of divisionPoints) {
      const [wx, wy] = mainPath[dpIdx];
      wallPositions.push({ x: wx, y: wy });
      // Determine corridor direction at this point by looking at adjacent mainPath tiles
      const prevIdx = Math.max(0, dpIdx - 1);
      const nextIdx = Math.min(mainPath.length - 1, dpIdx + 1);
      const [px, py] = mainPath[prevIdx];
      const [nx, ny] = mainPath[nextIdx];
      const corridorHoriz = Math.abs(nx - px) > Math.abs(ny - py);

      // Place a 3-tile-wide wall perpendicular to corridor direction
      if (corridorHoriz) {
        // Corridor is horizontal → wall is vertical
        for (let dy = -1; dy <= 1; dy++) {
          const wallY = wy + dy;
          if (wallY > 0 && wallY < height - 1) {
            if (map[wallY][wx] === 0) map[wallY][wx] = 1;
          }
        }
      } else {
        // Corridor is vertical → wall is horizontal
        for (let dx = -1; dx <= 1; dx++) {
          const wallX = wx + dx;
          if (wallX > 0 && wallX < width - 1) {
            if (map[wy][wallX] === 0) map[wy][wallX] = 1;
          }
        }
      }
    }

    // Place portal pairs — one on each side of each wall
    // The "correct" chain connects section 0→1→2→...→(sectionCount-1)
    // Additional decoy portals lead back to earlier sections
    for (let wi = 0; wi < wallPositions.length; wi++) {
      const wall = wallPositions[wi];
      const dpIdx = divisionPoints[wi];
      const prevIdx = Math.max(0, dpIdx - 2);
      const nextIdx = Math.min(mainPath.length - 1, dpIdx + 2);

      // Find floor tiles on each side of the wall for portal placement
      // Side A: before the wall (entrance side)
      // Side B: after the wall (exit side)
      const findPortalSpot = (startIdx: number, searchDir: number): { x: number; y: number } | null => {
        // Search along mainPath from startIdx in searchDir for a floor tile near the wall
        for (let offset = 1; offset <= 6; offset++) {
          const si = startIdx + searchDir * offset;
          if (si < 0 || si >= mainPath.length) continue;
          const [sx, sy] = mainPath[si];
          if (sx > 1 && sx < width - 2 && sy > 1 && sy < height - 2 && map[sy][sx] === 0) {
            return { x: sx, y: sy };
          }
        }
        return null;
      };

      const sideA = findPortalSpot(dpIdx, -1);
      const sideB = findPortalSpot(dpIdx, 1);

      if (sideA && sideB) {
        // Place correct portal pair (A→B, forward direction)
        map[sideA.y][sideA.x] = TILE_PORTAL;
        map[sideB.y][sideB.x] = TILE_PORTAL;
        portalPairs.push({ a: sideA, b: sideB });
      }
    }

    // Add decoy portals for F3+ (lead back to earlier sections)
    if (sectionCount >= 3) {
      // Find floor tiles in later sections for decoy portal placement
      // Decoy portals teleport back to section 0 (near entrance)
      const entranceNearby = findNearestFloor(entranceX, entranceY);
      if (entranceNearby && divisionPoints.length >= 2) {
        // Place a decoy in the second section (between wall 1 and wall 2)
        const midIdx = Math.floor((divisionPoints[0] + divisionPoints[1]) / 2);
        if (midIdx < mainPath.length) {
          // Search for a floor tile near the midpoint but off the main path
          let decoySpot: { x: number; y: number } | null = null;
          for (const br of branches) {
            const dist = Math.abs(br.startX - mainPath[midIdx][0]) + Math.abs(br.startY - mainPath[midIdx][1]);
            if (dist < 8 && br.type === 'empty') {
              if (br.endX > 1 && br.endX < width - 2 && br.endY > 1 && br.endY < height - 2 && map[br.endY][br.endX] === 0) {
                decoySpot = { x: br.endX, y: br.endY };
                break;
              }
            }
          }
          if (!decoySpot) {
            // Fallback: use a tile near the mid-corridor
            for (let off = -3; off <= 3; off++) {
              const ci = midIdx + off;
              if (ci < 0 || ci >= mainPath.length) continue;
              const [cx, cy] = mainPath[ci];
              // Check perpendicular neighbors
              for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = cx + dx * 2, ny = cy + dy * 2;
                if (nx > 1 && nx < width - 2 && ny > 1 && ny < height - 2 && map[ny][nx] === 0) {
                  decoySpot = { x: nx, y: ny };
                  break;
                }
              }
              if (decoySpot) break;
            }
          }
          if (decoySpot) {
            // Decoy portal: in later section → teleports back near entrance
            const decoyTarget = { x: entranceNearby.x, y: entranceNearby.y };
            // Find a floor tile near entrance that isn't already a portal
            let decoyDest: { x: number; y: number } | null = null;
            for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
              const nx = decoyTarget.x + dx, ny = decoyTarget.y + dy;
              if (nx > 1 && nx < width - 2 && ny > 1 && ny < height - 2 && map[ny][nx] === 0) {
                decoyDest = { x: nx, y: ny };
                break;
              }
            }
            if (decoyDest) {
              map[decoySpot.y][decoySpot.x] = TILE_PORTAL;
              map[decoyDest.y][decoyDest.x] = TILE_PORTAL;
              portalPairs.push({ a: decoySpot, b: decoyDest });
            }
          }
        }
      }
    }

    // Helper: find nearest floor tile to a position
    function findNearestFloor(fx: number, fy: number): { x: number; y: number } | null {
      for (let r = 1; r <= 5; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = fx + dx, ny = fy + dy;
            if (nx > 1 && nx < width - 2 && ny > 1 && ny < height - 2 && map[ny][nx] === 0) {
              return { x: nx, y: ny };
            }
          }
        }
      }
      return null;
    }
  }

  // ── Mimic chests: Act 3+ dungeons ──
  // banditHideout: ALL visible regular chests are mimics; hidden-room chests are real treasure.
  // Other Act 3+ dungeons: 1 mimic per dungeon (deterministic floor). Acts 4-5: up to 2.
  let mimicChests: string[] | undefined;
  {
    const ACT3_MIMIC = new Set(['oasisDepths', 'desertTomb', 'scorchedRuins', 'banditHideout']);
    const ACT45_MIMIC = new Set([
      'emberMines', 'magmaTunnels', 'obsidianCavern', 'volcanicForge',
      'demonBarracks', 'voidRift', 'demonCastle',
      'stormreachIsles', 'frostfallPeaks', 'sunkenTempleIsle', 'twilightRealm',
    ]);

    // Compute all non-key visible chests
    const keySetForMimic = new Set(keyChests.map(k => `${k.x},${k.y}`));
    const regularChests: string[] = [];
    for (let fy = 0; fy < height; fy++) {
      for (let fx = 0; fx < width; fx++) {
        if (map[fy][fx] === 4) {
          const pos = `${fx},${fy}`;
          if (!keySetForMimic.has(pos)) regularChests.push(pos);
        }
      }
    }

    if (dungeonId === 'banditHideout') {
      // All visible regular chests are mimics — hidden room chests are spared
      const hiddenSet = new Set(hiddenRoomChests);
      const mimicable = regularChests.filter(pos => !hiddenSet.has(pos));
      if (mimicable.length > 0) mimicChests = mimicable;
    } else {
      const isAct3Mimic = dungeonId ? ACT3_MIMIC.has(dungeonId) : false;
      const isAct45Mimic = dungeonId ? ACT45_MIMIC.has(dungeonId) : false;
      const mimicFloorRoll = Math.floor(rand() * totalFloors) + 1;
      const mimicFloorRoll2 = Math.floor(rand() * totalFloors) + 1;
      const hasMimicThisFloor = (isAct3Mimic && floor === mimicFloorRoll) ||
        (isAct45Mimic && (floor === mimicFloorRoll || floor === mimicFloorRoll2));
      if (hasMimicThisFloor && regularChests.length > 0) {
        const pick = Math.floor(rand() * regularChests.length);
        mimicChests = [regularChests[pick]];
      }
    }
  }

  // ── Wind-tower mechanic: mark main corridor segments as wind corridors (tile 25) ──
  let windCorridorDir: { dx: number; dy: number } | undefined;
  if (mechanic === 'wind-tower') {
    // Wind direction: from exit toward entrance (pushes player backward)
    const rawDx = entranceX - exitX;
    const rawDy = entranceY - exitY;
    // Normalize to unit-ish direction (prefer axis-aligned)
    if (Math.abs(rawDx) >= Math.abs(rawDy)) {
      windCorridorDir = { dx: rawDx > 0 ? 1 : -1, dy: 0 };
    } else {
      windCorridorDir = { dx: 0, dy: rawDy > 0 ? 1 : -1 };
    }

    // Mark ~40-60% of main path tiles as wind corridor (tile 25), leaving safe alcoves every 3-4 tiles
    const windCoverage = 0.4 + rand() * 0.2; // 40-60%
    const totalMainTiles = mainPath.length;
    const windTileTarget = Math.floor(totalMainTiles * windCoverage);
    let windPlaced = 0;
    // Walk along main path, place wind tiles in runs of 3-5 with gaps of 1-2
    let runLength = 3 + Math.floor(rand() * 3); // 3-5 wind tiles
    let gapLength = 1 + Math.floor(rand() * 2); // 1-2 safe tiles
    let inRun = true;
    let counter = 0;

    for (let pi = 0; pi < mainPath.length && windPlaced < windTileTarget; pi++) {
      const [px, py] = mainPath[pi];
      if (inRun) {
        // Only convert regular floor tiles (0) to wind tiles (25)
        if (map[py]?.[px] === 0) {
          map[py][px] = 25;
          windPlaced++;
          // Also mark the adjacent tile for 2-wide corridors
          const dir = mainDirs[pi];
          if (dir === 'h' && py + 1 < height - 1 && map[py + 1]?.[px] === 0) {
            map[py + 1][px] = 25;
          } else if (dir === 'v' && px + 1 < width - 1 && map[py]?.[px + 1] === 0) {
            map[py][px + 1] = 25;
          }
        }
        counter++;
        if (counter >= runLength) {
          inRun = false;
          counter = 0;
          gapLength = 1 + Math.floor(rand() * 2);
        }
      } else {
        counter++;
        if (counter >= gapLength) {
          inRun = true;
          counter = 0;
          runLength = 3 + Math.floor(rand() * 3);
        }
      }
    }
  }

  // ── Bandit Hideout: spike traps (all floors) + tripwires (floor 3+) ──
  // Tile 30 = spike trap (visible, damages on step)
  // Tile 31 = tripwire  (nearly invisible, triggers poison gas on step, floor 3+ only)
  if (dungeonId === 'banditHideout') {
    // Collect floor tiles suitable for traps — must be avoidable (not blocking a single-file tube).
    // A tile is avoidable if there is at least one passable neighbor in BOTH horizontal and
    // vertical directions, meaning the tile is in a 2D accessible area so the player can route around.
    const PROTECTED_TRAP = new Set([6, 7, 9, 14, 15, 17, 30, 31]);
    const corridorCandidates: [number, number][] = [];
    for (let ty = 3; ty < height - 2; ty++) {
      for (let tx = 1; tx < width - 1; tx++) {
        if (map[ty][tx] !== 0) continue;
        const leftPass  = map[ty]?.[tx - 1] === 0;
        const rightPass = map[ty]?.[tx + 1] === 0;
        const upPass    = map[ty - 1]?.[tx] === 0;
        const downPass  = map[ty + 1]?.[tx] === 0;
        // Require passable tiles in BOTH axes so player always has a route around
        if ((leftPass || rightPass) && (upPass || downPass)) {
          corridorCandidates.push([tx, ty]);
        }
      }
    }
    const shuffledCandidates = shuffleArray([...corridorCandidates], rand);

    // Place 4-6 spike traps (tile 30) per floor
    const spikeCount = 4 + Math.floor(rand() * 3);
    let spikesPlaced = 0;
    for (const [tx, ty] of shuffledCandidates) {
      if (spikesPlaced >= spikeCount) break;
      if (!PROTECTED_TRAP.has(map[ty][tx]) && map[ty][tx] === 0) {
        map[ty][tx] = 30;
        spikesPlaced++;
      }
    }

    // Place 1-2 tripwires (tile 31) per floor, floor 3+ only
    // Tripwires span wall-to-wall across narrow horizontal corridors (invisible, must walk through)
    if (floor >= 3) {
      // Find narrow horizontal corridor segments: floor run flanked by walls left+right, ≤3 tiles wide
      type TripwireSpan = { y: number; xStart: number; xEnd: number };
      const narrowSpans: TripwireSpan[] = [];
      for (let ty = 3; ty < height - 3; ty++) {
        let tx = 1;
        while (tx < width - 1) {
          if (map[ty][tx] !== 0) { tx++; continue; }
          const runStart = tx;
          while (tx < width - 1 && map[ty][tx] === 0) tx++;
          const runEnd = tx - 1;
          const runWidth = runEnd - runStart + 1;
          if (runWidth >= 1 && runWidth <= 3) {
            const leftWall = (map[ty]?.[runStart - 1] ?? 1) !== 0;
            const rightWall = (map[ty]?.[runEnd + 1] ?? 1) !== 0;
            if (leftWall && rightWall) {
              // Confirm this is actually a traversable passage (floor above OR below)
              const hasPassAbove = Array.from({ length: runWidth }, (_, i) => map[ty - 1]?.[runStart + i] === 0).some(Boolean);
              const hasPassBelow = Array.from({ length: runWidth }, (_, i) => map[ty + 1]?.[runStart + i] === 0).some(Boolean);
              if (hasPassAbove || hasPassBelow) narrowSpans.push({ y: ty, xStart: runStart, xEnd: runEnd });
            }
          }
        }
      }
      const shuffledSpans = shuffleArray([...narrowSpans], rand);
      const wireCount = 1 + Math.floor(rand() * 2);
      let wiresPlaced = 0;
      for (const span of shuffledSpans) {
        if (wiresPlaced >= wireCount) break;
        // Don't place near entrance or boss tile
        if (Math.abs(span.y - entranceY) < 6) continue;
        let nearProtected = false;
        outer: for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const t = map[span.y + dy]?.[span.xStart + dx];
            if (t === 7 || t === 14 || t === 9) { nearProtected = true; break outer; }
          }
        }
        if (nearProtected) continue;
        // Check all tiles in span are still floor (not already a trap)
        const allFloor = Array.from({ length: span.xEnd - span.xStart + 1 }, (_, i) => map[span.y][span.xStart + i] === 0).every(Boolean);
        if (!allFloor) continue;
        // Place tripwire across the full span
        for (let x = span.xStart; x <= span.xEnd; x++) map[span.y][x] = 31;
        wiresPlaced++;
      }
    }

    // All floors: add 1-2 hidden side rooms (hidden wall + chest inside)
    // The key chest on the final floor is placed inside the boss's hidden room (see below)
    {
      // Find dead-end corridors (passable tiles with only 1 passable neighbor) for hidden room branching
      const deadEnds: [number, number][] = [];
      for (let ty = 3; ty < height - 3; ty++) {
        for (let tx = 3; tx < width - 3; tx++) {
          if (map[ty][tx] !== 0) continue;
          const passNeighbors = [[0,-1],[0,1],[-1,0],[1,0]].filter(([dx,dy]) => map[ty+dy]?.[tx+dx] === 0).length;
          if (passNeighbors === 1) deadEnds.push([tx, ty]);
        }
      }
      const shuffledDE = shuffleArray([...deadEnds], rand);
      const hiddenRoomCount = isFinalFloor ? 0 : 1; // final floor handled separately below
      let hiddenPlaced = 0;
      for (const [ex, ey] of shuffledDE) {
        if (hiddenPlaced >= hiddenRoomCount) break;
        if (Math.abs(ey - entranceY) < 8 || Math.abs(ex - entranceX) < 8) continue;
        // Carve a small hidden room (5x5) off the dead end
        const dirs: [number,number][] = [[0,-1],[0,1],[-1,0],[1,0]];
        const neighbor = dirs.find(([dx,dy]) => map[ey+dy]?.[ex+dx] === 0);
        if (!neighbor) continue;
        const [ndx, ndy] = neighbor;
        // Room center is 3 steps from dead end in opposite direction
        const roomCX = ex - ndx * 3, roomCY = ey - ndy * 3;
        if (roomCX < 5 || roomCX >= width - 5 || roomCY < 5 || roomCY >= height - 5) continue;
        // Check room area is all walls (not already carved)
        let allWalls = true;
        for (let ry = roomCY - 2; ry <= roomCY + 2; ry++) {
          for (let rx = roomCX - 2; rx <= roomCX + 2; rx++) {
            if (map[ry]?.[rx] !== 1) { allWalls = false; break; }
          }
          if (!allWalls) break;
        }
        if (!allWalls) continue;
        // Place hidden wall at dead end, carve room behind it
        map[ey][ex] = 17; // hidden wall
        for (let ry = roomCY - 1; ry <= roomCY + 1; ry++) {
          for (let rx = roomCX - 1; rx <= roomCX + 1; rx++) {
            map[ry][rx] = 0; // carved room
          }
        }
        // Place chest inside the hidden room
        map[roomCY][roomCX] = 9; // treasure chest
        hiddenRoomChests.push(`${roomCX},${roomCY}`);
        hiddenPlaced++;
      }
    }

    // Final floor: hide boss path behind a hidden wall (tile 17)
    if (isFinalFloor) {
      let bossX = -1, bossY = -1;
      outer17: for (let by2 = 0; by2 < height; by2++) {
        for (let bx2 = 0; bx2 < width; bx2++) {
          if (map[by2][bx2] === 7) { bossX = bx2; bossY = by2; break outer17; }
        }
      }
      if (bossX >= 0) {
        // BFS from entrance to boss — trace the shortest path
        const vis17 = new Set<string>();
        const par17 = new Map<string, string>();
        const q17: [number, number][] = [[entranceX, entranceY]];
        vis17.add(`${entranceX},${entranceY}`);
        const bossKey17 = `${bossX},${bossY}`;
        let found17 = false;
        bfsOuter: while (q17.length > 0) {
          const [cx, cy] = q17.shift()!;
          for (const [ddx, ddy] of [[0,-1],[0,1],[-1,0],[1,0]] as [number,number][]) {
            const nx = cx+ddx, ny = cy+ddy;
            if (nx<0||nx>=width||ny<0||ny>=height) continue;
            const k = `${nx},${ny}`;
            if (vis17.has(k)) continue;
            const t = map[ny][nx];
            if (t===1||t===5) continue; // walls / lava impassable
            vis17.add(k); par17.set(k, `${cx},${cy}`);
            if (k === bossKey17) { found17=true; break bfsOuter; }
            q17.push([nx,ny]);
          }
        }
        if (found17) {
          // Trace path from boss back to entrance
          const path17: [number, number][] = [];
          let cur17 = bossKey17;
          while (cur17 !== `${entranceX},${entranceY}`) {
            const [ppx, ppy] = cur17.split(',').map(Number);
            path17.push([ppx, ppy]);
            cur17 = par17.get(cur17)!;
          }
          path17.reverse(); // entrance → boss
          // Place hidden wall 5-8 tiles before the boss on the path
          const hwIdx = Math.max(0, path17.length - 7);
          const [hwx, hwy] = path17[hwIdx] ?? [-1, -1];
          if (hwx > 0 && hwy > 0 && map[hwy][hwx] === 0) {
            map[hwy][hwx] = 17;
          }
        }
      }
    }
  }

  return { map, keyChests, hiddenRoomChests, patrolWaypoints, mimicChests, windCorridorDir, portalPairs };
}

function carveLCorridor(
  map: number[][],
  x1: number, y1: number,
  x2: number, y2: number,
  rand: () => number
): void {
  const height = map.length;
  const width = map[0].length;

  const carve2 = (px: number, py: number, horiz: boolean) => {
    if (px > 0 && px < width - 1 && py > 0 && py < height - 1 && map[py][px] === 1) {
      map[py][px] = 0;
    }
    if (horiz) {
      const py2 = py + 1;
      if (px > 0 && px < width - 1 && py2 > 0 && py2 < height - 1 && map[py2][px] === 1) {
        map[py2][px] = 0;
      }
    } else {
      const px2 = px + 1;
      if (px2 > 0 && px2 < width - 1 && py > 0 && py < height - 1 && map[py][px2] === 1) {
        map[py][px2] = 0;
      }
    }
  };

  const horizFirst = rand() > 0.5;

  let cx = x1, cy = y1;

  if (horizFirst) {
    while (cx !== x2) {
      carve2(cx, cy, true);
      cx += cx < x2 ? 1 : -1;
    }
    while (cy !== y2) {
      carve2(cx, cy, false);
      cy += cy < y2 ? 1 : -1;
    }
  } else {
    while (cy !== y2) {
      carve2(cx, cy, false);
      cy += cy < y2 ? 1 : -1;
    }
    while (cx !== x2) {
      carve2(cx, cy, true);
      cx += cx < x2 ? 1 : -1;
    }
  }
  carve2(cx, cy, true);
}

function shuffleArray<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
