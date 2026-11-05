package com.example.resourcemanager.user;

import jakarta.annotation.PostConstruct;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.spec.KeySpec;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
public class UserServiceImpl implements UserService {
    private final JdbcTemplate jdbc;
    private final SecureRandom random = new SecureRandom();

    public UserServiceImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostConstruct
    public void initialize() {
        jdbc.execute("CREATE TABLE IF NOT EXISTS resource_users (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, username VARCHAR(64) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role VARCHAR(16) NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)");
        Integer avatarColumns = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'resource_users' AND column_name = 'avatar'", Integer.class);
        if (avatarColumns != null && avatarColumns == 0) {
            jdbc.execute("ALTER TABLE resource_users ADD COLUMN avatar MEDIUMBLOB NULL, ADD COLUMN avatar_type VARCHAR(32) NULL");
        }
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM resource_users WHERE role = 'admin'", Integer.class);
        if (count != null && count == 0) {
            String username = System.getenv("RESOURCE_BOOTSTRAP_ADMIN");
            String password = System.getenv("RESOURCE_BOOTSTRAP_PASSWORD");
            if (username == null || password == null) throw new IllegalStateException("请配置初始管理员账号与密码");
            validate(username, password);
            jdbc.update("INSERT INTO resource_users(username, password_hash, role) VALUES (?, ?, 'admin')", username, encode(password));
        }
    }

    @Override
    public boolean authenticate(String username, String password, String role) {
        if (username == null || password == null || password.length() > 256) return false;
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT password_hash, role, enabled FROM resource_users WHERE username = ?", username);
        if (rows.size() != 1 || !role.equals(rows.get(0).get("role")) || !Boolean.TRUE.equals(rows.get(0).get("enabled"))) return false;
        return verify(password, (String) rows.get(0).get("password_hash"));
    }

    @Override
    public List<Map<String, Object>> list() {
        return jdbc.queryForList("SELECT id, username, role, enabled, created_at FROM resource_users ORDER BY id");
    }

    @Override
    public void createUser(String username, String password, String role) {
        validate(username, password);
        validateRole(role);
        try {
            jdbc.update(
                    "INSERT INTO resource_users(username, password_hash, role) VALUES (?, ?, ?)",
                    username,
                    encode(password),
                    role);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "用户名已存在");
        }
    }

    @Override
    public void setEnabled(String operatorUsername, long id, boolean enabled) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT username, role, enabled FROM resource_users WHERE id = ?",
                id);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在");
        }
        String targetUsername = (String) rows.get(0).get("username");
        String targetRole = (String) rows.get(0).get("role");
        if (!enabled && targetUsername.equals(operatorUsername)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不能禁用当前登录账号");
        }
        if (!enabled && "admin".equals(targetRole)) {
            Integer enabledAdmins = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM resource_users WHERE role = 'admin' AND enabled = TRUE",
                    Integer.class);
            if (enabledAdmins == null || enabledAdmins <= 1) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "至少保留一个启用的后台客户");
            }
        }
        jdbc.update(
                "UPDATE resource_users SET enabled = ? WHERE id = ?",
                enabled,
                id);
    }

    @Override
    public boolean isEnabled(String username) {
        if (username == null) {
            return false;
        }
        List<Boolean> rows = jdbc.queryForList(
                "SELECT enabled FROM resource_users WHERE username = ?",
                Boolean.class,
                username);
        return rows.size() == 1 && Boolean.TRUE.equals(rows.get(0));
    }

    @Override
    public Map<String, Object> profile(String username) {
        return jdbc.queryForMap("SELECT username, role, created_at FROM resource_users WHERE username = ? AND enabled = TRUE", username);
    }

    @Override
    public Map<String, Object> avatar(String username) {
        return jdbc.queryForMap("SELECT avatar, avatar_type FROM resource_users WHERE username = ? AND enabled = TRUE", username);
    }

    @Override
    public void saveAvatar(String username, byte[] avatar, String type) {
        if (avatar.length == 0 || avatar.length > 1048576 || !("image/jpeg".equals(type) || "image/png".equals(type))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "头像仅支持不超过1 MB的 JPG 或 PNG 图片");
        }
        boolean jpeg = avatar.length >= 3 && avatar[0] == (byte) 0xff && avatar[1] == (byte) 0xd8 && avatar[2] == (byte) 0xff;
        boolean png = avatar.length >= 8 && java.util.Arrays.equals(java.util.Arrays.copyOf(avatar, 8), new byte[] {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a});
        if (!(jpeg && "image/jpeg".equals(type)) && !(png && "image/png".equals(type))) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片格式无效");
        jdbc.update("UPDATE resource_users SET avatar = ?, avatar_type = ? WHERE username = ?", avatar, type, username);
    }

    @Override
    public void changePassword(String username, String oldPassword, String newPassword) {
        validate(username, newPassword);
        List<String> hashes = jdbc.queryForList("SELECT password_hash FROM resource_users WHERE username = ? AND enabled = TRUE", String.class, username);
        if (hashes.size() != 1 || oldPassword == null || !verify(oldPassword, hashes.get(0))) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "当前密码不正确");
        int changed = jdbc.update("UPDATE resource_users SET password_hash = ? WHERE username = ? AND password_hash = ?", encode(newPassword), username, hashes.get(0));
        if (changed != 1) throw new ResponseStatusException(HttpStatus.CONFLICT, "密码已变更，请重新登录");
    }

    private void validate(String username, String password) {
        if (username == null
                || !username.matches("[a-zA-Z0-9_.-]{3,64}")
                || password == null
                || password.length() < 12
                || password.length() > 256) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "账号需为3至64位字母数字或 ._-，密码长度为12至256位");
        }
    }

    private void validateRole(String role) {
        if (!"viewer".equals(role) && !"admin".equals(role)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "客户类型仅支持前台客户或后台客户");
        }
    }

    private String encode(String password) {
        byte[] salt = new byte[16];
        random.nextBytes(salt);
        return Base64.getEncoder().encodeToString(salt) + ":" + Base64.getEncoder().encodeToString(derive(password, salt));
    }

    private boolean verify(String password, String encoded) {
        try {
            String[] parts = encoded.split(":", 2);
            return MessageDigest.isEqual(Base64.getDecoder().decode(parts[1]), derive(password, Base64.getDecoder().decode(parts[0])));
        } catch (IllegalArgumentException | IndexOutOfBoundsException ex) {
            return false;
        }
    }

    private byte[] derive(String password, byte[] salt) {
        try {
            KeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 310000, 256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (Exception ex) {
            throw new IllegalStateException("密码计算失败", ex);
        }
    }
}
