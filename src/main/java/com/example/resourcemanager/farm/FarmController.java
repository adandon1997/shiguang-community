package com.example.resourcemanager.farm;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 时光农场接口入口，只负责接收参数和调用农场服务。
 */
@RestController
@RequestMapping("/api/farm")
public class FarmController {

    private final FarmService farm;

    public FarmController(FarmService farm) {
        this.farm = farm;
    }

    /**
     * 查询当前用户农场首页。
     *
     * @param session 登录会话
     * @return 农场首页数据
     */
    @GetMapping
    public Map<String, Object> dashboard(HttpSession session) {
        return farm.dashboard(username(session));
    }

    /**
     * 查询当前用户的农场个人中心。
     *
     * @param session 登录会话
     * @return 农场档案、历史和最近访客
     */
    @GetMapping("/profile")
    public Map<String, Object> farmProfile(HttpSession session) {
        return farm.farmProfile(username(session));
    }

    /**
     * 查询指定用户农场。
     *
     * @param session 登录会话
     * @param userId 目标用户主键
     * @return 农场数据
     */
    @GetMapping("/users/{userId}")
    public Map<String, Object> farm(
            HttpSession session,
            @PathVariable long userId) {
        return farm.farm(username(session), userId);
    }

    /**
     * 种植作物。
     *
     * @param session 登录会话
     * @param plotId 土地主键
     * @param request 种植参数
     * @return 种植结果
     */
    @PostMapping("/plots/{plotId}/plant")
    public Map<String, Object> plant(
            HttpSession session,
            @PathVariable long plotId,
            @RequestBody PlantRequest request) {
        return farm.plant(username(session), plotId, request.cropCode());
    }

    /**
     * 执行农事操作。
     *
     * @param session 登录会话
     * @param plotId 土地主键
     * @param request 农事操作参数
     * @return 操作结果
     */
    @PostMapping("/plots/{plotId}/actions")
    public Map<String, Object> care(
            HttpSession session,
            @PathVariable long plotId,
            @RequestBody CareRequest request) {
        return farm.care(username(session), plotId, request.action());
    }

    /**
     * 收获成熟作物。
     *
     * @param session 登录会话
     * @param plotId 土地主键
     * @return 收获结果
     */
    @PostMapping("/plots/{plotId}/harvest")
    public Map<String, Object> harvest(
            HttpSession session,
            @PathVariable long plotId) {
        return farm.harvest(username(session), plotId);
    }

    /**
     * 一键收获全部成熟作物。
     *
     * @param session 登录会话
     * @return 批量收获结果
     */
    @PostMapping("/harvest-all")
    public Map<String, Object> harvestAll(HttpSession session) {
        return farm.harvestAll(username(session));
    }

    /**
     * 偷取好友成熟作物。
     *
     * @param session 登录会话
     * @param plotId 土地主键
     * @return 偷菜结果
     */
    @PostMapping("/plots/{plotId}/steal")
    public Map<String, Object> steal(
            HttpSession session,
            @PathVariable long plotId) {
        return farm.steal(username(session), plotId);
    }

    /**
     * 扩建一块土地。
     *
     * @param session 登录会话
     * @return 扩建结果
     */
    @PostMapping("/expand")
    public Map<String, Object> expand(HttpSession session) {
        return farm.expand(username(session));
    }

    /**
     * 关注或取消关注农场。
     *
     * @param session 登录会话
     * @param userId 目标用户主键
     * @param request 关注参数
     * @return 关注结果
     */
    @PostMapping("/users/{userId}/follow")
    public Map<String, Object> follow(
            HttpSession session,
            @PathVariable long userId,
            @RequestBody FollowRequest request) {
        return farm.follow(username(session), userId, request.follow());
    }

    /**
     * 查询农场留言板。
     *
     * @param session 登录会话
     * @param userId 农场主人主键
     * @return 留言列表
     */
    @GetMapping("/users/{userId}/messages")
    public List<Map<String, Object>> messages(
            HttpSession session,
            @PathVariable long userId) {
        return farm.messages(username(session), userId);
    }

    /**
     * 发布农场留言。
     *
     * @param session 登录会话
     * @param userId 农场主人主键
     * @param request 留言参数
     * @return 新增留言
     */
    @PostMapping("/users/{userId}/messages")
    public Map<String, Object> addMessage(
            HttpSession session,
            @PathVariable long userId,
            @RequestBody MessageRequest request) {
        return farm.addMessage(username(session), userId, request.content());
    }

    private String username(HttpSession session) {
        return (String) session.getAttribute("username");
    }

    public record PlantRequest(String cropCode) {
    }

    public record CareRequest(String action) {
    }

    public record FollowRequest(boolean follow) {
    }

    public record MessageRequest(String content) {
    }
}
