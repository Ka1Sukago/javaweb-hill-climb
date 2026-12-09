package com.example.hillclimb.dto;

public record RankRow(
        int rank,
        String nickname,
        double distance,
        String vehicleCode,
        long durationMs
) {
}
