package com.example.hillclimb.dto;

import java.util.List;

/**
 * 结算请求。客户端上报自己这一局的成绩，服务端逐项校验后才发金币。
 *
 * airTimeMs / flips 用包装类型：老版本客户端不传这两个字段时也能解析，
 * 缺省按 0 处理（Jackson 3 对 record 里缺少的原始类型会直接报错）。
 */
public record FinishRunRequest(
        double distance,
        int coins,
        long durationMs,
        double maxSpeed,
        Long airTimeMs,
        Integer flips,
        List<Sample> samples
) {

    public long airTimeOrZero() {
        return airTimeMs == null ? 0L : airTimeMs;
    }

    public int flipsOrZero() {
        return flips == null ? 0 : flips;
    }

    /**
     * 幽灵车轨迹采样点：t=毫秒，x/y=世界坐标（米），a=车身角度。
     */
    public record Sample(long t, double x, double y, double a) {
    }
}
