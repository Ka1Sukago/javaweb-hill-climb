package com.example.hillclimb.entity;

/**
 * 单局记录的状态机：RUNNING（开局）→ SETTLED（通过校验）或 SUSPICIOUS（校验失败）。
 * 超时未结算的对局在下次开局时被标为 ABANDONED。
 */
public enum RunStatus {
    RUNNING,
    SETTLED,
    SUSPICIOUS,
    ABANDONED
}
