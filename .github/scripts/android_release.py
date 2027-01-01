"""Build, sign and verify the Android release asset. Requires only the runner's SDK and Python."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import zipfile


PACKAGE = "com.fastybird.smartpanel"
# Seconds since 2020-01-01 UTC. Neither Flutter's pubspec suffix nor a workflow
# run number is monotonic across alpha, beta and production.
EPOCH = 1577836800
MAX_CODE = 2_100_000_000
KEYSTORE = "FB_PANEL_ANDROID_KEYSTORE_BASE64"
PASSWORD = "FB_PANEL_ANDROID_KEYSTORE_PASSWORD"


class ReleaseError(Exception):
    """Only these messages are safe for the release log."""


def require(condition, message):
    if not condition:
        raise ReleaseError(message)


def tool(name):
    return Path(os.environ["ANDROID_HOME"]) / "build-tools" / "36.0.0" / name


def run(*args, env=None, timeout=90):
    # Never relay signing tool output (including exception details) on failure.
    result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout, env=env)
    require(result.returncode == 0, f"{Path(args[0]).name} failed")
    return result.stdout


def version_code(value):
    require(type(value) is int and 0 < value <= MAX_CODE, "Invalid Android versionCode")
    return value


def fingerprint():
    pin = os.environ.get("FB_PANEL_ANDROID_CERT_SHA256", "").lower()
    require(re.fullmatch("[0-9a-f]{64}", pin), "Missing or invalid release certificate SHA-256")
    return pin


def build(version):
    code = version_code(int(time.time()) - EPOCH)
    subprocess.run(
        [
            "flutter",
            "build",
            "apk",
            "--release",
            f"--build-name={version}",
            f"--build-number={code}",
            f"--dart-define=APP_VERSION={version}",
            f"--dart-define=APP_BUILD={code}",
        ],
        cwd="apps/panel",
        env={**os.environ, "FB_PANEL_ANDROID_PUBLISH": "1"},
        check=True,
    )
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"code={code}", file=output)


def check_payload(apk, version, code):
    badging = run(tool("aapt2"), "dump", "badging", apk).decode()
    expected = f"package: name='{PACKAGE}' versionCode='{code}' versionName='{version}'"
    require(badging.startswith(expected), "Wrong APK package, versionCode or versionName")
    require("minSdkVersion:'24'" in badging.splitlines(), "Expected minSdk 24")
    require("application-debuggable" not in badging.splitlines(), "Debuggable APK")
    with zipfile.ZipFile(apk) as archive:
        for abi, elf_class, machine in [("armeabi-v7a", 1, 40), ("arm64-v8a", 2, 183)]:
            for library in ("libflutter.so", "libapp.so"):
                name = f"lib/{abi}/{library}"
                require(archive.namelist().count(name) == 1, f"Missing or duplicate {name}")
                with archive.open(name) as stream:
                    header = stream.read(20)
                require(
                    header[:6] == b"\x7fELF" + bytes([elf_class, 1])
                    and int.from_bytes(header[18:20], "little") == machine,
                    f"Wrong architecture for {name}",
                )


def check_signer(apk, pin):
    # Also check the signer seen by pre-v3 Android (including 8.1), even if
    # a newer device could accept a certificate rotation.
    for options in ([], ["--max-sdk-version", "27"]):
        report = run(tool("apksigner"), "verify", "--verbose", "--print-certs", *options, apk).decode()
        digests = re.findall(r"^Signer #\d+ certificate SHA-256 digest: (\w+)$", report, re.M)
        require(digests == [pin] and "Number of signers: 1" in report.splitlines(), "Unexpected APK signer")
        require(not re.search(r"certificate DN: .*debug", report, re.I), "Android debug certificate")
        require("Verified using v2 scheme (APK Signature Scheme v2): true" in report, "Missing APK v2 signature")


def sign(apk, version, code):
    encoded = os.environ.pop(KEYSTORE, "")
    password = os.environ.pop(PASSWORD, "")
    pin = fingerprint()
    require(encoded and password.strip(), "Missing Android signing credentials")
    source = Path("incoming/app-release.apk")
    check_payload(source, version, code)
    # Never silently replace a debug (or other) signature.
    with zipfile.ZipFile(source) as archive:
        require(
            not any(re.fullmatch(r"META-INF/.*\.(SF|RSA|DSA|EC)", name, re.I) for name in archive.namelist()),
            "APK already signed",
        )
        # A v2/v3 signing block ends immediately before the ZIP central directory.
        archive.fp.seek(max(0, archive.start_dir - 16))
        require(archive.fp.read(16) != b"APK Sig Block 42", "APK already signed")

    with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as folder:
        store = Path(folder) / "panel.p12"
        with store.open("xb") as stream:
            os.fchmod(stream.fileno(), 0o600)
            stream.write(base64.b64decode(encoded, validate=True))
        auth = {**os.environ, PASSWORD: password}
        key_args = ["-keystore", store, "-storetype", "PKCS12", "-alias", "smart-panel", "-storepass:env", PASSWORD]
        cert = run("keytool", "-exportcert", *key_args, env=auth)
        require(hashlib.sha256(cert).hexdigest() == pin, "Unexpected signing key")
        description = run("keytool", "-list", "-v", *key_args, env=auth)
        require(b"debug" not in description.lower(), "Debug signing key")
        run(
            tool("apksigner"),
            "sign",
            "--ks",
            store,
            "--ks-type",
            "PKCS12",
            "--ks-key-alias",
            "smart-panel",
            "--ks-pass",
            f"env:{PASSWORD}",
            "--key-pass",
            f"env:{PASSWORD}",
            "--v4-signing-enabled",
            "false",
            "--out",
            apk,
            source,
            env=auth,
        )
    check_payload(apk, version, code)
    check_signer(apk, pin)
    Path(f"{apk}.sha256").write_text(checksum(apk))


def checksum(apk):
    with apk.open("rb") as stream:
        return f"{hashlib.file_digest(stream, 'sha256').hexdigest()}  {apk.name}\n"


def github(*args):
    return json.loads(run("gh", "api", *args))


def check_history(code, pin):
    # All three publishing workflows share the release-publish concurrency group.
    # Include prereleases, backports and the existing assets of a retried release.
    pages = github("--paginate", "--slurp", "repos/{owner}/{repo}/releases?per_page=100")
    previous = []
    for page in pages:
        for release in page:
            if release["draft"]:
                continue
            assets = {asset["name"]: asset for asset in release["assets"]}
            for name, asset in assets.items():
                if not (name.startswith("smart-panel-display-android-") and name.endswith(".apk")):
                    continue
                require(asset["state"] == "uploaded", "Incomplete Android release asset")
                if asset["created_at"] <= "2026-12-20T21:58:30Z":
                    # The last legacy debug build was alpha.74. No identity in version.json yet.
                    previous.append(74)
                    continue
                require("version.json" in assets, "Published release lacks Android metadata")
                metadata = assets["version.json"]
                identity = github(
                    "-H",
                    "Accept: application/octet-stream",
                    f"repos/{{owner}}/{{repo}}/releases/assets/{metadata['id']}",
                )["android"]
                require(identity["certificateSha256"] == pin, "Published release certificate changed")
                require(
                    re.fullmatch("[0-9a-f]{64}", identity["sha256"])
                    and asset["digest"] == f"sha256:{identity['sha256']}",
                    "Published APK digest mismatch",
                )
                previous.append(version_code(identity["versionCode"]))
    require(previous and code > max(previous), "Missing release history or non-increasing Android versionCode")


def verify(apk, version, code):
    pin = fingerprint()
    check_payload(apk, version, code)
    check_signer(apk, pin)
    digest = checksum(apk)
    require(Path(f"{apk}.sha256").read_text() == digest, "Android checksum mismatch")
    check_history(code, pin)
    metadata = Path("version.json")
    data = json.loads(metadata.read_text())
    require(data["version"] == version, "Android version differs from release")
    data["android"] = {"versionCode": code, "certificateSha256": pin, "sha256": digest[:64]}
    metadata.write_text(json.dumps(data, indent=2) + "\n")
    print(f"Verified {PACKAGE} {version} ({code}), minSdk 24, ARM32/64, certificate SHA-256 {pin}")


def main(action):
    version = os.environ["FB_PANEL_APP_VERSION"]
    require(re.fullmatch(r"\d+\.\d+\.\d+(?:-(?:alpha|beta)\.\d+)?", version), "Invalid release version")
    if action == "build":
        build(version)
        return
    apk = Path(f"smart-panel-display-android-{version}.apk")
    code = version_code(int(os.environ["FB_PANEL_APP_BUILD"]))
    if action == "history":
        check_history(code, fingerprint())
        return
    {"sign": sign, "verify": verify}[action](apk, version, code)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception as error:
        # Never stringify arbitrary keystore, tool, or remote metadata errors.
        message = (
            str(error) if isinstance(error, ReleaseError) else "Check release inputs, SDK tools and release history"
        )
        sys.exit(f"Android release failed. {message}")
