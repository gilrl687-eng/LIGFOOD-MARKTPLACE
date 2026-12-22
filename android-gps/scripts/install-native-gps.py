from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parents[1]
app = root / "android" / "app" / "src" / "main"
manifest = app / "AndroidManifest.xml"
if not manifest.exists():
    raise SystemExit("AndroidManifest.xml não encontrado após cap sync.")

main_activity = next((app / "java").rglob("MainActivity.java"), None)
if main_activity is None:
    raise SystemExit("MainActivity.java não encontrado no projeto Android gerado.")

source = main_activity.read_text(encoding="utf-8")
match = re.search(r"^package\s+([\w.]+);", source, re.M)
if not match:
    raise SystemExit("Não foi possível identificar o pacote da MainActivity.")
package = match.group(1)

native_dir = root / "native-android"
for name in ("NativeGpsPlugin.java", "NativeGpsService.java"):
    content = (native_dir / name).read_text(encoding="utf-8").replace("__PACKAGE__", package)
    (main_activity.parent / name).write_text(content, encoding="utf-8")

if "NativeGpsPlugin.class" not in source:
    source = source.replace(
        "public class MainActivity extends BridgeActivity {",
        "public class MainActivity extends BridgeActivity {\n"
        "    @Override\n"
        "    public void onCreate(android.os.Bundle savedInstanceState) {\n"
        "        registerPlugin(NativeGpsPlugin.class);\n"
        "        super.onCreate(savedInstanceState);\n"
        "    }"
    )
    main_activity.write_text(source, encoding="utf-8")

xml = manifest.read_text(encoding="utf-8")
permissions = [
    '    <uses-permission android:name="android.permission.INTERNET" />',
    '    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />',
    '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
]
for permission in permissions:
    name = re.search(r'name="([^"]+)"', permission).group(1)
    if name not in xml:
        xml = xml.replace("<application", permission + "\n    <application", 1)

service = '''
        <service
            android:name=".__SERVICE_CLASS__"
            android:exported="false"
            android:foregroundServiceType="location" />
'''
service = service.replace(".__SERVICE_CLASS__", "NativeGpsService")
if "NativeGpsService" not in xml:
    xml = xml.replace("</application>", service + "\n    </application>", 1)
manifest.write_text(xml, encoding="utf-8")
print("Serviço GPS nativo instalado em " + str(main_activity.parent))
