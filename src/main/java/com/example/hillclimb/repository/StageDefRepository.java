package com.example.hillclimb.repository;

import com.example.hillclimb.entity.StageDef;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface StageDefRepository extends JpaRepository<StageDef, Long> {

    List<StageDef> findAllByOrderBySortOrderAsc();

    Optional<StageDef> findByCode(String code);
}
