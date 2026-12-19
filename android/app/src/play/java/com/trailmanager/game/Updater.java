package com.trailmanager.game;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * The Play Store app (the "play" flavor, owner request, 19 December 2026): Google Play's rules allow
 * no other way to update it, so the Update button opens Google Play's own update screen, which
 * downloads the new version and restarts the app. This app cannot install anything itself.
 */
final class Updater {

    static final String STORE = "play";

    private Updater() {}

    static void install(AppUpdatePlugin plugin, PluginCall call) {
        if (plugin.getActivity() == null) {
            call.reject("No screen to update from.");
            return;
        }
        AppUpdateManager manager = AppUpdateManagerFactory.create(plugin.getContext());
        manager.getAppUpdateInfo().addOnCompleteListener(task -> {
            JSObject result = new JSObject();
            if (!task.isSuccessful() || task.getResult() == null) {
                call.reject("Google Play did not answer.");
                return;
            }
            boolean ready = (task.getResult().updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
                || task.getResult().updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS)
                && task.getResult().isUpdateTypeAllowed(AppUpdateType.IMMEDIATE);
            if (!ready) {
                // Not on Google Play yet (still in review or rolling out): the player tries later.
                result.put("status", "unavailable");
                call.resolve(result);
                return;
            }
            manager.startUpdateFlow(task.getResult(), plugin.getActivity(), AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE));
            result.put("status", "installing");
            call.resolve(result);
        });
    }
}
