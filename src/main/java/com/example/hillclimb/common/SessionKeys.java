package com.example.hillclimb.common;

import jakarta.servlet.http.HttpSession;

/**
 * 会话里只存一个用户主键，用户资料每次从库里取，避免 Session 里的数据过期。
 */
public final class SessionKeys {

    public static final String USER_ID = "uid";

    private SessionKeys() {
    }

    public static Long userId(HttpSession session) {
        Object value = session.getAttribute(USER_ID);
        return value == null ? null : (Long) value;
    }
}
