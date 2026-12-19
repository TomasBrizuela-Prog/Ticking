package com.ticking.shared.api;

import java.util.Optional;

/** Where uploaded files are kept. Keys are paths such as {@code flyers/abc.webp}. */
public interface FileStorage {

    /** Writing the same key again replaces the file, so repeating an upload is harmless. */
    void put(String key, byte[] content, String contentType);

    Optional<byte[]> get(String key);
}
