package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.common.SessionKeys;
import com.example.hillclimb.dto.CheckinView;
import com.example.hillclimb.service.CheckinService;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/checkin")
public class CheckinController {

    private final CheckinService checkinService;

    public CheckinController(CheckinService checkinService) {
        this.checkinService = checkinService;
    }

    @PostMapping
    public ApiResponse<CheckinView> checkin(HttpSession session) {
        return ApiResponse.ok(checkinService.checkin(SessionKeys.userId(session)));
    }

    @GetMapping("/status")
    public ApiResponse<CheckinView> status(HttpSession session) {
        return ApiResponse.ok(checkinService.status(SessionKeys.userId(session)));
    }
}
