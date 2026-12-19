package com.ticking.payments;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.ticking.payments.domain.SecretCipher;
import java.util.Base64;
import org.junit.jupiter.api.Test;

class SecretCipherTest {

    private final SecretCipher cipher = new SecretCipher(Base64.getEncoder().encodeToString(new byte[32]));

    @Test
    void encryptsDifferentlyEveryTimeAndOnlyOpensForItsOwner() {
        String first = cipher.encrypt("APP_USR-token", "org-1");
        String second = cipher.encrypt("APP_USR-token", "org-1");

        assertThat(first).isNotEqualTo(second).doesNotContain("APP_USR");
        assertThat(cipher.decrypt(first, "org-1")).isEqualTo("APP_USR-token");
        assertThatThrownBy(() -> cipher.decrypt(first, "org-2")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void refusesWhatWasChangedOrEncryptedWithAnotherKey() {
        byte[] sealed = Base64.getDecoder().decode(cipher.encrypt("secret", "owner"));
        sealed[sealed.length - 1] ^= 1;
        SecretCipher other = new SecretCipher(Base64.getEncoder().encodeToString("x".repeat(32).getBytes()));

        assertThatThrownBy(() -> cipher.decrypt(Base64.getEncoder().encodeToString(sealed), "owner"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> other.decrypt(cipher.encrypt("secret", "owner"), "owner"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void recognisesOnlyTheTokensItSigned() {
        String token = cipher.newSignedToken();

        assertThat(cipher.isSigned(token)).isTrue();
        assertThat(cipher.isSigned(token + "x")).isFalse();
        assertThat(cipher.isSigned("x" + token)).isFalse();
        assertThat(cipher.isSigned("unsigned")).isFalse();
    }

    @Test
    void aKeyOfTheWrongSizeIsRejectedAtStartup() {
        assertThatThrownBy(() -> new SecretCipher(Base64.getEncoder().encodeToString(new byte[16])))
                .isInstanceOf(IllegalStateException.class);
    }
}
