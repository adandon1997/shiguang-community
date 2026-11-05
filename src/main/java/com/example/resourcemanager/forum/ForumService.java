package com.example.resourcemanager.forum;

import java.util.List;
import java.util.Map;

/** 负责论坛话题、文章及关注业务。 */
public interface ForumService {
    /** 查询已审核的话题。 @return 话题列表 */
    List<Map<String, Object>> topics();
    /** 查询首页轮播。 @return 已启用轮播 */
    List<Map<String, Object>> slides();
    /** 查询话题详情。 @param id 话题ID @return 话题信息 */
    Map<String, Object> topic(long id);
    /** 查询话题文章摘要。 @param id 话题ID @return 文章摘要 */
    List<Map<String, Object>> topicPosts(long id);
    /** 查询待审核文章。 @return 文章列表 */
    List<Map<String, Object>> pendingPosts();
    /** 审核文章。 @param username 管理员 @param id 文章ID @param approved 是否通过 @param reason 原因 */
    void reviewPost(String username, long id, boolean approved, String reason);
    /** 查询本人关注。 @param username 用户名 @return 话题ID列表 */
    List<Long> follows(String username);
    /** 查询本人隐私设置。 @param username 用户名 @return 隐私设置 */
    Map<String, Object> privacy(String username);
    /** 修改隐私设置。 @param username 用户名 @param posts 是否展示文章 @param follows 是否展示关注 */
    void updatePrivacy(String username, boolean posts, boolean follows);
    /** 查询公开主页。 @param id 用户ID @return 公开资料 */
    Map<String, Object> publicUser(long id);
    /** 提交话题。 @param username 用户名 @param name 话题名 @param description 简介 */
    void createTopic(String username, String name, String description);
    /** 查询待审核话题。 @return 待审核列表 */
    List<Map<String, Object>> pendingTopics();
    /** 审核话题。 @param username 管理员 @param id 话题ID @param approved 是否通过 @param reason 原因 */
    void reviewTopic(String username, long id, boolean approved, String reason);
    /** 发布文章并执行自动审核。 @param username 用户名 @param topicId 话题ID @param title 标题 @param body 正文 @return 发布状态 */
    String submitPost(String username, long topicId, String title, String body);
    /** 查询文章摘要。 @return 公开摘要 */
    List<Map<String, Object>> posts();
    /** 查询文章详情。 @param id 文章ID @return 文章详情 */
    Map<String, Object> post(long id);
    /** 关注话题。 @param username 用户名 @param topicId 话题ID @param follow 是否关注 */
    void follow(String username, long topicId, boolean follow);
}
