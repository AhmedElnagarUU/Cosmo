package app.cosmo.wholesale;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.WebViewListener;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

// Things a browser does but an Android WebView does not: printing and saving files.
// The website calls these from apps/web/lib/native.ts.
@CapacitorPlugin(name = "CosmoShell")
public class CosmoShellPlugin extends Plugin {

    private boolean forgetHistory = false;

    @Override
    public void load() {
        bridge.addWebViewListener(
            new WebViewListener() {
                // After a successful retry, "back" must not return to the error page
                @Override
                public void onPageLoaded(WebView webView) {
                    String url = webView.getUrl();
                    if (forgetHistory && url != null && !url.equals(bridge.getErrorUrl())) {
                        forgetHistory = false;
                        webView.clearHistory();
                    }
                }
            }
        );
    }

    // The "try again" button of www/error.html
    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (!"cosmo".equals(url.getScheme())) return null;
        forgetHistory = true;
        bridge.getWebView().loadUrl(bridge.getAppUrl());
        return true;
    }

    // Opens Android's print screen, which can also save the page as a PDF
    @PluginMethod
    public void print(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView webView = bridge.getWebView();
            String title = webView.getTitle() == null ? "Cosmo" : webView.getTitle();
            PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            printManager.print(title, webView.createPrintDocumentAdapter(title), new PrintAttributes.Builder().build());
            call.resolve();
        });
    }

    // Asks the person where to save the file, then writes it there
    @PluginMethod
    public void saveFile(PluginCall call) {
        if (call.getString("name") == null || call.getString("data") == null) {
            call.reject("name and data are required");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mimeType", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        startActivityForResult(call, intent, "fileChosen");
    }

    @ActivityCallback
    private void fileChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(); // The person closed the screen without saving
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData())) {
            if (out == null) throw new IOException("Cannot open the file");
            out.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Could not save the file", e);
        }
    }
}
