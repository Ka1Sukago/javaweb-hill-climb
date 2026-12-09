package com.example.hillclimb.service;

import com.example.hillclimb.common.BizException;
import com.example.hillclimb.dto.VehicleStats;
import com.example.hillclimb.dto.VehicleView;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.entity.UserVehicle;
import com.example.hillclimb.entity.VehicleDef;
import com.example.hillclimb.repository.AppUserRepository;
import com.example.hillclimb.repository.UserVehicleRepository;
import com.example.hillclimb.repository.VehicleDefRepository;
import com.example.hillclimb.util.Num;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 车库：购车、升级、以及"最终属性"的计算。
 * 属性只在服务端算，前端拿到什么就渲染什么，改前端改不出更快的车。
 */
@Service
public class GarageService {

    public static final int MAX_LEVEL = 5;
    private static final int UPGRADE_BASE_COST = 150;
    private static final double UPGRADE_GROWTH = 1.55;
    private static final Set<String> PARTS = Set.of("engine", "suspension", "tire");

    private final VehicleDefRepository vehicleRepository;
    private final UserVehicleRepository userVehicleRepository;
    private final AppUserRepository userRepository;

    public GarageService(VehicleDefRepository vehicleRepository,
                         UserVehicleRepository userVehicleRepository,
                         AppUserRepository userRepository) {
        this.vehicleRepository = vehicleRepository;
        this.userVehicleRepository = userVehicleRepository;
        this.userRepository = userRepository;
    }

    public List<VehicleView> garage(Long userId) {
        Map<String, UserVehicle> owned = userVehicleRepository.findByUserId(userId).stream()
                .collect(Collectors.toMap(UserVehicle::getVehicleCode, Function.identity(), (a, b) -> a));
        return vehicleRepository.findAllByOrderBySortOrderAsc().stream()
                .map(def -> toView(def, owned.get(def.getCode())))
                .toList();
    }

    @Transactional
    public VehicleView buy(Long userId, String code) {
        VehicleDef def = requireVehicle(code);
        UserVehicle current = userVehicleRepository.findByUserIdAndVehicleCode(userId, code).orElse(null);
        if (current != null && current.isUnlocked()) {
            throw BizException.conflict("已经拥有这辆车了");
        }

        AppUser user = requireUser(userId);
        if (user.getCoins() < def.getPrice()) {
            throw BizException.badRequest("金币不足，还需要 " + (def.getPrice() - user.getCoins()) + " 金币");
        }
        user.setCoins(user.getCoins() - def.getPrice());
        userRepository.save(user);

        UserVehicle target = current == null ? new UserVehicle(userId, code, true) : current;
        target.setUnlocked(true);
        userVehicleRepository.save(target);
        return toView(def, target);
    }

    @Transactional
    public VehicleView upgrade(Long userId, String code, String part) {
        if (!PARTS.contains(part)) {
            throw BizException.badRequest("未知的升级部位：" + part);
        }
        VehicleDef def = requireVehicle(code);
        UserVehicle vehicle = userVehicleRepository.findByUserIdAndVehicleCode(userId, code)
                .orElseThrow(() -> BizException.badRequest("还没有这辆车，先购买再升级"));

        int level = levelOf(vehicle, part);
        if (level >= MAX_LEVEL) {
            throw BizException.conflict("该部件已经满级");
        }
        int cost = upgradeCost(def, level);
        AppUser user = requireUser(userId);
        if (user.getCoins() < cost) {
            throw BizException.badRequest("金币不足，还需要 " + (cost - user.getCoins()) + " 金币");
        }

        user.setCoins(user.getCoins() - cost);
        userRepository.save(user);
        setLevel(vehicle, part, level + 1);
        userVehicleRepository.save(vehicle);
        return toView(def, vehicle);
    }

    /** 开局时用：校验这辆车确实属于该玩家，并给出满级后的实际属性。 */
    public VehicleStats statsFor(Long userId, String code) {
        VehicleDef def = requireVehicle(code);
        UserVehicle vehicle = userVehicleRepository.findByUserIdAndVehicleCode(userId, code)
                .filter(UserVehicle::isUnlocked)
                .orElseThrow(() -> BizException.forbidden("还没有解锁这辆车"));
        return stats(def, vehicle.getEngineLv(), vehicle.getSuspensionLv(), vehicle.getTireLv());
    }

    public boolean isOwned(Long userId, String code) {
        return userVehicleRepository.findByUserIdAndVehicleCode(userId, code)
                .map(UserVehicle::isUnlocked)
                .orElse(false);
    }

    /**
     * 每日一次免费试用：没买的车也能开一局，属性按 1 级算。
     * 开局即消耗当天次数，防止反复重开当免费车用。
     */
    @Transactional
    public VehicleStats startTrial(Long userId, String code) {
        VehicleDef def = requireVehicle(code);
        UserVehicle vehicle = userVehicleRepository.findByUserIdAndVehicleCode(userId, code).orElse(null);
        LocalDate today = LocalDate.now();
        if (vehicle != null && today.equals(vehicle.getLastTrialDate())) {
            throw BizException.forbidden("今天的免费试用已经用过了，明天再来");
        }
        if (vehicle == null) {
            vehicle = new UserVehicle(userId, code, false);
        }
        vehicle.setLastTrialDate(today);
        userVehicleRepository.save(vehicle);
        return stats(def, 1, 1, 1);
    }

    public VehicleStats stats(VehicleDef def, int engineLv, int suspensionLv, int tireLv) {
        double torque = def.getBaseTorque() * (1 + 0.14 * (engineLv - 1));
        double maxSpeed = def.getBaseMaxSpeed() * (1 + 0.06 * (engineLv - 1));
        double grip = def.getBaseGrip() * (1 + 0.08 * (tireLv - 1));
        double suspension = 1 + 0.10 * (suspensionLv - 1);
        return new VehicleStats(Num.round2(torque), Num.round2(grip), Num.round2(maxSpeed), Num.round2(suspension));
    }

    public int upgradeCost(VehicleDef def, int currentLevel) {
        double vehicleFactor = 1 + def.getPrice() / 4000.0;
        return (int) Math.round(UPGRADE_BASE_COST * Math.pow(UPGRADE_GROWTH, currentLevel - 1) * vehicleFactor);
    }

    private VehicleView toView(VehicleDef def, UserVehicle vehicle) {
        int engine = vehicle == null ? 1 : vehicle.getEngineLv();
        int suspension = vehicle == null ? 1 : vehicle.getSuspensionLv();
        int tire = vehicle == null ? 1 : vehicle.getTireLv();
        boolean owned = vehicle != null && vehicle.isUnlocked();
        LocalDate today = LocalDate.now();
        boolean trialAvailable = !owned && (vehicle == null
                || vehicle.getLastTrialDate() == null
                || !today.equals(vehicle.getLastTrialDate()));

        Map<String, Integer> levels = new LinkedHashMap<>();
        levels.put("engine", engine);
        levels.put("suspension", suspension);
        levels.put("tire", tire);

        Map<String, Integer> costs = new LinkedHashMap<>();
        costs.put("engine", engine >= MAX_LEVEL ? null : upgradeCost(def, engine));
        costs.put("suspension", suspension >= MAX_LEVEL ? null : upgradeCost(def, suspension));
        costs.put("tire", tire >= MAX_LEVEL ? null : upgradeCost(def, tire));

        return new VehicleView(
                def.getCode(),
                def.getName(),
                def.getDescription(),
                def.getPrice(),
                owned,
                trialAvailable,
                MAX_LEVEL,
                levels,
                stats(def, engine, suspension, tire),
                costs
        );
    }

    private int levelOf(UserVehicle vehicle, String part) {
        return switch (part) {
            case "engine" -> vehicle.getEngineLv();
            case "suspension" -> vehicle.getSuspensionLv();
            default -> vehicle.getTireLv();
        };
    }

    private void setLevel(UserVehicle vehicle, String part, int level) {
        switch (part) {
            case "engine" -> vehicle.setEngineLv(level);
            case "suspension" -> vehicle.setSuspensionLv(level);
            default -> vehicle.setTireLv(level);
        }
    }

    private VehicleDef requireVehicle(String code) {
        return vehicleRepository.findByCode(code)
                .orElseThrow(() -> BizException.notFound("车辆不存在：" + code));
    }

    private AppUser requireUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> BizException.notFound("用户不存在"));
    }
}
