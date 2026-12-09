package com.example.hillclimb.dto;

/**
 * 车辆最终属性。前端物理引擎直接使用这些数字，所以它们必须由服务端算出来。
 */
public record VehicleStats(
        double torque,
        double grip,
        double maxSpeed,
        double suspension
) {
}
