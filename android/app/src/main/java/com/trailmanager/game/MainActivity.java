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
        super.onCreate(savedInstanceState);
    }
}
