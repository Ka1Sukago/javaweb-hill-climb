package com.example.hillclimb.dto;

/**
 * 一张地图的物理参数，开局时随 seed 一起下发。
 * 客户端照着这些数值搭物理世界，服务端用同样的数做反作弊校验。
 */
public record StagePhysics(
        double gravity,
        double grip,
        double rollingResistance,
        double roughness,
        double fuelBurn,
        double speedTolerance,
        String groundTexture
) {
}
