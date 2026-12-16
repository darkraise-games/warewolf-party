"""Compile the paired Bluetooth transport into a custom Godot export template."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import os
import subprocess

here = Path(__file__).resolve().parent.parent
sdk = Path(os.environ["ANDROID_HOME"])
jdk = Path(os.environ["JAVA_HOME"])
android = sdk / "platforms/android-35/android.jar"
templates = Path(os.environ.get("GODOT_TEMPLATES", here.parents[1]/".superpowers/godot451/editor_data/export_templates/4.5.1.stable"))
dest = here.parent / "godot/exports/templates"
dest.mkdir(parents=True, exist_ok=True)
with TemporaryDirectory() as tmp:
    classes = Path(tmp)
    kotlin = Path(os.environ.get("KOTLIN_HOME", here.parents[1]/".superpowers/godot451/kotlinc"))
    compiler = kotlin / "bin" / ("kotlinc.bat" if os.name=="nt" else "kotlinc")
    subprocess.run([compiler,"-language-version","2.0","-classpath",android,"-jvm-target","1.8","-d",classes,here/"bluetooth/BluetoothLink.kt"],check=True)
    subprocess.run([jdk/"bin/java", "-cp", sdk/"build-tools/35.0.0/lib/d8.jar",
                    "com.android.tools.r8.D8","--min-api","24","--lib",android,
                    "--classpath",kotlin/"lib/kotlin-stdlib.jar","--output",classes, *classes.rglob("*.class")], check=True)
    for target in ("debug","release"):
        name="android_"+target+".apk"
        with ZipFile(templates/name) as source, ZipFile(dest/name,"w") as out:
            for entry in source.infolist():
                if entry.filename.startswith("META-INF/") and entry.filename.endswith((".SF",".RSA",".DSA","MANIFEST.MF")):
                    continue
                out.writestr(entry, source.read(entry))
            index = 2
            while f"classes{index}.dex" in source.namelist():
                index += 1
            out.write(classes/"classes.dex",f"classes{index}.dex",ZIP_DEFLATED)
        print("Prepared",name, "with Bluetooth transport")
