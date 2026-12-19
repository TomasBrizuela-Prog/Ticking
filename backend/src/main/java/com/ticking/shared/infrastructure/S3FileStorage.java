package com.ticking.shared.infrastructure;

import com.ticking.shared.api.FileStorage;
import io.minio.BucketExistsArgs;
import io.minio.GetObjectArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.errors.ErrorResponseException;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.Optional;

/** Keeps files in a bucket of any S3-compatible storage (MinIO locally). */
class S3FileStorage implements FileStorage {

    private final MinioClient client;
    private final String bucket;
    private volatile boolean bucketReady;

    S3FileStorage(MinioClient client, String bucket) {
        this.client = client;
        this.bucket = bucket;
    }

    @Override
    public void put(String key, byte[] content, String contentType) {
        try {
            ensureBucket();
            client.putObject(PutObjectArgs.builder()
                    .bucket(bucket)
                    .object(key)
                    .stream(new ByteArrayInputStream(content), content.length, -1)
                    .contentType(contentType)
                    .build());
        } catch (Exception exception) {
            throw new IllegalStateException("Could not store " + key, exception);
        }
    }

    @Override
    public Optional<byte[]> get(String key) {
        try (InputStream file = client.getObject(
                GetObjectArgs.builder().bucket(bucket).object(key).build())) {
            return Optional.of(file.readAllBytes());
        } catch (ErrorResponseException exception) {
            String code = exception.errorResponse().code();
            if ("NoSuchKey".equals(code) || "NoSuchBucket".equals(code)) {
                return Optional.empty();
            }
            throw new IllegalStateException("Could not read " + key, exception);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not read " + key, exception);
        }
    }

    /** Created on the first upload, so the application starts even if the storage is not up yet. */
    private void ensureBucket() throws Exception {
        if (!bucketReady) {
            if (!client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())) {
                client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
            }
            bucketReady = true;
        }
    }
}
