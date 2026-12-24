package com.trailmanager.game;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Updating the app from inside it (AppUpdatePlugin).
        registerPlugin(AppUpdatePlugin.class);
        // Signing in with Google Play Games (PlayGamesPlugin).
        registerPlugin(PlayGamesPlugin.class);
        // Google Play purchases: the packs (BillingPlugin, shell 11).
        registerPlugin(BillingPlugin.class);
        super.onCreate(savedInstanceState);
        // Play Games starts with the app, so its own sign-in runs at the opening (shell 9).
        PlayGamesPlugin.initialize(this);
    }
}
