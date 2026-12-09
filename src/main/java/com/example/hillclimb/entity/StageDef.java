package com.example.hillclimb.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "stage_def")
public class StageDef {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "code", nullable = false, unique = true, length = 32)
    private String code;

    @Column(name = "name", nullable = false, length = 32)
    private String name;

    @Column(name = "difficulty", nullable = false)
    private int difficulty;

    @Column(name = "seed_base", nullable = false)
    private long seedBase;

    @Column(name = "multiplier", nullable = false)
    private double multiplier;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "gravity", nullable = false)
    private double gravity = 9.8;

    @Column(name = "grip", nullable = false)
    private double grip = 1;

    @Column(name = "rolling_resistance", nullable = false)
    private double rollingResistance = 0.02;

    @Column(name = "roughness", nullable = false)
    private double roughness = 1;

    /** 每秒耗油量：速度越快的图烧得越快。 */
    @Column(name = "fuel_burn", nullable = false)
    private double fuelBurn = 2;

    @Column(name = "speed_tolerance", nullable = false)
    private double speedTolerance = 1.15;

    @Column(name = "ground_texture", nullable = false, length = 32)
    private String groundTexture = "hillside";

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(int difficulty) {
        this.difficulty = difficulty;
    }

    public long getSeedBase() {
        return seedBase;
    }

    public void setSeedBase(long seedBase) {
        this.seedBase = seedBase;
    }

    public double getMultiplier() {
        return multiplier;
    }

    public void setMultiplier(double multiplier) {
        this.multiplier = multiplier;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }

    public double getGravity() {
        return gravity;
    }

    public void setGravity(double gravity) {
        this.gravity = gravity;
    }

    public double getGrip() {
        return grip;
    }

    public void setGrip(double grip) {
        this.grip = grip;
    }

    public double getRollingResistance() {
        return rollingResistance;
    }

    public void setRollingResistance(double rollingResistance) {
        this.rollingResistance = rollingResistance;
    }

    public double getRoughness() {
        return roughness;
    }

    public void setRoughness(double roughness) {
        this.roughness = roughness;
    }

    public double getFuelBurn() {
        return fuelBurn;
    }

    public void setFuelBurn(double fuelBurn) {
        this.fuelBurn = fuelBurn;
    }

    public double getSpeedTolerance() {
        return speedTolerance;
    }

    public void setSpeedTolerance(double speedTolerance) {
        this.speedTolerance = speedTolerance;
    }

    public String getGroundTexture() {
        return groundTexture;
    }

    public void setGroundTexture(String groundTexture) {
        this.groundTexture = groundTexture;
    }
}
