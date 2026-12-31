import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/app.dart';
import 'package:fastybird_smart_panel/core/models/discovered_backend.dart';
import 'package:fastybird_smart_panel/core/services/mdns_discovery.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';

/// Discovery state enum
enum DiscoveryState { initial, searching, found, notFound, error, connecting }

/// Screen for discovering and selecting backend servers
class DiscoveryScreen extends StatefulWidget {
  /// Callback when a backend is selected
  final void Function(DiscoveredBackend backend) onBackendSelected;

  /// Callback when manual URL is entered
  final void Function(String url) onManualUrlEntered;

  /// Optional error info to display (e.g., when connection failed)
  final AppErrorInfo? errorInfo;

  /// Whether this is a retry after connection failure
  final bool isRetry;

  /// The mDNS search; tests pass a fake.
  final MdnsDiscoveryService? discoveryService;

  const DiscoveryScreen({
    required this.onBackendSelected,
    required this.onManualUrlEntered,
    this.errorInfo,
    this.isRetry = false,
    this.discoveryService,
    super.key,
  });

  @override
  State<DiscoveryScreen> createState() => _DiscoveryScreenState();
}

class _DiscoveryScreenState extends State<DiscoveryScreen> {
  late final MdnsDiscoveryService _discoveryService =
      widget.discoveryService ?? MdnsDiscoveryService();
  final TextEditingController _manualUrlController = TextEditingController();

  /// Keeps the address field (and its focus and keyboard) when the layout
  /// switches as the keyboard opens.
  final GlobalKey _addressFieldKey = GlobalKey();

  DiscoveryState _state = DiscoveryState.initial;
  List<DiscoveredBackend> _backends = [];
  DiscoveredBackend? _selectedBackend;
  bool _showManualEntry = false;
  bool _wasManualEntry = false;

  // Discovery session tracking to prevent race conditions
  // Each discovery operation gets a unique session ID; only the current session
  // can update state, preventing stale results from cancelled operations
  int _discoverySessionId = 0;

  // Validation patterns
  static final RegExp _ipAddressPattern = RegExp(
    r'^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$',
  );
  static final RegExp _hostnamePattern = RegExp(
    r'^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$',
  );

  @override
  void initState() {
    super.initState();
    _startDiscovery();
    _manualUrlController.addListener(_onManualUrlChanged);
  }

  void _onManualUrlChanged() {
    if (mounted) {
      setState(() {});
    }
  }

  @override
  void dispose() {
    _manualUrlController.removeListener(_onManualUrlChanged);
    _discoveryService.dispose();
    _manualUrlController.dispose();
    super.dispose();
  }

  Future<void> _startDiscovery() async {
    // Increment session ID to invalidate any pending discovery operations
    final currentSession = ++_discoverySessionId;

    // Dismiss any existing toast when starting new discovery
    Toast.dismiss();

    setState(() {
      _state = DiscoveryState.searching;
      _backends = [];
      _selectedBackend = null;
      _showManualEntry = false;
    });

    try {
      final backends = await _discoveryService.discover(
        onBackendFound: (backend) {
          // Only update if this is still the current session
          if (mounted && currentSession == _discoverySessionId) {
            setState(() {
              if (!_backends.contains(backend)) {
                _backends = [..._backends, backend];
              }
            });
          }
        },
      );

      // Skip state update if this session was superseded by a newer one
      if (mounted && currentSession == _discoverySessionId) {
        setState(() {
          _backends = backends;

          // In debug mode on Android emulator, add a mock gateway if none found
          if (backends.isEmpty && kDebugMode && Platform.isAndroid) {
            _backends = [
              const DiscoveredBackend(
                name: 'Emulator Gateway (Debug)',
                host: '10.0.2.2',
                port: 3000,
                version: 'dev',
              ),
            ];
            _state = DiscoveryState.found;
          } else {
            _state = backends.isEmpty
                ? DiscoveryState.notFound
                : DiscoveryState.found;
          }
        });
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISCOVERY] Search failed: $e');
      }

      // Skip error handling if this session was superseded
      if (mounted && currentSession == _discoverySessionId) {
        setState(() {
          _state = DiscoveryState.error;
        });
      }
    }
  }

  void _selectBackend(DiscoveredBackend backend) {
    setState(() {
      _selectedBackend = _selectedBackend == backend ? null : backend;
    });
  }

  Future<void> _cancelDiscovery() async {
    // Increment session ID to invalidate the current discovery operation
    _discoverySessionId++;
    await _discoveryService.stop();
    if (mounted) {
      setState(() {
        _state = _backends.isEmpty
            ? DiscoveryState.notFound
            : DiscoveryState.found;
      });
    }
  }

  void _confirmSelection() {
    if (_selectedBackend != null) {
      Toast.dismiss();
      setState(() {
        _state = DiscoveryState.connecting;
        _wasManualEntry = false;
      });
      widget.onBackendSelected(_selectedBackend!);
    }
  }

  /// Validates the entered address (IP or hostname with optional port)
  bool _isValidAddress(String address) {
    // Remove protocol if present
    String cleanAddress = address.trim();
    if (cleanAddress.toLowerCase().startsWith('http://')) {
      cleanAddress = cleanAddress.substring(7);
    } else if (cleanAddress.toLowerCase().startsWith('https://')) {
      cleanAddress = cleanAddress.substring(8);
    }

    // Remove path if present
    final pathIndex = cleanAddress.indexOf('/');
    if (pathIndex != -1) {
      cleanAddress = cleanAddress.substring(0, pathIndex);
    }

    // Separate host and port
    String host = cleanAddress;
    if (cleanAddress.contains(':')) {
      final parts = cleanAddress.split(':');
      if (parts.length == 2) {
        host = parts[0];
        final port = int.tryParse(parts[1]);
        if (port == null || port < 1 || port > 65535) {
          return false;
        }
      } else {
        return false;
      }
    }

    // Validate host (IP address or hostname)
    if (host.isEmpty) {
      return false;
    }

    return _ipAddressPattern.hasMatch(host) || _hostnamePattern.hasMatch(host);
  }

  void _submitManualUrl() {
    final url = _manualUrlController.text.trim();
    final localizations = AppLocalizations.of(context)!;

    if (url.isEmpty) {
      Toast.showWarning(
        context,
        message: localizations.discovery_validation_empty,
      );
      return;
    }

    if (!_isValidAddress(url)) {
      Toast.showError(
        context,
        message: localizations.discovery_validation_invalid,
      );
      return;
    }

    Toast.dismiss();
    setState(() {
      _state = DiscoveryState.connecting;
      _wasManualEntry = true;
    });

    widget.onManualUrlEntered(url);
  }

  void _showManualEntryForm() {
    setState(() {
      _showManualEntry = true;
    });
  }

  void _backToDiscovery() {
    setState(() {
      _showManualEntry = false;
    });
    // Restart discovery if we were in an error state or not found
    if (_state == DiscoveryState.error ||
        _state == DiscoveryState.notFound ||
        _backends.isEmpty) {
      _startDiscovery();
    }
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final error = widget.errorInfo?.toLocalizedMessage(localizations);

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: _content(
        localizations,
        error == null ? null : StartupBanner(text: error),
      ),
    );
  }

  /// One state on the startup template (design canvas "12 · Startup").
  /// The [banner] says why the stored or chosen gateway did not connect.
  Widget _content(AppLocalizations localizations, StartupBanner? banner) {
    final searchAgain = StartupAction(
      label: localizations.discovery_button_rescan,
      icon: MdiIcons.refresh,
      onPressed: _startDiscovery,
    );
    final enterAddress = StartupAction(
      label: localizations.discovery_button_manual,
      icon: MdiIcons.keyboardOutline,
      onPressed: _showManualEntryForm,
    );

    if (_state == DiscoveryState.connecting) {
      final backend = _selectedBackend;

      return StartupLayout(
        title: localizations.discovery_connecting_title,
        text: _wasManualEntry || backend == null
            ? _manualUrlController.text.trim()
            : '${backend.name} · ${backend.displayAddress}',
        visual: StartupVisual(
          icon: MdiIcons.wifi,
          tone: StartupTone.accent,
          spinner: StartupSpinner.accent,
        ),
      );
    }

    if (_showManualEntry) {
      return StartupLayout(
        title: localizations.discovery_manual_entry_title,
        text: localizations.discovery_manual_entry_help,
        banner: banner,
        form: true,
        list: _AddressField(
          key: _addressFieldKey,
          controller: _manualUrlController,
          label: localizations.discovery_manual_entry_label,
          hint: localizations.discovery_manual_entry_hint,
          onSubmitted: _submitManualUrl,
        ),
        actions: [
          StartupAction(
            label: localizations.discovery_button_back,
            onPressed: _backToDiscovery,
          ),
          StartupAction(
            label: localizations.discovery_button_connect,
            primary: true,
            onPressed: _submitManualUrl,
          ),
        ],
      );
    }

    switch (_state) {
      case DiscoveryState.initial:
      case DiscoveryState.searching:
        return StartupLayout(
          title: localizations.discovery_searching_title,
          text: localizations.discovery_found_count(_backends.length),
          banner: banner,
          visual: StartupVisual(
            icon: MdiIcons.wifi,
            tone: StartupTone.accent,
            rings: true,
          ),
          actions: [
            StartupAction(
              label: localizations.discovery_button_cancel,
              onPressed: _cancelDiscovery,
            ),
            if (AndroidHome.isAndroid) AndroidHome.recovery(context),
          ],
        );

      case DiscoveryState.found:
        return StartupLayout(
          title: localizations.discovery_select_title,
          text: localizations.discovery_select_found,
          banner: banner,
          list: StartupChoiceList(
            label: localizations.discovery_list_label,
            choices: [
              for (final backend in _backends)
                StartupChoice(
                  label: backend.name,
                  subtitle: backend.displayAddress,
                  icon: MdiIcons.homeOutline,
                  selected: backend == _selectedBackend,
                  onTap: () => _selectBackend(backend),
                ),
            ],
          ),
          actions: [
            if (AndroidHome.isAndroid) AndroidHome.recovery(context),
            searchAgain,
            enterAddress,
            StartupAction(
              label: localizations.discovery_button_connect,
              primary: true,
              onPressed: _selectedBackend == null ? null : _confirmSelection,
            ),
          ],
        );

      case DiscoveryState.notFound:
      case DiscoveryState.error:
        final notFound = _state == DiscoveryState.notFound;

        return StartupLayout(
          title: notFound
              ? localizations.discovery_not_found_title
              : localizations.discovery_error_title,
          text: notFound
              ? localizations.discovery_not_found_description
              : localizations.discovery_error_description,
          banner: banner,
          visual: StartupVisual(
            icon: notFound ? MdiIcons.wifi : MdiIcons.alertOutline,
            tone: notFound ? StartupTone.neutral : StartupTone.warning,
          ),
          actions: [
            StartupAction(
              label: localizations.discovery_button_manual,
              onPressed: _showManualEntryForm,
            ),
            StartupAction(
              label: localizations.discovery_button_try_again,
              primary: true,
              onPressed: _startDiscovery,
            ),
            if (AndroidHome.isAndroid) AndroidHome.recovery(context),
          ],
        );

      case DiscoveryState.connecting:
        // Handled above; listed for exhaustiveness only.
        throw StateError('Unreachable: connecting state handled above');
    }
  }
}

/// The gateway address, typed on the on-screen keyboard.
class _AddressField extends StatelessWidget {
  const _AddressField({
    super.key,
    required this.controller,
    required this.label,
    required this.hint,
    required this.onSubmitted,
  });

  final TextEditingController controller;
  final String label;
  final String hint;
  final VoidCallback onSubmitted;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final radius = BorderRadius.circular(AppBorderRadius.base);
    final border = OutlineInputBorder(
      borderRadius: radius,
      borderSide: BorderSide(
        color: theme.accent.text,
        width: AppSpacings.scale(2),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: TextStyle(
            color: neutrals.textSecondary,
            fontSize: AppFontSize.extraSmall,
            fontWeight: FontWeight.w500,
          ),
        ),
        SizedBox(height: AppSpacings.scale(4)),
        TextField(
          controller: controller,
          autofocus: true,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.go,
          autocorrect: false,
          onSubmitted: (_) => onSubmitted(),
          style: TextStyle(
            color: neutrals.textPrimary,
            fontSize: AppFontSize.base,
          ),
          decoration: InputDecoration(
            isDense: true,
            hintText: hint,
            hintStyle: TextStyle(color: neutrals.textDisabled),
            filled: true,
            fillColor: neutrals.surfaceCard,
            contentPadding: EdgeInsets.symmetric(
              horizontal: AppSpacings.scale(10),
              vertical: AppSpacings.scale(12),
            ),
            border: border,
            enabledBorder: border,
            focusedBorder: border,
          ),
        ),
      ],
    );
  }
}
