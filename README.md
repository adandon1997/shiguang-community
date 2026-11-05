# 时光社区

时光社区是一个包含论坛、资源中心、用户中心和农场小游戏的 Spring Boot 项目。

## 功能

- 前台论坛：话题、文章、关注、个人主页与隐私设置
- 资源中心：图片、文档和视频上传管理
- 用户管理：前台客户、后台客户、启用/禁用和密码管理
- 内容审核：风险词自动审核与后台审核
- 农场游戏：种植、浇水、施肥、除草、除虫、扩展田地和好友互动
- 响应式后台管理界面

## 技术栈

- Java 17
- Spring Boot 3.3
- Spring JDBC
- MySQL
- 原生 HTML、CSS、JavaScript

## 本地运行

1. 安装 Java 17、Maven 和 MySQL。
2. 创建数据库并导入 `docs/resource-schema.sql`、`docs/forum-schema.sql`。
3. 配置环境变量：

```bash
export RESOURCE_DB_URL='jdbc:mysql://127.0.0.1:3306/resource_manager?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai'
export RESOURCE_DB_USER='root'
export RESOURCE_DB_PASSWORD='请替换为本地密码'
export RESOURCE_BOOTSTRAP_ADMIN='admin'
export RESOURCE_BOOTSTRAP_PASSWORD='请使用至少12位的强密码'
export RESOURCE_STORAGE_ROOT='./storage'
```

4. 启动项目：

```bash
mvn spring-boot:run
```

5. 打开 `http://127.0.0.1:8080/`。

## 配置说明

- 数据库连接只从环境变量读取，不要将生产凭据写入仓库。
- `FASTDFS_*` 环境变量用于可选的 FastDFS 文件存储。
- `FORUM_REVIEW_TERMS` 可覆盖默认风险词列表。
- `tests/` 中的集成测试需要单独提供测试数据库和证书路径。

## 构建

```bash
mvn clean package
```
