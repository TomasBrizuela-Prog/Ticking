package com.ticking.catalog.domain;

import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.FileStorage;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Turns an uploaded image into the two files the site serves. The image is decoded and encoded
 * again, so nothing but pixels survives from what was uploaded.
 */
@Service
public class FlyerImages {

    public static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final int MAX_SIDE = 8000;
    private static final long MAX_PIXELS = 40_000_000;
    private static final int FULL_SIDE = 1600;
    private static final int THUMBNAIL_SIDE = 400;
    private static final float QUALITY = 0.85f;
    private static final Set<String> FORMATS = Set.of("jpeg", "png", "webp");

    private final FileStorage storage;

    public FlyerImages(FileStorage storage) {
        this.storage = storage;
    }

    /**
     * Stores the flyer and its thumbnail and returns the key of the flyer. The key comes from the
     * content, so uploading the same image twice stores it once.
     */
    public String store(byte[] upload) {
        if (upload.length > MAX_BYTES) {
            throw invalid("The image can weigh up to 2 MB.");
        }
        BufferedImage image = decode(upload);
        byte[] full = encode(fit(image, FULL_SIDE));
        String key = "flyers/" + sha256(full) + ".webp";
        storage.put(thumbnailKey(key), encode(fit(image, THUMBNAIL_SIDE)), "image/webp");
        storage.put(key, full, "image/webp");
        return key;
    }

    public Optional<byte[]> read(String key) {
        return storage.get(key);
    }

    public static String thumbnailKey(String key) {
        return key.replace(".webp", "-thumb.webp");
    }

    private static BufferedImage decode(byte[] upload) {
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(upload))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw invalid("Upload a JPG, PNG or WebP image.");
            }
            ImageReader reader = readers.next();
            try {
                if (!FORMATS.contains(reader.getFormatName().toLowerCase(Locale.ROOT))) {
                    throw invalid("Upload a JPG, PNG or WebP image.");
                }
                reader.setInput(input);
                // Checked before decoding: a small file can describe an enormous picture.
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width > MAX_SIDE || height > MAX_SIDE || (long) width * height > MAX_PIXELS) {
                    throw invalid("The image is too large.");
                }
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IndexOutOfBoundsException exception) {
            throw invalid("The image could not be read.");
        }
    }

    /** Scales down to the longest side allowed; smaller images keep their size. */
    private static BufferedImage fit(BufferedImage image, int longestSide) {
        double scale = Math.min(1, (double) longestSide / Math.max(image.getWidth(), image.getHeight()));
        int width = Math.max(1, (int) Math.round(image.getWidth() * scale));
        int height = Math.max(1, (int) Math.round(image.getHeight() * scale));
        int type = image.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        BufferedImage result = new BufferedImage(width, height, type);
        Graphics2D graphics = result.createGraphics();
        graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        graphics.drawImage(image, 0, 0, width, height, null);
        graphics.dispose();
        return result;
    }

    private static byte[] encode(BufferedImage image) {
        ImageWriter writer = ImageIO.getImageWritersByMIMEType("image/webp").next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ImageOutputStream output = ImageIO.createImageOutputStream(bytes)) {
            ImageWriteParam settings = writer.getDefaultWriteParam();
            settings.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            settings.setCompressionType("Lossy");
            settings.setCompressionQuality(QUALITY);
            writer.setOutput(output);
            writer.write(null, new IIOImage(image, null, null), settings);
        } catch (IOException exception) {
            throw new IllegalStateException("Could not encode the image", exception);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static String sha256(byte[] content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }
}
