/**
 * js/snow_wolf_animator.js
 * ============================================================================
 * Hệ thống điều khiển hoạt ảnh Sói Thần dải ngang 6 frame (1536×256 px PNG · 256×256 px/frame, góc nhìn 3/4)
 * Dùng chung 2 sprite sheet mới cho MỌI cấp độ (Lv 1–10) & biến thể (Thiện / Ác / Chibi / Tiến hóa):
 *  - assets/wolf_idle.png : đứng yên + dự phòng tạm cho mọi hành động chưa có sheet riêng
 *                           (Attack, Cast, Roar, Eat, Sleep, Work, Wonder, Sit, Petted, Slapped...)
 *  - assets/wolf_walk.png : di chuyển (lật ngang bằng scale(-1, 1) khi quay phải; ảnh gốc quay trái)
 * Tích hợp Proton.js (hào quang điện, tia sét polar, nổ tiến hóa) và Pathfinding.js (A*).
 * Xuất nhân logic thuần `WolfAnimCore` dùng chung cho `Creature` và unit test.
 */
(function (global) {
  "use strict";

  const SHEET_COLS = 6;
  const SHEET_ROWS = 1;
  const CELL_WIDTH = 256;
  const CELL_HEIGHT = 256;
  // Ảnh gốc quay sang TRÁI (-1); lật ngang khi facing === 1 (quay sang PHẢI)
  const SPRITE_DEFAULT_FACING = -1;
  const FOOT_ANCHOR_X = 124;
  const FOOT_ANCHOR_Y = 248;

  /** Thông số căn chân & chuẩn hóa chiều cao thực đo từ PNG gốc 1536×256 */
  const SHEET_META = {
    idle: {
      key: "wolf_idle",
      src: "assets/wolf_idle.png",
      cols: 6,
      rows: 1,
      cellW: 256,
      cellH: 256,
      anchorX: 115,
      anchorY: 250,
      visibleHeightRatio: 194 / 256,
      fps: 6.5,
      loop: true,
    },
    walk: {
      key: "wolf_walk",
      src: "assets/wolf_walk.png",
      cols: 6,
      rows: 1,
      cellW: 256,
      cellH: 256,
      anchorX: 124,
      anchorY: 247,
      visibleHeightRatio: 228 / 256,
      fps: 9.0,
      loop: true,
    },
  };

  const SIX_COLS = [0, 1, 2, 3, 4, 5];

  /**
   * Cấu hình hoạt ảnh thống nhất trên 2 dải ngang 6 frame (wolf_idle / wolf_walk).
   * Mọi hành động chưa có sprite riêng tạm trỏ dự phòng về `idle`.
   */
  const ANIMS = {
    idle:         { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    walk:         { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 9.0, loop: true,  idleCol: 0 },
    walk_down:    { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 9.0, loop: true,  idleCol: 0 },
    walk_up:      { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 9.0, loop: true,  idleCol: 0 },
    walk_right:   { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 9.0, loop: true,  idleCol: 0 },
    walk_left:    { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 9.0, loop: true,  idleCol: 0 },
    run:          { sheet: "walk", sheetKey: "wolf_walk", row: 0, cols: SIX_COLS, fps: 11.5, loop: true, idleCol: 0 },
    attack_down:  { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    attack_up:    { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    attack_right: { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    attack_left:  { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    wonder:       { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    roar:         { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 7.5, loop: true,  idleCol: 0 },
    eat:          { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    sleep:        { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 4.5, loop: true,  idleCol: 0 },
    work:         { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    sit:          { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.0, loop: true,  idleCol: 0 },
    cast:         { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 7.5, loop: true,  idleCol: 0 },
    slapped:      { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
    petted:       { sheet: "idle", sheetKey: "wolf_idle", row: 0, cols: SIX_COLS, fps: 6.5, loop: true,  idleCol: 0 },
  };

  /**
   * Chuẩn hóa Level về khoảng [1, 10] và giữ hàm tương thích mốc tiến hóa Lv 6 -> Lv 7.
   */
  function clampLevel(level) {
    const n = Number(level);
    if (!Number.isFinite(n)) return 1;
    return Math.max(1, Math.min(10, Math.round(n)));
  }

  function getSheetFormForLevel(level) {
    return clampLevel(level) >= 7 ? "twoLegged" : "fourLegged";
  }

  function didCrossEvolution(prevLevel, nextLevel) {
    return clampLevel(prevLevel) <= 6 && clampLevel(nextLevel) >= 7;
  }

  /**
   * Tính hướng di chuyển kèm trễ (hysteresis) để tránh rung lắc khi đi chéo gần 45 độ.
   */
  function resolveDirectionWithHysteresis(dx, dy, prevDir = "down", prevFacing = 1) {
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    let facing = prevFacing === -1 ? -1 : 1;
    let moveDir = prevDir || "down";

    if (adx < 3 && ady < 3) {
      return { moveDir, facing };
    }

    if (adx > 3 && (ady <= adx * 1.45 || adx > 16)) {
      if (dx > 0) facing = 1;
      else if (dx < 0) facing = -1;
    }

    const wasVertical = prevDir === "up" || prevDir === "down";
    const verticalThreshold = wasVertical ? 0.72 : 1.38;
    if (ady > 5 && ady > adx * verticalThreshold) {
      moveDir = dy > 0 ? "down" : "up";
    } else if (adx > 3) {
      moveDir = facing === -1 ? "left" : "right";
    }

    return { moveDir, facing };
  }

  /**
   * Bộ ánh xạ trạng thái sinh vật -> 2 sheet mới (`wolf_walk` khi di chuyển, `wolf_idle` cho đứng yên
   * và tạm dự phòng cho mọi hành động chưa có sprite riêng).
   */
  function resolveCreatureMasterAnim(state = {}) {
    const {
      actKey = null,
      aiState = "IDLE",
      islandActKey = null,
      isMoving = false,
      isCasting = false,
      isSleeping = false,
      isStunned = false,
      isCombatSprint = false,
    } = state;

    const isMeleeStrike = actKey === "wolf_attack_bite" || actKey === "wolf_fish_pounce";
    const isRoaringState =
      isCasting ||
      actKey === "wolf_roar_howl" ||
      actKey === "wolf_titan_burst" ||
      actKey === "wolf_cast_rain" ||
      actKey === "wolf_attack_lightning" ||
      aiState === "OVERSEER_ROAR";
    const isEating = actKey === "wolf_eat" || actKey === "wolf_feast";
    const isSleepingState = isSleeping || isStunned || actKey === "wolf_sleep";
    const isWorkingState =
      actKey === "wolf_build" ||
      actKey === "wolf_repair" ||
      actKey === "wolf_carry_work" ||
      (!isMoving &&
        (aiState === "HELP_BUILD" ||
          aiState === "HELP_STONE" ||
          aiState === "HELP_WOOD" ||
          aiState === "HELP_FARM" ||
          (aiState === "MOVE_TO_ISLAND_ACT" &&
            (islandActKey === "DIG_ORE_CRYSTAL" ||
              islandActKey === "REPAIR_BUILDING" ||
              islandActKey === "SCAVENGE_BEACH"))));
    const isWonderingState =
      actKey === "wolf_wonder" ||
      actKey === "wolf_teach" ||
      actKey === "wolf_happy_pet" ||
      actKey === "wolf_yawn_stretch" ||
      actKey === "wolf_hurt_shame" ||
      actKey === "wolf_idle_sit" ||
      (!isMoving &&
        (aiState === "THINKING" ||
          aiState === "WAITING_DECREE" ||
          aiState === "OBSERVE_VILLAGER"));

    const shouldWalk =
      isMoving &&
      !isMeleeStrike &&
      !isRoaringState &&
      !isEating &&
      !isSleepingState &&
      !isWorkingState &&
      !isWonderingState;

    const sheetName = shouldWalk ? "walk" : "idle";
    const meta = SHEET_META[sheetName];
    const fps = shouldWalk ? (isCombatSprint ? 11.5 : meta.fps) : isSleepingState ? 4.5 : meta.fps;

    return {
      animName: sheetName,
      sheetName,
      sheetKey: meta.key,
      row: 0,
      cols: SIX_COLS.slice(),
      fps,
      loop: true,
      isIdlePose: false,
      isOneShot: false,
      anchorRatioX: meta.anchorX / meta.cellW,
      anchorRatioY: meta.anchorY / meta.cellH,
      visibleHeightRatio: meta.visibleHeightRatio,
    };
  }

  /**
   * Action sheet 4x5 cũ đã được gỡ bỏ; trả về null để mọi hành động dùng chung `wolf_idle` / `wolf_walk`.
   */
  function resolveCreatureActionSheetAnim() {
    return null;
  }

  /**
   * Tính chỉ số khung hình (0 .. colsLength-1) hoàn toàn tất định, không giật ngược.
   */
  function selectFrameIndex({
    isIdlePose = false,
    isOneShot = false,
    animTimer = 0,
    actionTimer = null,
    actionDuration = null,
    colsLength = SHEET_COLS,
    fps = 6.5,
  }) {
    const len = Math.max(1, colsLength | 0);
    if (isIdlePose) return 0;

    if (isOneShot && Number.isFinite(actionTimer) && Number.isFinite(actionDuration) && actionDuration > 0) {
      const prog = Math.min(0.9999, Math.max(0, actionTimer / actionDuration));
      return Math.min(len - 1, Math.floor(prog * len));
    }

    const t = Math.max(0, Number.isFinite(animTimer) ? animTimer : 0);
    const rate = Math.max(0.1, Number.isFinite(fps) ? fps : 6.5);
    if (isOneShot) {
      return Math.min(len - 1, Math.floor(t * rate));
    }
    return Math.floor(t * rate) % len;
  }

  /**
   * Tính tọa độ cắt nguồn (sx, sy, sw, sh) chính xác trên dải ngang 6 frame (1536×256 px, 256×256/frame).
   */
  function computeSpriteSlice(sheetW, sheetH, col, row = 0, sheetName = "idle") {
    const meta = SHEET_META[sheetName] || SHEET_META.idle;
    const cols = meta.cols || SHEET_COLS;
    const rows = meta.rows || SHEET_ROWS;
    const w = Math.max(cols, Number(sheetW) || meta.cellW * cols);
    const h = Math.max(rows, Number(sheetH) || meta.cellH * rows);
    const sw = w / cols;
    const sh = h / rows;
    const safeCol = Math.max(0, Math.min(cols - 1, col | 0));
    const safeRow = Math.max(0, Math.min(rows - 1, row | 0));
    return {
      sx: safeCol * sw,
      sy: safeRow * sh,
      sw,
      sh,
      anchorRatioX: meta.anchorX / meta.cellW,
      anchorRatioY: meta.anchorY / meta.cellH,
      visibleHeightRatio: meta.visibleHeightRatio,
    };
  }

  /** Lấy hàm tạo Proton tương thích cả UMD (`window.Proton.default`) và global function */
  function resolveProtonConstructor(candidate = global.Proton) {
    if (typeof candidate === "function") return candidate;
    if (candidate && typeof candidate.default === "function") return candidate.default;
    return null;
  }

  function isImageReady(img) {
    if (!img) return false;
    if (typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement) {
      return img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
    }
    return (img.width || 0) > 0 && (img.height || 0) > 0;
  }

  /**
   * Lớp SnowWolfAnimator dùng cho Đấu trường Sói (snow_wolf_demo.html) và tích hợp độc lập.
   * Luôn dùng 2 sheet mới: `wolf_idle.png` (đứng yên / hành động dự phòng) và `wolf_walk.png` (di chuyển).
   */
  class SnowWolfAnimator {
    constructor(spriteSheet, options = {}) {
      this.idleImage = options.idleImage || options.fourLeggedImage || spriteSheet || null;
      this.walkImage = options.walkImage || options.twoLeggedImage || this.idleImage || null;
      this.spriteSheet = spriteSheet || this.idleImage || this.walkImage;

      this.level = clampLevel(options.level ?? 1);
      this.x = options.x ?? 480;
      this.y = options.y ?? 340;
      this.scale = options.scale ?? 0.6;
      this.displayWidth = options.displayWidth ?? Math.round(CELL_WIDTH * this.scale);
      this.displayHeight = options.displayHeight ?? Math.round(CELL_HEIGHT * this.scale);
      this.speed = options.speed ?? 190;

      // Trạng thái hoạt ảnh
      this.facing = "down";
      this.lastHorizontalFacing = 1; // 1 = quay phải (lật ngang), -1 = quay trái (ảnh gốc)
      this.currentAnim = "idle";
      this.frameIndex = 0;
      this.frameTimer = 0;
      this.isMoving = false;
      this.isAttacking = false;
      this.attackTimer = 0;
      this.attackDuration = 0.45;
      this.activeEmote = null;
      this.emoteTimer = 0;

      // Tiến hóa visual flash
      this.evolveFlashTimer = 0;
      this.onLevelChange = typeof options.onLevelChange === "function" ? options.onLevelChange : null;

      // Bàn phím
      this.keys = { up: false, down: false, left: false, right: false };

      // Pathfinding (PF.js)
      this.gridCols = options.gridCols ?? 20;
      this.gridRows = options.gridRows ?? 12;
      this.cellSize = options.cellSize ?? 48;
      this.obstacles = Array.isArray(options.obstacles) ? options.obstacles : [];
      this.pfGrid = null;
      this.pfFinder = null;
      this.path = [];
      this.pathIndex = 0;
      this._initPathfinding();

      // Proton.js VFX trên lớp phủ riêng
      this.fxCanvas = options.fxCanvas || null;
      this.proton = null;
      this.protonRenderer = null;
      this.roarEmitter = null;
      this.attackEmitter = null;
      this.evolveEmitter = null;
      if (this.fxCanvas) {
        this.initProton(this.fxCanvas);
      }
    }

    _initPathfinding() {
      const PF = global.PF;
      if (!PF || !PF.Grid || !PF.AStarFinder) return;
      this.pfGrid = new PF.Grid(this.gridCols, this.gridRows);
      for (const obs of this.obstacles) {
        if (obs && obs.col >= 0 && obs.col < this.gridCols && obs.row >= 0 && obs.row < this.gridRows) {
          this.pfGrid.setWalkableAt(obs.col, obs.row, false);
        }
      }
      this.pfFinder = new PF.AStarFinder({
        allowDiagonal: true,
        dontCrossCorners: true,
      });
    }

    setObstacles(obstacles = []) {
      this.obstacles = obstacles;
      this._initPathfinding();
    }

    moveToWorldPoint(targetX, targetY) {
      if (!this.pfGrid || !this.pfFinder || !global.PF) {
        this.path = [{ x: targetX, y: targetY }];
        this.pathIndex = 0;
        return true;
      }
      const startCol = Math.max(0, Math.min(this.gridCols - 1, Math.floor(this.x / this.cellSize)));
      const startRow = Math.max(0, Math.min(this.gridRows - 1, Math.floor(this.y / this.cellSize)));
      const endCol = Math.max(0, Math.min(this.gridCols - 1, Math.floor(targetX / this.cellSize)));
      const endRow = Math.max(0, Math.min(this.gridRows - 1, Math.floor(targetY / this.cellSize)));

      const gridClone = this.pfGrid.clone();
      if (!gridClone.isWalkableAt(endCol, endRow)) {
        return false;
      }

      const rawPath = this.pfFinder.findPath(startCol, startRow, endCol, endRow, gridClone);
      if (!rawPath || rawPath.length === 0) return false;

      const smooth =
        global.PF.Util && typeof global.PF.Util.smoothenPath === "function"
          ? global.PF.Util.smoothenPath(gridClone, rawPath)
          : rawPath;

      this.path = smooth.slice(1).map(([c, r]) => ({
        x: c * this.cellSize + this.cellSize * 0.5,
        y: r * this.cellSize + this.cellSize * 0.5,
      }));
      if (this.path.length > 0) {
        this.path[this.path.length - 1] = { x: targetX, y: targetY };
      } else {
        this.path = [{ x: targetX, y: targetY }];
      }
      this.pathIndex = 0;
      this.activeEmote = null;
      return true;
    }

    initProton(fxCanvas) {
      const ProtonLib = resolveProtonConstructor();
      if (!ProtonLib || !fxCanvas) return false;
      try {
        this.fxCanvas = fxCanvas;
        this.proton = new ProtonLib();

        const roarEm = new ProtonLib.Emitter();
        roarEm.rate = new ProtonLib.Rate(new ProtonLib.Span(5, 9), new ProtonLib.Span(0.03, 0.06));
        roarEm.addInitialize(new ProtonLib.Mass(1));
        roarEm.addInitialize(new ProtonLib.Radius(2.5, 5.5));
        roarEm.addInitialize(new ProtonLib.Life(0.28, 0.62));
        roarEm.addInitialize(new ProtonLib.Position(new ProtonLib.CircleZone(0, 0, 56)));
        roarEm.addBehaviour(new ProtonLib.Alpha(0.95, 0));
        roarEm.addBehaviour(new ProtonLib.Color("#7cf5ff", "#ffffff"));
        roarEm.addBehaviour(new ProtonLib.Scale(1.15, 0.25));
        roarEm.addBehaviour(new ProtonLib.RandomDrift(26, 26, 0.06));
        roarEm.p.x = this.x;
        roarEm.p.y = this.y - this.displayHeight * 0.45;
        this.proton.addEmitter(roarEm);
        this.roarEmitter = roarEm;

        const atkEm = new ProtonLib.Emitter();
        atkEm.rate = new ProtonLib.Rate(new ProtonLib.Span(18, 26), 0.02);
        atkEm.addInitialize(new ProtonLib.Mass(1));
        atkEm.addInitialize(new ProtonLib.Radius(2.5, 6));
        atkEm.addInitialize(new ProtonLib.Life(0.22, 0.45));
        this._attackVelocity = new ProtonLib.Velocity(new ProtonLib.Span(5, 11), new ProtonLib.Span(0, 30), "polar");
        atkEm.addInitialize(this._attackVelocity);
        atkEm.addBehaviour(new ProtonLib.Alpha(1, 0));
        atkEm.addBehaviour(new ProtonLib.Color(["#7cf5ff", "#ffe27a", "#ffffff"]));
        atkEm.addBehaviour(new ProtonLib.Scale(1.2, 0.15));
        atkEm.p.x = this.x;
        atkEm.p.y = this.y - this.displayHeight * 0.45;
        this.proton.addEmitter(atkEm);
        this.attackEmitter = atkEm;

        const evoEm = new ProtonLib.Emitter();
        evoEm.rate = new ProtonLib.Rate(new ProtonLib.Span(38, 52), 0.02);
        evoEm.addInitialize(new ProtonLib.Mass(1));
        evoEm.addInitialize(new ProtonLib.Radius(3.5, 8));
        evoEm.addInitialize(new ProtonLib.Life(0.45, 0.95));
        evoEm.addInitialize(new ProtonLib.Velocity(new ProtonLib.Span(3.5, 10.5), new ProtonLib.Span(0, 360), "polar"));
        evoEm.addBehaviour(new ProtonLib.Alpha(1, 0));
        evoEm.addBehaviour(new ProtonLib.Color(["#ffe880", "#7cf5ff", "#ffffff"]));
        evoEm.addBehaviour(new ProtonLib.Scale(1.4, 0.1));
        evoEm.addBehaviour(new ProtonLib.RandomDrift(18, 18, 0.08));
        evoEm.p.x = this.x;
        evoEm.p.y = this.y - this.displayHeight * 0.48;
        this.proton.addEmitter(evoEm);
        this.evolveEmitter = evoEm;

        this.protonRenderer = new ProtonLib.CanvasRenderer(fxCanvas);
        this.proton.addRenderer(this.protonRenderer);
        return true;
      } catch (err) {
        console.warn("[SnowWolfAnimator] Không thể khởi tạo Proton:", err);
        this.proton = null;
        return false;
      }
    }

    getActiveSheetName() {
      const def = ANIMS[this.currentAnim] || ANIMS.idle;
      return def.sheet === "walk" ? "walk" : "idle";
    }

    getActiveSpriteSheet() {
      const sheetName = this.getActiveSheetName();
      if (sheetName === "walk") {
        return isImageReady(this.walkImage)
          ? this.walkImage
          : isImageReady(this.idleImage)
          ? this.idleImage
          : this.spriteSheet;
      }
      return isImageReady(this.idleImage)
        ? this.idleImage
        : isImageReady(this.walkImage)
        ? this.walkImage
        : this.spriteSheet;
    }

    getLevelScaleMultiplier() {
      // Tạo khác biệt nhẹ giữa cấp thấp (nhỏ hơn) & tiến hóa Lv 7–10 trên cùng 2 sheet mới
      return 0.82 + ((this.level - 1) / 9) * 0.34;
    }

    getFormLabel() {
      return this.level >= 7 ? "Sói Tiến Hóa" : "Sói Cơ Bản";
    }

    setLevel(nextLevel) {
      const prevLevel = this.level;
      const clamped = clampLevel(nextLevel);
      if (clamped === prevLevel) return this.level;
      this.level = clamped;
      const activeCols = this._getActiveCols(this.currentAnim);
      if (this.frameIndex >= activeCols.length) {
        this.frameIndex = Math.max(0, activeCols.length - 1);
      }

      if (didCrossEvolution(prevLevel, clamped)) {
        this.evolveFlashTimer = 0.75;
        this.triggerEvolutionBurst();
      }
      if (this.onLevelChange) {
        this.onLevelChange(this.level, prevLevel, didCrossEvolution(prevLevel, clamped));
      }
      return this.level;
    }

    changeLevel(delta) {
      return this.setLevel(this.level + delta);
    }

    triggerEvolutionBurst() {
      if (!this.evolveEmitter) return;
      this.evolveEmitter.p.x = this.x;
      this.evolveEmitter.p.y = this.y - this.displayHeight * 0.45;
      this.evolveEmitter.emit("once");
    }

    _triggerAttackSparks() {
      if (!this.attackEmitter || !this._attackVelocity) return;
      let angleDeg = 180;
      let ox = 0;
      let oy = 0;
      if (this.facing === "up") {
        angleDeg = 0;
        oy = -22;
      } else if (this.facing === "right") {
        angleDeg = 90;
        ox = 26;
      } else if (this.facing === "down") {
        angleDeg = 180;
        oy = 16;
      } else if (this.facing === "left") {
        angleDeg = 270;
        ox = -26;
      }

      const ProtonLib = resolveProtonConstructor();
      if (ProtonLib && ProtonLib.Span) {
        if (typeof this._attackVelocity.reset === "function") {
          this._attackVelocity.reset(
            new ProtonLib.Span(5, 11),
            new ProtonLib.Span(angleDeg - 26, angleDeg + 26),
            "polar"
          );
        } else {
          this._attackVelocity.tha = new ProtonLib.Span(angleDeg - 26, angleDeg + 26);
        }
      }
      this.attackEmitter.p.x = this.x + ox;
      this.attackEmitter.p.y = this.y - this.displayHeight * 0.42 + oy;
      this.attackEmitter.emit("once");
    }

    setAnim(animName, resetFrame = true) {
      if (!ANIMS[animName]) return;
      if (this.currentAnim !== animName) {
        const prevSheet = this.getActiveSheetName();
        this.currentAnim = animName;
        const nextSheet = this.getActiveSheetName();
        if (resetFrame || prevSheet !== nextSheet) {
          this.frameIndex = 0;
          this.frameTimer = 0;
        }
      }
    }

    handleKeyDown(code) {
      if (code === "KeyW" || code === "ArrowUp") {
        this.keys.up = true;
        this.path = [];
      } else if (code === "KeyS" || code === "ArrowDown") {
        this.keys.down = true;
        this.path = [];
      } else if (code === "KeyA" || code === "ArrowLeft") {
        this.keys.left = true;
        this.path = [];
      } else if (code === "KeyD" || code === "ArrowRight") {
        this.keys.right = true;
        this.path = [];
      } else if (code === "Space") {
        this.attack();
      } else if (code === "Digit1") {
        this.triggerEmote("wonder");
      } else if (code === "Digit2") {
        this.triggerEmote("roar");
      } else if (code === "Digit3") {
        this.triggerEmote("eat");
      } else if (code === "Digit4") {
        this.triggerEmote("sleep");
      } else if (code === "Digit5") {
        this.triggerEmote("work");
      } else if (code === "Equal" || code === "NumpadAdd") {
        this.changeLevel(1);
      } else if (code === "Minus" || code === "NumpadSubtract") {
        this.changeLevel(-1);
      }
    }

    handleKeyUp(code) {
      if (code === "KeyW" || code === "ArrowUp") this.keys.up = false;
      else if (code === "KeyS" || code === "ArrowDown") this.keys.down = false;
      else if (code === "KeyA" || code === "ArrowLeft") this.keys.left = false;
      else if (code === "KeyD" || code === "ArrowRight") this.keys.right = false;
    }

    attack() {
      if (this.isAttacking) return;
      this.isAttacking = true;
      this.attackTimer = 0;
      this.activeEmote = null;
      this.path = [];
      // Tạm trỏ dự phòng về idle vì chưa có sprite Attack riêng
      this.setAnim(`attack_${this.facing}`, true);
      this._triggerAttackSparks();
    }

    triggerEmote(emoteName) {
      if (!ANIMS[emoteName] || this.isAttacking) return;
      this.path = [];
      if (this.activeEmote === emoteName) {
        this.activeEmote = null;
        this.setAnim("idle", true);
        return;
      }
      this.activeEmote = emoteName;
      this.setAnim(emoteName, true);
    }

    _getActiveCols(animName) {
      const def = ANIMS[animName] || ANIMS.idle;
      return def.cols;
    }

    update(deltaTime, bounds = null) {
      const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(deltaTime) ? deltaTime : 0.016));
      if (this.evolveFlashTimer > 0) {
        this.evolveFlashTimer = Math.max(0, this.evolveFlashTimer - dt);
      }

      let dx = 0;
      let dy = 0;
      if (this.keys.left) dx -= 1;
      if (this.keys.right) dx += 1;
      if (this.keys.up) dy -= 1;
      if (this.keys.down) dy += 1;

      if (this.isAttacking) {
        this.attackTimer += dt;
        if (this.attackTimer >= this.attackDuration) {
          this.isAttacking = false;
          this.attackTimer = 0;
          this.setAnim("idle", true);
        }
      } else if (dx !== 0 || dy !== 0) {
        this.activeEmote = null;
        this.isMoving = true;
        const len = Math.hypot(dx, dy);
        const vx = (dx / len) * this.speed;
        const vy = (dy / len) * this.speed;
        this.x += vx * dt;
        this.y += vy * dt;
        const dirRes = resolveDirectionWithHysteresis(vx, vy, this.facing, this.lastHorizontalFacing);
        this.facing = dirRes.moveDir;
        if (this.facing === "left" || this.facing === "right") {
          this.lastHorizontalFacing = this.facing === "left" ? -1 : 1;
        }
        this.setAnim(`walk_${this.facing}`, false);
      } else if (this.path.length > 0 && this.pathIndex < this.path.length) {
        const wp = this.path[this.pathIndex];
        const pdx = wp.x - this.x;
        const pdy = wp.y - this.y;
        const dist = Math.hypot(pdx, pdy);
        const step = this.speed * dt;
        if (dist <= Math.max(6, step)) {
          this.x = wp.x;
          this.y = wp.y;
          this.pathIndex += 1;
          if (this.pathIndex >= this.path.length) {
            this.path = [];
            this.pathIndex = 0;
            this.isMoving = false;
            this.setAnim("idle", false);
          }
        } else {
          this.activeEmote = null;
          this.isMoving = true;
          const vx = (pdx / dist) * this.speed;
          const vy = (pdy / dist) * this.speed;
          this.x += vx * dt;
          this.y += vy * dt;
          const dirRes = resolveDirectionWithHysteresis(vx, vy, this.facing, this.lastHorizontalFacing);
          this.facing = dirRes.moveDir;
          this.lastHorizontalFacing = dirRes.facing;
          this.setAnim(`walk_${this.facing}`, false);
        }
      } else {
        this.isMoving = false;
        if (!this.activeEmote) {
          this.setAnim("idle", false);
        }
      }

      if (bounds) {
        this.x = Math.max(bounds.minX, Math.min(bounds.maxX, this.x));
        this.y = Math.max(bounds.minY, Math.min(bounds.maxY, this.y));
      }

      // Chạy đủ 6 frame liên tục cho cả idle lẫn walk
      const def = ANIMS[this.currentAnim] || ANIMS.idle;
      const cols = this._getActiveCols(this.currentAnim);
      this.frameTimer += dt;
      const frameDuration = 1 / Math.max(1, def.fps);
      while (this.frameTimer >= frameDuration) {
        this.frameTimer -= frameDuration;
        this.frameIndex = (this.frameIndex + 1) % Math.max(1, cols.length);
      }

      if (this.roarEmitter) {
        this.roarEmitter.p.x = this.x;
        this.roarEmitter.p.y = this.y - this.displayHeight * 0.46;
        const shouldRoarEmit = this.currentAnim === "roar";
        if (shouldRoarEmit && !this._roarEmitting) {
          this.roarEmitter.emit();
          this._roarEmitting = true;
        } else if (!shouldRoarEmit && this._roarEmitting) {
          this.roarEmitter.stop();
          this._roarEmitting = false;
        }
      }
      if (this.proton) {
        this.proton.update(dt);
      }
    }

    draw(ctx) {
      const sheet = this.getActiveSpriteSheet();
      if (!isImageReady(sheet)) return;

      const sheetName = this.getActiveSheetName();
      const cols = this._getActiveCols(this.currentAnim);
      const safeIdx = Math.max(0, Math.min(cols.length - 1, this.frameIndex));
      const col = cols[safeIdx];
      const slice = computeSpriteSlice(
        sheet.naturalWidth || sheet.width,
        sheet.naturalHeight || sheet.height,
        col,
        0,
        sheetName
      );

      const lvScale = this.getLevelScaleMultiplier();
      const bodyH = Math.max(16, Math.round(this.displayHeight * lvScale));
      const cellDh = Math.round(bodyH / Math.max(0.2, slice.visibleHeightRatio));
      const cellDw = Math.round(cellDh * (slice.sw / Math.max(1, slice.sh)));
      const drawX = Math.round(-cellDw * slice.anchorRatioX);
      const drawY = Math.round(-cellDh * slice.anchorRatioY);
      // Sprite mới quay TRÁI (-1); lật ngang khi lastHorizontalFacing === 1 (quay PHẢI)
      const flipX = this.lastHorizontalFacing === 1 ? -1 : 1;

      ctx.save();
      ctx.fillStyle = "rgba(6, 14, 24, 0.42)";
      ctx.beginPath();
      ctx.ellipse(
        Math.round(this.x),
        Math.round(this.y),
        Math.round(bodyH * 0.36),
        Math.round(bodyH * 0.11),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.translate(Math.round(this.x), Math.round(this.y));
      if (flipX < 0) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, slice.sx, slice.sy, slice.sw, slice.sh, drawX, drawY, cellDw, cellDh);

      if (this.evolveFlashTimer > 0) {
        const alpha = Math.min(0.85, (this.evolveFlashTimer / 0.75) * 0.85);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha;
        ctx.drawImage(sheet, slice.sx, slice.sy, slice.sw, slice.sh, drawX, drawY, cellDw, cellDh);
      }
      ctx.restore();
    }
  }

  const WolfAnimCore = {
    SHEET_COLS,
    SHEET_ROWS,
    CELL_WIDTH,
    CELL_HEIGHT,
    SPRITE_DEFAULT_FACING,
    FOOT_ANCHOR_X,
    FOOT_ANCHOR_Y,
    SHEET_META,
    ANIMS,
    clampLevel,
    getSheetFormForLevel,
    didCrossEvolution,
    resolveDirectionWithHysteresis,
    resolveCreatureMasterAnim,
    resolveCreatureActionSheetAnim,
    selectFrameIndex,
    computeSpriteSlice,
    resolveProtonConstructor,
  };

  global.WolfAnimCore = WolfAnimCore;
  global.SnowWolfAnimator = SnowWolfAnimator;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { WolfAnimCore, SnowWolfAnimator };
  }
})(typeof window !== "undefined" ? window : globalThis);
