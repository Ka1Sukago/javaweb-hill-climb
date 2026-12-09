package com.example.hillclimb.dto;

/**
 * 开局响应：runId 与 seed 都由服务端生成，客户端只能拿着它们去跑。
 * 同一张图的 seed 固定，因此所有人的地形完全一致，排行榜才有可比性。
 */
public record StartRunView(
        long runId,
        long seed,
        String stageCode,
        String stageName,
        int difficulty,
        double multiplier,
        String vehicleCode,
        VehicleStats stats,
        StagePhysics physics,
        boolean trial
) {
}
