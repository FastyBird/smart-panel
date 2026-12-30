"""Offline installer tests. All release traffic and ADB operations are intercepted here."""

import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps/backend/src/modules/system/scripts"))
import android_install as installer  # noqa: E402


def arm_apk():
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        for abi, kind, machine in [("armeabi-v7a", 1, 40), ("arm64-v8a", 2, 183)]:
            for name in ("libflutter.so", "libapp.so"):
                archive.writestr(f"lib/{abi}/{name}", b"\x7fELF" + bytes([kind, 1]) + bytes(12) + bytes([machine, 0]))
    return data.getvalue()


class Transport(unittest.TestCase):
    def setUp(self):
        self.serial = "fixture-B"
        self.devices = "fixture-A\tdevice\nfixture-B\tdevice\n"
        self.pin = "a" * 64
        self.sdk = "27"
        self.abis = "armeabi-v7a,armeabi"
        self.packages = "package:android\npackage:com.fastybird.smartpanel\n"
        self.path = "package:/data/app/com.fastybird.smartpanel-test/base.apk"
        self.previous = (b"old", "1.1.0-alpha.75", 100)
        self.installs = []
        self.visited = []
        self.folders = set()
        self.result = "Performing Streamed Install\nSuccess\n"
        self.after = None
        self.reports = {}
        self.real_tools = False
        self.channel = None
        self.publish(arm_apk(), "1.1.0-beta.0", 101)

    def publish(self, payload, version, code):
        self.new = (payload, version, code)
        self.version = version
        self.name = f"smart-panel-display-android-{version}.apk"
        digest = hashlib.sha256(payload).hexdigest()
        self.release = {
            "tag_name": "v" + version,
            "draft": False,
            "prerelease": "-" in version,
            "assets": [
                {"name": self.name, "digest": "sha256:" + digest, "state": "uploaded"},
                {"name": self.name + ".sha256", "state": "uploaded"},
                {"name": "version.json", "state": "uploaded"},
            ],
        }
        self.identity = {"sha256": digest, "versionCode": code, "certificateSha256": self.pin}
        self.metadata = {
            "version": version,
            "channel": version.split("-")[1].split(".")[0] if "-" in version else "latest",
            "android": self.identity,
        }
        self.checksum = f"{digest}  {self.name}\n".encode()

    def download(self, url, output=None):
        self.visited.append(url)
        if url in (f"{installer.API}/tags/v{self.new[1]}", f"{installer.API}/latest"):
            return json.dumps(self.release).encode()
        if url.startswith(f"{installer.API}?per_page=100&page="):
            return json.dumps(self.pages[int(url.split("=")[-1]) - 1]).encode()
        root = f"https://github.com/FastyBird/smart-panel/releases/download/v{self.new[1]}/"
        if url == root + "version.json":
            return json.dumps(self.metadata).encode()
        if url == root + self.name + ".sha256":
            return self.checksum
        self.assertEqual(url, root + self.name)
        self.assertEqual(output.name, self.name)
        self.folders.add(output.parent)
        output.write_bytes(self.new[0])

    def adb(self, *args):
        if args == ("devices",):
            return "List of devices attached\n" + self.devices
        self.assertEqual(args[:2], ("-s", self.serial))
        cmd = args[2:]
        active = (self.after or self.new) if self.installs else self.previous
        if cmd == ("shell", "getprop", "ro.build.version.sdk"):
            return self.sdk
        if cmd == ("shell", "getprop", "ro.product.cpu.abilist"):
            return self.abis
        if cmd == ("shell", "pm", "list", "packages", "-u"):
            return self.packages if not self.installs else "package:android\npackage:com.fastybird.smartpanel\n"
        if cmd == ("shell", "pm", "path", "com.fastybird.smartpanel"):
            return self.path
        if cmd == ("shell", "dumpsys", "package", "com.fastybird.smartpanel"):
            return f"  versionCode={active[2]} minSdk=24 targetSdk=36\n  versionName={active[1]}\n"
        if cmd[0] == "pull":
            self.assertEqual(cmd[1], self.path.removeprefix("package:"))
            self.assertIn(cmd[2].parent, self.folders)
            cmd[2].write_bytes(active[0])
            return ""
        if cmd[0] == "install":
            self.installs.append(cmd)
            self.assertIn(cmd[-1].parent, self.folders)
            self.assertEqual(cmd[-1].read_bytes(), self.new[0])
            return self.result
        self.fail(f"Unexpected device command: {cmd}")

    def command(self, *args, **kwargs):
        if args[0] == "adb":
            return self.adb(*args[1:]).encode()
        name = Path(args[0]).name
        self.assertIn(name, ("apksigner", "aapt2"))
        if self.real_tools:
            return self.sdk_run(*args, **kwargs)

        apk = args[-1]
        previous = apk.name == "previous.apk"
        _, version, code = self.previous if previous else self.new
        if name == "aapt2":
            report = (
                f"package: name='{installer.PACKAGE}' versionCode='{code}' versionName='{version}'\nminSdkVersion:'24'"
            )
        else:
            report = (
                f"Number of signers: 1\nSigner #1 certificate SHA-256 digest: {self.pin}\n"
                "Verified using v2 scheme (APK Signature Scheme v2): true\n"
            )
        return self.reports.get((name, previous), report).encode()

    def execute(self, *extra, confirm=False):
        args = ["installer", "--serial", self.serial]
        if not confirm:
            args.append("--yes")
        if self.channel:
            args.append("--" + self.channel)
        elif self.version is not None:
            args.extend(["--version", self.version])
        self.sdk_run = installer.run
        output = io.StringIO()
        env = {"FB_PANEL_ANDROID_CERT_SHA256": self.pin, "ANDROID_HOME": os.environ.get("ANDROID_HOME", "/fake")}
        with (
            patch.dict(os.environ, env),
            patch.object(sys, "argv", args + list(extra)),
            patch.object(installer, "download", self.download),
            patch.object(installer, "run", self.command),
            contextlib.redirect_stdout(output),
        ):
            installer.main()
        self.assertNotIn(self.serial, output.getvalue())
        return output.getvalue()

    def refused(self, reason):
        with self.assertRaisesRegex(installer.InstallError, reason):
            self.execute()
        self.assertEqual(self.installs, [])

    def tearDown(self):
        for folder in self.folders:
            self.assertFalse(folder.exists(), "Leaked temporary APKs")


class OfflineTests(Transport):
    def test_exact_prefixed_tag_and_selected_upgrade_on_two_attached_units(self):
        self.version = "v" + self.version
        output = self.execute()
        self.assertEqual(self.visited[0], f"{installer.API}/tags/v1.1.0-beta.0")
        self.assertEqual([cmd[:-1] for cmd in self.installs], [("install", "-r")])
        self.assertIn("Installed and verified com.fastybird.smartpanel 1.1.0-beta.0 (versionCode 101)", output)
        self.assertIn("App health was not tested. Home is unchanged.", output)

    def test_first_install_stable(self):
        self.publish(arm_apk(), "1.1.0", 102)
        self.abis = "arm64-v8a"
        self.packages = "package:android\npackage:com.fastybird.smartpanel.other\n"
        self.version = None
        self.execute()
        self.assertEqual(self.visited[0], f"{installer.API}/latest")
        self.assertEqual([cmd[:-1] for cmd in self.installs], [("install",)])

    def test_channel_pagination_and_no_fallback(self):
        self.channel = "beta"
        alpha = dict(self.release, tag_name="v1.1.0-alpha.99")
        self.pages = [[alpha] * 100, [dict(self.release, draft=True), self.release]]
        self.execute()
        self.assertTrue(self.visited[1].endswith("page=2"))
        self.installs.clear()
        self.pages = [[alpha]]
        self.refused("No published beta")
        self.channel = "alpha"
        self.publish(arm_apk(), "1.1.0-alpha.99", 201)
        self.pages = [[self.release]]
        self.execute()

    def test_missing_conflicting_or_invalid_selection(self):
        for serial, state, reason in [
            ("", self.devices, "--serial"),
            ("unknown", "", "not connected"),
            ("fixture-B", "fixture-B\toffline\n", "offline"),
            ("fixture-B", "fixture-B\tunauthorized\n", "unauthorized"),
            ("fixture-B", self.devices + "fixture-B\tdevice\n", "Ambiguous"),
        ]:
            with self.subTest(state=state):
                self.serial, self.devices = serial, state
                self.refused(reason)
        self.assertFalse(self.visited)
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            self.execute("--alpha")
        self.assertEqual(self.installs, [])

    def test_invalid_release_selection(self):
        self.version = "v1.1.0-beta.0/../x"
        self.refused("Invalid Android release version")
        self.version = self.new[1]
        for field, value, reason in [
            ("draft", True, "unpublished"),
            ("prerelease", False, "inconsistent"),
            ("tag_name", "v1.1.0-beta.1", "differs"),
        ]:
            with patch.dict(self.release, {field: value}):
                self.refused(reason)
        self.version = None
        self.refused("stable")

    def test_wrong_ambiguous_or_incomplete_assets(self):
        assets = self.release["assets"]
        for asset in assets:
            for variant in (assets + [asset], [a for a in assets if a != asset]):
                with patch.dict(self.release, assets=variant):
                    self.refused("exactly one published")
        for change in (
            {"state": "new"},
            {"name": self.name + ".sha256"},
            {"name": "wrong-" + self.name},
            {"name": self.name.replace("beta.0", "beta.1")},
        ):
            with patch.dict(assets[0], change):
                self.refused("exactly one published")

    def test_missing_untrusted_or_inconsistent_release_identity(self):
        for mapping, field, value, reason in [
            (self.metadata, "version", "1.2.0", "version.json"),
            (self.metadata, "channel", "alpha", "version.json"),
            (self.metadata, "android", None, "Missing Android identity"),
            (self.identity, "certificateSha256", "b" * 64, "trusted fingerprint"),
            (self.identity, "sha256", "a" * 64, "published APK SHA-256"),
            (self.release["assets"][0], "digest", None, "published APK SHA-256"),
            (self.identity, "versionCode", 111, "Candidate versionName or versionCode"),
        ]:
            with self.subTest(field=field), patch.dict(mapping, {field: value}):
                self.refused(reason)
        for code in (True, 1.5, None, "101", 0, 2_100_000_001):
            with patch.dict(self.identity, versionCode=code):
                self.refused("Invalid release versionCode")
        self.pin = "a" * 16
        self.refused("trusted full certificate")

    def test_corruption_and_wrong_checksum_filename(self):
        with patch.object(self, "checksum", self.checksum.replace(b".apk", b".apk.bak")):
            self.refused("checksum file")
        self.new = (self.new[0] + b"corrupt", *self.new[1:])
        self.refused("Downloaded APK SHA-256 mismatch")

    def test_signer_and_manifest_checks_on_both_apks(self):
        for previous in (False, True):
            with self.subTest(previous=previous):
                for name, report, reason in [
                    ("apksigner", "Number of signers: 2", "signer"),
                    ("apksigner", f"Number of signers: 1\nSigner #1 certificate SHA-256 digest: {'b' * 64}", "signer"),
                    ("apksigner", f"Number of signers: 1\nSigner #1 certificate SHA-256 digest: {self.pin}", "v2"),
                    (
                        "apksigner",
                        f"Number of signers: 1\nSigner #1 certificate SHA-256 digest: {self.pin}\n"
                        "Signer #1 certificate DN: CN=Android Debug",
                        "debug signer",
                    ),
                    ("aapt2", "package: name='other' versionCode='101' versionName='1.1.0-beta.0'", "package"),
                    ("aapt2", "package: name='com.fastybird.smartpanel' versionCode='101' versionName='x'", "API 24"),
                    (
                        "aapt2",
                        "package: name='com.fastybird.smartpanel' versionCode='101' versionName='x'\n"
                        "minSdkVersion:'24'\napplication-debuggable",
                        "Debuggable",
                    ),
                    (
                        "aapt2",
                        "package: name='com.fastybird.smartpanel' versionCode='101' versionName='x'\n"
                        "minSdkVersion:'24'",
                        "version",
                    ),
                ]:
                    with patch.dict(self.reports, {(name, previous): report}):
                        self.refused(reason)

    def test_incompatible_unit_and_unknown_installed_package(self):
        for field, value, reason in [
            ("sdk", "23", "API 24"),
            ("sdk", "", "API 24"),
            ("abis", "x86_64", "ABI"),
            ("abis", "", "ABI"),
            ("packages", "", "inventory"),
            ("packages", "Error: permission denied", "inventory"),
            ("path", "", "one installed"),
            ("path", self.path + "\npackage:/split.apk", "one installed"),
            ("previous", (b"old", "old", "unknown"), "installed version"),
            ("previous", (b"old", "old", 101), "higher versionCode"),
            ("previous", (b"old", "old", 102), "higher versionCode"),
        ]:
            with self.subTest(field=field, value=value), patch.object(self, field, value):
                self.refused(reason)
        self.publish(arm_apk().replace(b"libapp.so", b"libbad.so"), "1.1.0", 112)
        self.refused("Missing or duplicate")

    def test_install_failure_or_wrong_post_install_evidence_never_retries(self):
        for result, after in [
            ("Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]", None),
            ("", None),
            ("Not Success", None),
            ("Success", self.previous),
            ("Success", (b"different", *self.new[1:])),
        ]:
            self.installs.clear()
            self.result, self.after = result, after
            with self.assertRaisesRegex(installer.InstallError, "result unverified"):
                self.execute()
            self.assertEqual(len(self.installs), 1)

    def test_tool_errors_redact_identifiers_and_never_report_success(self):
        for failure, reason in [
            (FileNotFoundError(), "Cannot run adb"),
            (subprocess.TimeoutExpired("adb", 60), "timed out"),
            (subprocess.CompletedProcess([], 1, b"", b"fixture-B"), "adb failed"),
            (
                subprocess.CompletedProcess([], 1, b"", b"INSTALL_FAILED_UPDATE_INCOMPATIBLE fixture-B"),
                "INSTALL_FAILED_UPDATE_INCOMPATIBLE",
            ),
        ]:
            with (
                patch.object(
                    subprocess,
                    "run",
                    side_effect=failure if isinstance(failure, Exception) else None,
                    return_value=failure,
                ),
                self.assertRaisesRegex(installer.InstallError, reason) as error,
            ):
                installer.run("adb", "devices")
            self.assertNotIn("fixture-B", str(error.exception))

    def test_cancel_before_writing(self):
        with patch("builtins.input", return_value="no"):
            self.assertIn("cancelled", self.execute(confirm=True))
        self.assertEqual(self.installs, [])

    def test_selection_rechecked_before_install_and_after_writing(self):
        original = self.adb
        for change_at, writes in [(3, 0), (4, 1)]:
            checks = 0

            def disconnect(*args):
                nonlocal checks
                if args == ("devices",):
                    checks += 1
                    if checks == change_at:
                        return "List of devices attached\nfixture-A\tdevice\n"
                return original(*args)

            with patch.object(self, "adb", disconnect), self.assertRaisesRegex(installer.InstallError, "not connected"):
                self.execute()
            self.assertEqual(len(self.installs), writes)

    def test_transfer_errors_and_changed_candidate_block_install(self):
        original = self.adb

        def fail_pull(*args):
            if "pull" in args:
                raise installer.InstallError("Cannot read the installed base APK")
            return original(*args)

        def corrupt(*args):
            if "pull" in args:
                (args[-1].parent / self.name).write_bytes(b"changed")
            return original(*args)

        with patch.object(self, "adb", fail_pull):
            self.refused("Cannot read")
        with patch.object(self, "adb", corrupt):
            self.refused("changed after verification")
        with patch.object(self, "download", side_effect=installer.InstallError("Download timed out")):
            self.refused("Download timed out")

    def test_multiple_selectors(self):
        for option in ("--serial", "--version"):
            with self.assertRaisesRegex(installer.InstallError, "exactly one"):
                self.execute(option, "other")
        self.assertEqual(self.installs, [])
        self.assertFalse(self.visited)


class EntrypointTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.bin = self.root / "tools"
        self.bin.mkdir()
        # Explicit allowlist. No real device or network tool can be found on this PATH.
        for tool in ("dirname", "mktemp", "rm", "uname"):
            (self.bin / tool).symlink_to(shutil.which(tool))
        (self.bin / "python3").symlink_to(sys.executable)
        self.script = ROOT / "scripts/install-display.sh"
        self.helper = Path(installer.__file__)
        self.env = {
            "PATH": str(self.bin),
            "TMPDIR": str(self.root),
            "ANDROID_HOME": str(self.root),
            "FB_PANEL_ANDROID_CERT_SHA256": "a" * 64,
            "HELPER": str(self.helper),
        }
        self.stub(
            "adb",
            """
if sys.argv[1:] != ["devices"]:
    sys.exit("Unexpected ADB call")
print("List of devices attached\\nfixture-A\\tdevice\\nfixture-B\\tdevice")
""",
        )
        self.stub(
            "curl",
            """
if "-o" in sys.argv:
    Path("helper-request").write_text("\\n".join(sys.argv[1:]))
    Path(sys.argv[-1]).write_bytes(Path(os.environ["HELPER"]).read_bytes())
else:
    Path("request").write_text(sys.argv[-1])
    print('{"tag_name":"v1.1.0-beta.0","draft":false,"prerelease":true,"assets":[]}')
""",
        )

    def stub(self, name, body):
        file = self.bin / name
        file.write_text("#!/usr/bin/env python3\nimport os, sys\nfrom pathlib import Path\n" + body)
        file.chmod(0o700)

    def invoke(self, *args, piped=False):
        result = subprocess.run(
            ["/bin/bash", *(["-s", "--"] if piped else [self.script]), "--platform", "android", *args],
            env=self.env,
            cwd=self.root,
            text=True,
            input=self.script.read_text() if piped else "",
            capture_output=True,
            timeout=15,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("Installation Complete", result.stdout)
        self.assertFalse([p for p in self.root.iterdir() if p.is_dir() and p != self.bin])
        return result.stdout + result.stderr

    def test_piped_and_local_use_the_same_verified_helper_and_exact_tag(self):
        for piped in (False, True):
            with self.subTest(piped=piped):
                output = self.invoke("--serial", "fixture-B", "--version", "v1.1.0-beta.0", piped=piped)
                self.assertIn("exactly one published smart-panel-display-android-1.1.0-beta.0.apk", output)
                request = self.root / "request"
                self.assertEqual(request.read_text(), installer.API + "/tags/v1.1.0-beta.0")
                request.unlink()
                self.assertEqual((self.root / "helper-request").exists(), piped)

    def assert_pinned_helper_request(self):
        helper = self.helper.read_bytes()
        # Git uses the object header and contents for addressing. The installer verifies SHA-256 separately.
        blob = hashlib.sha1(f"blob {len(helper)}\0".encode() + helper, usedforsecurity=False).hexdigest()
        url = f"https://api.github.com/repos/{installer.REPO}/git/blobs/{blob}"
        args = (self.root / "helper-request").read_text().splitlines()
        self.assertEqual([arg for arg in args if arg.startswith("https://")], [url])
        self.assertIn("Accept: application/vnd.github.raw+json", args)

    def test_release_copy_fetches_the_exact_helper_blob_independent_of_apk_version(self):
        self.script = Path(shutil.copyfile(self.script, self.root / "install-display.sh"))
        for tag in ("v1.1.0-alpha.74", "v1.1.0-beta.0"):
            with self.subTest(tag=tag):
                self.invoke("--serial", "fixture-B", "--version", tag)
                self.assert_pinned_helper_request()
                self.assertEqual((self.root / "request").read_text(), f"{installer.API}/tags/{tag}")
                (self.root / "helper-request").unlink()

    def test_release_copy_ignores_a_different_checkout_helper_and_verifies_the_download(self):
        checkout = self.bin / "different checkout"
        script = checkout / "scripts/install-display.sh"
        script.parent.mkdir(parents=True)
        self.script = Path(shutil.copyfile(self.script, script))
        local = checkout / self.helper.relative_to(ROOT)
        local.parent.mkdir(parents=True)
        stale = b'from pathlib import Path\nPath("unexpected-execution").touch()\n'
        local.write_bytes(stale)
        tag = "v1.1.0-beta.0"
        for valid in (True, False):
            with self.subTest(valid_download=valid):
                self.env["HELPER"] = str(self.helper if valid else local)
                output = self.invoke("--serial", "fixture-B", "--version", tag)
                self.assert_pinned_helper_request()
                (self.root / "helper-request").unlink()
                self.assertEqual(local.read_bytes(), stale)
                self.assertFalse((self.root / "unexpected-execution").exists())
                request = self.root / "request"
                if valid:
                    self.assertEqual(request.read_text(), f"{installer.API}/tags/{tag}")
                    request.unlink()
                else:
                    self.assertIn("Cannot verify", output)
                    self.assertFalse(request.exists())

    def test_missing_duplicate_serial_home_request_and_untrusted_helper(self):
        self.assertIn("requires --serial", self.invoke())
        self.assertIn("exactly one", self.invoke("--serial", "A", "--serial", "B"))
        self.assertIn("Home selection is separate", self.invoke("--serial", "A", "--kiosk"))
        self.env["HELPER"] = str(self.script)
        self.assertIn("Cannot verify", self.invoke("--serial", "A", piped=True))
        self.assertFalse((self.root / "request").exists())


if __name__ == "__main__":
    unittest.main()
