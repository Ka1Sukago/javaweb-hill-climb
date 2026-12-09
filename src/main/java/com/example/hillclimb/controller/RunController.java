package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.common.SessionKeys;
import com.example.hillclimb.dto.FinishRunRequest;
import com.example.hillclimb.dto.FinishRunView;
import com.example.hillclimb.dto.StartRunRequest;
import com.example.hillclimb.dto.StartRunView;
import com.example.hillclimb.service.RunService;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/runs")
public class RunController {

    private final RunService runService;

    public RunController(RunService runService) {
        this.runService = runService;
    }

    /** 开局：返回 runId、地形种子和这辆车的最终属性。 */
    @PostMapping("/start")
    public ApiResponse<StartRunView> start(@RequestBody StartRunRequest request, HttpSession session) {
        return ApiResponse.ok(runService.start(SessionKeys.userId(session), request));
    }

    /** 结算：服务端校验成绩、发奖励，一局只能结算一次。 */
    @PostMapping("/{runId}/finish")
    public ApiResponse<FinishRunView> finish(@PathVariable Long runId,
                                             @RequestBody FinishRunRequest request,
                                             HttpSession session) {
        return ApiResponse.ok(runService.finish(SessionKeys.userId(session), runId, request));
    }
}
