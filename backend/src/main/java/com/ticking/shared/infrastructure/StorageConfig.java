package com.ticking.shared.infrastructure;

import com.ticking.shared.api.FileStorage;
import io.minio.MinioClient;
import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Chooses where files go: a folder by default, or an S3-compatible bucket. */
@Configuration
@EnableConfigurationProperties(StorageConfig.Properties.class)
class StorageConfig {

    @Bean
    FileStorage fileStorage(Properties properties) {
        if (!"s3".equals(properties.type())) {
            return new FolderFileStorage(Path.of(properties.folder()));
        }
        MinioClient client = MinioClient.builder()
                .endpoint(properties.s3().endpoint())
                .credentials(properties.s3().accessKey(), properties.s3().secretKey())
                .build();
        return new S3FileStorage(client, properties.s3().bucket());
    }

    @ConfigurationProperties("ticking.storage")
    record Properties(String type, String folder, S3 s3) {

        record S3(String endpoint, String bucket, String accessKey, String secretKey) {}
    }
}
