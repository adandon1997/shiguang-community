package com.example.resourcemanager.service;

import com.example.resourcemanager.model.CategoryView;
import com.example.resourcemanager.model.FileView;
import java.io.IOException;
import java.util.List;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;

/** 提供按资源类型存储、查询和下载文件的能力。 */
public interface ResourceService {

    /**
     * 查询可用资源类型。
     *
     * @return 可选资源类型列表
     */
    List<CategoryView> categories() throws IOException;

    /**
     * 创建用户自定义的资源目录。
     *
     * @param name 目录显示名称
     * @return 创建后的目录信息
     * @throws IOException 目录或配置写入失败时抛出
     */
    CategoryView createCategory(String name) throws IOException;

    /**
     * 查询指定类型的资源文件。
     *
     * @param category 资源类型编码
     * @return 按上传时间倒序排列的文件
     * @throws IOException 文件读取失败时抛出
     */
    List<FileView> list(String category) throws IOException;

    /**
     * 上传资源文件到类型对应的目录。
     *
     * @param category 资源类型编码
     * @param files 待上传的文件
     * @return 上传成功的文件信息
     * @throws IOException 文件写入失败时抛出
     */
    List<FileView> upload(String category, List<MultipartFile> files) throws IOException;

    /**
     * 删除指定目录中的资源。
     *
     * @param category 资源类型编码
     * @param id 文件标识
     * @throws IOException 删除失败时抛出
     */
    void delete(String category, String id) throws IOException;

    /**
     * 生成图片缩略图。
     *
     * @param category 资源目录
     * @param id 文件标识
     * @return JPEG 缩略图
     * @throws IOException 图片读取失败时抛出
     */
    ResponseEntity<Resource> thumbnail(String category, String id) throws IOException;

    /**
     * 构建资源下载响应。
     *
     * @param category 资源类型编码
     * @param id 文件标识
     * @return 文件下载响应
     * @throws IOException 文件不存在或读取失败时抛出
     */
    ResponseEntity<Resource> download(String category, String id) throws IOException;
}
