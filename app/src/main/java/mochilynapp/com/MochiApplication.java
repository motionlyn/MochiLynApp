package mochilynapp.com;

import android.app.Application;

public class MochiApplication extends Application {
    @Override public void onCreate() {
        super.onCreate();
        MochiEngine.load();
    }
}
