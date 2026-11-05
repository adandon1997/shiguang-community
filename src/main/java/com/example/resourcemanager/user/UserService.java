package com.example.resourcemanager.user;

import java.util.List;
import java.util.Map;

/**
 * 管理资源网站的用户账号及角色。
 */
public interface UserService {

    /**
     * 根据用户名、密码及入口验证账号。
     *
     * @param username 用户名
     * @param password 密码
     * @param role 入口角色
     * @return 验证结果
     */
    boolean authenticate(String username, String password, String role);

    /**
     * 查询个人资料。
     *
     * @param username 登录名
     * @return 个人资料
     */
    Map<String, Object> profile(String username);

    /**
     * 查询头像。
     *
     * @param username 登录名
     * @return 头像信息
     */
    Map<String, Object> avatar(String username);

    /**
     * 保存头像。
     *
     * @param username 登录名
     * @param avatar 图片数据
     * @param type 图片类型
     */
    void saveAvatar(String username, byte[] avatar, String type);

    /**
     * 修改密码。
     *
     * @param username 登录名
     * @param oldPassword 当前密码
     * @param newPassword 新密码
     */
    void changePassword(String username, String oldPassword, String newPassword);

    /**
     * 查询用户信息。
     *
     * @return 用户列表
     */
    List<Map<String, Object>> list();

    /**
     * 创建客户账号。
     *
     * @param username 用户名
     * @param password 初始密码
     * @param role 客户类型，viewer 为前台客户，admin 为后台客户
     */
    void createUser(String username, String password, String role);

    /**
     * 修改账号启用状态。
     *
     * @param operatorUsername 当前操作人用户名
     * @param id 目标账号主键
     * @param enabled 是否启用
     */
    void setEnabled(String operatorUsername, long id, boolean enabled);

    /**
     * 查询账号是否处于启用状态。
     *
     * @param username 用户名
     * @return 账号存在且启用时返回 true
     */
    boolean isEnabled(String username);
}
