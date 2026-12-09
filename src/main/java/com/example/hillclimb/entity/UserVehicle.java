package com.example.hillclimb.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDate;

@Entity
@Table(name = "user_vehicle")
public class UserVehicle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "vehicle_code", nullable = false, length = 32)
    private String vehicleCode;

    @Column(name = "engine_lv", nullable = false)
    private int engineLv = 1;

    @Column(name = "suspension_lv", nullable = false)
    private int suspensionLv = 1;

    @Column(name = "tire_lv", nullable = false)
    private int tireLv = 1;

    @Column(name = "unlocked", nullable = false)
    private boolean unlocked;

    /** 最近一次免费试用的日期，每天只能试用一次。 */
    @Column(name = "last_trial_date")
    private LocalDate lastTrialDate;

    public UserVehicle() {
    }

    public UserVehicle(Long userId, String vehicleCode, boolean unlocked) {
        this.userId = userId;
        this.vehicleCode = vehicleCode;
        this.unlocked = unlocked;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getUserId() {
        return userId;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
    }

    public String getVehicleCode() {
        return vehicleCode;
    }

    public void setVehicleCode(String vehicleCode) {
        this.vehicleCode = vehicleCode;
    }

    public int getEngineLv() {
        return engineLv;
    }

    public void setEngineLv(int engineLv) {
        this.engineLv = engineLv;
    }

    public int getSuspensionLv() {
        return suspensionLv;
    }

    public void setSuspensionLv(int suspensionLv) {
        this.suspensionLv = suspensionLv;
    }

    public int getTireLv() {
        return tireLv;
    }

    public void setTireLv(int tireLv) {
        this.tireLv = tireLv;
    }

    public boolean isUnlocked() {
        return unlocked;
    }

    public void setUnlocked(boolean unlocked) {
        this.unlocked = unlocked;
    }

    public LocalDate getLastTrialDate() {
        return lastTrialDate;
    }

    public void setLastTrialDate(LocalDate lastTrialDate) {
        this.lastTrialDate = lastTrialDate;
    }
}
