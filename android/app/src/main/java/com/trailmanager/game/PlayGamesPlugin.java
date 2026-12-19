package com.trailmanager.game;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;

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

    private boolean started = false;

    private String setting(int id) {
        String value = getContext().getString(id);
        return value == null ? "" : value.trim();
    }

    private boolean configured() {
        return !setting(R.string.game_services_project_id).isEmpty() && !setting(R.string.play_games_server_client_id).isEmpty();
    }

    private void start() {
        if (started) return;
        PlayGamesSdk.initialize(getContext());
        started = true;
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
                            else call.reject("Play Games sign-in was cancelled.", "cancelled");
                        });
                    }
                });
            } catch (Exception error) {
                call.reject("Play Games failed.", "failed", error);
            }
        });
    }

    private void serverCode(PluginCall call, GamesSignInClient client) {
        client.requestServerSideAccess(setting(R.string.play_games_server_client_id), false).addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                call.reject("Play Games gave no server code.", "failed");
                return;
            }
            JSObject result = new JSObject();
            result.put("code", task.getResult());
            call.resolve(result);
        });
    }
}
