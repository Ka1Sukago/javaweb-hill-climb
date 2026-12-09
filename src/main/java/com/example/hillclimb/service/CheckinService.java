package com.example.hillclimb.service;

import com.example.hillclimb.common.BizException;
import com.example.hillclimb.dto.CheckinView;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.DailyCheckin;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.DailyCheckinRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

@Service
public class CheckinService {

    private static final int DAILY_REWARD = 100;

    private final DailyCheckinRepository checkinRepository;
    private final AppUserRepository userRepository;

    public CheckinService(DailyCheckinRepository checkinRepository, AppUserRepository userRepository) {
        this.checkinRepository = checkinRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public CheckinView checkin(Long userId) {
        LocalDate today = LocalDate.now();
        if (checkinRepository.existsByUserIdAndCheckinDate(userId, today)) {
            throw BizException.conflict("今天已经签到过了");
        }

        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> BizException.notFound("用户不存在"));

        DailyCheckin record = new DailyCheckin();
        record.setUserId(userId);
        record.setCheckinDate(today);
        record.setReward(DAILY_REWARD);
        checkinRepository.save(record);

        user.setCoins(user.getCoins() + DAILY_REWARD);
        userRepository.save(user);

        return new CheckinView(true, DAILY_REWARD, user.getCoins());
    }

    public CheckinView status(Long userId) {
        boolean checkedIn = checkinRepository.existsByUserIdAndCheckinDate(userId, LocalDate.now());
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> BizException.notFound("用户不存在"));
        return new CheckinView(checkedIn, 0, user.getCoins());
    }
}
