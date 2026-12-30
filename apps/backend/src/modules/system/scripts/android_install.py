"""Install one verified Smart Panel release on one explicitly selected Android unit."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile


PACKAGE = "com.fastybird.smartpanel"
REPO = "FastyBird/smart-panel"
API = f"https://api.github.com/repos/{REPO}/releases"
VERSION = r"[0-9]+\.[0-9]+\.[0-9]+(?:-(alpha|beta)\.[0-9]+)?"
SHA256 = r"[0-9a-f]{64}"
ARM = {"armeabi-v7a": (1, 40), "arm64-v8a": (2, 183)}


class InstallError(Exception):
    """Report only fixed diagnostics, never device identifiers or raw command output."""


def require(condition, message):
    if not condition:
        raise InstallError(message)


def run(*args, timeout=60):
    name = Path(args[0]).name
    try:
        result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
    except OSError:
        raise InstallError(f"Cannot run {name}. Check PATH and ANDROID_HOME (Build Tools 36.0.0).") from None
    except subprocess.TimeoutExpired:
        raise InstallError(f"{name} timed out.") from None
    if name == "adb" and b"INSTALL_FAILED_UPDATE_INCOMPATIBLE" in result.stdout + result.stderr:
        raise InstallError("Android rejected the upgrade (INSTALL_FAILED_UPDATE_INCOMPATIBLE).")
    if name == "curl":
        require(
            result.returncode == 0, "Release download failed. Check the exact tag, connectivity and GitHub rate limit."
        )
    if name == "adb" and "pull" in args:
        require(result.returncode == 0, "Cannot read the installed base APK via ADB.")
    require(result.returncode == 0, f"{name} failed.")
    return result.stdout


def download(url, output=None):
    # Disable the user's curl config. Construct every URL here, never from untrusted asset links.
    options = ["--output", output] if output else []
    return run(
        "curl",
        "-q",
        "--fail",
        "--silent",
        "--location",
        "--proto",
        "=https",
        "--connect-timeout",
        "10",
        "--max-time",
        "180",
        "--max-filesize",
        str(512 * 1024 * 1024 if output else 16 * 1024 * 1024),
        *options,
        url,
        timeout=190,
    )


def resolve_release(version, channel):
    if version is not None:
        require(re.fullmatch("v?" + VERSION, version), "Invalid Android release version.")
        tag = "v" + version.removeprefix("v")
        release = json.loads(download(f"{API}/tags/{tag}"))
        require(release.get("tag_name") == tag, "Release tag differs from the requested version.")
    elif channel:
        # GitHub orders published releases newest first. Never substitute another channel or
        # skip an incomplete matching release in favour of an older build.
        for page in range(1, 11):
            releases = json.loads(download(f"{API}?per_page=100&page={page}"))
            require(isinstance(releases, list), "Invalid GitHub release list.")
            release = next(
                (
                    r
                    for r in releases
                    if r.get("draft") is False
                    and re.fullmatch(rf"v[0-9]+\.[0-9]+\.[0-9]+-{channel}\.[0-9]+", r["tag_name"])
                ),
                None,
            )
            if release or len(releases) < 100:
                break
        require(release, f"No published {channel} release found. Specify an exact --version.")
    else:
        release = json.loads(download(f"{API}/latest"))
        require(release.get("prerelease") is False, "Expected a stable release.")

    match = re.fullmatch("v" + VERSION, release["tag_name"])
    require(
        match and release.get("draft") is False and release.get("prerelease") is bool(match[1]),
        "Invalid, unpublished or inconsistent Android release tag.",
    )
    return release


def candidate(release, folder, pin):
    tag = release["tag_name"]
    version = tag[1:]
    apk = folder / f"smart-panel-display-android-{version}.apk"
    checksum = apk.name + ".sha256"
    root = f"https://github.com/{REPO}/releases/download/{tag}"

    def asset(name):
        matches = [a for a in release["assets"] if a["name"] == name]
        require(len(matches) == 1 and matches[0].get("state") == "uploaded", f"Expected exactly one published {name}.")
        return matches[0]

    binary = asset(apk.name)
    asset(checksum)
    asset("version.json")
    metadata = json.loads(download(f"{root}/version.json"))
    channel = re.fullmatch(VERSION, version)[1] or "latest"
    require(
        metadata.get("version") == version and metadata.get("channel", channel) == channel,
        "version.json does not match the Android release.",
    )
    identity = metadata.get("android")
    require(isinstance(identity, dict), "Missing Android identity in version.json. Cannot install legacy releases.")
    require(identity.get("certificateSha256") == pin, "Release certificate differs from the trusted fingerprint.")
    code = identity.get("versionCode")
    require(type(code) is int and 0 < code <= 2_100_000_000, "Invalid release versionCode.")
    digest = identity.get("sha256")
    require(
        isinstance(digest, str) and re.fullmatch(SHA256, digest) and binary.get("digest") == f"sha256:{digest}",
        "Missing or inconsistent published APK SHA-256.",
    )
    require(download(f"{root}/{checksum}") == f"{digest}  {apk.name}\n".encode(), "APK checksum file mismatch.")
    download(f"{root}/{apk.name}", apk)
    require(file_digest(apk) == digest, "Downloaded APK SHA-256 mismatch.")
    return apk, version, code, digest


def file_digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def inspect_apk(apk, tools, pin):
    # Mirror the AWP-1 checks, including the signer visible to pre-v3 Android.
    for options in ([], ["--max-sdk-version", "27"]):
        report = run(tools / "apksigner", "verify", "--verbose", "--print-certs", *options, apk).decode()
        signers = re.findall(r"^Signer #\d+ certificate SHA-256 digest: (\S+)$", report, re.M)
        require(signers == [pin] and "Number of signers: 1" in report.splitlines(), "Unexpected APK signer.")
        require(not re.search(r"certificate DN: .*debug", report, re.I), "Android debug signer is not authorized.")
        require(
            "Verified using v2 scheme (APK Signature Scheme v2): true" in report.splitlines(),
            "APK lacks a verified v2 signature.",
        )

    badging = run(tools / "aapt2", "dump", "badging", apk).decode()
    manifest = re.match(r"package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'", badging)
    require(manifest and manifest[1] == PACKAGE, f"Expected Android package {PACKAGE}.")
    require("minSdkVersion:'24'" in badging.splitlines(), "Expected an APK with minimum API 24.")
    require("application-debuggable" not in badging.splitlines(), "Debuggable APK rejected.")
    require(0 < int(manifest[2]) <= 2_100_000_000, "Invalid APK versionCode.")
    return manifest[3], int(manifest[2])


def check_abis(apk, supported):
    require(set(supported.split(",")) & ARM.keys(), "Device ABI is incompatible with the ARM32/ARM64 APK.")
    with zipfile.ZipFile(apk) as archive:
        for abi, (kind, machine) in ARM.items():
            for library in ("libflutter.so", "libapp.so"):
                path = f"lib/{abi}/{library}"
                require(archive.namelist().count(path) == 1, f"Missing or duplicate {path}.")
                with archive.open(path) as stream:
                    header = stream.read(20)
                require(
                    header[:6] == b"\x7fELF" + bytes([kind, 1]) and int.from_bytes(header[18:20], "little") == machine,
                    f"Invalid ABI for {path}.",
                )


def select_target(serial):
    lines = run("adb", "devices").decode().splitlines()
    require(lines and lines[0].strip() == "List of devices attached", "Cannot read ADB device inventory.")
    devices = [line.split() for line in lines[1:] if line.strip()]
    matches = [device for device in devices if device[0] == serial]
    require(matches, "Selected Android target is not connected.")
    require(len(matches) == 1, "Ambiguous ADB serial. Disconnect duplicate targets.")
    require(matches[0] == [serial, "device"], "Selected Android target is offline or unauthorized.")


def installed_apk(adb, destination):
    # An empty 'pm path' alone could also mean that the package manager failed. Include
    # retained packages (-u) and require a working inventory even for a first install.
    packages = adb("shell", "pm", "list", "packages", "-u").splitlines()
    require(
        "package:android" in packages and all(re.fullmatch(r"package:[\w.]+", p) for p in packages),
        "Cannot establish the installed package inventory.",
    )
    if f"package:{PACKAGE}" not in packages:
        return None

    path = adb("shell", "pm", "path", PACKAGE).strip()
    require(re.fullmatch(r"package:/[^\r\n]+/base\.apk", path), "Cannot identify one installed base APK.")
    adb("pull", path.removeprefix("package:"), destination)
    info = adb("shell", "dumpsys", "package", PACKAGE)
    codes = re.findall(r"^\s*versionCode=([0-9]+)\b", info, re.M)
    names = re.findall(r"^\s*versionName=(\S+)", info, re.M)
    require(len(codes) == len(names) == 1, "Cannot verify the installed versionName and versionCode.")
    return names[0], int(codes[0])


def install(args, pin, folder):
    tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/36.0.0"

    def adb(*command):
        return run("adb", "-s", args.serial, *command, timeout=180).decode()

    select_target(args.serial)
    release = resolve_release(args.version, args.channel)
    apk, version, code, digest = candidate(release, folder, pin)
    require(inspect_apk(apk, tools, pin) == (version, code), "Candidate versionName or versionCode mismatch.")
    print(f"Verified {PACKAGE} {version} (versionCode {code}).")
    if not args.yes and input("Continue with this Android installation? [y/N] ").strip().lower() not in ("y", "yes"):
        print("Installation cancelled.")
        return

    select_target(args.serial)
    sdk = adb("shell", "getprop", "ro.build.version.sdk").strip()
    require(re.fullmatch("[0-9]+", sdk) and int(sdk) >= 24, "Android API 24 or later is required.")
    check_abis(apk, adb("shell", "getprop", "ro.product.cpu.abilist").strip())
    previous = folder / "previous.apk"
    current = installed_apk(adb, previous)
    if current:
        require(inspect_apk(previous, tools, pin) == current, "Installed APK version differs from Android inventory.")
        require(current[1] < code, "Upgrade requires a higher versionCode. Reinstall and downgrade refused.")

    select_target(args.serial)
    require(file_digest(apk) == digest, "Candidate changed after verification.")
    try:
        result = adb("install", "-r", apk) if current else adb("install", apk)
        require(
            result.strip().splitlines()[-1:] == ["Success"] and "Failure" not in result,
            "ADB did not confirm installation.",
        )
        select_target(args.serial)
        installed = folder / "installed.apk"
        require(
            installed_apk(adb, installed) == (version, code) and file_digest(installed) == digest,
            "Installed version or APK digest differs from the selected release.",
        )
    except (InstallError, OSError, UnicodeError) as exc:
        reason = str(exc) if isinstance(exc, InstallError) else "Cannot read installed APK."
        raise InstallError(
            f"Installation result unverified. {reason} Inspect the selected unit before retrying."
        ) from None
    print(f"Installed and verified {PACKAGE} {version} (versionCode {code}) on the selected unit.")
    print(
        "Launch the app and check backend registration, room and settings. App health was not tested. Home is unchanged."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--serial", required=True, action="append")
    parser.add_argument("--yes", action="store_true")
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--version", action="append")
    selection.add_argument("--alpha", dest="channel", action="store_const", const="alpha")
    selection.add_argument("--beta", dest="channel", action="store_const", const="beta")
    args = parser.parse_args()
    require(len(args.serial) == 1, "Specify exactly one Android --serial.")
    args.serial = args.serial[0]
    if args.version:
        require(len(args.version) == 1, "Specify exactly one --version.")
        args.version = args.version[0]
    require(re.fullmatch(r"[a-zA-Z0-9_\[\].:][a-zA-Z0-9_\[\].:-]*", args.serial), "Specify a valid ADB --serial.")
    pin = os.environ.get("FB_PANEL_ANDROID_CERT_SHA256", "").lower()
    require(re.fullmatch(SHA256, pin), "Set FB_PANEL_ANDROID_CERT_SHA256 to the trusted full certificate SHA-256.")
    require(os.environ.get("ANDROID_HOME"), "Set ANDROID_HOME to the Android SDK with Build Tools 36.0.0.")
    with tempfile.TemporaryDirectory(prefix="smart-panel-android-") as directory:
        install(args, pin, Path(directory))


if __name__ == "__main__":
    try:
        main()
    except InstallError as error:
        sys.exit(f"Android installation stopped. {error} Keep the existing app and its data.")
    except (OSError, EOFError, ValueError, KeyError, TypeError, AttributeError, zipfile.BadZipFile):
        sys.exit(
            "Android installation stopped. Cannot read release metadata, APK or tool output. Keep the existing app and its data."
        )
