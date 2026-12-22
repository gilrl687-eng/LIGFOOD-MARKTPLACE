(function () {
  function conectar() {
    var plugins = window.Capacitor && window.Capacitor.Plugins;
    if (plugins && plugins.NativeGps) {
      window.LIGFOODNativeGps = plugins.NativeGps;
      return true;
    }
    return false;
  }
  if (!conectar()) {
    document.addEventListener("DOMContentLoaded", conectar, { once: true });
  }
})();