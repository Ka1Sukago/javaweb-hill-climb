package com.example.hillclimb.repository;

import com.example.hillclimb.entity.RunReplay;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface RunReplayRepository extends JpaRepository<RunReplay, Long> {

    Optional<RunReplay> findByRunId(Long runId);
}
