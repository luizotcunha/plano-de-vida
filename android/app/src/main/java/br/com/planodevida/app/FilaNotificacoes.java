package br.com.planodevida.app;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

/**
 * Avisos lidos enquanto o app está fechado, no armazenamento privado do app, até
 * a página pegar. O modo diz o que pode entrar: nada, só bancos ou todos.
 */
class FilaNotificacoes extends SQLiteOpenHelper {

    static final String NADA = "nada";
    static final String BANCOS = "bancos";
    static final String TODAS = "todas";

    private static final int MAXIMO = 3000;
    private static final long HORA = 3_600_000L;
    private static FilaNotificacoes unica;

    private final SharedPreferences ajustes;

    static synchronized FilaNotificacoes de(Context c) {
        if (unica == null) unica = new FilaNotificacoes(c.getApplicationContext());
        return unica;
    }

    private FilaNotificacoes(Context c) {
        super(c, "notificacoes.db", null, 1);
        ajustes = c.getSharedPreferences("notificacoes", Context.MODE_PRIVATE);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE fila (id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT, nomeApp TEXT, titulo TEXT, texto TEXT, categoria TEXT, quando INTEGER)");
        // O Android avisa de novo a cada mudança do mesmo aviso: serve para não repetir.
        db.execSQL("CREATE TABLE vistas (chave TEXT PRIMARY KEY, quando INTEGER)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int de, int para) {}

    String modo() {
        return ajustes.getString("modo", NADA);
    }

    /** Desligar ou trocar de conta apaga o que ainda não foi pego. */
    synchronized void configurar(String modo, String conta) {
        if (NADA.equals(modo) || !conta.equals(ajustes.getString("conta", ""))) {
            getWritableDatabase().delete("fila", null, null);
            getWritableDatabase().delete("vistas", null, null);
        }
        ajustes.edit().putString("modo", modo).putString("conta", conta).apply();
    }

    /** false = repetida. */
    synchronized boolean guardar(String chave, String app, String nomeApp, String titulo, String texto, String categoria, long quando) {
        SQLiteDatabase db = getWritableDatabase();
        try (Cursor c = db.rawQuery("SELECT quando FROM vistas WHERE chave = ?", new String[] { chave })) {
            if (c.moveToFirst() && Math.abs(quando - c.getLong(0)) < 6 * HORA) return false;
        }
        ContentValues vista = new ContentValues();
        vista.put("chave", chave);
        vista.put("quando", quando);
        db.replace("vistas", null, vista);
        db.delete("vistas", "quando < ?", new String[] { String.valueOf(System.currentTimeMillis() - 30 * 24 * HORA) });

        ContentValues v = new ContentValues();
        v.put("app", app);
        v.put("nomeApp", nomeApp);
        v.put("titulo", titulo);
        v.put("texto", texto);
        v.put("categoria", categoria);
        v.put("quando", quando);
        long id = db.insert("fila", null, v);
        db.delete("fila", "id <= ?", new String[] { String.valueOf(id - MAXIMO) });
        return true;
    }

    synchronized JSArray pegar(int limite) {
        JSArray lista = new JSArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id, app, nomeApp, titulo, texto, categoria, quando FROM fila ORDER BY id LIMIT " + limite, null)) {
            while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", c.getLong(0));
                o.put("app", c.getString(1));
                o.put("nomeApp", c.getString(2));
                o.put("titulo", c.getString(3));
                o.put("texto", c.getString(4));
                o.put("categoria", c.getString(5));
                o.put("quando", c.getLong(6));
                lista.put(o);
            }
        }
        return lista;
    }

    synchronized void confirmar(long ate) {
        getWritableDatabase().delete("fila", "id <= ?", new String[] { String.valueOf(ate) });
    }
}
