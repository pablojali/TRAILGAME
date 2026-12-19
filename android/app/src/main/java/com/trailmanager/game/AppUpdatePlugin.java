package com.trailmanager.game;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app from inside it (owner request, 15 December 2026). The game asks for a shell
 * version (src/app/appUpdate.ts, REQUIRED_ANDROID_SHELL); when this one is older it shows an Update
 * button, which downloads the new APK from the download page and opens Android's installer.
 *
 * Raise SHELL (and REQUIRED_ANDROID_SHELL in the game) only when a change needs a new APK: native
 * code, permissions, capacitor.config.ts. Pictures, prices and game code never do.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    /** This APK's shell version. */
    static final int SHELL = 6;

    /** The only place an update may come from. */
    private static final String SOURCE = "https://trailmanager-descargas.pages.dev/";

    @PluginMethod
    public void info(PluginCall call) {
        JSObject result = new JSObject();
        result.put("shell", SHELL);
        call.resolve(result);
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith(SOURCE)) {
            call.reject("Updates only come from the download page.");
            return;
        }
        // Android asks once to allow installing from this app; the player comes back and taps again.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            JSObject result = new JSObject();
            result.put("status", "permission");
            call.resolve(result);
            return;
        }
        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("No space for the update.");
                File apk = new File(dir, "trail-manager.apk");
                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                if (connection.getResponseCode() != 200) throw new Exception("Download failed: " + connection.getResponseCode());
                long total = connection.getContentLengthLong();
                long done = 0;
                long lastShown = -1;
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        done += read;
                        long percent = total > 0 ? done * 100 / total : -1;
                        if (percent != lastShown) {
                            lastShown = percent;
                            JSObject progress = new JSObject();
                            progress.put("percent", percent);
                            notifyListeners("progress", progress);
                        }
                    }
                } finally {
                    connection.disconnect();
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent installer = new Intent(Intent.ACTION_VIEW);
                installer.setDataAndType(uri, "application/vnd.android.package-archive");
                installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(installer);
                JSObject result = new JSObject();
                result.put("status", "installing");
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Update failed." : error.getMessage());
            }
        }).start();
    }
}
