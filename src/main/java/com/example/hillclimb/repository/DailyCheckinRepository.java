package com.example.hillclimb.repository;

import com.example.hillclimb.entity.DailyCheckin;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Optional;

public interface DailyCheckinRepository extends JpaRepository<DailyCheckin, Long> {

    Optional<DailyCheckin> findByUserIdAndCheckinDate(Long userId, LocalDate checkinDate);

    boolean existsByUserIdAndCheckinDate(Long userId, LocalDate checkinDate);
}
