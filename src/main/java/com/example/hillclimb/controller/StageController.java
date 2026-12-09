package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.dto.StagePhysics;
import com.example.hillclimb.dto.StageView;
import com.example.hillclimb.repository.StageDefRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/stages")
public class StageController {

    private final StageDefRepository stageRepository;

    public StageController(StageDefRepository stageRepository) {
        this.stageRepository = stageRepository;
    }

    @GetMapping
    public ApiResponse<List<StageView>> stages() {
        return ApiResponse.ok(stageRepository.findAllByOrderBySortOrderAsc().stream()
                .map(stage -> new StageView(
                        stage.getCode(),
                        stage.getName(),
                        stage.getDifficulty(),
                        stage.getMultiplier(),
                        new StagePhysics(
                                stage.getGravity(),
                                stage.getGrip(),
                                stage.getRollingResistance(),
                                stage.getRoughness(),
                                stage.getFuelBurn(),
                                stage.getSpeedTolerance(),
                                stage.getGroundTexture()
                        )
                ))
                .toList());
    }
}
