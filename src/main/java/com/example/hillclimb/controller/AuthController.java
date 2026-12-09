package com.example.hillclimb.controller;

import com.example.hillclimb.common.ApiResponse;
import com.example.hillclimb.common.SessionKeys;
import com.example.hillclimb.dto.LoginRequest;
import com.example.hillclimb.dto.RegisterRequest;
import com.example.hillclimb.dto.UserView;
import com.example.hillclimb.entity.AppUser;
import com.example.hillclimb.service.AuthService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String LAST_USER_COOKIE = "lastUser";
    private static final int COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public ApiResponse<UserView> register(@Valid @RequestBody RegisterRequest request,
                                          HttpSession session,
                                          HttpServletResponse response) {
        UserView user = authService.register(request);
        session.setAttribute(SessionKeys.USER_ID, user.id());
        rememberUser(response, user.username());
        return ApiResponse.ok(user);
    }

    @PostMapping("/login")
    public ApiResponse<UserView> login(@Valid @RequestBody LoginRequest request,
                                       HttpSession session,
                                       HttpServletResponse response) {
        AppUser user = authService.authenticate(request.username(), request.password());
        session.setAttribute(SessionKeys.USER_ID, user.getId());
        rememberUser(response, user.getUsername());
        return ApiResponse.ok(authService.profile(user.getId()));
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout(HttpSession session) {
        session.invalidate();
        return ApiResponse.ok();
    }

    @GetMapping("/me")
    public ApiResponse<UserView> me(HttpSession session) {
        return ApiResponse.ok(authService.profile(SessionKeys.userId(session)));
    }

    /** 记住上次登录的用户名，登录页自动填充（对应课程里 Cookie 那部分）。 */
    private void rememberUser(HttpServletResponse response, String username) {
        Cookie cookie = new Cookie(LAST_USER_COOKIE, username);
        cookie.setMaxAge(COOKIE_MAX_AGE_SECONDS);
        cookie.setPath("/");
        response.addCookie(cookie);
    }
}
