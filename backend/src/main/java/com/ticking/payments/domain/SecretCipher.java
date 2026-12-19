package com.ticking.payments.domain;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Encrypts what is stored about seller accounts (AES-256-GCM) and signs the OAuth state. Each
 * ciphertext is bound to its owner, so one cannot be moved to another row.
 */
@Component
public class SecretCipher {

    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String MAC = "HmacSHA256";
    private static final int KEY_BYTES = 32;
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();

    private final SecureRandom random = new SecureRandom();
    private final byte[] key;

    public SecretCipher(@Value("${ticking.payments.encryption-key}") String base64Key) {
        this.key = base64Key.isBlank() ? null : Base64.getDecoder().decode(base64Key.strip());
        if (key != null && key.length != KEY_BYTES) {
            throw new IllegalStateException("TICKING_ENCRYPTION_KEY must be 32 bytes in base64.");
        }
    }

    public boolean isConfigured() {
        return key != null;
    }

    /** Base64 of a fresh IV followed by the ciphertext and its tag. */
    public String encrypt(String clear, String owner) {
        byte[] iv = new byte[IV_BYTES];
        random.nextBytes(iv);
        byte[] sealed = run(Cipher.ENCRYPT_MODE, iv, owner, clear.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder()
                .encodeToString(ByteBuffer.allocate(IV_BYTES + sealed.length).put(iv).put(sealed).array());
    }

    /** Fails if the text was changed, or was encrypted for another owner or with another key. */
    public String decrypt(String encrypted, String owner) {
        ByteBuffer bytes = ByteBuffer.wrap(Base64.getDecoder().decode(encrypted));
        byte[] iv = new byte[IV_BYTES];
        bytes.get(iv);
        byte[] sealed = new byte[bytes.remaining()];
        bytes.get(sealed);
        return new String(run(Cipher.DECRYPT_MODE, iv, owner, sealed), StandardCharsets.UTF_8);
    }

    /** A random value followed by its signature. */
    public String newSignedToken() {
        String nonce = randomToken();
        return nonce + "." + sign(nonce);
    }

    public boolean isSigned(String token) {
        int dot = token.indexOf('.');
        return dot > 0 && MessageDigest.isEqual(
                sign(token.substring(0, dot)).getBytes(StandardCharsets.UTF_8),
                token.substring(dot + 1).getBytes(StandardCharsets.UTF_8));
    }

    /** 32 random bytes, safe in a URL. It also works as a PKCE verifier. */
    public String randomToken() {
        byte[] bytes = new byte[KEY_BYTES];
        random.nextBytes(bytes);
        return URL.encodeToString(bytes);
    }

    public static String sha256Hex(String text) {
        return HexFormat.of().formatHex(sha256(text));
    }

    /** The S256 challenge of a PKCE verifier. */
    public static String challengeOf(String verifier) {
        return URL.encodeToString(sha256(verifier));
    }

    private static byte[] sha256(String text) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("SHA-256 is missing", exception);
        }
    }

    private String sign(String text) {
        try {
            Mac mac = Mac.getInstance(MAC);
            mac.init(new SecretKeySpec(requireKey(), MAC));
            return URL.encodeToString(mac.doFinal(("oauth-state:" + text).getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Cannot sign", exception);
        }
    }

    private byte[] run(int mode, byte[] iv, String owner, byte[] input) {
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(mode, new SecretKeySpec(requireKey(), "AES"), new GCMParameterSpec(TAG_BITS, iv));
            cipher.updateAAD(owner.getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(input);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Cannot read or write a stored secret", exception);
        }
    }

    private byte[] requireKey() {
        if (key == null) {
            throw new IllegalStateException("TICKING_ENCRYPTION_KEY is not set.");
        }
        return key;
    }
}
