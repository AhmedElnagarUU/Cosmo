package app.cosmo.wholesale;

import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CosmoShellPlugin.class);
        super.onCreate(savedInstanceState);

        // The phone's back button goes to the previous screen. On the first screen it leaves the app.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    WebView webView = getBridge().getWebView();
                    if (webView.canGoBack()) webView.goBack();
                    else moveTaskToBack(true);
                }
            }
        );
    }

    // Saves the login cookie at once, so it is not lost if Android closes the app in the background.
    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
