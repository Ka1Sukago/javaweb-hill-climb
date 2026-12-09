package com.example.hillclimb.repository;

import com.example.hillclimb.entity.UserVehicle;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserVehicleRepository extends JpaRepository<UserVehicle, Long> {

    Optional<UserVehicle> findByUserIdAndVehicleCode(Long userId, String vehicleCode);

    List<UserVehicle> findByUserId(Long userId);
}
