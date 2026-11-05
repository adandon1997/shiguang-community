package com.example.resourcemanager.forum;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ForumController {
    private final ForumService forum;
    public ForumController(ForumService forum) { this.forum = forum; }

    @GetMapping("/api/forum/slides")
    public List<Map<String, Object>> slides() { return forum.slides(); }

    @GetMapping("/api/forum/topics")
    public List<Map<String, Object>> topics() { return forum.topics(); }

    @GetMapping("/api/forum/topics/{id}")
    public Map<String, Object> topic(@PathVariable long id) { return forum.topic(id); }

    @GetMapping("/api/forum/topics/{id}/posts")
    public List<Map<String, Object>> topicPosts(@PathVariable long id) { return forum.topicPosts(id); }

    @GetMapping("/api/admin/forum/posts/pending")
    public List<Map<String, Object>> pendingPosts() { return forum.pendingPosts(); }

    @PostMapping("/api/admin/forum/posts/{id}/review")
    public Map<String, Boolean> reviewPost(HttpSession session, @PathVariable long id, @RequestBody ReviewRequest request) {
        forum.reviewPost((String) session.getAttribute("username"), id, request.approved(), request.reason());
        return Map.of("ok", true);
    }

    @GetMapping("/api/forum/users/{id}")
    public Map<String, Object> user(@PathVariable long id) { return forum.publicUser(id); }

    @GetMapping("/api/forum/follows")
    public List<Long> follows(HttpSession session) { return forum.follows((String) session.getAttribute("username")); }

    @GetMapping("/api/forum/privacy")
    public Map<String, Object> privacy(HttpSession session) { return forum.privacy((String) session.getAttribute("username")); }

    @PostMapping("/api/forum/privacy")
    public Map<String, Boolean> privacy(HttpSession session, @RequestBody PrivacyRequest request) {
        forum.updatePrivacy((String) session.getAttribute("username"), request.showPosts(), request.showFollows());
        return Map.of("ok", true);
    }

    @PostMapping("/api/forum/topics")
    public Map<String, Boolean> createTopic(HttpSession session, @RequestBody TopicRequest request) {
        forum.createTopic((String) session.getAttribute("username"), request.name(), request.description());
        return Map.of("ok", true);
    }

    @GetMapping("/api/admin/forum/topics/pending")
    public List<Map<String, Object>> pending() { return forum.pendingTopics(); }

    @PostMapping("/api/admin/forum/topics/{id}/review")
    public Map<String, Boolean> review(HttpSession session, @PathVariable long id, @RequestBody ReviewRequest request) {
        forum.reviewTopic((String) session.getAttribute("username"), id, request.approved(), request.reason());
        return Map.of("ok", true);
    }

    @GetMapping("/api/forum/posts")
    public List<Map<String, Object>> posts() { return forum.posts(); }

    @GetMapping("/api/forum/posts/{id}")
    public Map<String, Object> post(@PathVariable long id) { return forum.post(id); }

    @PostMapping("/api/forum/posts")
    public Map<String, Boolean> post(HttpSession session, @RequestBody PostRequest request) {
        String status = forum.submitPost((String) session.getAttribute("username"), request.topicId(), request.title(), request.body());
        return Map.of("ok", true, "pending", "PENDING".equals(status));
    }

    @PostMapping("/api/forum/topics/{id}/follow")
    public Map<String, Boolean> follow(HttpSession session, @PathVariable long id, @RequestBody FollowRequest request) {
        forum.follow((String) session.getAttribute("username"), id, request.follow());
        return Map.of("ok", true);
    }

    public record PrivacyRequest(boolean showPosts, boolean showFollows) { }
    public record TopicRequest(String name, String description) { }
    public record ReviewRequest(boolean approved, String reason) { }
    public record PostRequest(long topicId, String title, String body) { }
    public record FollowRequest(boolean follow) { }
}
