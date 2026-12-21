package __PACKAGE__;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;

@CapacitorPlugin(name = "NativeGps", permissions = {
    @Permission(alias = "location", strings = {
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.ACCESS_COARSE_LOCATION
    })
})
public class NativeGpsPlugin extends Plugin {
    @PluginMethod
    public void setSession(PluginCall call) {
        try {
            String access = call.getString("accessToken", "");
            String refresh = call.getString("refreshToken", "");
            Object expiresValue = call.getData().opt("expiresAt");
            Object courierValue = call.getData().opt("entregadorId");
            long expiresAt = expiresValue instanceof Number ? ((Number) expiresValue).longValue() : 0L;
            long courierId = courierValue instanceof Number ? ((Number) courierValue).longValue() : 0L;
            if (access.isEmpty()) {
                call.reject("Sessão incompleta no Android: token de acesso ausente.");
                return;
            }
            if (refresh.isEmpty()) {
                call.reject("Sessão incompleta no Android: token de renovação ausente.");
                return;
            }
            if (expiresAt <= 0L) {
                call.reject("Sessão incompleta no Android: validade ausente ou em formato numérico inválido.");
                return;
            }
            if (courierId <= 0L) {
                call.reject("Sessão incompleta no Android: ID do entregador ausente ou em formato numérico inválido.");
                return;
            }
            NativeGpsService.saveSession(getContext(), access, refresh, expiresAt, courierId);
            JSObject result = new JSObject();
            result.put("saved", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível proteger a sessão no Android: " + error.getMessage());
        }
    }

    @PluginMethod
    public void getSession(PluginCall call) {
        try {
            org.json.JSONObject session = NativeGpsService.readSession(getContext());
            JSObject result = new JSObject();
            if (session == null) {
                result.put("available", false);
            } else {
                result.put("available", true);
                result.put("accessToken", session.optString("access_token"));
                result.put("refreshToken", session.optString("refresh_token"));
                result.put("expiresAt", session.optLong("expires_at"));
                result.put("entregadorId", session.optLong("entregador_id"));
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível recuperar a sessão protegida: " + error.getMessage());
        }
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        NativeGpsService.clearSession(getContext());
        JSObject result = new JSObject();
        result.put("cleared", true);
        call.resolve(result);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "startAfterPermission");
            return;
        }
        startService(call);
    }

    @PermissionCallback
    private void startAfterPermission(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Permissão de localização não concedida.");
            return;
        }
        startService(call);
    }

    private void startService(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), NativeGpsService.class);
            intent.setAction(NativeGpsService.ACTION_START);
            ContextCompat.startForegroundService(getContext(), intent);
            JSObject result = new JSObject();
            result.put("started", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível iniciar o serviço GPS: " + error.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent intent = new Intent(getContext(), NativeGpsService.class);
        intent.setAction(NativeGpsService.ACTION_STOP);
        getContext().startService(intent);
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getLatest(PluginCall call) {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences("native_gps", 0);
        JSObject result = new JSObject();
        result.put("running", prefs.getBoolean("running", false));
        result.put("available", prefs.getBoolean("available", false));
        result.put("latitude", prefs.getString("latitude", ""));
        result.put("longitude", prefs.getString("longitude", ""));
        result.put("accuracy", prefs.getFloat("accuracy", -1f));
        result.put("bearing", prefs.getFloat("bearing", -1f));
        result.put("speed", prefs.getFloat("speed", -1f));
        result.put("time", prefs.getLong("time", 0L));
        result.put("count", prefs.getLong("count", 0L));
        result.put("lastUpload", prefs.getLong("last_upload", 0L));
        result.put("uploadStatus", prefs.getString("upload_status", "Aguardando envio."));
        result.put("status", prefs.getString("status", "Aguardando serviço GPS."));
        call.resolve(result);
    }
}
