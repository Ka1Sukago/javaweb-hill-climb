-- ============================================================
-- 登山赛车 · 表结构（H2）
-- 所有语句幂等，服务每次启动都会执行一遍，不会重复建表。
-- ============================================================

-- 用户
CREATE TABLE IF NOT EXISTS app_user (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    username       VARCHAR(32)  NOT NULL,
    password_hash  VARCHAR(64)  NOT NULL,
    salt           VARCHAR(32)  NOT NULL,
    nickname       VARCHAR(32)  NOT NULL,
    coins          BIGINT       NOT NULL DEFAULT 0,
    total_distance DOUBLE       NOT NULL DEFAULT 0,
    created_at     TIMESTAMP    NOT NULL,
    version        BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uk_app_user_username UNIQUE (username)
);

-- 车辆字典（静态数据，由 data.sql 初始化）
CREATE TABLE IF NOT EXISTS vehicle_def (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    code           VARCHAR(32)  NOT NULL,
    name           VARCHAR(32)  NOT NULL,
    description    VARCHAR(200),
    price          INT          NOT NULL DEFAULT 0,
    base_torque    DOUBLE       NOT NULL,
    base_grip      DOUBLE       NOT NULL,
    base_max_speed DOUBLE       NOT NULL,
    sort_order     INT          NOT NULL DEFAULT 0,
    CONSTRAINT uk_vehicle_code UNIQUE (code)
);

-- 玩家车库：一个玩家对一辆车的拥有与升级情况
CREATE TABLE IF NOT EXISTS user_vehicle (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id       BIGINT      NOT NULL,
    vehicle_code  VARCHAR(32) NOT NULL,
    engine_lv     INT         NOT NULL DEFAULT 1,
    suspension_lv INT         NOT NULL DEFAULT 1,
    tire_lv       INT         NOT NULL DEFAULT 1,
    unlocked      BOOLEAN     NOT NULL DEFAULT FALSE,
    last_trial_date DATE,
    CONSTRAINT uk_user_vehicle UNIQUE (user_id, vehicle_code),
    CONSTRAINT fk_uv_user FOREIGN KEY (user_id) REFERENCES app_user (id)
);
ALTER TABLE user_vehicle ADD COLUMN IF NOT EXISTS last_trial_date DATE;
CREATE INDEX IF NOT EXISTS idx_uv_user ON user_vehicle (user_id);

-- 关卡字典（含每张图的物理参数）
CREATE TABLE IF NOT EXISTS stage_def (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(32) NOT NULL,
    name        VARCHAR(32) NOT NULL,
    difficulty  INT         NOT NULL DEFAULT 1,
    seed_base   BIGINT      NOT NULL,
    multiplier  DOUBLE      NOT NULL DEFAULT 1,
    sort_order  INT         NOT NULL DEFAULT 0,
    gravity            DOUBLE      NOT NULL DEFAULT 9.8,
    grip               DOUBLE      NOT NULL DEFAULT 1,
    rolling_resistance DOUBLE      NOT NULL DEFAULT 0.02,
    roughness          DOUBLE      NOT NULL DEFAULT 1,
    fuel_burn          DOUBLE      NOT NULL DEFAULT 2,
    speed_tolerance    DOUBLE      NOT NULL DEFAULT 1.15,
    ground_texture     VARCHAR(32) NOT NULL DEFAULT 'hillside',
    CONSTRAINT uk_stage_code UNIQUE (code)
);
-- 老库升级用（新库执行到这里是空操作）
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS gravity DOUBLE NOT NULL DEFAULT 9.8;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS grip DOUBLE NOT NULL DEFAULT 1;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS rolling_resistance DOUBLE NOT NULL DEFAULT 0.02;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS roughness DOUBLE NOT NULL DEFAULT 1;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS fuel_burn DOUBLE NOT NULL DEFAULT 2;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS speed_tolerance DOUBLE NOT NULL DEFAULT 1.15;
ALTER TABLE stage_def ADD COLUMN IF NOT EXISTS ground_texture VARCHAR(32) NOT NULL DEFAULT 'hillside';

-- 单局记录：开局时插入 RUNNING，结算时改成 SETTLED / SUSPICIOUS
CREATE TABLE IF NOT EXISTS run_record (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id       BIGINT      NOT NULL,
    stage_code    VARCHAR(32) NOT NULL,
    vehicle_code  VARCHAR(32) NOT NULL,
    seed          BIGINT      NOT NULL,
    distance      DOUBLE      NOT NULL DEFAULT 0,
    coins         INT         NOT NULL DEFAULT 0,
    duration_ms   BIGINT      NOT NULL DEFAULT 0,
    reward        INT         NOT NULL DEFAULT 0,
    air_time_ms   BIGINT      NOT NULL DEFAULT 0,
    flips         INT         NOT NULL DEFAULT 0,
    status        VARCHAR(16) NOT NULL,
    reject_reason VARCHAR(120),
    started_at    TIMESTAMP   NOT NULL,
    finished_at   TIMESTAMP,
    CONSTRAINT fk_run_user FOREIGN KEY (user_id) REFERENCES app_user (id)
);
CREATE INDEX IF NOT EXISTS idx_run_stage ON run_record (stage_code, status, distance);
CREATE INDEX IF NOT EXISTS idx_run_user ON run_record (user_id);
ALTER TABLE run_record ADD COLUMN IF NOT EXISTS air_time_ms BIGINT NOT NULL DEFAULT 0;
ALTER TABLE run_record ADD COLUMN IF NOT EXISTS flips INT NOT NULL DEFAULT 0;

-- 幽灵车轨迹（只存每个人的最佳纪录，每个 run 至多一条）
CREATE TABLE IF NOT EXISTS run_replay (
    id      BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id  BIGINT NOT NULL,
    samples CLOB   NOT NULL,
    CONSTRAINT uk_replay_run UNIQUE (run_id),
    CONSTRAINT fk_replay_run FOREIGN KEY (run_id) REFERENCES run_record (id)
);

-- 每日签到
CREATE TABLE IF NOT EXISTS daily_checkin (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id      BIGINT NOT NULL,
    checkin_date DATE   NOT NULL,
    reward       INT    NOT NULL DEFAULT 0,
    CONSTRAINT uk_checkin UNIQUE (user_id, checkin_date)
);
