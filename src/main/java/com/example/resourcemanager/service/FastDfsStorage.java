package com.example.resourcemanager.service;

import com.example.resourcemanager.config.StorageProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/** 使用 FastDFS 官方命令行工具存取资源文件。 */
@Service
public class FastDfsStorage {

    private static final Pattern FILE_ID = Pattern.compile("[A-Za-z0-9_-]+/M[0-9A-Fa-f]{2}/[0-9A-Fa-f]{2}/[0-9A-Fa-f]{2}/[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9]+)?");
    private final StorageProperties properties;

    public FastDfsStorage(StorageProperties properties) {
        this.properties = properties;
    }

    /**
     * 上传临时文件并返回 FastDFS 文件标识。
     *
     * @param file 待上传的文件
     * @return FastDFS 文件标识
     * @throws IOException 上传失败时抛出
     */
    public String upload(Path file) throws IOException {
        String output = run(properties.getUploadCommand(), file.toString());
        String fileId = output.lines().map(String::trim)
                .filter(line -> FILE_ID.matcher(line).matches())
                .findFirst()
                .orElseThrow(() -> new IOException("FastDFS 未返回有效文件标识"));
        return fileId;
    }

    /**
     * 下载指定 FastDFS 文件到临时路径。
     *
     * @param fileId FastDFS 文件标识
     * @param output 临时目标路径
     * @throws IOException 下载失败或标识无效时抛出
     */
    public void download(String fileId, Path output) throws IOException {
        validateId(fileId);
        run(properties.getDownloadCommand(), fileId, output.toString());
        if (!Files.isRegularFile(output) || Files.size(output) == 0) {
            throw new IOException("FastDFS 下载未生成有效文件");
        }
    }

    /**
     * 删除未完成上传产生的文件。
     *
     * @param fileId FastDFS 文件标识
     * @throws IOException 删除失败时抛出
     */
    public void delete(String fileId) throws IOException {
        validateId(fileId);
        try {
            run(properties.getDeleteCommand(), fileId);
        } catch (IOException exception) {
            if (exception.getMessage() != null
                    && exception.getMessage().startsWith("FastDFS 操作失败：delete file fail, error no: 2,")) {
                return;
            }
            throw exception;
        }
    }

    private void validateId(String fileId) throws IOException {
        if (fileId == null || !FILE_ID.matcher(fileId).matches()) {
            throw new IOException("FastDFS 文件标识无效");
        }
    }

    private String run(String command, String... arguments) throws IOException {
        Path output = Files.createTempFile("fastdfs-command-", ".log");
        try {
            java.util.List<String> commandLine = new java.util.ArrayList<>();
            commandLine.add(command);
            commandLine.add(properties.getFastdfsClientConfig());
            java.util.Collections.addAll(commandLine, arguments);
            Process process = new ProcessBuilder(commandLine)
                    .redirectErrorStream(true)
                    .redirectOutput(output.toFile())
                    .start();
            try {
                if (!process.waitFor(120, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                    throw new IOException("FastDFS 操作超时");
                }
            } catch (InterruptedException exception) {
                process.destroyForcibly();
                Thread.currentThread().interrupt();
                throw new IOException("FastDFS 操作中断", exception);
            }
            byte[] bytes;
            try (var input = Files.newInputStream(output)) {
                bytes = input.readNBytes(8192);
            }
            String result = new String(bytes, StandardCharsets.UTF_8).trim();
            if (process.exitValue() != 0) {
                throw new IOException("FastDFS 操作失败：" + result);
            }
            return result;
        } finally {
            Files.deleteIfExists(output);
        }
    }
}
