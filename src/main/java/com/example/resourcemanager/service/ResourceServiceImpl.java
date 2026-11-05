package com.example.resourcemanager.service;

import com.example.resourcemanager.config.StorageProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.resourcemanager.model.CategoryView;
import com.example.resourcemanager.model.FileView;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriUtils;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

@Service
public class ResourceServiceImpl implements ResourceService {

    private static final Pattern FILE_ID = Pattern.compile("[0-9a-f-]{36}--[^/\\\\]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern CUSTOM_CODE = Pattern.compile("folder-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    private static final String CUSTOM_DIRECTORY = ".custom";
    private static final String CATEGORY_NAME_FILE = ".category-name";
    private final StorageProperties properties;
    private final FastDfsStorage fastDfs;
    private final ObjectMapper mapper;

    public ResourceServiceImpl(StorageProperties properties, FastDfsStorage fastDfs, ObjectMapper mapper) {
        this.properties = properties;
        this.fastDfs = fastDfs;
        this.mapper = mapper;
    }

    private record StoredFile(String id, String fastDfsId, String sha256, long size, java.time.Instant uploadedAt) {
    }

    @Override
    public List<CategoryView> categories() throws IOException {
        List<CategoryView> result = new ArrayList<>(properties.getCategories().entrySet().stream()
                .map(entry -> new CategoryView(entry.getKey(), entry.getValue().getName(),
                        entry.getValue().getExtensions(), properties.getMaxBytes()))
                .toList());
        Path customRoot = customRoot();
        try (var directories = Files.list(customRoot)) {
            for (Path directory : directories.toList()) {
                String code = directory.getFileName().toString();
                if (CUSTOM_CODE.matcher(code).matches() && Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
                    StorageProperties.Category category = customCategory(code);
                    result.add(new CategoryView(code, category.getName(), category.getExtensions(), properties.getMaxBytes()));
                }
            }
        }
        return result;
    }

    @Override
    public synchronized CategoryView createCategory(String name) throws IOException {
        if (name == null) {
            throw badRequest("请输入目录名称");
        }
        String cleanName = name.trim();
        if (cleanName.isEmpty() || cleanName.length() > 80 || cleanName.equals(".")
                || cleanName.equals("..") || cleanName.contains("/") || cleanName.contains("\\")
                || cleanName.chars().anyMatch(Character::isISOControl)) {
            throw badRequest("目录名称须为 1 到 80 个字符，不能包含路径分隔符或控制字符");
        }
        if (categories().stream().anyMatch(category -> category.name().equalsIgnoreCase(cleanName))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "目录名称已存在");
        }
        String code = "folder-" + UUID.randomUUID();
        Path custom = customRoot();
        Path temporary = Files.createTempDirectory(custom, ".new-");
        try {
            Files.writeString(temporary.resolve(CATEGORY_NAME_FILE), cleanName, StandardCharsets.UTF_8);
            Files.move(temporary, custom.resolve(code));
        } catch (IOException exception) {
            Files.deleteIfExists(temporary.resolve(CATEGORY_NAME_FILE));
            Files.deleteIfExists(temporary);
            throw exception;
        }
        return new CategoryView(code, cleanName, customExtensions(), properties.getMaxBytes());
    }

    @Override
    public List<FileView> list(String category) throws IOException {
        Path directory = categoryDirectory(category);
        List<FileView> results = new ArrayList<>();
        try (var files = Files.list(directory)) {
            for (Path file : files.toList()) {
                if (Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)
                        && FILE_ID.matcher(file.getFileName().toString()).matches()) {
                    results.add(toView(category, file));
                }
            }
        }
        Path metadataDirectory = metadataDirectory(directory);
        try (var metadataFiles = Files.list(metadataDirectory)) {
            for (Path metadataFile : metadataFiles.toList()) {
                if (Files.isRegularFile(metadataFile, LinkOption.NOFOLLOW_LINKS)
                        && metadataFile.getFileName().toString().matches("[0-9a-f-]{36}\\.json")) {
                    StoredFile stored = mapper.readValue(metadataFile.toFile(), StoredFile.class);
                    if (!FILE_ID.matcher(stored.id()).matches()
                            || !metadataFile.getFileName().toString().equals(stored.id().substring(0, 36) + ".json")) {
                        throw new IOException("资源元数据无效");
                    }
                    results.add(toView(category, stored));
                }
            }
        }
        results.sort(Comparator.comparing(FileView::uploadedAt).reversed());
        return results;
    }

    @Override
    public List<FileView> upload(String category, List<MultipartFile> files) throws IOException {
        StorageProperties.Category categoryConfig = category(category);
        if (files == null || files.isEmpty()) {
            throw badRequest("请选择要上传的文件");
        }
        for (MultipartFile file : files) {
            validate(file, categoryConfig);
        }
        Path directory = categoryDirectory(category);
        Path metadataDirectory = metadataDirectory(directory);
        List<Path> createdMetadata = new ArrayList<>();
        List<String> uploadedFiles = new ArrayList<>();
        try {
            List<FileView> results = new ArrayList<>();
            for (MultipartFile file : files) {
                String name = file.getOriginalFilename();
                String id = UUID.randomUUID() + "--" + name;
                String suffix = name.substring(name.lastIndexOf('.'));
                Path temporary = Files.createTempFile(directory, ".upload-", suffix);
                try {
                    try (InputStream input = file.getInputStream()) {
                        Files.copy(input, temporary, StandardCopyOption.REPLACE_EXISTING);
                    }
                    String sha256 = sha256(temporary);
                    String fastDfsId = fastDfs.upload(temporary);
                    uploadedFiles.add(fastDfsId);
                    StoredFile stored = new StoredFile(id, fastDfsId, sha256, Files.size(temporary), java.time.Instant.now());
                    Path metadata = metadataDirectory.resolve(id.substring(0, 36) + ".json");
                    Path staged = Files.createTempFile(metadataDirectory, ".metadata-", ".tmp");
                    try {
                        mapper.writeValue(staged.toFile(), stored);
                        Files.move(staged, metadata);
                    } finally {
                        Files.deleteIfExists(staged);
                    }
                    createdMetadata.add(metadata);
                    results.add(toView(category, stored));
                } finally {
                    Files.deleteIfExists(temporary);
                }
            }
            return results;
        } catch (IOException | RuntimeException exception) {
            for (int index = uploadedFiles.size() - 1; index >= 0; index--) {
                boolean canDeleteRemote = true;
                if (index < createdMetadata.size()) {
                    try {
                        Files.deleteIfExists(createdMetadata.get(index));
                    } catch (IOException cleanupError) {
                        canDeleteRemote = false;
                        exception.addSuppressed(cleanupError);
                    }
                }
                if (canDeleteRemote) {
                    try {
                        fastDfs.delete(uploadedFiles.get(index));
                    } catch (IOException cleanupError) {
                        exception.addSuppressed(cleanupError);
                    }
                }
            }
            throw exception;
        }
    }

    @Override
    public void delete(String category, String id) throws IOException {
        if (id == null || !FILE_ID.matcher(id).matches()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
        }
        Path directory = categoryDirectory(category);
        Path local = directory.resolve(id);
        if (Files.isRegularFile(local, LinkOption.NOFOLLOW_LINKS)) {
            Files.delete(local);
            return;
        }
        Path metadata = metadataDirectory(directory).resolve(id.substring(0, 36) + ".json");
        if (!Files.isRegularFile(metadata, LinkOption.NOFOLLOW_LINKS)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
        }
        StoredFile stored = mapper.readValue(metadata.toFile(), StoredFile.class);
        if (!id.equals(stored.id())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
        }
        fastDfs.delete(stored.fastDfsId());
        Files.delete(metadata);
    }

    @Override
    public ResponseEntity<Resource> thumbnail(String category, String id) throws IOException {
        if (id != null && id.toLowerCase(Locale.ROOT).endsWith(".webp")) {
            Resource original = download(category, id).getBody();
            return ResponseEntity.ok().contentType(MediaType.parseMediaType("image/webp"))
                    .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600").body(original);
        }
        if (id == null || !id.toLowerCase(Locale.ROOT).matches(".*\\.(jpg|jpeg|png|gif)$")) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "不支持生成缩略图");
        }
        Resource original = download(category, id).getBody();
        if (original == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "图片不存在");
        }
        try (InputStream input = original.getInputStream();
             javax.imageio.stream.ImageInputStream imageInput = javax.imageio.ImageIO.createImageInputStream(input)) {
            if (imageInput == null) throw new IOException("图片无法读取");
            var readers = javax.imageio.ImageIO.getImageReaders(imageInput);
            if (!readers.hasNext()) throw new IOException("图片格式不支持");
            var reader = readers.next();
            try {
                reader.setInput(imageInput, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > 100_000_000L) {
                    throw new IOException("图片尺寸超出限制");
                }
                var params = reader.getDefaultReadParam();
                int sample = Math.max(1, (int) Math.ceil(Math.max(width, height) / 320.0));
                params.setSourceSubsampling(sample, sample, 0, 0);
                var decoded = reader.read(0, params);
                var canvas = new java.awt.image.BufferedImage(decoded.getWidth(), decoded.getHeight(), java.awt.image.BufferedImage.TYPE_INT_RGB);
                var graphics = canvas.createGraphics();
                try {
                    graphics.setColor(java.awt.Color.WHITE);
                    graphics.fillRect(0, 0, canvas.getWidth(), canvas.getHeight());
                    graphics.drawImage(decoded, 0, 0, null);
                } finally {
                    graphics.dispose();
                }
                var output = new java.io.ByteArrayOutputStream();
                if (!javax.imageio.ImageIO.write(canvas, "jpeg", output)) throw new IOException("缩略图生成失败");
                return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                        .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                        .body(new ByteArrayResource(output.toByteArray()));
            } finally {
                reader.dispose();
            }
        }
    }

    @Override
    public ResponseEntity<Resource> download(String category, String id) throws IOException {
        if (id == null || !FILE_ID.matcher(id).matches()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
        }
        Path directory = categoryDirectory(category);
        Path local = directory.resolve(id);
        Resource resource;
        if (Files.isRegularFile(local, LinkOption.NOFOLLOW_LINKS)) {
            resource = new FileSystemResource(local);
        } else {
            Path metadata = metadataDirectory(directory).resolve(id.substring(0, 36) + ".json");
            if (!Files.isRegularFile(metadata, LinkOption.NOFOLLOW_LINKS)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
            }
            StoredFile stored = mapper.readValue(metadata.toFile(), StoredFile.class);
            if (!id.equals(stored.id())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文件不存在");
            }
            Path tempDirectory = Files.createTempDirectory("fastdfs-download-");
            Path temporary = tempDirectory.resolve("download");
            try {
                fastDfs.download(stored.fastDfsId(), temporary);
                if (Files.size(temporary) != stored.size() || !sha256(temporary).equals(stored.sha256())) {
                    throw new IOException("FastDFS 文件完整性校验失败");
                }
                resource = new ByteArrayResource(Files.readAllBytes(temporary));
            } finally {
                Files.deleteIfExists(temporary);
                Files.deleteIfExists(tempDirectory);
            }
        }
        String name = id.substring(id.indexOf("--") + 2);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(name, StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(resource);
    }

    private Path metadataDirectory(Path directory) throws IOException {
        Path metadata = directory.resolve(".fastdfs");
        if (Files.isSymbolicLink(metadata)) {
            throw new IOException("资源元数据目录不能是符号链接");
        }
        Files.createDirectories(metadata);
        if (!metadata.toRealPath().startsWith(directory.toRealPath())) {
            throw new IOException("资源元数据目录无效");
        }
        return metadata;
    }

    private String sha256(Path file) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = Files.newInputStream(file)) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    digest.update(buffer, 0, count);
                }
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 不可用", exception);
        }
    }

    private FileView toView(String category, StoredFile stored) {
        String id = stored.id();
        String url = "/api/files/" + UriUtils.encodePathSegment(category, StandardCharsets.UTF_8)
                + "/" + UriUtils.encodePathSegment(id, StandardCharsets.UTF_8);
        return new FileView(id, id.substring(id.indexOf("--") + 2), stored.size(),
                stored.uploadedAt(), category, url);
    }

    private StorageProperties.Category category(String code) throws IOException {
        StorageProperties.Category value = properties.getCategories().get(code);
        if (value == null && code != null && CUSTOM_CODE.matcher(code).matches()) {
            return customCategory(code);
        }
        if (value == null) {
            throw badRequest("不支持的资源类型");
        }
        return value;
    }

    private Path customRoot() throws IOException {
        Path root = Path.of(properties.getRoot()).toAbsolutePath().normalize();
        Files.createDirectories(root);
        Path realRoot = root.toRealPath();
        Path custom = realRoot.resolve(CUSTOM_DIRECTORY);
        if (Files.isSymbolicLink(custom)) {
            throw new IllegalStateException("自定义资源目录不能为符号链接");
        }
        Files.createDirectories(custom);
        if (!custom.toRealPath().startsWith(realRoot)) {
            throw new IllegalStateException("自定义资源目录不能指向存储根目录之外");
        }
        return custom;
    }

    private StorageProperties.Category customCategory(String code) throws IOException {
        Path directory = customRoot().resolve(code);
        Path nameFile = directory.resolve(CATEGORY_NAME_FILE);
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)
                || !Files.isRegularFile(nameFile, LinkOption.NOFOLLOW_LINKS)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "资源目录不存在");
        }
        StorageProperties.Category category = new StorageProperties.Category();
        category.setName(Files.readString(nameFile, StandardCharsets.UTF_8));
        category.setDirectory(CUSTOM_DIRECTORY + "/" + code);
        category.setExtensions(customExtensions());
        return category;
    }

    private List<String> customExtensions() {
        return properties.getCategories().values().stream()
                .flatMap(category -> category.getExtensions().stream())
                .distinct()
                .toList();
    }

    private Path categoryDirectory(String code) throws IOException {
        StorageProperties.Category category = category(code);
        Path root = Path.of(properties.getRoot()).toAbsolutePath().normalize();
        Files.createDirectories(root);
        Path realRoot = root.toRealPath();
        Path relative = Path.of(category.getDirectory());
        if (relative.isAbsolute() || relative.normalize().startsWith("..")) {
            throw new IllegalStateException("资源目录配置无效");
        }
        Path directory = realRoot.resolve(relative).normalize();
        if (!directory.startsWith(realRoot)) {
            throw new IllegalStateException("资源目录超出存储根目录");
        }
        Path current = realRoot;
        for (Path part : realRoot.relativize(directory)) {
            current = current.resolve(part);
            if (Files.isSymbolicLink(current)) {
                throw new IllegalStateException("资源目录不能包含符号链接");
            }
            Files.createDirectories(current);
            if (!current.toRealPath().startsWith(realRoot)) {
                throw new IllegalStateException("资源目录不能指向存储根目录之外");
            }
        }
        return current;
    }

    private void validate(MultipartFile file, StorageProperties.Category category) {
        String name = file.getOriginalFilename();
        if (name == null || name.isBlank() || name.length() > 180 || name.contains("/")
                || name.contains("\\") || name.chars().anyMatch(Character::isISOControl)) {
            throw badRequest("文件名无效");
        }
        if (file.isEmpty() || file.getSize() > properties.getMaxBytes()) {
            throw badRequest("文件为空或超过大小限制");
        }
        int dot = name.lastIndexOf('.');
        String extension = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        boolean allowed = category.getExtensions().stream().anyMatch(value -> value.equalsIgnoreCase(extension));
        if (!allowed) {
            throw badRequest("文件类型不符合所选资源类型：" + name);
        }
    }

    private FileView toView(String category, Path file) throws IOException {
        String id = file.getFileName().toString();
        String url = "/api/files/" + UriUtils.encodePathSegment(category, StandardCharsets.UTF_8)
                + "/" + UriUtils.encodePathSegment(id, StandardCharsets.UTF_8);
        return new FileView(id, id.substring(id.indexOf("--") + 2), Files.size(file),
                Files.getLastModifiedTime(file, LinkOption.NOFOLLOW_LINKS).toInstant(), category, url);
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
