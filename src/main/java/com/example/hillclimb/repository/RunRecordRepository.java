package com.example.hillclimb.repository;

import com.example.hillclimb.entity.RunRecord;
import com.example.hillclimb.entity.RunStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface RunRecordRepository extends JpaRepository<RunRecord, Long> {

    /**
     * 排行榜：每个玩家只取他在这张图上的最高距离，再按距离倒序。
     * 用窗口函数在数据库侧去重，避免把同一个人刷榜的多次成绩都列出来。
     */
    @Query(value = """
            SELECT * FROM (
                SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.user_id ORDER BY r.distance DESC, r.id ASC) AS rn
                FROM run_record r
                WHERE r.stage_code = :stage AND r.status = 'SETTLED'
            ) t
            WHERE t.rn = 1
            ORDER BY t.distance DESC
            LIMIT :limit
            """, nativeQuery = true)
    List<RunRecord> findLeaderboard(@Param("stage") String stage, @Param("limit") int limit);

    /**
     * 比我的最好成绩更远的玩家数，我的名次 = 这个数 + 1。
     */
    @Query(value = """
            SELECT COUNT(DISTINCT user_id) FROM (
                SELECT user_id, MAX(distance) AS best
                FROM run_record
                WHERE stage_code = :stage AND status = 'SETTLED'
                GROUP BY user_id
            ) t
            WHERE t.best > :distance
            """, nativeQuery = true)
    long countPlayersBetterThan(@Param("stage") String stage, @Param("distance") double distance);

    @Query("select max(r.distance) from RunRecord r where r.userId = :userId and r.stageCode = :stage and r.status = :status")
    Double findBestDistance(@Param("userId") Long userId,
                            @Param("stage") String stage,
                            @Param("status") RunStatus status);

    @Query("select max(r.distance) from RunRecord r where r.userId = :userId and r.status = :status")
    Double findBestDistanceAllStages(@Param("userId") Long userId, @Param("status") RunStatus status);

    long countByUserIdAndStatus(Long userId, RunStatus status);

    List<RunRecord> findByUserIdAndStatus(Long userId, RunStatus status);

    @Query(value = """
            SELECT COUNT(DISTINCT user_id) FROM run_record
            WHERE stage_code = :stage AND status = 'SETTLED'
            """, nativeQuery = true)
    long countPlayersOnStage(@Param("stage") String stage);

    List<RunRecord> findTop20ByUserIdOrderByFinishedAtDesc(Long userId);
}
