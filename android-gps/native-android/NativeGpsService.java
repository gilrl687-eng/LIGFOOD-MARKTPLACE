package __PACKAGE__;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.UUID;

public class NativeGpsService extends Service {
    public static final String ACTION_START = "ligfood.gps.START";
    public static final String ACTION_STOP = "ligfood.gps.STOP";
    private static final String CHANNEL_ID = "ligfood_native_gps";
    private static final int NOTIFICATION_ID = 7301;
    private static final String PREFS = "native_gps";
    private static final String AUTH_PREFS = "ligfood_secure_auth";
    private static final String KEY_ALIAS = "ligfood_gps_session_v1";
    private static final Object SESSION_LOCK = new Object();
    private static final String SUPABASE_URL = "https://ndvdrfvtbawlycnjtfrm.supabase.co";
    private static final String SUPABASE_KEY = "sb_publishable_w8ht-KFe2BZA6KaRBCAFAg_PhBNdQXO";
    private static final long UPLOAD_INTERVAL_MS = 4000L;
    private static final String HISTORY_TABLE = "historico_localizacoes_entregadores";

    private LocationManager locationManager;
    private SharedPreferences prefs;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private boolean requesting = false;
    private long lastUploadAttempt = 0L;
    private final AtomicBoolean uploadInProgress = new AtomicBoolean(false);

    public static void saveSession(Context context, String accessToken, String refreshToken, long expiresAt, long entregadorId) throws Exception {
        synchronized (SESSION_LOCK) {
        JSONObject data = new JSONObject();
        data.put("access_token", accessToken);
        data.put("refresh_token", refreshToken);
        data.put("expires_at", expiresAt);
        data.put("entregador_id", entregadorId);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getSecretKey());
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(data.toString().getBytes(StandardCharsets.UTF_8));
        String packed = Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(encrypted, Base64.NO_WRAP);
        context.getSharedPreferences(AUTH_PREFS, Context.MODE_PRIVATE).edit().putString("session", packed).commit();
        }
    }

    public static JSONObject readSession(Context context) throws Exception {
        synchronized (SESSION_LOCK) {

        String packed = context.getSharedPreferences(AUTH_PREFS, Context.MODE_PRIVATE).getString("session", null);
        if (packed == null || !packed.contains(":")) return null;
        String[] parts = packed.split(":", 2);
        byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
        byte[] encrypted = Base64.decode(parts[1], Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getSecretKey(), new GCMParameterSpec(128, iv));
        return new JSONObject(new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8));
        }
    }

    public static void clearSession(Context context) {
        synchronized (SESSION_LOCK) {

        context.getSharedPreferences(AUTH_PREFS, Context.MODE_PRIVATE).edit().remove("session").commit();
        }
    }

    private static SecretKey getSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .build());
        return generator.generateKey();
    }

    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location location) {
            prefs.edit()
                .putString("latitude", Double.toString(location.getLatitude()))
                .putString("longitude", Double.toString(location.getLongitude()))
                .putFloat("accuracy", location.hasAccuracy() ? location.getAccuracy() : -1f)
                .putFloat("bearing", location.hasBearing() ? location.getBearing() : -1f)
                .putFloat("speed", location.hasSpeed() ? location.getSpeed() : -1f)
                .putLong("time", location.getTime())
                .putLong("count", prefs.getLong("count", 0L) + 1L)
                .putBoolean("available", true)
                .putString("status", "GPS recebendo posições.")
                .apply();
            long now = System.currentTimeMillis();
            if (now - lastUploadAttempt >= UPLOAD_INTERVAL_MS) {
                lastUploadAttempt = now;
                final Location snapshot = new Location(location);
                if (uploadInProgress.compareAndSet(false, true)) {
                    network.execute(() -> {
                        try { uploadLocation(snapshot); uploadHistoryPoint(snapshot); }
                        finally { uploadInProgress.set(false); }
                    });
                }
            }
        }
        @Override public void onProviderEnabled(String provider) {
            prefs.edit().putBoolean("available", true).putString("status", "GPS habilitado; aguardando posição.").apply();
        }
        @Override public void onProviderDisabled(String provider) {
            prefs.edit().putBoolean("available", false).putString("status", "GPS desativado no aparelho.").apply();
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopTracking();
            network.execute(() -> {
                publishOffline();
                stopForeground(true);
                stopSelf();
            });
            return START_NOT_STICKY;
        }
        createNotificationChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
        startTracking();
        return START_STICKY;
    }

    private Notification buildNotification() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = launch == null ? null : PendingIntent.getActivity(
            this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("LIGFOOD — localização ativa")
            .setContentText("Enviando localização segura para o LIGFOOD.")
            .setSmallIcon(getApplicationInfo().icon != 0 ? getApplicationInfo().icon : android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        if (pending != null) builder.setContentIntent(pending);
        return builder.build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Rastreamento GPS", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Notificação persistente do rastreamento do entregador.");
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(channel);
        }
    }

    private void startTracking() {
        if (requesting) return;
        try {
            JSONObject session = readSession(this);
            if (session == null || session.optLong("entregador_id", 0L) <= 0L) {
                prefs.edit().putBoolean("running", false).putString("status", "Entre na conta do entregador antes de iniciar.").apply();
                stopForeground(true);
                stopSelf();
                return;
            }
        } catch (Exception error) {
            prefs.edit().putBoolean("running", false).putString("status", "Sessão segura indisponível. Entre novamente.").apply();
            stopForeground(true);
            stopSelf();
            return;
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
            && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("running", false).putString("status", "Permissão de localização ausente.").apply();
            stopForeground(true);
            stopSelf();
            return;
        }
        try {
            boolean enabled = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER);
            if (!prefs.getBoolean("running", false) || prefs.getString("session_id", "").isEmpty()) {
                prefs.edit().putString("session_id", UUID.randomUUID().toString()).apply();
            }
            prefs.edit().putBoolean("running", true).putBoolean("available", enabled)
                .putString("status", enabled ? "Serviço ativo; aguardando fix GPS." : "Ative a localização/GPS do aparelho.")
                .apply();
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper());
            requesting = true;
        } catch (SecurityException error) {
            prefs.edit().putBoolean("running", false).putString("status", "Permissão negada: " + error.getMessage()).apply();
            stopForeground(true);
            stopSelf();
        } catch (Exception error) {
            prefs.edit().putBoolean("running", false).putString("status", "Falha no serviço: " + error.getMessage()).apply();
            stopForeground(true);
            stopSelf();
        }
    }

    private void uploadLocation(Location location) {
        HttpURLConnection connection = null;
        try {
            JSONObject session = validSession();
            if (session == null) throw new Exception("Sessão ausente; faça login novamente.");
            long id = session.getLong("entregador_id");
            JSONObject payload = new JSONObject();
            payload.put("entregador_id", id);
            payload.put("latitude", location.getLatitude());
            payload.put("longitude", location.getLongitude());
            payload.put("precisao_metros", location.hasAccuracy() ? location.getAccuracy() : JSONObject.NULL);
            payload.put("direcao_graus", location.hasBearing() ? location.getBearing() : JSONObject.NULL);
            payload.put("velocidade_m_s", location.hasSpeed() ? location.getSpeed() : JSONObject.NULL);
            payload.put("online", true);
            payload.put("atualizado_em", utcTimestamp());

            URL url = new URL(SUPABASE_URL + "/rest/v1/localizacoes_entregadores?on_conflict=entregador_id");
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", SUPABASE_KEY);
            connection.setRequestProperty("Authorization", "Bearer " + session.getString("access_token"));
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new Exception("Supabase respondeu HTTP " + status + ": " + readBody(connection, status));
            prefs.edit().putLong("last_upload", System.currentTimeMillis())
                .putString("upload_status", "Localização sincronizada com Supabase.")
                .putString("status", "GPS ativo · localização sincronizada.")
                .apply();
        } catch (Exception error) {
            prefs.edit().putString("upload_status", "Falha no envio: " + error.getMessage())
                .putString("status", "GPS ativo · aguardando sincronização.")
                .apply();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void uploadHistoryPoint(Location location) {
        HttpURLConnection connection = null;
        try {
            JSONObject session = validSession();
            if (session == null) throw new Exception("Sessão ausente.");
            String routeSession = prefs.getString("session_id", "");
            if (routeSession.isEmpty()) throw new Exception("Sessão de percurso ausente.");
            JSONObject payload = new JSONObject();
            payload.put("entregador_id", session.getLong("entregador_id"));
            payload.put("sessao_id", routeSession);
            payload.put("latitude", location.getLatitude());
            payload.put("longitude", location.getLongitude());
            payload.put("precisao_metros", location.hasAccuracy() ? location.getAccuracy() : JSONObject.NULL);
            payload.put("direcao_graus", location.hasBearing() ? location.getBearing() : JSONObject.NULL);
            payload.put("velocidade_m_s", location.hasSpeed() ? location.getSpeed() : JSONObject.NULL);
            payload.put("registrado_em", utcTimestamp());
            URL url = new URL(SUPABASE_URL + "/rest/v1/" + HISTORY_TABLE);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", SUPABASE_KEY);
            connection.setRequestProperty("Authorization", "Bearer " + session.getString("access_token"));
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Prefer", "return=minimal");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new Exception("Histórico HTTP " + status + ": " + readBody(connection, status));
            prefs.edit().putLong("last_history_upload", System.currentTimeMillis()).apply();
        } catch (Exception error) {
            prefs.edit().putString("history_status", "Histórico: " + error.getMessage()).apply();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private JSONObject validSession() throws Exception {
        JSONObject session = readSession(this);
        if (session == null) return null;
        if (session.optLong("expires_at", 0L) * 1000L > System.currentTimeMillis() + 120000L) return session;
        HttpURLConnection connection = null;
        try {
            URL url = new URL(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token");
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", SUPABASE_KEY);
            connection.setRequestProperty("Content-Type", "application/json");
            JSONObject body = new JSONObject();
            body.put("refresh_token", session.getString("refresh_token"));
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new Exception("Renovação da sessão falhou (HTTP " + status + "): " + readBody(connection, status));
            JSONObject refreshed = new JSONObject(readBody(connection, status));
            session.put("access_token", refreshed.getString("access_token"));
            session.put("refresh_token", refreshed.getString("refresh_token"));
            session.put("expires_at", refreshed.optLong("expires_at",
                System.currentTimeMillis() / 1000L + refreshed.optLong("expires_in", 3600L)));
            session.put("entregador_id", session.getLong("entregador_id"));
            saveSession(this, session.getString("access_token"), session.getString("refresh_token"),
                session.getLong("expires_at"), session.getLong("entregador_id"));
            return session;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void publishOffline() {
        HttpURLConnection connection = null;
        try {
            JSONObject session = validSession();
            if (session == null) return;
            URL url = new URL(SUPABASE_URL + "/rest/v1/localizacoes_entregadores?entregador_id=eq." + session.getLong("entregador_id"));
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("PATCH");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", SUPABASE_KEY);
            connection.setRequestProperty("Authorization", "Bearer " + session.getString("access_token"));
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Prefer", "return=minimal");
            JSONObject body = new JSONObject();
            body.put("online", false);
            body.put("atualizado_em", utcTimestamp());
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new Exception("HTTP " + status + ": " + readBody(connection, status));
            prefs.edit().putString("status", "Rastreamento encerrado; entregador marcado offline.").apply();
        } catch (Exception error) {
            prefs.edit().putString("upload_status", "Não foi possível marcar offline: " + error.getMessage()).apply();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String readBody(HttpURLConnection connection, int status) throws Exception {
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        if (stream == null) return "";
        StringBuilder result = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) result.append(line);
        }
        return result.toString();
    }

    private String utcTimestamp() {
        java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US);
        format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return format.format(new java.util.Date());
    }

    private void stopTracking() {
        if (locationManager != null && requesting) {
            try { locationManager.removeUpdates(listener); } catch (Exception ignored) {}
        }
        requesting = false;
        prefs.edit().putBoolean("running", false).putString("status", "Encerrando rastreamento…").apply();
    }

    @Override public void onDestroy() {
        stopTracking();
        network.shutdown();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
