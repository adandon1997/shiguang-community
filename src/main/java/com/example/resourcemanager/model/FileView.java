package com.example.resourcemanager.model;

import java.time.Instant;

public record FileView(String id, String name, long size, Instant uploadedAt,
                       String category, String downloadUrl) {
}
