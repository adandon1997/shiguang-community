package com.example.resourcemanager.user;

import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/profile")
public class ProfileController {
    private final UserService users;

    public ProfileController(UserService users) {
        this.users = users;
    }

    @GetMapping
    public Map<String, Object> profile(HttpSession session) {
        return users.profile((String) session.getAttribute("username"));
    }

    @GetMapping("/avatar")
    public ResponseEntity<byte[]> avatar(HttpSession session) {
        Map<String, Object> avatar = users.avatar((String) session.getAttribute("username"));
        byte[] bytes = (byte[]) avatar.get("avatar");
        if (bytes == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType((String) avatar.get("avatar_type"))).body(bytes);
    }

    @PostMapping("/avatar")
    public Map<String, Boolean> avatar(HttpSession session, @RequestParam("file") MultipartFile file) throws IOException {
        if (file.getSize() > 1048576) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "头像不能超过1 MB");
        users.saveAvatar((String) session.getAttribute("username"), file.getBytes(), file.getContentType());
        return Map.of("ok", true);
    }

    @PostMapping("/password")
    public Map<String, Boolean> password(HttpSession session, @RequestBody ChangePassword request) {
        users.changePassword((String) session.getAttribute("username"), request.oldPassword(), request.newPassword());
        session.invalidate();
        return Map.of("ok", true);
    }

    public record ChangePassword(String oldPassword, String newPassword) { }
}
