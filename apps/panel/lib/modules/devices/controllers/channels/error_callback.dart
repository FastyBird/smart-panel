/// Callback for handling command errors in controllers.
///
/// Called when a command fails, allowing the UI to show error feedback.
/// The [propertyId] identifies which property failed, and [error] contains
/// the error details (typically an Exception or the original error object).
///
/// Example:
/// ```dart
/// onError: (propertyId, error) {
///   ScaffoldMessenger.of(context).showSnackBar(
///     SnackBar(content: Text('Failed to update device')),
///   );
/// }
/// ```
typedef ControllerErrorCallback = void Function(String propertyId, Object error);
