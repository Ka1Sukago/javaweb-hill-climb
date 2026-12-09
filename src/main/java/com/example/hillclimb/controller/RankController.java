package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.common.SessionKeys;
import com.example.hillclimb.dto.GhostView;
import com.example.hillclimb.dto.MyRankView;
import com.example.hillclimb.dto.RankRow;
import com.example.hillclimb.service.RankService;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/rank")
public class RankController {

    private final RankService rankService;

    public RankController(RankService rankService) {
        this.rankService = rankService;
    }

    @GetMapping("/{stage}")
    public ApiResponse<List<RankRow>> top(@PathVariable String stage,
                                          @RequestParam(defaultValue = "20") int limit) {
        return ApiResponse.ok(rankService.top(stage, limit));
    }

    @GetMapping("/{stage}/me")
    public ApiResponse<MyRankView> me(@PathVariable String stage, HttpSession session) {
        return ApiResponse.ok(rankService.myRank(SessionKeys.userId(session), stage));
    }

    /** 第 position 名玩家的轨迹，用于在游戏里播放幽灵车。 */
    @GetMapping("/{stage}/ghost/{position}")
    public ApiResponse<GhostView> ghost(@PathVariable String stage, @PathVariable int position) {
        return ApiResponse.ok(rankService.ghost(stage, position));
    }
}
