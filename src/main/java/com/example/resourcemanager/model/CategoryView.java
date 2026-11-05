package com.example.resourcemanager.model;

import java.util.List;

public record CategoryView(String code, String name, List<String> extensions, long maxBytes) {
}
