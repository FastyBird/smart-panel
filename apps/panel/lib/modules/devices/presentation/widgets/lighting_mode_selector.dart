/// The light properties a lighting device detail can show and set.
enum LightCapability {
	power,
	brightness,
	colorTemp,
	hue,
	saturation,
	white;

	/// Return the controllable capabilities from [caps] in display order.
	static List<LightCapability> orderedFrom(Set<LightCapability> caps) {
		return const [
			LightCapability.brightness,
			LightCapability.colorTemp,
			LightCapability.hue,
			LightCapability.saturation,
			LightCapability.white,
		].where(caps.contains).toList();
	}
}
