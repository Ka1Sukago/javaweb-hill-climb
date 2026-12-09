package com.example.hillclimb.dto;

public record FinishRunView(
        int reward,
        long coins,
        boolean newBest,
        double distance,
        double bestDistance,
        int rank,
        long runId,
        int airBonus,
        int flipBonus,
        long airTimeMs,
        int flips
) {
}
