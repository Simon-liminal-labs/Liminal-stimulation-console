"""Illustrative port of the browser demo model. No measured calibration.

Pressure control assumes the target setpoint can be achieved, then derives a
water-equivalent requirement. It does NOT demonstrate achievable hardware
output, skull transmission, or clinically validated exposure. All pressures
are peak amplitude assumptions, not in-vivo measurements.
"""
from math import floor, hypot, sqrt
from .contracts import RunRequest

def pulse_window(seconds: float, hz: float, duty: float) -> tuple[int, float]:
    t = max(0.0, seconds)
    if not (hz > 0 and duty > 0 and t > 0):
        return 0, 0.0
    period = 1 / hz
    pd = duty * period
    n = floor(t / period + 1e-9)
    rem = max(0.0, t - n * period)
    return n + int(rem > 1e-10), n * pd + min(rem, pd)

def exposure_window(seconds: float, sd: float, isi: float, hz: float, duty: float):
    cycle = sd + isi
    if not (cycle > 0 and sd > 0):
        return 0, 0.0, 0
    t = max(0.0, seconds)
    n = floor(t / cycle + 1e-9)
    rem = max(0.0, t - n * cycle)
    count, on = pulse_window(sd, hz, duty)
    partial, partial_on = pulse_window(min(sd, rem), hz, duty)
    return n * count + partial, n * on + partial_on, n + int(rem > 1e-9)

def estimate(request: RunRequest) -> dict:
    c, p, t = request.configuration, request.protocol, request.configuration.tissue
    f, dc = c.frequency_mhz, c.duty_fraction
    point = c.focus.point_mm
    depth = hypot(*point)
    pt = c.requested_target_pressure_mpa
    loss = (t.attenuation_db_cm_mhz - t.water_attenuation_db_cm_mhz) * f * depth / 10
    water = None if pt is None else pt * 10 ** (loss / 20)
    intensity = None if pt is None else (pt * 1e6)**2 / (2*t.density_kg_m3*t.sound_speed_m_s) / 10000
    iwater = None if water is None else (water * 1e6)**2 / (2*t.water_density_kg_m3*t.water_sound_speed_m_s) / 10000
    pulses, on = pulse_window(p.sonication_s, c.prf_hz, dc)
    count, exposure, trains = exposure_window(p.stimulation_s, p.sonication_s, p.isi_s, c.prf_hz, dc)
    wavelength = t.sound_speed_m_s / (f * 1000)
    fn = depth / c.aperture_mm
    rate = None if intensity is None else 2 * (t.absorption_db_cm_mhz*f*100/8.685889638) * intensity*10000 / (t.density_kg_m3*t.heat_capacity_j_kg_k)
    return {
        "source": "illustrative_model",
        "model_version": "homogeneous-demo-v1",
        "pressure_reference": "anatomical_target",
        "assumed_target_pressure_mpa": pt,
        "required_water_equivalent_pressure_mpa": water,
        "hardware_achievability": "unknown",
        "required_drive_voltage_v": None,
        "attenuation_db": loss,
        "estimated_path_mm": depth,
        "isppa_w_cm2": intensity,
        "ispta_w_cm2": None if intensity is None else intensity * dc,
        "ispta_cycle_w_cm2": None if intensity is None else intensity * on / (p.sonication_s + p.isi_s),
        "water_isppa_w_cm2": iwater,
        "mi_estimate": None if pt is None else pt/sqrt(f),
        "pulse_duration_us": dc/c.prf_hz*1e6,
        "pulses_per_sonication": pulses,
        "on_time_per_sonication_s": on,
        "on_time_per_stimulation_phase_s": exposure,
        "total_on_time_s": exposure*p.repetitions,
        "total_pulses": count*p.repetitions,
        "total_sonications": trains*p.repetitions,
        "protocol_duration_s": p.total_s,
        "wavelength_mm": wavelength,
        "water_impedance_mrayl": t.water_density_kg_m3*t.water_sound_speed_m_s/1e6,
        "target_impedance_mrayl": t.density_kg_m3*t.sound_speed_m_s/1e6,
        "f_number": fn,
        "lateral_fwhm_mm_ideal": 1.028*wavelength*fn,
        "axial_fwhm_mm_ideal": 7.1*wavelength*fn*fn,
        "thermal_diffusivity_mm2_s": t.conductivity_w_m_k/(t.density_kg_m3*t.heat_capacity_j_kg_k)*1e6,
        "adiabatic_heating_rate_c_s": rate,
        "adiabatic_rise_c_unvalidated": None if rate is None else rate*exposure,
    }
