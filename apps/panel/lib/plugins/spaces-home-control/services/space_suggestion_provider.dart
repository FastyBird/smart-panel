import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_provider.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/intent_result/intent_result.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/suggestion/suggestion.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/space_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';

/// Wraps [SuggestionModel] as an [AppSuggestion].
class SpaceAppSuggestion implements AppSuggestion {
	final SuggestionModel model;
	final String spaceId;

	SpaceAppSuggestion({
		required this.model,
		required this.spaceId,
	});

	@override
	String get id => 'space_${spaceId}_${model.type.name}';

	@override
	String get title => model.title;

	@override
	String get reason => model.reason ?? '';

	@override
	IconData get icon => MdiIcons.lightbulbOutline;

	@override
	bool get isWarning => false;

	@override
	bool get isExpired => model.isExpired;

	@override
	String get actionLabel => 'Apply';

	@override
	bool get applyFailed => false;
}

/// Suggestion provider for the spaces module.
///
/// Tapping applies the suggestion, dismissing sends dismissed feedback.
class SpaceSuggestionProvider implements SuggestionProvider {
	@override
	String get providerId => 'spaces';

	@override
	void onSuggestionTapped(AppSuggestion suggestion) {
		if (suggestion is! SpaceAppSuggestion) return;

		if (kDebugMode) {
			debugPrint(
				'[SPACES SUGGESTION] Accepted: ${suggestion.id} type=${suggestion.model.type.name}',
			);
		}

		_executeSuggestionIntent(suggestion);
	}

	Future<void> _executeSuggestionIntent(SpaceAppSuggestion suggestion) async {
		// Execute the intent using intentType/intentMode from the suggestion model
		LightingIntentResult? result;

		try {
			final spacesService = locator<SpacesService>();

			result = await spacesService.executeLightingIntentRaw(
				suggestion.spaceId,
				suggestion.model.intentType ?? 'off',
				mode: suggestion.model.intentMode,
			);

			if (kDebugMode) {
				debugPrint(
					'[SPACES SUGGESTION] Intent result: success=${result?.success}, '
					'affected=${result?.affectedDevices}, failed=${result?.failedDevices}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SPACES SUGGESTION] Intent error: $e');
			}
		}

		// Only set cooldown if the intent succeeded. If it failed, the user
		// should see the suggestion again on the next heartbeat cycle.
		if (result != null && result.success) {
			try {
				locator<SpaceStateRepository>().submitSuggestionFeedback(
					suggestion.spaceId,
					suggestion.model.type,
					SuggestionFeedback.dismissed,
				);
			} catch (_) {
				// SpaceStateRepository not available
			}
		}
	}

	@override
	void onSuggestionDismissed(AppSuggestion suggestion) {
		if (suggestion is! SpaceAppSuggestion) return;

		if (kDebugMode) {
			debugPrint(
				'[SPACES SUGGESTION] Dismissed: ${suggestion.id} type=${suggestion.model.type.name}',
			);
		}

		try {
			locator<SpaceStateRepository>().submitSuggestionFeedback(
				suggestion.spaceId,
				suggestion.model.type,
				SuggestionFeedback.dismissed,
			);
		} catch (_) {
			// SpaceStateRepository not available
		}
	}
}
