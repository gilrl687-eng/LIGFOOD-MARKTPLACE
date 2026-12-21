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
import androidx.core.app.NotificationCompat;

public class NativeGpsService extends Service {
    public static final String ACTION_START = "ligfood.gps.START";
    public static final String ACTION_STOP = "ligfood.gps.STOP";
    private static final String CHANNEL_ID = "ligfood_native_gps";
    private static final int NOTIFICATION_ID = 7301;
    private LocationManager locationManager;
    private SharedPreferences prefs;
    private boolean requesting = false;

    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location location) {
            prefs.edit()
                .putString("latitude", Double.toString(location.getLatitude()))
                .putString("longitude", Double.toString(location.getLongitude()))
                .putFloat("accuracy", location.hasAccuracy() ? location.getAccuracy() : -1f)
                .putLong("time", location.getTime())
                .putLong("count", prefs.getLong("count", 0L) + 1L)
                .putBoolean("available", true)
                .putString("status", "GPS recebendo posições.")
                .apply();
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
        prefs = getSharedPreferences("native_gps", MODE_PRIVATE);
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopTracking();
            stopForeground(true);
            stopSelf();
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
            .setContentTitle("LIGFOOD — GPS em teste")
            .setContentText("Captura nativa de localização ativa.")
            .setSmallIcon(getApplicationInfo().icon)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        if (pending != null) builder.setContentIntent(pending);
        return builder.build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Rastreamento GPS", NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Notificação persistente do teste de GPS.");
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(channel);
        }
    }

    private void startTracking() {
        if (requesting) return;
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
            && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("running", false).putString("status", "Permissão de localização ausente.").apply();
            stopForeground(true);
            stopSelf();
            return;
        }
        try {
            boolean enabled = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER);
            prefs.edit().putBoolean("running", true).putBoolean("available", enabled)
                .putString("status", enabled ? "Serviço ativo; aguardando fix GPS." : "Ative a localização/GPS do aparelho.")
                .apply();
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper()
            );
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

    private void stopTracking() {
        if (locationManager != null && requesting) {
            try { locationManager.removeUpdates(listener); } catch (Exception ignored) {}
        }
        requesting = false;
        prefs.edit().putBoolean("running", false).putString("status", "Rastreamento interrompido.").apply();
    }

    @Override public void onDestroy() {
        stopTracking();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
