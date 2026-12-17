class BuddyModuleConstants {
	// Module name
	static const String moduleName = 'buddy-module';

	// Socket event names
	static const String moduleWildcardEvent = 'BuddyModule.*';
	static const String suggestionCreatedEvent = 'BuddyModule.Suggestion.Created';
	static const String conversationMessageReceivedEvent = 'BuddyModule.Conversation.MessageReceived';

	// API paths
	static const String conversationsPath = '/modules/buddy/conversations';
	static const String suggestionsPath = '/modules/buddy/suggestions';

	// Waiting for a send that the backend is still processing (HTTP 409)
	static const Duration replyPollInterval = Duration(seconds: 5);
	static const Duration replySettleDeadline = Duration(minutes: 15);

	// How long the refresh of the messages after an answered send may take
	static const Duration reconcileTimeout = Duration(seconds: 30);

	// Lines of the toast that warns that actions may have run; enough for every
	// language on the smallest panel
	static const int warningToastMaxLines = 4;

	// The code of the backend's own answer that a send has ended with an error
	static const String messageRequestFailedCode = 'message-request-failed';

	// How long the key of a send that did not settle is reused when the same
	// text is sent again
	static const Duration unsettledSendReuse = Duration(hours: 1);
}
