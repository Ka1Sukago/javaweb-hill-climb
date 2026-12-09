package com.example.hillclimb.service;

import com.example.hillclimb.entity.RunRecord;
import com.example.hillclimb.entity.RunStatus;
import com.example.hillclimb.repository.RunRecordRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

/**
 * 审计写入。用 REQUIRES_NEW 开一个独立事务，
 * 这样即使外层结算事务因为抛异常回滚，"这次作弊被拦下"的记录依然会留在库里。
 */
@Service
public class RunAuditService {

    private final RunRecordRepository runRepository;

    public RunAuditService(RunRecordRepository runRepository) {
        this.runRepository = runRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markSuspicious(Long runId, String reason) {
        runRepository.findById(runId).ifPresent(run -> {
            run.setStatus(RunStatus.SUSPICIOUS);
            run.setRejectReason(truncate(reason));
            run.setFinishedAt(LocalDateTime.now());
            runRepository.save(run);
        });
    }

    private String truncate(String reason) {
        if (reason == null) {
            return null;
        }
        return reason.length() > 120 ? reason.substring(0, 120) : reason;
    }

    /** 预留给后台审计页面用。 */
    public long countSuspicious(Long runId) {
        RunRecord run = runRepository.findById(runId).orElse(null);
        return run != null && run.getStatus() == RunStatus.SUSPICIOUS ? 1 : 0;
    }
}
