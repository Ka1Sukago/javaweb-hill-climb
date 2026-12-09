package com.example.hillclimb.service;

import com.example.hillclimb.common.BizException;
import com.example.hillclimb.dto.FinishRunRequest;
import com.example.hillclimb.dto.GhostView;
import com.example.hillclimb.dto.MyRankView;
import com.example.hillclimb.dto.RankRow;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.RunRecord;
import com.example.hillclimb.entity.RunReplay;
import com.example.hillclimb.entity.RunStatus;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.RunRecordRepository;
import com.example.hillclimb.repository.RunReplayRepository;
import com.example.hillclimb.repository.StageDefRepository;
import com.example.hillclimb.util.Num;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 排行榜与幽灵车。
 * 榜单按"每人最好成绩"排名，避免一个人刷满前 100 名。
 */
@Service
public class RankService {

    private final RunRecordRepository runRepository;
    private final AppUserRepository userRepository;
    private final RunReplayRepository replayRepository;
    private final StageDefRepository stageRepository;
    private final ObjectMapper objectMapper;

    public RankService(RunRecordRepository runRepository,
                       AppUserRepository userRepository,
                       RunReplayRepository replayRepository,
                       StageDefRepository stageRepository,
                       ObjectMapper objectMapper) {
        this.runRepository = runRepository;
        this.userRepository = userRepository;
        this.replayRepository = replayRepository;
        this.stageRepository = stageRepository;
        this.objectMapper = objectMapper;
    }

    public List<RankRow> top(String stageCode, int limit) {
        requireStage(stageCode);
        int size = Math.max(1, Math.min(limit, 100));
        List<RunRecord> runs = runRepository.findLeaderboard(stageCode, size);
        Map<Long, String> nicknames = nicknames(runs);

        List<RankRow> rows = new ArrayList<>(runs.size());
        for (int i = 0; i < runs.size(); i++) {
            RunRecord run = runs.get(i);
            rows.add(new RankRow(
                    i + 1,
                    nicknames.getOrDefault(run.getUserId(), "玩家"),
                    Num.round1(run.getDistance()),
                    run.getVehicleCode(),
                    run.getDurationMs()
            ));
        }
        return rows;
    }

    public MyRankView myRank(Long userId, String stageCode) {
        requireStage(stageCode);
        long total = runRepository.countPlayersOnStage(stageCode);
        Double best = runRepository.findBestDistance(userId, stageCode, RunStatus.SETTLED);
        if (best == null) {
            return new MyRankView(0, 0, total);
        }
        long better = runRepository.countPlayersBetterThan(stageCode, best);
        return new MyRankView((int) better + 1, Num.round1(best), total);
    }

    public GhostView ghost(String stageCode, int position) {
        requireStage(stageCode);
        int pos = Math.max(1, position);
        List<RunRecord> runs = runRepository.findLeaderboard(stageCode, pos);
        if (runs.size() < pos) {
            throw BizException.notFound("这个名次还没有成绩");
        }
        RunRecord run = runs.get(pos - 1);
        RunReplay replay = replayRepository.findByRunId(run.getId())
                .orElseThrow(() -> BizException.notFound("该名次还没有保存轨迹（成绩太早，当时还没有幽灵车功能）"));

        List<FinishRunRequest.Sample> samples;
        try {
            samples = objectMapper.readValue(replay.getSamples(), new TypeReference<List<FinishRunRequest.Sample>>() {
            });
        } catch (Exception e) {
            throw new IllegalStateException("轨迹解析失败", e);
        }

        String nickname = userRepository.findById(run.getUserId())
                .map(AppUser::getNickname)
                .orElse("玩家");
        return new GhostView(nickname, Num.round1(run.getDistance()), samples);
    }

    private Map<Long, String> nicknames(List<RunRecord> runs) {
        List<Long> ids = runs.stream().map(RunRecord::getUserId).distinct().toList();
        Map<Long, String> map = new HashMap<>();
        for (AppUser user : userRepository.findAllById(ids)) {
            map.put(user.getId(), user.getNickname());
        }
        return map;
    }

    private void requireStage(String stageCode) {
        stageRepository.findByCode(stageCode)
                .orElseThrow(() -> BizException.notFound("地图不存在：" + stageCode));
    }
}
