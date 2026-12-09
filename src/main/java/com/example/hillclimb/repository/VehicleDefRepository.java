package com.example.hillclimb.repository;

import com.example.hillclimb.entity.VehicleDef;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface VehicleDefRepository extends JpaRepository<VehicleDef, Long> {

    List<VehicleDef> findAllByOrderBySortOrderAsc();

    Optional<VehicleDef> findByCode(String code);
}
