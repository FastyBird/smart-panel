"""Check the two merged Android manifests, in ordinary then inventory order."""

import sys
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
PANEL = "com.fastybird.smartpanel"
MAIN = "android.intent.action.MAIN"
HOME = "android.intent.category.HOME"
LAUNCHER = "android.intent.category.LAUNCHER"
DEFAULT = "android.intent.category.DEFAULT"


def check(path, inventory):
    manifest = ET.parse(path).getroot()
    package = PANEL + (".inventory" if inventory else "")
    assert manifest.get("package") == package, path
    application = manifest.find("application")
    assert application.get(ANDROID + "label") == (
        "FastyBird Panel Probe" if inventory else "FastyBird Smart Panel"
    )

    def names(element, tag):
        return {node.get(ANDROID + "name") for node in element.findall(tag)}

    launchers = []
    homes = []
    for component in application:
        if component.tag not in ("activity", "activity-alias"):
            continue
        name = component.get(ANDROID + "name")
        for entry in component.findall("intent-filter"):
            categories = names(entry, "category")
            if LAUNCHER in categories:
                assert MAIN in names(entry, "action") and HOME not in categories
                assert component.get(ANDROID + "exported") == "true"
                assert component.get(ANDROID + "enabled", "true") == "true"
                assert component.get(ANDROID + "launchMode") in ("singleTop", "1")
                changes = component.get(ANDROID + "configChanges", "")
                # apkanalyzer returns the encoded ActivityInfo.CONFIG_ORIENTATION bit.
                assert "orientation" in changes.split("|") or (
                    changes.startswith("0x") and int(changes, 16) & 0x80
                )
                launchers.append(name)
            if HOME in categories:
                assert MAIN in names(entry, "action") and DEFAULT in categories
                assert component.get(ANDROID + "exported") == "true"
                assert component.get(ANDROID + "enabled") == "false"
                homes.append(name)

    assert launchers == [PANEL + ".MainActivity"], launchers
    assert homes == ([] if inventory else [PANEL + ".HomeActivity"]), homes
    if inventory:
        assert HOME not in names(manifest, ".//category")
    else:
        queries = names(manifest, "queries/intent/action")
        assert "android.settings.HOME_SETTINGS" in queries
        assert "android.intent.action.MANAGE_DEFAULT_APP" in queries
    assert "android.permission.MANAGE_ROLE_HOLDERS" not in names(manifest, "uses-permission")
    assert "android.permission.RECEIVE_BOOT_COMPLETED" not in names(manifest, "uses-permission")
    print(f"{package} ordinary launchers={len(launchers)} disabled Home filters={len(homes)}")


if __name__ == "__main__":
    if len(sys.argv) != 3 or not __debug__:
        sys.exit("Run python3 check_home_manifests.py PANEL.xml INVENTORY.xml")
    check(sys.argv[1], False)
    check(sys.argv[2], True)
