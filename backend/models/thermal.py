"""Illustrative thermal display, deliberately separate from measured telemetry."""
def demo_rise_c(target_pressure_mpa: float | None) -> float | None:
    if target_pressure_mpa is None:
        return None
    return min(1.0, max(0.0, 0.8*target_pressure_mpa))

def simulate_temperature(elapsed_s: float, target_pressure_mpa: float | None) -> dict:
    ramp = min(1.0, max(0.0, elapsed_s/3.0))
    rise = demo_rise_c(target_pressure_mpa)
    return {"device_temperature_c": 32.0+2.2*ramp,
            "target_temperature_rise_c": None if rise is None else rise*ramp}
