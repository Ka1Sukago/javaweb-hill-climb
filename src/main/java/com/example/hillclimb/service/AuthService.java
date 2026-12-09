package com.example.hillclimb.service;

import com.example.hillclimb.common.BizException;
import com.example.hillclimb.dto.RegisterRequest;
import com.example.hillclimb.dto.UserView;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.UserVehicle;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.UserVehicleRepository;
import com.example.hillclimb.util.PasswordUtil;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
public class AuthService {

    /** 新用户初始金币，够买一辆中档车或做几次升级。 */
    private static final int STARTER_COINS = 500;
    private static final String STARTER_VEHICLE = "jeep";

    private final AppUserRepository userRepository;
    private final UserVehicleRepository userVehicleRepository;
    private final UserProfileService profileService;

    public AuthService(AppUserRepository userRepository,
                       UserVehicleRepository userVehicleRepository,
                       UserProfileService profileService) {
        this.userRepository = userRepository;
        this.userVehicleRepository = userVehicleRepository;
        this.profileService = profileService;
    }

    @Transactional
    public UserView register(RegisterRequest request) {
        String username = request.username().trim();
        if (userRepository.existsByUsername(username)) {
            throw BizException.conflict("用户名已被占用");
        }

        String salt = PasswordUtil.newSalt();
        AppUser user = new AppUser();
        user.setUsername(username);
        user.setSalt(salt);
        user.setPasswordHash(PasswordUtil.hash(salt, request.password()));
        user.setNickname(nicknameOf(request.nickname(), username));
        user.setCoins(STARTER_COINS);
        user.setTotalDistance(0);
        user.setCreatedAt(LocalDateTime.now());
        userRepository.save(user);

        // 新用户默认拥有入门车，车库不会是空的
        userVehicleRepository.save(new UserVehicle(user.getId(), STARTER_VEHICLE, true));

        return profileService.build(user);
    }

    public AppUser authenticate(String username, String password) {
        AppUser user = userRepository.findByUsername(username.trim())
                .orElseThrow(() -> BizException.unauthorized("用户名或密码错误"));
        if (!PasswordUtil.matches(user.getSalt(), password, user.getPasswordHash())) {
            throw BizException.unauthorized("用户名或密码错误");
        }
        return user;
    }

    public UserView profile(Long userId) {
        return profileService.build(userRepository.findById(userId)
                .orElseThrow(() -> BizException.notFound("用户不存在")));
    }

    private String nicknameOf(String nickname, String fallback) {
        if (nickname == null || nickname.isBlank()) {
            return fallback;
        }
        return nickname.trim();
    }
}
