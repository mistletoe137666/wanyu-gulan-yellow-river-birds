package cn.wanyugulanlan.atlas;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.Charset;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Minimal read-only HTTP server bound to 127.0.0.1 that serves the packaged
 * site from APK assets. Supports GET/HEAD and single byte ranges, which the
 * Android media stack needs for seeking inside the migration videos.
 */
final class LocalHttpServer {

    private static final String TAG = "AtlasHttp";
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final Charset LATIN1 = Charset.forName("ISO-8859-1");
    private static final int FIRST_PORT = 18765;
    private static final int LAST_PORT = 18785;
    private static final int WORKER_THREADS = 10;
    private static final String ASSET_ROOT = "site";

    private final Context appContext;
    private final AssetManager assets;
    private final Map<String, SiteFile> files = new HashMap<String, SiteFile>();
    private final CountDownLatch readyLatch = new CountDownLatch(1);
    private final AtomicBoolean started = new AtomicBoolean(false);

    private volatile ServerSocket serverSocket;
    private volatile ExecutorService workers;
    private volatile int port = -1;
    private volatile Throwable startupError;

    LocalHttpServer(Context context) {
        this.appContext = context.getApplicationContext();
        this.assets = this.appContext.getAssets();
    }

    void start() {
        if (!started.compareAndSet(false, true)) {
            return;
        }
        Thread starter = new Thread(new Runnable() {
            @Override
            public void run() {
                startBlocking();
            }
        }, "atlas-http-starter");
        starter.setDaemon(true);
        starter.start();
    }

    boolean awaitReady(long timeoutMs) {
        try {
            if (!readyLatch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
                return false;
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
        return startupError == null && port > 0;
    }

    Throwable getStartupError() {
        return startupError;
    }

    String getBaseUrl() {
        int current = port;
        return current > 0 ? "http://127.0.0.1:" + current + "/" : null;
    }

    private void startBlocking() {
        try {
            loadManifest();
            ServerSocket bound = null;
            int boundPort = -1;
            IOException lastError = null;
            for (int candidate = FIRST_PORT; candidate <= LAST_PORT; candidate++) {
                ServerSocket socket = null;
                try {
                    socket = new ServerSocket();
                    socket.setReuseAddress(true);
                    socket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), candidate), 64);
                    bound = socket;
                    boundPort = candidate;
                    break;
                } catch (IOException e) {
                    lastError = e;
                    if (socket != null) {
                        try {
                            socket.close();
                        } catch (IOException ignored) {
                        }
                    }
                }
            }
            if (bound == null) {
                throw lastError != null ? lastError : new IOException("无法绑定本地端口");
            }
            serverSocket = bound;
            port = boundPort;
            workers = Executors.newFixedThreadPool(WORKER_THREADS);
            Thread acceptor = new Thread(new Runnable() {
                @Override
                public void run() {
                    acceptLoop();
                }
            }, "atlas-http-accept");
            acceptor.setDaemon(true);
            acceptor.start();
            Log.i(TAG, "ready " + getBaseUrl() + " files=" + files.size());
        } catch (Throwable t) {
            startupError = t;
            Log.e(TAG, "start failed", t);
        } finally {
            readyLatch.countDown();
        }
    }

    private void loadManifest() throws Exception {
        InputStream in = null;
        try {
            in = assets.open("site-manifest.json");
            ByteArrayOutputStream buffer = new ByteArrayOutputStream(65536);
            byte[] chunk = new byte[8192];
            int read;
            while ((read = in.read(chunk)) >= 0) {
                buffer.write(chunk, 0, read);
            }
            JSONObject root = new JSONObject(new String(buffer.toByteArray(), UTF8));
            JSONArray array = root.getJSONArray("files");
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                String path = item.getString("path");
                long size = item.getLong("size");
                String mime = item.optString("mime", "application/octet-stream");
                if (path == null || path.isEmpty()) {
                    continue;
                }
                files.put(path, new SiteFile(size, mime));
            }
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private void acceptLoop() {
        ServerSocket server = serverSocket;
        while (server != null && !server.isClosed()) {
            Socket socket = null;
            try {
                socket = server.accept();
                ExecutorService pool = workers;
                if (pool == null) {
                    socket.close();
                    continue;
                }
                pool.execute(new Connection(socket));
            } catch (IOException e) {
                if (server != null && !server.isClosed()) {
                    Log.w(TAG, "accept: " + e.getMessage());
                }
            } catch (Throwable t) {
                Log.w(TAG, "accept unexpected", t);
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (IOException ignored) {
                    }
                }
            }
        }
    }

    private final class Connection implements Runnable {

        private final Socket socket;

        Connection(Socket socket) {
            this.socket = socket;
        }

        @Override
        public void run() {
            InputStream in = null;
            OutputStream out = null;
            try {
                socket.setSoTimeout(20000);
                socket.setTcpNoDelay(true);
                in = new BufferedInputStream(socket.getInputStream(), 8192);
                out = new BufferedOutputStream(socket.getOutputStream(), 65536);
                serve(in, out);
            } catch (SocketTimeoutException e) {
                // Idle client; nothing to answer.
            } catch (IOException e) {
                // Broken pipe or a client that went away; expected on the loopback.
            } catch (Throwable t) {
                Log.w(TAG, "connection error", t);
            } finally {
                if (out != null) {
                    try {
                        out.flush();
                    } catch (IOException ignored) {
                    }
                }
                if (in != null) {
                    try {
                        in.close();
                    } catch (IOException ignored) {
                    }
                }
                if (out != null) {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                    }
                }
                try {
                    socket.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private void serve(InputStream in, OutputStream out) throws IOException {
        String requestLine = readLine(in, 8192);
        if (requestLine == null || requestLine.isEmpty()) {
            return;
        }
        String[] parts = requestLine.split(" ");
        if (parts.length < 2) {
            sendText(out, 400, "Bad Request", "错误请求", false);
            return;
        }
        String method = parts[0].toUpperCase(Locale.US);
        String target = parts[1];

        String rangeHeader = null;
        int headerBytes = 0;
        String line;
        while ((line = readLine(in, 8192)) != null) {
            if (line.isEmpty()) {
                break;
            }
            headerBytes += line.length() + 2;
            if (headerBytes > 32768) {
                sendText(out, 431, "Request Header Fields Too Large", "请求头过大", false);
                return;
            }
            int colon = line.indexOf(':');
            if (colon > 0) {
                String name = line.substring(0, colon).trim().toLowerCase(Locale.US);
                if ("range".equals(name)) {
                    rangeHeader = line.substring(colon + 1).trim();
                }
            }
        }

        boolean head = "HEAD".equals(method);
        if (!head && !"GET".equals(method)) {
            sendText(out, 405, "Method Not Allowed", "不支持的方法", false);
            return;
        }

        String rawPath = target;
        int cut = rawPath.indexOf('?');
        if (cut >= 0) {
            rawPath = rawPath.substring(0, cut);
        }
        cut = rawPath.indexOf('#');
        if (cut >= 0) {
            rawPath = rawPath.substring(0, cut);
        }
        if (rawPath.startsWith("http://") || rawPath.startsWith("https://")) {
            try {
                java.net.URI uri = new java.net.URI(rawPath);
                rawPath = uri.getRawPath();
            } catch (Exception e) {
                sendText(out, 400, "Bad Request", "错误请求", head);
                return;
            }
        }
        if (rawPath == null || !rawPath.startsWith("/")) {
            sendText(out, 400, "Bad Request", "错误请求", head);
            return;
        }

        String relative;
        try {
            relative = toRelativePath(rawPath);
        } catch (IllegalArgumentException e) {
            sendText(out, 400, "Bad Request", "错误请求", head);
            return;
        }

        SiteFile file = files.get(relative);
        if (file == null) {
            String last = relative.substring(relative.lastIndexOf('/') + 1);
            if (!last.contains(".")) {
                relative = "index.html";
                file = files.get(relative);
            }
        }
        if (file == null) {
            sendText(out, 404, "Not Found", "未找到资源", head);
            return;
        }

        Range range = parseRange(rangeHeader, file.size);
        if (range == Range.INVALID) {
            StringBuilder headers = new StringBuilder(192);
            headers.append("HTTP/1.1 416 Range Not Satisfiable\r\n");
            headers.append("Content-Type: text/plain; charset=utf-8\r\n");
            headers.append("Content-Length: 0\r\n");
            headers.append("Content-Range: bytes */").append(file.size).append("\r\n");
            headers.append("Accept-Ranges: bytes\r\n");
            headers.append("Connection: close\r\n\r\n");
            out.write(headers.toString().getBytes(LATIN1));
            out.flush();
            return;
        }

        long start = 0;
        long length = file.size;
        int status = 200;
        if (range != null) {
            start = range.start;
            length = range.end - range.start + 1;
            status = 206;
        }

        StringBuilder headers = new StringBuilder(288);
        headers.append("HTTP/1.1 ").append(status)
                .append(status == 206 ? " Partial Content" : " OK").append("\r\n");
        headers.append("Content-Type: ").append(file.mime).append("\r\n");
        headers.append("Content-Length: ").append(length).append("\r\n");
        headers.append("Accept-Ranges: bytes\r\n");
        if (status == 206) {
            headers.append("Content-Range: bytes ").append(start).append('-')
                    .append(start + length - 1).append('/').append(file.size).append("\r\n");
        }
        headers.append("Cache-Control: ")
                .append("index.html".equals(relative) ? "no-cache" : "public, max-age=86400")
                .append("\r\n");
        headers.append("X-Content-Type-Options: nosniff\r\n");
        headers.append("Connection: close\r\n\r\n");
        out.write(headers.toString().getBytes(LATIN1));

        if (!head && length > 0) {
            writeAssetBody(ASSET_ROOT + "/" + relative, start, length, out);
        }
        out.flush();
    }

    private static String toRelativePath(String rawPath) {
        String decoded = decodePath(rawPath);
        if (decoded.isEmpty() || "/".equals(decoded)) {
            return "index.html";
        }
        if (!decoded.startsWith("/")) {
            throw new IllegalArgumentException("path must be absolute");
        }
        String body = decoded.substring(1);
        if (body.isEmpty()) {
            return "index.html";
        }
        boolean trailingSlash = body.endsWith("/");
        String[] segments = body.split("/", -1);
        StringBuilder normalized = new StringBuilder(body.length());
        for (int i = 0; i < segments.length; i++) {
            String segment = segments[i];
            if (segment.isEmpty()) {
                if (i == segments.length - 1) {
                    continue;
                }
                throw new IllegalArgumentException("empty segment");
            }
            if (".".equals(segment) || "..".equals(segment)) {
                throw new IllegalArgumentException("dot segment");
            }
            if (normalized.length() > 0) {
                normalized.append('/');
            }
            normalized.append(segment);
        }
        String relative = normalized.toString();
        if (relative.isEmpty() || trailingSlash) {
            return "index.html";
        }
        return relative;
    }

    private static String decodePath(String raw) {
        StringBuilder result = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '%') {
                if (i + 2 >= raw.length()) {
                    throw new IllegalArgumentException("truncated escape");
                }
                int hi = Character.digit(raw.charAt(i + 1), 16);
                int lo = Character.digit(raw.charAt(i + 2), 16);
                if (hi < 0 || lo < 0) {
                    throw new IllegalArgumentException("bad escape");
                }
                int value = (hi << 4) | lo;
                if (value <= 0x20 || value >= 0x7F || value == '\\') {
                    throw new IllegalArgumentException("unsafe escape");
                }
                result.append((char) value);
                i += 2;
            } else {
                if (ch <= 0x20 || ch >= 0x7F || ch == '\\') {
                    throw new IllegalArgumentException("unsafe character");
                }
                result.append(ch);
            }
        }
        return result.toString();
    }

    private static Range parseRange(String header, long size) {
        if (header == null || header.isEmpty()) {
            return null;
        }
        String value = header.trim();
        if (!value.regionMatches(true, 0, "bytes=", 0, 6)) {
            return null;
        }
        String spec = value.substring(6).trim();
        if (spec.indexOf(',') >= 0) {
            return null;
        }
        int dash = spec.indexOf('-');
        if (dash < 0) {
            return Range.INVALID;
        }
        String first = spec.substring(0, dash).trim();
        String second = spec.substring(dash + 1).trim();
        try {
            long start;
            long end;
            if (first.isEmpty()) {
                long suffix = Long.parseLong(second);
                if (suffix <= 0) {
                    return Range.INVALID;
                }
                start = Math.max(0, size - suffix);
                end = size - 1;
            } else {
                start = Long.parseLong(first);
                end = second.isEmpty() ? size - 1 : Long.parseLong(second);
            }
            if (size <= 0 || start < 0 || start >= size || end < start) {
                return Range.INVALID;
            }
            if (end >= size) {
                end = size - 1;
            }
            return new Range(start, end);
        } catch (NumberFormatException e) {
            return Range.INVALID;
        }
    }

    private void writeAssetBody(String assetPath, long skip, long count, OutputStream out)
            throws IOException {
        if (count <= 0) {
            return;
        }
        AssetFileDescriptor descriptor = null;
        InputStream stream = null;
        try {
            try {
                descriptor = assets.openFd(assetPath);
                stream = descriptor.createInputStream();
            } catch (IOException compressed) {
                if (stream != null) {
                    try {
                        stream.close();
                    } catch (IOException ignored) {
                    }
                    stream = null;
                }
                if (descriptor != null) {
                    try {
                        descriptor.close();
                    } catch (IOException ignored) {
                    }
                    descriptor = null;
                }
                stream = assets.open(assetPath);
            }
            skipFully(stream, skip);
            byte[] buffer = new byte[65536];
            long remaining = count;
            while (remaining > 0) {
                int want = (int) Math.min(buffer.length, remaining);
                int read = stream.read(buffer, 0, want);
                if (read < 0) {
                    throw new IOException("资源提前结束");
                }
                out.write(buffer, 0, read);
                remaining -= read;
            }
        } finally {
            if (stream != null) {
                try {
                    stream.close();
                } catch (IOException ignored) {
                }
            }
            if (descriptor != null) {
                try {
                    descriptor.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private static void skipFully(InputStream stream, long count) throws IOException {
        long remaining = count;
        byte[] scratch = null;
        while (remaining > 0) {
            long skipped = stream.skip(remaining);
            if (skipped > 0) {
                remaining -= skipped;
                continue;
            }
            if (scratch == null) {
                scratch = new byte[8192];
            }
            int want = (int) Math.min(scratch.length, remaining);
            int read = stream.read(scratch, 0, want);
            if (read < 0) {
                throw new IOException("无法定位资源");
            }
            remaining -= read;
        }
    }

    private static String readLine(InputStream in, int maxChars) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(128);
        int value;
        boolean sawAny = false;
        while ((value = in.read()) >= 0) {
            sawAny = true;
            if (value == '\n') {
                break;
            }
            if (value != '\r') {
                buffer.write(value);
            }
            if (buffer.size() > maxChars) {
                throw new IOException("行过长");
            }
        }
        if (!sawAny) {
            return null;
        }
        return new String(buffer.toByteArray(), UTF8);
    }

    private static void sendText(OutputStream out, int status, String reason, String message,
            boolean head) throws IOException {
        byte[] body = message.getBytes(UTF8);
        StringBuilder headers = new StringBuilder(160);
        headers.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        headers.append("Content-Type: text/plain; charset=utf-8\r\n");
        headers.append("Content-Length: ").append(body.length).append("\r\n");
        headers.append("Cache-Control: no-store\r\n");
        headers.append("Connection: close\r\n\r\n");
        out.write(headers.toString().getBytes(LATIN1));
        if (!head) {
            out.write(body);
        }
        out.flush();
    }

    private static final class SiteFile {
        final long size;
        final String mime;

        SiteFile(long size, String mime) {
            this.size = size;
            this.mime = mime;
        }
    }

    private static final class Range {
        static final Range INVALID = new Range(-1, -1);

        final long start;
        final long end;

        Range(long start, long end) {
            this.start = start;
            this.end = end;
        }
    }
}