"""Offline release checks. No access to a device, live GitHub, or the user's keystores."""

import base64
from contextlib import chdir
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import android_release as release  # noqa: E402


def disposable_key(subject):
    password = secrets.token_hex(24)
    auth = {**os.environ, release.PASSWORD: password}
    with tempfile.TemporaryDirectory() as folder:
        store = Path(folder) / "test.p12"
        args = ["-keystore", store, "-storetype", "PKCS12", "-alias", "smart-panel", "-storepass:env", release.PASSWORD]
        release.run(
            "keytool", "-genkeypair", *args, "-keyalg", "RSA", "-validity", "1", "-dname", f"CN={subject}", env=auth
        )
        cert = release.run("keytool", "-exportcert", *args, env=auth)
        return {
            release.KEYSTORE: base64.b64encode(store.read_bytes()).decode(),
            release.PASSWORD: password,
            "FB_PANEL_ANDROID_CERT_SHA256": hashlib.sha256(cert).hexdigest(),
        }


def fixture(directory, version, code, package=release.PACKAGE, sdk=24, debuggable=False, wrong_abi=False):
    # Compile a real binary AndroidManifest, with minimal ELF headers for both Flutter ABIs.
    manifest = directory / "AndroidManifest.xml"
    manifest.write_text(f"""<manifest xmlns:android="http://schemas.android.com/apk/res/android"
        package="{package}" android:versionCode="{code}" android:versionName="{version}">
        <uses-sdk android:minSdkVersion="{sdk}" android:targetSdkVersion="36"/>
        <application android:hasCode="false" android:debuggable="{str(debuggable).lower()}"/>
        </manifest>""")
    apk = directory / "incoming/app-release.apk"
    apk.parent.mkdir(exist_ok=True)
    platform = Path(os.environ["ANDROID_HOME"]) / "platforms/android-36/android.jar"
    release.run(release.tool("aapt2"), "link", "-I", platform, "--manifest", manifest, "-o", apk)
    with zipfile.ZipFile(apk, "a") as archive:
        for abi, kind, machine in [("armeabi-v7a", 1, 40), ("arm64-v8a", 2, 40 if wrong_abi else 183)]:
            for library in ("libapp.so", "libflutter.so"):
                archive.writestr(
                    f"lib/{abi}/{library}", b"\x7fELF" + bytes([kind, 1]) + bytes(12) + bytes([machine, 0])
                )
    return apk


class BuildTests(unittest.TestCase):
    def test_release_build_overrides_channel_counter_and_flutter_defaults(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.dict(os.environ, {"GITHUB_OUTPUT": str(Path(folder) / "output")}, clear=True),
            patch.object(release.time, "time", return_value=release.EPOCH + 9999),
            patch.object(release.subprocess, "run") as build,
        ):
            release.build("1.1.0")
            args = build.call_args.args[0]
            self.assertIn("--build-name=1.1.0", args)
            self.assertIn("--build-number=9999", args)
            self.assertIn("--dart-define=APP_BUILD=9999", args)
            self.assertEqual(build.call_args.kwargs["env"]["FB_PANEL_ANDROID_PUBLISH"], "1")
            self.assertEqual(Path(os.environ["GITHUB_OUTPUT"]).read_text(), "code=9999\n")


class SigningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = disposable_key("Android Test Release")
        cls.debug = disposable_key("Android Debug")
        cls.other = disposable_key("Other Release")

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name)
        self.version = "1.1.0-alpha.75"
        self.code = 101
        self.source = fixture(self.directory, self.version, self.code)

    def sign(self, credentials, expect_success=False):
        temp = self.directory / "temp"
        temp.mkdir(exist_ok=True)
        env = {name: os.environ[name] for name in ("PATH", "ANDROID_HOME", "JAVA_HOME", "HOME") if name in os.environ}
        env.update(
            credentials, RUNNER_TEMP=str(temp), FB_PANEL_APP_VERSION=self.version, FB_PANEL_APP_BUILD=str(self.code)
        )
        proc = subprocess.run(
            [sys.executable, "-B", release.__file__, "sign"],
            cwd=self.directory,
            env=env,
            capture_output=True,
            timeout=60,
            text=True,
        )
        log = proc.stdout + proc.stderr
        for name in (release.PASSWORD, release.KEYSTORE):
            if credentials.get(name) and credentials[name] in log:
                self.fail("Signing material leaked into output")
        self.assertEqual(list(temp.iterdir()), [])
        self.assertEqual(proc.returncode == 0, expect_success, log)
        apk = self.directory / f"smart-panel-display-android-{self.version}.apk"
        self.assertEqual(Path(f"{apk}.sha256").exists(), expect_success)
        return apk

    def test_two_clean_builds_same_certificate_and_final_download_check(self):
        first = self.sign(self.key, True)
        with tempfile.TemporaryDirectory() as folder:
            self.directory = Path(folder)
            self.version = "1.1.0-beta.0"
            self.code += 1
            fixture(self.directory, self.version, self.code)
            second = self.sign(self.key, True)
            pin = self.key["FB_PANEL_ANDROID_CERT_SHA256"]
            for apk in (first, second):
                release.check_signer(apk, pin)
            self.assertNotEqual(release.checksum(first)[:64], release.checksum(second)[:64])
            with (
                patch.dict(os.environ, {"FB_PANEL_ANDROID_CERT_SHA256": pin}),
                patch.object(release, "check_history") as history,
                chdir(self.directory),
            ):
                Path("version.json").write_text(json.dumps({"version": self.version}))
                release.verify(second, self.version, self.code)
                history.assert_called_once_with(self.code, pin)
                identity = json.loads(Path("version.json").read_text())["android"]
                self.assertEqual(identity["versionCode"], self.code)
                self.assertEqual(identity["certificateSha256"], pin)
                Path(f"{second}.sha256").write_text("stale")
                with self.assertRaisesRegex(release.ReleaseError, "checksum"):
                    release.verify(second, self.version, self.code)
                with self.assertRaisesRegex(release.ReleaseError, "Unexpected APK signer"):
                    release.check_signer(second, self.other["FB_PANEL_ANDROID_CERT_SHA256"])
                second.write_bytes(second.read_bytes() + b"corrupt")
                with self.assertRaises(release.ReleaseError):
                    release.check_signer(second, pin)

    def test_missing_corrupt_debug_and_unexpected_key(self):
        for credentials in [
            {},
            {**self.key, release.KEYSTORE: ""},
            {**self.key, release.PASSWORD: ""},
            {**self.key, "FB_PANEL_ANDROID_CERT_SHA256": ""},
            {**self.key, release.KEYSTORE: "bad-data"},
            {**self.key, release.PASSWORD: secrets.token_hex(12)},
            self.debug,
            {**self.key, "FB_PANEL_ANDROID_CERT_SHA256": self.other["FB_PANEL_ANDROID_CERT_SHA256"]},
        ]:
            self.sign(credentials)

    def test_invalid_payloads(self):
        for change in [{"package": "org.invalid.test"}, {"sdk": 25}, {"debuggable": True}, {"wrong_abi": True}]:
            with self.subTest(change=change):
                fixture(self.directory, self.version, self.code, **change)
                self.sign(self.key)
        fixture(self.directory, self.version, self.code)
        self.code += 1
        self.sign(self.key)
        self.code -= 1
        self.version = "1.1.0"
        self.sign(self.key)

    def test_never_resign_a_signed_input(self):
        signed = self.sign(self.other, True)
        self.source.write_bytes(signed.read_bytes())
        signed.unlink()
        Path(f"{signed}.sha256").unlink()
        self.sign(self.key)

    def test_final_apk_with_debug_signer_is_rejected_even_when_pinned(self):
        store = self.directory / "debug.p12"
        store.write_bytes(base64.b64decode(self.debug[release.KEYSTORE]))
        release.run(
            release.tool("apksigner"),
            "sign",
            "--ks",
            store,
            "--ks-pass",
            f"env:{release.PASSWORD}",
            self.source,
            env={**os.environ, release.PASSWORD: self.debug[release.PASSWORD]},
        )
        with self.assertRaisesRegex(release.ReleaseError, "debug certificate"):
            release.check_signer(self.source, self.debug["FB_PANEL_ANDROID_CERT_SHA256"])


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.pin = "a" * 64
        self.digest = "b" * 64
        self.pages = []
        self.metadata = {}
        mock = patch.object(release, "github", side_effect=self.github)
        mock.start()
        self.addCleanup(mock.stop)

    def github(self, *args):
        if "--paginate" in args and "--slurp" in args:
            return self.pages
        return self.metadata[int(args[-1].split("/")[-1])]

    def add_release(self, name, code):
        asset_id = len(self.pages) + 1
        apk = {
            "name": f"smart-panel-display-android-{name}.apk",
            "state": "uploaded",
            "created_at": "2027-01-03T00:00:00Z",
            "digest": f"sha256:{self.digest}",
        }
        self.pages.append([{"draft": False, "assets": [apk, {"name": "version.json", "id": asset_id}]}])
        self.metadata[asset_id] = {
            "android": {"certificateSha256": self.pin, "versionCode": code, "sha256": self.digest}
        }
        return apk

    def test_all_channels_and_pages_count_including_retries(self):
        self.add_release("2.0.0-beta.0", 120)
        self.add_release("1.2.0", 155)
        self.add_release("2.0.0-alpha.42", 110)
        for code in (109, 120, 154, 155):
            with self.assertRaisesRegex(release.ReleaseError, "non-increasing"):
                release.check_history(code, self.pin)
        release.check_history(156, self.pin)
        with self.assertRaisesRegex(release.ReleaseError, "certificate changed"):
            release.check_history(156, "c" * 64)

    def test_legacy_and_incomplete_history(self):
        with self.assertRaises(release.ReleaseError):
            release.check_history(101, self.pin)
        asset = self.add_release("1.1.0-alpha.74", 74)
        asset["created_at"] = "2026-12-20T21:58:30Z"
        self.metadata.clear()
        release.check_history(75, self.pin)
        with self.assertRaises(release.ReleaseError):
            release.check_history(74, self.pin)
        asset["created_at"] = "2026-12-20T21:58:31Z"
        with self.assertRaises(KeyError):
            release.check_history(101, self.pin)
        asset = self.add_release("1.1.0", 100)
        self.pages[0].clear()
        asset["digest"] = "sha256:" + "d" * 64
        with self.assertRaisesRegex(release.ReleaseError, "digest mismatch"):
            release.check_history(101, self.pin)


if __name__ == "__main__":
    unittest.main()
