package com.example.resourcemanager.user;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/users")
public class UserController {

    private final UserService users;

    public UserController(UserService users) {
        this.users = users;
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return users.list();
    }

    @PostMapping
    public Map<String, Boolean> create(@RequestBody CreateUser request) {
        users.createUser(request.username(), request.password(), request.role());
        return Map.of("ok", true);
    }

    @PatchMapping("/{id}/enabled")
    public Map<String, Boolean> setEnabled(
            HttpSession session,
            @PathVariable long id,
            @RequestBody UpdateEnabled request) {
        String operatorUsername = (String) session.getAttribute("username");
        users.setEnabled(operatorUsername, id, request.enabled());
        return Map.of("ok", true);
    }

    public record CreateUser(String username, String password, String role) {
    }

    public record UpdateEnabled(boolean enabled) {
    }
}
