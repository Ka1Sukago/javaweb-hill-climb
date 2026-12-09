-- 初始静态数据：车辆与关卡。用 MERGE 保证重复启动不会插重复行。

MERGE INTO vehicle_def (code, name, description, price, base_torque, base_grip, base_max_speed, sort_order)
KEY (code) VALUES
    ('jeep',  '越野吉普', '入门车型，扭矩均衡，容错率高',   0,    24, 1.05, 28, 1),
    ('truck', '大脚卡车', '扭矩最强、爬坡最稳，车身重转向慢', 1200, 34, 1.15, 31, 2),
    ('bike',  '越野摩托', '极速最高、车身轻，翻车风险大',    2000, 20, 0.95, 34, 3);

-- 三张地图，物理参数各不相同：
--   hillside 标准重力、抓地正常、几乎无滚动阻力
--   desert   抓地低 + 滚动阻力大 —— 起步打滑、松油门掉速快、刹车距离长
--   moon     0.33g + 地形高频起伏 —— 滞空久、起跳容易翻、抬头压头更明显
-- fuel_burn 是每秒耗油量：跑得快的图烧得快，月球最省
MERGE INTO stage_def (code, name, difficulty, seed_base, multiplier, sort_order,
                      gravity, grip, rolling_resistance, roughness, fuel_burn, speed_tolerance, ground_texture)
KEY (code) VALUES
    ('hillside', '绿野缓坡',   1, 1301, 1.0, 1, 9.8, 1.00, 0.03, 1.0,  2.3, 1.15, 'hillside'),
    ('desert',   '流沙荒漠',   2, 2711, 1.5, 2, 9.8, 0.70, 0.16, 1.3,  1.4, 1.25, 'desert'),
    ('moon',     '月面环形山', 3, 4409, 1.9, 3, 3.2, 0.85, 0.02, 1.45, 0.65, 1.60, 'moon');
