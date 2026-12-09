package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.common.SessionKeys;
import com.example.hillclimb.dto.VehicleView;
import com.example.hillclimb.service.GarageService;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/garage")
public class GarageController {

    private final GarageService garageService;

    public GarageController(GarageService garageService) {
        this.garageService = garageService;
    }

    @GetMapping
    public ApiResponse<List<VehicleView>> garage(HttpSession session) {
        return ApiResponse.ok(garageService.garage(SessionKeys.userId(session)));
    }

    @PostMapping("/{code}/buy")
    public ApiResponse<VehicleView> buy(@PathVariable String code, HttpSession session) {
        return ApiResponse.ok(garageService.buy(SessionKeys.userId(session), code));
    }

    /**
     * part 取值：engine（引擎）、suspension（悬挂）、tire（轮胎）。
     */
    @PostMapping("/{code}/upgrade")
    public ApiResponse<VehicleView> upgrade(@PathVariable String code,
                                            @RequestParam String part,
                                            HttpSession session) {
        return ApiResponse.ok(garageService.upgrade(SessionKeys.userId(session), code, part));
    }
}
