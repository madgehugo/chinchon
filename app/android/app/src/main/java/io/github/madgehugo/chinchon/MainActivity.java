package io.github.madgehugo.chinchon;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Android's usual line between phones and tablets: the shorter side of the screen, in dp
    // (a unit that is about the same physical size on every screen)
    private static final int TABLET_MIN_WIDTH_DP = 600;

    // Phones stay upright; tablets turn freely. It is decided here rather than with
    // android:screenOrientation in the manifest, because that would hold tablets upright too.
    // (iOS has the same rule in Info.plist, which keeps separate lists for iPhone and iPad.)
    private void chooseOrientation(Configuration screen) {
        boolean phone = screen.smallestScreenWidthDp < TABLET_MIN_WIDTH_DP;
        setRequestedOrientation(phone ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        chooseOrientation(getResources().getConfiguration());
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);               // (draw behind the system bars; the page keeps clear of them itself)
    }

    // A foldable is a phone when closed and a tablet when open, and it changes while the game runs
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        chooseOrientation(newConfig);
    }
}
