#!/bin/bash

#
# FastyBird Smart Panel - Display App Installation Script
#
# Installs the Smart Panel display (panel) app on:
#   - Raspberry Pi (via flutter-pi)
#   - Linux desktop (x64, with X11/Wayland or cage for kiosk mode)
#   - Android (via ADB sideload)
#
# Usage:
#   curl -fsSL https://get.smart-panel.fastybird.com/display | sudo bash
#
# Options:
#   --backend <url>   Backend URL (e.g., http://192.168.1.100:3000)
#   --version <ver>   Install specific version
#   --alpha           Install alpha (dev) version
#   --beta            Install beta version
#   --platform <p>    Force platform: flutter-pi, linux, android
#   --serial <id>     Required for Android. Set FB_PANEL_ANDROID_CERT_SHA256 independently.
#   --kiosk           Enable kiosk mode on Linux (auto-start on boot, no desktop)
#

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Configuration
GITHUB_REPO="FastyBird/smart-panel"
INSTALL_DIR="/opt/smart-panel-display"
SERVICE_NAME="smart-panel-display"

# Parse arguments
BACKEND_URL=""
VERSION=""
ALPHA=false
BETA=false
PLATFORM=""
KIOSK=false
SERIAL=""
ANDROID_ARGS=()
UNKNOWN_OPTION=false

while [[ $# -gt 0 ]]; do
	case $1 in
		--backend)
			BACKEND_URL="$2"
			shift 2
			;;
		--version)
			VERSION="$2"
			ANDROID_ARGS+=("--version=$2")
			shift 2
			;;
		--alpha)
			ALPHA=true
			ANDROID_ARGS+=(--alpha)
			shift
			;;
		--beta)
			BETA=true
			ANDROID_ARGS+=(--beta)
			shift
			;;
		--platform)
			PLATFORM="$2"
			shift 2
			;;
		--platform=android|--serial=*)
			echo "Use --platform android --serial <id> with space-separated arguments." >&2
			exit 1
			;;
		--serial)
			if [[ -n "$SERIAL" || -z "${2:-}" ]]; then
				echo "Specify exactly one Android --serial." >&2
				exit 1
			fi
			SERIAL="$2"
			shift 2
			;;
		--kiosk)
			KIOSK=true
			shift
			;;
		*)
			UNKNOWN_OPTION=true
			shift
			;;
	esac
done

# Functions
print_header() {
	echo ""
	echo -e "${CYAN}+------------------------------------------------------------+${NC}"
	echo -e "${CYAN}|${NC}    ${BLUE}FastyBird Smart Panel${NC} - Display App Installer            ${CYAN}|${NC}"
	echo -e "${CYAN}+------------------------------------------------------------+${NC}"
	echo ""
}

print_step() {
	echo -e "${BLUE}->${NC} $1"
}

print_success() {
	echo -e "${GREEN}OK${NC} $1"
}

print_warning() {
	echo -e "${YELLOW}!!${NC} $1"
}

print_error() {
	echo -e "${RED}ERROR${NC} $1"
}

check_root() {
	if [[ $EUID -ne 0 ]]; then
		print_error "This script must be run as root (use sudo)"
		exit 1
	fi
}

get_arch() {
	local arch
	arch=$(uname -m)
	case $arch in
		armv7l|armv6l)
			print_error "32-bit ARM (armv7/armv6) is no longer supported. Please use a 64-bit OS."
			exit 1
			;;
		aarch64|arm64)
			echo "arm64"
			;;
		x86_64)
			echo "x64"
			;;
		*)
			echo "$arch"
			;;
	esac
}

detect_platform() {
	if [[ -n "$PLATFORM" ]]; then
		echo "$PLATFORM"
		return
	fi

	local arch
	arch=$(get_arch)

	# Check if this is a Raspberry Pi
	if [[ -f /proc/device-tree/model ]] && grep -qi "raspberry" /proc/device-tree/model 2>/dev/null; then
		echo "flutter-pi"
		return
	fi

	# Check for ARM64 (likely embedded Linux, use flutter-pi)
	if [[ "$arch" == "arm64" ]]; then
		echo "flutter-pi"
		return
	fi

	# x64 Linux - use the Flutter desktop build (X11/Wayland, or cage for kiosk)
	if [[ "$arch" == "x64" ]]; then
		echo "linux"
		return
	fi

	print_error "Unsupported architecture: $arch"
	exit 1
}

get_latest_release_tag() {
	local api_url="https://api.github.com/repos/${GITHUB_REPO}/releases"

	if [[ "$ALPHA" == true ]] || [[ "$BETA" == true ]]; then
		local tag_filter
		if [[ "$ALPHA" == true ]]; then
			tag_filter="alpha"
		else
			tag_filter="beta"
		fi

		# Get latest pre-release matching the tag pattern
		local json
		json=$(curl -sL "$api_url?per_page=20")

		if command -v jq &>/dev/null; then
			echo "$json" | jq -r --arg pat "$tag_filter" '[.[] | select(.prerelease == true and (.tag_name | test($pat)))][0].tag_name // empty'
		else
			echo "$json" | python3 -c "
import sys, json
tag_filter = '${tag_filter}'
for r in json.load(sys.stdin):
    if r.get('prerelease') and tag_filter in r.get('tag_name', ''):
        print(r['tag_name']); break
" 2>/dev/null
		fi
	elif [[ -n "$VERSION" ]]; then
		echo "v${VERSION}"
	else
		# Get latest stable release
		local tag
		tag=$(curl -sL "$api_url/latest" | grep -o '"tag_name": *"[^"]*"' | head -1 | cut -d'"' -f4)

		# If no stable release exists, fall back to latest pre-release
		if [[ -z "$tag" ]]; then
			local json
			json=$(curl -sL "$api_url?per_page=5")

			if command -v jq &>/dev/null; then
				tag=$(echo "$json" | jq -r '.[0].tag_name // empty')
			else
				tag=$(echo "$json" | python3 -c "
import sys, json
releases = json.load(sys.stdin)
if releases:
    print(releases[0]['tag_name'])
" 2>/dev/null)
			fi
		fi

		echo "$tag"
	fi
}

install_flutter_pi_deps() {
	print_step "Installing flutter-pi dependencies..."

	local distro=""
	if [[ -f /etc/os-release ]]; then
		# shellcheck source=/dev/null
		. /etc/os-release
		distro="$ID"
	fi

	case $distro in
		debian|ubuntu|raspbian)
			apt-get update -qq
			apt-get install -y -qq libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev \
				libdrm-dev libgbm-dev libsystemd-dev libinput-dev libudev-dev \
				libxkbcommon-dev cmake git 2>/dev/null
			;;
		*)
			print_warning "Unknown distro '$distro'. Please ensure EGL/DRM libraries are installed."
			;;
	esac

	# Install flutter-pi if not present
	if ! command -v flutter-pi &> /dev/null; then
		print_step "Installing flutter-pi runtime..."
		if command -v git &> /dev/null; then
			local flutterpi_dir="/opt/flutter-pi"
			if [[ ! -d "$flutterpi_dir" ]]; then
				git clone --depth 1 https://github.com/ardera/flutter-pi.git "$flutterpi_dir"
				cd "$flutterpi_dir"
				mkdir -p build && cd build
				cmake ..
				make -j"$(nproc)"
				make install
				cd /
			fi
		else
			print_error "git is required to install flutter-pi"
			exit 1
		fi
	fi

	print_success "flutter-pi dependencies installed"
}


install_linux_desktop_deps() {
	print_step "Installing Linux desktop dependencies..."

	local distro=""
	if [[ -f /etc/os-release ]]; then
		# shellcheck source=/dev/null
		. /etc/os-release
		distro="$ID"
	fi

	case $distro in
		debian|ubuntu)
			apt-get update -qq
			# libsecret is required at runtime by the flutter_secure_storage_linux plugin, which
			# is linked into the binary (apps/panel/linux/flutter/generated_plugins.cmake).
			# Without it the executable will not load on a minimal install.
			apt-get install -y -qq libgtk-3-0 libblkid1 liblzma5 libsecret-1-0 2>/dev/null

			if [[ "$KIOSK" == true ]]; then
				apt-get install -y -qq cage 2>/dev/null || true
			fi
			;;
		fedora|centos|rhel|rocky|almalinux)
			dnf install -y gtk3 xz-libs libsecret 2>/dev/null || yum install -y gtk3 xz-libs libsecret 2>/dev/null

			if [[ "$KIOSK" == true ]]; then
				dnf install -y cage 2>/dev/null || true
			fi
			;;
		arch|manjaro)
			pacman -Sy --noconfirm gtk3 xz libsecret 2>/dev/null

			if [[ "$KIOSK" == true ]]; then
				pacman -Sy --noconfirm cage 2>/dev/null || true
			fi
			;;
		*)
			print_warning "Unknown distro '$distro'. Please ensure GTK3 and libsecret are installed."
			;;
	esac

	print_success "Linux desktop dependencies installed"
}

download_and_extract() {
	local tag="$1"
	local asset_name="$2"
	local dest_dir="$3"

	local download_url="https://github.com/${GITHUB_REPO}/releases/download/${tag}/${asset_name}"

	print_step "Downloading ${asset_name}..."

	mkdir -p "$dest_dir"

	curl -sL "$download_url" | tar -xzf - -C "$dest_dir"

	print_success "Downloaded and extracted to ${dest_dir}"
}

create_systemd_service_flutterpi() {
	local service_file="/etc/systemd/system/${SERVICE_NAME}.service"

	cat > "$service_file" << EOF
[Unit]
Description=FastyBird Smart Panel Display (flutter-pi)
After=network.target smart-panel-discovery.service
Wants=network.target smart-panel-discovery.service

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}
ExecStart=/usr/local/bin/flutter-pi --release ${INSTALL_DIR}
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal

# Allow GPU access
SupplementaryGroups=video render input

[Install]
WantedBy=multi-user.target
EOF

	systemctl daemon-reload
	systemctl enable "$SERVICE_NAME"
}


create_systemd_service_linux() {
	local service_file="/etc/systemd/system/${SERVICE_NAME}.service"
	local exec_cmd="${INSTALL_DIR}/fastybird_smart_panel"

	# If kiosk mode, wrap with cage (Wayland compositor for kiosk)
	if [[ "$KIOSK" == true ]] && command -v cage &> /dev/null; then
		exec_cmd="cage -s -- ${INSTALL_DIR}/fastybird_smart_panel"
	fi

	cat > "$service_file" << EOF
[Unit]
Description=FastyBird Smart Panel Display (Linux Desktop)
After=network.target
Wants=network.target

[Service]
Type=simple
User=smart-panel-display
WorkingDirectory=${INSTALL_DIR}
ExecStart=${exec_cmd}
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal

# GPU access
SupplementaryGroups=video render input

[Install]
WantedBy=graphical.target
EOF

	# Create service user if it doesn't exist
	if ! id "smart-panel-display" &>/dev/null; then
		useradd --system --no-create-home --shell /usr/sbin/nologin \
			--groups video,render,input smart-panel-display 2>/dev/null || true
	fi

	systemctl daemon-reload
	systemctl enable "$SERVICE_NAME"
}

# Keep the verified bytes in a private directory so a checkout change cannot
# replace the helper between verification and execution.
stage_android_helper() {
	python3 -I -c '
import hashlib, sys
try:
    with open(sys.argv[1], "rb") as source:
        data = source.read(1048576 + 1)
except OSError:
    sys.exit(1)
if hashlib.sha256(data).hexdigest() != sys.argv[2]:
    sys.exit(1)
sys.stdout.buffer.write(data)
' "$1" "$2" > "$3"
}

install_android() (
	if [[ -z "$SERIAL" || "$UNKNOWN_OPTION" == true ]]; then
		print_error "Android requires --serial <id> and recognized options only."
		exit 1
	fi
	if [[ "$KIOSK" == true ]]; then
		print_error "Android Home selection is separate. Omit --kiosk and check the vendor settings after launch."
		exit 1
	fi
	if [[ -n "$BACKEND_URL" ]]; then
		print_warning "Configure the Android backend in the app on first launch."
	fi

	# Release copies and cached /display scripts must still work when main changes.
	# Update the Git blob ID (git hash-object) and SHA-256 together with android_install.py.
	local source_path="apps/backend/src/modules/system/scripts/android_install.py"
	local helper_blob="18198c6f789a19873322e13b863e1d9210529c21"
	local expected="50ec1a798b590d492978a4257a26426541ac3f96ff08c8eb972f0d6c1974bdf1"
	local candidate="" temp_dir helper
	temp_dir=$(mktemp -d)
	trap 'rm -rf -- "$temp_dir"' EXIT
	helper="$temp_dir/android_install.py"
	if [[ -n "${BASH_SOURCE[0]:-}" ]]; then
		candidate="$(dirname "${BASH_SOURCE[0]}")/../${source_path}"
	fi
	if [[ ! -f "$candidate" ]] || ! stage_android_helper "$candidate" "$expected" "$helper"; then
		curl -q -fsSL --proto '=https' --connect-timeout 10 --max-time 30 --max-filesize 1048576 \
			-H 'Accept: application/vnd.github.raw+json' \
			"https://api.github.com/repos/${GITHUB_REPO}/git/blobs/${helper_blob}" -o "$temp_dir/download"
		if ! stage_android_helper "$temp_dir/download" "$expected" "$helper"; then
			print_error "Cannot verify the Android installer. Check Python 3 and use a matching copy of the display script."
			exit 1
		fi
	fi
	python3 -I "$helper" "--serial=$SERIAL" --yes "${ANDROID_ARGS[@]}"
)

install_discovery_service() {
	local tag="$1"

	print_step "Installing mDNS discovery proxy service..."

	# Copy discovery script
	local script_url="https://raw.githubusercontent.com/${GITHUB_REPO}/${tag}/build/raspbian/modules/configure/files/smart-panel-discovery.py"
	curl -sfL "$script_url" -o "${INSTALL_DIR}/discovery-service.py"
	chmod +x "${INSTALL_DIR}/discovery-service.py"

	# Create systemd service
	local service_file="/etc/systemd/system/smart-panel-discovery.service"

	cat > "$service_file" << EOF
[Unit]
Description=Smart Panel mDNS Discovery Proxy
After=avahi-daemon.service network-online.target
Wants=avahi-daemon.service network-online.target
Before=smart-panel-display.service

[Service]
Type=simple
ExecStart=/usr/bin/python3 ${INSTALL_DIR}/discovery-service.py
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=smart-panel-discovery

[Install]
WantedBy=multi-user.target
EOF

	# Ensure avahi-browse is available
	if ! command -v avahi-browse &> /dev/null; then
		apt-get install -y -qq avahi-utils 2>/dev/null || true
	fi

	systemctl daemon-reload
	systemctl enable smart-panel-discovery

	print_success "mDNS discovery proxy service installed"
}

configure_backend_url() {
	if [[ -z "$BACKEND_URL" ]]; then
		return
	fi

	local config_dir="${INSTALL_DIR}/config"
	mkdir -p "$config_dir"

	cat > "${config_dir}/panel.json" << EOF
{
  "backend_url": "${BACKEND_URL}"
}
EOF

	print_success "Backend URL configured: ${BACKEND_URL}"
}

print_completion() {
	local platform="$1"

	echo ""
	echo -e "${GREEN}+------------------------------------------------------------+${NC}"
	echo -e "${GREEN}|${NC}              Installation Complete!                        ${GREEN}|${NC}"
	echo -e "${GREEN}+------------------------------------------------------------+${NC}"
	echo ""

	case $platform in
		flutter-pi)
			echo -e "  Smart Panel Display installed for ${CYAN}Raspberry Pi (flutter-pi)${NC}"
			echo ""
			echo -e "  ${CYAN}Manage the service:${NC}"
			echo -e "    sudo systemctl start ${SERVICE_NAME}"
			echo -e "    sudo systemctl stop ${SERVICE_NAME}"
			echo -e "    sudo systemctl status ${SERVICE_NAME}"
			echo -e "    sudo journalctl -u ${SERVICE_NAME} -f"
			;;
		linux)
			echo -e "  Smart Panel Display installed for ${CYAN}Linux Desktop${NC}"
			echo ""
			if [[ "$KIOSK" == true ]]; then
				echo -e "  ${CYAN}Kiosk mode enabled. Manage the service:${NC}"
				echo -e "    sudo systemctl start ${SERVICE_NAME}"
				echo -e "    sudo systemctl stop ${SERVICE_NAME}"
				echo -e "    sudo systemctl status ${SERVICE_NAME}"
				echo -e "    sudo journalctl -u ${SERVICE_NAME} -f"
			else
				echo -e "  ${CYAN}Run manually:${NC}"
				echo -e "    ${INSTALL_DIR}/fastybird_smart_panel"
				echo ""
				echo -e "  ${CYAN}Or enable as a service:${NC}"
				echo -e "    sudo systemctl start ${SERVICE_NAME}"
			fi
			;;
	esac

	if [[ -n "$BACKEND_URL" ]]; then
		echo ""
		echo -e "  ${CYAN}Backend:${NC} ${BACKEND_URL}"
	else
		echo ""
		echo -e "  ${YELLOW}Note:${NC} Configure your backend URL in the app settings"
		echo -e "  on first launch, or re-run with --backend <url>"
	fi

	echo ""
}

# Main
main() {
	print_header

	if [[ "$PLATFORM" == android ]]; then
		install_android
		return
	fi
	if [[ -n "$SERIAL" ]]; then
		print_error "Use --platform android with --serial."
		exit 1
	fi

	local arch
	arch=$(get_arch)
	local platform
	platform=$(detect_platform)

	print_step "Architecture: ${arch}"
	print_step "Platform: ${platform}"
	echo ""

	# Get release tag
	local tag
	tag=$(get_latest_release_tag)
	if [[ -z "$tag" ]]; then
		print_error "Could not determine release version"
		exit 1
	fi
	# Version is the tag without the 'v' prefix (e.g., v0.1.0-alpha -> 0.1.0-alpha)
	local version="${tag#v}"
	print_step "Release: ${tag}"
	echo ""

	case $platform in
		flutter-pi)
			check_root
			install_flutter_pi_deps

			# Determine asset name based on architecture
			local asset_name="smart-panel-display-flutterpi-${version}-${arch}.tar.gz"
			download_and_extract "$tag" "$asset_name" "$INSTALL_DIR"
			configure_backend_url
			install_discovery_service "$tag"
			create_systemd_service_flutterpi

			if [[ "$KIOSK" == true ]]; then
				systemctl start "$SERVICE_NAME" || true
			fi
			;;
		linux)
			check_root
			install_linux_desktop_deps

			download_and_extract "$tag" "smart-panel-display-linux-${version}-x64.tar.gz" "$INSTALL_DIR"
			chmod +x "${INSTALL_DIR}/fastybird_smart_panel"
			configure_backend_url
			create_systemd_service_linux

			if [[ "$KIOSK" == true ]]; then
				systemctl start "$SERVICE_NAME" || true
			fi
			;;
		*)
			print_error "Unsupported platform: ${platform}"
			exit 1
			;;
	esac

	print_completion "$platform"
}

main
