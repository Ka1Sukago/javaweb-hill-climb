package com.example.hillclimb.dto;

public record UserView(
        Long id,
        String username,
        String nickname,
        long coins,
        double totalDistance,
        double bestDistance,
        long runCount,
        boolean checkedInToday
) {
}
