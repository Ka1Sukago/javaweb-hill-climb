package com.example.hillclimb.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "vehicle_def")
public class VehicleDef {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "code", nullable = false, unique = true, length = 32)
    private String code;

    @Column(name = "name", nullable = false, length = 32)
    private String name;

    @Column(name = "description", length = 200)
    private String description;

    @Column(name = "price", nullable = false)
    private int price;

    @Column(name = "base_torque", nullable = false)
    private double baseTorque;

    @Column(name = "base_grip", nullable = false)
    private double baseGrip;

    @Column(name = "base_max_speed", nullable = false)
    private double baseMaxSpeed;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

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

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public int getPrice() {
        return price;
    }

    public void setPrice(int price) {
        this.price = price;
    }

    public double getBaseTorque() {
        return baseTorque;
    }

    public void setBaseTorque(double baseTorque) {
        this.baseTorque = baseTorque;
    }

    public double getBaseGrip() {
        return baseGrip;
    }

    public void setBaseGrip(double baseGrip) {
        this.baseGrip = baseGrip;
    }

    public double getBaseMaxSpeed() {
        return baseMaxSpeed;
    }

    public void setBaseMaxSpeed(double baseMaxSpeed) {
        this.baseMaxSpeed = baseMaxSpeed;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }
}
