package com.ticking.catalog.api;

import com.ticking.catalog.domain.FlyerImages;
import com.ticking.shared.api.ApiException;
import java.io.IOException;
import java.time.Duration;
import java.util.Optional;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequiredArgsConstructor
class FlyerController {

    private static final Pattern NAME = Pattern.compile("[a-f0-9]{64}(-thumb)?\\.webp");

    private final FlyerImages images;

    @PostMapping(path = "/api/producer/flyers", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('event:create')")
    FlyerResponse upload(@RequestParam("file") MultipartFile file) throws IOException {
        String key = images.store(file.getBytes());
        return new FlyerResponse(FlyerUrls.url(key), FlyerUrls.thumbnail(key));
    }

    /** Public. A name never changes its content, so browsers keep it. */
    @GetMapping("/api/files/flyers/{name}")
    ResponseEntity<byte[]> get(@PathVariable("name") String name) {
        Optional<byte[]> content = NAME.matcher(name).matches() ? images.read("flyers/" + name) : Optional.empty();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .contentType(MediaType.parseMediaType("image/webp"))
                .body(content.orElseThrow(
                        () -> new ApiException(HttpStatus.NOT_FOUND, "There is no file with that name.")));
    }

    record FlyerResponse(String url, String thumbnailUrl) {}
}
