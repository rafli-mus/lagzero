package id.lagzero.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Penyedia file minimal (pengganti FileProvider androidx yang tak tersedia di toolchain ini).
 * Menyajikan APK update yang sudah diunduh ke aplikasi Penginstal Paket lewat content:// URI,
 * sehadap aturan Android 7+ yang melarang file:// untuk intent install.
 */
public class ApkProvider extends ContentProvider {

    static final String AUTHORITY = "id.lagzero.app.fileprovider";
    static final String FILE_NAME = "lagzero-update.apk";

    private File apk() { return new File(getContext().getExternalFilesDir(null), FILE_NAME); }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(apk(), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f = apk();
        MatrixCursor c = new MatrixCursor(new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, 1);
        c.addRow(new Object[]{ "LAGZERO.apk", f.length() });
        return c;
    }

    @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
