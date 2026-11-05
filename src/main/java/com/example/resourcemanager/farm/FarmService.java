package com.example.resourcemanager.farm;

import java.util.List;
import java.util.Map;

/**
 * 提供时光农场的种植、照料、收获、偷菜、扩建、关注和留言业务。
 */
public interface FarmService {

    /**
     * 查询当前用户的农场主页数据。
     *
     * @param username 当前登录用户名
     * @return 农场主页、作物商店、好友和扩建信息
     */
    Map<String, Object> dashboard(String username);

    /**
     * 查询当前用户的农场个人中心数据。
     *
     * @param username 当前登录用户名
     * @return 农场档案、统计、收获历史、偷菜历史、访问记录和留言
     */
    Map<String, Object> farmProfile(String username);

    /**
     * 查询指定用户的农场。
     *
     * @param username 当前登录用户名
     * @param userId 目标用户主键
     * @return 目标农场数据
     */
    Map<String, Object> farm(String username, long userId);

    /**
     * 在自己的空地上种植作物。
     *
     * @param username 当前登录用户名
     * @param plotId 土地主键
     * @param cropCode 作物编码
     * @return 种植结果
     */
    Map<String, Object> plant(String username, long plotId, String cropCode);

    /**
     * 对作物执行浇水、除草、除虫或施肥。
     *
     * @param username 当前登录用户名
     * @param plotId 土地主键
     * @param action 农事操作编码
     * @return 操作结果
     */
    Map<String, Object> care(String username, long plotId, String action);

    /**
     * 收获成熟作物。
     *
     * @param username 当前登录用户名
     * @param plotId 土地主键
     * @return 收获结果
     */
    Map<String, Object> harvest(String username, long plotId);

    /**
     * 一键收获当前用户全部成熟作物。
     *
     * @param username 当前登录用户名
     * @return 批量收获数量、金币、经验及等级变化
     */
    Map<String, Object> harvestAll(String username);

    /**
     * 从已关注的农场偷菜。
     *
     * @param username 当前登录用户名
     * @param plotId 土地主键
     * @return 偷菜结果
     */
    Map<String, Object> steal(String username, long plotId);

    /**
     * 使用金币扩建一块土地。
     *
     * @param username 当前登录用户名
     * @return 扩建结果
     */
    Map<String, Object> expand(String username);

    /**
     * 关注或取消关注一个农场。
     *
     * @param username 当前登录用户名
     * @param userId 目标用户主键
     * @param follow 是否关注
     * @return 关注结果
     */
    Map<String, Object> follow(String username, long userId, boolean follow);

    /**
     * 查询农场留言板。
     *
     * @param username 当前登录用户名
     * @param userId 农场主人主键
     * @return 留言列表
     */
    List<Map<String, Object>> messages(String username, long userId);

    /**
     * 在已关注或自己的农场留言。
     *
     * @param username 当前登录用户名
     * @param userId 农场主人主键
     * @param content 留言内容
     * @return 新增留言
     */
    Map<String, Object> addMessage(String username, long userId, String content);
}
