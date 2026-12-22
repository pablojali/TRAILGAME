package com.trailmanager.game;

import android.content.Context;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.tasks.Task;

/**
 * Signing in with Google Play Games (owner decision, 19 December 2026). Play Games signs the player
 * in by itself when the app opens; this hands the game a one-time server code for that player, which
 * the server (the play-games Edge Function) exchanges with Google to learn who the player is. The
 * code never says who the player is by itself, and the app never sees a Google token.
 *
 * Until res/values/play_games.xml holds the project id and the server's client id, `available` is
 * false and nothing here touches Play Games.
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    private static boolean started = false;

    private static String setting(Context context, int id) {
        String value = context.getString(id);
        return value == null ? "" : value.trim();
    }

    private String setting(int id) {
        return setting(getContext(), id);
    }

    private static boolean configured(Context context) {
        return !setting(context, R.string.game_services_project_id).isEmpty() && !setting(context, R.string.play_games_server_client_id).isEmpty();
    }

    private boolean configured() {
        return configured(getContext());
    }

    /**
     * Starts Play Games when the app opens (MainActivity, owner request 22 December 2026), as Google
     * asks: its own sign-in runs then, and its window can show. Signing in from a tap alone (shell 8)
     * always came back "not authenticated".
     */
    static void initialize(Context context) {
        if (started || !configured(context)) return;
        PlayGamesSdk.initialize(context.getApplicationContext());
        started = true;
    }

    private void start() {
        initialize(getContext());
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", configured());
        call.resolve(result);
    }

    /**
     * The player's server code. interactive=false only checks Play Games' own sign-in (no window);
     * interactive=true opens Play Games' sign-in when the player is not signed in yet.
     */
    @PluginMethod
    public void signIn(PluginCall call) {
        if (!configured()) {
            call.reject("Play Games is not set up in this app.", "not-configured");
            return;
        }
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        if (getActivity() == null) {
            call.reject("No screen to sign in from.", "failed");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                start();
                GamesSignInClient client = PlayGames.getGamesSignInClient(getActivity());
                client.isAuthenticated().addOnCompleteListener(check -> {
                    boolean signedIn = check.isSuccessful() && check.getResult() != null && check.getResult().isAuthenticated();
                    if (signedIn) {
                        serverCode(call, client);
                    } else if (!interactive) {
                        call.reject("Not signed in to Play Games.", "signed-out");
                    } else {
                        client.signIn().addOnCompleteListener(sign -> {
                            boolean ok = sign.isSuccessful() && sign.getResult() != null && sign.getResult().isAuthenticated();
                            if (ok) serverCode(call, client);
                            else reject(call, "Play Games sign-in was cancelled.", "cancelled", "check: " + why(check) + "; signIn: " + why(sign), sign.getException());
                        });
                    }
                });
            } catch (Exception error) {
                reject(call, "Play Games failed.", "failed", "exception: " + error, error);
            }
        });
    }

    private void serverCode(PluginCall call, GamesSignInClient client) {
        client.requestServerSideAccess(setting(R.string.play_games_server_client_id), false).addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                reject(call, "Play Games gave no server code.", "failed", "serverCode: " + why(task), task.getException());
                return;
            }
            JSObject result = new JSObject();
            result.put("code", task.getResult());
            call.resolve(result);
        });
    }

    /**
     * What Google answered, for the player to report (shell 8, owner request 22 December 2026: Play
     * Games failed with no reason shown). Google's status code says why, for example 10
     * (DEVELOPER_ERROR: package or SHA-1 not in the credentials) or 4 (SIGN_IN_REQUIRED).
     */
    private static String why(Task<?> task) {
        Exception error = task.getException();
        if (error instanceof ApiException) {
            int status = ((ApiException) error).getStatusCode();
            return "status " + status + " " + CommonStatusCodes.getStatusCodeString(status) + " " + error.getMessage();
        }
        if (error != null) return error.toString();
        if (!task.isSuccessful()) return "failed without a reason";
        Object result = task.getResult();
        if (result instanceof AuthenticationResult) return "not authenticated";
        return result == null ? "empty result" : "ok";
    }

    private static void reject(PluginCall call, String message, String code, String detail, Exception error) {
        Log.w("PlayGames", message + " " + detail, error);
        JSObject data = new JSObject();
        data.put("detail", detail);
        call.reject(message, code, error, data);
    }
}
