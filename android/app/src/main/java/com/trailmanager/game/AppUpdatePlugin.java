package com.trailmanager.game;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Updates the app from inside it (owner request, 15 December 2026). The game asks for a shell
 * version (src/app/appUpdate.ts, REQUIRED_ANDROID_SHELL); when this one is older it shows an Update
 * button. How it updates depends on the app (Updater): the testers' APK downloads the new APK from
 * the download page; the Play Store app asks Google Play (owner request, 19 December 2026).
 *
 * Raise SHELL (and REQUIRED_ANDROID_SHELL in the game) only when a change needs a new APK: native
 * code, permissions, capacitor.config.ts. Pictures, prices and game code never do.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    /** This APK's shell version. */
    static final int SHELL = 11;

    @PluginMethod
    public void info(PluginCall call) {
        JSObject result = new JSObject();
        result.put("shell", SHELL);
        // "direct" (the testers' APK, updates itself) or "play" (Google Play updates it).
        result.put("store", Updater.STORE);
        call.resolve(result);
    }

    @PluginMethod
    public void install(PluginCall call) {
        Updater.install(this, call);
    }

    /** The download's progress, for the testers' Updater. */
    void progress(JSObject progress) {
        notifyListeners("progress", progress);
    }
}
