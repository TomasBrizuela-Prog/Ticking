package com.ticking.shared.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import com.ticking.shared.api.FileStorage;
import io.minio.MinioClient;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/** The S3 adapter against the same MinIO that docker-compose runs. */
@Testcontainers
class S3FileStorageTests {

    @Container
    @SuppressWarnings("resource")
    private static final GenericContainer<?> MINIO =
            new GenericContainer<>(DockerImageName.parse(
                    "cgr.dev/chainguard/minio@sha256:e4d7e793dd1057d6b5c1157100022f00b3f78ca562aded06e88a6c32f75cb9a6"))
                    .withCommand("server", "/data")
                    .withEnv("MINIO_ROOT_USER", "test-access")
                    .withEnv("MINIO_ROOT_PASSWORD", "test-secret-key")
                    .withExposedPorts(9000)
                    .waitingFor(Wait.forHttp("/minio/health/live").forPort(9000));

    @Test
    void storesAndReadsFilesCreatingTheBucket() {
        FileStorage storage = new S3FileStorage(
                MinioClient.builder()
                        .endpoint("http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000))
                        .credentials("test-access", "test-secret-key")
                        .build(),
                "ticking-test");

        assertThat(storage.get("flyers/missing.webp")).isEmpty();
        storage.put("flyers/one.webp", new byte[] {1, 2, 3}, "image/webp");
        storage.put("flyers/one.webp", new byte[] {1, 2, 3}, "image/webp");

        assertThat(storage.get("flyers/one.webp")).hasValueSatisfying(
                content -> assertThat(content).containsExactly(1, 2, 3));
        assertThat(storage.get("flyers/missing.webp")).isEmpty();
    }
}
