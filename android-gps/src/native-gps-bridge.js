import { Capacitor, registerPlugin } from "@capacitor/core";

// Ponte enxuta usada somente pela página oficial dentro do APK experimental.
window.LigfoodCapacitor = Capacitor;
window.LigfoodNativeGps = registerPlugin("NativeGps");
