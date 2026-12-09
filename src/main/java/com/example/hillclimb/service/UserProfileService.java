package com.example.hillclimb.service;

import com.example.hillclimb.dto.UserView;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.RunStatus;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.DailyCheckinRepository;
import com.example.hillclimb.repository.RunRecordRepository;
import com.example.hillclimb.util.Num;
import org.springframework.stereotype.Service;

import java.time.LocalDate;

/**
 * 组装"我的主页"数据，登录、签到、结算后都要返回同一份结构，前端好处理。
 */
@Service
public class UserProfileService {

    private final AppUserRepository userRepository;
    private final RunRecordRepository runRecordRepository;
    private final DailyCheckinRepository checkinRepository;

    public UserProfileService(AppUserRepository userRepository,
                              RunRecordRepository runRecordRepository,
                              DailyCheckinRepository checkinRepository) {
        this.userRepository = userRepository;
        this.runRecordRepository = runRecordRepository;
        this.checkinRepository = checkinRepository;
    }

    public UserView build(AppUser user) {
        return build(user, LocalDate.now());
    }

    public UserView build(AppUser user, LocalDate today) {
        Double best = runRecordRepository.findBestDistanceAllStages(user.getId(), RunStatus.SETTLED);
        long runCount = runRecordRepository.countByUserIdAndStatus(user.getId(), RunStatus.SETTLED);
        boolean checkedIn = checkinRepository.existsByUserIdAndCheckinDate(user.getId(), today);
        return new UserView(
                user.getId(),
                user.getUsername(),
                user.getNickname(),
                user.getCoins(),
                Num.round1(user.getTotalDistance()),
                best == null ? 0 : Num.round1(best),
                runCount,
                checkedIn
        );
    }
}
