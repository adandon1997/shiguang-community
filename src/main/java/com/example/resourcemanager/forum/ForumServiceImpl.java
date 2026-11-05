package com.example.resourcemanager.forum;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ForumServiceImpl implements ForumService {
    private static final String DEFAULT_REVIEW_TERMS =
            "违法,赌博,毒品,色情,诈骗,暴力,恐怖,枪支,代开发票,刷单";

    private final JdbcTemplate jdbc;
    private final List<String> blockedTerms;

    public ForumServiceImpl(
            JdbcTemplate jdbc,
            @Value("${forum.review.blocked-terms:}") String configuredReviewTerms
    ) {
        this.jdbc = jdbc;
        String reviewTerms = configuredReviewTerms == null || configuredReviewTerms.isBlank()
                ? DEFAULT_REVIEW_TERMS
                : configuredReviewTerms;
        this.blockedTerms = Arrays.stream(reviewTerms.split(","))
                .map(String::trim)
                .filter(term -> !term.isEmpty())
                .map(term -> Normalizer.normalize(term, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT))
                .toList();
    }

    private long userId(String username) {
        List<Long> ids = jdbc.queryForList("SELECT id FROM resource_users WHERE username = ? AND enabled = TRUE", Long.class, username);
        if (ids.size() != 1) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "账号不可用");
        return ids.get(0);
    }

    @Override
    public List<Map<String, Object>> topics() {
        return jdbc.queryForList("SELECT id,name,description,created_at FROM forum_topics WHERE status = 'APPROVED' ORDER BY id DESC LIMIT 100");
    }

    @Override
    public List<Map<String, Object>> slides() {
        return jdbc.queryForList("SELECT id,title,description,target_url,sort_order FROM forum_banners WHERE enabled=TRUE ORDER BY sort_order,id LIMIT 20");
    }

    @Override
    public Map<String, Object> topic(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id,name,description,icon_file_id,created_at FROM forum_topics WHERE id=? AND status='APPROVED'", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "话题不存在");
        return rows.get(0);
    }

    @Override
    public List<Map<String, Object>> topicPosts(long id) {
        topic(id);
        return jdbc.queryForList("SELECT p.id,p.author_id,u.username AS author_name,p.primary_topic_id,p.title,LEFT(p.body,100) AS summary,p.created_at FROM forum_posts p JOIN resource_users u ON u.id=p.author_id WHERE p.primary_topic_id=? AND p.status='PUBLISHED' ORDER BY p.id DESC LIMIT 100", id);
    }

    @Override
    public List<Map<String, Object>> pendingPosts() {
        return jdbc.queryForList("SELECT id,author_id,primary_topic_id,title,body,created_at FROM forum_posts WHERE status='PENDING' ORDER BY id LIMIT 100");
    }

    @Override
    @Transactional
    public void reviewPost(String username, long id, boolean approved, String reason) {
        if (!approved && (reason == null || reason.isBlank() || reason.length() > 500)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "驳回时请填写原因");
        String decision = approved ? "PUBLISHED" : "REJECTED";
        int count = jdbc.update("UPDATE forum_posts SET status=? WHERE id=? AND status='PENDING'", decision, id);
        if (count != 1) throw new ResponseStatusException(HttpStatus.CONFLICT, "文章不存在或已审核");
        jdbc.update("INSERT INTO forum_post_reviews(post_id,reviewer_id,decision,reason) VALUES(?,?,?,?)", id, userId(username), decision, approved ? null : reason);
    }

    @Override
    public List<Long> follows(String username) {
        return jdbc.queryForList("SELECT topic_id FROM forum_topic_follows WHERE user_id=?", Long.class, userId(username));
    }

    @Override
    public Map<String, Object> privacy(String username) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT show_posts AS showPosts, show_follows AS showFollows FROM forum_user_privacy WHERE user_id=?", userId(username));
        return rows.isEmpty() ? Map.of("showPosts", true, "showFollows", true) : rows.get(0);
    }

    @Override
    public void updatePrivacy(String username, boolean posts, boolean follows) {
        jdbc.update("INSERT INTO forum_user_privacy(user_id,show_posts,show_follows) VALUES(?,?,?) ON DUPLICATE KEY UPDATE show_posts=VALUES(show_posts),show_follows=VALUES(show_follows)", userId(username), posts, follows);
    }

    @Override
    public Map<String, Object> publicUser(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id,username FROM resource_users WHERE id=? AND enabled=TRUE", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在");
        List<Map<String, Object>> settings = jdbc.queryForList("SELECT show_posts,show_follows FROM forum_user_privacy WHERE user_id=?", id);
        boolean showPosts = settings.isEmpty() || Boolean.TRUE.equals(settings.get(0).get("show_posts"));
        boolean showFollows = settings.isEmpty() || Boolean.TRUE.equals(settings.get(0).get("show_follows"));
        return Map.of("user", rows.get(0), "showPosts", showPosts, "showFollows", showFollows,
                "posts", showPosts ? jdbc.queryForList("SELECT id,title,LEFT(body,100) AS summary,created_at FROM forum_posts WHERE author_id=? AND status='PUBLISHED' ORDER BY id DESC LIMIT 20", id) : List.of(),
                "topics", showFollows ? jdbc.queryForList("SELECT t.id,t.name,t.description FROM forum_topic_follows f JOIN forum_topics t ON t.id=f.topic_id WHERE f.user_id=? AND t.status='APPROVED' ORDER BY f.created_at DESC LIMIT 100", id) : List.of());
    }

    @Override
    public void createTopic(String username, String name, String description) {
        if (name == null || name.isBlank() || name.length() > 80 || description == null || description.isBlank() || description.length() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请填写有效的话题名称和简介");
        jdbc.update("INSERT INTO forum_topics(name,description,creator_id,status) VALUES(?,?,?,'PENDING')", name.trim(), description.trim(), userId(username));
    }

    @Override
    public List<Map<String, Object>> pendingTopics() {
        return jdbc.queryForList("SELECT id,name,description,creator_id,created_at FROM forum_topics WHERE status = 'PENDING' ORDER BY id LIMIT 100");
    }

    @Override
    @Transactional
    public void reviewTopic(String username, long id, boolean approved, String reason) {
        if (!approved && (reason == null || reason.isBlank() || reason.length() > 500)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "驳回时请填写原因");
        String decision = approved ? "APPROVED" : "REJECTED";
        int count = jdbc.update("UPDATE forum_topics SET status=?, rejection_reason=? WHERE id=? AND status='PENDING'", decision, approved ? null : reason, id);
        if (count != 1) throw new ResponseStatusException(HttpStatus.CONFLICT, "话题不存在或已审核");
        jdbc.update("INSERT INTO forum_topic_reviews(topic_id,reviewer_id,decision,reason) VALUES(?,?,?,?)", id, userId(username), decision, approved ? null : reason);
    }

    @Override
    @Transactional
    public String submitPost(String username, long topicId, String title, String body) {
        if (title == null || title.isBlank() || title.length() > 200 || body == null || body.isBlank() || body.length() > 50000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请填写有效的标题和正文");
        }
        String status = isBlockedContent(title, body) ? "PENDING" : "PUBLISHED";
        long authorId = userId(username);
        String selectedStatus = status;
        org.springframework.jdbc.support.KeyHolder key = new org.springframework.jdbc.support.GeneratedKeyHolder();
        int count = jdbc.update(connection -> {
            java.sql.PreparedStatement statement = connection.prepareStatement("INSERT INTO forum_posts(author_id,primary_topic_id,title,body,status) SELECT ?,id,?,?,? FROM forum_topics WHERE id=? AND status='APPROVED'", java.sql.Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1, authorId);
            statement.setString(2, title.trim());
            statement.setString(3, body);
            statement.setString(4, selectedStatus);
            statement.setLong(5, topicId);
            return statement;
        }, key);
        if (count != 1 || key.getKey() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "话题不存在或不可用");
        }
        jdbc.update("INSERT INTO forum_post_reviews(post_id,source,decision,reason) VALUES(?,'AUTO',?,?)", key.getKey().longValue(), "PUBLISHED".equals(status) ? "APPROVED" : "PENDING", "PUBLISHED".equals(status) ? "本地规则通过" : "需要人工复核");
        return status;
    }

    private boolean isBlockedContent(String title, String body) {
        String content = Normalizer.normalize(
                title + "\n" + body,
                Normalizer.Form.NFKC
        ).toLowerCase(Locale.ROOT);
        return blockedTerms.stream().anyMatch(content::contains);
    }

    @Override
    public List<Map<String, Object>> posts() {
        return jdbc.queryForList("SELECT p.id,p.author_id,u.username AS author_name,p.primary_topic_id,p.title,LEFT(p.body,100) AS summary,p.created_at FROM forum_posts p JOIN resource_users u ON u.id=p.author_id WHERE p.status='PUBLISHED' ORDER BY p.id DESC LIMIT 100");
    }

    @Override
    public Map<String, Object> post(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT p.id,p.author_id,u.username AS author_name,p.primary_topic_id,p.title,p.body,p.created_at FROM forum_posts p JOIN resource_users u ON u.id=p.author_id WHERE p.id=? AND p.status='PUBLISHED'", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文章不存在");
        return rows.get(0);
    }

    @Override
    public void follow(String username, long topicId, boolean follow) {
        long userId = userId(username);
        if (follow) {
            int count = jdbc.update("INSERT IGNORE INTO forum_topic_follows(user_id,topic_id) SELECT ?,id FROM forum_topics WHERE id=? AND status='APPROVED'", userId, topicId);
            if (count == 0 && jdbc.queryForObject("SELECT COUNT(*) FROM forum_topic_follows WHERE user_id=? AND topic_id=?", Integer.class, userId, topicId) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "话题不可用");
        } else {
            jdbc.update("DELETE FROM forum_topic_follows WHERE user_id=? AND topic_id=?", userId, topicId);
        }
    }
}
