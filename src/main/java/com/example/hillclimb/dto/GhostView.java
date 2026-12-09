package com.example.hillclimb.dto;

import java.util.List;

public record GhostView(
        String nickname,
        double distance,
        List<FinishRunRequest.Sample> samples
) {
}
