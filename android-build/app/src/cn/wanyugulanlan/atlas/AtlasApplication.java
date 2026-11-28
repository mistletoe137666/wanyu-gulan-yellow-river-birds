package cn.wanyugulanlan.atlas;

import android.app.Application;
import android.util.Log;

/**
 * Owns the process-wide loopback HTTP server. The server must stay alive while
 * the WebView is paused or while a video activity is in front of the map, so it
 * is never stopped from an Activity lifecycle callback.
 */
public final class AtlasApplication extends Application {

    private static final String TAG = "AtlasApplication";

    private static volatile AtlasApplication instance;
    private volatile LocalHttpServer httpServer;

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        ensureHttpServer();
    }

    static AtlasApplication getInstance() {
        return instance;
    }

    synchronized LocalHttpServer ensureHttpServer() {
        if (httpServer == null) {
            LocalHttpServer server = new LocalHttpServer(this);
            server.start();
            httpServer = server;
            Log.i(TAG, "local HTTP server starting");
        }
        return httpServer;
    }

    LocalHttpServer getHttpServer() {
        return ensureHttpServer();
    }

    static String getBaseUrl() {
        AtlasApplication app = instance;
        if (app == null) {
            return null;
        }
        LocalHttpServer server = app.httpServer;
        return server == null ? null : server.getBaseUrl();
    }
}
