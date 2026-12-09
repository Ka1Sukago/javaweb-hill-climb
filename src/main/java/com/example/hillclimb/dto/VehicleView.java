package com.example.hillclimb.dto;

import java.util.Map;

public record VehicleView(
        String code,
        String name,
        String description,
        int price,
        boolean owned,
        boolean trialAvailable,
        int maxLevel,
        Map<String, Integer> levels,
        VehicleStats stats,
        Map<String, Integer> upgradeCosts
) {
}
