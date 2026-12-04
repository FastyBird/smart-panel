/// The device a restart, power off or factory reset acts on.
enum SystemActionTarget {
  /// This panel, connected to a separate gateway (gateway mode).
  panel,

  /// This panel, which also runs the gateway (all-in-one mode). Restarting
  /// or turning it off stops the gateway too.
  allInOne,

  /// The separate gateway this panel connects to (gateway mode).
  gateway,
}
