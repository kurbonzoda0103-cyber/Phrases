package app.phrases.learn;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Хранение данных в папке, которую выбрал пользователь (системный выбор папки Android, Storage Access Framework).
 * Права на папку сохраняются между запусками. Никаких обычных разрешений (READ/WRITE_EXTERNAL_STORAGE) не нужно.
 */
@CapacitorPlugin(name = "FolderStorage")
public class FolderStoragePlugin extends Plugin {

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri tree = data.getData();
        try {
            getContext()
                .getContentResolver()
                .takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            JSObject r = new JSObject();
            r.put("uri", tree.toString());
            r.put("name", folderName(tree));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Не удалось получить доступ к папке: " + e.getMessage());
        }
    }

    private String folderName(Uri tree) {
        try {
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            try (Cursor c = getContext().getContentResolver().query(doc, new String[] { Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) return c.getString(0);
            }
        } catch (Exception ignored) {}
        return "выбранная папка";
    }

    /** Есть ли у приложения сохранённое право писать в эту папку. */
    private boolean hasAccess(Uri tree) {
        for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
            if (p.getUri().equals(tree) && p.isReadPermission() && p.isWritePermission()) return true;
        }
        return false;
    }

    private Uri findChild(Uri tree, String name) {
        String docId = DocumentsContract.getTreeDocumentId(tree);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        try (
            Cursor c = getContext()
                .getContentResolver()
                .query(children, new String[] { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME }, null, null, null)
        ) {
            while (c != null && c.moveToNext()) {
                if (name.equals(c.getString(1))) {
                    return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                }
            }
        }
        return null;
    }

    @PluginMethod
    public void check(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null) {
            call.reject("Не указана папка");
            return;
        }
        Uri tree = Uri.parse(uri);
        JSObject r = new JSObject();
        boolean ok = hasAccess(tree);
        r.put("access", ok);
        r.put("name", ok ? folderName(tree) : "");
        call.resolve(r);
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        String uri = call.getString("uri");
        String name = call.getString("name");
        if (uri == null || name == null) {
            call.reject("Не указана папка или файл");
            return;
        }
        try {
            Uri tree = Uri.parse(uri);
            Uri file = findChild(tree, name);
            JSObject r = new JSObject();
            if (file == null) {
                r.put("exists", false);
                call.resolve(r);
                return;
            }
            try (InputStream in = getContext().getContentResolver().openInputStream(file)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while (in != null && (n = in.read(buf)) > 0) out.write(buf, 0, n);
                r.put("exists", true);
                r.put("data", new String(out.toByteArray(), StandardCharsets.UTF_8));
            }
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Не удалось прочитать файл из папки: " + e.getMessage());
        }
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String uri = call.getString("uri");
        String name = call.getString("name");
        String data = call.getString("data");
        if (uri == null || name == null || data == null) {
            call.reject("Не указана папка, файл или данные");
            return;
        }
        try {
            Uri tree = Uri.parse(uri);
            if (!hasAccess(tree)) {
                call.reject("no-access");
                return;
            }
            ContentResolver cr = getContext().getContentResolver();
            Uri file = findChild(tree, name);
            if (file == null) {
                Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                file = DocumentsContract.createDocument(cr, dir, "application/json", name);
            }
            if (file == null) {
                call.reject("Не удалось создать файл в папке");
                return;
            }
            // "wt" — перезаписать файл с нуля
            try (OutputStream out = cr.openOutputStream(file, "wt")) {
                if (out == null) {
                    call.reject("Не удалось открыть файл для записи");
                    return;
                }
                out.write(data.getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Не удалось записать файл в папку: " + e.getMessage());
        }
    }
}
