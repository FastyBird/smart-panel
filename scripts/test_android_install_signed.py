"""Offline SDK integration. Use only newly generated, disposable signing keys."""

from contextlib import chdir
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_android_install import ROOT, Transport  # noqa: E402

sys.path.insert(0, str(ROOT / ".github/scripts/test"))
from test_android_release import disposable_key, fixture, release  # noqa: E402


def signed(key, version, code):
    with tempfile.TemporaryDirectory() as folder, chdir(folder), patch.dict(os.environ, key, RUNNER_TEMP=folder):
        fixture(Path(folder), version, code)
        apk = Path(f"smart-panel-display-android-{version}.apk")
        release.sign(apk, version, code)
        return apk.read_bytes(), version, code


class SignedTests(Transport):
    @classmethod
    def setUpClass(cls):
        cls.key = disposable_key("Installer test release")

    def setUp(self):
        super().setUp()
        self.pin = self.key["FB_PANEL_ANDROID_CERT_SHA256"]
        self.real_tools = True

    def test_alpha_73_to_alpha_74_with_distinct_signers(self):
        # Even with otherwise valid metadata and a pinned candidate, these two
        # independently generated certificates cannot support an in-place upgrade.
        self.previous = signed(disposable_key("Fixture alpha 73"), "1.1.0-alpha.73", 73)
        self.publish(*signed(self.key, "1.1.0-alpha.74", 74))
        self.refused("Unexpected APK signer")

    def test_two_selected_upgrades_and_independent_unit(self):
        alpha = signed(self.key, "1.1.0-alpha.75", 100)
        beta = signed(self.key, "1.1.0-beta.0", 101)
        stable = signed(self.key, "1.1.0", 102)
        units = {"fixture-A": alpha, "fixture-B": alpha}
        for self.serial, target in [("fixture-A", beta), ("fixture-A", stable), ("fixture-B", beta)]:
            self.previous = units[self.serial]
            self.publish(*target)
            self.installs.clear()
            self.assertIn("Installed and verified", self.execute())
            self.assertEqual([cmd[:-1] for cmd in self.installs], [("install", "-r")])
            units[self.serial] = target
        self.assertEqual(len(self.folders), 3)
        self.assertEqual(units, {"fixture-A": stable, "fixture-B": beta})

    def test_broken_signature_even_when_file_hashes_match(self):
        payload, version, code = signed(self.key, "1.1.0-alpha.76", 105)
        self.publish(b"bad" + payload[3:], version, code)
        self.refused("apksigner failed")


if __name__ == "__main__":
    unittest.main()
