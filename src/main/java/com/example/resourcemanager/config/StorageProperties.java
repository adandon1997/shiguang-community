package com.example.resourcemanager.config;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "resource.storage")
public class StorageProperties {

    private String root = "./storage";
    private String fastdfsClientConfig = "/etc/fdfs/client.conf";
    private String uploadCommand = "/usr/bin/fdfs_upload_file";
    private String downloadCommand = "/usr/bin/fdfs_download_file";
    private String deleteCommand = "/usr/bin/fdfs_delete_file";
    private long maxBytes = 52428800L;
    private Map<String, Category> categories = new LinkedHashMap<>();

    public String getRoot() {
        return root;
    }

    public void setRoot(String root) {
        this.root = root;
    }

    public long getMaxBytes() {
        return maxBytes;
    }

    public void setMaxBytes(long maxBytes) {
        this.maxBytes = maxBytes;
    }

    public Map<String, Category> getCategories() {
        return categories;
    }

    public void setCategories(Map<String, Category> categories) {
        this.categories = categories;
    }

    public String getFastdfsClientConfig() {
        return fastdfsClientConfig;
    }

    public void setFastdfsClientConfig(String fastdfsClientConfig) {
        this.fastdfsClientConfig = fastdfsClientConfig;
    }

    public String getUploadCommand() {
        return uploadCommand;
    }

    public void setUploadCommand(String uploadCommand) {
        this.uploadCommand = uploadCommand;
    }

    public String getDownloadCommand() {
        return downloadCommand;
    }

    public void setDownloadCommand(String downloadCommand) {
        this.downloadCommand = downloadCommand;
    }

    public String getDeleteCommand() {
        return deleteCommand;
    }

    public void setDeleteCommand(String deleteCommand) {
        this.deleteCommand = deleteCommand;
    }

    public static class Category {
        private String name;
        private String directory;
        private List<String> extensions;

        public String getName() {
            return name;
        }

        public void setName(String name) {
            this.name = name;
        }

        public String getDirectory() {
            return directory;
        }

        public void setDirectory(String directory) {
            this.directory = directory;
        }

        public List<String> getExtensions() {
            return extensions;
        }

        public void setExtensions(List<String> extensions) {
            this.extensions = extensions;
        }
    }
}
