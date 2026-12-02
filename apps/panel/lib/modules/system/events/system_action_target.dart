/// The device a restart, power off or factory reset acts on.
enum SystemActionTarget {
  /// This panel. In all-in-one mode the panel is also the gateway.
  panel,

  /// The gateway this panel connects to, in gateway mode.
  gateway,
}
