package com.example.hillclimb.service;

import com.example.hillclimb.common.BizException;
import com.example.hillclimb.dto.FinishRunRequest;
import com.example.hillclimb.dto.FinishRunView;
import com.example.hillclimb.dto.StartRunRequest;
import com.example.hillclimb.dto.StartRunView;
import com.example.hillclimb.dto.StagePhysics;
import com.example.hillclimb.dto.VehicleStats;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.RunRecord;
import com.example.hillclimb.entity.RunReplay;
import com.example.hillclimb.entity.RunStatus;
import com.example.hillclimb.entity.StageDef;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.RunRecordRepository;
import com.example.hillclimb.repository.RunReplayRepository;
import com.example.hillclimb.repository.StageDefRepository;
import com.example.hillclimb.util.Num;
import tools.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 一局游戏的服务端生命周期：开局（发 runId + seed）→ 结算（校验 + 发奖励）。
 *
 * 设计要点：
 * 1. seed 由服务端下发，地形由此确定，因此排行榜上所有人跑的是同一张图；
 * 2. 客户端上报的成绩必须过校验，发多少金币只由服务端算；
 * 3. 校验失败的成绩单独落库（SUSPICIOUS），不进排行榜，便于事后审计。
 */
@Service
public class RunService {

    /** 一局最长存续时间，超过就不允许结算了，防止攒着刷。 */
    private static final long MAX_RUN_AGE_MS = Duration.ofMinutes(15).toMillis();
    private static final long MIN_DURATION_MS = 3_000;
    private static final double MAX_DISTANCE_METERS = 6_000;
    private static final int MAX_SAMPLES = 2_000;
    private static final int MAX_REWARD = 50_000;
    /** 滞空奖励按 0.5 秒一跳结算，每跳 6 金币；翻转每圈 40 金币。 */
    private static final long AIR_TICK_MS = 500;
    private static final int AIR_TICK_COINS = 6;
    private static final int MAX_AIR_BONUS = 1_500;
    private static final int MAX_FLIP_BONUS = 1_500;
    private static final int FLIP_BONUS = 40;
    private static final Duration STALE_RUN_AGE = Duration.ofMinutes(30);

    private final RunRecordRepository runRepository;
    private final StageDefRepository stageRepository;
    private final AppUserRepository userRepository;
    private final RunReplayRepository replayRepository;
    private final GarageService garageService;
    private final RunAuditService auditService;
    private final ObjectMapper objectMapper;

    public RunService(RunRecordRepository runRepository,
                      StageDefRepository stageRepository,
                      AppUserRepository userRepository,
                      RunReplayRepository replayRepository,
                      GarageService garageService,
                      RunAuditService auditService,
                      ObjectMapper objectMapper) {
        this.runRepository = runRepository;
        this.stageRepository = stageRepository;
        this.userRepository = userRepository;
        this.replayRepository = replayRepository;
        this.garageService = garageService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public StartRunView start(Long userId, StartRunRequest request) {
        StageDef stage = stageRepository.findByCode(request.stageCode())
                .orElseThrow(() -> BizException.notFound("地图不存在：" + request.stageCode()));
        // 没有的车每天可以免费试驾一局，属性按 1 级算
        boolean trial = false;
        VehicleStats stats;
        if (garageService.isOwned(userId, request.vehicleCode())) {
            stats = garageService.statsFor(userId, request.vehicleCode());
        } else {
            stats = garageService.startTrial(userId, request.vehicleCode());
            trial = true;
        }

        abandonStaleRuns(userId);

        RunRecord run = new RunRecord();
        run.setUserId(userId);
        run.setStageCode(stage.getCode());
        run.setVehicleCode(request.vehicleCode());
        run.setSeed(stage.getSeedBase());
        run.setDistance(0);
        run.setCoins(0);
        run.setDurationMs(0);
        run.setReward(0);
        run.setStatus(RunStatus.RUNNING);
        run.setStartedAt(LocalDateTime.now());
        runRepository.save(run);

        return new StartRunView(
                run.getId(),
                run.getSeed(),
                stage.getCode(),
                stage.getName(),
                stage.getDifficulty(),
                stage.getMultiplier(),
                request.vehicleCode(),
                stats,
                new StagePhysics(
                        stage.getGravity(),
                        stage.getGrip(),
                        stage.getRollingResistance(),
                        stage.getRoughness(),
                        stage.getFuelBurn(),
                        stage.getSpeedTolerance(),
                        stage.getGroundTexture()
                ),
                trial
        );
    }

    @Transactional
    public FinishRunView finish(Long userId, Long runId, FinishRunRequest request) {
        RunRecord run = runRepository.findById(runId)
                .orElseThrow(() -> BizException.notFound("对局不存在：" + runId));
        if (!run.getUserId().equals(userId)) {
            throw BizException.forbidden("不能结算别人的对局");
        }
        // 幂等：一局只允许结算一次，重复提交直接拒绝
        if (run.getStatus() != RunStatus.RUNNING) {
            throw BizException.conflict("这一局已经结算过了");
        }

        long elapsedMs = Duration.between(run.getStartedAt(), LocalDateTime.now()).toMillis();
        VehicleStats stats = garageService.statsFor(userId, run.getVehicleCode());
        StageDef stage = stageRepository.findByCode(run.getStageCode())
                .orElseThrow(() -> BizException.notFound("地图不存在"));

        String rejectReason = validate(request, elapsedMs, stats, stage);
        if (rejectReason != null) {
            // 用独立事务落审计记录，保证主事务回滚后仍能查到这次伪造
            auditService.markSuspicious(runId, rejectReason);
            throw BizException.badRequest(rejectReason);
        }

        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> BizException.notFound("用户不存在"));

        double distance = Num.round1(request.distance());
        long airTicks = request.airTimeOrZero() / AIR_TICK_MS;
        int airBonus = (int) Math.min(MAX_AIR_BONUS, airTicks * AIR_TICK_COINS);
        int flipBonus = Math.min(MAX_FLIP_BONUS, Math.max(0, request.flipsOrZero()) * FLIP_BONUS);
        int reward = Math.min(MAX_REWARD,
                computeReward(distance, request.coins(), stage.getMultiplier()) + airBonus + flipBonus);
        Double bestBefore = runRepository.findBestDistance(userId, run.getStageCode(), RunStatus.SETTLED);
        boolean newBest = bestBefore == null || distance > bestBefore;

        run.setDistance(distance);
        run.setCoins(request.coins());
        run.setDurationMs(request.durationMs());
        run.setAirTimeMs(Math.max(0, request.airTimeOrZero()));
        run.setFlips(Math.max(0, request.flipsOrZero()));
        run.setReward(reward);
        run.setStatus(RunStatus.SETTLED);
        run.setRejectReason(null);
        run.setFinishedAt(LocalDateTime.now());
        runRepository.save(run);

        user.setCoins(user.getCoins() + reward);
        user.setTotalDistance(user.getTotalDistance() + distance);
        userRepository.save(user);

        if (newBest && request.samples() != null && !request.samples().isEmpty()) {
            saveReplay(run.getId(), request.samples());
        }

        int rank = (int) runRepository.countPlayersBetterThan(run.getStageCode(), distance) + 1;
        double best = newBest ? distance : bestBefore;

        return new FinishRunView(
                reward,
                user.getCoins(),
                newBest,
                distance,
                Num.round1(best),
                rank,
                run.getId(),
                airBonus,
                flipBonus,
                Math.max(0, request.airTimeOrZero()),
                Math.max(0, request.flipsOrZero())
        );
    }

    /**
     * 结算校验。返回 null 表示通过，否则返回拒绝原因。
     * 阈值都留了余量，正常玩家几乎不可能触发；伪造的"跑了 99999 米"一定会被拦。
     */
    private String validate(FinishRunRequest request, long elapsedMs, VehicleStats stats, StageDef stage) {
        if (elapsedMs > MAX_RUN_AGE_MS) {
            return "对局已超时（超过 15 分钟），本次成绩作废";
        }
        if (elapsedMs < 0) {
            return "对局时间异常";
        }
        if (request.durationMs() <= 0) {
            return "上报的时长无效";
        }
        if (request.durationMs() < MIN_DURATION_MS) {
            return "对局时间过短，无法结算";
        }
        if (request.durationMs() > elapsedMs + 3_000) {
            return "上报的时长与服务器记录不符";
        }
        if (request.distance() < 0 || request.distance() > MAX_DISTANCE_METERS) {
            return "距离超出地图上限";
        }
        // 低重力地图（月球）滑行和滞空都更久，容差按关卡配置放宽
        double theoretical = stats.maxSpeed() * (request.durationMs() / 1000.0)
                * stage.getSpeedTolerance() + 5;
        if (request.distance() > theoretical) {
            return String.format("距离超出车辆理论上限（%.0f 米）", theoretical);
        }
        if (request.coins() < 0 || request.coins() > request.distance() * 0.6 + 20) {
            return "金币数量与距离不匹配";
        }
        if (request.maxSpeed() > stats.maxSpeed() * 1.2 + 2) {
            return "最高速度超出车辆上限";
        }
        // 滞空不能超过总时长；翻转次数按每秒最多 2 圈留余量，防止瞎报
        if (request.airTimeOrZero() < 0 || request.airTimeOrZero() > request.durationMs()) {
            return "滞空时间与对局时长不符";
        }
        double maxFlips = request.airTimeOrZero() / 1000.0 * 2 + 2;
        if (request.flipsOrZero() < 0 || request.flipsOrZero() > maxFlips) {
            return "翻转次数异常";
        }
        return null;
    }

    private int computeReward(double distance, int coins, double multiplier) {
        double base = distance * 0.12;
        double coinBonus = coins * 1.5;
        int reward = (int) Math.floor((base + coinBonus) * multiplier);
        return Math.min(reward, MAX_REWARD);
    }

    private void saveReplay(Long runId, List<FinishRunRequest.Sample> samples) {
        List<FinishRunRequest.Sample> trimmed = samples.size() > MAX_SAMPLES
                ? samples.subList(0, MAX_SAMPLES)
                : samples;
        RunReplay replay = new RunReplay();
        replay.setRunId(runId);
        replay.setSamples(objectMapper.writeValueAsString(trimmed));
        replayRepository.save(replay);
    }

    /** 上次没跑完就退出的对局，超过 30 分钟自动作废，避免脏数据堆着。 */
    private void abandonStaleRuns(Long userId) {
        LocalDateTime threshold = LocalDateTime.now().minus(STALE_RUN_AGE);
        for (RunRecord stale : runRepository.findByUserIdAndStatus(userId, RunStatus.RUNNING)) {
            if (stale.getStartedAt().isBefore(threshold)) {
                stale.setStatus(RunStatus.ABANDONED);
                stale.setFinishedAt(LocalDateTime.now());
                runRepository.save(stale);
            }
        }
    }
}
