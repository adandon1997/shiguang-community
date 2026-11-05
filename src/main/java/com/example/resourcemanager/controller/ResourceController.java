package com.example.resourcemanager.controller;

import com.example.resourcemanager.model.CategoryView;
import com.example.resourcemanager.model.CreateCategoryRequest;
import com.example.resourcemanager.model.FileView;
import com.example.resourcemanager.service.ResourceService;
import java.io.IOException;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class ResourceController {

    private final ResourceService service;

    public ResourceController(ResourceService service) {
        this.service = service;
    }

    @GetMapping("/api/categories")
    public List<CategoryView> categories() throws IOException {
        return service.categories();
    }

    @PostMapping("/api/categories")
    public CategoryView createCategory(@RequestBody CreateCategoryRequest request) throws IOException {
        return service.createCategory(request.name());
    }

    @GetMapping("/api/files")
    public List<FileView> list(@RequestParam String category) throws IOException {
        return service.list(category);
    }

    @PostMapping(value = "/api/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public List<FileView> upload(@RequestParam String category,
                                 @RequestParam("files") List<MultipartFile> files) throws IOException {
        return service.upload(category, files);
    }

    @DeleteMapping("/api/files/{category}/{id}")
    public ResponseEntity<Void> delete(@PathVariable String category, @PathVariable String id) throws IOException {
        service.delete(category, id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/files/{category}/{id}/thumbnail")
    public ResponseEntity<Resource> thumbnail(@PathVariable String category, @PathVariable String id) throws IOException {
        return service.thumbnail(category, id);
    }

    @GetMapping("/api/files/{category}/{id}")
    public ResponseEntity<Resource> download(@PathVariable String category,
                                                        @PathVariable String id) throws IOException {
        return service.download(category, id);
    }
}
