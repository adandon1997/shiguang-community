-- 资源元数据表。文件内容保存在 FastDFS。
-- 部署前先备份并通过迁移程序导入现有目录和文件索引。
CREATE TABLE IF NOT EXISTS resource_categories (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_resource_categories_code (code),
    UNIQUE KEY uk_resource_categories_name (name)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS resource_files (
    id VARCHAR(230) NOT NULL,
    category_id BIGINT NOT NULL,
    original_name VARCHAR(180) NOT NULL,
    fastdfs_id VARCHAR(255) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    uploaded_at TIMESTAMP(3) NOT NULL,
    state VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (id),
    KEY idx_resource_files_category_time (category_id, uploaded_at),
    CONSTRAINT fk_resource_files_category FOREIGN KEY (category_id) REFERENCES resource_categories (id)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
