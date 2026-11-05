package com.example.resourcemanager.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.resourcemanager.user.UserService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(1)
public class AccessFilter extends OncePerRequestFilter {
    private final ObjectMapper mapper = new ObjectMapper();
    private final UserService users;

    public AccessFilter(UserService users) {
        this.users = users;
    }
    private final Map<String, Attempt> attempts = new ConcurrentHashMap<>();
    private record Attempt(int count, long until) { }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        if (!path.startsWith("/api/")) {
            chain.doFilter(request, response);
            return;
        }
        response.setHeader("Cache-Control", "no-store");
        boolean modifying = !"GET".equals(request.getMethod());
        if (modifying && !sameOrigin(request)) {
            respond(response, 403, Map.of("message", "请求来源无效"));
            return;
        }
        boolean authRoute = path.matches("/api/(admin|viewer)/(login|logout|session|register)");
        if (authRoute) {
            handleAuth(request, response, path);
            return;
        }
        HttpSession session = request.getSession(false);
        String role = session == null ? null : (String) session.getAttribute("role");
        String username = session == null ? null : (String) session.getAttribute("username");
        if (username != null && !users.isEnabled(username)) {
            session.invalidate();
            respond(response, 401, Map.of("message", "账号已被禁用，请重新登录"));
            return;
        }
        boolean publicSummary = "GET".equals(request.getMethod())
                && ("/api/forum/topics".equals(path) || "/api/forum/posts".equals(path) || "/api/forum/slides".equals(path)
                    || path.matches("/api/forum/topics/[0-9]+(/posts)?") || path.matches("/api/forum/users/[0-9]+"));
        boolean forumWrite = "POST".equals(request.getMethod()) && path.startsWith("/api/forum/");
        boolean farmWrite = "POST".equals(request.getMethod()) && path.startsWith("/api/farm/");
        if (!publicSummary && (role == null || (((modifying && !path.startsWith("/api/profile") && !forumWrite && !farmWrite) || path.startsWith("/api/admin/")) && !"admin".equals(role)))) {
            respond(response, role == null ? 401 : 403, Map.of("message", "请先使用相应账号登录"));
            return;
        }
        chain.doFilter(request, response);
    }

    private void handleAuth(HttpServletRequest request, HttpServletResponse response, String path) throws IOException {
        boolean admin = path.startsWith("/api/admin/");
        String role = admin ? "admin" : "viewer";
        String action = path.substring(path.lastIndexOf('/') + 1);
        HttpSession session = request.getSession(false);
        String current = session == null ? null : (String) session.getAttribute("role");
        String currentUsername = session == null ? null : (String) session.getAttribute("username");
        if ("session".equals(action) && "GET".equals(request.getMethod())) {
            boolean enabled = currentUsername != null && users.isEnabled(currentUsername);
            boolean authenticated = enabled
                    && (role.equals(current) || (!admin && "admin".equals(current)));
            if (!authenticated && session != null && currentUsername != null && !enabled) {
                session.invalidate();
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("authenticated", authenticated);
            if (authenticated) {
                result.put("username", currentUsername);
                result.put("role", current);
            }
            respond(response, 200, result);
            return;
        }
        if ("logout".equals(action) && "POST".equals(request.getMethod())) {
            if (session != null) session.invalidate();
            respond(response, 200, Map.of("ok", true));
            return;
        }
        if ("register".equals(action) && !admin && "POST".equals(request.getMethod())) {
            register(request, response);
            return;
        }
        if (!"login".equals(action) || !"POST".equals(request.getMethod())) {
            respond(response, 404, Map.of("message", "接口不存在"));
            return;
        }
        String key = clientAddress(request) + ":" + role;
        Attempt attempt = attempts.getOrDefault(key, new Attempt(0, 0));
        if (attempt.until() > System.currentTimeMillis()) {
            respond(response, 429, Map.of("message", "尝试次数过多，请稍后再试"));
            return;
        }
        String loginUsername;
        String password;
        try {
            var body = mapper.readTree(request.getInputStream());
            loginUsername = body.path("username").asText("");
            password = body.path("password").asText("");
        } catch (Exception ex) {
            respond(response, 400, Map.of("message", "请求格式错误"));
            return;
        }
        if (!users.authenticate(loginUsername, password, role)) {
            int count = attempt.count() + 1;
            attempts.put(key, count >= 8 ? new Attempt(0, System.currentTimeMillis() + 900000) : new Attempt(count, 0));
            respond(response, 401, Map.of("message", "账号或密码错误"));
            return;
        }
        attempts.remove(key);
        if (session != null) session.invalidate();
        session = request.getSession(true);
        session.setMaxInactiveInterval(3600);
        session.setAttribute("role", role);
        session.setAttribute("username", loginUsername);
        respond(response, 200, Map.of("authenticated", true, "username", loginUsername));
    }

    private void register(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String key = clientAddress(request) + ":register";
        Attempt attempt = attempts.getOrDefault(key, new Attempt(0, 0));
        long now = System.currentTimeMillis();
        if (attempt.until() > now) {
            respond(response, 429, Map.of("message", "注册次数过多，请稍后再试"));
            return;
        }
        attempts.put(key, attempt.count() >= 4 ? new Attempt(0, now + 900000) : new Attempt(attempt.count() + 1, now + 60000));
        try {
            var body = mapper.readTree(request.getInputStream());
            users.createUser(body.path("username").asText(""), body.path("password").asText(""), "viewer");
            respond(response, 201, Map.of("ok", true));
        } catch (org.springframework.dao.DuplicateKeyException ex) {
            respond(response, 409, Map.of("message", "用户名已存在"));
        } catch (org.springframework.web.server.ResponseStatusException ex) {
            respond(response, 400, Map.of("message", ex.getReason()));
        }
    }

    private boolean sameOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin == null) return false;
        try {
            URI uri = URI.create(origin);
            String host = request.getHeader("Host");
            return ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
                    && uri.getRawAuthority() != null && uri.getRawAuthority().equalsIgnoreCase(host);
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private String clientAddress(HttpServletRequest request) {
        String remoteAddress = request.getRemoteAddr();
        if (remoteAddress == null) {
            return "unknown";
        }
        boolean localProxy = "127.0.0.1".equals(remoteAddress)
                || "::1".equals(remoteAddress)
                || "0:0:0:0:0:0:0:1".equals(remoteAddress);
        if (localProxy) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank() && realIp.length() <= 64) {
                return realIp.trim();
            }
        }
        return remoteAddress;
    }

    private void respond(HttpServletResponse response, int status, Map<String, ?> body) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        mapper.writeValue(response.getOutputStream(), body);
    }
}
