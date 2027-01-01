import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/utils/icon.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/spaces/models/spaces/space.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';

/// Screen for selecting a room to assign to this display
class RoomSelectionScreen extends StatefulWidget {
  /// Callback when a room is selected and confirmed
  final void Function(String roomId) onRoomSelected;

  const RoomSelectionScreen({required this.onRoomSelected, super.key});

  @override
  State<RoomSelectionScreen> createState() => _RoomSelectionScreenState();
}

class _RoomSelectionScreenState extends State<RoomSelectionScreen> {
  final SpacesRepository _spacesRepo = locator<SpacesRepository>();

  late List<SpaceModel> _rooms;
  SpaceModel? _selectedRoom;
  bool _isSaving = false;

  /// Whether the last save failed; the banner says so until the next try.
  bool _saveFailed = false;

  /// Whether "Check again" is fetching the rooms.
  bool _checking = false;

  /// Whether the last "Check again" did not load the rooms.
  bool _checkFailed = false;

  @override
  void initState() {
    super.initState();

    _rooms = _spacesRepo.rooms;
    _spacesRepo.addListener(_onSpacesChanged);

    // Auto-select if only one room
    if (_rooms.length == 1) {
      _selectedRoom = _rooms.first;
    }
  }

  @override
  void dispose() {
    _spacesRepo.removeListener(_onSpacesChanged);
    super.dispose();
  }

  void _onSpacesChanged() {
    // Every notice takes the new list: a refresh can replace one room with
    // another, or rename one, without changing the count.
    setState(() {
      final soleBefore = _rooms.length == 1 ? _rooms.first.id : null;
      _rooms = _spacesRepo.rooms;

      // Keep the selection on the same room, or clear it if it went away
      final selectedId = _selectedRoom?.id;
      _selectedRoom = null;
      for (final room in _rooms) {
        if (room.id == selectedId) _selectedRoom = room;
      }

      // Auto-select when one room is left, unless it already was the only
      // room: the user may have deselected it on purpose
      if (_rooms.length == 1 && _rooms.first.id != soleBefore) {
        _selectedRoom = _rooms.first;
      }
    });
  }

  void _selectRoom(SpaceModel room) {
    setState(() {
      _selectedRoom = _selectedRoom == room ? null : room;
    });
  }

  Future<void> _confirmSelection() async {
    if (_selectedRoom == null) return;

    setState(() {
      _isSaving = true;
      _saveFailed = false;
    });

    try {
      final displayRepo = locator<DisplayRepository>();
      // The selection can change while the save runs (a live update or a
      // refresh); the saved room is the one confirmed.
      final roomId = _selectedRoom!.id;
      final success = await displayRepo.setDisplaySpace(roomId);

      if (!mounted) return;

      final loaded =
          success &&
          (!locator.isRegistered<DisplaySnapshotService>() ||
              (await locator<DisplaySnapshotService>().refresh() ==
                      DisplaySnapshotResult.ready &&
                  locator<DisplaySnapshotService>().current?.spaceId ==
                      roomId));
      if (!mounted) return;
      if (loaded) {
        widget.onRoomSelected(roomId);
      } else {
        setState(() {
          _isSaving = false;
          _saveFailed = true;
        });
      }
    } catch (e) {
      if (!mounted) return;

      setState(() {
        _isSaving = false;
        _saveFailed = true;
      });

      if (kDebugMode) {
        debugPrint('[ROOM SELECTION] Failed to assign room: $e');
      }
    }
  }

  Future<void> _checkAgain() async {
    setState(() {
      _checking = true;
      _checkFailed = false;
      _saveFailed = false;
    });

    var loaded = false;

    try {
      loaded = locator.isRegistered<DisplaySnapshotService>()
          ? await locator<DisplaySnapshotService>().refresh() ==
                DisplaySnapshotResult.ready
          : await _spacesRepo.fetchAll();
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ROOM SELECTION] Failed to fetch the rooms: $e');
      }
    }

    if (mounted) {
      setState(() {
        _checking = false;
        _checkFailed = !loaded;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: _rooms.isEmpty
          ? StartupLayout(
              title: localizations.room_selection_empty_title,
              text: localizations.room_selection_empty_description,
              visual: StartupVisual(icon: MdiIcons.homeOutline),
              // A save can fail after the last room was removed meanwhile.
              banner: _saveFailed
                  ? StartupBanner(
                      text: localizations.room_selection_error,
                      danger: true,
                    )
                  : _checkFailed
                  ? StartupBanner(
                      text: localizations.room_selection_check_failed,
                    )
                  : null,
              actions: [
                StartupAction(
                  label: localizations.room_selection_check_again,
                  primary: !_checking,
                  busy: _checking,
                  onPressed: _checkAgain,
                ),
                if (AndroidHome.isAndroid) AndroidHome.recovery(context),
              ],
            )
          : StartupLayout(
              title: localizations.room_selection_title,
              text: localizations.room_selection_hint,
              banner: _saveFailed
                  ? StartupBanner(
                      text: localizations.room_selection_error,
                      danger: true,
                    )
                  : null,
              list: StartupChoiceList(
                label: localizations.room_selection_list_label,
                choices: [
                  for (final room in _rooms)
                    StartupChoice(
                      label: room.name,
                      icon: resolveSpaceIcon(room.icon, room.category),
                      selected: room == _selectedRoom,
                      onTap: _isSaving ? null : () => _selectRoom(room),
                    ),
                ],
              ),
              actions: [
                _isSaving
                    ? StartupAction(
                        label: localizations.room_selection_saving,
                        icon: MdiIcons.refresh,
                        busy: true,
                      )
                    : StartupAction(
                        label: localizations.room_selection_button_confirm,
                        primary: true,
                        onPressed: _selectedRoom == null
                            ? null
                            : _confirmSelection,
                      ),
                if (AndroidHome.isAndroid) AndroidHome.recovery(context),
              ],
            ),
    );
  }
}
