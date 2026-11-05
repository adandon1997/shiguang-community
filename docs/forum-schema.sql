-- 论坛初始表结构（MySQL 8 / InnoDB）。先备份并确认 resource_users 已存在。
-- CREATE TABLE IF NOT EXISTS 仅适用于首次创建或重复执行，不能升级已有表。
-- 文件内容存 FastDFS；文件标识与业务数据存 MySQL。

CREATE TABLE IF NOT EXISTS forum_topics (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(500) NOT NULL,
    icon_file_id VARCHAR(255) DEFAULT NULL,
    creator_id BIGINT NOT NULL,
    status VARCHAR(16) NOT NULL COMMENT 'PENDING-待审核 APPROVED-已通过 REJECTED-已驳回 DISABLED-已停用',
    rejection_reason VARCHAR(500) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_forum_topic_name (name),
    KEY idx_forum_topics_status_id (status, id),
    KEY idx_forum_topics_creator_id (creator_id, id),
    CONSTRAINT fk_forum_topic_creator FOREIGN KEY (creator_id) REFERENCES resource_users(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS forum_posts (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    author_id BIGINT NOT NULL,
    primary_topic_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    body MEDIUMTEXT NOT NULL,
    status VARCHAR(16) NOT NULL COMMENT 'DRAFT-草稿 PENDING-待审核 PUBLISHED-已发布 REJECTED-已拒绝 HIDDEN-已下架',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_forum_posts_topic_status_id (primary_topic_id, status, id),
    KEY idx_forum_posts_status_id (status, id),
    KEY idx_forum_posts_author_id (author_id, id),
    CONSTRAINT fk_forum_post_author FOREIGN KEY (author_id) REFERENCES resource_users(id),
    CONSTRAINT fk_forum_post_topic FOREIGN KEY (primary_topic_id) REFERENCES forum_topics(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS forum_post_topics (
    post_id BIGINT NOT NULL,
    topic_id BIGINT NOT NULL,
    PRIMARY KEY (post_id, topic_id),
    KEY idx_forum_post_topics_topic_post (topic_id, post_id),
    CONSTRAINT fk_forum_link_post FOREIGN KEY (post_id) REFERENCES forum_posts(id),
    CONSTRAINT fk_forum_link_topic FOREIGN KEY (topic_id) REFERENCES forum_topics(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS forum_topic_follows (
    user_id BIGINT NOT NULL,
    topic_id BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, topic_id),
    KEY idx_forum_follows_topic_user (topic_id, user_id),
    CONSTRAINT fk_forum_follow_user FOREIGN KEY (user_id) REFERENCES resource_users(id),
    CONSTRAINT fk_forum_follow_topic FOREIGN KEY (topic_id) REFERENCES forum_topics(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS forum_post_images (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    post_id BIGINT NOT NULL,
    fastdfs_id VARCHAR(255) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    sort_order INT NOT NULL,
    KEY idx_forum_images_post_order (post_id, sort_order),
    CONSTRAINT fk_forum_image_post FOREIGN KEY (post_id) REFERENCES forum_posts(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS forum_topic_reviews (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    topic_id BIGINT NOT NULL,
    reviewer_id BIGINT NOT NULL,
    decision VARCHAR(16) NOT NULL COMMENT 'APPROVED-通过 REJECTED-驳回',
    reason VARCHAR(500) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_forum_topic_reviews_topic_id (topic_id, id),
    CONSTRAINT fk_forum_review_topic FOREIGN KEY (topic_id) REFERENCES forum_topics(id),
    CONSTRAINT fk_forum_review_user FOREIGN KEY (reviewer_id) REFERENCES resource_users(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS forum_post_reviews (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    post_id BIGINT NOT NULL,
    reviewer_id BIGINT DEFAULT NULL COMMENT '自动审核为空',
    source VARCHAR(16) NOT NULL DEFAULT 'MANUAL' COMMENT 'AUTO-自动 MANUAL-人工',
    decision VARCHAR(16) NOT NULL COMMENT 'APPROVED-通过 PENDING-待人工 REJECTED-拒绝 ERROR-异常',
    reason VARCHAR(500) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_forum_post_reviews_post_id (post_id, id),
    CONSTRAINT fk_forum_post_review_post FOREIGN KEY (post_id) REFERENCES forum_posts(id),
    CONSTRAINT fk_forum_post_review_user FOREIGN KEY (reviewer_id) REFERENCES resource_users(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS forum_banners (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(300) NOT NULL DEFAULT '',
    image_file_id VARCHAR(255) DEFAULT NULL,
    target_url VARCHAR(500) DEFAULT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_forum_banners_enabled_order (enabled, sort_order, id)
) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS forum_user_privacy (
    user_id BIGINT NOT NULL PRIMARY KEY,
    show_posts BOOLEAN NOT NULL DEFAULT TRUE,
    show_follows BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_forum_privacy_user FOREIGN KEY (user_id) REFERENCES resource_users(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4;

-- 临时上传素材在文章或话题审核前归上传者所有；服务端必须限制读取权限。
CREATE TABLE IF NOT EXISTS forum_assets (
    id CHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    fastdfs_id VARCHAR(255) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    media_type VARCHAR(64) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_forum_assets_owner_created (owner_id, created_at),
    CONSTRAINT fk_forum_asset_owner FOREIGN KEY (owner_id) REFERENCES resource_users(id)
) ENGINE=InnoDB CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
