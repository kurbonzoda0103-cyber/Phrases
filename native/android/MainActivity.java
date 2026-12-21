package app.phrases.learn;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidTtsPlugin.class);
        registerPlugin(FolderStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
