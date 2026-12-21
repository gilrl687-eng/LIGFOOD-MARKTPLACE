package __PACKAGE__;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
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
        result.put("time", prefs.getLong("time", 0L));
        result.put("count", prefs.getLong("count", 0L));
        result.put("status", prefs.getString("status", "Aguardando serviço GPS."));
        call.resolve(result);
    }
}
