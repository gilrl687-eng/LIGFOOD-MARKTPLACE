import { registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

window.LIGFOODNativeGps = registerPlugin("NativeGps");
window.LIGFOODLocalNotifications = LocalNotifications;
