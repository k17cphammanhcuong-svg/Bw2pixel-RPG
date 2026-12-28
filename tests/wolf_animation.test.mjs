import test from "node:test";
import assert from "node:assert/strict";
import "../js/snow_wolf_animator.js";

const WolfAnimCore = globalThis.WolfAnimCore;

test("WolfAnimCore matches 6x1 horizontal strip spec (1536x256 PNG, 256x256/frame, left-facing)", () => {
  assert.equal(WolfAnimCore.SHEET_COLS, 6);
  assert.equal(WolfAnimCore.SHEET_ROWS, 1);
  assert.equal(WolfAnimCore.CELL_WIDTH, 256);
  assert.equal(WolfAnimCore.CELL_HEIGHT, 256);
  assert.equal(WolfAnimCore.SPRITE_DEFAULT_FACING, -1);

  assert.equal(WolfAnimCore.SHEET_META.idle.key, "wolf_idle");
  assert.equal(WolfAnimCore.SHEET_META.idle.src, "assets/wolf_idle.png");
  assert.equal(WolfAnimCore.SHEET_META.idle.cols, 6);
  assert.equal(WolfAnimCore.SHEET_META.idle.rows, 1);

  assert.equal(WolfAnimCore.SHEET_META.walk.key, "wolf_walk");
  assert.equal(WolfAnimCore.SHEET_META.walk.src, "assets/wolf_walk.png");
  assert.equal(WolfAnimCore.SHEET_META.walk.cols, 6);
  assert.equal(WolfAnimCore.SHEET_META.walk.rows, 1);

  for (const [name, def] of Object.entries(WolfAnimCore.ANIMS)) {
    assert.equal(def.row, 0, `${name} row must be 0`);
    assert.deepEqual(def.cols, [0, 1, 2, 3, 4, 5], `${name} must use 6 frames`);
    assert.ok(def.sheetKey === "wolf_idle" || def.sheetKey === "wolf_walk", `${name} uses valid new sheet`);
  }
});

test("computeSpriteSlice slices 1536x256 into exact 256x256 frames and clamps indices", () => {
  const s0 = WolfAnimCore.computeSpriteSlice(1536, 256, 0, 0, "idle");
  assert.equal(s0.sx, 0);
  assert.equal(s0.sy, 0);
  assert.equal(s0.sw, 256);
  assert.equal(s0.sh, 256);

  const s3 = WolfAnimCore.computeSpriteSlice(1536, 256, 3, 0, "walk");
  assert.equal(s3.sx, 768);
  assert.equal(s3.sy, 0);
  assert.equal(s3.sw, 256);
  assert.equal(s3.sh, 256);

  const clampedHigh = WolfAnimCore.computeSpriteSlice(1536, 256, 99, 5, "walk");
  assert.equal(clampedHigh.sx, 5 * 256);
  assert.equal(clampedHigh.sy, 0);

  const clampedLow = WolfAnimCore.computeSpriteSlice(1536, 256, -3, -2, "idle");
  assert.equal(clampedLow.sx, 0);
  assert.equal(clampedLow.sy, 0);
});

test("Evolution levels Lv 1-6 and Lv 7-10 keep clamping and evolution detection", () => {
  assert.equal(WolfAnimCore.clampLevel(0), 1);
  assert.equal(WolfAnimCore.clampLevel(-5), 1);
  assert.equal(WolfAnimCore.clampLevel(15), 10);
  assert.equal(WolfAnimCore.clampLevel(NaN), 1);

  for (let lv = 1; lv <= 6; lv++) {
    assert.equal(WolfAnimCore.getSheetFormForLevel(lv), "fourLegged");
  }
  for (let lv = 7; lv <= 10; lv++) {
    assert.equal(WolfAnimCore.getSheetFormForLevel(lv), "twoLegged");
  }

  assert.equal(WolfAnimCore.didCrossEvolution(6, 7), true);
  assert.equal(WolfAnimCore.didCrossEvolution(5, 8), true);
  assert.equal(WolfAnimCore.didCrossEvolution(5, 6), false);
  assert.equal(WolfAnimCore.didCrossEvolution(7, 8), false);
  assert.equal(WolfAnimCore.didCrossEvolution(7, 6), false);
});

test("resolveDirectionWithHysteresis prevents diagonal jitter near 45 degrees", () => {
  const stayRight = WolfAnimCore.resolveDirectionWithHysteresis(10, 11, "right", 1);
  assert.equal(stayRight.moveDir, "right");
  assert.equal(stayRight.facing, 1);

  const switchDown = WolfAnimCore.resolveDirectionWithHysteresis(6, 18, "right", 1);
  assert.equal(switchDown.moveDir, "down");

  const stayDown = WolfAnimCore.resolveDirectionWithHysteresis(10, 9.5, "down", 1);
  assert.equal(stayDown.moveDir, "down");

  const tiny = WolfAnimCore.resolveDirectionWithHysteresis(-1.2, 1.5, "up", -1);
  assert.equal(tiny.moveDir, "up");
  assert.equal(tiny.facing, -1);
});

test("resolveCreatureMasterAnim maps movement to walk and falls back all unimplemented actions to idle", () => {
  const moving = WolfAnimCore.resolveCreatureMasterAnim({ isMoving: true, moveDir: "right", facing: 1 });
  assert.equal(moving.animName, "walk");
  assert.equal(moving.sheetKey, "wolf_walk");
  assert.deepEqual(moving.cols, [0, 1, 2, 3, 4, 5]);
  assert.equal(moving.isIdlePose, false);

  const sprint = WolfAnimCore.resolveCreatureMasterAnim({ isMoving: true, isCombatSprint: true });
  assert.equal(sprint.sheetKey, "wolf_walk");
  assert.ok(sprint.fps > moving.fps);

  const idle = WolfAnimCore.resolveCreatureMasterAnim({ isMoving: false });
  assert.equal(idle.animName, "idle");
  assert.equal(idle.sheetKey, "wolf_idle");
  assert.deepEqual(idle.cols, [0, 1, 2, 3, 4, 5]);

  // All actions without dedicated sheets safely fall back to wolf_idle
  const fallbackKeys = [
    "wolf_attack_bite",
    "wolf_fish_pounce",
    "wolf_cast_rain",
    "wolf_attack_lightning",
    "wolf_roar_howl",
    "wolf_titan_burst",
    "wolf_eat",
    "wolf_feast",
    "wolf_sleep",
    "wolf_build",
    "wolf_repair",
    "wolf_happy_pet",
    "wolf_hurt_shame",
    "wolf_idle_sit",
    "wolf_wonder",
  ];
  for (const actKey of fallbackKeys) {
    const res = WolfAnimCore.resolveCreatureMasterAnim({ actKey, isMoving: true });
    assert.equal(res.sheetKey, "wolf_idle", `${actKey} should fall back to wolf_idle`);
    assert.equal(res.animName, "idle", `${actKey} animName should be idle`);
  }

  // Legacy 4x5 action sheet resolver is disabled
  assert.equal(WolfAnimCore.resolveCreatureActionSheetAnim({ actKey: "wolf_idle_sit" }), null);
  assert.equal(WolfAnimCore.resolveCreatureActionSheetAnim({ slapFlash: 0.2 }), null);
  assert.equal(WolfAnimCore.resolveCreatureActionSheetAnim({ isCombatSprint: true, isMoving: true }), null);
});

test("selectFrameIndex cycles cleanly across 6 frames and handles one-shot clamping", () => {
  assert.equal(WolfAnimCore.selectFrameIndex({ isIdlePose: true, animTimer: 5, colsLength: 6, fps: 6 }), 0);
  assert.equal(WolfAnimCore.selectFrameIndex({ isOneShot: false, animTimer: 0.5, colsLength: 6, fps: 6 }), 3);
  assert.equal(WolfAnimCore.selectFrameIndex({ isOneShot: false, animTimer: 1.0, colsLength: 6, fps: 6 }), 0);
  assert.equal(
    WolfAnimCore.selectFrameIndex({ isOneShot: true, actionTimer: 0.99, actionDuration: 0.4, colsLength: 6 }),
    5
  );
});

test("resolveProtonConstructor handles direct constructor and UMD default export", () => {
  function FakeProton() {}
  assert.equal(WolfAnimCore.resolveProtonConstructor(FakeProton), FakeProton);
  assert.equal(WolfAnimCore.resolveProtonConstructor({ default: FakeProton }), FakeProton);
  assert.equal(WolfAnimCore.resolveProtonConstructor(null), null);
});

test("SnowWolfAnimator switches cleanly between idle and walk sheets and persists horizontal facing", () => {
  const SnowWolfAnimator = globalThis.SnowWolfAnimator;
  const fakeIdle = { width: 1536, height: 256, tag: "idle" };
  const fakeWalk = { width: 1536, height: 256, tag: "walk" };
  const wolf = new SnowWolfAnimator(fakeIdle, {
    idleImage: fakeIdle,
    walkImage: fakeWalk,
    level: 1,
    x: 200,
    y: 200,
  });

  assert.equal(wolf.getActiveSheetName(), "idle");
  assert.equal(wolf.getActiveSpriteSheet(), fakeIdle);

  // Move left -> uses walk sheet and lastHorizontalFacing = -1
  wolf.path = [{ x: 100, y: 200 }];
  wolf.pathIndex = 0;
  wolf.update(0.016);
  assert.equal(wolf.facing, "left");
  assert.equal(wolf.lastHorizontalFacing, -1);
  assert.equal(wolf.getActiveSheetName(), "walk");
  assert.equal(wolf.getActiveSpriteSheet(), fakeWalk);

  // Move right -> uses walk sheet and lastHorizontalFacing = 1
  wolf.path = [{ x: 300, y: 200 }];
  wolf.pathIndex = 0;
  wolf.update(0.016);
  assert.equal(wolf.facing, "right");
  assert.equal(wolf.lastHorizontalFacing, 1);
  assert.equal(wolf.getActiveSpriteSheet(), fakeWalk);

  // Attack falls back to idle sheet
  wolf.attack();
  assert.equal(wolf.getActiveSheetName(), "idle");
  assert.equal(wolf.getActiveSpriteSheet(), fakeIdle);

  // Evolution increases scale multiplier smoothly on the same 2 sheets
  const s1 = wolf.getLevelScaleMultiplier();
  wolf.setLevel(10);
  const s10 = wolf.getLevelScaleMultiplier();
  assert.ok(s10 > s1, "Level 10 scale multiplier should be greater than Level 1");
});
