package cn.wanyugulanlan.atlas;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.MediaController;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.VideoView;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/**
 * Fullscreen playback for the migration films. The video is copied once from
 * the uncompressed APK asset into the app cache and then played from disk, so
 * playback never depends on the HTTP stack or on network access.
 */
public final class VideoActivity extends Activity {

    public static final String EXTRA_VIDEO_URL = "cn.wanyugulanlan.atlas.EXTRA_VIDEO_URL";

    private static final String TAG = "AtlasVideo";

    private FrameLayout root;
    private VideoView videoView;
    private MediaController controller;
    private TextView status;
    private ProgressBar progress;
    private Button actionButton;

    private String requestedUrl;
    private boolean prepared;
    private boolean resumed;
    private boolean playWhenPrepared;
    private int generation;

    private final Handler handler = new Handler(Looper.getMainLooper());

    private Runnable pendingAction;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setBackgroundDrawableResource(android.R.color.black);
        enterImmersiveMode();
        buildUi();

        requestedUrl = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_VIDEO_URL);
        openRequestedVideo(requestedUrl);
    }

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);

        videoView = new VideoView(this);
        videoView.setBackgroundColor(Color.BLACK);
        root.addView(videoView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER);
        center.setPadding(dp(24), dp(24), dp(24), dp(24));
        root.addView(center, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        status = new TextView(this);
        status.setTextColor(Color.rgb(236, 231, 220));
        status.setTextSize(16f);
        status.setGravity(Gravity.CENTER);
        status.setText(R.string.video_loading);
        center.addView(status);

        progress = new ProgressBar(this);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(34), dp(34));
        progressParams.topMargin = dp(16);
        progressParams.gravity = Gravity.CENTER_HORIZONTAL;
        center.addView(progress, progressParams);

        actionButton = new Button(this);
        actionButton.setVisibility(View.GONE);
        actionButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Runnable action = pendingAction;
                if (action != null) {
                    action.run();
                }
            }
        });
        LinearLayout.LayoutParams actionParams =
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT);
        actionParams.topMargin = dp(20);
        actionParams.gravity = Gravity.CENTER_HORIZONTAL;
        center.addView(actionButton, actionParams);

        controller = new MediaController(this);
        controller.setAnchorView(videoView);
        controller.setMediaPlayer(videoView);
        videoView.setMediaController(controller);

        videoView.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            @Override
            public void onPrepared(MediaPlayer mp) {
                prepared = true;
                hideOverlays();
                if (controller != null) {
                    controller.show(0);
                }
                if (playWhenPrepared && resumed) {
                    videoView.start();
                }
            }
        });

        videoView.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
            @Override
            public void onCompletion(MediaPlayer mp) {
                prepared = false;
                playWhenPrepared = false;
                showAction(R.string.video_replay, R.string.video_finished, new Runnable() {
                    @Override
                    public void run() {
                        hideOverlays();
                        prepared = true;
                        playWhenPrepared = true;
                        videoView.seekTo(0);
                        videoView.start();
                        if (controller != null) {
                            controller.show(0);
                        }
                    }
                });
            }
        });

        videoView.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            @Override
            public boolean onError(MediaPlayer mp, int what, int extra) {
                Log.w(TAG, "playback error what=" + what + " extra=" + extra);
                prepared = false;
                playWhenPrepared = false;
                showAction(R.string.video_retry, R.string.video_failed, new Runnable() {
                    @Override
                    public void run() {
                        openRequestedVideo(requestedUrl);
                    }
                });
                return true;
            }
        });
    }

    private void openRequestedVideo(String url) {
        generation++;
        prepared = false;
        playWhenPrepared = false;
        hideOverlays();

        final String assetPath = assetPathFor(url);
        if (assetPath == null) {
            showInvalid();
            return;
        }

        status.setVisibility(View.VISIBLE);
        status.setText(R.string.video_loading);
        progress.setVisibility(View.VISIBLE);
        actionButton.setVisibility(View.GONE);

        final int token = generation;
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String cached;
                try {
                    cached = cacheVideo(assetPath);
                } catch (Throwable t) {
                    Log.w(TAG, "cache video failed", t);
                    handler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (token == generation && !isFinishing()) {
                                showAction(R.string.video_retry, R.string.video_failed, new Runnable() {
                                    @Override
                                    public void run() {
                                        openRequestedVideo(requestedUrl);
                                    }
                                });
                            }
                        }
                    });
                    return;
                }
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (token != generation || isFinishing()) {
                            return;
                        }
                        startPlayback(cached);
                    }
                });
            }
        }, "atlas-video-cache").start();
    }

    private void startPlayback(String path) {
        videoView.stopPlayback();
        videoView.setVideoURI(Uri.fromFile(new File(path)));
        videoView.requestFocus();
        playWhenPrepared = true;
        prepared = false;
        status.setVisibility(View.VISIBLE);
        status.setText(R.string.video_loading);
        progress.setVisibility(View.VISIBLE);
        actionButton.setVisibility(View.GONE);
    }

    private String cacheVideo(String assetPath) throws IOException {
        long expected = -1;
        AssetFileDescriptor descriptor = null;
        try {
            descriptor = getAssets().openFd(assetPath);
            expected = descriptor.getLength();
        } catch (IOException ignored) {
            // Compressed asset: the exact length is unknown here.
        } finally {
            if (descriptor != null) {
                try {
                    descriptor.close();
                } catch (IOException ignored) {
                }
            }
        }

        File dir = new File(getCacheDir(), "video");
        if (!dir.exists() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("无法创建视频缓存目录");
        }

        String name = sanitizeName(assetPath) + "-" + packageStamp() + ".mp4";
        File target = new File(dir, name);
        if (target.isFile() && (expected <= 0 || target.length() == expected)) {
            return target.getAbsolutePath();
        }

        File temp = new File(dir, name + "." + System.nanoTime() + ".part");
        InputStream in = getAssets().open(assetPath);
        try {
            BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(temp), 65536);
            try {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = in.read(buffer)) >= 0) {
                    out.write(buffer, 0, read);
                }
            } finally {
                out.close();
            }
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }

        if (expected > 0 && temp.length() != expected) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw new IOException("视频资源大小不一致");
        }

        if (!temp.renameTo(target)) {
            //noinspection ResultOfMethodCallIgnored
            target.delete();
            if (!temp.renameTo(target)) {
                //noinspection ResultOfMethodCallIgnored
                temp.delete();
                throw new IOException("无法写入视频缓存");
            }
        }
        return target.getAbsolutePath();
    }

    private long packageStamp() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            return info.lastUpdateTime;
        } catch (Throwable t) {
            return 0;
        }
    }

    private static String sanitizeName(String assetPath) {
        StringBuilder result = new StringBuilder(assetPath.length());
        for (int i = 0; i < assetPath.length(); i++) {
            char ch = assetPath.charAt(i);
            boolean safe = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')
                    || (ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == '_';
            result.append(safe ? ch : '_');
        }
        result.append('-').append(Integer.toHexString(assetPath.hashCode()));
        return result.toString();
    }

    private static String assetPathFor(String url) {
        if (url == null) {
            return null;
        }
        Uri uri;
        try {
            uri = Uri.parse(url);
        } catch (Throwable t) {
            return null;
        }
        String scheme = uri.getScheme();
        if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
            return null;
        }
        String host = uri.getHost();
        if (!"127.0.0.1".equals(host) && !"localhost".equalsIgnoreCase(host)) {
            return null;
        }
        String path = uri.getPath();
        if (path == null) {
            return null;
        }
        String decoded = Uri.decode(path);
        if (!decoded.toLowerCase(Locale.US).endsWith(".mp4") || !decoded.startsWith("/")) {
            return null;
        }
        if (decoded.indexOf('\\') >= 0 || decoded.indexOf("..") >= 0) {
            return null;
        }
        for (int i = 0; i < decoded.length(); i++) {
            if (decoded.charAt(i) < 0x20) {
                return null;
            }
        }
        return "site" + decoded;
    }

    private void showInvalid() {
        hideOverlays();
        showAction(R.string.video_close, R.string.video_invalid, new Runnable() {
            @Override
            public void run() {
                finish();
            }
        });
    }

    private void showAction(int textRes, int statusRes, Runnable action) {
        pendingAction = action;
        actionButton.setText(textRes);
        actionButton.setVisibility(View.VISIBLE);
        status.setVisibility(View.VISIBLE);
        status.setText(statusRes);
        progress.setVisibility(View.GONE);
    }

    private void hideOverlays() {
        status.setVisibility(View.GONE);
        progress.setVisibility(View.GONE);
        actionButton.setVisibility(View.GONE);
        pendingAction = null;
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        enterImmersiveMode();
        if (prepared && playWhenPrepared && !videoView.isPlaying()) {
            videoView.start();
        }
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (prepared && videoView.isPlaying()) {
            videoView.pause();
            playWhenPrepared = true;
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        generation++;
        try {
            videoView.stopPlayback();
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enterImmersiveMode();
        }
    }

    @SuppressWarnings("deprecation")
    private void enterImmersiveMode() {
        Window window = getWindow();
        window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}